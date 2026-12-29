import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import {
  db,
  setPiecesTable,
  setPieceRolesTable,
  roleAssignmentsTable,
  playersTable,
  teamsTable,
  setPieceTemplatesTable,
  auditEventsTable,
  usersTable,
} from "@workspace/db";
import { requireTeamMembership, requireCoachAccess, requireHeadCoachAccess, parseParam } from "../lib/authorization";
import { createWithinPlan } from "../lib/entitlements";
import { evaluateRolesForPlayers } from "../lib/roleSuitability";
import { inArray } from "drizzle-orm";
import { z } from "zod/v4";
import { normalizeMedia } from "../lib/videoClip";
import { isAdminUser, slugify } from "../lib/platformAdmin";
import { isVariantBoard, publishContent, preservePublication, preserveLegacyPublication, remapBoardRoleIds, withoutOutcomes, withoutPublication, teamPlayerContent, PublicationValidationError } from "../lib/variantContent";

const router: IRouter = Router();

const createSetPieceSchema = z.object({
  title: z.string().min(1).max(255),
  category: z.string().min(1).max(100),
  description: z.string().optional(),
  boardData: z.any().optional(),
  coachingNotes: z.string().optional(),
  templateId: z.string().optional(),
});

const updateSetPieceSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  description: z.string().nullable().optional(),
  boardData: z.any().optional(),
  previewImageUrl: z.string().nullable().optional(),
  coachingNotes: z.string().nullable().optional(),
  media: z.array(z.unknown()).optional(),
  expectedVersion: z.number().int().positive().optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(["draft", "ready", "active_matchday", "archived"]),
  requiredVariantIds: z.array(z.string().min(1)).min(1).optional(),
});

const listSetPiecesQuerySchema = z.object({
  status: z.enum(["draft", "ready", "active_matchday", "archived"]).optional(),
});

router.get("/teams/:teamId/set-pieces", async (req, res): Promise<void> => {
  const membership = await requireTeamMembership(req, res);
  if (!membership) return;
  const { teamId, role } = membership;

  const qParsed = listSetPiecesQuerySchema.safeParse(req.query);
  if (!qParsed.success) {
    res.status(400).json({ error: "Invalid query parameters", details: qParsed.error.issues });
    return;
  }

  let pieces = await db
    .select()
    .from(setPiecesTable)
    .where(eq(setPiecesTable.teamId, teamId));

  const statusFilter = qParsed.data.status;
  if (statusFilter) {
    pieces = pieces.filter((p) => p.status === statusFilter);
  }

  res.json(role === "player" ? pieces.flatMap((piece) => teamPlayerContent(piece)?.piece ?? []) : pieces);
});

router.post("/teams/:teamId/set-pieces", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = createSetPieceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }
  const { title, category, description, boardData, coachingNotes, templateId } = parsed.data;

  let finalBoardData = boardData;
  // Template boards refer to template role ids; they are remapped once the new roles exist.
  let templateBoard: Record<string, unknown> | null = null;
  let finalRoles: Array<{
    id?: string;
    name: string;
    description?: string;
    startPosition?: { x: number; y: number };
    coachingPoint?: string;
  }> = [];
  let templateMedia: typeof setPieceTemplatesTable.$inferSelect.media = null;
  let templateDescription: string | null = null;
  let templateNote: string | null = null;

  if (templateId) {
    const [template] = await db
      .select()
      .from(setPieceTemplatesTable)
      .where(eq(setPieceTemplatesTable.id, templateId));
    if (template) {
      if (!finalBoardData && template.boardData) templateBoard = template.boardData;
      if (template.defaultRoles) finalRoles = template.defaultRoles;
      templateMedia = template.media;
      templateDescription = template.description;
      templateNote = template.coachingNote;
    }
  }

  const piece = await createWithinPlan(teamId, "set_pieces", res, async (tx) => {
    const [piece] = await tx
      .insert(setPiecesTable)
      .values({
        teamId,
        title,
        category: category as typeof setPiecesTable.$inferInsert.category,
        description: description || templateDescription,
        boardData: finalBoardData ? withoutPublication(finalBoardData) : null,
        coachingNotes: coachingNotes || templateNote,
        media: templateMedia,
        createdBy: req.user!.id,
        updatedBy: req.user!.id,
      })
      .returning();

    if (finalRoles.length > 0) {
      const roleIds = new Map<string, string>();
      for (let i = 0; i < finalRoles.length; i++) {
        const role = finalRoles[i];
        const [created] = await tx.insert(setPieceRolesTable).values({
          setPieceId: piece.id,
          name: role.name,
          description: role.description || null,
          startPosition: role.startPosition || null,
          coachingPoint: role.coachingPoint || null,
          sortOrder: i,
        }).returning({ id: setPieceRolesTable.id });
        if (role.id) roleIds.set(role.id, created.id);
      }
      if (templateBoard) {
        const board = remapBoardRoleIds(templateBoard, roleIds);
        await tx.update(setPiecesTable).set({ boardData: board }).where(eq(setPiecesTable.id, piece.id));
        piece.boardData = board;
      }
    }

    await tx.insert(auditEventsTable).values({
      teamId,
      userId: req.user!.id,
      eventType: "set_piece_created",
      entityType: "set_piece",
      entityId: piece.id,
      metadata: { title },
    });
    return piece;
  });
  if (piece) res.status(201).json(piece);
});

