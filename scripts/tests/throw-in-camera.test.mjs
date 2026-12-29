import assert from 'node:assert/strict';
import test from 'node:test';
import { getGoalView, getThrowInView } from '../../artifacts/setpiece/src/components/editor/throwInCamera.ts';
import { buildPitchGeometry, editorPitchPadding } from '../../artifacts/setpiece/src/utils/pitchGeometry.ts';

test('the throw-in zone frames either touchline and retains the full-pitch coordinate system', () => {
  for (const [width, height] of [[320, 450], [390, 560], [820, 720], [1180, 500]]) {
    const pitch = buildPitchGeometry({ width, height, pad: editorPitchPadding(width) });

    for (const x of [0, 9, 47, 53, 91, 100]) {
      for (const y of [3, 27, 48, 52, 76, 97]) {
        const ball = Object.freeze({ x, y });
        const view = getThrowInView(width, height, ball);
        const ballPixel = pitch.percentToPixel(ball);
        const left = x <= 50;
        const touchline = (left ? pitch.boundary.x : pitch.boundary.x + pitch.pitchW) * view.scale + view.x;
        const screen = { x: ballPixel.x * view.scale + view.x, y: ballPixel.y * view.scale + view.y };

        assert.ok(view.scale > 1 && view.scale <= 4);
        assert.ok(left ? touchline > 0 && touchline < width * 0.22 : touchline > width * 0.78 && touchline < width);
        assert.ok(screen.x >= 0 && screen.x <= width, JSON.stringify({ width, height, ball, screen }));
        assert.ok(screen.y >= 0 && screen.y <= height, JSON.stringify({ width, height, ball, screen }));
        const recovered = pitch.pixelToPercent({ x: (screen.x - view.x) / view.scale, y: (screen.y - view.y) / view.scale });
        assert.ok(Math.abs(recovered.x - ball.x) < 1e-6 && Math.abs(recovered.y - ball.y) < 1e-6);
      }
    }
  }
});

test('short landscape views distribute the spare space across both touchlines', () => {
  const width = 844, height = 191;
  const pitch = buildPitchGeometry({ width, height, pad: editorPitchPadding(width) });
  for (const x of [2, 98]) {
    const view = getThrowInView(width, height, { x, y: 20 });
    const centre = pitch.percentToPixel({ x: 50, y: 50 }).x * view.scale + view.x;
    assert.ok(Math.abs(centre - width / 2) < width * 0.05);
  }
});

test('a wide desktop shows at least 80 percent field width in the focus and an empty board has a deterministic focus', () => {
  const width = 1180;
  const height = 500;
  const pitch = buildPitchGeometry({ width, height, pad: editorPitchPadding(width) });
  const empty = getThrowInView(width, height);
  assert.deepEqual(empty, getThrowInView(width, height, { x: 0, y: 25 }));
  assert.ok(empty.scale * pitch.pitchW >= width * 0.80);
  assert.deepEqual(getThrowInView(0, 0), { scale: 1, x: 0, y: 0 });
});

test('the goal zone keeps the goal and the whole set-piece taker visible and never shrinks the board', () => {
  for (const [width, height] of [[320, 450], [390, 497], [844, 191], [820, 640]]) {
    const pitch = buildPitchGeometry({ width, height, pad: editorPitchPadding(width, 'half'), orientation: 'half' });
    const goal = pitch.goals[0];
    for (const x of [0, 1, 20, 50, 80, 99, 100]) {
      for (const y of [0, 2, 30, 60, 90]) {
        const view = getGoalView(width, height, { x, y });
        const label = JSON.stringify({ width, height, x, y, view });
        const px = value => value * view.scale + view.x;
        const py = value => value * view.scale + view.y;
        const ball = pitch.percentToPixel({ x, y });
        assert.ok(view.scale >= 1 && view.scale <= 4, label);
        assert.ok(px(goal.x) >= 0 && px(goal.x + goal.width) <= width && py(goal.y) >= 0, label);
        assert.ok(px(ball.x) >= 15 && px(ball.x) <= width - 15, label);
        assert.ok(py(ball.y) >= 12 && py(ball.y) <= height - 5, label);
      }
    }
  }
  assert.ok(getGoalView(390, 497, { x: 1, y: 1 }).scale > 1.3);
  assert.ok(getGoalView(390, 497, { x: 50, y: 48 }).scale > 1.5);
  assert.deepEqual(getGoalView(0, 0), { scale: 1, x: 0, y: 0 });
});
