import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, openApp, team } from './app-page.mjs';
import { buildPitchGeometry, editorPitchPadding } from '../src/utils/pitchGeometry.ts';

// Ecken und Freistösse im echten Editor mit erfundenen Daten.
let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const target = { x: 42, y: 22 };
const pieces = {
  'Ecke links': { category: 'offensive_corner_left', ball: { x: 2, y: 2 }, taker: { x: 0, y: 1 }, minScale: 1.3 },
  'Ecke rechts': { category: 'offensive_corner_right', ball: { x: 98, y: 2 }, taker: { x: 100, y: 1 }, minScale: 1.3 },
  Freistoss: { category: 'direct_free_kick_left', ball: { x: 25, y: 45 }, taker: { x: 20, y: 50 }, minScale: 1.5 },
};
const screens = {
  hoch: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  quer: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
  Computer: { viewport: { width: 1100, height: 720 } },
};

async function editor({ category, ball, taker }, screen) {
  const variant = (id, name, position) => ({ id, name, recognitionCue: '', teamSignal: '', roleTasks: {}, annotations: [],
    entities: [{ id: `ball-${id}`, type: 'ball', position }],
    steps: [{ id: `s-${id}`, label: `Phase ${name}`, sortOrder: 0 }], stepPositions: {}, entityStepPositions: {} });
  const piece = {
    id: 'sp', teamId: 'fixture', title: 'Fiktiver Standard', category, status: 'draft', versionNumber: 1, media: [],
    roles: [{ id: 'taker', name: 'Schütze', startPosition: taker }, { id: 'target', name: 'Ziel', startPosition: target }],
    assignments: [],
    boardData: { schemaVersion: 2, activeVariantId: 'a', defaultVariantId: 'a', requiredVariantIds: ['a'],
      variants: [variant('a', 'Kurz', ball), variant('b', 'Gegenseite', { x: 100 - ball.x, y: ball.y })] },
  };
  const app = await openApp(browser, `${team}/set-pieces/sp/editor`, body => ({
    'GET ': () => ({ json: { id: 'fixture', name: 'Fiktivteam', tier: 'team', role: 'head_coach' } }),
    'GET /players': () => ({ json: [] }),
    'POST /set-pieces/sp/role-suggestions': () => ({ json: { roles: [] } }),
    'GET /set-pieces/sp': () => ({ json: piece }),
    'PATCH /set-pieces/sp': () => { Object.assign(piece, body, { versionNumber: piece.versionNumber + 1 }); return { json: piece }; },
  }), screen);
  await app.page.waitForFunction(() => window.Konva?.stages[0]?.width() > 0);
  await app.page.getByRole('button', { name: /Kurz/ }).first().waitFor();
  return { ...app, piece };
}

async function stageView(page) {
  return page.evaluate(() => {
    const stage = window.Konva.stages[0];
    const { left, top } = stage.getContent().getBoundingClientRect();
    return { left, top, width: stage.width(), height: stage.height(), x: stage.x(), y: stage.y(), scale: stage.scaleX() };
  });
}

async function toScreen(page, point) {
  const { left, top, width, height, x, y, scale } = await stageView(page);
  const pixel = buildPitchGeometry({ width, height, pad: editorPitchPadding(width, 'half'), orientation: 'half' }).percentToPixel(point);
  return { x: left + x + pixel.x * scale, y: top + y + pixel.y * scale };
}

async function drag(page, from, to) {
  const [start, end] = [await toScreen(page, from), await toScreen(page, to)];
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
}

const saved = (piece, id = 'a') => piece.boardData.variants.find(variant => variant.id === id);
async function until(check, message) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.fail(message);
}