router.get("/teams/:teamId/set-pieces/:setPieceId", async (req, res): Promise<void> => {
  const membership = await requireTeamMembership(req, res);
  if (!membership) return;
  const { teamId, role } = membership;

  const setPieceId = parseParam(req.params.setPieceId);

  const [piece] = await db
    .select()
    .from(setPiecesTable)
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)));

  if (!piece) {
    res.status(404).json({ error: "Set piece not found" });
    return;
  }

  const roles = await db
    .select()
    .from(setPieceRolesTable)
    .where(eq(setPieceRolesTable.setPieceId, setPieceId));

  if (role === "player") {
    const published = teamPlayerContent(piece, roles);
    if (!published) { res.status(404).json({ error: "Set piece not found" }); return; }
    res.json({ ...published.piece, roles: published.roles, assignments: [] });
    return;
  }

  const allAssignments = [];
  for (const role of roles) {
    const assigns = await db
      .select()
      .from(roleAssignmentsTable)
      .where(eq(roleAssignmentsTable.roleId, role.id));
    allAssignments.push(...assigns);
  }

  res.json({
    ...piece,
    roles,
    assignments: allAssignments,
  });
});

router.patch("/teams/:teamId/set-pieces/:setPieceId", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const parsed = updateSetPieceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }
  const media = parsed.data.media === undefined ? undefined : normalizeMedia(parsed.data.media);
  if (media && "error" in media) {
    res.status(400).json({ error: media.error });
    return;
  }

  const setPieceId = parseParam(req.params.setPieceId);
  const piece = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(setPiecesTable)
      .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId))).for("update");

    if (!existing) return undefined;

    const data = parsed.data;
    // Optional, so tabs opened before this check existed can still save.
    if (data.expectedVersion !== undefined && data.expectedVersion !== existing.versionNumber) return "changed" as const;
    const updates: Record<string, unknown> = {
      updatedBy: req.user!.id,
    };
    if (data.title !== undefined) updates.title = data.title;
    if (data.description !== undefined) updates.description = data.description;
    if (data.boardData !== undefined) updates.boardData = preservePublication(data.boardData, existing.boardData);
    if (isVariantBoard(data.boardData) && !isVariantBoard(existing.boardData) && !existing.boardData?.publishedContent && (existing.status === "ready" || existing.status === "active_matchday")) {
      const roles = await tx.select().from(setPieceRolesTable).where(eq(setPieceRolesTable.setPieceId, setPieceId));
      updates.boardData = { ...(updates.boardData as Record<string, unknown>), publishedContent: preserveLegacyPublication(existing, roles) };
    }
    if (data.previewImageUrl !== undefined) updates.previewImageUrl = data.previewImageUrl;
    if (data.coachingNotes !== undefined) updates.coachingNotes = data.coachingNotes;
    if (media) updates.media = media.media;

    if (data.boardData !== undefined) {
      updates.lastSavedBoardSnapshot = existing.boardData;
      updates.versionNumber = existing.versionNumber + 1;
    }

    const [piece] = await tx
      .update(setPiecesTable)
      .set(updates)
      .where(eq(setPiecesTable.id, setPieceId))
      .returning();

    return piece;
  });
  if (!piece) { res.status(404).json({ error: "Set piece not found" }); return; }
  if (piece === "changed") {
    res.status(409).json({ code: "board_changed", error: "The set piece was changed elsewhere. Reload it before saving" });
    return;
  }
  res.json(piece);
});

