import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { buildPitchGeometry } from '../src/utils/pitchGeometry.ts';

// Run against the Vite development server with the synthetic editor fixture.
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5173';
const channel = process.env.SETPIECE_EDITOR_TEST_BROWSER;

test('an arrow preview and its endpoint grip follow the pointer in the same event', async () => {
  const browser = await chromium.launch({ channel });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('setpiece-tour-v2', 'true');
      localStorage.setItem('setpiece-dismissed-tips', JSON.stringify(['select', 'pass_line']));
    });
    await page.goto(new URL('/tests/editor-audit.html', baseUrl).href, { waitUntil: 'networkidle' });
    const content = page.locator('.konvajs-content').first();
    await content.waitFor();
    const box = await content.boundingBox();
    assert.ok(box);
    const pad = box.width < 600 ? 10 : box.width < 900 ? 14 : 24;
    const pitch = buildPitchGeometry({ width: box.width, height: box.height, pad, orientation: 'half' });
    const at = (x, y) => pitch.percentToPixel({ x, y });
    const start = at(25, 24);
    const end = at(40, 60);
    const next = at(69, 74);

    const move = (point, steps = 1) => page.mouse.move(box.x + point.x, box.y + point.y, { steps });
    const dispatchMove = ({ point, arrowId }) => {
      const stage = window.Konva.stages[0];
      const findArrow = arrowId
        ? () => stage.findOne(node => node.id() === `annotation-${arrowId}`)?.findOne('Arrow')
        : () => stage.findOne(node => node.getClassName() === 'Arrow' && node.opacity() === 0.6 && node.isVisible());
      const bounds = stage.content.getBoundingClientRect();
      const before = findArrow().points().slice(-2);
      stage.content.dispatchEvent(new MouseEvent('mousemove', {
        clientX: bounds.left + point.x, clientY: bounds.top + point.y, bubbles: true, buttons: 1,
      }));
      return { before, after: findArrow().points().slice(-2) };
    };
    const assertAt = ({ before, after }, point) => {
      assert.notDeepEqual(after, before, 'the line must move before the next animation frame');
      assert.ok(Math.hypot(after[0] - point.x, after[1] - point.y) < 2, JSON.stringify({ after, point }));
    };

    await page.locator('[aria-label="Taktikfeld"]').focus();
    await page.keyboard.press('l');
    await move(start);
    await page.mouse.down();
    await move(end, 6);
    assertAt(await page.evaluate(dispatchMove, { point: next }), next);
    await move(end);
    await page.mouse.up();

    const audit = page.locator('details pre');
    await page.locator('details summary').filter({ hasText: 'Lokaler Audit' }).click();
    const readBoard = async () => JSON.parse(await audit.textContent());
    const board = await readBoard();
    const arrow = board.annotations.at(-1);
    assert.equal(arrow.type, 'pass_line');
    assert.equal(board.selected, arrow.id);
    await page.locator('details summary').filter({ hasText: 'Lokaler Audit' }).click();

    await move(end);
    await page.mouse.down();
    await move(at(48, 68), 4);
    assertAt(await page.evaluate(dispatchMove, { point: next, arrowId: arrow.id }), next);
    await move(next);
    await page.mouse.up();

    const saved = (await readBoard()).annotations.find(annotation => annotation.id === arrow.id);
    const position = pitch.percentToPixel(saved.points.at(-1));
    assert.ok(Math.hypot(position.x - next.x, position.y - next.y) < 2, JSON.stringify({ position, next }));
  } finally {
    await browser.close();
  }
});
