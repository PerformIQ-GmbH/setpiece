import { localText } from '@/lib/frEditor';
import { useRef, useMemo, useCallback, useState, useEffect } from 'react';
import { Stage, Layer, Group, Line, Arrow, Circle as KonvaCircle, Ring } from 'react-konva';
import type Konva from 'konva';
import { Play, Pause, RotateCcw, ZoomIn, ZoomOut, Crosshair } from 'lucide-react';
import { PremiumPitch } from '@/components/editor/PremiumPitch';
import { OffensiveCornerPitch } from '@/components/editor/OffensiveCornerPitch';
import { TeamPlayerMarker, OpponentMarker, GoalkeeperMarker, BallMarker } from '@/components/editor/markers';
import type { Annotation, EntityMarker, Point, StepPositions } from '@/components/editor/types';
import { buildPitchGeometry, pitchOrientationForCategory } from '@/utils/pitchGeometry';
import { AnnotationLayer } from '@/components/editor/AnnotationLayer';
import { entityPositionAtStep, findBallPass, findRoleRun, rolePositionAtStep } from '@/components/editor/editorInteraction';
import { annotationPath, easeInOutQuad, interpolatePath, subPath } from '@/components/editor/pathUtils';

interface RoleData {
  id: string;
  name: string;
  description?: string | null;
  coachingPoint?: string | null;
  startPosition?: { x?: number | null; y?: number | null } | null;
  movementPath?: Array<{ x?: number; y?: number }> | null;
}

interface AssignmentData {
  roleId: string;
  playerId: string;
}

interface BoardDataLike {
  annotations?: Annotation[];
  entities?: EntityMarker[];
  steps?: Array<{ id: string; label: string }>;
  stepPositions?: StepPositions;
  entityStepPositions?: StepPositions;
  activeVariantId?: string;
  [key: string]: unknown;
}

interface PlayerBoardViewerProps {
  roles: RoleData[];
  assignments?: AssignmentData[];
  boardData?: BoardDataLike | null;
  category?: string;
  activePlayerId?: string | null;
  activeRoleId?: string | null;
  className?: string;
  players?: Array<{ id: string; firstName: string; lastName: string; shirtNumber?: number | null }>;
  compact?: boolean;
  /** Start view in stored 0-100 coordinates: left edge, top edge and right edge of the area to fill the width. */
  focus?: { x0: number; y0: number; x1: number };
}

function computePad(width: number): number {
  if (width < 300) return 8;
  if (width < 600) return 10;
  return 14;
}

function safe(p: Point): Point {
  return {
    x: Number.isFinite(p.x) ? p.x : 50,
    y: Number.isFinite(p.y) ? p.y : 50,
  };
}

const ACCENT = '#22d3ee';
const ACCENT_GLOW = '#06b6d4';

