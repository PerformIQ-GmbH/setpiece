import { Router, type IRouter, type Request } from "express";
import { eq, and, isNull, sql, gt, or } from "drizzle-orm";
import crypto from "crypto";
import { db, teamInvitesTable, teamsTable, playersTable, playerJoinKeysTable } from "@workspace/db";
import { requireCoachAccess, parseParam } from "../lib/authorization";
import { getTierLimits } from "../lib/entitlements";
import { z } from "zod/v4";
import { teamAccess } from "../lib/teamAccess";
import { STANDARD_PROFILE_TAGS, SELF_REPORTED_TAG } from "../lib/roleSuitability";

const router: IRouter = Router();
const JOIN_COOKIE = "setpiece_join";
const JOIN_COOKIE_MAX_AGE = 365 * 24 * 60 * 60 * 1000;

function joinKey(req: Request): string | undefined {
  const key = req.cookies?.[JOIN_COOKIE];
  return typeof key === "string" && /^[a-f0-9]{64}$/.test(key) ? key : undefined;
}

function teamJoinHash(teamId: string, key: string): string {
  return crypto.createHash("sha256").update(teamId).update(":").update(key).digest("hex");
}

function normalizedName(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function inviteAvailable(invite: typeof teamInvitesTable.$inferSelect): boolean {
  return !invite.revokedAt &&
    (!invite.expiresAt || invite.expiresAt > new Date()) &&
    (invite.maxUses === null || invite.useCount < invite.maxUses);
}

async function findInvite(token: string) {
  const [invite] = await db.select().from(teamInvitesTable).where(eq(teamInvitesTable.token, token));
  return invite;
}

async function findJoinedPlayer(database: Pick<typeof db, "select">, teamId: string, joinKeyHash: string) {
  const [player] = await database.select({ id: playersTable.id }).from(playerJoinKeysTable)
    .innerJoin(playersTable, eq(playersTable.id, playerJoinKeysTable.playerId))
    .where(and(eq(playersTable.teamId, teamId), eq(playerJoinKeysTable.keyHash, joinKeyHash)));
  return Boolean(player);
}

const createInviteSchema = z.object({
  expiresInHours: z.number().int().min(1).max(720).optional(),
  maxUses: z.number().int().min(1).max(500).optional(),
});

const joinPlayerSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  shirtNumber: z.number().int().min(1).max(99).optional(),
  // Standard-Profil: Pflicht (Entscheid Vince 25.11.2026), damit Rollenvorschläge Daten haben.
  dominantFoot: z.enum(["left", "right", "both"]),
  height: z.number().int().min(100).max(230),
  headingStrength: z.number().int().min(1).max(10),
  speed: z.number().int().min(1).max(10),
  tags: z.array(z.enum(STANDARD_PROFILE_TAGS)).min(1).max(STANDARD_PROFILE_TAGS.length),
});

router.post("/teams/:teamId/invites", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = createInviteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = parsed.data.expiresInHours
    ? new Date(Date.now() + parsed.data.expiresInHours * 60 * 60 * 1000)
    : null;

  const [invite] = await db
    .insert(teamInvitesTable)
    .values({
      teamId,
      token,
      maxUses: parsed.data.maxUses ?? null,
      expiresAt,
    })
    .returning();

  res.status(201).json(invite);
});

router.get("/teams/:teamId/invites", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const invites = await db
    .select()
    .from(teamInvitesTable)
    .where(
      and(
        eq(teamInvitesTable.teamId, teamId),
        isNull(teamInvitesTable.revokedAt),
        or(
          isNull(teamInvitesTable.expiresAt),
          gt(teamInvitesTable.expiresAt, new Date())
        ),
        or(
          isNull(teamInvitesTable.maxUses),
          sql`${teamInvitesTable.useCount} < ${teamInvitesTable.maxUses}`
        )
      )
    );

  res.json(invites);
});

router.delete("/teams/:teamId/invites/:inviteId", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const inviteId = parseParam(req.params.inviteId);
  const [revoked] = await db
    .update(teamInvitesTable)
    .set({ revokedAt: new Date() })
    .where(and(eq(teamInvitesTable.id, inviteId), eq(teamInvitesTable.teamId, teamId)))
    .returning();

  if (!revoked) {
    res.status(404).json({ error: "Invite not found" });
    return;
  }
  res.json(revoked);
});

