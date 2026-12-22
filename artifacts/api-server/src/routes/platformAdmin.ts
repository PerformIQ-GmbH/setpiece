import { Router, type ErrorRequestHandler, type IRouter } from "express";
import { asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db, usersTable, teamsTable, membershipsTable, complimentaryTiers,
  complimentaryAccessTable, complimentaryAccessEventsTable, pilotAccessTable,
} from "@workspace/db";
import { isAdminUser } from "../lib/platformAdmin";
import { resolveComplimentaryAccess } from "../lib/teamAccess";
import { effectivePilotTier, pilotEnabled } from "../lib/pilot";
import { loadAdminStats } from "../lib/adminStats";
import { loadAdminTeams, teamFilters } from "../lib/adminTeams";

const router: IRouter = Router();

// Identität statt geteiltem Geheimnis: Das Konto muss angemeldet sein, eine bestätigte E-Mail haben
// und in PLATFORM_ADMIN_EMAILS stehen. Ohne gesetzte Variable ist alles gesperrt.
router.use("/platform-admin", async (req, res, next) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const [account] = await db.select({ email: usersTable.email, emailVerified: usersTable.emailVerified })
    .from(usersTable).where(eq(usersTable.id, req.user.id));
  if (!isAdminUser(account)) {
    res.status(403).json({ error: "Platform admin required" });
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  next();
});

router.get("/platform-admin/stats", async (_req, res) => {
  res.json(await loadAdminStats());
});

const pageSize = 20;
const listQuery = z.object({
  q: z.string().trim().max(254).default(""),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

router.get("/platform-admin/users", async (req, res) => {
  const query = listQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid search" });
    return;
  }
  const { q, offset } = query.data;
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const users = await db.select({
    id: usersTable.id, email: usersTable.email, emailVerified: usersTable.emailVerified,
    firstName: usersTable.firstName, lastName: usersTable.lastName,
    createdAt: usersTable.createdAt, authProvider: usersTable.authProvider,
    signupSource: usersTable.signupUtmSource, signupMedium: usersTable.signupUtmMedium,
    signupCampaign: usersTable.signupUtmCampaign, signupReferrer: usersTable.signupReferrerHost,
  }).from(usersTable).where(q ? or(
    sql`${usersTable.email} ILIKE ${pattern}`,
    sql`concat_ws(' ', ${usersTable.firstName}, ${usersTable.lastName}) ILIKE ${pattern}`,
  ) : undefined).orderBy(desc(usersTable.createdAt), asc(usersTable.id)).limit(pageSize + 1).offset(offset);
  const page = users.slice(0, pageSize);
  const memberships = page.length ? await db.select({
    userId: membershipsTable.userId, role: membershipsTable.role,
    teamId: teamsTable.id, teamName: teamsTable.name, billingTier: teamsTable.tier,
    grant: { tier: complimentaryAccessTable.tier, expiresAt: complimentaryAccessTable.expiresAt },
    pilotExpiry: pilotAccessTable.expiresAt,
  }).from(membershipsTable).innerJoin(teamsTable, eq(teamsTable.id, membershipsTable.teamId))
    .leftJoin(complimentaryAccessTable, eq(complimentaryAccessTable.teamId, teamsTable.id))
    .leftJoin(pilotAccessTable, eq(pilotAccessTable.teamId, teamsTable.id))
    .where(inArray(membershipsTable.userId, page.map(user => user.id))).orderBy(asc(teamsTable.name)) : [];

  const now = new Date();
  const showPilot = pilotEnabled();
  res.json({
    users: page.map(user => ({
      ...user,
      teams: memberships.filter(membership => membership.userId === user.id).map(({ userId, pilotExpiry, grant, ...team }) => {
        const pilotExpiresAt = showPilot ? pilotExpiry : null;
        return {
          ...team, pilotExpiresAt,
          ...resolveComplimentaryAccess(effectivePilotTier(team.billingTier, pilotExpiresAt, now), grant?.tier ? grant : undefined, now),
        };
      }),
    })),
    hasMore: users.length > pageSize,
  });
});

const teamsQuery = listQuery.extend({ filter: z.enum(teamFilters).default("all") });

router.get("/platform-admin/teams", async (req, res) => {
  const query = teamsQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid search" });
    return;
  }
  res.json(await loadAdminTeams({ ...query.data, pageSize }));
});

