import { Router, type IRouter } from "express";
import { eq, and, inArray } from "drizzle-orm";
import crypto from "crypto";
import {
  db,
  shareLinksTable,
  teamsTable,
  setPiecesTable,
  setPieceRolesTable,
  roleAssignmentsTable,
  playerReadinessTable,
  quizAttemptsTable,
  playersTable,
  auditEventsTable,
  matchdaysTable,
  matchdaySetPiecesTable,
} from "@workspace/db";
import { requireCoachAccess, requireHeadCoachAccess, requireShareToken, isSetPieceInShareScope, parseParam, type ValidatedShareLink } from "../lib/authorization";
import { createWithinPlan } from "../lib/entitlements";
import { getPlanFeatures, quizIncluded } from "../lib/planFeatures";
import { z } from "zod/v4";
import { playerContent, variantTask, taskScopeAnswer, taskReadiness, aggregateTaskStatus, isVariantBoard } from "../lib/variantContent";

const router: IRouter = Router();

const createShareLinkSchema = z.object({
  playerScope: z.array(z.string()).optional(),
  matchdayScope: z.string().optional(),
  allowedSetPieceIds: z.array(z.string()).optional(),
  expiresAt: z.iso.datetime({ offset: true }).optional(),
});

const markReadySchema = z.object({
  playerId: z.string().min(1),
  setPieceId: z.string().min(1),
  roleId: z.string().optional(),
  variantId: z.string().min(1).optional(),
  contentVersion: z.string().min(1).optional(),
  status: z.enum(["ready", "needs_review"]).optional(),
});

/** Freigegebene Standards eines Links in dessen Reihenfolge. Die Zahl der Abfragen hängt nicht von der Zahl der Standards ab. */
async function sharedPieces(link: ValidatedShareLink) {
  let scope = link.allowedSetPieceIds?.length ? link.allowedSetPieceIds : null;
  if (!scope && link.matchdayScope) {
    const entries = await db.select().from(matchdaySetPiecesTable).where(eq(matchdaySetPiecesTable.matchdayId, link.matchdayScope));
    scope = entries.map(entry => entry.setPieceId);
  }
  const pieces = await db.select().from(setPiecesTable).where(and(
    eq(setPiecesTable.teamId, link.teamId),
    inArray(setPiecesTable.status, ["ready", "active_matchday"]),
    scope ? inArray(setPiecesTable.id, scope) : undefined,
  ));
  const roles = await db.select().from(setPieceRolesTable).where(inArray(setPieceRolesTable.setPieceId, pieces.map(sp => sp.id)));
  const assignments = await db.select().from(roleAssignmentsTable).where(inArray(roleAssignmentsTable.roleId, roles.map(role => role.id)));

  return (scope ?? pieces.map(sp => sp.id)).flatMap(id => {
    const sp = pieces.find(piece => piece.id === id);
    const ownRoles = roles.filter(role => role.setPieceId === id);
    const content = sp && playerContent(sp, ownRoles);
    return content ? [{ sp, content, assignments: ownRoles.flatMap(role => assignments.filter(a => a.roleId === role.id)) }] : [];
  });
}

/** Wer welche Rolle hat, braucht das Spielfeld. Notizen sieht nur die Person selbst, Ersatzspieler niemand. */
function publicAssignment({ backupPlayerId: _backup, notes, ...assignment }: typeof roleAssignmentsTable.$inferSelect, playerId?: string) {
  return assignment.playerId === playerId ? { ...assignment, notes } : assignment;
}

router.get("/teams/:teamId/share-links", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const links = await db
    .select()
    .from(shareLinksTable)
    .where(eq(shareLinksTable.teamId, teamId));
  res.json(links);
});

router.post("/teams/:teamId/share-links", async (req, res): Promise<void> => {
  const teamId = await requireHeadCoachAccess(req, res);
  if (!teamId) return;

  const parsed = createShareLinkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const { playerScope, matchdayScope, allowedSetPieceIds, expiresAt } = parsed.data;
  const token = crypto.randomBytes(32).toString("hex");

  const link = await createWithinPlan(teamId, "share_links", res, async (tx) => {
    const [link] = await tx
      .insert(shareLinksTable)
      .values({
        teamId,
        token,
        playerScope: playerScope || null,
        matchdayScope: matchdayScope || null,
        allowedSetPieceIds: allowedSetPieceIds || null,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        createdBy: req.user!.id,
      })
      .returning();

    await tx.insert(auditEventsTable).values({
      teamId,
      userId: req.user!.id,
      eventType: "share_link_generated",
      entityType: "share_link",
      entityId: link.id,
      metadata: { token: link.token.substring(0, 8) + "..." },
    });
    return link;
  });
  if (link) res.status(201).json(link);
});

