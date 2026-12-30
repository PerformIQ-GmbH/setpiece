import Konva from 'konva';
import { entityPositionAtStep, rolePositionAtStep } from '../components/editor/editorInteraction';
import { loadBoardData, projectBoardVariant } from '../components/editor/boardVariants';
import { annotationPath } from '../components/editor/pathUtils';
import type { PrintArrow, PrintPhase } from './printPhase';
import type { Annotation, VariantBoardData, BoardData } from '../components/editor/types';
import { arcToPoints, buildPitchGeometry, halfPitchCrop, pitchOrientationForCategory, type PitchGeometry } from './pitchGeometry';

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

interface RenderOptions {
  boardData: Partial<BoardData>;
  variantId?: string;
  roles: RoleData[];
  assignments?: AssignmentData[];
  players?: PlayerData[];
  category?: string;
  width?: number;
  height?: number;
  /** false: nur Nummern im Kreis, ohne Namensschild (kleine Bilder im Aushang). */
  showNames?: boolean;
}

// Landscape A4 aspect (297 / 210 ≈ 1.414). Resolution tuned for crisp print.
const RENDER_W = 1400;
const RENDER_H = 990;
const PAD = 36;

const PRINT_PITCH = {
  background: '#ffffff',
  field: '#b9d8a8',
  fieldStripe: '#a8cd96',
  lines: '#0b1f12',
  lineAlpha: 1,
  stripeAlpha: 1,
};

const PRINT_CORNER_PITCH = {
  background: '#ffffff',
  field: '#b9d8a8',
  lines: '#0b1f12',
  lineWidth: 2.4,
  thinLine: 1.8,
};

function areaOutline(r: PitchGeometry['boundary'], g: PitchGeometry, goal = false) {
  const openTop = goal ? Math.abs(r.y - (g.boundary.y + g.pitchH)) < 1e-6 : Math.abs(r.y - g.boundary.y) < 1e-6;
  return openTop
    ? [r.x, r.y, r.x, r.y + r.height, r.x + r.width, r.y + r.height, r.x + r.width, r.y]
    : [r.x, r.y + r.height, r.x, r.y, r.x + r.width, r.y, r.x + r.width, r.y + r.height];
}

function drawPremiumPitch(layer: Konva.Layer, w: number, h: number, g: PitchGeometry) {
  const t = PRINT_PITCH;
  const lw = 2.2;

  const stripeCount = 12;
  const stripeH = g.pitchH / stripeCount;

  layer.add(new Konva.Rect({ x: 0, y: 0, width: w, height: h, fill: t.background }));
  layer.add(new Konva.Rect({ x: g.boundary.x, y: g.boundary.y, width: g.boundary.width, height: g.boundary.height, fill: t.field }));

  for (let i = 0; i < stripeCount; i++) {
    if (i % 2 === 0) {
      layer.add(new Konva.Rect({
        x: g.boundary.x, y: g.boundary.y + i * stripeH, width: g.boundary.width, height: stripeH,
        fill: t.fieldStripe,
      }));
    }
  }

  layer.add(new Konva.Rect({ x: g.boundary.x, y: g.boundary.y, width: g.boundary.width, height: g.boundary.height, stroke: t.lines, strokeWidth: lw }));

  if (g.orientation === 'full') layer.add(new Konva.Line({
    points: [g.halfwayLine.x1, g.halfwayLine.y1, g.halfwayLine.x2, g.halfwayLine.y2],
    stroke: t.lines, strokeWidth: lw,
  }));
  if (g.centerCircle) {
    layer.add(new Konva.Circle({ x: g.centerCircle.x, y: g.centerCircle.y, radius: g.centerCircle.radius, stroke: t.lines, strokeWidth: lw }));
  }
  if (g.centerSpot) {
    layer.add(new Konva.Circle({ x: g.centerSpot.x, y: g.centerSpot.y, radius: 5, fill: t.lines }));
  }

  for (const r of g.penaltyAreas) {
    layer.add(new Konva.Line({ points: areaOutline(r, g), stroke: t.lines, strokeWidth: lw }));
  }
  for (const r of g.goalAreas) {
    layer.add(new Konva.Line({ points: areaOutline(r, g), stroke: t.lines, strokeWidth: lw }));
  }
  for (const r of g.goals) {
    layer.add(new Konva.Line({ points: areaOutline(r, g, true), stroke: t.lines, strokeWidth: lw }));
  }
  for (const p of g.penaltySpots) {
    layer.add(new Konva.Circle({ x: p.x, y: p.y, radius: 4, fill: t.lines }));
  }
  for (const a of [...g.centerArcs, ...g.penaltyArcs]) {
    layer.add(new Konva.Line({ points: arcToPoints(a), stroke: t.lines, strokeWidth: lw, lineCap: 'round', lineJoin: 'round' }));
  }
  for (const a of g.cornerArcs) {
    layer.add(new Konva.Line({ points: arcToPoints(a), stroke: t.lines, strokeWidth: lw, lineCap: 'round', lineJoin: 'round' }));
  }
}

