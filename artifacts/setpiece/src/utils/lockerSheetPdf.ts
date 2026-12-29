/**
 * Garderoben-Aushang: eine Kachel pro Variante, auf einem Blatt A4 oder A3
 * quer. Spieler sehen in Sekunden: WENN (Gegner erkennen) → SIGNAL → wo stehe
 * ich (grosses Startbild mit Nummern) → was folgt (kleine Phasenleiste).
 * Bewusst ohne Rollenliste und Fliesstext; die Details stehen in der App.
 * Doppelt gedruckt dient dasselbe Blatt als Bankkarte für Wechsel.
 *
 * Reines Layout auf einem übergebenen jsPDF-Dokument; Bilder liefert der
 * Aufrufer (renderSetPieceSteps), damit diese Datei ohne DOM testbar bleibt.
 */
import type { jsPDF } from 'jspdf';
import { localText } from '../lib/frEditor.ts';
import { addPrintPhase, type PrintPhase } from './printPhase.ts';
import { buildPitchGeometry, pitchOrientationForCategory } from './pitchGeometry';

export type SheetFormat = 'a4' | 'a3';

export interface SheetPhase extends PrintPhase { label: string }

export interface SheetVariant {
  name: string;
  /** Ersetzt Signal und Bild, z. B. «Noch nicht freigegeben». */
  note?: string | null;
  recognition?: string | null;
  signal?: string | null;
  phases: SheetPhase[];
}

export interface SheetPiece {
  title: string;
  category: string;
  variants: SheetVariant[];
}

export interface SheetInput {
  teamName: string;
  matchTitle: string;
  opponent?: string | null;
  dateLabel?: string | null;
  qrDataUrl?: string | null;
  pieces: SheetPiece[];
  /** Schützen in Reihenfolge, nur Trikotnummern («#10» oder Nachname ohne Nummer). */
  takers?: { penalty: string[]; directFreeKick: string[] };
  generatedLabel: string;
}

const CATEGORY_DE: Record<string, string> = {
  offensive_corner_left: localText('Ecke offensiv links', 'Corner offensif gauche'),
  offensive_corner_right: localText('Ecke offensiv rechts', 'Corner offensif droit'),
  defensive_corner_left: localText('Ecke defensiv links', 'Corner défensif gauche'),
  defensive_corner_right: localText('Ecke defensiv rechts', 'Corner défensif droit'),
  direct_free_kick_central: localText('Freistoss direkt zentral', 'Coup franc direct central'),
  direct_free_kick_left: localText('Freistoss direkt links', 'Coup franc direct gauche'),
  direct_free_kick_right: localText('Freistoss direkt rechts', 'Coup franc direct droit'),
  indirect_free_kick_wide: localText('Freistoss indirekt Flügel', 'Coup franc indirect côté'),
  indirect_free_kick_left: localText('Freistoss indirekt links', 'Coup franc indirect gauche'),
  indirect_free_kick_right: localText('Freistoss indirekt rechts', 'Coup franc indirect droit'),
  attacking_throw_in: localText('Einwurf offensiv', 'Touche offensive'),
  defensive_throw_in: localText('Einwurf defensiv', 'Touche défensive'),
  kickoff: localText('Anstoss', 'Coup d’envoi'),
};

export const categoryDe = (c: string) => CATEGORY_DE[c] ?? c.replace(/_/g, ' ');

/** Defensiv sind nur die gegnerischen Standards; Freistösse gehören zum Angriff. */
export const isDefensive = (category: string) => category.startsWith('defensive_');

/**
 * Leinwand so gross wie das Spielfeld plus Rand des Renderers (PAD = 36), damit
 * im Raster kein weisser Leerraum neben dem Feld steht. Bewusst klein (≈ 500 px
 * hoch): Marker und Nummern bleiben im verkleinerten Bild gross genug.
 */