describe('Torzone für Ecken und Freistösse', { concurrency: 3 }, () => {
  for (const [name, config] of Object.entries(pieces)) {
    for (const orientation of ['hoch', 'quer']) {
      test(`${name} am Handy ${orientation}: sehen, zeichnen, ziehen, Variante wechseln`, async () => {
        const { context, page, state, piece } = await editor(config, screens[orientation]);
        const { width, height } = screens[orientation].viewport;
        const container = page.locator('[data-pitch-container]');
        await page.waitForFunction(() => window.Konva.stages[0].scaleX() > 1);
        const zone = await stageView(page);
        assert.ok(zone.scale > config.minScale, `Zoom ${zone.scale}`);
        const box = await container.boundingBox();
        for (const point of [config.ball, config.taker, target, { x: 50, y: 0 }]) {
          const { x, y } = await toScreen(page, point);
          assert.ok(x >= box.x + 15 && x <= box.x + box.width - 15 && y >= box.y + 12 && y <= box.y + box.height - 8, `${JSON.stringify(point)} ganz sichtbar`);
        }
        assert.ok(await page.evaluate(([w, h]) => document.documentElement.scrollWidth <= w + 1 && document.documentElement.scrollHeight <= h + 1, [width, height]));

        const camera = page.getByRole('group', { name: 'Spielfeldansicht' });
        await camera.getByRole('button', { name: 'Ganzes Feld' }).click();
        await page.waitForFunction(() => window.Konva.stages[0].scaleX() === 1);
        await camera.getByRole('button', { name: 'Torzone' }).click();
        await page.waitForFunction(() => window.Konva.stages[0].scaleX() > 1);
        assert.deepEqual(await stageView(page), zone);
        assert.deepEqual(state.writes.filter(write => write.method === 'PATCH'), [], 'die Ansicht wird nicht gespeichert');

        await page.locator('[data-tutorial="mobile-tools"]').getByRole('button', { name: 'Pass', exact: true }).click();
        await drag(page, config.ball, target);
        await until(() => saved(piece).annotations.length === 1, 'der Pass wird gespeichert');
        assert.equal(saved(piece).annotations[0].snappedEndRef, 'target');
        assert.deepEqual(await stageView(page), zone, 'Zeichnen verschiebt die Ansicht nicht');

        await page.locator('[data-tutorial="mobile-tools"]').getByRole('button', { name: 'Auswahl', exact: true }).click();
        const moved = { x: 60, y: 35 };
        await drag(page, target, moved);
        await until(() => (saved(piece).stepPositions['s-a']?.target ?? target).x !== target.x, 'die neue Position wird gespeichert');
        const position = saved(piece).stepPositions['s-a'].target;
        assert.ok(Math.hypot(position.x - moved.x, position.y - moved.y) < 2.5, JSON.stringify(position));

        await page.getByRole('button', { name: /Gegenseite/ }).first().click();
        if (orientation === 'hoch') await page.waitForFunction(x => window.Konva.stages[0].x() !== x, zone.x);
        const other = await toScreen(page, { x: 100 - config.ball.x, y: config.ball.y });
        assert.ok(other.x >= box.x + 15 && other.x <= box.x + box.width - 15, 'der Ball der anderen Variante ist sichtbar');
        assert.deepEqual(state.pageErrors, []);
        await context.close();
      });
    }
  }

  test('Computer: Werkzeugleiste steht neben dem Feld, ohne Torzone', async () => {
    const { context, page } = await editor(pieces['Ecke links'], screens.Computer);
    const pitch = await page.locator('[data-pitch-container]').boundingBox();
    const tools = await page.getByRole('button', { name: 'Auswählen / verschieben (V)' }).boundingBox();
    assert.ok(tools.x + tools.width <= pitch.x, JSON.stringify({ tools, pitch }));
    assert.equal(await page.getByRole('button', { name: 'Torzone' }).count(), 0);
    assert.equal((await stageView(page)).scale, 1);
    await context.close();
  });

  for (const orientation of ['hoch', 'quer']) {
    test(`Video vom Handy ${orientation} zeigt nur das Feld`, async () => {
      const { context, page, state } = await editor(pieces['Ecke links'], screens[orientation]);
      await page.evaluate(() => {
        navigator.canShare = undefined;
        const create = URL.createObjectURL;
        URL.createObjectURL = blob => { if (blob.type.startsWith('video/')) window.recorded = blob; return create.call(URL, blob); };
      });
      await page.getByRole('button', { name: 'Weitere Editoraktionen' }).click();
      await page.getByRole('button', { name: /Video/ }).filter({ hasNotText: /szenen/i }).first().click();
      await page.waitForFunction(() => window.recorded, null, { timeout: 30_000 });
      const ratio = await page.evaluate(() => new Promise((resolve, reject) => {
        const video = document.createElement('video');
        video.onloadedmetadata = () => resolve(video.videoWidth / video.videoHeight);
        video.onerror = () => reject(new Error('Video nicht lesbar'));
        video.src = URL.createObjectURL(window.recorded);
      }));
      assert.ok(Math.abs(ratio - 68 / 52.5) < 0.03, `Seitenverhältnis ${ratio}`);
      assert.deepEqual(state.pageErrors, []);
      await context.close();
    });
  }
});