router.get("/platform-admin/access-events", async (req, res) => {
  const query = listQuery.pick({ offset: true }).safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid page" });
    return;
  }
  // Team oder Admin können inzwischen gelöscht sein; der Eintrag bleibt trotzdem sichtbar.
  const events = await db.select({
    id: complimentaryAccessEventsTable.id, action: complimentaryAccessEventsTable.action,
    tier: complimentaryAccessEventsTable.tier, expiresAt: complimentaryAccessEventsTable.expiresAt,
    reason: complimentaryAccessEventsTable.reason, createdAt: complimentaryAccessEventsTable.createdAt,
    teamName: teamsTable.name, adminEmail: usersTable.email,
  }).from(complimentaryAccessEventsTable)
    .leftJoin(teamsTable, eq(teamsTable.id, complimentaryAccessEventsTable.teamId))
    .leftJoin(usersTable, eq(usersTable.id, complimentaryAccessEventsTable.adminId))
    .orderBy(desc(complimentaryAccessEventsTable.createdAt), asc(complimentaryAccessEventsTable.id))
    .limit(pageSize + 1).offset(query.data.offset);
  res.json({ events: events.slice(0, pageSize), hasMore: events.length > pageSize });
});

const reason = z.string().trim().min(3).max(500);
const changeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("grant"), reason, tier: z.enum(complimentaryTiers), expiresAt: z.iso.datetime().nullable() }),
  z.object({ action: z.literal("revoke"), reason }),
]);

router.post("/platform-admin/teams/:teamId/complimentary-access", async (req, res) => {
  const change = changeSchema.safeParse(req.body);
  if (!req.is("application/json") || !change.success) {
    res.status(400).json({ error: "Invalid access change" });
    return;
  }
  const { teamId } = req.params;
  const adminId = req.user!.id;
  const input = change.data;
  const expiresAt = input.action === "grant" && input.expiresAt ? new Date(input.expiresAt) : null;
  if (expiresAt && expiresAt <= new Date()) {
    res.status(400).json({ error: "Expiry must be in the future" });
    return;
  }

  const found = await db.transaction(async tx => {
    const [team] = await tx.select({ id: teamsTable.id }).from(teamsTable)
      .where(eq(teamsTable.id, teamId)).for("update");
    if (!team) return false;

    const [existing] = await tx.select().from(complimentaryAccessTable)
      .where(eq(complimentaryAccessTable.teamId, teamId));
    if (input.action === "grant") {
      if (existing?.tier === input.tier && existing.expiresAt?.getTime() === expiresAt?.getTime()) return true;
      await tx.insert(complimentaryAccessTable).values({ teamId, tier: input.tier, expiresAt })
        .onConflictDoUpdate({ target: complimentaryAccessTable.teamId, set: { tier: input.tier, expiresAt } });
      await tx.insert(complimentaryAccessEventsTable).values({
        teamId, adminId, action: input.action, tier: input.tier, expiresAt, reason: input.reason,
      });
    } else if (existing) {
      await tx.delete(complimentaryAccessTable).where(eq(complimentaryAccessTable.teamId, teamId));
      await tx.insert(complimentaryAccessEventsTable).values({
        teamId, adminId, action: input.action, tier: existing.tier, expiresAt: existing.expiresAt, reason: input.reason,
      });
    }
    return true;
  });
  if (!found) {
    res.status(404).json({ error: "Team not found" });
    return;
  }
  res.status(204).end();
});

const handleAdminError: ErrorRequestHandler = (_error, req, res, _next) => {
  // Datenbankfehler können gebundene Namen, E-Mails oder Gründe enthalten.
  req.log?.error("Platform admin operation failed");
  res.status(500).json({ error: "Platform admin operation failed" });
};
router.use("/platform-admin", handleAdminError);

export default router;
