import assert from 'node:assert/strict';
import test from 'node:test';
import { getThrowInView } from '../../artifacts/setpiece/src/components/editor/throwInCamera.ts';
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
