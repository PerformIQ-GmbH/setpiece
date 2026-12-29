import { Router, type IRouter } from "express";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { db, shareLinksTable, matchdaysTable, matchdaySetPiecesTable, setPiecesTable, setPieceRolesTable, roleAssignmentsTable, playersTable } from "@workspace/db";
import { requireCoachAccess, requireHeadCoachAccess, requireTeamMembership, parseParam } from "../lib/authorization";
import { createWithinPlan, type Transaction } from "../lib/entitlements";
import { suggestAssignments, type SuggestionMode } from "../lib/roleSuitability";
import { z } from "zod/v4";
import { teamPlayerContent } from "../lib/variantContent";

const router: IRouter = Router();

// Das Datumsfeld schickt «2027-03-06», leer bedeutet ohne Datum.
const dateInput = z.string().refine(value => !value || !Number.isNaN(Date.parse(value)), "Invalid date");

const createMatchdaySchema = z.object({
  title: z.string().min(1).max(255),
  date: dateInput.optional(),
  opponent: z.string().max(255).optional(),
  notes: z.string().optional(),
  copyFrom: z.object({
    matchdayId: z.string().min(1),
    setPieceIds: z.array(z.string().min(1)).max(100),
  }).optional(),
});

const squadSchema = z.object({
  starters: z.array(z.string().min(1)).max(50),
  bench: z.array(z.string().min(1)).max(50),
  takers: z.object({
    penalty: z.array(z.string().min(1)).max(3),
    directFreeKick: z.array(z.string().min(1)).max(3),
  }).optional(),
  marking: z.array(z.object({
    playerId: z.string().min(1),
    number: z.number().int().min(1).max(99),
    hint: z.string().max(60).optional(),
  })).max(30).optional(),
});

const updateMatchdaySchema = z.object({
  title: z.string().min(1).max(255).optional(),
  date: dateInput.nullable().optional(),
  opponent: z.string().max(255).nullable().optional(),
  notes: z.string().nullable().optional(),
  squad: squadSchema.nullable().optional(),
});

const addSetPieceSchema = z.object({
  setPieceId: z.string().min(1),
  sortOrder: z.number().int().optional(),
});

const removeSetPieceSchema = z.object({
  setPieceId: z.string().min(1),
});

/** Notes and line-up are for the coaches. */
function matchdayFor(role: string, matchday: typeof matchdaysTable.$inferSelect) {
  return role === "player" ? { ...matchday, notes: null, squad: null } : matchday;
}

/** Set pieces and line-up another matchday starts with. Undefined if that matchday does not exist in this team. */
async function readForCopy(tx: Transaction, teamId: string, { matchdayId, setPieceIds }: { matchdayId: string; setPieceIds: string[] }) {
  // Same order as adding and deleting: set pieces first, by id, then the matchday.
  const pieces = await tx
    .select({ id: setPiecesTable.id, status: setPiecesTable.status })
    .from(setPiecesTable)
    .where(and(inArray(setPiecesTable.id, setPieceIds), eq(setPiecesTable.teamId, teamId)))
    .orderBy(setPiecesTable.id)
    .for("update");
  const [source] = await tx
    .select()
    .from(matchdaysTable)
    .where(and(eq(matchdaysTable.id, matchdayId), eq(matchdaysTable.teamId, teamId)))
    .for("update");
  if (!source) return undefined;
  const entries = await tx.select().from(matchdaySetPiecesTable).where(eq(matchdaySetPiecesTable.matchdayId, matchdayId));
  const copied = [...new Set(setPieceIds)].flatMap(id => entries.some(entry => entry.setPieceId === id) ? pieces.find(piece => piece.id === id) ?? [] : []);
  if (!source.squad) return { pieces: copied, squad: null };

  const active = await tx.select({ id: playersTable.id }).from(playersTable)
    .where(and(eq(playersTable.teamId, teamId), eq(playersTable.status, "active")));
  const available = (ids: string[] = []) => ids.filter(id => active.some(player => player.id === id));
  const { starters, bench, takers } = source.squad;
  return {
    pieces: copied,
    squad: {
      starters: available(starters),
      bench: available(bench),
      ...(takers && { takers: { penalty: available(takers.penalty), directFreeKick: available(takers.directFreeKick) } }),
    },
  };
}