export function PlayerBoardViewer({
  roles,
  assignments = [],
  boardData,
  category = '',
  activePlayerId,
  activeRoleId: explicitActiveRoleId,
  className,
  players = [],
  compact = false,
  focus,
}: PlayerBoardViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ width: 400, height: 500 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      // Konva cannot draw on an empty canvas; a briefly hidden container would crash the page.
      if (width > 0 && height > 0) setDims({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { width, height } = dims;
  const PAD = computePad(width);
  const isCornerKick = category.includes('corner');
  const orientation = pitchOrientationForCategory(category);
  const halfPitch = orientation === 'half';
  const geometry = useMemo(() => buildPitchGeometry({ width, height, pad: PAD, orientation }), [width, height, PAD, orientation]);
  const toPixel = geometry.percentToPixel;

  const activeRoleId = useMemo(() => {
    if (explicitActiveRoleId) return explicitActiveRoleId;
    if (!activePlayerId) return null;
    const assignment = assignments.find((a) => a.playerId === activePlayerId);
    return assignment?.roleId || null;
  }, [explicitActiveRoleId, activePlayerId, assignments]);

  const annotations: Annotation[] = boardData?.annotations || [];
  const entities: EntityMarker[] = boardData?.entities || [];
  const steps = useMemo(() => boardData?.steps || [], [boardData]);
  const stepPositions = boardData?.stepPositions;
  const entityStepPositions = boardData?.entityStepPositions;
  const sortedStepIds = useMemo(() => steps.map((s) => s.id), [steps]);
  const hasMultipleSteps = steps.length > 1;

  // ─── Animation state (per-component) ─────────────────────────────
  const [stepIndex, setStepIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const progressRef = useRef(0);
  const stepIndexRef = useRef(0);
  useEffect(() => { progressRef.current = progress; }, [progress]);
  useEffect(() => { stepIndexRef.current = stepIndex; }, [stepIndex]);

  // Reset playback whenever the underlying board or step set changes (e.g.
  // user opens a different set piece). Without this, a stale stepIndex can
  // exceed the new steps.length and break position resolution / labels.
  const boardKey = `${boardData?.activeVariantId ?? ''}:${sortedStepIds.join('|')}`;
  const didAutoPlay = useRef(false);
  useEffect(() => {
    didAutoPlay.current = false;
    setPlaying(false);
    setStepIndex(0);
    setProgress(0);
    progressRef.current = 0;
    stepIndexRef.current = 0;
  }, [boardKey]);

  // Auto-play once after layout settles (per board)
  useEffect(() => {
    if (didAutoPlay.current) return;
    if (compact || !hasMultipleSteps) return;
    if (width < 50) return;
    didAutoPlay.current = true;
    const t = setTimeout(() => {
      setStepIndex(0);
      setProgress(0);
      progressRef.current = 0;
      stepIndexRef.current = 0;
      setPlaying(true);
    }, 400);
    return () => clearTimeout(t);
  }, [hasMultipleSteps, width, boardKey, compact]);

  // Animation loop
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const next = progressRef.current + dt * 0.35; // ~3 seconds per step
      if (next >= 1) {
        if (stepIndexRef.current < steps.length - 1) {
          stepIndexRef.current = stepIndexRef.current + 1;
          progressRef.current = 0;
          setStepIndex(stepIndexRef.current);
          setProgress(0);
        } else {
          progressRef.current = 1;
          setProgress(1);
          setPlaying(false);
          return;
        }
      } else {
        progressRef.current = next;
        setProgress(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, steps.length]);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (stepIndex >= steps.length - 1 && progress >= 0.999) {
      setStepIndex(0);
      setProgress(0);
      progressRef.current = 0;
      stepIndexRef.current = 0;
    }
    setPlaying(true);
  };

  const goToStep = (i: number) => {
    setPlaying(false);
    const clamped = Math.max(0, Math.min(i, steps.length - 1));
    setStepIndex(clamped);
    setProgress(0);
    progressRef.current = 0;
    stepIndexRef.current = clamped;
  };

  const reset = () => {
    setPlaying(false);
    setStepIndex(0);
    setProgress(0);
    progressRef.current = 0;
    stepIndexRef.current = 0;
  };

  const currentStepId = sortedStepIds[stepIndex];
  const visibleAnnotations = useMemo(() => {
    if (steps.length === 0) return annotations;
    return annotations.filter((a) => !a.stepId || a.stepId === currentStepId);
  }, [annotations, steps.length, currentStepId]);
  const hasPlayback = hasMultipleSteps || (steps.length === 1 && (
    roles.some(role => findRoleRun(role.id, visibleAnnotations)) ||
    entities.some(entity => entity.type === 'ball' && findBallPass(entity.id, entities, visibleAnnotations))
  ));

  const getRoleStart = useCallback((role: RoleData): Point =>
    safe(rolePositionAtStep(role, stepIndex, steps, annotations, stepPositions)),
  [annotations, stepIndex, stepPositions, steps]);

  const computeRolePosition = useCallback((role: RoleData): Point => {
    const run = progress > 0 ? findRoleRun(role.id, visibleAnnotations) : undefined;
    return run ? safe(interpolatePath(annotationPath(run.type, run.points), progress)) : getRoleStart(role);
  }, [getRoleStart, progress, visibleAnnotations]);

  // The full personal-run annotation for the current step (rendered as a
  // ghost) and a progress-truncated subpath that traces along with the marker.
  const selfArrowFull = useMemo(() => {
    if (!activeRoleId) return null;
    const linkedRun = visibleAnnotations.find(
      (a) =>
        a.linkedRoleId === activeRoleId &&
        (a.type === 'run_path' || a.type === 'curved_run') &&
        a.points.length >= 2
    );
    return linkedRun || null;
  }, [visibleAnnotations, activeRoleId]);

  const selfArrowTracedPoints = useMemo(() => {
    if (!selfArrowFull) return null;
    const path = annotationPath(selfArrowFull.type, selfArrowFull.points);
    return progress <= 0 ? [path[0]] : subPath(path, progress);
  }, [selfArrowFull, progress]);

  const playerMap = useMemo(() => {
    const m = new Map<string, { firstName: string; lastName: string; shirtNumber?: number | null }>();
    for (const p of players) m.set(p.id, p);
    return m;
  }, [players]);

  // ─── Marching-ants offset for personal arrow ────────────────────
  const [dashOffset, setDashOffset] = useState(0);
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setDashOffset((v) => (v - dt * 16) % 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ─── Pulse for active marker ────────────────────────────────────
  const [pulseT, setPulseT] = useState(0);
  useEffect(() => {
    if (!activeRoleId) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setPulseT(((now - start) / 1400) % 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [activeRoleId]);

  // ─── Pinch-zoom & pan via Konva Stage scale/position ────────────
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  // Start view: the focus area fills the width, with room left of the zoom buttons (44 px column) and above the goal line.
  const homeView = useMemo(() => {
    if (!focus || width < 50) return { zoom: 1, pan: { x: 0, y: 0 } };
    const left = 10, right = 74, top = 30;
    const a = toPixel({ x: focus.x0, y: focus.y0 });
    const b = toPixel({ x: focus.x1, y: focus.y0 });
    const z = Math.min(3, (width - left - right) / Math.max(b.x - a.x, 1));
    return { zoom: z, pan: { x: left - width / 2 - (a.x - width / 2) * z, y: top - height / 2 - (a.y - height / 2) * z } };
  }, [focus?.x0, focus?.y0, focus?.x1, width, height, toPixel]);
  const homeKey = `${homeView.zoom.toFixed(3)}:${homeView.pan.x.toFixed(1)}:${homeView.pan.y.toFixed(1)}`;
  useEffect(() => { setZoom(homeView.zoom); setPan(homeView.pan); }, [homeKey]);
  // With a focus view the markers keep a constant on-screen size, so zooming separates crowded players.
  const markerScale = focus ? 0.72 / zoom : 1;
  const stageRef = useRef<Konva.Stage>(null);
  const lastTouchRef = useRef<{
    dist?: number;
    center?: { x: number; y: number };
    single?: { x: number; y: number };
  }>({});
  const lastTapRef = useRef(0);

  const clampPan = useCallback(
    (p: { x: number; y: number }, z: number) => {
      // Limit pan so the pitch never leaves the viewport
      const maxX = (width * (z - 1)) / 2;
      const maxY = (height * (z - 1)) / 2;
      return {
        x: Math.max(-maxX, Math.min(maxX, p.x)),
        y: Math.max(-maxY, Math.min(maxY, p.y)),
      };
    },
    [width, height]
  );

  const setZoomAround = useCallback(
    (newZoom: number, focal?: { x: number; y: number }) => {
      const z = Math.max(1, Math.min(3, newZoom));
      if (!focal) {
        setZoom(z);
        setPan((p) => clampPan(p, z));
        return;
      }
      // Keep the focal point stable in viewport coordinates
      setZoom((prevZ) => {
        const ratio = z / prevZ;
        setPan((prevPan) => {
          const cx = width / 2;
          const cy = height / 2;
          const dx = (focal.x - cx - prevPan.x) * (1 - ratio);
          const dy = (focal.y - cy - prevPan.y) * (1 - ratio);
          return clampPan({ x: prevPan.x + dx, y: prevPan.y + dy }, z);
        });
        return z;
      });
    },
    [width, height, clampPan]
  );

  // Focus the viewport on the active player's marker + run path. Reuses the
  // same zoom/pan state used by pinch-zoom and drag so those keep working.
  const focusOnRole = useCallback(() => {
    if (!activeRoleId) return;
    const role = roles.find((r) => r.id === activeRoleId);
    if (!role) return;

    const pcts = [getRoleStart(role), computeRolePosition(role)];
    if (selfArrowFull) {
      for (const p of selfArrowFull.points) pcts.push(safe(p));
    }
    const pxs = pcts.map(toPixel);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pxs) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    // Pad the box so the marker glyph and arrowhead aren't clipped.
    const bw = Math.max(maxX - minX, 1) + 80;
    const bh = Math.max(maxY - minY, 1) + 80;

    let z = Math.min(width / bw, height / bh);
    if (!Number.isFinite(z)) z = 2.2;
    z = Math.max(1.5, Math.min(3, z));

    const newPan = clampPan({ x: z * (width / 2 - cx), y: z * (height / 2 - cy) }, z);
    setZoom(z);
    setPan(newPan);
  }, [activeRoleId, roles, getRoleStart, computeRolePosition, selfArrowFull, toPixel, width, height, clampPan]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
      const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
      lastTouchRef.current = {
        dist,
        center: {
          x: (a.clientX + b.clientX) / 2 - rect.left,
          y: (a.clientY + b.clientY) / 2 - rect.top,
        },
      };
    } else if (e.touches.length === 1) {
      const now = performance.now();
      if (now - lastTapRef.current < 300) {
        // double-tap → reset zoom
        setZoom(homeView.zoom);
        setPan(homeView.pan);
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
      lastTouchRef.current = {
        single: { x: e.touches[0].clientX, y: e.touches[0].clientY },
      };
    }
  }, [homeView]);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length === 2 && lastTouchRef.current.dist) {
        e.preventDefault();
        const [a, b] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
        const factor = dist / lastTouchRef.current.dist;
        lastTouchRef.current.dist = dist;
        setZoomAround(zoom * factor, lastTouchRef.current.center);
      } else if (e.touches.length === 1 && lastTouchRef.current.single && zoom > 1) {
        e.preventDefault();
        const dx = e.touches[0].clientX - lastTouchRef.current.single.x;
        const dy = e.touches[0].clientY - lastTouchRef.current.single.y;
        lastTouchRef.current.single = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        setPan((p) => clampPan({ x: p.x + dx, y: p.y + dy }, zoom));
      }
    },
    [zoom, setZoomAround, clampPan]
  );

  const handleTouchEnd = useCallback(() => {
    lastTouchRef.current = {};
  }, []);

  const stageX = width / 2 + pan.x - (width / 2) * zoom;
  const stageY = height / 2 + pan.y - (height / 2) * zoom;

  const stepLabel = currentStepId ? steps[stepIndex]?.label : null;
  const showStepHeader = hasMultipleSteps && stepLabel;

  const playbackControls = hasPlayback && (
    <div className={`flex gap-2 rounded-xl border border-white/[0.06] bg-white/[0.04] p-1.5 ${compact ? 'mb-2 flex-wrap items-center' : 'mt-2 flex-col'}`}>
      <div className={`flex items-center gap-2 ${compact ? 'min-w-40 flex-1' : ''}`}>
        <button
          type="button"
          onClick={togglePlay}
          className="min-h-11 min-w-11 rounded-lg bg-primary/15 border border-primary/30 text-primary flex items-center justify-center gap-1.5 px-2.5 text-xs font-semibold"
          aria-label={playing ? 'Pause' : localText('Abspielen', 'Lire')}
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          {compact && (playing ? 'Pause' : localText('Abspielen', 'Lire'))}
        </button>
        <button
          type="button"
          onClick={reset}
          className="size-11 shrink-0 rounded-lg bg-white/[0.06] border border-white/[0.06] text-white/80 flex items-center justify-center"
          aria-label="Neu starten"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        {/* Slim read-only progress bar for the current step (no scrubbing) */}
        <div aria-hidden="true" className="flex-1 h-1 rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full bg-primary rounded-full"
            style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }}
          />
        </div>
      </div>
      {hasMultipleSteps && <div className="flex flex-wrap items-center gap-1.5">
        {steps.map((s, i) => {
          const active = i === stepIndex;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => goToStep(i)}
              className={`min-w-11 h-11 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center transition-colors ${
                active
                  ? 'bg-primary text-black'
                  : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.1]'
              }`}
              aria-label={`Phase ${i + 1}: ${s.label}`}
              aria-current={active ? 'step' : undefined}
              title={s.label}
            >
              {i + 1}
            </button>
          );
        })}
      </div>}
    </div>
  );

  return (
    <div className={`relative w-full ${className || ''}`}>
      {/* Step header */}
      {showStepHeader && (
        <div className="flex items-center gap-2 px-3 py-2 mb-2 rounded-xl bg-white/[0.04] border border-white/[0.06]">
          <span className="shrink-0 text-xs font-semibold text-muted-foreground">
            Phase {stepIndex + 1}/{steps.length}
          </span>
          <span className="min-w-0 break-words text-sm font-semibold text-white">{stepLabel}</span>
        </div>
      )}

      {compact && playbackControls}

      {/* Pitch container */}
      <div
        ref={containerRef}
        className={`relative w-full ${compact && halfPitch ? 'aspect-[10/9]' : 'aspect-[4/5]'} overflow-hidden rounded-xl select-none`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{ touchAction: compact && zoom <= 1 ? 'pan-y' : 'none' }}
      >
        <Stage
          ref={stageRef}
          width={width}
          height={height}
          listening={false}
          scaleX={zoom}
          scaleY={zoom}
          x={stageX}
          y={stageY}
        >
          <Layer>
            {isCornerKick ? (
              <OffensiveCornerPitch width={width} height={height} pad={PAD} theme="dark" />
            ) : (
              <PremiumPitch width={width} height={height} halfPitch={halfPitch} pad={PAD} theme="dark" />
            )}

            {/* Use the editor renderer for paths, zones and labels as well. */}
            <AnnotationLayer
              annotations={visibleAnnotations.filter(ann => ann.id !== selfArrowFull?.id)}
              selectedId={null}
              focusedRoleId={activeRoleId}
              hasFocusedElement={!!activeRoleId}
              onSelect={() => {}}
              onMove={() => {}}
              onUpdatePoint={() => {}}
              toPixel={toPixel}
              toPct={geometry.pixelToPercent}
              pitchW={geometry.pitchW}
              pitchH={geometry.pitchH}
              readOnly
            />

            {/* Personal arrow — full path as faint ghost + traced progress */}
            {selfArrowFull && (() => {
              const fullFlat = annotationPath(selfArrowFull.type, selfArrowFull.points).flatMap((p) => {
                const px = toPixel(p);
                return [px.x, px.y];
              });
              const showFullPath = compact && progress === 0;
              const tracedFlat = showFullPath ? fullFlat : (selfArrowTracedPoints ?? []).flatMap((p) => {
                const px = toPixel(p);
                return [px.x, px.y];
              });
              const tracedHasArrow = showFullPath || progress >= 0.999;
              return (
                <Group listening={false}>
                  {/* Ghost full path so player sees their whole route */}
                  <Line
                    points={fullFlat}
                    stroke={ACCENT}
                    strokeWidth={2.5}
                    opacity={0.3}
                    dash={[6, 6]}
                    listening={false}
                  />
                  {/* Soft glow underlay along traced portion */}
                  {tracedFlat.length >= 4 && (
                    <Line
                      points={tracedFlat}
                      stroke={ACCENT_GLOW}
                      strokeWidth={8}
                      opacity={0.25}
                      lineCap="round"
                      lineJoin="round"
                      listening={false}
                    />
                  )}
                  {/* Main accent stroke — arrow head only when fully traced */}
                  {tracedFlat.length >= 4 && (
                    tracedHasArrow ? (
                      <Arrow
                        points={tracedFlat}
                        stroke={ACCENT}
                        strokeWidth={4}
                        opacity={0.95}
                        dash={[10, 6]}
                        dashOffset={dashOffset}
                        pointerLength={14}
                        pointerWidth={12}
                        fill={ACCENT}
                        lineCap="round"
                        lineJoin="round"
                        listening={false}
                      />
                    ) : (
                      <Line
                        points={tracedFlat}
                        stroke={ACCENT}
                        strokeWidth={4}
                        opacity={0.95}
                        dash={[10, 6]}
                        dashOffset={dashOffset}
                        lineCap="round"
                        lineJoin="round"
                        listening={false}
                      />
                    )
                  )}
                </Group>
              );
            })()}

            {/* Entities (opponents, GK, ball) — opponents stay dimmed, ball/GK full */}
            <Group>
              {entities.map((ent: EntityMarker) => {
                const pass = ent.type === 'ball' && progress > 0 ? findBallPass(ent.id, entities, visibleAnnotations) : undefined;
                const position = pass
                  ? interpolatePath(annotationPath(pass.type, pass.points), easeInOutQuad(progress))
                  : entityPositionAtStep(ent, currentStepId, entityStepPositions);
                const px = toPixel(safe(position));
                if (ent.type === 'opponent') {
                  return (
                    <Group key={ent.id} x={px.x} y={px.y} scaleX={markerScale} scaleY={markerScale}>
                      <OpponentMarker x={0} y={0} shirtNumber={ent.shirtNumber} isDimmed={true} />
                    </Group>
                  );
                }
                if (ent.type === 'goalkeeper') {
                  return (
                    <Group key={ent.id} x={px.x} y={px.y} scaleX={markerScale} scaleY={markerScale}>
                      <GoalkeeperMarker x={0} y={0} shirtNumber={ent.shirtNumber} isDimmed={false} />
                    </Group>
                  );
                }
                if (ent.type === 'ball') {
                  return (
                    <Group key={ent.id} x={px.x} y={px.y} scaleX={markerScale} scaleY={markerScale}>
                      <BallMarker x={0} y={0} isDimmed={false} lightPitch={false} />
                    </Group>
                  );
                }
                return null;
              })}
            </Group>

            {/* Roles (teammates + me) */}
            <Group>
              {roles.map((role) => {
                if (!stepPositions?.[currentStepId]?.[role.id] &&
                  (role.startPosition?.x == null || role.startPosition?.y == null)) return null;
                const pct = computeRolePosition(role);
                const px = toPixel(pct);
                const isActive = role.id === activeRoleId;

                const assignment = assignments.find((a) => a.roleId === role.id);
                const player = assignment ? playerMap.get(assignment.playerId) : undefined;

                return (
                  <Group key={role.id} x={px.x} y={px.y} scaleX={markerScale} scaleY={markerScale}>
                    {/* Pulsing ring around active marker */}
                    {isActive && (
                      <>
                        <KonvaCircle
                          x={0}
                          y={0}
                          radius={22 + pulseT * 18}
                          stroke={ACCENT}
                          strokeWidth={2}
                          opacity={0.5 * (1 - pulseT)}
                          listening={false}
                        />
                        <Ring
                          x={0}
                          y={0}
                          innerRadius={20}
                          outerRadius={26}
                          fill={ACCENT}
                          opacity={0.35}
                          listening={false}
                        />
                      </>
                    )}
                    <TeamPlayerMarker
                      x={0}
                      y={0}
                      isSelected={isActive}
                      isDimmed={!isActive && !!activeRoleId}
                      isUnassigned={!assignment}
                      label={undefined}
                      lastName={focus ? undefined : player?.lastName}
                      shirtNumber={player?.shirtNumber ?? undefined}
                      lightPitch={false}
                      draggable={false}
                    />
                  </Group>
                );
              })}
            </Group>
          </Layer>
        </Stage>

        {/* Mini legend overlay */}
        <div className={`absolute ${halfPitch ? 'bottom-2' : 'top-2'} left-2 flex flex-col gap-1 px-2 py-1.5 rounded-lg bg-black/55 backdrop-blur-sm border border-white/10 text-[10px] text-white/85 font-medium pointer-events-none`}>
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: ACCENT, boxShadow: `0 0 6px ${ACCENT}` }} />
            <span>{localText('Du', 'Toi')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-700 border border-emerald-500" />
            <span>{localText('Mitspieler', 'Coéquipiers')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500/80" />
            <span>{localText('Gegner', 'Adversaires')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block w-5 h-0"
              style={{
                borderTop: `2px dashed ${ACCENT}`,
                boxShadow: `0 0 4px ${ACCENT}`,
              }}
            />
            <span>{localText('Dein Laufweg', 'Ta course')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-white" />
            <span>{localText('Ball', 'Ballon')}</span>
          </div>
        </div>

        {/* Zoom controls */}
        <div className="absolute top-2 right-2 flex flex-col gap-1.5 pointer-events-auto">
          {activeRoleId && (
            <button
              type="button"
              onClick={focusOnRole}
              className="size-11 rounded-lg bg-black/65 border border-cyan-300/40 flex items-center justify-center text-cyan-300 active:bg-black/80"
              aria-label={localText('Auf meine Rolle zentrieren', 'Centrer sur mon rôle')}
              title={localText('Meine Markierung und meinen Laufweg zeigen', 'Afficher mon repère et ma course')}
            >
              <Crosshair className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoomAround(zoom + 0.5)}
            className="size-11 rounded-lg bg-black/65 border border-white/10 flex items-center justify-center text-white active:bg-black/80"
            aria-label={localText('Hineinzoomen', 'Agrandir')}
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomAround(zoom - 0.5)}
            className="size-11 rounded-lg bg-black/65 border border-white/10 flex items-center justify-center text-white active:bg-black/80"
            aria-label={localText('Herauszoomen', 'Réduire')}
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          {(zoom !== homeView.zoom || pan.x !== homeView.pan.x || pan.y !== homeView.pan.y) && (
            <button
              type="button"
              onClick={() => { setZoom(homeView.zoom); setPan(homeView.pan); }}
              className="size-11 rounded-lg bg-black/65 border border-white/10 flex items-center justify-center text-white active:bg-black/80"
              aria-label={localText('Zoom zurücksetzen', 'Réinitialiser le zoom')}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {!compact && playbackControls}
    </div>
  );
}
