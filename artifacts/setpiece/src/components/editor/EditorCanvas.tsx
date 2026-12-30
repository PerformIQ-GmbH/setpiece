import { localText } from '../../lib/frEditor.ts';
import { useRef, useMemo, useCallback, useState, useEffect, useLayoutEffect, useImperativeHandle, forwardRef } from 'react';
import { Stage, Layer, Group, Line, Arrow, Circle as KonvaCircle } from 'react-konva';
import type Konva from 'konva';
import { PremiumPitch } from './PremiumPitch';
import { OffensiveCornerPitch } from './OffensiveCornerPitch';
import { TeamPlayerMarker, OpponentMarker, GoalkeeperMarker, BallMarker } from './markers';
import { AnnotationLayer, AnnotationHandles } from './AnnotationLayer';
import { useEditorStore } from './editorStore';
import type { Point, Annotation, AnnotationType, EditorTool, EntityMarker } from './types';
import { bindDrawingPoints, entityPositionAtStep, eraserRadius, findBallPass, findDrawingMarker, findRoleRun,
  hasPathLength, moveAnnotationGeometry, rolePositionAtStep, type DrawingMarker, type DrawingPreference, type ResolvedDrawingPoint } from './editorInteraction';
import { snapHaptic, type HapticPointer } from './editorHaptics';
import { editorKeyboardBlocked } from './keyboardScope';
import { buildPitchAnchors, snapPosition } from './snapUtils';
import { buildPitchGeometry, editorPitchPadding, pitchOrientationForCategory } from '@/utils/pitchGeometry';
import { annotationPath, interpolatePath, subPath, easeInOutQuad, distToSegment, REDUCED_MOTION } from './pathUtils';

/** Clamp one axis of the stage pan offset so the pitch never leaves the viewport. */
export function clampViewAxis(value: number, size: number, scale: number): number {
  return Math.max(size - size * scale, Math.min(0, value));
}

const MAX_ZOOM = 4;
const FULL_VIEW = { scale: 1, x: 0, y: 0 };

function SnapRing({ markerRef }: { markerRef: React.Ref<Konva.Group> }) {
  return <Group ref={markerRef} visible={false}>
    <KonvaCircle stroke="#042f2e" strokeWidth={5} />
    <KonvaCircle stroke="#5eead4" strokeWidth={2.5} />
  </Group>;
}

const TOOL_HOTKEYS: Record<string, EditorTool> = {
  v: 'select',
  p: 'team_player',
  o: 'opponent',
  g: 'goalkeeper',
  b: 'ball',
  r: 'run_path',
  c: 'curved_run',
  l: 'pass_line',
  x: 'curved_cross',
  z: 'zone_circle',
  u: 'zone_rect',
  t: 'label',
  e: 'erase',
};

interface RoleData {
  id: string;
  name: string;
  startPosition?: { x?: number | null; y?: number | null } | null;
}

interface AssignmentData {
  roleId: string;
  playerId: string;
}

interface PlayerData {
  id: string;
  firstName: string;
  lastName: string;
  shirtNumber?: number | null;
}

export interface EditorSnapTarget {
  id: string;
  kind: 'ball' | 'role' | 'marker';
  label?: string;
}

interface EditorCanvasProps {
  width: number;
  height: number;
  roles: RoleData[];
  assignments: AssignmentData[];
  players?: PlayerData[];
  activeRoleId: string | null;
  category?: string;
  readOnly?: boolean;
  fitViewport?: boolean;
  compact?: boolean;
  hapticsEnabled?: boolean;
  onSnapTargetChange?: (target: EditorSnapTarget | null) => void;
  onRoleClick: (roleId: string) => void;
  onRoleDragEnd: (roleId: string, pos: { x: number; y: number }) => void;
  /** Replaces the default update of the active phase when an entity is dragged or any marker is moved by keyboard. */
  onMarkerMove?: (markerId: string, pos: Point) => void;
  onPitchClick: (pos: { x: number; y: number }) => void;
  onLabelPrompt: (pos: Point) => void;
}

export interface EditorCanvasHandle {
  toDataURL: (config?: { pixelRatio?: number; mimeType?: string }) => string;
  finishDrawing: () => void;
  getLastDrawingPointScreen: () => { x: number; y: number } | null;
  getStage: () => Konva.Stage | null;
  pointToScreen: (point: Point) => Point | null;
}