export function phaseCanvasSize(category: string): { width: number; height: number } {
  const g = buildPitchGeometry({ width: 1000, height: 1000, pad: 36, orientation: pitchOrientationForCategory(category) });
  const height = 495;
  return { width: Math.round((height - 72) * (g.pitchW / g.pitchH) + 72), height };
}

type RGB = [number, number, number];
const INK: RGB = [17, 24, 20];
const MUTED: RGB = [96, 104, 100];
const HAIR: RGB = [214, 222, 216];
const TINT: RGB = [236, 246, 240];
// Dunkleres Grün als im UI: hält auf Weiss und im Schwarzweissdruck Kontrast.
const GREEN: RGB = [4, 120, 87];

const GRID: Record<SheetFormat, { cols: number; rows: number; w: number; h: number; s: number }> = {
  a4: { cols: 3, rows: 2, w: 297, h: 210, s: 1 },
  a3: { cols: 4, rows: 3, w: 420, h: 297, s: 1.15 },
};

/** Kacheln (= Varianten) pro Blatt. */
export function tilesPerPage(format: SheetFormat): number {
  return GRID[format].cols * GRID[format].rows;
}

function fit(pdf: jsPDF, text: string, width: number): string {
  if (pdf.getTextWidth(text) <= width) return text;
  let t = text;
  while (t.length > 1 && pdf.getTextWidth(t + '…') > width) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

/** Auge: Gegner erkennen. Vektorgrafik, weil die PDF-Grundschrift keine Symbole kennt. */
function eyeIcon(pdf: jsPDF, cx: number, cy: number, r: number) {
  pdf.setDrawColor(...GREEN);
  pdf.setLineWidth(r * 0.16);
  pdf.ellipse(cx, cy, r, r * 0.55, 'S');
  pdf.setFillColor(...GREEN);
  pdf.circle(cx, cy, r * 0.32, 'F');
}

/** Erhobene Hand: Teamsignal. */
function handIcon(pdf: jsPDF, cx: number, cy: number, r: number) {
  pdf.setFillColor(...GREEN);
  const fw = r * 0.3, gap = r * 0.06;
  const palmW = 4 * fw + 3 * gap, palmX = cx - palmW / 2 + r * 0.1, palmY = cy - r * 0.05;
  pdf.roundedRect(palmX, palmY, palmW, r * 0.95, r * 0.18, r * 0.18, 'F');
  [0.75, 1, 0.95, 0.7].forEach((len, i) => {
    pdf.roundedRect(palmX + i * (fw + gap), palmY - r * len, fw, r * len + r * 0.2, fw / 2, fw / 2, 'F');
  });
  pdf.roundedRect(palmX - fw * 0.95, palmY + r * 0.15, fw, r * 0.6, fw / 2, fw / 2, 'F');
}

export function buildLockerSheet(pdf: jsPDF, format: SheetFormat, input: SheetInput): void {
  const { w: W, h: H, s } = GRID[format];
  const margin = 10 * s, headerH = 17 * s, footerH = 6 * s, gap = 4 * s;
  // Angriff zuerst, dann Abwehr; Nummern folgen der sortierten Reihenfolge.
  const sorted = [...input.pieces.filter(p => !isDefensive(p.category)), ...input.pieces.filter(p => isDefensive(p.category))];
  const allTiles = sorted.flatMap((piece, pi) =>
    (piece.variants.length ? piece.variants : [{ name: '', phases: [] }]).map((variant, vi) => ({
      piece, variant, code: `${pi + 1}${piece.variants.length > 1 ? String.fromCharCode(65 + vi) : ''}`,
    })));
  const perPage = tilesPerPage(format);
  // Wenige Kacheln: kleineres Raster, damit Bilder grösser werden statt Leerraum.
  const cols = Math.min(GRID[format].cols, Math.max(1, Math.min(allTiles.length, perPage)));
  const rowsFor = (n: number) => Math.min(GRID[format].rows, Math.ceil(Math.max(1, Math.min(n, perPage)) / cols));
  // Abwehr beginnt in einer neuen Zeile, wenn das weder Blatt noch Zeile kostet;
  // sonst trennen Farbe und Etikett die Gruppen.
  let tiles: Array<(typeof allTiles)[number] | null> = allTiles;
  const firstDef = allTiles.findIndex(t => isDefensive(t.piece.category));
  if (firstDef > 0 && firstDef % cols !== 0) {
    const padded = [...allTiles.slice(0, firstDef), ...Array(cols - (firstDef % cols)).fill(null), ...allTiles.slice(firstDef)];
    if (Math.ceil(padded.length / perPage) === Math.ceil(allTiles.length / perPage) && rowsFor(padded.length) === rowsFor(allTiles.length)) {
      tiles = padded;
    }
  }
  const rows = rowsFor(tiles.length);
  const pages = Math.max(1, Math.ceil(tiles.length / perPage));
  const tileW = (W - 2 * margin - (cols - 1) * gap) / cols;
  const bodyTop = margin + headerH + gap;
  const tileH = (H - bodyTop - margin - footerH - gap - (rows - 1) * gap) / rows;

  for (let page = 0; page < pages; page++) {
    if (page > 0) pdf.addPage(format, 'l');
    drawHeader(pdf, input, W, margin, headerH, s);

    tiles.slice(page * perPage, (page + 1) * perPage).forEach((tile, i) => {
      if (!tile) return;
      const x = margin + (i % cols) * (tileW + gap);
      const y = bodyTop + Math.floor(i / cols) * (tileH + gap);
      drawTile(pdf, tile, x, y, tileW, tileH, s);
    });

    drawFooter(pdf, input, W, H, margin, s, pages > 1 ? `Blatt ${page + 1}/${pages}` : null);
  }
}

function drawHeader(pdf: jsPDF, input: SheetInput, W: number, margin: number, headerH: number, s: number) {
  const qr = 13 * s;
  const textRight = input.qrDataUrl ? W - margin - qr - 4 * s : W - margin;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16 * s);
  pdf.setTextColor(...INK);
  const headline = input.opponent ? `${input.teamName} – ${input.opponent}` : input.teamName;
  const takersW = takersWidth(pdf, input.takers, s);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16 * s);
  pdf.text(fit(pdf, headline, textRight - margin - takersW), margin, margin + 6 * s);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9 * s);
  pdf.setTextColor(...MUTED);
  const sub = [localText('Standards', 'Coups de pied arrêtés'), input.dateLabel, input.matchTitle].filter(Boolean).join('  ·  ');
  pdf.text(fit(pdf, sub, textRight - margin - takersW), margin, margin + 11.5 * s);
  drawTakers(pdf, input.takers, textRight, margin, s);
  if (input.qrDataUrl) {
    const qx = W - margin - qr;
    pdf.addImage(input.qrDataUrl, 'PNG', qx, margin - 1.5 * s, qr, qr);
    pdf.setFontSize(5.5 * s);
    pdf.text(localText('Deine Rolle im Handy', 'Ton rôle sur le téléphone'), W - margin, margin + qr + 1.2 * s, { align: 'right' });
  }
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.5 * s);
  pdf.line(margin, margin + headerH, W - margin, margin + headerH);
}

