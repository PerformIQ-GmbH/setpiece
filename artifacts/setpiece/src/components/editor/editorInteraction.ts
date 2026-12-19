import type { Annotation, EntityMarker, Point, RolePositionSource, StepPositions } from './types';

export interface DrawingMarker {
  id: string;
  type: 'role' | EntityMarker['type'];
  position: Point;
  label?: string;
}

export type DrawingPreference = 'role' | 'ball';
export type ResolvedDrawingPoint = { position: Point; marker?: DrawingMarker };
export type DrawingPointResolver = (point: Point, preference?: DrawingPreference) => ResolvedDrawingPoint;

const SNAP_ENTER_MARGIN = 8;
const SNAP_EXIT_MARGIN = 16;

function markerRadius(type: DrawingMarker['type']) {
  return type === 'ball' ? 10 : type === 'goalkeeper' ? 18 : 16;
}

/** The eraser works in stage coordinates. Only the visible symbol scales with zoom. */
export function eraserRadius(zoom: number, target: EntityMarker['type'] | 'label' | 'line', markerScale = 1) {
  if (target === 'line') return 14 / zoom;
  if (target === 'label') return 22 / zoom;
  return Math.max(22 / zoom, markerRadius(target) * markerScale + 6 / zoom);
}

export function findDrawingMarker(point: Point, markers: readonly DrawingMarker[], toPixel: (point: Point) => Point,
  zoom: number, preference?: DrawingPreference, retainedMarkerId?: string, markerScale = 1): DrawingMarker | undefined {
  const pixel = toPixel(point);
  let nearest: DrawingMarker | undefined;
  let distance = Infinity;
  for (const marker of markers) {
    const target = toPixel(marker.position);
    const next = Math.hypot(pixel.x - target.x, pixel.y - target.y) * zoom;
    // The marker scales with the stage. Both margins stay in CSS pixels.
    const radius = markerRadius(marker.type) * markerScale * zoom;
    if (marker.id === retainedMarkerId && next <= radius + SNAP_EXIT_MARGIN) return marker;
    if (next > radius + SNAP_ENTER_MARGIN) continue;
    if (next < distance || (next === distance && marker.type === preference && nearest?.type !== preference)) {
      nearest = marker;
      distance = next;
    }
  }
  return nearest;
}

/** The drawing preview and the saved arrow use the same marker choice. */
export function finalizeDrawingPoints(points: Point[], resolvePoint: DrawingPointResolver, isRun: boolean) {
  return bindDrawingPoints(points.map((point, index) =>
    resolvePoint(point, index === 0 ? isRun ? 'role' : 'ball' : undefined)), isRun);
}

export function bindDrawingPoints(resolved: readonly ResolvedDrawingPoint[], isRun: boolean) {
  const start = resolved[0]?.marker;
  const end = resolved.length > 1 ? resolved.at(-1)?.marker : undefined;
  return {
    points: resolved.map(({ position }) => ({ ...position })),
    snappedStartRef: start?.id,
    snappedEndRef: end?.id,
    linkedRoleId: isRun && start?.type === 'role' ? start.id : undefined,
  };
}

/** A curved run can return to its origin. Only stationary paths are invalid. */
export function hasPathLength(points: readonly Point[]): boolean {
  return points.some(point => point.x !== points[0].x || point.y !== points[0].y);
}

/** A free sketch never assigns a movement to a player by array order. */
export function findRoleRun(roleId: string, annotations: Annotation[]): Annotation | undefined {
  return annotations.find(annotation => annotation.linkedRoleId === roleId &&
    (annotation.type === 'run_path' || annotation.type === 'curved_run') && hasPathLength(annotation.points));
}

export function rolePositionAtStep(role: RolePositionSource, index: number, steps: readonly { id: string }[],
  annotations: Annotation[], positions?: StepPositions): Point {
  const target = Math.max(0, Math.min(index, steps.length - 1));
  const stepId = steps[target]?.id;
  if (stepId && positions?.[stepId]?.[role.id]) return positions[stepId][role.id];
  let position = { x: role.startPosition?.x ?? role.position?.x ?? 50, y: role.startPosition?.y ?? role.position?.y ?? 50 };
  for (let i = 0; i < target; i++) {
    const id = steps[i].id;
    const run = findRoleRun(role.id, annotations.filter(annotation => annotation.stepId === id));
    position = run?.points[run.points.length - 1] ?? positions?.[id]?.[role.id] ?? position;
  }
  return position;
}

export function entityPositionAtStep(entity: EntityMarker, stepId?: string, positions?: StepPositions): Point {
  return (stepId ? positions?.[stepId]?.[entity.id] : undefined) ?? entity.position;
}

export function findBallPass(ballId: string, entities: EntityMarker[], annotations: Annotation[]): Annotation | undefined {
  const balls = entities.filter(entity => entity.type === 'ball');
  const passes = annotations.filter(annotation => (annotation.type === 'pass_line' || annotation.type === 'curved_cross') &&
    hasPathLength(annotation.points));
  return passes.find(pass => pass.snappedStartRef === ballId) ??
    (balls[0]?.id === ballId ? passes.find(pass => !balls.some(ball => ball.id === pass.snappedStartRef)) : undefined);
}

export function moveAnnotationGeometry(annotation: Annotation, dx: number, dy: number): Annotation {
  if (!annotation.points.length || (dx === 0 && dy === 0)) return annotation;
  // Clamp the translation once, so moving near an edge preserves its shape.
  const xs = annotation.points.map(point => point.x);
  const ys = annotation.points.map(point => point.y);
  const x = Math.max(-Math.min(...xs), Math.min(100 - Math.max(...xs), dx));
  const y = Math.max(-Math.min(...ys), Math.min(100 - Math.max(...ys), dy));
  return { ...annotation, snappedStartRef: undefined, snappedEndRef: undefined,
    points: annotation.points.map(point => ({ x: point.x + x, y: point.y + y })) };
}

export function updateAnnotationEndpoint(annotation: Annotation, index: number, position: Point, marker?: DrawingMarker): Annotation {
  if (index < 0 || index >= annotation.points.length) return annotation;
  const points = [...annotation.points];
  points[index] = marker ? { ...marker.position } :
    { x: Math.max(0, Math.min(100, position.x)), y: Math.max(0, Math.min(100, position.y)) };
  // A different manually assigned runner takes precedence over the geometric start.
  const reassignRunner = index === 0 && marker?.type === 'role' &&
    (annotation.type === 'run_path' || annotation.type === 'curved_run') &&
    annotation.linkedRoleId === annotation.snappedStartRef;
  return { ...annotation, points,
    ...(reassignRunner ? { linkedRoleId: marker.id } : {}),
    snappedStartRef: index === 0 ? marker?.id : annotation.snappedStartRef,
    snappedEndRef: index === points.length - 1 ? marker?.id : annotation.snappedEndRef };
}
