import { createHash, randomUUID } from "node:crypto";
import { and, count, eq, gte } from "drizzle-orm";
import {
  aiDraftRequestsTable, auditEventsTable, complimentaryAccessTable, db, membershipsTable, setPieceRolesTable,
  setPiecesTable, teamsTable,
} from "@workspace/db";
import { z } from "zod/v4";
import { getTierLimits } from "./entitlements";
import { resolveComplimentaryAccess, teamAccess } from "./teamAccess";
import { isVariantBoard, preserveLegacyPublication } from "./variantContent";
import { aiDraftCoachingNotes, draftPointToBoard, makeDraftVariant } from "./aiDraftBoard";
import { aiDraftAnalyzeSchema, aiDraftSaveSchema, aiDraftSchema, aiDraftVariantSchema, type AiDraft } from "./aiDraftModel";
import { AiDraftError, checkAnalysisCancelled, getDraftProvider, prepareDraftImage, recognizeDraft } from "./aiDraftProvider";

export { AiDraftError } from "./aiDraftProvider";

type RequestRecord = typeof aiDraftRequestsTable.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type SavedDraft = NonNullable<RequestRecord["result"]>;
type SaveInput = z.infer<typeof aiDraftSaveSchema> | z.infer<typeof aiDraftVariantSchema>;

const previewLifetime = 15 * 60 * 1000;
const previews = new Map<string, { draft: AiDraft; timer: ReturnType<typeof setTimeout> }>();

function cachePreview(key: string, draft: AiDraft) {
  if (previews.size >= 128) {
    const oldestKey = previews.keys().next().value!;
    clearTimeout(previews.get(oldestKey)!.timer);
    previews.delete(oldestKey);
  }
  previews.set(key, { draft, timer: setTimeout(() => previews.delete(key), previewLifetime).unref() });
}

function monthlyLimit() {
  const limit = Number(process.env.SETPIECE_AI_DRAFTS_MONTHLY_LIMIT);
  return Number.isInteger(limit) && limit >= 1 && limit <= 500 ? limit : 30;
}

function requireCoach(role: string | undefined) {
  if (role !== "head_coach" && role !== "assistant_coach") {
    throw new AiDraftError(403, "coach_required", "A coach membership is required");
  }
}

function requireTeamPlan(tier: string) {
  if (tier !== "team") throw new AiDraftError(403, "team_plan_required", "The Team plan is required");
}

export async function assertAiDraftAccess(userId: string, teamId: string) {
  const allowlist = process.env.SETPIECE_AI_DRAFTS_TEAM_IDS?.split(",").map((item) => item.trim()).filter(Boolean);
  if (process.env.SETPIECE_AI_DRAFTS_ENABLED !== "true" || (allowlist?.length && !allowlist.includes(teamId))) {
    throw new AiDraftError(404, "not_enabled", "AI drafts are unavailable for this team");
  }

  const [member] = await db.select({ role: membershipsTable.role, tier: teamsTable.tier })
    .from(membershipsTable).innerJoin(teamsTable, eq(teamsTable.id, membershipsTable.teamId))
    .where(and(eq(membershipsTable.teamId, teamId), eq(membershipsTable.userId, userId)));
  requireCoach(member?.role);
  requireTeamPlan((await teamAccess(teamId, member.tier)).effectiveTier);
}

async function usedThisMonth(connection: Pick<typeof db, "select">, teamId: string) {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [result] = await connection.select({ value: count() }).from(aiDraftRequestsTable).where(and(
    eq(aiDraftRequestsTable.teamId, teamId), eq(aiDraftRequestsTable.action, "analyze"),
    gte(aiDraftRequestsTable.createdAt, monthStart),
  ));
  return result.value;
}

export async function getAiDraftStatus(userId: string, teamId: string) {
  const limit = monthlyLimit();
  try {
    await assertAiDraftAccess(userId, teamId);
  } catch (error) {
    if (error instanceof AiDraftError && (error.code === "not_enabled" || error.code === "team_plan_required")) {
      return { enabled: false, photoEnabled: false, textEnabled: false, freeTextEnabled: false, remaining: 0, limit };
    }
    throw error;
  }
  const provider = getDraftProvider();
  const remaining = Math.max(0, limit - await usedThisMonth(db, teamId));
  return { enabled: true, photoEnabled: Boolean(provider), textEnabled: true, freeTextEnabled: Boolean(provider), remaining, limit };
}