router.post("/teams/:teamId/share-links/:linkId/revoke", async (req, res): Promise<void> => {
  const teamId = await requireHeadCoachAccess(req, res);
  if (!teamId) return;

  const linkId = parseParam(req.params.linkId);

  const [link] = await db
    .update(shareLinksTable)
    .set({ revokedAt: new Date() })
    .where(and(eq(shareLinksTable.id, linkId), eq(shareLinksTable.teamId, teamId)))
    .returning();

  if (!link) {
    res.status(404).json({ error: "Share link not found" });
    return;
  }
  res.json(link);
});

router.get("/p/:shareToken", async (req, res): Promise<void> => {
  const link = await requireShareToken(req, res);
  if (!link) return;

  const [team] = await db
    .select()
    .from(teamsTable)
    .where(eq(teamsTable.id, link.teamId));

  if (!team) {
    res.status(404).json({ error: "Team not found" });
    return;
  }

  const teamPlayers = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.teamId, link.teamId));

  const setPiecesResult = (await sharedPieces(link)).map(({ sp, content, assignments }) => {
    const defaultTask = content.roles[0] ? variantTask(content.piece, content.roles[0]) : null;
    return {
      id: sp.id,
      title: content.piece.title,
      category: sp.category,
      status: sp.status,
      previewImageUrl: sp.previewImageUrl,
      media: sp.media ?? [],
      boardData: defaultTask?.boardData ?? (isVariantBoard(content.piece.boardData) ? null : content.piece.boardData),
      publishedVersion: content.publication?.version,
      requiredVariantIds: content.publication?.requiredVariantIds,
      coachingNotes: content.piece.coachingNotes,
      roles: content.roles,
      assignments: assignments.map(assignment => publicAssignment(assignment)),
    };
  });

  const eligiblePlayers = link.playerScope && link.playerScope.length > 0
    ? teamPlayers.filter((p) => link.playerScope!.includes(p.id))
    : teamPlayers;

  res.json({
    team: {
      id: team.id,
      name: team.name,
      clubName: team.clubName,
      logoUrl: team.logoUrl,
      teamColors: team.teamColors,
    },
    players: eligiblePlayers.map((p) => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      shirtNumber: p.shirtNumber,
    })),
    setPieces: setPiecesResult,
    shareScope: link.playerScope && link.playerScope.length > 0 ? "selected" : "all",
  });
});

router.get("/p/:shareToken/player/:playerId", async (req, res): Promise<void> => {
  const link = await requireShareToken(req, res);
  if (!link) return;

  const playerId = req.params.playerId;

  if (link.playerScope && link.playerScope.length > 0 && !link.playerScope.includes(playerId)) {
    res.status(403).json({ error: "Player not in scope for this link" });
    return;
  }

  const [player] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.teamId, link.teamId)));
  if (!player) {
    res.status(404).json({ error: "Player not found in this team" });
    return;
  }
  const features = await getPlanFeatures(link.teamId);
  // Only this player's opponent leaves the server, and only through the link of that match.
  const [matchday] = link.matchdayScope
    ? await db.select({ squad: matchdaysTable.squad }).from(matchdaysTable).where(and(eq(matchdaysTable.id, link.matchdayScope), eq(matchdaysTable.teamId, link.teamId)))
    : [];
  const opponent = matchday?.squad?.marking?.find(entry => entry.playerId === playerId);

  const pieces = (await sharedPieces(link)).filter(({ assignments }) => assignments.some(a => a.playerId === playerId));
  const pieceIds = pieces.map(({ sp }) => sp.id);
  const allReadiness = await db.select().from(playerReadinessTable)
    .where(and(eq(playerReadinessTable.playerId, playerId), inArray(playerReadinessTable.setPieceId, pieceIds)));
  const allAttempts = await db.select().from(quizAttemptsTable)
    .where(and(eq(quizAttemptsTable.playerId, playerId), inArray(quizAttemptsTable.setPieceId, pieceIds)));

  const setPiecesResult = pieces.flatMap(({ sp, content, assignments }) => {
    const assignedRoles = content.roles.filter(role => assignments.some(a => a.roleId === role.id && a.playerId === playerId));
    if (!assignedRoles.length) return [];
    const defaultTask = variantTask(content.piece, assignedRoles[0]);
    const readiness = allReadiness.find(entry => entry.setPieceId === sp.id);
    const attempts = allAttempts.filter(attempt => attempt.setPieceId === sp.id);
    const tasks = content.publication && isVariantBoard(content.piece.boardData) ? assignedRoles.flatMap(role => (content.publication!.boardData.variants as Array<{ id: string }>).map(variant => {
      const task = variantTask(content.piece, role, variant.id);
      return { ...taskReadiness(task, attempts, playerId, sp.id), playerRole: task.role, boardData: task.boardData, required: content.publication!.requiredVariantIds.includes(variant.id) };
    })) : undefined;
    const currentReadiness = tasks ? { ...(readiness ?? {}), playerId, setPieceId: sp.id, roleId: assignedRoles[0].id, status: aggregateTaskStatus(tasks.filter(task => task.required)) } : readiness?.roleId === assignedRoles[0].id ? readiness : null;
    return [{
      id: sp.id,
      title: content.piece.title,
      category: sp.category,
      status: sp.status,
      previewImageUrl: sp.previewImageUrl,
      media: sp.media ?? [],
      boardData: defaultTask?.boardData ?? content.piece.boardData,
      publishedVersion: content.publication?.version,
      requiredVariantIds: content.publication?.requiredVariantIds,
      coachingNotes: content.piece.coachingNotes,
      roles: content.roles,
      assignments: assignments.map(assignment => publicAssignment(assignment, playerId)),
      playerRole: defaultTask.role,
      quizAvailable: quizIncluded(features, sp.id),
      marking: opponent && sp.category.startsWith("defensive") ? { number: opponent.number, hint: opponent.hint } : null,
      tasks,
      readiness: currentReadiness || null,
    }];
  });

  res.json({
    player: {
      id: player.id,
      firstName: player.firstName,
      lastName: player.lastName,
      shirtNumber: player.shirtNumber,
    },
    setPieces: setPiecesResult,
  });
});

