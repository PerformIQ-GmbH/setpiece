import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, matchdaysTable, playersTable, roleAssignmentsTable } from "@workspace/db";
import { requireCoachAccess, requireHeadCoachAccess, parseParam } from "../lib/authorization";
import { createWithinPlan } from "../lib/entitlements";
import { z } from "zod/v4";

const router: IRouter = Router();

const createPlayerSchema = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  shirtNumber: z.number().int().min(1).max(99).nullish(),
  dominantFoot: z.enum(["left", "right", "both"]).nullish(),
  height: z.number().min(100).max(230).nullish(),
  status: z.enum(["active", "injured", "suspended", "inactive"]).optional(),
  tags: z.array(z.string()).optional(),
  headingStrength: z.number().int().min(1).max(10).nullish(),
  speed: z.number().int().min(1).max(10).nullish(),
  notes: z.string().nullish(),
});

const updatePlayerSchema = createPlayerSchema.partial();

const listPlayersQuerySchema = z.object({
  status: z.enum(["active", "injured", "suspended", "inactive"]).optional(),
  search: z.string().max(100).optional(),
  tag: z.string().max(50).optional(),
});

router.get("/teams/:teamId/players", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const qParsed = listPlayersQuerySchema.safeParse(req.query);
  if (!qParsed.success) {
    res.status(400).json({ error: "Invalid query parameters", details: qParsed.error.issues });
    return;
  }

  let players = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.teamId, teamId));

  const statusFilter = qParsed.data.status;
  const searchFilter = qParsed.data.search;
  const tagFilter = qParsed.data.tag;

  if (statusFilter) {
    players = players.filter((p) => p.status === statusFilter);
  }
  if (searchFilter) {
    const s = searchFilter.toLowerCase();
    players = players.filter(
      (p) =>
        p.firstName.toLowerCase().includes(s) ||
        p.lastName.toLowerCase().includes(s),
    );
  }
  if (tagFilter) {
    players = players.filter((p) => p.tags && p.tags.includes(tagFilter));
  }

  res.json(players);
});

router.post("/teams/:teamId/players", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = createPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }
  const data = parsed.data;

  const created = await createWithinPlan(teamId, "players", res, (tx) => tx
    .insert(playersTable)
    .values({
      teamId,
      firstName: data.firstName,
      lastName: data.lastName,
      shirtNumber: data.shirtNumber ?? null,
      dominantFoot: data.dominantFoot ?? null,
      height: data.height ?? null,
      status: data.status ?? "active",
      tags: data.tags ?? null,
      headingStrength: data.headingStrength ?? null,
      speed: data.speed ?? null,
      notes: data.notes ?? null,
    })
    .returning());
  if (created) res.status(201).json(created[0]);
});

router.get("/teams/:teamId/players/:playerId", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const playerId = parseParam(req.params.playerId);
  const [player] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.teamId, teamId)));
  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  res.json(player);
});

router.patch("/teams/:teamId/players/:playerId", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = updatePlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const playerId = parseParam(req.params.playerId);
  const updates: Record<string, unknown> = {};
  const data = parsed.data;
  const fields = ["firstName", "lastName", "shirtNumber", "dominantFoot", "height", "status", "tags", "headingStrength", "speed", "notes"] as const;
  for (const f of fields) {
    if (data[f] !== undefined) updates[f] = data[f];
  }

  const [player] = await db
    .update(playersTable)
    .set(updates)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.teamId, teamId)))
    .returning();

  if (!player) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  res.json(player);
});

router.delete("/teams/:teamId/players/:playerId", async (req, res): Promise<void> => {
  const teamId = await requireHeadCoachAccess(req, res);
  if (!teamId) return;

  const playerId = parseParam(req.params.playerId);
  const ownPlayer = and(eq(playersTable.id, playerId), eq(playersTable.teamId, teamId));
  const deleted = await db.transaction(async (tx) => {
    const [player] = await tx.select({ id: playersTable.id }).from(playersTable).where(ownPlayer).for("update");
    if (!player) return false;
    // The backup reference has no ON DELETE rule, so it would block the delete.
    await tx.update(roleAssignmentsTable).set({ backupPlayerId: null }).where(eq(roleAssignmentsTable.backupPlayerId, playerId));
    // The matchday line-ups keep plain ids; a deleted player would still count there and could not be removed.
    const matchdays = await tx.select({ id: matchdaysTable.id, squad: matchdaysTable.squad }).from(matchdaysTable)
      .where(eq(matchdaysTable.teamId, teamId)).for("update");
    const without = (ids: string[]) => ids.filter(id => id !== playerId);
    for (const { id, squad } of matchdays) {
      if (!squad || !JSON.stringify(squad).includes(JSON.stringify(playerId))) continue;
      const { starters, bench, takers, marking } = squad;
      await tx.update(matchdaysTable).set({ squad: {
        ...squad, starters: without(starters), bench: without(bench),
        ...(takers && { takers: { penalty: without(takers.penalty), directFreeKick: without(takers.directFreeKick) } }),
        ...(marking && { marking: marking.filter(entry => entry.playerId !== playerId) }),
      } }).where(eq(matchdaysTable.id, id));
    }
    await tx.delete(playersTable).where(ownPlayer);
    return true;
  });

  if (!deleted) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