function requestScope(userId: string, teamId: string, requestId: string, action: RequestRecord["action"]) {
  return and(eq(aiDraftRequestsTable.teamId, teamId), eq(aiDraftRequestsTable.userId, userId),
    eq(aiDraftRequestsTable.requestId, requestId), eq(aiDraftRequestsTable.action, action));
}

function fingerprint(payload: unknown) {
  return createHash("sha256").update(JSON.stringify(payload, (_key, value) => (
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
      : value
  ))).digest("hex");
}

function assertSameRequest(request: RequestRecord, digest: string) {
  if (request.fingerprint !== digest) {
    throw new AiDraftError(409, "request_conflict", "This request ID was already used with another input");
  }
}

async function lockTeam(tx: Tx, userId: string, teamId: string) {
  const [team] = await tx.select({ tier: teamsTable.tier }).from(teamsTable).where(eq(teamsTable.id, teamId)).for("update");
  if (!team) throw new AiDraftError(404, "team_missing", "Team not found");
  const [member] = await tx.select({ role: membershipsTable.role }).from(membershipsTable).where(and(
    eq(membershipsTable.teamId, teamId), eq(membershipsTable.userId, userId),
  )).for("share");
  requireCoach(member?.role);
  // Pilot codes and the legacy owner allowlist grant at most Solo Coach.
  if (team.tier !== "team") {
    const [grant] = await tx.select({ tier: complimentaryAccessTable.tier, expiresAt: complimentaryAccessTable.expiresAt })
      .from(complimentaryAccessTable).where(eq(complimentaryAccessTable.teamId, teamId));
    requireTeamPlan(resolveComplimentaryAccess(team.tier, grant).effectiveTier);
  }
}

function parseAnalysis(rawInput: unknown) {
  const parsed = aiDraftAnalyzeSchema.safeParse(rawInput);
  if (!parsed.success) throw new AiDraftError(422, "input_invalid", "Provide a valid category and one image or text");
  return parsed.data;
}

function parseDraftJson(source: string | undefined, category: AiDraft["category"]) {
  if (!source?.startsWith("{")) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new AiDraftError(422, "draft_json_invalid", "The draft JSON is invalid");
  }
  const draft = aiDraftSchema.safeParse(value);
  if (!draft.success || draft.data.category !== category) {
    throw new AiDraftError(422, "draft_json_invalid", "The draft JSON must match the selected category and the SETPIECE format");
  }
  return draft.data;
}

export async function analyzeAiDraft(userId: string, teamId: string, rawInput: unknown, signal?: AbortSignal): Promise<{ draft: AiDraft }> {
  await assertAiDraftAccess(userId, teamId);
  const input = parseAnalysis(rawInput);
  const { requestId, ...source } = input;
  const result = parseDraftJson(input.text, input.category);
  const provider = getDraftProvider();
  if (!result && !provider) throw new AiDraftError(503, "provider_unavailable", "Use structured draft JSON until the recognition provider is configured");
  checkAnalysisCancelled(signal);
  const digest = fingerprint(source);
  const scope = requestScope(userId, teamId, requestId, "analyze");
  const cacheKey = JSON.stringify([teamId, userId, requestId.toLowerCase()]);
  const existing = await db.transaction(async (tx) => {
    await lockTeam(tx, userId, teamId);
    const [request] = await tx.select().from(aiDraftRequestsTable).where(scope);
    if (request) return request;
    if (await usedThisMonth(tx, teamId) >= monthlyLimit()) {
      throw new AiDraftError(429, "quota_reached", "The monthly team analysis limit has been reached");
    }
    await tx.insert(aiDraftRequestsTable).values({ teamId, userId, requestId, action: "analyze", status: "pending", fingerprint: digest });
    return null;
  });

  if (existing) {
    assertSameRequest(existing, digest);
    const draft = result ?? previews.get(cacheKey)?.draft;
    if (existing.status === "completed" && draft) return { draft };
    const pending = existing.status === "pending" && Date.now() - existing.createdAt.getTime() < 120_000;
    throw new AiDraftError(409, pending ? "analysis_pending" : "analysis_retry", pending
      ? "This analysis is already running" : "Start a new analysis to continue");
  }

  try {
    checkAnalysisCancelled(signal);
    const imageUrl = input.image ? await prepareDraftImage(input.image, input.direction) : undefined;
    checkAnalysisCancelled(signal);
    const draft = result ?? await recognizeDraft(provider!, input, imageUrl, signal);
    await assertAiDraftAccess(userId, teamId);
    checkAnalysisCancelled(signal);
    if (!result) cachePreview(cacheKey, draft);
    await db.update(aiDraftRequestsTable).set({ status: "completed" }).where(scope);
    return { draft };
  } catch (error) {
    const cached = previews.get(cacheKey);
    if (cached) clearTimeout(cached.timer);
    previews.delete(cacheKey);
    // A request the provider refused cost nothing, so it does not use up the team's monthly limit.
    if (error instanceof AiDraftError && error.code === "provider_rejected") await db.delete(aiDraftRequestsTable).where(scope);
    else await db.update(aiDraftRequestsTable).set({ status: "failed" }).where(scope);
    throw error;
  }
}