router.get("/teams/:teamId/matchdays", async (req, res): Promise<void> => {
  const membership = await requireTeamMembership(req, res);
  if (!membership) return;
  const { teamId, role } = membership;

  const matchdays = await db
    .select()
    .from(matchdaysTable)
    .where(eq(matchdaysTable.teamId, teamId));
  res.json(matchdays.map((matchday) => matchdayFor(role, matchday)));
});

router.post("/teams/:teamId/matchdays", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = createMatchdaySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }
  const { title, date, opponent, notes, copyFrom } = parsed.data;

  const created = await createWithinPlan(teamId, "matchdays", res, async (tx) => {
    const copy = copyFrom && await readForCopy(tx, teamId, copyFrom);
    if (copyFrom && !copy) return undefined;
    const [matchday] = await tx
      .insert(matchdaysTable)
      .values({
        teamId,
        title,
        date: date ? new Date(date) : null,
        opponent: opponent || null,
        notes: notes || null,
        squad: copy?.squad ?? null,
      })
      .returning();
    if (copy?.pieces.length) {
      await tx.insert(matchdaySetPiecesTable).values(copy.pieces.map(piece => ({ matchdayId: matchday.id, setPieceId: piece.id })));
      // As when added one by one: a draft stays a draft.
      const ready = copy.pieces.filter(piece => piece.status === "ready").map(piece => piece.id);
      await tx.update(setPiecesTable).set({ status: "active_matchday" }).where(inArray(setPiecesTable.id, ready));
    }
    return matchday;
  });
  if (created === null) return;
  if (!created) { res.status(404).json({ error: "Matchday to copy from not found" }); return; }
  res.status(201).json(created);
});

router.get("/teams/:teamId/matchdays/:matchdayId", async (req, res): Promise<void> => {
  const membership = await requireTeamMembership(req, res);
  if (!membership) return;
  const { teamId, role } = membership;

  const matchdayId = parseParam(req.params.matchdayId);
  const [matchday] = await db
    .select()
    .from(matchdaysTable)
    .where(and(eq(matchdaysTable.id, matchdayId), eq(matchdaysTable.teamId, teamId)));

  if (!matchday) {
    res.status(404).json({ error: "Matchday not found" });
    return;
  }

  const mdSetPieces = await db
    .select()
    .from(matchdaySetPiecesTable)
    .where(eq(matchdaySetPiecesTable.matchdayId, matchdayId));

  const setPieces = [];
  for (const mdsp of mdSetPieces) {
    const [sp] = await db
      .select()
      .from(setPiecesTable)
      .where(and(eq(setPiecesTable.id, mdsp.setPieceId), eq(setPiecesTable.teamId, teamId)));
    const visible = sp && role === "player" ? teamPlayerContent(sp)?.piece : sp;
    if (visible) setPieces.push(visible);
  }

  res.json({ ...matchdayFor(role, matchday), setPieces });
});

router.patch("/teams/:teamId/matchdays/:matchdayId", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = updateMatchdaySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const matchdayId = parseParam(req.params.matchdayId);
  const data = parsed.data;
  const updates: Record<string, unknown> = {};
  if (data.title !== undefined) updates.title = data.title;
  if (data.date !== undefined) updates.date = data.date ? new Date(data.date) : null;
  if (data.opponent !== undefined) updates.opponent = data.opponent;
  if (data.notes !== undefined) updates.notes = data.notes;
  if (data.squad !== undefined) updates.squad = data.squad;

  const [matchday] = await db
    .update(matchdaysTable)
    .set(updates)
    .where(and(eq(matchdaysTable.id, matchdayId), eq(matchdaysTable.teamId, teamId)))
    .returning();

  if (!matchday) {
    res.status(404).json({ error: "Matchday not found" });
    return;
  }
  res.json(matchday);
});