router.delete("/teams/:teamId/set-pieces/:setPieceId", async (req, res): Promise<void> => {
  const teamId = await requireHeadCoachAccess(req, res);
  if (!teamId) return;

  const setPieceId = parseParam(req.params.setPieceId);
  const [deleted] = await db
    .delete(setPiecesTable)
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Set piece not found" });
    return;
  }
  res.sendStatus(204);
});

router.patch("/teams/:teamId/set-pieces/:setPieceId/status", async (req, res): Promise<void> => {
  const teamId = await requireHeadCoachAccess(req, res);
  if (!teamId) return;

  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const setPieceId = parseParam(req.params.setPieceId);
  const result = await db.transaction(async (tx) => {
    const { status, requiredVariantIds } = parsed.data;
    const [existing] = await tx.select().from(setPiecesTable).where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId))).for("update");
    if (!existing) return { ok: false, status: 404, error: "Set piece not found" } as const;
    let boardData = existing.boardData;
    if ((status === "ready" || status === "active_matchday") && isVariantBoard(boardData)) {
      const roles = await tx.select().from(setPieceRolesTable).where(eq(setPieceRolesTable.setPieceId, setPieceId));
      try {
        const published = publishContent(existing, roles, requiredVariantIds ?? boardData?.requiredVariantIds as string[] | undefined);
        boardData = { ...boardData, publishedContent: published };
      } catch (error) {
        if (!(error instanceof PublicationValidationError)) throw error;
        return { ok: false, status: 400, error: error.message } as const;
      }
    }

    const [piece] = await tx
      .update(setPiecesTable)
      .set({ status, boardData, updatedBy: req.user!.id })
      .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)))
      .returning();

    if (!piece) return { ok: false, status: 404, error: "Set piece not found" } as const;
    return { ok: true, piece } as const;
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json(result.piece);
});

router.get("/teams/:teamId/set-pieces/:setPieceId/match-pack", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const setPieceId = parseParam(req.params.setPieceId);

  const [team] = await db.select().from(teamsTable).where(eq(teamsTable.id, teamId));
  const [setPiece] = await db
    .select()
    .from(setPiecesTable)
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)));

  if (!team || !setPiece) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const roles = await db.select().from(setPieceRolesTable).where(eq(setPieceRolesTable.setPieceId, setPieceId));
  const assignmentsResult = [];

  for (const role of roles) {
    const [assignment] = await db.select().from(roleAssignmentsTable).where(eq(roleAssignmentsTable.roleId, role.id));
    if (assignment) {
      const [player] = await db.select().from(playersTable).where(eq(playersTable.id, assignment.playerId));
      let backupPlayer = null;
      if (assignment.backupPlayerId) {
        const [bp] = await db.select().from(playersTable).where(eq(playersTable.id, assignment.backupPlayerId));
        backupPlayer = bp || null;
      }
      assignmentsResult.push({ role, player, backupPlayer });
    } else {
      assignmentsResult.push({ role, player: null, backupPlayer: null });
    }
  }

  res.json({
    team,
    setPiece,
    roles,
    assignments: assignmentsResult,
  });
});

router.put("/teams/:teamId/set-pieces/:setPieceId/preview", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const setPieceId = parseParam(req.params.setPieceId);
  const previewSchema = z.object({
    previewImageUrl: z.string().url(),
  });
  const parsed = previewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const [piece] = await db
    .update(setPiecesTable)
    .set({ previewImageUrl: parsed.data.previewImageUrl, updatedBy: req.user!.id })
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)))
    .returning();

  if (!piece) {
    res.status(404).json({ error: "Set piece not found" });
    return;
  }
  res.json({ previewImageUrl: piece.previewImageUrl });
});