function readSavedRequest(request: RequestRecord, digest: string): SavedDraft {
  assertSameRequest(request, digest);
  if (!request.setPieceId || !request.result) {
    throw new AiDraftError(410, "draft_removed", "The draft created by this request has been removed");
  }
  return request.result;
}

function editorResult(teamId: string, id: string, variantId?: string): SavedDraft {
  return { id, editorPath: `/teams/${encodeURIComponent(teamId)}/set-pieces/${encodeURIComponent(id)}/editor`, ...(variantId ? { variantId } : {}) };
}

async function persistDraft(userId: string, teamId: string, input: SaveInput, sourceDigest?: string): Promise<SavedDraft> {
  await assertAiDraftAccess(userId, teamId);
  const selected = new Set(input.acceptedSuggestionIds ?? []);
  const suggestions = new Set(input.draft.suggestions.map(({ id }) => id));
  if ([...selected].some((id) => !suggestions.has(id))) {
    throw new AiDraftError(422, "suggestion_invalid", "An accepted suggestion was not in the draft");
  }

  const { requestId, ...fields } = input;
  const action = "setPieceId" in input ? "variant" : "save";
  const scope = requestScope(userId, teamId, requestId, action);
  const digest = sourceDigest ?? fingerprint({ ...fields, acceptedSuggestionIds: [...selected].sort() });
  const notes = aiDraftCoachingNotes(input.draft, selected);
  return db.transaction(async (tx) => {
    await lockTeam(tx, userId, teamId);
    const [request] = await tx.select().from(aiDraftRequestsTable).where(scope);
    if (request) return readSavedRequest(request, digest);

    const result = "setPieceId" in input
      ? await appendVariant(tx, userId, teamId, input, notes)
      : await insertDraft(tx, userId, teamId, input.draft, notes);
    await tx.insert(auditEventsTable).values({
      teamId, userId, entityId: result.id, entityType: "set_piece",
      eventType: action === "save" ? "set_piece_created" : "set_piece_updated",
      metadata: { source: "ai_draft", ...(result.variantId ? { variantId: result.variantId } : {}) },
    });
    await tx.insert(aiDraftRequestsTable).values({
      teamId, userId, requestId, action, fingerprint: digest, status: "completed", setPieceId: result.id, result,
    });
    return result;
  });
}

async function insertDraft(tx: Tx, userId: string, teamId: string, draft: AiDraft, notes: string) {
  const [existing] = await tx.select({ value: count() }).from(setPiecesTable).where(eq(setPiecesTable.teamId, teamId));
  if (existing.value >= getTierLimits("team").maxSetPieces) {
    throw new AiDraftError(403, "set_piece_limit", "The Team plan's set piece limit has been reached");
  }
  const pieceId = randomUUID();
  const roles = draft.roles.map(({ id, name, task, position }, sortOrder) => ({
    temporaryId: id, id: randomUUID(), setPieceId: pieceId, name, description: task, startPosition: draftPointToBoard(position), sortOrder,
  }));
  const roleMap = new Map(roles.map(({ temporaryId, id }) => [temporaryId, id]));
  const variant = makeDraftVariant(draft, roleMap, notes);
  const { annotations, entities, steps, stepPositions, entityStepPositions } = variant;
  const boardData = {
    schemaVersion: 2, activeVariantId: variant.id, defaultVariantId: variant.id, requiredVariantIds: [variant.id],
    variants: [variant], annotations, entities, steps, stepPositions, entityStepPositions,
  };
  await tx.insert(setPiecesTable).values({
    id: pieceId, teamId, title: draft.title, category: draft.category, description: draft.description,
    boardData, status: "draft", coachingNotes: notes || null, createdBy: userId, updatedBy: userId,
  });
  await tx.insert(setPieceRolesTable).values(roles.map(({ temporaryId: _temporaryId, ...role }) => role));
  return editorResult(teamId, pieceId);
}