router.delete("/teams/:teamId/matchdays/:matchdayId", async (req, res): Promise<void> => {
  const teamId = await requireHeadCoachAccess(req, res);
  if (!teamId) return;

  const matchdayId = parseParam(req.params.matchdayId);
  const deleted = await db.transaction(async (tx) => {
    // Set pieces first and in a fixed order, like adding and removing them. Simultaneous changes then wait instead of blocking each other.
    await tx
      .select({ id: setPiecesTable.id })
      .from(setPiecesTable)
      .innerJoin(matchdaySetPiecesTable, eq(matchdaySetPiecesTable.setPieceId, setPiecesTable.id))
      .where(and(eq(matchdaySetPiecesTable.matchdayId, matchdayId), eq(setPiecesTable.teamId, teamId)))
      .orderBy(setPiecesTable.id)
      .for("update", { of: setPiecesTable });
    // Locking the matchday waits for a set piece that is being added right now, so it is part of the list below.
    const [matchday] = await tx
      .select({ id: matchdaysTable.id })
      .from(matchdaysTable)
      .where(and(eq(matchdaysTable.id, matchdayId), eq(matchdaysTable.teamId, teamId)))
      .for("update");
    if (!matchday) return undefined;
    const entries = await tx.select().from(matchdaySetPiecesTable).where(eq(matchdaySetPiecesTable.matchdayId, matchdayId));
    await tx.delete(matchdaysTable).where(eq(matchdaysTable.id, matchdayId));
    // Its player links would open an empty page and keep counting towards the plan limit.
    await tx
      .update(shareLinksTable)
      .set({ revokedAt: new Date() })
      .where(and(eq(shareLinksTable.teamId, teamId), eq(shareLinksTable.matchdayScope, matchdayId), isNull(shareLinksTable.revokedAt)));
    // Same as removing them one by one: ready again unless another matchday still uses them.
    const setPieceIds = entries.map(entry => entry.setPieceId);
    const stillUsed = await tx.select().from(matchdaySetPiecesTable).where(inArray(matchdaySetPiecesTable.setPieceId, setPieceIds));
    await tx
      .update(setPiecesTable)
      .set({ status: "ready" })
      .where(and(
        inArray(setPiecesTable.id, setPieceIds.filter(id => !stillUsed.some(entry => entry.setPieceId === id))),
        eq(setPiecesTable.status, "active_matchday"),
      ));
    return matchday;
  });

  if (!deleted) {
    res.status(404).json({ error: "Matchday not found" });
    return;
  }
  res.sendStatus(204);
});

router.post("/teams/:teamId/matchdays/:matchdayId/set-pieces", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = addSetPieceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const matchdayId = parseParam(req.params.matchdayId);
  const { setPieceId, sortOrder } = parsed.data;

  const [matchday] = await db
    .select()
    .from(matchdaysTable)
    .where(and(eq(matchdaysTable.id, matchdayId), eq(matchdaysTable.teamId, teamId)));
  if (!matchday) {
    res.status(404).json({ error: "Matchday not found" });
    return;
  }

  const entry = await db.transaction(async (tx) => {
    const [sp] = await tx
      .select()
      .from(setPiecesTable)
      .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId))).for("update");
    if (!sp) return undefined;
    // The lock above makes a double click wait here and find the first entry.
    const [existing] = await tx.select().from(matchdaySetPiecesTable)
      .where(and(eq(matchdaySetPiecesTable.matchdayId, matchdayId), eq(matchdaySetPiecesTable.setPieceId, setPieceId)));
    if (existing) return existing;

    const [entry] = await tx
      .insert(matchdaySetPiecesTable)
      .values({
        matchdayId,
        setPieceId,
        sortOrder: sortOrder ?? 0,
      })
      .returning();

    // Matchday membership never publishes or revives a withdrawn draft.
    if (sp.status === "ready") await tx
      .update(setPiecesTable)
      .set({ status: "active_matchday" })
      .where(eq(setPiecesTable.id, setPieceId));

    return entry;
  });
  if (!entry) { res.status(404).json({ error: "Set piece not found in this team" }); return; }
  res.status(201).json(entry);
});