router.get("/join/:token", async (req, res): Promise<void> => {
  const invite = await findInvite(parseParam(req.params.token));
  if (!invite) {
    res.status(404).json({ error: "Invite not found" });
    return;
  }

  const key = joinKey(req);
  const alreadyJoined = Boolean(key && !invite.revokedAt &&
    await findJoinedPlayer(db, invite.teamId, teamJoinHash(invite.teamId, key)));
  if (!alreadyJoined && !inviteAvailable(invite)) {
    res.status(410).json({ error: "Invite is no longer valid" });
    return;
  }

  const [team] = await db
    .select({ name: teamsTable.name, clubName: teamsTable.clubName, logoUrl: teamsTable.logoUrl })
    .from(teamsTable).where(eq(teamsTable.id, invite.teamId));
  if (!team) {
    res.status(404).json({ error: "Team not found" });
    return;
  }

  if (!key) {
    res.cookie(JOIN_COOKIE, crypto.randomBytes(32).toString("hex"), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/join",
      maxAge: JOIN_COOKIE_MAX_AGE,
    });
  }

  res.json({ teamName: team.name, clubName: team.clubName, logoUrl: team.logoUrl, alreadyJoined });
});

router.post("/join/:token", async (req, res): Promise<void> => {
  const parsed = joinPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const key = joinKey(req);
  if (!key) {
    res.status(400).json({ error: "Join requires a browser cookie", code: "JOIN_BROWSER_REQUIRED" });
    return;
  }

  const invite = await findInvite(parseParam(req.params.token));
  if (!invite) {
    res.status(404).json({ error: "Invite not found" });
    return;
  }
  if (invite.revokedAt) {
    res.status(410).json({ error: "Invite is no longer valid" });
    return;
  }
  const { teamId, id: inviteId } = invite;
  const joinKeyHash = teamJoinHash(teamId, key);
  // Entitlements use the shared pool. Resolve them before reserving a transaction connection.
  const [team] = await db.select({ tier: teamsTable.tier }).from(teamsTable).where(eq(teamsTable.id, teamId));
  if (!team) {
    res.status(404).json({ error: "Team not found" });
    return;
  }
  const { effectiveTier } = await teamAccess(teamId, team.tier);
  const limits = getTierLimits(effectiveTier);
  const data = parsed.data;
  const firstName = normalizedName(data.firstName);
  const lastName = normalizedName(data.lastName);

  const result = await db.transaction(async (tx) => {
    // Serialise check-and-create across all invite links for the same team.
    const [team] = await tx.select({ id: teamsTable.id }).from(teamsTable)
      .where(eq(teamsTable.id, teamId)).for("no key update");
    if (!team) return "not_found";

    const [invite] = await tx.select().from(teamInvitesTable)
      .where(eq(teamInvitesTable.id, inviteId)).for("update");
    if (!invite) return "not_found";
    if (invite.revokedAt) return "gone";
    if (await findJoinedPlayer(tx, teamId, joinKeyHash)) return "existing";
    if (!inviteAvailable(invite)) return "gone";

    const roster = await tx.select({ firstName: playersTable.firstName, lastName: playersTable.lastName })
      .from(playersTable).where(eq(playersTable.teamId, teamId));
    if (roster.some(player => normalizedName(player.firstName) === firstName && normalizedName(player.lastName) === lastName)) {
      return "name_conflict";
    }
    if (roster.length >= limits.maxPlayers) return "limit";

    const [player] = await tx.insert(playersTable).values({
      teamId,
      firstName: data.firstName,
      lastName: data.lastName,
      shirtNumber: data.shirtNumber ?? null,
      dominantFoot: data.dominantFoot,
      height: data.height,
      headingStrength: data.headingStrength,
      speed: data.speed,
      tags: [...new Set(data.tags), SELF_REPORTED_TAG],
      status: "active",
    }).returning({ id: playersTable.id });
    await tx.insert(playerJoinKeysTable).values({ playerId: player.id, keyHash: joinKeyHash });
    await tx.update(teamInvitesTable)
      .set({ useCount: sql`${teamInvitesTable.useCount} + 1` })
      .where(eq(teamInvitesTable.id, invite.id));

    return "created";
  });

  switch (result) {
    case "existing":
      res.json({ alreadyJoined: true });
      return;
    case "created":
      res.status(201).json({ alreadyJoined: false });
      return;
    case "not_found":
      res.status(404).json({ error: "Invite not found" });
      return;
    case "gone":
      res.status(410).json({ error: "Invite is no longer valid" });
      return;
    case "name_conflict":
      res.status(409).json({ error: "Please contact your coach to confirm your registration" });
      return;
    case "limit":
      res.status(403).json({ error: "Team player limit reached" });
      return;
  }
});

export default router;