router.post("/p/:shareToken/ready", async (req, res): Promise<void> => {
  const link = await requireShareToken(req, res);
  if (!link) return;

  const parsed = markReadySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const { playerId, setPieceId, roleId, status, variantId, contentVersion } = parsed.data;
  const targetStatus = status === "needs_review" ? "needs_review" : "opened";

  if (link.playerScope && link.playerScope.length > 0 && !link.playerScope.includes(playerId)) {
    res.status(403).json({ error: "Player not in scope for this link" });
    return;
  }

  if (!(await isSetPieceInShareScope(link, setPieceId))) {
    res.status(403).json({ error: "Set piece not in scope for this link" });
    return;
  }

  const [player] = await db
    .select()
    .from(playersTable)
    .where(and(eq(playersTable.id, playerId), eq(playersTable.teamId, link.teamId)));
  if (!player) {
    res.status(403).json({ error: "Player does not belong to this team" });
    return;
  }

  const [sp] = await db
    .select()
    .from(setPiecesTable)
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, link.teamId)));
  if (!sp) {
    res.status(404).json({ error: "Set piece not found in this team" });
    return;
  }

  const roles = await db.select().from(setPieceRolesTable).where(eq(setPieceRolesTable.setPieceId, setPieceId));
  const content = playerContent(sp, roles);
  if (!content) { res.status(409).json({ error: "Set piece has no published content" }); return; }
  let assignedRole = null;
  for (const role of content.roles.filter(role => !roleId || role.id === roleId)) {
    const [assignment] = await db.select().from(roleAssignmentsTable).where(and(eq(roleAssignmentsTable.roleId, role.id), eq(roleAssignmentsTable.playerId, playerId)));
    if (assignment) { assignedRole = role; break; }
  }
  if (!assignedRole) { res.status(400).json({ error: "No role assignment found for this player" }); return; }
  let task;
  try { task = variantTask(content.piece, assignedRole, variantId); }
  catch { res.status(400).json({ error: "Unknown variant" }); return; }
  if (task.contentVersion) {
    if (!variantId || !roleId || contentVersion !== task.contentVersion) { res.status(409).json({ error: "Task changed; reload the published variant" }); return; }
    const [attempt] = await db.insert(quizAttemptsTable).values({ playerId, setPieceId, roleId: assignedRole.id, completedAt: new Date(), passed: false, answers: [taskScopeAnswer(task, targetStatus, "confirmation")] }).returning();
    res.json(taskReadiness(task, [attempt], playerId, setPieceId));
    return;
  }

  const existing = await db
    .select()
    .from(playerReadinessTable)
    .where(
      and(
        eq(playerReadinessTable.playerId, playerId),
        eq(playerReadinessTable.setPieceId, setPieceId),
      ),
    );

  const isNeedsReview = targetStatus === "needs_review";

  let readiness;
  if (existing.length > 0) {
    [readiness] = await db
      .update(playerReadinessTable)
      .set({
        status: targetStatus,
        lastOpenedAt: new Date(),
        viewCount: existing[0].viewCount + 1,
        readyAt: isNeedsReview ? existing[0].readyAt : new Date(),
        roleId: assignedRole.id,
      })
      .where(eq(playerReadinessTable.id, existing[0].id))
      .returning();
  } else {
    [readiness] = await db
      .insert(playerReadinessTable)
      .values({
        playerId,
        setPieceId,
        roleId: assignedRole.id,
        status: targetStatus,
        lastOpenedAt: new Date(),
        readyAt: isNeedsReview ? null : new Date(),
        viewCount: 1,
      })
      .returning();
  }

  await db.insert(auditEventsTable).values({
    teamId: link.teamId,
    eventType: "readiness_changed",
    entityType: "player_readiness",
    entityId: readiness.id,
    metadata: { playerId, setPieceId, status: targetStatus },
  });

  res.json(readiness);
});

export default router;