router.post("/teams/:teamId/set-pieces/:setPieceId/clone", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const setPieceId = parseParam(req.params.setPieceId);

  const [source] = await db
    .select()
    .from(setPiecesTable)
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)));

  if (!source) {
    res.status(404).json({ error: "Set piece not found" });
    return;
  }

  const suffix = " (Kopie)";
  const clonedTitle = source.title.length + suffix.length > 255
    ? source.title.slice(0, 255 - suffix.length) + suffix
    : source.title + suffix;

  const result = await createWithinPlan(teamId, "set_pieces", res, async (tx) => {
    const [cloned] = await tx
      .insert(setPiecesTable)
      .values({
        teamId,
        title: clonedTitle,
        category: source.category,
        description: source.description,
        boardData: source.boardData ? withoutOutcomes(withoutPublication(source.boardData)) : null,
        coachingNotes: source.coachingNotes,
        media: source.media,
        status: "draft",
        createdBy: req.user!.id,
        updatedBy: req.user!.id,
      })
      .returning();

    const sourceRoles = await tx
      .select()
      .from(setPieceRolesTable)
      .where(eq(setPieceRolesTable.setPieceId, setPieceId));

    const roleIdMap = new Map<string, string>();

    for (const sr of sourceRoles) {
      const [newRole] = await tx
        .insert(setPieceRolesTable)
        .values({
          setPieceId: cloned.id,
          name: sr.name,
          description: sr.description,
          startPosition: sr.startPosition,
          movementPath: sr.movementPath,
          coachingPoint: sr.coachingPoint,
          sortOrder: sr.sortOrder,
        })
        .returning();
      roleIdMap.set(sr.id, newRole.id);
    }

    if (source.boardData) {
      const boardData = remapBoardRoleIds(source.boardData, roleIdMap);
      await tx.update(setPiecesTable).set({ boardData }).where(eq(setPiecesTable.id, cloned.id));
      cloned.boardData = boardData;
    }

    for (const sr of sourceRoles) {
      const assigns = await tx
        .select()
        .from(roleAssignmentsTable)
        .where(eq(roleAssignmentsTable.roleId, sr.id));
      for (const a of assigns) {
        const newRoleId = roleIdMap.get(sr.id);
        if (newRoleId) {
          await tx.insert(roleAssignmentsTable).values({
            roleId: newRoleId,
            playerId: a.playerId,
            backupPlayerId: a.backupPlayerId,
            notes: a.notes,
          });
        }
      }
    }

    await tx.insert(auditEventsTable).values({
      teamId,
      userId: req.user!.id,
      eventType: "set_piece_created",
      entityType: "set_piece",
      entityId: cloned.id,
      metadata: { title: cloned.title, clonedFrom: setPieceId },
    });

    const newRoles = await tx
      .select()
      .from(setPieceRolesTable)
      .where(eq(setPieceRolesTable.setPieceId, cloned.id));

    const allAssignments = [];
    for (const role of newRoles) {
      const assigns = await tx
        .select()
        .from(roleAssignmentsTable)
        .where(eq(roleAssignmentsTable.roleId, role.id));
      allAssignments.push(...assigns);
    }

    return { ...cloned, roles: newRoles, assignments: allAssignments };
  });

  if (result) res.status(201).json(result);
});

const roleSuggestionsSchema = z.object({
  playerIds: z.array(z.string().min(1)).max(100).optional(),
});

