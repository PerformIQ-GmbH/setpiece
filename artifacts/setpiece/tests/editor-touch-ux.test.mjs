import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { chromium, webkit } from '@playwright/test';
import { buildPitchGeometry, editorPitchPadding } from '../src/utils/pitchGeometry.ts';

// Real SetPieceEditor route with fictional API responses only. Browser emulation
// checks layout and event handling; it does not certify physical haptics.
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5189';
const channel = process.env.SETPIECE_EDITOR_TEST_BROWSER;
const engine = process.env.SETPIECE_EDITOR_TEST_ENGINE === 'webkit' ? webkit : chromium;
const screenshotDir = process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS;
const teamPath = '/teams/touch-fixture';
const piecePath = `${teamPath}/set-pieces/throw-fixture`;
const ballPosition = { x: 3, y: 16 };
const receiverPosition = { x: 23, y: 22 };

const piece = {
  id: 'throw-fixture', teamId: 'touch-fixture', title: 'Fiktiver Einwurf', category: 'attacking_throw_in',
  status: 'draft', description: 'Fiktiver Regressionstest.', coachingNotes: '', media: [],
  roles: [{ id: 'role-thrower', name: 'Einwerfer', startPosition: { x: 1, y: 22 } },
    { id: 'role-target', name: 'Anspielstation', startPosition: receiverPosition }],
  assignments: [{ roleId: 'role-thrower', playerId: 'fixture-7' }, { roleId: 'role-target', playerId: 'fixture-6' }],
  boardData: { schemaVersion: 2, annotations: [], entities: [],
    variants: [
      { id: 'variant-one', name: 'Kurz', recognitionCue: '', teamSignal: '', roleTasks: {},
        annotations: [], entities: [{ id: 'ball-short', type: 'ball', position: ballPosition }],
        steps: [{ id: 'step-one', label: 'Einwurf', sortOrder: 0 }, { id: 'step-two', label: 'Anschluss', sortOrder: 1 }],
        stepPositions: { 'step-one': { 'role-target': receiverPosition }, 'step-two': { 'role-target': { x: 29, y: 27 } } }, entityStepPositions: {} },
      { id: 'variant-two', name: 'Lang', recognitionCue: '', teamSignal: '', roleTasks: {},
        annotations: [], entities: [{ id: 'ball-long', type: 'ball', position: { x: 95, y: 77 } }],
        steps: [{ id: 'step-three', label: 'Einwurf lang', sortOrder: 0 }],
        stepPositions: { 'step-three': { 'role-thrower': { x: 97, y: 81 }, 'role-target': { x: 82, y: 70 } } }, entityStepPositions: {} },
    ],
    activeVariantId: 'variant-one', defaultVariantId: 'variant-one', requiredVariantIds: ['variant-one'] },
};