router.delete("/teams/:teamId/matchdays/:matchdayId/set-pieces", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = removeSetPieceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const matchdayId = parseParam(req.params.matchdayId);
  const { setPieceId } = parsed.data;

  const [matchday] = await db
    .select()
    .from(matchdaysTable)
    .where(and(eq(matchdaysTable.id, matchdayId), eq(matchdaysTable.teamId, teamId)));
  if (!matchday) {
    res.status(404).json({ error: "Matchday not found" });
    return;
  }

  const found = await db.transaction(async (tx) => {
    const [sp] = await tx.select().from(setPiecesTable)
      .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId))).for("update");
    if (!sp) return false;
    const [entry] = await tx.select().from(matchdaySetPiecesTable)
      .where(and(eq(matchdaySetPiecesTable.matchdayId, matchdayId), eq(matchdaySetPiecesTable.setPieceId, setPieceId)));
    if (!entry) return true;

    await tx
      .delete(matchdaySetPiecesTable)
      .where(
        and(
          eq(matchdaySetPiecesTable.matchdayId, matchdayId),
          eq(matchdaySetPiecesTable.setPieceId, setPieceId),
        ),
      );

    const remaining = await tx
      .select()
      .from(matchdaySetPiecesTable)
      .where(eq(matchdaySetPiecesTable.setPieceId, setPieceId));

    if (remaining.length === 0 && sp.status === "active_matchday") {
      await tx
        .update(setPiecesTable)
        .set({ status: "ready" })
        .where(eq(setPiecesTable.id, setPieceId));
    }

    return true;
  });
  if (!found) { res.status(404).json({ error: "Set piece not found in this team" }); return; }
  res.sendStatus(204);
});

const suggestionsSchema = z.object({
  starterPlayerIds: z.array(z.string().min(1)).max(50).optional(),
  benchPlayerIds: z.array(z.string().min(1)).max(50).optional(),
  setPieceIds: z.array(z.string().min(1)).max(100).optional(),
  mode: z.enum(["fill_empty", "replace_all"]).optional(),
});