function drawCornerPitch(layer: Konva.Layer, w: number, h: number, g: PitchGeometry) {
  const t = PRINT_CORNER_PITCH;

  layer.add(new Konva.Rect({ x: 0, y: 0, width: w, height: h, fill: t.background }));
  layer.add(new Konva.Rect({ x: g.boundary.x, y: g.boundary.y, width: g.boundary.width, height: g.boundary.height, fill: t.field }));
  layer.add(new Konva.Rect({ x: g.boundary.x, y: g.boundary.y, width: g.boundary.width, height: g.boundary.height, stroke: t.lines, strokeWidth: t.lineWidth }));

  for (const r of g.penaltyAreas) {
    layer.add(new Konva.Line({ points: areaOutline(r, g), stroke: t.lines, strokeWidth: t.lineWidth }));
  }
  for (const r of g.goalAreas) {
    layer.add(new Konva.Line({ points: areaOutline(r, g), stroke: t.lines, strokeWidth: t.lineWidth }));
  }
  for (const r of g.goals) {
    layer.add(new Konva.Line({ points: areaOutline(r, g, true), stroke: t.lines, strokeWidth: t.lineWidth }));
  }
  for (const p of g.penaltySpots) {
    layer.add(new Konva.Circle({ x: p.x, y: p.y, radius: 4, fill: t.lines }));
  }
  for (const a of [...g.centerArcs, ...g.penaltyArcs]) {
    layer.add(new Konva.Line({ points: arcToPoints(a), stroke: t.lines, strokeWidth: t.lineWidth, lineCap: 'round', lineJoin: 'round' }));
  }

  for (const a of g.cornerArcs) {
    layer.add(new Konva.Line({ points: arcToPoints(a), stroke: t.lines, strokeWidth: t.thinLine, lineCap: 'round', lineJoin: 'round' }));
  }
}

// Print-tuned annotation colors: solid, dark, no washed-out tones.
function tunedColor(input: string, isGhost: boolean): string {
  if (isGhost) return '#1e3a8a';
  const c = (input || '').toLowerCase();
  // Replace washed/bright tones with denser equivalents that pop on green.
  if (['#ffffff', '#fff', '#f4f7f6', 'white'].includes(c)) return '#0b1f12';
  if (['#10b981', '#34d399', '#37d89a'].includes(c)) return '#065f46';
  if (c === '#f59e0b' || c === '#fbbf24') return '#b45309';
  if (c === '#a855f7' || c === '#c084fc') return '#6b21a8';
  if (c === '#ec4899' || c === '#f472b6') return '#9d174d';
  if (c === '#06b6d4' || c === '#22d3ee') return '#0e7490';
  if (c === '#3b82f6' || c === '#60a5fa') return '#1d4ed8';
  if (c === '#ef4444' || c === '#f87171') return '#b91c1c';
  return input;
}

function drawAnnotations(layer: Konva.Layer, annotations: Annotation[], g: PitchGeometry, markerRadii: Map<string, number>) {
  const { pitchW, pitchH } = g;
  const arrows: PrintArrow[] = [];

  for (const ann of annotations) {
    const drawColor = tunedColor(ann.color, !!ann.ghost);
    switch (ann.type) {
      case 'run_path':
      case 'pass_line':
      case 'curved_run':
      case 'curved_cross': {
        if (ann.points.length < 2) continue;
        const endRadius = ann.snappedEndRef ? markerRadii.get(ann.snappedEndRef) : undefined;
        arrows.push({
          points: annotationPath(ann.type, ann.points).map(g.percentToPixel),
          color: drawColor,
          strokeWidth: Math.max(2.8, Math.min(5.8, (ann.strokeWidth ?? 3) + 0.8)),
          dashed: ann.type === 'run_path' || ann.type === 'curved_run',
          endInset: endRadius === undefined ? 0 : endRadius + 2,
        });
        break;
      }
      case 'zone_circle': {
        if (ann.points.length < 1) continue;
        const center = g.percentToPixel(ann.points[0]);
        const r = (ann.radius ?? 10) / 100 * Math.min(pitchW, pitchH);
        layer.add(new Konva.Circle({
          x: center.x, y: center.y, radius: r,
          fill: drawColor, opacity: 0.18,
          stroke: drawColor, strokeWidth: 3, dash: [10, 6],
        }));
        break;
      }
      case 'zone_rect': {
        if (ann.points.length < 2) continue;
        const p1 = g.percentToPixel(ann.points[0]);
        const p2 = g.percentToPixel(ann.points[1]);
        layer.add(new Konva.Rect({
          x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x), height: Math.abs(p2.y - p1.y),
          fill: drawColor, opacity: 0.16,
          stroke: drawColor, strokeWidth: 3, dash: [10, 6], cornerRadius: 4,
        }));
        break;
      }
      case 'label': {
        if (ann.points.length < 1) continue;
        const pos = g.percentToPixel(ann.points[0]);
        layer.add(new Konva.Text({
          x: pos.x, y: pos.y,
          text: ann.label || 'Label',
          fontSize: 22, fontFamily: 'Inter, sans-serif', fontStyle: 'bold',
          fill: drawColor,
        }));
        break;
      }
    }
  }
  return arrows;
}