export const EditorCanvas = forwardRef<EditorCanvasHandle, EditorCanvasProps>(function EditorCanvas({
  width, height, roles, assignments, players,
  activeRoleId, category = '', readOnly = false, fitViewport = false, compact = false, onRoleClick, onRoleDragEnd, onMarkerMove, onPitchClick, onLabelPrompt,
  hapticsEnabled = true, onSnapTargetChange,
}, ref) {
  const isCornerKick = category.includes('corner');
  const orientation = pitchOrientationForCategory(category);
  const halfPitch = orientation === 'half';
  const PAD = editorPitchPadding(width, orientation);
  const pitchTheme = useEditorStore((s) => s.pitchTheme);
  const lightPitch = pitchTheme === 'light';
  const stageRef = useRef<Konva.Stage>(null);
  const [hoveredRoleId, setHoveredRoleId] = useState<string | null>(null);
  const cursorPoint = useRef<ResolvedDrawingPoint | null>(null);
  const fixedMarkerIds = useRef<(string | undefined)[]>([]);
  const drawingGestureRef = useRef<{
    start: ResolvedDrawingPoint;
    screenStart: Point;
    dragged: boolean;
    pointer: HapticPointer;
  } | null>(null);
  const cancelEndpointDrag = useRef<(() => void) | null>(null);
  const lastPointerType = useRef<HapticPointer>('mouse');
  const reportedSnapTarget = useRef<string | undefined>(undefined);
  const snapTargetCallback = useRef(onSnapTargetChange);
  useLayoutEffect(() => { snapTargetCallback.current = onSnapTargetChange; }, [onSnapTargetChange]);
  const previewLine = useRef<Konva.Line>(null);
  const startSnapRing = useRef<Konva.Group>(null);
  const endSnapRing = useRef<Konva.Group>(null);
  const endpointSnapRing = useRef<Konva.Group>(null);
  const selectedSnapRings = useRef<Konva.Group>(null);

  useEffect(() => {
    const container = stageRef.current?.container();
    if (!container || readOnly) return;
    container.tabIndex = 0;
    container.setAttribute('role', 'application');
    container.setAttribute('aria-label', localText('Taktikfeld', 'Tableau tactique'));
  }, [readOnly]);

  const geometry = useMemo(() => buildPitchGeometry({ width, height, pad: PAD, orientation }), [width, height, PAD, orientation]);
  const { pitchW, pitchH, boundary } = geometry;
  const toPixel = geometry.percentToPixel;
  const toPct = geometry.pixelToPercent;
  const pitchAnchors = useMemo(() => buildPitchAnchors(geometry), [geometry]);

  const activeTool = useEditorStore((s) => s.activeTool);
  const annotations = useEditorStore((s) => s.annotations);
  const selectedAnnotationId = useEditorStore((s) => s.selectedAnnotationId);
  const setSelectedAnnotationId = useEditorStore((s) => s.setSelectedAnnotationId);
  const addAnnotation = useEditorStore((s) => s.addAnnotation);
  const drawingPoints = useEditorStore((s) => s.drawingPoints);
  const addDrawingPoint = useEditorStore((s) => s.addDrawingPoint);
  const clearDrawingPoints = useEditorStore((s) => s.clearDrawingPoints);
  const strokeColor = useEditorStore((s) => s.strokeColor);
  const strokeWidth = useEditorStore((s) => s.strokeWidth);
  const showArrowhead = useEditorStore((s) => s.showArrowhead);

  const entities = useEditorStore((s) => s.entities);
  const entityStepPositions = useEditorStore((s) => s.entityStepPositions);
  const addEntity = useEditorStore((s) => s.addEntity);
  const updateEntity = useEditorStore((s) => s.updateEntity);
  const selectedEntityId = useEditorStore((s) => s.selectedEntityId);
  const setSelectedEntityId = useEditorStore((s) => s.setSelectedEntityId);
  const deleteAnnotation = useEditorStore((s) => s.deleteAnnotation);
  const moveAnnotation = useEditorStore((s) => s.moveAnnotation);
  const updateAnnotationPoint = useEditorStore((s) => s.updateAnnotationPoint);
  const updateAnnotationRadius = useEditorStore((s) => s.updateAnnotationRadius);
  const deleteEntity = useEditorStore((s) => s.deleteEntity);

  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const showGrid = useEditorStore((s) => s.showGrid);
  const updateSnappedAnnotations = useEditorStore((s) => s.updateSnappedAnnotations);
  const layerVisibility = useEditorStore((s) => s.layerVisibility);
  const layerLocked = useEditorStore((s) => s.layerLocked);
  const setContextMenu = useEditorStore((s) => s.setContextMenu);

  const view = useEditorStore((s) => fitViewport ? FULL_VIEW : s.view);
  // Keep tightly grouped players selectable as zoom opens the space between them.
  const crowdedSetPiece = category.includes('corner') || category.includes('free_kick');
  const symbolScale = category.includes('throw_in') ? Math.min(1, 1.12 / view.scale)
    : crowdedSetPiece ? Math.min(compact ? 0.8 : 1, 1.1 / view.scale) : 1;
  const setView = useEditorStore((s) => s.setView);
  const beginDrag = useEditorStore((s) => s.beginDrag);
  const snapshotBoard = useEditorStore((s) => s.snapshotBoard);

  // Live feedback while a marker is dragged: magnet target + alignment guides.
  const [dragGuides, setDragGuides] = useState<{ snap?: Point; vx?: number; hy?: number } | null>(null);

  const animation = useEditorStore((s) => s.animation);
  const setAnimationProgress = useEditorStore((s) => s.setAnimationProgress);
  const setAnimationPlaying = useEditorStore((s) => s.setAnimationPlaying);
  const steps = useEditorStore((s) => s.steps);
  const activeVariantId = useEditorStore((s) => s.activeVariantId);
  const goToNextStep = useEditorStore((s) => s.goToNextStep);

  const [stepTransitionT, setStepTransitionT] = useState(1);
  const prevStepIndexRef = useRef(animation.activeStepIndex);
  const prevVariantIdRef = useRef(activeVariantId);
  const transitionFromStepRef = useRef(animation.activeStepIndex);

  useEffect(() => {
    if (prevVariantIdRef.current !== activeVariantId || animation.playing) {
      prevVariantIdRef.current = activeVariantId;
      prevStepIndexRef.current = animation.activeStepIndex;
      setStepTransitionT(1);
      return;
    }
    if (prevStepIndexRef.current !== animation.activeStepIndex && !animation.playing) {
      transitionFromStepRef.current = prevStepIndexRef.current;
      prevStepIndexRef.current = animation.activeStepIndex;
      if (REDUCED_MOTION) {
        setStepTransitionT(1);
        return undefined;
      }
      setStepTransitionT(0);
      let start: number | null = null;
      let frameId: number;
      let cancelled = false;
      const duration = 300;
      const animate = (ts: number) => {
        if (cancelled) return;
        if (!start) start = ts;
        const elapsed = ts - start;
        const t = Math.min(elapsed / duration, 1);
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        setStepTransitionT(eased);
        if (t < 1) {
          frameId = requestAnimationFrame(animate);
        }
      };
      frameId = requestAnimationFrame(animate);
      return () => {
        cancelled = true;
        cancelAnimationFrame(frameId);
      };
    } else {
      prevStepIndexRef.current = animation.activeStepIndex;
    }
    return undefined;
  }, [activeVariantId, animation.activeStepIndex, animation.playing]);

  const hasFocusedElement = activeRoleId !== null || selectedEntityId !== null;

  useEffect(() => {
    if (!animation.playing) return;
    let animFrame: number;
    let lastTime = performance.now();
    const progressRef = { current: useEditorStore.getState().animation.progress };
    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      const state = useEditorStore.getState();
      const speed = state.animation.speed;
      const newProgress = progressRef.current + dt * 0.2 * speed;
      if (newProgress >= 1) {
        setAnimationProgress(1);
        if (state.animation.playMode === 'all' && state.animation.activeStepIndex < state.steps.length - 1) {
          goToNextStep();
          progressRef.current = 0;
          lastTime = now;
          animFrame = requestAnimationFrame(tick);
          return;
        }
        setAnimationPlaying(false);
        return;
      }
      progressRef.current = newProgress;
      setAnimationProgress(newProgress);
      animFrame = requestAnimationFrame(tick);
    };
    animFrame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animFrame);
  }, [animation.playing]);


  const isDrawingTool = ['run_path', 'curved_run', 'pass_line', 'curved_cross'].includes(activeTool);
  const isRunTool = activeTool === 'run_path' || activeTool === 'curved_run';
  const forceDashed = useEditorStore((s) => s.forceDashed);
  const isDashed = forceDashed || ['run_path', 'curved_run'].includes(activeTool);
  const isCurved = ['curved_run', 'curved_cross'].includes(activeTool);
  const isZoneTool = ['zone_circle', 'zone_rect'].includes(activeTool);
  const isEntityTool = ['team_player', 'opponent', 'goalkeeper', 'ball'].includes(activeTool);

  const stepPositions = useEditorStore((s) => s.stepPositions);
  const sortedStepIds = steps.map(s => s.id);
  const activeStepId = sortedStepIds[animation.activeStepIndex];

  const computeStepResolvedPosition = useCallback((role: RoleData, stepIndex: number): Point =>
    rolePositionAtStep(role, stepIndex, steps, annotations, stepPositions), [steps, annotations, stepPositions]);

  const markerRefs = useMemo<DrawingMarker[]>(() => [
    ...entities.map((entity): DrawingMarker => ({ id: entity.id, type: entity.type, label: entity.label,
      position: entityPositionAtStep(entity, activeStepId, entityStepPositions) })),
    ...roles.map((role): DrawingMarker => ({ id: role.id, type: 'role', label: role.name,
      position: computeStepResolvedPosition(role, animation.activeStepIndex) })),
  ], [entities, roles, activeStepId, entityStepPositions, computeStepResolvedPosition, animation.activeStepIndex]);
  const visibleMarkerRefs = useMemo(() => markerRefs.filter(({ type }) =>
    layerVisibility[type === 'opponent' ? 'opponents' : type === 'ball' ? 'ball' : 'team']),
  [markerRefs, layerVisibility]);

  const findArrowSnap = useCallback((point: Point, preference?: DrawingPreference, retainedMarkerId?: string) =>
    snapEnabled ? findDrawingMarker(point, visibleMarkerRefs, toPixel, view.scale, preference, retainedMarkerId, symbolScale) : undefined,
  [snapEnabled, visibleMarkerRefs, toPixel, view.scale, symbolScale]);

  const resolveFixedPoint = useCallback((point: Point, index: number): ResolvedDrawingPoint => {
    const marker = snapEnabled ? visibleMarkerRefs.find(item => item.id === fixedMarkerIds.current[index]) : undefined;
    return { marker, position: marker?.position ?? snapPosition(point, [], snapEnabled, undefined, pitchAnchors) };
  }, [snapEnabled, visibleMarkerRefs, pitchAnchors]);

  const hideSnapRings = readOnly || animation.playing || animation.progress > 0;
  const canPreview = isDrawingTool && !hideSnapRings && layerVisibility.actions && !layerLocked.actions;
  const startPreference: DrawingPreference = isRunTool ? 'role' : 'ball';
  const reportSnapTarget = useCallback((marker?: DrawingMarker) => {
    if (reportedSnapTarget.current === marker?.id) return;
    reportedSnapTarget.current = marker?.id;
    snapTargetCallback.current?.(marker ? {
      id: marker.id,
      kind: marker.type === 'ball' || marker.type === 'role' ? marker.type : 'marker',
      label: marker.label,
    } : null);
  }, []);
  useLayoutEffect(() => () => reportSnapTarget(), [reportSnapTarget]);
  const readPointer = useCallback((event: Event): HapticPointer => {
    if ('touches' in event) return 'touch';
    if ('pointerType' in event && event.pointerType) {
      return event.pointerType === 'touch' || event.pointerType === 'pen' ? event.pointerType : 'mouse';
    }
    return lastPointerType.current;
  }, []);
  const pulseSnap = useCallback((event: Event, previousMarkerId?: string, markerId?: string) => {
    snapHaptic(hapticsEnabled, readPointer(event), previousMarkerId, markerId);
  }, [hapticsEnabled, readPointer]);
  const updateSnapRing = useCallback((ring: Konva.Group | null, marker?: DrawingMarker) => {
    if (!ring) return;
    if (!marker) {
      ring.hide();
      return;
    }
    const radius = marker.type === 'ball' ? 15 : 22;
    for (const child of ring.getChildren()) (child as Konva.Circle).radius(radius);
    ring.setAttrs({ ...toPixel(marker.position), scaleX: symbolScale, scaleY: symbolScale, visible: true });
  }, [toPixel, symbolScale]);

  // Konva draws the changed overlay on its next frame, without a React render
  // of the board for every pointer event.
  const refreshDrawingPreview = useCallback(() => {
    if (!canPreview) return;
    const gesture = drawingGestureRef.current;
    const fixed = gesture?.dragged ? [gesture.start] : useEditorStore.getState().drawingPoints.map(resolveFixedPoint);
    const input = cursorPoint.current ? [...fixed, cursorPoint.current] : fixed;
    const preview = bindDrawingPoints(input, isRunTool);
    const visible = fixed.length > 0 && hasPathLength(preview.points);
    previewLine.current?.setAttrs({
      points: visible ? annotationPath(activeTool, preview.points).flatMap(point => {
        const { x, y } = toPixel(point);
        return [x, y];
      }) : [],
      visible,
    });
    updateSnapRing(startSnapRing.current, input[0]?.marker);
    updateSnapRing(endSnapRing.current, preview.snappedEndRef !== preview.snappedStartRef
      ? input.at(-1)?.marker : undefined);
  }, [canPreview, resolveFixedPoint, isRunTool, activeTool, toPixel, updateSnapRing]);

  useLayoutEffect(refreshDrawingPreview, [refreshDrawingPreview, drawingPoints]);

  const setDrawingCursor = useCallback((point: ResolvedDrawingPoint | null) => {
    cursorPoint.current = point;
    refreshDrawingPreview();
    reportSnapTarget(point?.marker);
  }, [refreshDrawingPreview, reportSnapTarget]);

  const showEndpointSnap = useCallback((marker: DrawingMarker | undefined, dragging: boolean) => {
    selectedSnapRings.current?.visible(!dragging);
    updateSnapRing(endpointSnapRing.current, marker);
    reportSnapTarget(marker);
  }, [updateSnapRing, reportSnapTarget]);

  const toRawPct = useCallback((pixel: Point): Point => ({
    x: (pixel.x - boundary.x) / pitchW * 100,
    y: (pixel.y - boundary.y) / pitchH * 100,
  }), [boundary, pitchW, pitchH]);

  // The marker can be picked up beyond the playable rectangle.
  const toDrawingPoint = useCallback((pixel: Point, preference?: DrawingPreference, retainedMarkerId?: string) => {
    const raw = toRawPct(pixel);
    const marker = findArrowSnap(raw, preference, retainedMarkerId);
    if (!marker && !geometry.containsPoint(pixel)) return null;
    return {
      raw,
      resolved: { marker, position: marker?.position ?? snapPosition(raw, [], snapEnabled, undefined, pitchAnchors) },
    };
  }, [geometry, toRawPct, findArrowSnap, snapEnabled, pitchAnchors]);

  // Snap against the positions markers are actually displayed at (step-resolved),
  // excluding the dragged marker itself.
  const snapPos = useCallback((pos: Point, excludeId?: string) => {
    const positions = markerRefs.filter(r => r.id !== excludeId).map(r => r.position);
    return snapPosition(pos, positions, snapEnabled, undefined, pitchAnchors);
  }, [markerRefs, snapEnabled, pitchAnchors]);

  /** Live magnet + guide feedback while dragging marker `id`. Returns the
   *  position (in pct) the marker should sit at. */
  const applyDragSnap = useCallback((id: string, rawPct: Point): Point => {
    let pos = snapPos(rawPct, id);
    const snapped = pos !== rawPct;
    let vx: number | undefined;
    let hy: number | undefined;
    if (!snapped && snapEnabled) {
      // Soft axis alignment with other markers.
      for (const m of markerRefs) {
        if (m.id === id) continue;
        if (vx === undefined && Math.abs(m.position.x - pos.x) < 1) vx = m.position.x;
        if (hy === undefined && Math.abs(m.position.y - pos.y) < 1) hy = m.position.y;
      }
      if (vx !== undefined || hy !== undefined) {
        pos = { x: vx ?? pos.x, y: hy ?? pos.y };
      }
    }
    setDragGuides(snapped || vx !== undefined || hy !== undefined
      ? { snap: snapped ? pos : undefined, vx, hy }
      : null);
    return pos;
  }, [snapPos, snapEnabled, markerRefs]);

  /** Konva dragBoundFunc for markers: operates in absolute (stage-transformed)
   *  coordinates, applies magnet/alignment snapping and keeps markers on the pitch. */
  const makeDragBound = useCallback((id: string) => (absPos: { x: number; y: number }) => {
    const content = { x: (absPos.x - view.x) / view.scale, y: (absPos.y - view.y) / view.scale };
    const pct = applyDragSnap(id, toPct(content));
    const px = toPixel(pct);
    return { x: px.x * view.scale + view.x, y: px.y * view.scale + view.y };
  }, [view, toPct, toPixel, applyDragSnap]);

  const finishDrawing = useCallback((completedPoints?: ResolvedDrawingPoint[]) => {
    const state = useEditorStore.getState();
    const points = completedPoints ?? state.drawingPoints.map(resolveFixedPoint);
    fixedMarkerIds.current = [];
    cursorPoint.current = null;
    const binding = bindDrawingPoints(points, isRunTool);
    if (!canPreview || state.activeTool !== activeTool || state.layerLocked.actions ||
        !state.layerVisibility.actions || !hasPathLength(binding.points)) {
      if (state.drawingPoints.length) clearDrawingPoints();
      setDrawingCursor(null);
      return;
    }
    const toolType = activeTool as AnnotationType;
    const isPassType = toolType === 'pass_line' || toolType === 'curved_cross';
    const semanticDashed = isRunTool ? true : isPassType ? false : isDashed;
    const semanticArrowhead = isRunTool || isPassType ? true : showArrowhead;

    const ann: Annotation = {
      id: crypto.randomUUID(),
      type: toolType,
      ...binding,
      color: strokeColor,
      strokeWidth,
      dashed: semanticDashed,
      arrowhead: semanticArrowhead,
      layerOrder: annotations.length,
    };

    addAnnotation(ann);
    setDrawingCursor(null);
  }, [activeTool, canPreview, isRunTool, strokeColor, strokeWidth, isDashed, showArrowhead, annotations.length,
    addAnnotation, clearDrawingPoints, resolveFixedPoint, setDrawingCursor]);

  const pointToScreen = useCallback((point: Point): Point | null => {
    const container = stageRef.current?.container();
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    const px = toPixel(point);
    const v = fitViewport ? FULL_VIEW : useEditorStore.getState().view;
    return { x: rect.left + px.x * v.scale + v.x, y: rect.top + px.y * v.scale + v.y };
  }, [toPixel, fitViewport]);

  useImperativeHandle(ref, () => ({
    toDataURL: (config) => {
      const stage = stageRef.current;
      if (!stage) return '';
      // Export the un-zoomed board regardless of the current viewport.
      const prev = { x: stage.x(), y: stage.y(), scaleX: stage.scaleX(), scaleY: stage.scaleY() };
      stage.position({ x: 0, y: 0 });
      stage.scale({ x: 1, y: 1 });
      const url = stage.toDataURL({ pixelRatio: config?.pixelRatio ?? 2, mimeType: config?.mimeType ?? 'image/png' });
      stage.position({ x: prev.x, y: prev.y });
      stage.scale({ x: prev.scaleX, y: prev.scaleY });
      return url;
    },
    finishDrawing,
    getStage: () => stageRef.current,
    getLastDrawingPointScreen: () => {
      const pts = useEditorStore.getState().drawingPoints;
      if (pts.length === 0) return null;
      const last = pts.length - 1;
      return pointToScreen(resolveFixedPoint(pts[last], last).position);
    },
    pointToScreen,
  }), [finishDrawing, pointToScreen, resolveFixedPoint]);

  // Pointer position in stage-content coordinates (zoom/pan aware).
  const contentPointer = useCallback((): Point | null => {
    const pos = stageRef.current?.getRelativePointerPosition();
    return pos ?? null;
  }, []);

  const pinchRef = useRef<{ dist: number; center: { x: number; y: number } } | null>(null);
  const suppressDrawingClickRef = useRef(false);
  const suppressTouchTapRef = useRef(false);

  const cancelDrawingGesture = useCallback(() => {
    if (drawingGestureRef.current) suppressDrawingClickRef.current = true;
    drawingGestureRef.current = null;
    setDrawingCursor(null);
  }, [setDrawingCursor]);

  const cancelPointerGesture = useCallback(() => {
    suppressTouchTapRef.current = true;
    cancelEndpointDrag.current?.();
    cancelDrawingGesture();
  }, [cancelDrawingGesture]);

  // Straight actions support both a quick drag and the accessible two-click flow.
  // No board snapshot is taken until the finished annotation is added.
  const handleDrawingStart = useCallback((e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (!readOnly) stageRef.current?.container().focus({ preventScroll: true });
    if ('touches' in e.evt) {
      if (e.evt.touches.length > 1) {
        cancelPointerGesture();
        return;
      }
      suppressTouchTapRef.current = false;
    }
    suppressDrawingClickRef.current = false;
    if (!canPreview) return;
    if ('button' in e.evt && e.evt.button !== 0) return;
    const state = useEditorStore.getState();
    if (state.layerLocked.actions || !state.layerVisibility.actions) return;
    const position = contentPointer();
    const screenStart = stageRef.current?.getPointerPosition();
    const hasStart = state.drawingPoints.length > 0;
    const start = position && toDrawingPoint(position, hasStart ? undefined : startPreference, cursorPoint.current?.marker?.id);
    setDrawingCursor(start ? start.resolved : null);
    if (!start || !screenStart || hasStart || isCurved) return;
    drawingGestureRef.current = { start: start.resolved, screenStart, dragged: false, pointer: readPointer(e.evt) };
  }, [readOnly, canPreview, isCurved, cancelPointerGesture, contentPointer, toDrawingPoint, startPreference,
    readPointer, setDrawingCursor]);

  const handleDrawingEnd = useCallback((e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    pinchRef.current = null;
    const gesture = drawingGestureRef.current;
    drawingGestureRef.current = null;
    if (!gesture?.dragged) return;
    suppressDrawingClickRef.current = true;
    const position = contentPointer();
    const previousMarkerId = cursorPoint.current?.marker?.id;
    const end = position && toDrawingPoint(position, undefined, previousMarkerId);
    if (!end) {
      setDrawingCursor(null);
      return;
    }
    pulseSnap(e.evt, previousMarkerId, end.resolved.marker?.id);
    finishDrawing([gesture.start, end.resolved]);
  }, [contentPointer, toDrawingPoint, finishDrawing, pulseSnap, setDrawingCursor]);

  const handleWheel = useCallback((e: Konva.KonvaEventObject<WheelEvent>) => {
    if (fitViewport) return;
    e.evt.preventDefault();
    cancelEndpointDrag.current?.();
    cancelDrawingGesture();
    const pointer = stageRef.current?.getPointerPosition();
    if (!pointer) return;
    const v = useEditorStore.getState().view;
    const factor = e.evt.deltaY < 0 ? 1.08 : 1 / 1.08;
    const scale = Math.max(1, Math.min(MAX_ZOOM, v.scale * factor));
    if (scale === 1) {
      setView(FULL_VIEW);
      return;
    }
    const mx = (pointer.x - v.x) / v.scale;
    const my = (pointer.y - v.y) / v.scale;
    setView({
      scale,
      x: clampViewAxis(pointer.x - mx * scale, width, scale),
      y: clampViewAxis(pointer.y - my * scale, height, scale),
    });
  }, [fitViewport, setView, width, height, cancelDrawingGesture]);

  const handlePinch = useCallback((e: Konva.KonvaEventObject<TouchEvent>): boolean => {
    if (fitViewport) return false;
    const touches = e.evt.touches;
    if (touches.length !== 2) {
      pinchRef.current = null;
      return false;
    }
    e.evt.preventDefault();
    const rect = stageRef.current?.container().getBoundingClientRect();
    if (!rect) return true;
    const [a, b] = [touches[0], touches[1]];
    const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
    const center = {
      x: (a.clientX + b.clientX) / 2 - rect.left,
      y: (a.clientY + b.clientY) / 2 - rect.top,
    };
    const prev = pinchRef.current;
    pinchRef.current = { dist, center };
    if (!prev) return true;
    const v = useEditorStore.getState().view;
    const scale = Math.max(1, Math.min(MAX_ZOOM, v.scale * (dist / prev.dist)));
    if (scale === 1) {
      setView(FULL_VIEW);
      return true;
    }
    const mx = (prev.center.x - v.x) / v.scale;
    const my = (prev.center.y - v.y) / v.scale;
    // Zoom around the pinch center, panning with the moving midpoint.
    setView({
      scale,
      x: clampViewAxis(center.x - mx * scale, width, scale),
      y: clampViewAxis(center.y - my * scale, height, scale),
    });
    return true;
  }, [fitViewport, setView, width, height]);

  const handleMouseMove = useCallback((e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if ('touches' in e.evt && handlePinch(e as Konva.KonvaEventObject<TouchEvent>)) {
      cancelPointerGesture();
      return;
    }
    if (!canPreview || ('touches' in e.evt && suppressTouchTapRef.current)) return;
    const gesture = drawingGestureRef.current;
    const pointer = stageRef.current?.getPointerPosition();
    let previousMarkerId = cursorPoint.current?.marker?.id;
    if (gesture && pointer && !gesture.dragged &&
        Math.hypot(pointer.x - gesture.screenStart.x, pointer.y - gesture.screenStart.y) >= 6) {
      gesture.dragged = true;
      previousMarkerId = gesture.start.marker?.id;
    }
    if (gesture && !gesture.dragged) return;
    const hasStart = gesture?.dragged || useEditorStore.getState().drawingPoints.length > 0;
    const pos = contentPointer();
    const point = pos && toDrawingPoint(pos, hasStart ? undefined : startPreference, previousMarkerId);
    if (gesture?.dragged) snapHaptic(hapticsEnabled, gesture.pointer, previousMarkerId, point?.resolved.marker?.id);
    setDrawingCursor(point ? point.resolved : null);
  }, [canPreview, contentPointer, handlePinch, toDrawingPoint, cancelPointerGesture, startPreference,
    hapticsEnabled, setDrawingCursor]);

  useLayoutEffect(() => {
    const gesture = drawingGestureRef.current;
    if (gesture) suppressDrawingClickRef.current = true;
    drawingGestureRef.current = null;
    cancelEndpointDrag.current?.();
    cursorPoint.current = null;
    reportSnapTarget();
    previewLine.current?.hide();
    startSnapRing.current?.hide();
    endSnapRing.current?.hide();
  }, [activeStepId, activeVariantId, activeTool, hideSnapRings, layerLocked.actions, layerVisibility.actions,
    layerVisibility.ball, layerVisibility.team, layerVisibility.opponents, snapEnabled, width, height, reportSnapTarget]);

  useLayoutEffect(() => {
    if (!isDrawingTool || readOnly) return;
    return () => {
      fixedMarkerIds.current = [];
      if (useEditorStore.getState().drawingPoints.length) clearDrawingPoints();
    };
  }, [isDrawingTool, readOnly, activeStepId, activeVariantId, clearDrawingPoints]);

  useLayoutEffect(() => {
    const content = stageRef.current?.getContent();
    if (!content) return;
    const handleCancel = () => {
      pinchRef.current = null;
      cancelPointerGesture();
    };
    content.addEventListener('pointercancel', handleCancel, true);
    content.addEventListener('touchcancel', handleCancel, true);
    return () => {
      content.removeEventListener('pointercancel', handleCancel, true);
      content.removeEventListener('touchcancel', handleCancel, true);
    };
  }, [cancelPointerGesture]);

  const handleStageInteraction = useCallback((e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if ('touches' in e.evt && suppressTouchTapRef.current) return;
    if (suppressDrawingClickRef.current) {
      suppressDrawingClickRef.current = false;
      return;
    }
    if (readOnly) return;
    const isBackground = e.target === stageRef.current || e.target.name() === 'pitch-bg';
    const pos = contentPointer();
    if (!pos) return;
    if (isDrawingTool) {
      if (!canPreview) return;
      const ds = useEditorStore.getState();
      const index = ds.drawingPoints.length;
      const point = toDrawingPoint(pos, index === 0 ? startPreference : undefined, cursorPoint.current?.marker?.id);
      if (!point || ds.layerLocked.actions || !ds.layerVisibility.actions) return;
      const { raw, resolved } = point;
      if (index > 0) pulseSnap(e.evt, fixedMarkerIds.current[index - 1], resolved.marker?.id);
      if (!isCurved && index === 1) {
        finishDrawing([resolveFixedPoint(ds.drawingPoints[0], 0), resolved]);
      } else {
        fixedMarkerIds.current.length = index;
        fixedMarkerIds.current.push(resolved.marker?.id);
        cursorPoint.current = null;
        addDrawingPoint(raw);
        refreshDrawingPreview();
        reportSnapTarget(resolved.marker);
      }
      return;
    }
    const pct = geometry.containsPoint(pos) ? toPct(pos) : null;
    if (!pct) return;

    if (activeTool === 'select') {
      if (isBackground) {
        setSelectedAnnotationId(null);
        setSelectedEntityId(null);
        const ts = useEditorStore.getState();
        if (!ts.layerLocked.team && ts.layerVisibility.team) {
          onPitchClick(pct);
        }
      }
      return;
    }

    if (activeTool === 'erase') {
      // Hit-test in pixel space against the actual drawn geometry (segments,
      // circle edges, rect bounds) — not just the stored control points.
      const lineRadius = eraserRadius(view.scale, 'line');
      const cursor = pos;
      const state = useEditorStore.getState();
      const lv = state.layerVisibility;
      const ll = state.layerLocked;
      const currentStepId = state.steps[state.animation.activeStepIndex]?.id;
      const visibleAnns = (currentStepId ? state.annotations.filter(a => a.stepId === currentStepId) : state.annotations)
        .filter(a => {
          if (['run_path', 'curved_run', 'pass_line', 'curved_cross'].includes(a.type)) return lv.actions && !ll.actions;
          if (['zone_circle', 'zone_rect'].includes(a.type)) return lv.zones && !ll.zones;
          if (a.type === 'label') return lv.labels && !ll.labels;
          return true;
        });

      let best: { d: number; del: () => void } | null = null;
      const consider = (d: number, limit: number, del: () => void) => {
        if (d <= limit && (!best || d < best.d)) best = { d, del };
      };

      for (const ann of visibleAnns) {
        if (ann.type === 'zone_circle' && ann.points.length >= 1) {
          const c = toPixel(ann.points[0]);
          const r = ((ann.radius ?? 10) / 100) * Math.min(pitchW, pitchH);
          consider(Math.max(0, Math.hypot(cursor.x - c.x, cursor.y - c.y) - r), lineRadius, () => deleteAnnotation(ann.id));
        } else if (ann.type === 'zone_rect' && ann.points.length >= 2) {
          const p1 = toPixel(ann.points[0]);
          const p2 = toPixel(ann.points[1]);
          const dx = Math.max(Math.min(p1.x, p2.x) - cursor.x, 0, cursor.x - Math.max(p1.x, p2.x));
          const dy = Math.max(Math.min(p1.y, p2.y) - cursor.y, 0, cursor.y - Math.max(p1.y, p2.y));
          consider(Math.hypot(dx, dy), lineRadius, () => deleteAnnotation(ann.id));
        } else if (ann.type === 'label' && ann.points.length >= 1) {
          const p = toPixel(ann.points[0]);
          consider(Math.hypot(cursor.x - p.x, cursor.y - p.y), eraserRadius(view.scale, 'label'), () => deleteAnnotation(ann.id));
        } else if (ann.points.length >= 2) {
          const px = annotationPath(ann.type, ann.points).map(toPixel);
          for (let i = 1; i < px.length; i++) {
            consider(distToSegment(cursor, px[i - 1], px[i]), lineRadius, () => deleteAnnotation(ann.id));
          }
        }
      }
      for (const ent of state.entities) {
        const layerKey = ent.type === 'opponent' ? 'opponents' as const : ent.type === 'ball' ? 'ball' as const : 'team' as const;
        if (!lv[layerKey] || ll[layerKey]) continue;
        const p = toPixel(entityPositionAtStep(ent, currentStepId, state.entityStepPositions));
        consider(Math.hypot(cursor.x - p.x, cursor.y - p.y), eraserRadius(view.scale, ent.type, symbolScale), () => deleteEntity(ent.id));
      }
      (best as { d: number; del: () => void } | null)?.del();
      return;
    }

    if (activeTool === 'label') {
      const ls = useEditorStore.getState();
      if (ls.layerLocked.labels || !ls.layerVisibility.labels) return;
      onLabelPrompt(pct);
      return;
    }

    if (isEntityTool && isBackground) {
      const ls = useEditorStore.getState();
      if (activeTool === 'team_player') {
        if (ls.layerLocked.team || !ls.layerVisibility.team) return;
        onPitchClick(pct);
        return;
      }
      const entType = activeTool === 'ball' ? 'ball' : activeTool === 'goalkeeper' ? 'goalkeeper' : 'opponent';
      const entLayerKey = entType === 'opponent' ? 'opponents' : entType === 'ball' ? 'ball' : 'team';
      if (ls.layerLocked[entLayerKey as keyof typeof ls.layerLocked] || !ls.layerVisibility[entLayerKey as keyof typeof ls.layerVisibility]) return;
      addEntity({
        id: crypto.randomUUID(),
        type: entType,
        position: pct,
        shirtNumber: activeTool === 'goalkeeper' ? 1 : undefined,
      });
      return;
    }

    if (activeTool === 'zone_circle' && isBackground) {
      const zs = useEditorStore.getState();
      if (zs.layerLocked.zones || !zs.layerVisibility.zones) return;
      const ann: Annotation = {
        id: crypto.randomUUID(),
        type: 'zone_circle',
        points: [pct],
        color: strokeColor,
        strokeWidth,
        dashed: true,
        arrowhead: false,
        radius: 8,
        layerOrder: annotations.length,
      };
      addAnnotation(ann);
      return;
    }

    if (activeTool === 'zone_rect') {
      const zrs = useEditorStore.getState();
      if (zrs.layerLocked.zones || !zrs.layerVisibility.zones) return;
      if (drawingPoints.length === 0) {
        addDrawingPoint(pct);
      } else {
        const ann: Annotation = {
          id: crypto.randomUUID(),
          type: 'zone_rect',
          points: [drawingPoints[0], pct],
          color: strokeColor,
          strokeWidth,
          dashed: true,
          arrowhead: false,
          layerOrder: annotations.length,
        };
        addAnnotation(ann);
        clearDrawingPoints();
      }
      return;
    }
  }, [activeTool, toPct, onPitchClick, strokeColor, strokeWidth, showArrowhead, annotations, entities,
    drawingPoints, addDrawingPoint, clearDrawingPoints, addAnnotation, addEntity,
    setSelectedAnnotationId, setSelectedEntityId, isDrawingTool, isEntityTool, onLabelPrompt,
    deleteAnnotation, deleteEntity, readOnly, geometry, contentPointer, toPixel, pitchW, pitchH, isCurved,
    finishDrawing, toDrawingPoint, canPreview, startPreference, pulseSnap, resolveFixedPoint,
    refreshDrawingPreview, reportSnapTarget, view.scale, symbolScale]);

  const handleDblClick = useCallback(() => {
    if (readOnly) return;
    if (isDrawingTool && drawingPoints.length >= 2) {
      finishDrawing();
    }
  }, [readOnly, isDrawingTool, drawingPoints.length, finishDrawing]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (editorKeyboardBlocked(e)) return;
      if (readOnly || useEditorStore.getState().presentationMode) return;
      const state = useEditorStore.getState();
      const stepId = state.steps[state.animation.activeStepIndex]?.id;
      const annotation = state.selectedAnnotationId
        ? state.annotations.find(ann => ann.id === state.selectedAnnotationId && (!stepId || ann.stepId === stepId))
        : undefined;

      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'd') {
        const entity = state.entities.find(ent => ent.id === state.selectedEntityId);
        if (!annotation && !entity) return;
        e.preventDefault();
        if (annotation) {
          state.addAnnotation({ ...moveAnnotationGeometry(annotation, 3, 3), id: crypto.randomUUID(), layerOrder: state.annotations.length });
        } else if (entity) {
          const id = crypto.randomUUID();
          const position = entityPositionAtStep(entity, stepId, state.entityStepPositions);
          state.addEntity({ ...entity, id, position: {
            x: Math.min(100, position.x + 3), y: Math.min(100, position.y + 3),
          } });
          state.setSelectedEntityId(id);
        }
        return;
      }
      // Leave modified navigation and browser commands to their native owner.
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Enter' && isDrawingTool && drawingPoints.length >= 2) {
        finishDrawing();
        return;
      }
      if (e.key === 'Escape') {
        cancelEndpointDrag.current?.();
        cancelDrawingGesture();
        fixedMarkerIds.current = [];
        state.setActiveTool('select');
        clearDrawingPoints();
        setSelectedAnnotationId(null);
        setSelectedEntityId(null);
        if (activeRoleId) onRoleClick(activeRoleId);
        return;
      }
      // While drawing, Backspace removes only the last placed point.
      if (e.key === 'Backspace' && isDrawingTool && state.drawingPoints.length > 0) {
        e.preventDefault();
        fixedMarkerIds.current.length = state.drawingPoints.length - 1;
        state.setDrawingPoints(state.drawingPoints.slice(0, -1));
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (annotation) deleteAnnotation(annotation.id);
        if (state.selectedEntityId) deleteEntity(state.selectedEntityId);
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        setAnimationPlaying(!state.animation.playing);
        return;
      }
      // Arrow-key nudge for the selected element (Shift = coarse).
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) &&
          state.activeTool === 'select' && !state.animation.playing) {
        const step = e.shiftKey ? 2 : 0.5;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const movePoint = (point: Point): Point => ({
          x: Math.max(0, Math.min(100, point.x + dx)),
          y: Math.max(0, Math.min(100, point.y + dy)),
        });
        if (state.selectedEntityId) {
          const ent = state.entities.find(en => en.id === state.selectedEntityId);
          if (!ent) return;
          const layer = ent.type === 'opponent' ? 'opponents' : ent.type === 'ball' ? 'ball' : 'team';
          if (state.layerLocked[layer] || !state.layerVisibility[layer]) return;
          e.preventDefault();
          const from = entityPositionAtStep(ent, stepId, state.entityStepPositions);
          const position = movePoint(from);
          if (position.x === from.x && position.y === from.y) return;
          state.snapshotBoard();
          if (state.animation.progress) state.setAnimationProgress(0);
          state.updateSnappedAnnotations(ent.id, position, stepId);
          if (onMarkerMove) onMarkerMove(ent.id, position);
          else state.updateEntity(ent.id, { position });
        } else if (annotation) {
          e.preventDefault();
          state.snapshotBoard();
          moveAnnotation(annotation.id, dx, dy);
        } else if (activeRoleId && stepId && state.layerVisibility.team && !state.layerLocked.team) {
          const role = roles.find(candidate => candidate.id === activeRoleId);
          if (!role) return;
          e.preventDefault();
          const from = rolePositionAtStep(role, state.animation.activeStepIndex, state.steps, state.annotations, state.stepPositions);
          const position = movePoint(from);
          if (position.x === from.x && position.y === from.y) return;
          state.snapshotBoard();
          if (state.animation.progress) state.setAnimationProgress(0);
          state.updateSnappedAnnotations(role.id, position, stepId);
          if (onMarkerMove) onMarkerMove(role.id, position);
          else state.setStepRolePosition(stepId, role.id, position);
        }
        return;
      }
      // Single-letter tool shortcuts.
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const tool = TOOL_HOTKEYS[e.key.toLowerCase()];
        if (tool) {
          state.setActiveTool(tool);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [readOnly, activeRoleId, roles, onRoleClick, isDrawingTool, drawingPoints.length, finishDrawing, clearDrawingPoints, cancelDrawingGesture,
    setSelectedAnnotationId, setSelectedEntityId, deleteAnnotation, deleteEntity,
    setAnimationPlaying, moveAnnotation, onMarkerMove]);

  const stepAnnotations = activeStepId
    ? annotations.filter(a => a.stepId === activeStepId)
    : annotations;

  const isPlaying = animation.playing || animation.progress > 0;
  const isAllMode = animation.playMode === 'all';

  const priorStepAnnotations = (isPlaying && isAllMode)
    ? annotations.filter(a => {
        if (!a.stepId) return false;
        const stepIdx = sortedStepIds.indexOf(a.stepId);
        return stepIdx >= 0 && stepIdx < animation.activeStepIndex;
      })
    : [];

  const playbackAnnotations = isPlaying && isAllMode
    ? [...priorStepAnnotations, ...stepAnnotations]
    : stepAnnotations;

  const filteredAnnotations = playbackAnnotations.filter(a => {
    if (['run_path', 'curved_run', 'pass_line', 'curved_cross'].includes(a.type) && !layerVisibility.actions) return false;
    if (['zone_circle', 'zone_rect'].includes(a.type) && !layerVisibility.zones) return false;
    if (a.type === 'label' && !layerVisibility.labels) return false;
    return true;
  });
  const selectedArrow = filteredAnnotations.find(ann => ann.id === selectedAnnotationId);
  const actionSelected = selectedArrow && ['run_path', 'curved_run', 'pass_line', 'curved_cross'].includes(selectedArrow.type);
  const editingArrow = !readOnly && (isDrawingTool || actionSelected);
  // Snap targets and the markers under them share the current phase positions while editing an arrow.
  const showMarkerTransition = !editingArrow && !isPlaying && stepTransitionT < 1 && prevVariantIdRef.current === activeVariantId;

  const lerpPoint = (a: Point, b: Point, t: number): Point => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });

  const safePoint = (p: Point): Point => ({
    x: Number.isFinite(p.x) ? p.x : 50,
    y: Number.isFinite(p.y) ? p.y : 50,
  });

  const getAnimatedPosition = (role: RoleData): Point => {
    const target = safePoint(computeStepResolvedPosition(role, animation.activeStepIndex));
    if (animation.progress > 0) {
      const run = findRoleRun(role.id, stepAnnotations);
      if (run) return safePoint(interpolatePath(annotationPath(run.type, run.points), easeInOutQuad(animation.progress)));
    } else if (showMarkerTransition) {
      const from = safePoint(computeStepResolvedPosition(role, transitionFromStepRef.current));
      return lerpPoint(from, target, stepTransitionT);
    }
    return target;
  };

  const getBallFlight = (entity: EntityMarker) => {
    if (animation.progress === 0) return null;
    const ann = findBallPass(entity.id, entities, stepAnnotations);
    if (!ann) return null;
    const t = easeInOutQuad(animation.progress);
    return { pos: interpolatePath(annotationPath(ann.type, ann.points), t), t, ann };
  };

  const handleContextMenu = useCallback((e: Konva.KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault();
    if (readOnly) return;
    const state = useEditorStore.getState();
    if (state.selectedAnnotationId && state.annotations.some(ann =>
      ann.id === state.selectedAnnotationId && (!activeStepId || ann.stepId === activeStepId))) {
      setContextMenu({
        x: e.evt.clientX,
        y: e.evt.clientY,
        targetType: 'annotation',
        targetId: state.selectedAnnotationId,
      });
      return;
    }
    if (state.selectedEntityId) {
      setContextMenu({
        x: e.evt.clientX,
        y: e.evt.clientY,
        targetType: 'entity',
        targetId: state.selectedEntityId,
      });
    }
  }, [setContextMenu, readOnly, activeStepId]);

  const gridColor = lightPitch ? '#0f172a' : '#ffffff';
  const PreviewShape = showArrowhead ? Arrow : Line;
  const highlightedMarkers = visibleMarkerRefs.filter(marker =>
    marker.id === selectedArrow?.snappedStartRef || marker.id === selectedArrow?.snappedEndRef);


  return (
    <Stage
      ref={stageRef}
      width={width}
      height={height}
      scaleX={view.scale}
      scaleY={view.scale}
      x={view.x}
      y={view.y}
      draggable={!readOnly && view.scale > 1 && activeTool === 'select'}
      dragBoundFunc={(pos) => ({
        x: clampViewAxis(pos.x, width, view.scale),
        y: clampViewAxis(pos.y, height, view.scale),
      })}
      onDragEnd={(e) => {
        if (e.target === stageRef.current) {
          setView({ scale: view.scale, x: e.target.x(), y: e.target.y() });
        }
      }}
      onClick={handleStageInteraction}
      onTap={handleStageInteraction}
      onDblClick={handleDblClick}
      onDblTap={handleDblClick}
      onPointerDown={(e) => { lastPointerType.current = readPointer(e.evt); }}
      onMouseDown={handleDrawingStart}
      onTouchStart={handleDrawingStart}
      onMouseUp={handleDrawingEnd}
      onMouseMove={handleMouseMove}
      onTouchMove={handleMouseMove}
      onTouchEnd={handleDrawingEnd}
      onMouseLeave={cancelDrawingGesture}
      onWheel={handleWheel}
      onContextMenu={handleContextMenu}
      style={{ cursor: isDrawingTool ? 'crosshair' : isEntityTool ? 'cell' : activeTool === 'erase' ? 'not-allowed' : 'default', touchAction: 'none' }}
    >
      <Layer>
        {isCornerKick ? (
          <OffensiveCornerPitch width={width} height={height} pad={PAD} theme={pitchTheme} />
        ) : (
          <PremiumPitch width={width} height={height} halfPitch={halfPitch} pad={PAD} theme={pitchTheme} />
        )}
      </Layer>

      {showGrid && (
        <Layer listening={false} opacity={lightPitch ? 0.25 : 0.15}>
          {Array.from({ length: 11 }, (_, i) => {
            const x = boundary.x + (i * 10 / 100) * pitchW;
            return <Line key={`gv${i}`} points={[x, boundary.y, x, boundary.y + pitchH]} stroke={gridColor} strokeWidth={0.5} />;
          })}
          {Array.from({ length: 11 }, (_, i) => {
            const y = boundary.y + (i * 10 / 100) * pitchH;
            return <Line key={`gh${i}`} points={[boundary.x, y, boundary.x + pitchW, y]} stroke={gridColor} strokeWidth={0.5} />;
          })}
          {pitchAnchors.map((a, i) => {
            const px = toPixel(a.pos);
            return <KonvaCircle key={`sa${i}`} x={px.x} y={px.y} radius={3} fill="#10b981" opacity={0.6} />;
          })}
        </Layer>
      )}

      {dragGuides && (
        <Layer listening={false}>
          {dragGuides.vx !== undefined && (
            <Line points={[toPixel({ x: dragGuides.vx, y: 0 }).x, boundary.y, toPixel({ x: dragGuides.vx, y: 0 }).x, boundary.y + pitchH]} stroke="#10b981" strokeWidth={1} dash={[4, 4]} opacity={0.7} />
          )}
          {dragGuides.hy !== undefined && (
            <Line points={[boundary.x, toPixel({ x: 0, y: dragGuides.hy }).y, boundary.x + pitchW, toPixel({ x: 0, y: dragGuides.hy }).y]} stroke="#10b981" strokeWidth={1} dash={[4, 4]} opacity={0.7} />
          )}
          {dragGuides.snap && (
            <KonvaCircle x={toPixel(dragGuides.snap).x} y={toPixel(dragGuides.snap).y} radius={22} stroke="#10b981" strokeWidth={2} dash={[4, 3]} opacity={0.8} />
          )}
        </Layer>
      )}

      {/* While erasing, shapes must not swallow clicks — the stage handler
          does the hit-testing and deletion. */}
      <Layer listening={activeTool === 'select' && !isPlaying}>
        <AnnotationLayer
          annotations={filteredAnnotations}
          showHandles={false}
          selectedId={selectedAnnotationId}
          focusedRoleId={activeRoleId}
          hasFocusedElement={hasFocusedElement}
          onSelect={readOnly ? () => {} : setSelectedAnnotationId}
          onMove={moveAnnotation}
          onUpdatePoint={updateAnnotationPoint}
          onUpdateRadius={updateAnnotationRadius}
          toPixel={toPixel}
          toPct={toPct}
          pitchW={pitchW}
          pitchH={pitchH}
          readOnly={readOnly}
          lockedTypes={{ actions: layerLocked.actions, zones: layerLocked.zones, labels: layerLocked.labels }}
        />

      </Layer>
      {canPreview && (
        <Layer listening={false}>
          <PreviewShape
            ref={previewLine}
            visible={false}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            dash={isDashed ? [8, 5] : undefined}
            lineCap="round"
            lineJoin="round"
            pointerLength={10}
            pointerWidth={8}
            fill={showArrowhead ? strokeColor : undefined}
            opacity={0.6}
          />
        </Layer>
      )}

      <Layer listening={activeTool === 'select'}>
        {entities.map((ent) => {
          const layerKey = ent.type === 'opponent' ? 'opponents' : ent.type === 'ball' ? 'ball' : 'team';
          if (!layerVisibility[layerKey]) return null;
          const isLocked = layerLocked[layerKey];

          const target = entityPositionAtStep(ent, activeStepId, entityStepPositions);
          const fromStepId = sortedStepIds[transitionFromStepRef.current];
          const position = showMarkerTransition
            ? lerpPoint(entityPositionAtStep(ent, fromStepId, entityStepPositions), target, stepTransitionT)
            : target;
          const px = toPixel(position);
          const isSelected = ent.id === selectedEntityId;
          const isDimmed = hasFocusedElement && !isSelected;

          const canInteract = !readOnly && !isLocked && !animation.playing && activeTool === 'select';

          const entityDragProps = canInteract ? {
            dragBoundFunc: makeDragBound(ent.id),
            onDragStart: () => snapshotBoard(),
            onDragMove: (pos: Point) => {
              updateSnappedAnnotations(ent.id, toPct(pos), activeStepId);
            },
            onDragEnd: (pos: Point) => {
              setDragGuides(null);
              const newPct = toPct(pos);
              updateSnappedAnnotations(ent.id, newPct, activeStepId);
              if (onMarkerMove) onMarkerMove(ent.id, newPct);
              else updateEntity(ent.id, { position: newPct });
            },
          } : {};

          if (ent.type === 'opponent') {
            return (
              <OpponentMarker
                key={ent.id}
                x={px.x} y={px.y}
                symbolScale={symbolScale}
                isSelected={isSelected}
                isDimmed={isDimmed}
                shirtNumber={ent.shirtNumber}
                label={ent.label}
                lightPitch={lightPitch}
                draggable={canInteract}
                {...entityDragProps}
                onClick={() => canInteract && setSelectedEntityId(ent.id)}
                onTap={() => canInteract && setSelectedEntityId(ent.id)}
              />
            );
          }

          if (ent.type === 'goalkeeper') {
            return (
              <GoalkeeperMarker
                key={ent.id}
                x={px.x} y={px.y}
                symbolScale={symbolScale}
                isSelected={isSelected}
                isDimmed={isDimmed}
                shirtNumber={ent.shirtNumber}
                label={ent.label}
                lightPitch={lightPitch}
                draggable={canInteract}
                {...entityDragProps}
                onClick={() => canInteract && setSelectedEntityId(ent.id)}
                onTap={() => canInteract && setSelectedEntityId(ent.id)}
              />
            );
          }

          if (ent.type === 'ball') {
            const flight = getBallFlight(ent);
            const ballPx = flight ? toPixel(flight.pos) : px;
            // Lofted crosses get a flight-arc illusion: the ball grows toward
            // mid-flight and lands back at normal size.
            const inFlight = flight && flight.t > 0 && flight.t < 1;
            const flightScale = inFlight && flight.ann?.type === 'curved_cross'
              ? 1 + 0.35 * Math.sin(Math.PI * flight.t)
              : 1;
            const trail = inFlight && flight.ann
              ? subPath(annotationPath(flight.ann.type, flight.ann.points), flight.t)
              : null;
            return (
              <Group key={ent.id}>
                {trail && trail.length >= 2 && (
                  <Line
                    listening={false}
                    points={trail.flatMap(p => { const tp = toPixel(p); return [tp.x, tp.y]; })}
                    stroke={lightPitch ? '#334155' : '#ffffff'}
                    strokeWidth={2.5}
                    lineCap="round"
                    lineJoin="round"
                    opacity={0.3}
                  />
                )}
                <BallMarker
                  x={ballPx.x} y={ballPx.y}
                  symbolScale={symbolScale}
                  flightScale={flightScale}
                  isSelected={isSelected}
                  isDimmed={isDimmed}
                  lightPitch={lightPitch}
                  draggable={canInteract && !inFlight}
                  {...(canInteract && !inFlight ? entityDragProps : {})}
                  onClick={() => canInteract && setSelectedEntityId(ent.id)}
                  onTap={() => canInteract && setSelectedEntityId(ent.id)}
                />
              </Group>
            );
          }
          return null;
        })}

        {/* Onion-skin: ghost of each role's previous-step position while editing later steps. */}
        {layerVisibility.team && animation.activeStepIndex > 0 && !isPlaying && stepTransitionT >= 1 && (
          <Group listening={false}>
            {roles.map((role) => {
              const cur = computeStepResolvedPosition(role, animation.activeStepIndex);
              const prev = computeStepResolvedPosition(role, animation.activeStepIndex - 1);
              if (Math.hypot(cur.x - prev.x, cur.y - prev.y) < 0.5) return null;
              const prevPx = toPixel(prev);
              const curPx = toPixel(cur);
              const ghostColor = lightPitch ? '#475569' : '#94a3b8';
              return (
                <Group key={`ghost-${role.id}`} opacity={0.28}>
                  <Line points={[prevPx.x, prevPx.y, curPx.x, curPx.y]} stroke={ghostColor} strokeWidth={symbolScale} dash={[3, 5]} opacity={0.6} />
                  <KonvaCircle x={prevPx.x} y={prevPx.y} scaleX={symbolScale} scaleY={symbolScale}
                    radius={13} stroke={ghostColor} strokeWidth={1.5} dash={[4, 3]} />
                </Group>
              );
            })}
          </Group>
        )}

        {layerVisibility.team && roles.map((role, roleIndex) => {
          const pct = getAnimatedPosition(role);
          const px = toPixel(pct);
          const isActive = role.id === activeRoleId;
          const assignment = assignments.find(a => a.roleId === role.id);
          const player = assignment ? players?.find(p => p.id === assignment.playerId) : null;
          const isUnassigned = !assignment;
          const isDimmed = hasFocusedElement && !isActive;
          const isLocked = layerLocked.team;
          const roleInteractive = !readOnly && !isLocked && !animation.playing && activeTool === 'select';

          const compactLabel = compact && !isActive ? undefined : role.name;
          const compactLastName = compact
            ? (player ? (player.lastName.length > 6 ? player.lastName.slice(0, 5) + '.' : player.lastName) : undefined)
            : player?.lastName;

          return (
            <TeamPlayerMarker
              key={role.id}
              x={px.x}
              y={px.y}
              symbolScale={symbolScale}
              isSelected={isActive}
              isHovered={role.id === hoveredRoleId}
              isDimmed={isDimmed}
              isUnassigned={isUnassigned}
              roleCode={`R${roleIndex + 1}`}
              shirtNumber={player?.shirtNumber ?? undefined}
              lastName={compactLastName}
              label={compactLabel}
              lightPitch={lightPitch}
              draggable={roleInteractive}
              dragBoundFunc={roleInteractive ? makeDragBound(role.id) : undefined}
              onDragStart={roleInteractive ? () => beginDrag() : undefined}
              onDragMove={roleInteractive ? (pos) => {
                updateSnappedAnnotations(role.id, toPct(pos), activeStepId);
              } : undefined}
              onDragEnd={roleInteractive ? (pos) => {
                setDragGuides(null);
                const newPct = toPct(pos);
                updateSnappedAnnotations(role.id, newPct, activeStepId);
                onRoleDragEnd(role.id, newPct);
              } : undefined}
              onClick={() => roleInteractive && onRoleClick(role.id)}
              onTap={() => roleInteractive && onRoleClick(role.id)}
              onMouseEnter={activeTool === 'select' ? () => setHoveredRoleId(role.id) : undefined}
              onMouseLeave={activeTool === 'select' ? () => setHoveredRoleId(null) : undefined}
            />
          );
        })}
      </Layer>
      {!hideSnapRings && (
        <Layer listening={false}>
          {canPreview ? (
            <>
              <SnapRing markerRef={startSnapRing} />
              <SnapRing markerRef={endSnapRing} />
            </>
          ) : (
            <>
              <Group ref={selectedSnapRings}>
                {highlightedMarkers.map(marker => {
                  const pixel = toPixel(marker.position);
                  const radius = marker.type === 'ball' ? 15 : 22;
                  return <Group key={marker.id} {...pixel} scaleX={symbolScale} scaleY={symbolScale}>
                    <KonvaCircle radius={radius} stroke="#042f2e" strokeWidth={5} />
                    <KonvaCircle radius={radius} stroke="#5eead4" strokeWidth={2.5} />
                  </Group>;
                })}
              </Group>
              <SnapRing markerRef={endpointSnapRing} />
            </>
          )}
        </Layer>
      )}
      <Layer listening={!readOnly && activeTool === 'select'}>
        <AnnotationHandles
          annotations={filteredAnnotations}
          selectedId={selectedAnnotationId}
          onUpdatePoint={updateAnnotationPoint}
          findSnap={findArrowSnap}
          showSnap={showEndpointSnap}
          pulseSnap={pulseSnap}
          cancelArrowDrag={cancelEndpointDrag}
          toRawPct={toRawPct}
          onUpdateRadius={updateAnnotationRadius}
          toPixel={toPixel}
          toPct={toPct}
          pitchW={pitchW}
          pitchH={pitchH}
          readOnly={hideSnapRings}
          lockedTypes={{ actions: layerLocked.actions, zones: layerLocked.zones, labels: layerLocked.labels }}
        />
      </Layer>
    </Stage>
  );
});