async function launch(width, height, mobile) {
  assert.match(baseUrl, /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/);
  const browser = await engine.launch(engine === chromium ? { channel } : {});
  const context = await browser.newContext({ viewport: { width, height }, locale: 'de-CH', isMobile: mobile, hasTouch: mobile,
    reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  const writes = [];
  const assigned = [];
  await page.addInitScript(supportsVibration => {
    localStorage.setItem('setpiece-tour-v2', 'true');
    localStorage.setItem('setpiece-dismissed-tips', JSON.stringify(['select', 'pass_line']));
    window.__vibrations = [];
    if (supportsVibration) Object.defineProperty(navigator, 'vibrate', {
      configurable: true, value: duration => { window.__vibrations.push(duration); return true; },
    });
  }, engine === chromium);
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/user') return route.fulfill({ json: { user: { id: 'fixture-user', firstName: 'Alex', email: 'alex@example.invalid' } } });
    if (url.pathname === '/api/admin/status') return route.fulfill({ json: { isPlatformAdmin: false } });
    if (url.pathname === `/api${teamPath}`) return route.fulfill({ json: { id: 'touch-fixture', name: 'Fiktivteam', tier: 'team' } });
    if (url.pathname === `/api${teamPath}/players`) return route.fulfill({ json: [
      { id: 'fixture-7', firstName: 'Robin', lastName: 'Test', shirtNumber: 7 },
      { id: 'fixture-6', firstName: 'Kim', lastName: 'Muster', shirtNumber: 6 },
      { id: 'fixture-9', firstName: 'Luca', lastName: 'Frei', shirtNumber: 9 },
    ] });
    if (url.pathname === `/api${piecePath}/role-suggestions`) return route.fulfill({ json: { roles: [] } });
    if (url.pathname === `/api${piecePath}`) {
      if (route.request().method() !== 'GET') writes.push({ method: route.request().method(), body: route.request().postDataJSON() });
      return route.fulfill({ json: piece });
    }
    if (url.pathname === `/api${piecePath}/assignments`) {
      const { roleId, playerId } = route.request().postDataJSON();
      assigned.push([roleId, playerId]);
      return route.fulfill({ json: {} });
    }
    if (url.pathname.startsWith(`/api${piecePath}/roles`)) return route.fulfill({ json: {} });
    return route.fulfill({ status: 404, json: { error: 'fixture route not found' } });
  });
  await page.goto(new URL(`${piecePath}/editor`, baseUrl).href, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-pitch-container]').waitFor();
  await page.waitForFunction(() => window.Konva?.stages[0]?.scaleX() > 1);
  return { browser, context, page, writes, assigned };
}

function noOverflow(page, width) {
  return page.evaluate(width => document.documentElement.scrollWidth <= width + 1 &&
    [...document.querySelectorAll('[data-pitch-container], [data-tutorial="mobile-tools"]')]
      .every(node => node.getBoundingClientRect().right <= width + 1), width);
}

function stageView(page) {
  return page.evaluate(() => {
    const stage = window.Konva.stages[0];
    const { left, top } = stage.getContent().getBoundingClientRect();
    return { left, top, width: stage.width(), height: stage.height(), x: stage.x(), y: stage.y(), scale: stage.scaleX() };
  });
}

async function screenPoints(page) {
  const { left, top, width, height, x, y, scale } = await stageView(page);
  const geometry = buildPitchGeometry({ width, height, pad: editorPitchPadding(width) });
  const screen = point => {
    const pixel = geometry.percentToPixel(point);
    return { x: Math.round(left + x + pixel.x * scale), y: Math.round(top + y + pixel.y * scale) };
  };
  return { ball: screen(ballPosition), receiver: screen(receiverPosition) };
}

// Playwright clicks scroll controls into view. Check visibility before clicking
// to catch both overflowing pages and controls clipped by inner toolbars.
async function visibleWithoutScrolling(locator) {
  await locator.waitFor();
  const fraction = await locator.evaluate(node => new Promise(resolve => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect();
      resolve(entry.intersectionRatio);
    });
    observer.observe(node);
  }));
  assert.ok(fraction > 0.95, `${locator} soll ohne Scrollen sichtbar sein (${fraction})`);
}

function nextSave(page, arrowCount = 1) {
  return page.waitForRequest(request => request.method() === 'PATCH' &&
    new URL(request.url()).pathname === `/api${piecePath}` &&
    request.postDataJSON()?.boardData?.variants?.find(variant => variant.id === 'variant-one')?.annotations.length === arrowCount,
  { timeout: 15_000 });
}

function savedArrows(request) {
  return request.postDataJSON().boardData.variants.find(variant => variant.id === 'variant-one').annotations;
}