function drawTextWithBackdrop(
  layer: Konva.Layer,
  text: string,
  x: number,
  y: number,
  opts: { fontSize: number; width: number; fill: string; padY?: number },
) {
  const padX = 5;
  const padY = opts.padY ?? 2;
  // Approximate text width — we let Konva center inside the given width.
  layer.add(new Konva.Rect({
    x: x - opts.width / 2 - padX,
    y: y - padY,
    width: opts.width + padX * 2,
    height: opts.fontSize + padY * 2,
    fill: '#ffffff',
    opacity: 0.92,
    cornerRadius: 4,
    stroke: '#0b1f12',
    strokeWidth: 0.8,
  }));
  layer.add(new Konva.Text({
    text,
    x: x - opts.width / 2,
    y,
    width: opts.width,
    fontSize: opts.fontSize,
    fontFamily: 'Inter, sans-serif',
    fontStyle: 'bold',
    wrap: 'none',
    ellipsis: true,
    fill: opts.fill,
    align: 'center',
  }));
}

function drawMarkers(
  layer: Konva.Layer,
  roles: RoleData[],
  assignments: AssignmentData[],
  players: PlayerData[],
  board: VariantBoardData,
  stepIndex: number,
  g: PitchGeometry,
  showNames: boolean,
  markerRadius: number,
) {
  const outline = Math.max(1.5, markerRadius * 0.13);
  // Opponents / GK / ball first, players on top.
  for (const ent of board.entities) {
    const px = g.percentToPixel(entityPositionAtStep(ent, board.steps[stepIndex].id, board.entityStepPositions));
    if (ent.type === 'opponent') {
      const group = new Konva.Group({ x: px.x, y: px.y });
      group.add(new Konva.Circle({ radius: markerRadius, fill: '#7f1d1d', stroke: '#fca5a5', strokeWidth: outline }));
      group.add(new Konva.Text({
        text: String(ent.shirtNumber ?? ''),
        fontSize: markerRadius * 1.08, fontFamily: 'Inter, sans-serif', fontStyle: 'bold',
        fill: '#ffffff', align: 'center', verticalAlign: 'middle',
        width: markerRadius * 2, height: markerRadius * 2, x: -markerRadius, y: -markerRadius,
      }));
      layer.add(group);
    } else if (ent.type === 'goalkeeper') {
      const group = new Konva.Group({ x: px.x, y: px.y });
      group.add(new Konva.Circle({ radius: markerRadius, fill: '#b45309', stroke: '#0b1f12', strokeWidth: outline }));
      group.add(new Konva.Text({
        text: String(ent.shirtNumber ?? 'GK'),
        fontSize: markerRadius, fontFamily: 'Inter, sans-serif', fontStyle: 'bold',
        fill: '#ffffff', align: 'center', verticalAlign: 'middle',
        width: markerRadius * 2, height: markerRadius * 2, x: -markerRadius, y: -markerRadius,
      }));
      layer.add(group);
    } else if (ent.type === 'ball') {
      layer.add(new Konva.Circle({ x: px.x, y: px.y, radius: markerRadius * 0.55, fill: '#ffffff', stroke: '#0b1f12', strokeWidth: outline }));
      layer.add(new Konva.Circle({ x: px.x, y: px.y, radius: markerRadius * 0.17, fill: '#0b1f12' }));
    }
  }

  for (const role of roles) {
    const pos = rolePositionAtStep(role, stepIndex, board.steps, board.annotations, board.stepPositions);
    const px = g.percentToPixel(pos);
    const assignment = assignments.find(a => a.roleId === role.id);
    const player = assignment ? players.find(p => p.id === assignment.playerId) : null;
    const isUnassigned = !assignment;

    const group = new Konva.Group({ x: px.x, y: px.y });

    const fill = isUnassigned ? '#6b7280' : '#065f46';
    const border = '#0b1f12';

    group.add(new Konva.Circle({
      radius: markerRadius, fill, stroke: border, strokeWidth: outline,
      dash: isUnassigned ? [markerRadius * 0.3, markerRadius * 0.2] : undefined,
    }));

    const num = isUnassigned ? '?' : String(player?.shirtNumber ?? '');
    group.add(new Konva.Text({
      text: num,
      fontSize: markerRadius * (num.length > 2 ? 0.85 : 1.08),
      fontFamily: 'Inter, sans-serif', fontStyle: 'bold',
      fill: '#ffffff',
      align: 'center', verticalAlign: 'middle',
      width: markerRadius * 2, height: markerRadius * 2, x: -markerRadius, y: -markerRadius,
    }));

    layer.add(group);

    if (!showNames) continue;
    // Player name label with white backdrop for legibility on the green pitch.
    const labelText = player?.lastName || (isUnassigned ? 'offen' : role.name);
    if (labelText === num) continue;
    drawTextWithBackdrop(layer, labelText, px.x, px.y + markerRadius + 3, {
      fontSize: Math.max(9, markerRadius * 0.72),
      width: markerRadius * 5,
      fill: '#0b1f12',
    });
  }
}

