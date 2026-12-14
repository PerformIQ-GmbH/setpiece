import test from 'node:test';
import assert from 'node:assert/strict';
import { bindDrawingPoints, findDrawingMarker } from '../../artifacts/setpiece/src/components/editor/editorInteraction.ts';
import { snapHaptic } from '../../artifacts/setpiece/src/components/editor/editorHaptics.ts';

const ball = { id: 'test-ball', type: 'ball', position: { x: 0, y: 0 } };
const role = { id: 'test-role', type: 'role', position: { x: 24, y: 0 } };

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
