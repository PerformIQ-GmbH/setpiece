import { FIFA_PITCH, buildPitchGeometry, editorPitchPadding, type GeoPoint } from '../../utils/pitchGeometry.ts';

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

const GOAL_ZONE_WIDTH_METERS = 46;
const GOAL_ZONE_DEPTH_METERS = 24;

/**
 * Viewport for corners and free kicks on the half pitch. The goal line sits at
 * the top; ball and goal stay visible together, so the zone widens for a ball
 * near the corner flag and deepens for a distant free kick.
 */
export function getGoalView(width: number, height: number, ball: GeoPoint = { x: 50, y: 40 }) {
  if (width <= 0 || height <= 0) return { scale: 1, x: 0, y: 0 };

  const pitch = buildPitchGeometry({ width, height, pad: editorPitchPadding(width, 'half'), orientation: 'half' });
  const ballPixel = pitch.percentToPixel(ball);
  const goalX = pitch.toX(FIFA_PITCH.fieldWidth / 2);
  const zoneWidth = Math.max(pitch.scale(GOAL_ZONE_WIDTH_METERS), Math.abs(ballPixel.x - goalX) + pitch.scale(20));
  const zoneDepth = Math.max(pitch.scale(GOAL_ZONE_DEPTH_METERS), ballPixel.y - pitch.boundary.y + pitch.scale(5));
  const goalMargin = pitch.scale(3);
  const scale = Math.max(1, Math.min(4, width / zoneWidth, height / (zoneDepth + goalMargin)));

  // Centre between ball and goal, but show no more than 4 m beyond the touchline.
  const halfView = width / scale / 2;
  const outside = pitch.scale(4);
  const leftmost = pitch.boundary.x - outside + halfView;
  const rightmost = pitch.boundary.x + pitch.pitchW + outside - halfView;
  const centreX = leftmost > rightmost ? goalX : Math.max(leftmost, Math.min(rightmost, (ballPixel.x + goalX) / 2));
  const top = pitch.boundary.y - Math.max(goalMargin, 20 / scale);
  const clamp = (offset: number, size: number) => Math.max(size * (1 - scale), Math.min(0, offset));

  return {
    scale,
    x: clamp(width / 2 - centreX * scale, width),
    y: clamp(-top * scale, height),
  };
}