test('Einwurfeditor bleibt auf Touch- und Desktopansichten bedienbar', async () => {
  for (const config of [{ width: 390, height: 844, mobile: true }, { width: 820, height: 1000, mobile: true }, { width: 1366, height: 900, mobile: false }]) {
    const { browser, page, writes } = await launch(config.width, config.height, config.mobile);
    try {
      assert.equal(await page.locator('[data-pitch-container]').getAttribute('data-editor-camera'), 'zone');
      assert.ok(await noOverflow(page, config.width), `kein horizontaler Überlauf bei ${config.width}px`);
      const camera = page.getByRole('group', { name: 'Spielfeldansicht' });
      const canvas = page.locator('[data-pitch-container] .konvajs-content').first();
      const leftView = await stageView(page);
      const zoneImage = await canvas.screenshot();
      await camera.getByRole('button', { name: 'Ganzes Feld' }).click();
      assert.equal(await page.locator('[data-pitch-container]').getAttribute('data-editor-camera'), 'full');
      const fullImage = await canvas.screenshot();
      assert.notDeepEqual(fullImage, zoneImage, 'Einwurfzone und Ganzes Feld müssen die Pitchdarstellung ändern');
      await camera.getByRole('button', { name: 'Einwurfzone' }).click();
      assert.equal(await page.locator('[data-pitch-container]').getAttribute('data-editor-camera'), 'zone');
      assert.deepEqual(writes, [], 'Ansichtsauswahl wird nicht gespeichert');
      await page.getByRole('button', { name: /Lang/ }).click();
      const phases = page.getByRole('group', { name: 'Phasen' });
      await phases.getByRole('button', { name: /Einwurf lang/ }).waitFor();
      assert.ok((await stageView(page)).x < leftView.x, 'die Zone wechselt zum Ball an der rechten Seite');
      await page.getByRole('button', { name: /Kurz/ }).click();
      await phases.getByRole('button', { name: /Einwurf/ }).waitFor();
      await phases.getByRole('button', { name: /Anschluss/ }).waitFor();
      const sameVariantView = await stageView(page);
      await phases.getByRole('button', { name: /Anschluss/ }).click();
      assert.deepEqual(await stageView(page), sameVariantView, 'die Phase lässt den Bildausschnitt stehen');
      await phases.getByRole('button', { name: /Einwurf/ }).click();

      await page.getByRole('button', { name: 'Vorschau', exact: true }).click();
      await page.waitForFunction(() => window.Konva?.stages[0]?.scaleX() === 1);
      await page.keyboard.press('Escape');
      await canvas.waitFor();
      assert.deepEqual(await stageView(page), sameVariantView, 'Vorschau kehrt zur bisherigen Editorzone zurück');

      if (config.mobile) {
        const tools = page.locator('[data-tutorial="mobile-tools"]');
        for (const label of ['Auswahl', 'Spieler', 'Lauf', 'Pass', 'Mehr']) await tools.getByRole('button', { name: label }).waitFor();
        await tools.getByRole('button', { name: 'Mehr' }).click();
        const haptics = page.getByRole('button', { name: 'Haptik' });
        if (engine === chromium) {
          await haptics.click();
          assert.equal(await haptics.getAttribute('aria-pressed'), 'false');
          await haptics.click();
          assert.equal(await haptics.getAttribute('aria-pressed'), 'true');
        } else {
          assert.equal(await haptics.count(), 0, 'WebKit bietet den Schalter ohne Vibrations-API nicht an');
        }
        await page.keyboard.press('Escape');
        await page.getByRole('dialog', { name: 'Werkzeuge' }).waitFor({ state: 'hidden' });
        if (config.width === 390) {
          await page.setViewportSize({ width: 844, height: 390 });
          await page.waitForFunction(() => window.Konva?.stages[0]?.width() > 500);
          await page.waitForFunction(() => window.Konva.stages[0].height() >= 170);
          assert.ok(await noOverflow(page, 844), 'Einwurfzone bleibt bei Querformat sichtbar');
          assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= 391), 'kein vertikaler Überlauf im Querformat');
          for (const name of ['Pass', 'Lauf', 'Rückgängig', 'Rollen', 'Vorschau']) {
            await visibleWithoutScrolling(page.getByRole('button', { name, exact: true }));
          }
        }
      } else {
        await page.getByLabel('Taktikfeld').focus();
        await page.keyboard.press('l');
        const { ball, receiver } = await screenPoints(page);
        const save = nextSave(page);
        await page.mouse.move(ball.x, ball.y);
        await page.mouse.down();
        await page.mouse.move(receiver.x, receiver.y, { steps: 8 });
        await page.mouse.up();
        assert.equal(savedArrows(await save)[0].snappedEndRef, 'role-target');
        assert.deepEqual(await page.evaluate(() => window.__vibrations), []);
        if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'setpiece-editor-desktop.png'), fullPage: true });
        await page.setViewportSize({ width: 1024, height: 720 });
        await page.waitForFunction(() => window.Konva.stages[0].width() < 700);
        assert.ok(await page.evaluate(() => {
          const header = document.querySelector('header[data-tutorial="header"]');
          const title = header.querySelector('h1').getBoundingClientRect();
          const actions = header.lastElementChild.getBoundingClientRect();
          return title.width > 60 && title.right <= actions.left && actions.right <= innerWidth;
        }), 'Titel und Speicherstatus bleiben auch am kleinen Desktop getrennt');
      }
    } finally { await browser.close(); }
  }
});