function drawTile(
  pdf: jsPDF,
  tile: { piece: SheetPiece; variant: SheetVariant; code: string },
  x: number, y: number, w: number, h: number, s: number,
) {
  const pad = 2.5 * s;
  const innerW = w - 2 * pad;
  pdf.setDrawColor(...HAIR);
  pdf.setLineWidth(0.3 * s);
  pdf.roundedRect(x, y, w, h, 2 * s, 2 * s, 'S');

  // Kopf: Kürzel «1A», Standard, Variante.
  let cy = y + pad;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10 * s);
  const codeW = Math.max(7 * s, pdf.getTextWidth(tile.code) + 3.5 * s);
  const defensive = isDefensive(tile.piece.category);
  pdf.setFillColor(...(defensive ? INK : GREEN));
  pdf.roundedRect(x + pad, cy, codeW, 6 * s, 3 * s, 3 * s, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.text(tile.code, x + pad + codeW / 2, cy + 4.3 * s, { align: 'center' });
  const tx = x + pad + codeW + 2 * s;
  const tagW = sideTag(pdf, defensive, x + w - pad, cy, s);
  const tw = x + w - pad - tagW - 2 * s - tx;
  pdf.setTextColor(...INK);
  pdf.setFontSize(9 * s);
  pdf.text(fit(pdf, tile.piece.title, tw), tx, cy + 2.6 * s);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6 * s);
  pdf.setTextColor(...MUTED);
  const sub = [categoryDe(tile.piece.category), tile.variant.name].filter(Boolean).join('  ·  ');
  pdf.text(fit(pdf, sub, tw), tx, cy + 5.6 * s);
  cy += 6 * s + 2 * s;

  if (tile.variant.note) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8 * s);
    pdf.setTextColor(...MUTED);
    pdf.text(tile.variant.note, x + w / 2, cy + (y + h - cy) / 2, { align: 'center' });
    return;
  }

  // WENN / SIGNAL: die zwei Dinge, die ein Spieler vor dem Standard wissen muss.
  const cue = (icon: typeof eyeIcon, label: string, text: string) => {
    const rowH = 6.2 * s;
    pdf.setFillColor(...TINT);
    pdf.roundedRect(x + pad, cy, innerW, rowH, 1.5 * s, 1.5 * s, 'F');
    icon(pdf, x + pad + 3.4 * s, cy + rowH / 2 + (icon === handIcon ? 0.4 * s : 0), 1.9 * s);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(5.5 * s);
    pdf.setTextColor(...GREEN);
    pdf.text(label, x + pad + 6.6 * s, cy + rowH / 2 + 0.7 * s);
    const lx = x + pad + 6.6 * s + pdf.getTextWidth(label) + 1.8 * s;
    pdf.setFontSize(8.5 * s);
    pdf.setTextColor(...INK);
    pdf.text(fit(pdf, text, x + pad + innerW - 1.5 * s - lx), lx, cy + rowH / 2 + 1.1 * s);
    cy += rowH + 1.2 * s;
  };
  cue(eyeIcon, localText('WENN', 'QUAND'), tile.variant.recognition?.trim() || localText('immer', 'toujours'));
  cue(handIcon, 'SIGNAL', tile.variant.signal?.trim() || localText('kein Signal', 'aucun signal'));

  const phases = tile.variant.phases;
  if (!phases.length) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(7 * s);
    pdf.setTextColor(...MUTED);
    pdf.text(localText('Noch kein Spielbrett', 'Pas encore de schéma'), x + w / 2, cy + (y + h - cy) / 2, { align: 'center' });
    return;
  }

  // Grosses Startbild, darunter «dann 2 → 3» als kleine Leiste.
  const bottom = y + h - pad;
  const rest = phases.slice(1, 4);
  const stripH = rest.length ? Math.min(24 * s, (bottom - cy) * 0.24) : 0;
  const bigH = bottom - cy - (rest.length ? stripH + 1.5 * s : 0);
  const big = phases[0];
  const bigW = Math.min(innerW, bigH * big.aspect);
  const bh = bigW / big.aspect;
  const bx = x + (w - bigW) / 2;
  addPrintPhase(pdf, big, bx, cy, bigW, bh);
  pdf.setDrawColor(...HAIR);
  pdf.setLineWidth(0.2 * s);
  pdf.rect(bx, cy, bigW, bh);
  // Bottom left: at the top it would cover a taker on the left corner flag.
  stepBadge(pdf, bx + 1 * s, cy + bh - 5.4 * s, '1', s);
  if (!rest.length) return;

  const sy = cy + bh + 1.5 * s;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6 * s);
  pdf.setTextColor(...MUTED);
  const lead = 'dann';
  const leadW = pdf.getTextWidth(lead) + 2 * s;
  const arrowW = 3.5 * s;
  const sw = Math.min(stripH * rest[0].aspect, (innerW - leadW - rest.length * arrowW) / rest.length);
  const shh = sw / rest[0].aspect;
  const total = leadW + rest.length * (arrowW + sw);
  let sx = x + (w - total) / 2;
  pdf.text(lead, sx, sy + shh / 2 + 1 * s);
  sx += leadW;
  rest.forEach((phase, i) => {
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...GREEN);
    pdf.setFontSize(8 * s);
    pdf.text('›', sx + arrowW / 2, sy + shh / 2 + 1.2 * s, { align: 'center' });
    sx += arrowW;
    addPrintPhase(pdf, phase, sx, sy, sw, shh);
    pdf.setDrawColor(...HAIR);
    pdf.rect(sx, sy, sw, shh);
    stepBadge(pdf, sx + 0.6 * s, sy + shh - 4.12 * s, String(i + 2), s * 0.8);
    sx += sw;
  });
  if (phases.length > 4) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(5.5 * s);
    pdf.setTextColor(...MUTED);
    pdf.text(`+ ${phases.length - 4} ${localText('in der App', 'dans l’app')}`, x + w - pad, sy + shh + 2.2 * s, { align: 'right' });
  }
}