async function appendVariant(tx: Tx, userId: string, teamId: string, input: z.infer<typeof aiDraftVariantSchema>, notes: string) {
  const [piece] = await tx.select().from(setPiecesTable)
    .where(and(eq(setPiecesTable.id, input.setPieceId), eq(setPiecesTable.teamId, teamId))).for("update");
  if (!piece) throw new AiDraftError(404, "set_piece_missing", "Set piece not found");
  if (piece.category !== input.draft.category) throw new AiDraftError(422, "category_mismatch", "Use the same category as the existing set piece");
  if (input.expectedVersion !== undefined && input.expectedVersion !== piece.versionNumber) {
    throw new AiDraftError(409, "board_changed", "The set piece changed. Reload it and check the variant before retrying");
  }

  const roles = await tx.select().from(setPieceRolesTable).where(eq(setPieceRolesTable.setPieceId, piece.id));
  const existingRoleIds = new Set(roles.map(({ id }) => id));
  const mapping = new Map(Object.entries(input.roleMap));
  const mappedIds = [...mapping.values()];
  if (mapping.size !== input.draft.roles.length || input.draft.roles.some(({ id }) => !mapping.has(id)) ||
      new Set(mappedIds).size !== mappedIds.length || mappedIds.some((id) => !existingRoleIds.has(id))) {
    throw new AiDraftError(422, "role_map_invalid", "Map each imported role to one distinct existing role");
  }

  const newVariant = makeDraftVariant(input.draft, mapping, notes);
  const board = piece.boardData ?? {};
  let boardData: Record<string, unknown>;
  if (isVariantBoard(board)) {
    if (!Array.isArray(board.variants) || board.variants.length === 0) {
      throw new AiDraftError(409, "board_invalid", "The set piece has no valid variant to extend");
    }
    boardData = { ...board, variants: [...board.variants, newVariant] };
  } else {
    const id = randomUUID();
    const legacy = {
      id, name: "Variante A", recognitionCue: "", teamSignal: "", roleTasks: {},
      steps: board.steps ?? [], annotations: board.annotations ?? [], entities: board.entities ?? [],
      stepPositions: board.stepPositions ?? {}, entityStepPositions: board.entityStepPositions ?? {},
    };
    boardData = {
      ...board, schemaVersion: 2, activeVariantId: id, defaultVariantId: id, requiredVariantIds: [id],
      variants: [legacy, newVariant],
    };
    if (!board.publishedContent && (piece.status === "ready" || piece.status === "active_matchday")) {
      boardData.publishedContent = preserveLegacyPublication(piece, roles);
    }
  }
  await tx.update(setPiecesTable).set({
    boardData, lastSavedBoardSnapshot: piece.boardData, versionNumber: piece.versionNumber + 1, updatedBy: userId,
  }).where(eq(setPiecesTable.id, piece.id));
  return editorResult(teamId, piece.id, newVariant.id);
}

export function saveAiDraft(userId: string, teamId: string, rawInput: unknown) {
  const input = aiDraftSaveSchema.safeParse(rawInput);
  if (!input.success) throw new AiDraftError(422, "draft_invalid", "Check the draft roles, coordinates, and phases");
  return persistDraft(userId, teamId, input.data);
}

export function saveAiDraftVariant(userId: string, teamId: string, rawInput: unknown) {
  const input = aiDraftVariantSchema.safeParse(rawInput);
  if (!input.success) throw new AiDraftError(422, "draft_invalid", "Check the draft roles, coordinates, and phases");
  return persistDraft(userId, teamId, input.data);
}

export async function createAiDraftFromText(
  userId: string, teamId: string, rawInput: unknown, signal?: AbortSignal, assertStillAuthorized?: () => Promise<void>,
) {
  await assertAiDraftAccess(userId, teamId);
  const input = parseAnalysis(rawInput);
  if (!input.text) throw new AiDraftError(422, "text_required", "This workflow requires text");
  const { requestId, ...source } = input;
  const digest = fingerprint({ source });
  const [previous] = await db.select().from(aiDraftRequestsTable).where(requestScope(userId, teamId, requestId, "save"));
  if (previous) return readSavedRequest(previous, digest);

  const { draft } = await analyzeAiDraft(userId, teamId, rawInput, signal);
  checkAnalysisCancelled(signal);
  await assertStillAuthorized?.();
  return persistDraft(userId, teamId, { requestId, draft }, digest);
}