router.post(
  "/teams/:teamId/matchdays/:matchdayId/assignment-suggestions",
  async (req, res): Promise<void> => {
    const teamId = await requireCoachAccess(req, res);
    if (!teamId) return;

    const parsed = suggestionsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
      return;
    }

    const matchdayId = parseParam(req.params.matchdayId);
    const setPieceFilter = parsed.data.setPieceIds;
    const mode: SuggestionMode = parsed.data.mode ?? "fill_empty";

    // Verify matchday belongs to team.
    const [matchday] = await db
      .select()
      .from(matchdaysTable)
      .where(and(eq(matchdaysTable.id, matchdayId), eq(matchdaysTable.teamId, teamId)));
    if (!matchday) {
      res.status(404).json({ error: "Matchday not found" });
      return;
    }

    // Fall back to the matchday's persisted squad when the caller didn't
    // provide one. This lets coaches lock in their starting XI + bench once
    // and have every "Suggest assignments" call use it by default.
    const persistedSquad = matchday.squad ?? null;
    const starterPlayerIds = parsed.data.starterPlayerIds ?? persistedSquad?.starters ?? [];
    const benchPlayerIds = parsed.data.benchPlayerIds ?? persistedSquad?.bench ?? [];

    if (starterPlayerIds.length === 0) {
      res.status(400).json({
        error:
          "No starters provided and this matchday has no saved squad. Pick a starting XI first.",
      });
      return;
    }

    // Reject overlap between starters and bench.
    const starterSet = new Set(starterPlayerIds);
    const overlap = benchPlayerIds.filter(id => starterSet.has(id));
    if (overlap.length > 0) {
      res.status(400).json({
        error: "starterPlayerIds and benchPlayerIds must not overlap",
        overlap,
      });
      return;
    }

    // Load players (only those in this team).
    const allRequestedIds = [...starterPlayerIds, ...benchPlayerIds];
    const players = allRequestedIds.length
      ? await db
          .select()
          .from(playersTable)
          .where(and(eq(playersTable.teamId, teamId), inArray(playersTable.id, allRequestedIds)))
      : [];

    if (players.length === 0) {
      res.status(400).json({ error: "No valid players in this team for the supplied ids" });
      return;
    }

    const mapPlayer = (p: typeof players[number]) => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      shirtNumber: p.shirtNumber,
      dominantFoot: p.dominantFoot,
      height: p.height,
      status: p.status,
      tags: p.tags,
      headingStrength: p.headingStrength,
      speed: p.speed,
    });
    const starterPlayers = players.filter(p => starterSet.has(p.id)).map(mapPlayer);
    const benchPlayers = players.filter(p => !starterSet.has(p.id)).map(mapPlayer);

    // Load set pieces in this matchday.
    const mdSetPieces = await db
      .select()
      .from(matchdaySetPiecesTable)
      .where(eq(matchdaySetPiecesTable.matchdayId, matchdayId));

    if (mdSetPieces.length === 0) {
      res.json({ matchdayId, mode, setPieces: [], playersConsidered: players.length });
      return;
    }

    let setPieceIds = mdSetPieces.map(m => m.setPieceId);
    if (setPieceFilter && setPieceFilter.length > 0) {
      const filterSet = new Set(setPieceFilter);
      setPieceIds = setPieceIds.filter(id => filterSet.has(id));
    }
    const setPieceRows = setPieceIds.length
      ? await db
          .select()
          .from(setPiecesTable)
          .where(and(eq(setPiecesTable.teamId, teamId), inArray(setPiecesTable.id, setPieceIds)))
      : [];

    const allRoles = setPieceRows.length
      ? await db
          .select()
          .from(setPieceRolesTable)
          .where(inArray(setPieceRolesTable.setPieceId, setPieceRows.map(s => s.id)))
      : [];

    const roleIds = allRoles.map(r => r.id);
    const allAssignments = roleIds.length
      ? await db
          .select()
          .from(roleAssignmentsTable)
          .where(inArray(roleAssignmentsTable.roleId, roleIds))
      : [];

    const sortOrderById = new Map(mdSetPieces.map(m => [m.setPieceId, m.sortOrder ?? 0]));
    const orderedSetPieces = [...setPieceRows].sort(
      (a, b) => (sortOrderById.get(a.id) ?? 0) - (sortOrderById.get(b.id) ?? 0),
    );

    const input = {
      mode,
      starterPlayers,
      benchPlayers,
      setPieces: orderedSetPieces.map(sp => ({
        id: sp.id,
        title: sp.title,
        roles: allRoles
          .filter(r => r.setPieceId === sp.id)
          .map(r => ({
            id: r.id,
            name: r.name,
            description: r.description,
            coachingPoint: r.coachingPoint,
            startPosition: r.startPosition as { x?: number | null; y?: number | null } | null,
          })),
        existingAssignments: allAssignments
          .filter(a => allRoles.some(r => r.id === a.roleId && r.setPieceId === sp.id))
          .map(a => ({ roleId: a.roleId, playerId: a.playerId })),
      })),
    };

    const setPieces = suggestAssignments(input);

    res.json({
      matchdayId,
      mode,
      playersConsidered: players.length,
      starterCount: starterPlayers.length,
      benchCount: benchPlayers.length,
      setPieces,
    });
  },
);

export default router;
