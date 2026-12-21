// Pure playback maths for the public site: which marker stands where at a given moment, and how the drawing
// follows when a marker is moved. The board editor and the player view keep their own Konva renderers.
import { entityPositionAtStep, findBallPass, findRoleRun, rolePositionAtStep } from '../components/editor/editorInteraction.ts';
import { annotationPath, easeInOutQuad, interpolatePath } from '../components/editor/pathUtils.ts';
import type { Annotation, AnimationStep, EntityMarker, Point, RolePositionSource, StepPositions } from '../components/editor/types';
import { FIFA_PITCH } from '../utils/pitchGeometry.ts';

export interface PlaybackBoard {
  annotations: Annotation[];
  entities: EntityMarker[];
  steps: AnimationStep[];
  stepPositions?: StepPositions;
  entityStepPositions?: StepPositions;
}

const isRun = (annotation: Annotation) => annotation.type === 'run_path' || annotation.type === 'curved_run';
const isPass = (annotation: Annotation) => annotation.type === 'pass_line' || annotation.type === 'curved_cross';
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

export function sceneAt(board: PlaybackBoard, roles: RolePositionSource[], stepIndex: number, progress: number) {
  const index = Math.max(0, Math.min(stepIndex, board.steps.length - 1));
  const stepId = board.steps[index]?.id;
  const nextId = board.steps[index + 1]?.id;
  const t = easeInOutQuad(Math.max(0, Math.min(1, progress)));
  const drawn = board.annotations.filter(annotation => !annotation.stepId || annotation.stepId === stepId);
  return {
    roles: roles.map(role => {
      const run = findRoleRun(role.id, drawn);
      return { id: role.id, position: run && t > 0 ? interpolatePath(annotationPath(run.type, run.points), t)
        : rolePositionAtStep(role, index, board.steps, board.annotations, board.stepPositions) };
    }),
    entities: board.entities.map(entity => {
      const from = entityPositionAtStep(entity, stepId, board.entityStepPositions);
      const pass = entity.type === 'ball' ? findBallPass(entity.id, board.entities, drawn) : undefined;
      const position = pass && t > 0 ? interpolatePath(annotationPath(pass.type, pass.points), t)
        : nextId ? mix(from, entityPositionAtStep(entity, nextId, board.entityStepPositions), entity.type === 'ball' ? 0 : t) : from;
      return { id: entity.id, type: entity.type, position, lift: pass?.type === 'curved_cross' ? Math.sin(Math.PI * t) : 0 };
    }),
    arrows: drawn.filter(annotation => isRun(annotation) || isPass(annotation)).map(annotation => ({
      id: annotation.id, run: isRun(annotation), path: annotationPath(annotation.type, annotation.points),
    })),
    progress: t,
  };
}

const metres = (a: Point, b: Point) =>
  Math.hypot((a.x - b.x) / 100 * FIFA_PITCH.fieldWidth, (a.y - b.y) / 100 * FIFA_PITCH.fieldLength / 2);
/** The ball lies beside a player, so a pass that belongs to them ends within this distance. */
const AT_FEET = 2.4;

/**
 * Move a marker for as long as it stays in the same place, and take its runs and passes along. Every phase stores
 * its own positions; changing only one of them would make the marker jump back when the next phase starts.
 * The ball keeps its position in the first phase: a corner is always taken from the corner arc.
 */
export function moveMarker(board: PlaybackBoard, stepIndex: number, markerId: string, to: Point): PlaybackBoard {
  const { steps } = board;
  const isEntity = board.entities.some(entity => entity.id === markerId);
  const source = (isEntity ? board.entityStepPositions : board.stepPositions) ?? {};
  const at = (index: number) => source[steps[index]?.id]?.[markerId];
  const old = at(stepIndex);
  if (!old) return board;
  const runIn = (index: number) => findRoleRun(markerId, board.annotations.filter(item => item.stepId === steps[index]?.id));
  const stays = (index: number) => { const point = at(index); return !!point && metres(point, old) < 0.3; };
  let first = stepIndex;
  while (first > 0 && stays(first - 1) && !runIn(first - 1)) first--;
  let last = stepIndex;
  while (last < steps.length - 1 && stays(last + 1) && !runIn(last)) last++;

  const dx = to.x - old.x, dy = to.y - old.y;
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  const shift = (point: Point, share = 1): Point => ({ x: clamp(point.x + dx * share), y: clamp(point.y + dy * share) });
  const inPhases = (from: number, until: number, id?: string) => steps.findIndex(step => step.id === id) >= from &&
    steps.findIndex(step => step.id === id) <= until;
  const move = (positions: StepPositions, id: string, next: (point: Point) => Point, from = first): StepPositions =>
    Object.fromEntries(Object.entries(positions).map(([stepId, points]) =>
      [stepId, points[id] && inPhases(from, last, stepId) ? { ...points, [id]: next(points[id]) } : points]));

  if (isEntity) return { ...board,
    entities: first === 0 ? board.entities.map(entity => entity.id === markerId ? { ...entity, position: { ...to } } : entity) : board.entities,
    entityStepPositions: move(source, markerId, () => ({ ...to })) };

  const arriving = first > 0 ? runIn(first - 1) : undefined;
  const leaving = runIn(last);
  const annotations = board.annotations.map(annotation => {
    const end = annotation.points.length - 1;
    if (annotation === arriving || annotation === leaving) return { ...annotation, points: annotation.points.map((point, index) =>
      (annotation === leaving && index === 0) || (annotation === arriving && index === end) ? { ...to } : point) };
    if (!isPass(annotation) || !inPhases(first - 1, last, annotation.stepId)) return annotation;
    const startsHere = metres(annotation.points[0], old) < AT_FEET && !inPhases(0, 0, annotation.stepId);
    const endsHere = metres(annotation.points[end], old) < AT_FEET;
    if (!startsHere && !endsHere) return annotation;
    return { ...annotation, points: annotation.points.map((point, index) => index === 0 ? startsHere ? shift(point) : point
      : index === end ? endsHere ? shift(point) : point : shift(point, 0.5)) };
  });
  let entityStepPositions = board.entityStepPositions ?? {};
  for (const ball of board.entities.filter(entity => entity.type === 'ball')) {
    entityStepPositions = move(entityStepPositions, ball.id, point => metres(point, old) < AT_FEET ? shift(point) : point, Math.max(1, first));
  }
  return { ...board, annotations, stepPositions: move(source, markerId, () => ({ ...to })), entityStepPositions };
}
