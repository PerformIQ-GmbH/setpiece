import { Router, type IRouter } from "express";
import { eq, and, inArray } from "drizzle-orm";
import {
  db,
  setPiecesTable,
  setPieceRolesTable,
  roleAssignmentsTable,
  playersTable,
  quizAttemptsTable,
  playerReadinessTable,
  auditEventsTable,
} from "@workspace/db";
import { requireShareToken, isSetPieceInShareScope } from "../lib/authorization";
import { getPlanFeatures, quizIncluded } from "../lib/planFeatures";
import { z } from "zod/v4";
import { playerContent, variantTask, taskScopeAnswer, type ContentRole } from "../lib/variantContent";
import { generateQuizQuestions, publicQuestion, scoreAnswers } from "../lib/quiz";

const router: IRouter = Router();

const submitQuizSchema = z.object({
  playerId: z.string().min(1),
  setPieceId: z.string().min(1),
  roleId: z.string().optional(),
  variantId: z.string().min(1).optional(),
  contentVersion: z.string().min(1).optional(),
  answers: z.array(z.object({
    questionId: z.string().max(64),
    // Yes/no, the id of an option (up to a full role name), or a tapped point.
    answer: z.union([z.boolean(), z.string().max(255), z.object({ x: z.number(), y: z.number() })]),
  })).max(20),
});
const quizQuerySchema = z.object({
  roleId: z.string().optional(),
  variantId: z.string().min(1).optional(),
  setPieceId: z.string().min(1),
  playerId: z.string().min(1).optional(),
});

async function findPlayerRole(roles: ContentRole[], playerId: string, requestedRoleId?: string) {
  if (roles.length === 0) return null;
  const assignments = await db.select().from(roleAssignmentsTable).where(and(
    eq(roleAssignmentsTable.playerId, playerId),
    inArray(roleAssignmentsTable.roleId, roles.map((role) => role.id)),
  ));
  const assigned = new Set(assignments.map((assignment) => assignment.roleId));
  const role = roles.find((candidate) => candidate.id === (requestedRoleId || assignments[0]?.roleId));
  if (!role || !assigned.has(role.id)) return null;
  return { role, otherRoleNames: roles.filter((candidate) => !assigned.has(candidate.id)).map((candidate) => candidate.name) };
}

router.get("/p/:shareToken/quiz", async (req, res): Promise<void> => {
  const link = await requireShareToken(req, res);
  if (!link) return;

  const parsed = quizQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid setPieceId and playerId query parameters are required" });
    return;
  }
  const { setPieceId, playerId, roleId, variantId } = parsed.data;
  const resolvePlayerId = playerId || (link.playerScope?.length ? link.playerScope[0] : null);
  if (resolvePlayerId && link.playerScope?.length && !link.playerScope.includes(resolvePlayerId)) {
    res.status(403).json({ error: "Player not in scope for this link" });
    return;
  }

  if (!(await isSetPieceInShareScope(link, setPieceId))) {
    res.status(403).json({ error: "Set piece not in scope for this link" });
    return;
  }

  if (!quizIncluded(await getPlanFeatures(link.teamId), setPieceId)) {
    res.status(403).json({ error: "Quiz not included in plan" });
    return;
  }

  const [setPiece] = await db
    .select()
    .from(setPiecesTable)
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, link.teamId)));

  if (!setPiece) {
    res.status(404).json({ error: "Set piece not found" });
    return;
  }

  const roles = await db
    .select()
    .from(setPieceRolesTable)
    .where(eq(setPieceRolesTable.setPieceId, setPieceId));

  const content = playerContent(setPiece, roles);
  if (!content) { res.status(409).json({ error: "Set piece has no published content" }); return; }
  let assignment: Awaited<ReturnType<typeof findPlayerRole>> = null;
  if (resolvePlayerId) {
    const [player] = await db.select({ id: playersTable.id }).from(playersTable).where(and(
      eq(playersTable.id, resolvePlayerId), eq(playersTable.teamId, link.teamId),
    ));
    if (!player) {
      res.status(403).json({ error: "Player does not belong to this team" });
      return;
    }
    assignment = await findPlayerRole(content.roles, resolvePlayerId, roleId);
  }
  const playerRole = assignment?.role;

  let task;
  try { task = playerRole ? variantTask(content.piece, playerRole, variantId) : null; }
  catch { res.status(400).json({ error: "Unknown variant" }); return; }
  if (variantId && !task) { res.status(400).json({ error: "No assigned role for variant" }); return; }
  const questions = task && assignment
    ? generateQuizQuestions({ role: task.role, title: content.piece.title, boardData: task.boardData, otherRoleNames: assignment.otherRoleNames })
    : [];

  res.json({
    setPieceId,
    roleId: playerRole?.id ?? null,
    variantId: task?.variantId,
    contentVersion: task?.contentVersion,
    publishedVersion: content.publication?.version,
    questions: questions.map(publicQuestion),
  });
});

