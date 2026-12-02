import { randomUUID } from "node:crypto";
import type { AiDraft } from "./aiDraftModel";

type Point = { x: number; y: number };
export const draftPointToBoard = ({ x, y }: Point): Point => ({ x: x * 100, y: y * 100 });

export function aiDraftCoachingNotes(draft: AiDraft, accepted: ReadonlySet<string>) {
  return [
    ...draft.uncertainties.map(({ message }) => `Vor Veröffentlichung prüfen – ${message}`),
    ...draft.suggestions.filter(({ id }) => accepted.has(id)).map(({ title, detail }) => `${title} – ${detail}`),
  ].join("\n");
}

export function makeDraftVariant(draft: AiDraft, roleIds: ReadonlyMap<string, string>, coachingNotes: string) {
  const steps = draft.steps.map(({ label }, sortOrder) => ({ id: randomUUID(), label, sortOrder }));
  const entities = [
    { id: "ball", type: "ball", position: draftPointToBoard(draft.ball) },
    ...draft.opponents.map(({ id, position }, index) => ({
      id: `opponent-${id}`, type: "opponent", position: draftPointToBoard(position), label: `G${index + 1}`,
    })),
  ];
  const entityIds = new Map([["ball", "ball"], ...draft.opponents.map(({ id }) => [id, `opponent-${id}`] as const)]);
  const rolePositions = new Map(draft.roles.map(({ id, position }) => [id, position]));
  const markerPositions = new Map([["ball", draft.ball] as const, ...draft.opponents.map(({ id, position }) => [id, position] as const)]);
  const stepPositions: Record<string, Record<string, Point>> = {};
  const entityStepPositions: Record<string, Record<string, Point>> = {};
  const annotations = draft.steps.flatMap((phase, index) => {
    const stepId = steps[index].id;
    for (const [id, point] of Object.entries(phase.positions ?? {})) {
      (roleIds.has(id) ? rolePositions : markerPositions).set(id, point);
    }
    stepPositions[stepId] = Object.fromEntries([...rolePositions].map(([id, point]) => [roleIds.get(id)!, draftPointToBoard(point)]));
    entityStepPositions[stepId] = Object.fromEntries([...markerPositions].map(([id, point]) => [entityIds.get(id)!, draftPointToBoard(point)]));
    const paths = phase.arrows.map((path, layerOrder) => {
      const kind = path.kind;
      const roleId = path.roleId ? roleIds.get(path.roleId) : undefined;
      const fromRole = path.roleId ? rolePositions.get(path.roleId) : undefined;
      const ball = markerPositions.get("ball");
      const isAtStart = (point: Point | undefined) => path.from.x === point?.x && path.from.y === point?.y;
      const snappedStartRef = kind === "pass" && isAtStart(ball) ? "ball" : isAtStart(fromRole) ? roleId : undefined;
      return {
        id: randomUUID(), type: kind === "pass" ? "pass_line" : "run_path", stepId,
        points: [draftPointToBoard(path.from), draftPointToBoard(path.to)], color: kind === "pass" ? "#ffffff" : "#10b981",
        strokeWidth: 2.5, dashed: kind === "run", arrowhead: true, layerOrder,
        ...(roleId ? { linkedRoleId: roleId } : {}),
        ...(snappedStartRef ? { snappedStartRef } : {}),
      };
    });
    for (const path of phase.arrows) {
      if (path.kind === "run" && path.roleId) rolePositions.set(path.roleId, path.to);
    }
    return paths;
  });
  return {
    id: randomUUID(), name: draft.title.slice(0, 80), recognitionCue: "", teamSignal: "",
    roleTasks: Object.fromEntries(draft.roles.map(({ id, task }) => [roleIds.get(id)!, { description: task }])),
    ...(coachingNotes ? { coachingNotes } : {}),
    annotations, entities, steps, stepPositions, entityStepPositions,
  };
}
