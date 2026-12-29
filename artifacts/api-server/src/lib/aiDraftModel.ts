import { z } from "zod/v4";

export const draftCategorySchema = z.enum([
  "offensive_corner_left", "offensive_corner_right", "defensive_corner_left", "defensive_corner_right",
  "direct_free_kick_left", "direct_free_kick_central", "direct_free_kick_right",
  "indirect_free_kick_left", "indirect_free_kick_wide", "indirect_free_kick_right",
  "attacking_throw_in", "defensive_throw_in",
]);

// Same reference area as pitchOrientationForCategory in the web app: throw-ins use the full pitch.
export const halfPitchGuide = "x=0..1 always spans the full 68 m pitch width and y=0..1 always spans the 52.5 m from the goal line (y=0) to the halfway line (y=1). Penalty area x 0.204-0.796, y 0-0.314; goal area x 0.365-0.635, y 0-0.105; penalty spot x 0.5, y 0.21; goal posts x 0.446 and 0.554, y 0; corners x 0 and 1, y 0.";
export const fullPitchGuide = "x=0..1 always spans the full 68 m pitch width and y=0..1 always spans the full 105 m from the opponents' goal line (y=0) to the coach's own goal line (y=1), halfway line y 0.5. Both penalty areas x 0.204-0.796, y 0-0.157 and y 0.843-1; both goal areas x 0.365-0.635, y 0-0.052 and y 0.948-1; penalty spots x 0.5, y 0.105 and y 0.895; goal posts x 0.446 and 0.554; touchlines x 0 and x 1.";

// Identifiers are local to one sketch. Restrict them before using them as object keys.
const id = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/).refine(
  (value) => value !== "ball" && !Object.hasOwn(Object.prototype, value),
);
const text = (limit: number) => z.string().trim().max(limit);
const point = z.strictObject({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) });
const arrow = z.strictObject({
  id,
  kind: z.enum(["pass", "run"]),
  from: point,
  to: point,
  roleId: id.optional(),
});
const draftObject = z.strictObject({
  title: text(120).min(1),
  category: draftCategorySchema,
  description: text(1200),
  roles: z.array(z.strictObject({ id, name: text(80).min(1), position: point, task: text(500) })).min(1).max(11),
  ball: point,
  opponents: z.array(z.strictObject({ id, position: point })).max(11),
  steps: z.array(z.strictObject({
    label: text(60).min(1),
    arrows: z.array(arrow).max(20),
    positions: z.record(z.union([id, z.literal("ball")]), point).optional(),
  })).min(1).max(3),
  uncertainties: z.array(z.strictObject({
    id,
    message: text(300).min(1),
    stepIndex: z.number().int().min(0).max(2),
    arrowId: id.optional(),
  })).max(12),
  suggestions: z.array(z.strictObject({ id, title: text(80).min(1), detail: text(300).min(1) })).max(3),
});

export const aiDraftJsonSchema = z.toJSONSchema(draftObject);

export const aiDraftSchema = draftObject.superRefine((draft, ctx) => {
  const roleIds = new Set(draft.roles.map((role) => role.id));
  const markerIds = new Set(["ball", ...roleIds, ...draft.opponents.map(({ id }) => id)]);
  const arrowIds = draft.steps.flatMap((step) => step.arrows.map((path) => path.id));
  const report = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
  if (markerIds.size !== 1 + draft.roles.length + draft.opponents.length) report(["roles"], "Marker IDs must be unique");
  if (new Set(arrowIds).size !== arrowIds.length) report(["steps"], "Arrow IDs must be unique");
  if (new Set(draft.uncertainties.map(({ id }) => id)).size !== draft.uncertainties.length) report(["uncertainties"], "Note IDs must be unique");
  if (new Set(draft.suggestions.map(({ id }) => id)).size !== draft.suggestions.length) report(["suggestions"], "Suggestion IDs must be unique");

  for (const [stepIndex, step] of draft.steps.entries()) {
    for (const markerId of Object.keys(step.positions ?? {})) {
      if (!markerIds.has(markerId)) report(["steps", stepIndex, "positions"], "Unknown marker");
    }
    for (const [arrowIndex, path] of step.arrows.entries()) {
      if (path.roleId && !roleIds.has(path.roleId)) report(["steps", stepIndex, "arrows", arrowIndex], "Unknown role");
      if (path.from.x === path.to.x && path.from.y === path.to.y) report(["steps", stepIndex, "arrows", arrowIndex], "Arrow requires distinct points");
    }
  }
  for (const [index, note] of draft.uncertainties.entries()) {
    const step = draft.steps[note.stepIndex];
    if (!step || (note.arrowId && !step.arrows.some((path) => path.id === note.arrowId))) {
      report(["uncertainties", index], "Unknown phase or arrow");
    }
  }
});

export type AiDraft = z.infer<typeof aiDraftSchema>;
export const aiDraftAnalyzeSchema = z.strictObject({
  requestId: z.uuid(),
  category: draftCategorySchema,
  direction: z.enum(["up", "down"]),
  language: z.enum(["de", "fr"]).optional(),
  notes: text(1000).optional(),
  image: z.strictObject({
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    data: z.base64().min(1).max(5_592_408),
  }).optional(),
  text: text(24_000).min(1).optional(),
}).refine((input) => Boolean(input.image) !== Boolean(input.text), "Provide exactly one image or text");

const saveFields = {
  requestId: z.uuid(),
  draft: aiDraftSchema,
  acceptedSuggestionIds: z.array(id).max(3).optional(),
};
export const aiDraftSaveSchema = z.strictObject(saveFields);
export const aiDraftVariantSchema = z.strictObject({
  ...saveFields,
  setPieceId: z.string().trim().min(1).max(128),
  roleMap: z.record(id, z.string().trim().min(1).max(128)),
  expectedVersion: z.number().int().positive().optional(),
});