router.post("/p/:shareToken/quiz", async (req, res): Promise<void> => {
  const link = await requireShareToken(req, res);
  if (!link) return;

  const parsed = submitQuizSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const { playerId, setPieceId, roleId, variantId, contentVersion, answers } = parsed.data;

  if (link.playerScope && link.playerScope.length > 0 && !link.playerScope.includes(playerId)) {
    res.status(403).json({ error: "Player not in scope for this link" });
    return;
  }

  if (!(await isSetPieceInShareScope(link, setPieceId))) {
    res.status(403).json({ error: "Set piece not in scope for this link" });
    return;
  }

  if (!quizIncluded(await getPlanFeatures(link.teamId), setPieceId)) {
    res.status(403).json({ error: "Quiz not included in plan" });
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

  const [setPiece] = await db
    .select()
    .from(setPiecesTable)
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, link.teamId)));

  if (!setPiece) {
    res.status(404).json({ error: "Set piece not found" });
    return;
  }

  const roles = await db
    .select()
    .from(setPieceRolesTable)
    .where(eq(setPieceRolesTable.setPieceId, setPieceId));

  const content = playerContent(setPiece, roles);
  if (!content) { res.status(409).json({ error: "Set piece has no published content" }); return; }
  const assignment = await findPlayerRole(content.roles, playerId, roleId);

  if (!assignment) {
    res.status(400).json({ error: "No role assignment found for this player on this set piece" });
    return;
  }
  const playerRole = assignment.role;

  let task;
  try { task = variantTask(content.piece, playerRole, variantId); }
  catch { res.status(400).json({ error: "Unknown variant" }); return; }
  if (task.contentVersion && (!variantId || !roleId || contentVersion !== task.contentVersion)) {
    res.status(409).json({ error: "Task changed; reload the published variant" }); return;
  }
  const canonicalQuestions = generateQuizQuestions({ role: task.role, title: content.piece.title, boardData: task.boardData, otherRoleNames: assignment.otherRoleNames });

  const { score, correct, total, passed, gradedAnswers } = scoreAnswers(answers, canonicalQuestions);

  const [attempt] = await db
    .insert(quizAttemptsTable)
    .values({
      playerId,
      setPieceId,
      roleId: playerRole.id,
      completedAt: new Date(),
      passed,
      score,
      answers: task.contentVersion ? [...gradedAnswers, taskScopeAnswer(task, passed ? "passed" : "needs_review")] : gradedAnswers,
    })
    .returning();

  if (!task.contentVersion) await db.insert(playerReadinessTable).values({
      playerId,
      setPieceId,
      roleId: playerRole.id,
      status: passed ? "passed" : "needs_review",
      quizCompletedAt: new Date(),
      viewCount: 0,
    }).onConflictDoUpdate({
      target: [playerReadinessTable.playerId, playerReadinessTable.setPieceId],
      set: { roleId: playerRole.id, status: passed ? "passed" : "needs_review", quizCompletedAt: new Date() },
    });

  await db.insert(auditEventsTable).values({
    teamId: link.teamId,
    eventType: "quiz_submitted",
    entityType: "quiz_attempt",
    entityId: attempt.id,
    metadata: { playerId, setPieceId, passed, score },
  });

  res.json({ passed, score, correct, total, variantId: task.variantId, contentVersion: task.contentVersion });
});

export default router;