for (const [width, height] of [[390, 844], [820, 1000]]) {
  test(`Pass-Magnet mit Touch bei ${width}px`, async () => {
    const { browser, context, page } = await launch(width, height, true);
    const touch = engine === chromium ? await context.newCDPSession(page) : null;
    const sendTouch = (type, point) => touch.send('Input.dispatchTouchEvent', {
      type, touchPoints: point ? [{ ...point, id: 1 }] : [],
    });
    const pulses = () => page.evaluate(() => window.__vibrations);
    const tools = page.locator('[data-tutorial="mobile-tools"]');
    const undo = page.getByRole('button', { name: 'Rückgängig', exact: true });
    const status = page.locator('[data-editor-snap-status]');
    try {
      await tools.getByRole('button', { name: 'Pass', exact: true }).click();
      const { ball, receiver } = await screenPoints(page);
      const firstSave = nextSave(page);
      if (touch) {
        await sendTouch('touchStart', ball);
        await sendTouch('touchMove', { x: (ball.x + receiver.x) / 2, y: (ball.y + receiver.y) / 2 });
        assert.deepEqual(await pulses(), [], 'der Ausgangspunkt vibriert nicht');
        await sendTouch('touchMove', receiver);
        assert.match(await status.innerText(), /Mit Anspielstation verknüpft/);
        await sendTouch('touchMove', { x: receiver.x + 4, y: receiver.y });
        assert.match(await status.innerText(), /Mit Anspielstation verknüpft/);
        assert.deepEqual(await pulses(), [10], 'das Einrasten vibriert genau einmal');
        await sendTouch('touchEnd');
      } else {
        await page.touchscreen.tap(ball.x, ball.y);
        await page.touchscreen.tap(receiver.x, receiver.y);
      }
      const [first] = savedArrows(await firstSave);
      assert.equal(first.snappedStartRef, 'ball-short');
      assert.equal(first.snappedEndRef, 'role-target');
      assert.deepEqual(await pulses(), touch ? [10] : []);

      const undoSave = nextSave(page, 0);
      await undo.click();
      assert.deepEqual(savedArrows(await undoSave), [], 'Rückgängig nimmt den Pass samt Bindung zurück');

      if (touch) {
        await tools.getByRole('button', { name: 'Mehr' }).click();
        await page.getByRole('button', { name: 'Haptik' }).click();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog', { name: 'Werkzeuge' }).waitFor({ state: 'hidden' });
      }
      await tools.getByRole('button', { name: 'Pass', exact: true }).click();
      const secondSave = nextSave(page);
      await page.touchscreen.tap(receiver.x, receiver.y);
      await page.touchscreen.tap(ball.x, ball.y);
      const [second] = savedArrows(await secondSave);
      assert.equal(second.snappedStartRef, 'role-target');
      assert.equal(second.snappedEndRef, 'ball-short');
      assert.deepEqual(await pulses(), touch ? [10] : [], 'Magnet funktioniert auch bei ausgeschalteter oder fehlender Haptik');
    } finally {
      await browser.close();
    }
  });
}