export interface StepImage extends PrintPhase {
  stepLabel: string;
}

export function renderSetPieceSteps(options: RenderOptions): StepImage[] {
  const {
    boardData,
    variantId,
    roles,
    assignments = [],
    players = [],
    category = '',
    width = RENDER_W,
    height = RENDER_H,
    showNames = true,
  } = options;

  const migrated = loadBoardData(boardData, roles);
  const selectedId = variantId ?? migrated.defaultVariantId;
  const board = migrated.activeVariantId === selectedId ? migrated : projectBoardVariant(migrated, selectedId);
  const { annotations, steps } = board;

  const isCornerKick = category.includes('corner');
  const orientation = pitchOrientationForCategory(category);
  const halfPitch = orientation === 'half';
  // Half pitch: the field takes the full width, the empty grass towards halfway is cut off below.
  // Beside it, a taker on the corner flag needs room for the marker and the name tag.
  const drawHeight = halfPitch ? width : height;
  const pad = halfPitch ? (showNames ? 52 : 22) : PAD;
  const geometry = buildPitchGeometry({ width, height: drawHeight, pad, orientation });
  // Scale the print marks to the actual field, including small locker-sheet tiles.
  const markerRadius = Math.min(17, Math.max(8, Math.max(geometry.pitchW, geometry.pitchH) * 0.018));
  const markerRadii = new Map(roles.map(role => [role.id, markerRadius]));
  for (const entity of board.entities) {
    markerRadii.set(entity.id, entity.type === 'ball' ? markerRadius * 0.55 : markerRadius);
  }

  const crop = halfPitch
    ? halfPitchCrop(geometry, width * 0.05, [
        ...steps.flatMap((step, si) => [
          ...roles.map(role => rolePositionAtStep(role, si, steps, annotations, board.stepPositions).y),
          ...board.entities.map(entity => entityPositionAtStep(entity, step.id, board.entityStepPositions).y),
        ]),
        ...annotations.flatMap(ann => (ann.type === 'zone_circle' ? ann.points : annotationPath(ann.type, ann.points))
          .map(point => point.y + (ann.type === 'zone_circle' ? ann.radius ?? 10 : 0))),
      ])
    : { top: 0, height };

  const container = document.createElement('div');
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  container.style.top = '-9999px';
  document.body.appendChild(container);

  const results: StepImage[] = [];

  try {
    for (let si = 0; si < steps.length; si++) {
      const step = steps[si];
      const stepId = step.id;
      const stepAnns = annotations.filter(a => a.stepId === stepId);

      const stage = new Konva.Stage({ container, width, height: crop.height, y: -crop.top });

      const pitchLayer = new Konva.Layer();
      if (isCornerKick) {
        drawCornerPitch(pitchLayer, width, drawHeight, geometry);
      } else {
        drawPremiumPitch(pitchLayer, width, drawHeight, geometry);
      }
      const arrows = drawAnnotations(pitchLayer, stepAnns, geometry, markerRadii)
        .map(arrow => ({ ...arrow, points: arrow.points.map(({ x, y }) => ({ x, y: y - crop.top })) }));
      stage.add(pitchLayer);

      const contentLayer = new Konva.Layer();
      drawMarkers(contentLayer, roles, assignments, players, board, si, geometry, showNames, markerRadius);
      const exportConfig = { pixelRatio: 2, mimeType: 'image/png' };
      const background = arrows.length ? stage.toDataURL(exportConfig) : undefined;
      stage.add(contentLayer);

      const dataUrl = background ?? stage.toDataURL(exportConfig);
      const vectors = background ? { width, arrows, markersDataUrl: contentLayer.toDataURL(exportConfig) } : undefined;
      results.push({ stepLabel: step.label || `Phase ${si + 1}`, dataUrl, aspect: width / crop.height, vectors });

      stage.destroy();
    }
  } finally {
    document.body.removeChild(container);
  }

  return results;
}