/** Seitenetikett: grün «Angriff» mit Pfeil, dunkel «Abwehr» mit Schild. Gibt die Breite zurück. */
function sideTag(pdf: jsPDF, defensive: boolean, right: number, y: number, s: number): number {
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(5.5 * s);
  const label = defensive ? 'ABWEHR' : 'ANGRIFF';
  const w = pdf.getTextWidth(label) + 6.5 * s, h = 4.6 * s, x = right - w;
  pdf.setFillColor(...(defensive ? INK : GREEN));
  pdf.roundedRect(x, y + 0.7 * s, w, h, h / 2, h / 2, 'F');
  pdf.setFillColor(255, 255, 255);
  const ix = x + 2.4 * s, iy = y + 0.7 * s + h / 2;
  if (defensive) {
    // Schild
    pdf.roundedRect(ix - 1.1 * s, iy - 1.4 * s, 2.2 * s, 1.6 * s, 0.3 * s, 0.3 * s, 'F');
    pdf.triangle(ix - 1.1 * s, iy + 0.1 * s, ix + 1.1 * s, iy + 0.1 * s, ix, iy + 1.5 * s, 'F');
  } else {
    // Pfeil nach vorn
    pdf.triangle(ix - 1.2 * s, iy + 0.1 * s, ix + 1.2 * s, iy + 0.1 * s, ix, iy - 1.5 * s, 'F');
    pdf.rect(ix - 0.45 * s, iy, 0.9 * s, 1.4 * s, 'F');
  }
  pdf.setTextColor(255, 255, 255);
  pdf.text(label, x + 4.3 * s, iy + 0.7 * s);
  return w;
}

