import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, teamsTable, membershipsTable, usersTable } from "@workspace/db";
import { parseParam, requireTeamMembership, requireHeadCoachAccess } from "../lib/authorization";
import { z } from "zod/v4";
import pilotRouter from "./pilot";
import { teamPlan } from "../lib/planFeatures";
import { teamAccess } from "../lib/teamAccess";

const router: IRouter = Router();

const createTeamSchema = z.object({
  name: z.string().min(1).max(255),
  clubName: z.string().max(255).optional(),
  coachName: z.string().max(255).optional(),
  logoUrl: z.string().url().optional(),
  teamColors: z.any().optional(),
});

const updateTeamSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  clubName: z.string().max(255).nullable().optional(),
  coachName: z.string().max(255).nullable().optional(),
  logoUrl: z.string().url().nullable().optional(),
  teamColors: z.any().optional(),
});

/** Players do not see how the team is billed. */
async function teamFor(role: string, team: typeof teamsTable.$inferSelect) {
  const plan = await teamPlan(team);
  if (role !== "player") return { ...team, ...plan };
  const { stripeCustomerId: _customer, stripeSubscriptionId: _subscription, stripeSubscriptionStatus: _status, ...shared } = team;
  return { ...shared, ...plan };
}

router.get("/teams", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const memberships = await db
    .select()
    .from(membershipsTable)
    .where(eq(membershipsTable.userId, req.user!.id));

  if (memberships.length === 0) {
    res.json([]);
    return;
  }

  const allTeams = [];
  for (const m of memberships) {
    const [team] = await db
      .select()
      .from(teamsTable)
      .where(eq(teamsTable.id, m.teamId));
    if (team) allTeams.push(await teamFor(m.role, team));
  }

  res.json(allTeams);
});

router.post("/teams", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const parsed = createTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }
  const { name, clubName, coachName, logoUrl, teamColors } = parsed.data;
  const ownerId = req.user!.id;

  // Gratis ist ein Team pro Trainer, wie auf der Preisseite. Bezahlte Teams zählen nicht mit, bestehende bleiben.
  // Auch ein Team, in dem jemand nicht mehr Mitglied ist, zählt nicht: Es fehlt in der eigenen Teamliste.
  // Tarife brauchen den gemeinsamen Verbindungspool, darum vor der Transaktion lesen.
  const paid = new Set<string>();
  for (const owned of await db.select().from(teamsTable).where(eq(teamsTable.ownerId, ownerId))) {
    if ((await teamAccess(owned.id, owned.tier)).effectiveTier !== "free") paid.add(owned.id);
  }

  const { team, freeTeams } = await db.transaction(async (tx) => {
    // Kontozeile sperren: Von zwei gleichzeitigen Anfragen legt nur eine das Gratisteam an.
    await tx.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, ownerId)).for("no key update");
    const owned = await tx.select({ id: teamsTable.id }).from(teamsTable)
      .innerJoin(membershipsTable, and(eq(membershipsTable.teamId, teamsTable.id), eq(membershipsTable.userId, ownerId)))
      .where(eq(teamsTable.ownerId, ownerId));
    const freeTeams = owned.filter(t => !paid.has(t.id)).length;
    if (freeTeams > 0) return { freeTeams };

    const [team] = await tx
      .insert(teamsTable)
      .values({
        name: name.trim(),
        clubName: clubName || null,
        coachName: coachName || null,
        logoUrl: logoUrl || null,
        teamColors: teamColors || null,
        ownerId,
      })
      .returning();
    await tx.insert(membershipsTable).values({ userId: ownerId, teamId: team.id, role: "head_coach" });
    return { team, freeTeams };
  });
  if (!team) {
    res.status(403).json({ error: "Plan limit reached", limit: 1, current: freeTeams, tier: "free", entityType: "teams" });
    return;
  }

  res.status(201).json({ ...team, ...await teamPlan(team) });
});

router.get("/teams/:teamId", async (req, res): Promise<void> => {
  const membership = await requireTeamMembership(req, res);
  if (!membership) return;
  const { teamId, role } = membership;

  const [team] = await db
    .select()
    .from(teamsTable)
    .where(eq(teamsTable.id, teamId));
  if (!team) {
    res.status(404).json({ error: "Team not found" });
    return;
  }
  res.json(await teamFor(role, team));
});

router.patch("/teams/:teamId", async (req, res): Promise<void> => {
  const teamId = await requireHeadCoachAccess(req, res);
  if (!teamId) return;

  const parsed = updateTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const updates: Record<string, unknown> = {};
  const data = parsed.data;
  if (data.name !== undefined) updates.name = data.name;
  if (data.clubName !== undefined) updates.clubName = data.clubName;
  if (data.coachName !== undefined) updates.coachName = data.coachName;
  if (data.logoUrl !== undefined) updates.logoUrl = data.logoUrl;
  if (data.teamColors !== undefined) updates.teamColors = data.teamColors;

  const [team] = await db
    .update(teamsTable)
    .set(updates)
    .where(eq(teamsTable.id, teamId))
    .returning();

  if (!team) {
    res.status(404).json({ error: "Team not found" });
    return;
  }
  res.json({ ...team, ...await teamPlan(team) });
});

router.use(pilotRouter);
export default router;
