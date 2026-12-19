import { buildPitchGeometry, editorPitchPadding, type GeoPoint } from '../../utils/pitchGeometry.ts';

const DEFAULT_FOCUS = { x: 0, y: 25 };
const ZONE_WIDTH_METERS = 42;
const ZONE_LENGTH_METERS = 46;
const MIN_VISIBLE_LENGTH_METERS = 35;

/**
 * Choose a viewport for the existing full-pitch geometry. The touchline and
 * ball stay visible, and a wide desktop can use more of the available space.
 * Board coordinates remain relative to the full pitch.
 */
export function getThrowInView(width: number, height: number, ball: GeoPoint = DEFAULT_FOCUS) {
  if (width <= 0 || height <= 0) return { scale: 1, x: 0, y: 0 };

  const pitch = buildPitchGeometry({ width, height, pad: editorPitchPadding(width) });
  const fitZone = Math.min(width / pitch.scale(ZONE_WIDTH_METERS), height / pitch.scale(ZONE_LENGTH_METERS));
  const fillWideViewport = Math.min(width * 0.84 / pitch.pitchW, height / pitch.scale(MIN_VISIBLE_LENGTH_METERS));
  const scale = Math.max(1, Math.min(4, Math.max(fitZone, fillWideViewport)));
  const nearLeft = ball.x <= 50;
  const touchlineX = pitch.boundary.x + (nearLeft ? 0 : pitch.pitchW);
  // Short landscape screens can fit both sidelines. Share the unused width
  // between them instead of pushing all the grass to one edge.
  const spareWidth = width - pitch.pitchW * scale;
  const inset = Math.max(Math.min(width * 0.1, 64), spareWidth * 0.45);
  const desiredTouchlineX = nearLeft ? inset : width - inset;
  const anchorY = height * (ball.y <= 50 ? 0.38 : 0.62);
  const ballY = pitch.percentToPixel(ball).y;
  const clamp = (offset: number, size: number) => Math.max(size * (1 - scale), Math.min(0, offset));

  return {
    scale,
    x: clamp(desiredTouchlineX - touchlineX * scale, width),
    y: clamp(anchorY - ballY * scale, height),
  };
}