const TAKER_ROWS: Array<{ key: 'penalty' | 'directFreeKick'; label: string }> = [
  { key: 'penalty', label: 'ELFMETER' },
  { key: 'directFreeKick', label: 'FREISTOSS DIREKT' },
];

function takersWidth(pdf: jsPDF, takers: SheetInput['takers'], s: number): number {
  if (!takers || (!takers.penalty.length && !takers.directFreeKick.length)) return 0;
  return 62 * s;
}

/** Schützen im Kopf: Reihenfolge als grosse Nummern, damit sie aus Distanz lesbar sind. */
function drawTakers(pdf: jsPDF, takers: SheetInput['takers'], right: number, margin: number, s: number) {
  const w = takersWidth(pdf, takers, s);
  if (!w || !takers) return;
  const x = right - w;
  TAKER_ROWS.forEach((row, ri) => {
    const list = takers[row.key];
    const y = margin - 1 * s + ri * 7 * s;
    pdf.setFillColor(...TINT);
    pdf.roundedRect(x, y, w, 6 * s, 1.5 * s, 1.5 * s, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(5.5 * s);
    pdf.setTextColor(...GREEN);
    pdf.text(row.label, x + 2 * s, y + 3.9 * s);
    let tx = x + 2 * s + pdf.getTextWidth('FREISTOSS DIREKT') + 2.5 * s;
    if (!list.length) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7 * s);
      pdf.setTextColor(...MUTED);
      pdf.text('–', tx, y + 4.1 * s);
      return;
    }
    list.slice(0, 3).forEach((label, i) => {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.5 * s);
      pdf.setTextColor(...MUTED);
      pdf.text(`${i + 1}.`, tx, y + 4.1 * s);
      tx += pdf.getTextWidth(`${i + 1}.`) + 0.8 * s;
      pdf.setFontSize(9.5 * s);
      pdf.setTextColor(...INK);
      const t = fit(pdf, label, 11 * s);
      pdf.text(t, tx, y + 4.3 * s);
      tx += pdf.getTextWidth(t) + 2.6 * s;
    });
  });
}

