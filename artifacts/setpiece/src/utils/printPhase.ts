import type { jsPDF } from 'jspdf';
import { interpolatePath, subPath } from '../components/editor/pathUtils.ts';
import type { Point } from '../components/editor/types';

export interface PrintArrow {
  points: Point[];
  color: string;
  strokeWidth: number;
  dashed: boolean;
  endInset: number;
}

export interface PrintPhase {
  dataUrl: string;
  aspect: number;
  vectors?: { width: number; arrows: PrintArrow[]; markersDataUrl: string };
}

function drawArrow(pdf: jsPDF, arrow: PrintArrow, x: number, y: number, scale: number) {
  const points = arrow.points.map(point => ({ x: x + point.x * scale, y: y + point.y * scale }));
  const length = points.slice(1).reduce((sum, point, i) =>
    sum + Math.hypot(point.x - points[i].x, point.y - points[i].y), 0);
  const visibleLength = length - arrow.endInset * scale;
  if (visibleLength < 0.35) return;

  const stroke = Math.max(0.18, Math.min(0.8, arrow.strokeWidth * scale));
  const headLength = Math.min(visibleLength / 3, stroke * 4.2);
  const headWidth = headLength * 0.42;
  const tip = interpolatePath(points, visibleLength / length);
  const base = interpolatePath(points, (visibleLength - headLength) / length);
  const axisLength = Math.hypot(tip.x - base.x, tip.y - base.y);
  if (axisLength < 0.01) return;

  // Let the shaft meet the head inside the triangle. For dashed paths the last
  // short segment is solid so the head stays connected at any dash offset.
  const shaft = subPath(points, (visibleLength - headLength * 0.65) / length);
  const drawPath = (path: Point[]) => {
    pdf.path(path.map(({ x, y }, i) => ({ op: i === 0 ? 'm' : 'l', c: [x, y] }))).stroke();
  };
  pdf.setDrawColor(arrow.color);
  pdf.setFillColor(arrow.color);
  pdf.setLineWidth(stroke);
  pdf.setLineDashPattern(arrow.dashed ? [stroke * 4, stroke * 2.8] : [], 0);
  drawPath(shaft);
  if (arrow.dashed) {
    pdf.setLineDashPattern([], 0);
    drawPath([interpolatePath(points, (visibleLength - headLength * 1.15) / length), shaft[shaft.length - 1]]);
  }

  const dx = (tip.x - base.x) / axisLength * headWidth;
  const dy = (tip.y - base.y) / axisLength * headWidth;
  pdf.triangle(tip.x, tip.y, base.x - dy, base.y + dx, base.x + dy, base.y - dx, 'F');
}

export function addPrintPhase(pdf: jsPDF, phase: PrintPhase, x: number, y: number, width: number, height: number) {
  pdf.addImage(phase.dataUrl, 'PNG', x, y, width, height, undefined, 'FAST');
  if (!phase.vectors) return;

  const { arrows, markersDataUrl, width: sourceWidth } = phase.vectors;
  pdf.saveGraphicsState();
  pdf.rect(x, y, width, height, null).clip().discardPath();
  pdf.setLineCap('round');
  pdf.setLineJoin('round');
  for (const arrow of arrows) drawArrow(pdf, arrow, x, y, width / sourceWidth);
  pdf.restoreGraphicsState();
  pdf.addImage(markersDataUrl, 'PNG', x, y, width, height, undefined, 'FAST');
}