for (const [width, height, mobile] of [[390, 844, true], [820, 1000, true], [1366, 900, false]]) {
  test(`Einwurf bearbeiten, abspielen und in neuer Phase weiterzeichnen bei ${width}px`, async () => {
    const { browser, context, page } = await launch(width, height, mobile);
    page.setDefaultTimeout(6_000);
    const button = name => page.getByRole('button', { name, exact: true });
    const tools = page.locator('[data-tutorial="mobile-tools"]');
    const drawer = page.getByRole('dialog', { name: 'Werkzeuge' });
    const phases = page.getByRole('group', { name: 'Phasen' });
    const undo = mobile ? button('Rückgängig') : page.getByTitle(/^Rückgängig/);
    const pass = mobile ? tools.getByRole('button', { name: 'Pass' }) : button('Pass (L)');
    const tap = point => mobile ? page.touchscreen.tap(point.x, point.y) : page.mouse.click(point.x, point.y);
    const draw = async (from, to) => {
      await pass.click();
      await tap(from);
      await tap(to);
    };

    try {
      // A deliberate mirror changes the throw-in camera. Undo and redo must
      // refocus it too, without relying on a second click on Einwurfzone.
      const before = await stageView(page);
      if (mobile) {
        await button('Mehr').click();
        await button('Spiegeln').click();
        await drawer.waitFor({ state: 'hidden' });
      } else {
        await visibleWithoutScrolling(undo);
        await visibleWithoutScrolling(page.getByTitle(/^Wiederholen/));
        await page.getByTitle(/spiegeln/i).click();
      }
      const mirrored = await stageView(page);
      assert.ok(mirrored.x < before.x - 50, 'die Kamera wechselt mit dem Ball zur rechten Seitenlinie');
      await undo.click();
      assert.deepEqual(await stageView(page), before, 'Rückgängig zeigt wieder die linke Seitenlinie');
      if (!mobile) {
        await page.getByTitle(/^Wiederholen/).click();
        assert.deepEqual(await stageView(page), mirrored);
        await undo.click();
      }
      const { ball, receiver } = await screenPoints(page);

      // The ball has a visible radius of about 11 CSS px. A near miss must
      // leave the board clean, while the same tool must erase a direct hit.
      if (mobile) {
        await button('Mehr').click();
        await button('Erweiterte Werkzeuge').click();
        await drawer.getByRole('button', { name: /Radierer/ }).click();
        await drawer.waitFor({ state: 'hidden' });
      } else {
        await page.getByLabel('Taktikfeld').focus();
        await page.keyboard.press('e');
      }
      await tap({ ...ball, x: ball.x + 40 });
      assert.ok(await undo.isDisabled(), 'Radierer neben dem Ball darf nichts löschen');
      await tap(ball);
      assert.ok(await undo.isEnabled(), 'Radierer auf dem Ball muss ihn löschen');
      await undo.click();

      // Exercise a real short drag in Chromium. WebKit uses a mouse drag
      // here because Playwright's touchscreen exposes taps only.
      await pass.click();
      if (mobile && engine === chromium) {
        const cdp = await context.newCDPSession(page);
        for (const [type, dx] of [['touchStart', 0], ['touchMove', 20], ['touchEnd', null]]) {
          await cdp.send('Input.dispatchTouchEvent', {
            type, touchPoints: dx === null ? [] : [{ ...ball, x: ball.x + dx, id: 1 }],
          });
        }
        await cdp.detach();
      } else {
        await page.mouse.move(ball.x, ball.y);
        await page.mouse.down();
        await page.mouse.move(ball.x + 20, ball.y);
        await page.mouse.up();
      }
      assert.ok(await undo.isDisabled(), 'der Magnet darf keinen Pass vom Ball zum selben Ball speichern');

      // Convert a pass starting at #6 into a run. Check actual player motion
      // on the stage in addition to the linkedRoleId in the saved payload.
      await draw(receiver, { x: receiver.x + 100, y: receiver.y + 70 });
      const convert = page.getByTitle('In Lauf umwandeln', { exact: true });
      await convert.click();
      await (mobile ? button('Abspielen') : page.getByTitle('Phase 1 abspielen')).click();
      await page.waitForFunction(start => {
        const number = window.Konva.stages[0].find('Text').find(node => node.text() === '6');
        return number?.getParent().getAbsolutePosition().x > start + 20;
      }, receiver.x - before.left);
      await (mobile ? button('Pausieren') : page.getByTitle('Pausieren', { exact: true })).click();
      await draw(ball, receiver);
      await convert.waitFor();

      // Both the mini bar and keyboard must release the previous selection.
      await phases.getByRole('button', { name: /Anschluss/ }).click();
      await convert.waitFor({ state: 'hidden' });
      await page.getByLabel('Taktikfeld').focus();
      await page.keyboard.press('Delete');
      await button('Phase hinzufügen').click();
      const active = phases.locator('[aria-current="step"]');
      assert.match(await active.innerText(), /Phase 3/);
      await visibleWithoutScrolling(active);
      if (mobile) {
        await button('Phase bearbeiten').click();
        await button('Nach vorne').click();
        assert.ok(await button('Nach hinten').isEnabled(), 'die neue Phase kann wieder nach hinten verschoben werden');
        await button('Nach hinten').click();
        assert.ok(await button('Nach hinten').isDisabled());
        await page.getByLabel('Phasenname').fill('Abschluss');
        await button('Speichern').click();
        await active.filter({ hasText: 'Abschluss' }).waitFor();
      }

      await draw(ball, { x: ball.x + 110, y: ball.y + 155 });
      const request = await nextSave(page, 3);
      const variant = request.postDataJSON().boardData.variants.find(item => item.id === 'variant-one');
      const [run, firstPass, lastPass] = variant.annotations;
      assert.equal(run.type, 'run_path');
      assert.equal(run.linkedRoleId, 'role-target');
      assert.equal(firstPass.stepId, 'step-one');
      assert.equal(firstPass.snappedStartRef, 'ball-short');
      assert.equal(firstPass.snappedEndRef, 'role-target');
      assert.equal(lastPass.stepId, variant.steps[2].id);
      assert.equal(variant.steps[2].label, mobile ? 'Abschluss' : 'Phase 3');

      if (mobile) await button('Phase bearbeiten').click();
      await button('Phase löschen').click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Löschen', exact: true }).click();
      await active.filter({ hasText: 'Anschluss' }).waitFor();
      assert.equal(await phases.getByRole('button', { name: /Abschluss|Phase 3/ }).count(), 0);
    } finally {
      await browser.close();
    }
  });
}

for (const { width, height, mobile } of [{ width: 390, height: 844, mobile: true }, { width: 820, height: 1180, mobile: true }, { width: 1366, height: 900, mobile: false }]) {
  test(`Spieler in der Rollenliste auswählen bei ${width}px`, async () => {
    const { browser, page, assigned } = await launch(width, height, mobile);
    page.setDefaultTimeout(8_000);
    const press = locator => mobile ? locator.tap() : locator.click();
    try {
      if (mobile) await press(page.getByRole('button', { name: 'Rollen', exact: true }));
      await press(page.getByText('#6 Kim Muster', { exact: true }));
      await press(page.getByRole('button', { name: /Luca Frei/ }));
      await page.waitForTimeout(300);
      assert.deepEqual(assigned, [['role-target', 'fixture-9']]);
    } finally {
      await browser.close();
    }
  });
}