router.post(
  "/teams/:teamId/set-pieces/:setPieceId/role-suggestions",
  async (req, res): Promise<void> => {
    const teamId = await requireCoachAccess(req, res);
    if (!teamId) return;

    const setPieceId = parseParam(req.params.setPieceId);

    const parsed = roleSuggestionsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
      return;
    }

    // Verify set piece belongs to team.
    const [piece] = await db
      .select({ id: setPiecesTable.id })
      .from(setPiecesTable)
      .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)));
    if (!piece) {
      res.status(404).json({ error: "Set piece not found" });
      return;
    }

    // Load roles + current assignments for this set piece.
    const roles = await db
      .select()
      .from(setPieceRolesTable)
      .where(eq(setPieceRolesTable.setPieceId, setPieceId));
    const roleIds = roles.map(r => r.id);
    const assignments = roleIds.length
      ? await db
          .select()
          .from(roleAssignmentsTable)
          .where(inArray(roleAssignmentsTable.roleId, roleIds))
      : [];

    // Candidate players: requested ids (filtered to team) or all team players.
    const requestedIds = parsed.data.playerIds;
    const candidatePlayers = requestedIds && requestedIds.length > 0
      ? await db
          .select()
          .from(playersTable)
          .where(and(eq(playersTable.teamId, teamId), inArray(playersTable.id, requestedIds)))
      : await db.select().from(playersTable).where(eq(playersTable.teamId, teamId));

    const evaluations = evaluateRolesForPlayers({
      roles: roles.map(r => ({
        id: r.id,
        name: r.name,
        description: r.description,
        coachingPoint: r.coachingPoint,
        startPosition: r.startPosition as { x?: number | null; y?: number | null } | null,
      })),
      assignments: assignments.map(a => ({ roleId: a.roleId, playerId: a.playerId })),
      candidatePlayers: candidatePlayers.map(p => ({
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
      })),
      topN: 5,
    });

    res.json({ setPieceId, roles: evaluations });
  },
);

// Admin only: publish this set piece as (or over) a template that every team sees.
router.put("/teams/:teamId/set-pieces/:setPieceId/save-as-template", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;
  const [account] = await db.select({ email: usersTable.email, emailVerified: usersTable.emailVerified }).from(usersTable).where(eq(usersTable.id, req.user!.id));
  if (!isAdminUser(account)) { res.status(403).json({ error: "Only platform admins can publish templates" }); return; }
  const parsed = z.object({ templateId: z.string().min(1).max(255).optional() }).safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "Validation failed", details: parsed.error.issues }); return; }

  const setPieceId = parseParam(req.params.setPieceId);
  const [piece] = await db.select().from(setPiecesTable).where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)));
  if (!piece) { res.status(404).json({ error: "Set piece not found" }); return; }
  const roles = (await db.select().from(setPieceRolesTable).where(eq(setPieceRolesTable.setPieceId, setPieceId))).sort((a, b) => a.sortOrder - b.sortOrder);

  const values = {
    title: piece.title,
    category: piece.category,
    description: piece.description,
    coachingNote: piece.coachingNotes,
    media: piece.media,
    defaultRoles: roles.map((r) => ({ id: r.id, name: r.name, description: r.description ?? "", startPosition: { x: r.startPosition?.x ?? 50, y: r.startPosition?.y ?? 50 }, coachingPoint: r.coachingPoint ?? "" })),
    // Marker: the library sync must not overwrite a template an admin drew by hand.
    boardData: piece.boardData ? { ...withoutOutcomes(withoutPublication(piece.boardData)), editedByAdminAt: new Date().toISOString() } : null,
  };

  if (parsed.data.templateId) {
    const [template] = await db.update(setPieceTemplatesTable).set(values).where(eq(setPieceTemplatesTable.id, parsed.data.templateId)).returning();
    if (!template) { res.status(404).json({ error: "Template not found" }); return; }
    req.log.info({ templateId: template.id, by: req.user!.id }, "Template updated by platform admin");
    res.json(template);
    return;
  }
  const taken = new Set((await db.select({ slug: setPieceTemplatesTable.slug }).from(setPieceTemplatesTable)).map((r) => r.slug));
  const base = slugify(piece.title);
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  const [template] = await db.insert(setPieceTemplatesTable).values({ ...values, slug }).returning();
  req.log.info({ templateId: template.id, by: req.user!.id }, "Template created by platform admin");
  res.status(201).json(template);
});

router.get("/teams/:teamId/set-pieces/:setPieceId/preview", async (req, res): Promise<void> => {
  const teamId = await requireCoachAccess(req, res);
  if (!teamId) return;

  const setPieceId = parseParam(req.params.setPieceId);
  const [piece] = await db
    .select({ previewImageUrl: setPiecesTable.previewImageUrl })
    .from(setPiecesTable)
    .where(and(eq(setPiecesTable.id, setPieceId), eq(setPiecesTable.teamId, teamId)));

  if (!piece) {
    res.status(404).json({ error: "Set piece not found" });
    return;
  }
  res.json({ previewImageUrl: piece.previewImageUrl });
});

export default router;
