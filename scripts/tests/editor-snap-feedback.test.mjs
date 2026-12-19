import test from 'node:test';
import assert from 'node:assert/strict';
import { bindDrawingPoints, eraserRadius, findBallPass, findDrawingMarker, findRoleRun, hasPathLength,
  updateAnnotationEndpoint } from '../../artifacts/setpiece/src/components/editor/editorInteraction.ts';
import { snapHaptic } from '../../artifacts/setpiece/src/components/editor/editorHaptics.ts';

const ball = { id: 'test-ball', type: 'ball', position: { x: 0, y: 0 } };
const role = { id: 'test-role', type: 'role', position: { x: 24, y: 0 } };

test('a small drag retained by the starting ball cannot mask the next pass', () => {
  const retained = findDrawingMarker({ x: 10, y: 0 }, [ball], point => point, 2, undefined, ball.id, 1.12 / 2);
  assert.equal(retained, ball);
  const start = { marker: ball, position: ball.position };
  const stationary = { type: 'pass_line', ...bindDrawingPoints([start, { marker: retained, position: retained.position }], false) };
  const pass = { type: 'pass_line', ...bindDrawingPoints([start, { marker: role, position: role.position }], false) };
  assert.equal(hasPathLength(stationary.points), false);
  assert.equal(hasPathLength(pass.points), true);
  assert.equal(findBallPass(ball.id, [ball], [stationary]), undefined);
  assert.equal(findBallPass(ball.id, [ball], [stationary, pass]), pass);
  const loop = { type: 'curved_run', linkedRoleId: role.id, points: [role.position, ball.position, role.position] };
  assert.equal(findRoleRun(role.id, [{ ...loop, points: [role.position, role.position] }, loop]), loop);
});

test('the eraser follows the displayed symbol and a fixed CSS margin at every zoom', () => {
  for (const zoom of [1, 2.044, 2.385, 4]) {
    const scale = Math.min(1, 1.12 / zoom);
    const radius = eraserRadius(zoom, 'ball', scale) * zoom;
    assert.ok(radius >= 10 * scale * zoom && radius < 40);
    assert.ok(Math.abs(eraserRadius(zoom, 'line') * zoom - 14) < 0.001);
    assert.ok(Math.abs(eraserRadius(zoom, 'label') * zoom - 22) < 0.001);
  }
  assert.equal(eraserRadius(4, 'goalkeeper') * 4, 18 * 4 + 6, 'a zoomed goalkeeper stays erasable at its edge');
});

test('moving a run start to another player reassigns the automatic runner but preserves manual assignments', () => {
  const run = { type: 'run_path', snappedStartRef: 'original', linkedRoleId: 'original',
    points: [{ x: 80, y: 20 }, { x: 12, y: 20 }] };
  const moved = updateAnnotationEndpoint(run, 0, role.position, role);
  assert.equal(moved.snappedStartRef, role.id);
  assert.equal(findRoleRun(role.id, [moved]), moved);
  assert.equal(findRoleRun('original', [moved]), undefined);
  assert.equal(updateAnnotationEndpoint({ ...run, linkedRoleId: 'manual' }, 0, role.position, role).linkedRoleId, 'manual');
  assert.equal(updateAnnotationEndpoint(run, 1, role.position, role).linkedRoleId, 'original');
  assert.equal(updateAnnotationEndpoint({ ...run, type: 'pass_line', linkedRoleId: undefined }, 0, role.position, role).linkedRoleId, undefined);
});

test('the magnet margins stay in CSS pixels at every stage zoom', () => {
  for (const zoom of [1, 2.5, 4]) {
    const atMargin = margin => ({ x: 10 + margin / zoom, y: 0 });
    const find = (margin, retained) => findDrawingMarker(atMargin(margin), [ball], point => point, zoom, undefined, retained);
    assert.equal(find(7), ball);
    assert.equal(find(9), undefined);
    assert.equal(find(9, ball.id), ball);
    assert.equal(find(15, ball.id), ball);
    assert.equal(find(17, ball.id), undefined);
  }
});

test('the capture radius follows the visible symbol in the enlarged throw-in view', () => {
  const zoom = 3;
  const symbolScale = 1.12 / zoom;
  const find = (screenDistance, retained) => findDrawingMarker(
    { x: screenDistance / zoom, y: 0 }, [ball], point => point, zoom, undefined, retained, symbolScale,
  );
  assert.equal(find(18), ball);
  assert.equal(find(21), undefined);
  assert.equal(find(26, ball.id), ball);
  assert.equal(find(28, ball.id), undefined);
});

test('a retained target wins over a closer visible marker until its exit threshold', () => {
  const find = (x, retained, markers = [role, ball]) =>
    findDrawingMarker({ x, y: 0 }, markers, point => point, 1, undefined, retained);
  assert.equal(find(23), role);
  assert.equal(find(25, ball.id), ball);
  assert.equal(find(27, ball.id), role);
  assert.equal(find(25, ball.id, [role]), role, 'a hidden marker cannot be retained');
  assert.deepEqual(bindDrawingPoints([
    { marker: ball, position: ball.position },
    { marker: role, position: role.position },
  ], false), {
    points: [ball.position, role.position],
    snappedStartRef: ball.id,
    snappedEndRef: role.id,
    linkedRoleId: undefined,
  });
});

test('haptic feedback pulses once per new touch or pen target and silently skips other events', () => {
  const device = { calls: [], vibrate(duration) { this.calls.push(duration); return true; } };
  snapHaptic(true, 'touch', undefined, ball.id, device);
  snapHaptic(true, 'touch', ball.id, ball.id, device);
  snapHaptic(true, 'touch', ball.id, undefined, device);
  snapHaptic(true, 'mouse', ball.id, role.id, device);
  snapHaptic(false, 'touch', ball.id, role.id, device);
  snapHaptic(true, 'pen', ball.id, role.id, device);
  assert.deepEqual(device.calls, [10, 10]);
  assert.doesNotThrow(() => snapHaptic(true, 'touch', undefined, ball.id, {}));
  assert.doesNotThrow(() => snapHaptic(true, 'touch', undefined, ball.id, {
    vibrate() { throw new Error('disabled by browser'); },
  }));
});