function stepBadge(pdf: jsPDF, x: number, y: number, label: string, s: number) {
  const r = 2.2 * s;
  pdf.setFillColor(...INK);
  pdf.circle(x + r, y + r, r, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7 * s);
  pdf.setTextColor(255, 255, 255);
  pdf.text(label, x + r, y + r + 0.9 * s, { align: 'center' });
}

function drawFooter(pdf: jsPDF, input: SheetInput, W: number, H: number, margin: number, s: number, pageLabel: string | null) {
  const fy = H - margin - 1 * s;
  pdf.setDrawColor(...HAIR);
  pdf.setLineWidth(0.25 * s);
  pdf.line(margin, fy - 3.6 * s, W - margin, fy - 3.6 * s);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5 * s);
  pdf.setTextColor(...MUTED);
  let lx = margin;
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.6 * s);
  pdf.setLineDashPattern([1.2 * s, 0.9 * s], 0);
  pdf.line(lx, fy - 0.8 * s, lx + 7 * s, fy - 0.8 * s);
  pdf.setLineDashPattern([], 0);
  pdf.text(localText('Laufweg', 'Course'), lx + 8.5 * s, fy);
  lx += 8.5 * s + pdf.getTextWidth(localText('Laufweg', 'Course')) + 6 * s;
  pdf.line(lx, fy - 0.8 * s, lx + 7 * s, fy - 0.8 * s);
  pdf.text(localText('Pass / Ball', 'Passe / ballon'), lx + 8.5 * s, fy);
  lx += 8.5 * s + pdf.getTextWidth(localText('Pass / Ball', 'Passe / ballon')) + 6 * s;
  pdf.setFillColor(6, 95, 70);
  pdf.circle(lx + 1.4 * s, fy - 0.9 * s, 1.4 * s, 'F');
  pdf.text(localText('Eigene Spieler mit Nummer', 'Nos joueurs avec numéro'), lx + 4 * s, fy);
  lx += 4 * s + pdf.getTextWidth(localText('Eigene Spieler mit Nummer', 'Nos joueurs avec numéro')) + 6 * s;
  pdf.setFillColor(127, 29, 29);
  pdf.circle(lx + 1.4 * s, fy - 0.9 * s, 1.4 * s, 'F');
  pdf.text(localText('Gegner', 'Adversaires'), lx + 4 * s, fy);
  const right = [input.generatedLabel, pageLabel].filter(Boolean).join('  ·  ');
  pdf.text(right, W - margin, fy, { align: 'right' });
}
