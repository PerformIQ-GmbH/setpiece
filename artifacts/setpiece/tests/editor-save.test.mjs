import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { chromium, expect } from '@playwright/test';

// Echter Editor mit fiktiver API im Arbeitsspeicher. Sie zählt die Version wie der
// Server hoch und lehnt veraltete Stände mit 409 ab.
// Vite vorher auf 127.0.0.1 starten, siehe editor-audit.README.md.
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5189';
const team = '/teams/fixture';
const editor = id => `${team}/set-pieces/${id}/editor`;
let browser;

before(async () => {
  assert.match(baseUrl, /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/);
  browser = await chromium.launch({ channel: process.env.SETPIECE_EDITOR_TEST_BROWSER });
});
after(() => browser?.close());

const board = teamSignal => ({
  schemaVersion: 2, activeVariantId: 'v', defaultVariantId: 'v', requiredVariantIds: ['v'],
  variants: [{ id: 'v', name: 'Kurz', recognitionCue: '', teamSignal, roleTasks: {}, annotations: [], entities: [],
    steps: [{ id: 's', label: 'Phase 1', sortOrder: 0 }], stepPositions: {}, entityStepPositions: {} }],
});
const piece = (id, title) => ({
  id, teamId: 'fixture', title, category: 'offensive_corner_left', status: 'draft', versionNumber: 1, media: [],
  boardData: board(`Zeichen ${id}`), roles: [{ id: `role-${id}`, name: 'Schütze', startPosition: { x: 2, y: 2 } }], assignments: [],
});
const signal = item => item.boardData.variants[0].teamSignal;

async function open(path, device = { viewport: { width: 1280, height: 900 } }) {
  const server = { pieces: { a: piece('a', 'Ecke Alpha'), b: piece('b', 'Ecke Beta') }, patches: [], user: 'coach', signedIn: true, hold: null, down: false, loseAnswers: false };
  const context = await browser.newContext({ ...device, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'de-CH' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.clock.install();
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) { return key.includes('tour') ? 'true' : get.call(this, key); };
  });
  await page.route('**/api/**', async route => {
    const request = route.request(), method = request.method();
    const pathname = new URL(request.url()).pathname.replace('/api', '');
    const item = server.pieces[pathname.match(/\/set-pieces\/([^/]+)$/)?.[1]];
    if (pathname === '/auth/user') return route.fulfill({ json: { user: server.signedIn ? { id: server.user, firstName: 'Alex', email: 'alex@example.invalid' } : null } });
    if (!server.signedIn) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
    if (pathname === '/admin/status') return route.fulfill({ json: { isPlatformAdmin: false } });
    if (pathname === team) return route.fulfill({ json: { id: 'fixture', name: 'Fiktivteam', tier: 'team', role: 'head_coach' } });
    if (pathname.endsWith('/role-suggestions')) return route.fulfill({ json: { roles: [] } });
    if (pathname === `${team}/players`) return route.fulfill({ json: [{ id: 'p1', teamId: 'fixture', firstName: 'Robin', lastName: 'Muster', shirtNumber: 7, status: 'active', tags: [] }] });
    if (pathname === `${team}/matchdays`) return route.fulfill({ json: [{ id: 'match', teamId: 'fixture', title: 'Runde 1', opponent: 'FC Fiktiv', date: new Date().toISOString() }] });
    if (pathname === `${team}/set-pieces`) return route.fulfill({ json: Object.values(server.pieces) });
    if (item && method === 'PATCH') {
      if (server.down) return route.abort();
      const body = request.postDataJSON();
      server.patches.push({ id: item.id, ...body });
      await server.hold;
      if (body.expectedVersion !== undefined && body.expectedVersion !== item.versionNumber) {
        return route.fulfill({ status: 409, json: { code: 'board_changed', error: 'The set piece was changed elsewhere. Reload it before saving' } });
      }
      if (body.boardData) { item.boardData = body.boardData; item.versionNumber++; }
      if (server.loseAnswers) return route.abort();
      const { roles: _roles, assignments: _assignments, ...row } = item;
      return route.fulfill({ json: row });
    }
    if (item) return route.fulfill({ json: item });
    return route.fulfill({ json: [] });
  });
  await page.goto(new URL(path, baseUrl).href, { waitUntil: 'domcontentloaded' });
  return { context, page, server };
}

const field = page => page.getByLabel('Teamsignal');
const enter = (page, title) => page.getByRole('link', { name: new RegExp(title) }).first().click();
const back = page => page.getByRole('link', { name: 'Zurück zum Playbook' }).click();
async function draw(page, text) {
  if (!await field(page).isVisible()) await page.getByText('Variante bearbeiten').click();
  await field(page).fill(text);
  await field(page).blur();
}
const saved = (item, text) => expect.poll(() => signal(item), { timeout: 8_000 }).toBe(text);
/** Ein anderes Gerät speichert denselben Standard. */
const otherDevice = (item, text) => { item.boardData = board(text); item.versionNumber++; };
const conflict = page => page.getByRole('alertdialog', { name: 'An anderer Stelle geändert' });

// Jeder Ablauf hat einen eigenen Browserkontext und läuft deshalb parallel.
describe('Arbeit im Editor geht nicht verloren', { concurrency: 3 }, () => {
  test('Wiederöffnen zeigt den gespeicherten Stand, Weiterarbeiten behält ihn', async () => {
    const { context, page, server } = await open(`${team}/templates`);
    await enter(page, 'Ecke Alpha');
    await draw(page, 'Eine Hand');
    await saved(server.pieces.a, 'Eine Hand');
    await back(page);
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').click();
    await expect(field(page)).toHaveValue('Eine Hand');
    await page.getByLabel('Gegner erkennen').fill('Erster Pfosten frei');
    await page.getByLabel('Gegner erkennen').blur();
    await expect.poll(() => server.pieces.a.boardData.variants[0].recognitionCue, { timeout: 8_000 }).toBe('Erster Pfosten frei');
    assert.equal(signal(server.pieces.a), 'Eine Hand');
    await context.close();
  });

  test('sofort zurück und wieder öffnen, während das Speichern noch läuft', async () => {
    const { context, page, server } = await open(`${team}/templates`);
    await enter(page, 'Ecke Alpha');
    let release;
    server.hold = new Promise(resolve => { release = resolve; });
    await draw(page, 'Eine Hand');
    await back(page);
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').click();
    await expect(field(page)).toHaveValue('Eine Hand');
    release();
    await saved(server.pieces.a, 'Eine Hand');
    await draw(page, 'Zwei Hände');
    await saved(server.pieces.a, 'Zwei Hände');
    await expect(conflict(page)).toHaveCount(0);
    await context.close();
  });

  test('zwei Geräte: Nachfrage statt stillem Überschreiben, beide Antworten wirken', async () => {
    const { context, page, server } = await open(editor('a'));
    await draw(page, 'Laptop');
    await saved(server.pieces.a, 'Laptop');
    otherDevice(server.pieces.a, 'Tablet');
    await draw(page, 'Laptop zwei');
    await conflict(page).waitFor();
    assert.equal(signal(server.pieces.a), 'Tablet');
    await page.keyboard.press('Escape');
    await expect(conflict(page)).toBeVisible();
    await page.getByRole('button', { name: 'Andere Version laden' }).click();
    await expect(field(page)).toHaveValue('Tablet');
    await draw(page, 'Laptop drei');
    await saved(server.pieces.a, 'Laptop drei');

    otherDevice(server.pieces.a, 'Tablet zwei');
    await draw(page, 'Laptop vier');
    await page.getByRole('button', { name: 'Meine Version behalten' }).click();
    await saved(server.pieces.a, 'Laptop vier');
    await expect(conflict(page)).toHaveCount(0);
    await context.close();
  });

  test('abgelaufene Anmeldung: klare Meldung, Frage vor dem Verlassen, danach gespeichert', async () => {
    const { context, page, server } = await open(editor('a'));
    await page.getByText('Variante bearbeiten').waitFor();
    server.signedIn = false;
    await draw(page, 'Eine Hand');
    await page.getByText('Bitte neu anmelden', { exact: true }).waitFor();
    await back(page);
    await page.getByRole('alertdialog', { name: 'Ohne Speichern verlassen?' }).waitFor();
    await page.getByRole('button', { name: 'Im Editor bleiben' }).click();
    await expect(field(page)).toHaveValue('Eine Hand');
    const prompt = page.waitForEvent('dialog');
    void page.evaluate(() => { location.reload(); }).catch(() => {});
    assert.equal((await prompt).type(), 'beforeunload');
    await (await prompt).dismiss();
    server.signedIn = true;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await saved(server.pieces.a, 'Eine Hand');
    await page.getByText('Änderungen gespeichert', { exact: true }).waitFor();
    await context.close();
  });

  test('am Handy lässt sich die Meldung schliessen, und das Menü fragt vor dem Verlassen', async () => {
    const { context, page, server } = await open(editor('a'), { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await page.getByText('Variante bearbeiten').waitFor();
    server.signedIn = false;
    await draw(page, 'Eine Hand');
    const notice = page.getByRole('listitem').filter({ hasText: 'Bitte neu anmelden' });
    const close = notice.getByRole('button', { name: 'Schliessen' });
    await expect(close).toHaveCSS('opacity', '1');
    const { width, height } = await close.boundingBox();
    assert.ok(width >= 44 && height >= 44, `Schliessen ist nur ${width} × ${height} px gross`);
    await close.tap();
    await expect(notice).toHaveCount(0);

    await page.getByRole('button', { name: 'Weitere Editoraktionen' }).tap();
    await page.getByRole('button', { name: 'Ghost-Ansicht' }).tap();
    await page.getByRole('alertdialog', { name: 'Ohne Speichern verlassen?' }).waitFor();
    await page.getByRole('button', { name: 'Im Editor bleiben' }).tap();
    await expect(field(page)).toHaveValue('Eine Hand');
    await page.getByRole('button', { name: 'Ghost-Ansicht' }).tap();
    await page.getByRole('button', { name: 'Verlassen', exact: true }).tap();
    await page.waitForURL('**/ghost/a');
    await context.close();
  });

  test('trotzdem verlassen: Beim nächsten Öffnen ist die Zeichnung noch da', async () => {
    const { context, page, server } = await open(`${team}/templates`);
    const notice = page.getByText('Letzte Änderungen noch nicht gespeichert', { exact: true });
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').waitFor();
    server.signedIn = false;
    await draw(page, 'Eine Hand');
    await page.goBack();
    await notice.waitFor();
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').click();
    await expect(field(page)).toHaveValue('Eine Hand');
    await page.getByText('Bitte neu anmelden', { exact: true }).waitFor();
    await back(page);
    await page.getByRole('button', { name: 'Verlassen', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${team}/templates$`));
    await notice.waitFor();
    server.signedIn = true;
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').click();
    await expect(field(page)).toHaveValue('Eine Hand');
    await saved(server.pieces.a, 'Eine Hand');
    await page.getByText('Änderungen gespeichert', { exact: true }).waitFor();
    await expect(notice).toHaveCount(0);
    await context.close();
  });

  test('nach über fünf Minuten im Editor verwirft auch die abgelaufene Anmeldung keine Zeichnung', async () => {
    const { context, page, server } = await open(`${team}/templates`);
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').waitFor();
    await page.clock.fastForward('06:00');
    server.signedIn = false;
    await draw(page, 'Eine Hand');
    await page.goBack();
    await page.getByRole('heading', { name: 'Bitte neu anmelden' }).waitFor();
    await expect(page.getByRole('link', { name: 'Anmelden' })).toHaveAttribute('target', '_blank');
    server.signedIn = true;
    await page.getByRole('button', { name: 'Weiter' }).click();
    await enter(page, 'Ecke Alpha');
    await saved(server.pieces.a, 'Eine Hand');
    await context.close();
  });

  test('ohne Netz: Weder eine neue Seite noch der Weg zurück verwirft die Zeichnung', async () => {
    const { context, page, server } = await open(`${team}/templates`);
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').waitFor();
    await context.setOffline(true);
    await draw(page, 'Eine Hand');
    await page.getByRole('link', { name: 'Ghost-Ansicht' }).click();
    await page.getByRole('heading', { name: 'Die Seite konnte nicht geladen werden' }).waitFor();
    await page.getByRole('button', { name: 'Zurück' }).click();
    await page.getByText('Variante bearbeiten').click();
    await expect(field(page)).toHaveValue('Eine Hand');
    await draw(page, 'Zwei Hände');
    await page.getByRole('link', { name: 'Ghost-Ansicht' }).click();
    await page.getByRole('heading', { name: 'Die Seite konnte nicht geladen werden' }).waitFor();
    // Nach fünf Minuten ausserhalb der Trainerseiten ist auch die Anmeldung vergessen.
    await page.clock.fastForward('06:00');
    await page.evaluate(() => { history.go(-2); });
    await page.getByRole('heading', { name: 'Keine Verbindung' }).waitFor();
    await context.setOffline(false);
    await saved(server.pieces.a, 'Zwei Hände');
    await expect(page.getByRole('link', { name: /Ecke Alpha/ }).first()).toBeVisible();
    await context.close();
  });

  test('keine Frage ohne fremde Änderung: verlorene Antwort oder nur eine andere Variante geöffnet', async () => {
    const { context, page, server } = await open(editor('a'));
    await page.getByText('Variante bearbeiten').waitFor();
    server.loseAnswers = true;
    await draw(page, 'Eine Hand');
    await page.getByText('Noch nicht gespeichert', { exact: true }).waitFor();
    assert.equal(signal(server.pieces.a), 'Eine Hand');
    server.loseAnswers = false;
    await draw(page, 'Zwei Hände');
    await saved(server.pieces.a, 'Zwei Hände');
    server.pieces.a.boardData = { ...server.pieces.a.boardData, activeVariantId: 'andere', annotations: [{ id: 'kopie' }] };
    server.pieces.a.versionNumber++;
    await draw(page, 'Drei Hände');
    await saved(server.pieces.a, 'Drei Hände');

    // Auch nicht, wenn man nach der verlorenen Antwort schliessen will und dann doch bleibt.
    server.loseAnswers = true;
    await draw(page, 'Vier Hände');
    await page.getByText('Noch nicht gespeichert', { exact: true }).waitFor();
    server.loseAnswers = false;
    await draw(page, 'Fünf Hände');
    await page.evaluate(() => { window.dispatchEvent(new Event('beforeunload')); });
    await saved(server.pieces.a, 'Fünf Hände');
    await expect(conflict(page)).toHaveCount(0);

    // Hat nach der verlorenen Antwort wirklich jemand anders gespeichert, kommt die Frage.
    server.loseAnswers = true;
    await draw(page, 'Sechs Hände');
    await page.getByText('Noch nicht gespeichert', { exact: true }).waitFor();
    server.loseAnswers = false;
    otherDevice(server.pieces.a, 'Tablet');
    await draw(page, 'Sieben Hände');
    await conflict(page).waitFor();
    assert.equal(signal(server.pieces.a), 'Tablet');
    await context.close();
  });

  test('ein Resultat von der Teamseite bleibt erhalten, auch wenn der Editor offen ist', async () => {
    const { context, page, server } = await open(editor('a'));
    await page.getByText('Variante bearbeiten').waitFor();
    server.pieces.a.boardData = { ...server.pieces.a.boardData, outcomes: [{ id: 'tor', result: 'goal' }] };
    server.pieces.a.versionNumber++;
    await draw(page, 'Eine Hand');
    await saved(server.pieces.a, 'Eine Hand');
    await expect(conflict(page)).toHaveCount(0);
    await draw(page, 'Zwei Hände');
    await saved(server.pieces.a, 'Zwei Hände');
    assert.equal(server.pieces.a.boardData.outcomes?.length, 1);

    otherDevice(server.pieces.a, 'Tablet');
    server.pieces.a.boardData.outcomes = [{ id: 'tor', result: 'goal' }, { id: 'chance', result: 'chance' }];
    await draw(page, 'Drei Hände');
    await page.getByRole('button', { name: 'Meine Version behalten' }).click();
    await saved(server.pieces.a, 'Drei Hände');
    assert.equal(server.pieces.a.boardData.outcomes?.length, 2);
    await context.close();
  });

  test('bleibt eine Antwort aus, blockiert sie nicht jedes weitere Speichern', async () => {
    const { context, page, server } = await open(editor('a'));
    await page.getByText('Variante bearbeiten').waitFor();
    let release;
    server.hold = new Promise(resolve => { release = resolve; });
    await draw(page, 'Eine Hand');
    await expect.poll(() => server.patches.length).toBe(1);
    server.hold = null;
    await page.clock.fastForward('00:31');
    await page.getByText('Noch nicht gespeichert', { exact: true }).waitFor();
    await draw(page, 'Zwei Hände');
    await saved(server.pieces.a, 'Zwei Hände');

    // Auch wenn das Speichern beim Schliessen hängt und die Seite dann doch offen bleibt.
    server.hold = new Promise(() => {});
    const sent = server.patches.length;
    await draw(page, 'Drei Hände');
    await page.evaluate(() => { window.dispatchEvent(new Event('beforeunload')); });
    await expect.poll(() => server.patches.length).toBe(sent + 1);
    server.hold = null;
    await page.clock.fastForward('00:31');
    await draw(page, 'Vier Hände');
    await saved(server.pieces.a, 'Vier Hände');
    release();
    await context.close();
  });

  test('Schliessen ersetzt nie still die Arbeit von jemand anderem', async () => {
    const { context, page, server } = await open(editor('a'));
    page.on('dialog', dialog => dialog.accept());
    await page.getByText('Variante bearbeiten').waitFor();
    server.down = true;
    await draw(page, 'Eine Hand');
    await page.getByText('Noch nicht gespeichert', { exact: true }).waitFor();
    server.down = false;
    otherDevice(server.pieces.a, 'Tablet');
    await draw(page, 'Zwei Hände');
    await page.reload();
    await page.getByText('Variante bearbeiten').waitFor();
    assert.equal(signal(server.pieces.a), 'Tablet');

    // Auch nicht, während ein eigenes Speichern noch läuft.
    server.hold = new Promise(() => {});
    const sent = server.patches.length;
    await draw(page, 'Drei Hände');
    await expect.poll(() => server.patches.length).toBe(sent + 1);
    await draw(page, 'Vier Hände');
    await page.reload();
    await page.getByText('Variante bearbeiten').waitFor();
    assert.ok(server.patches.every(patch => patch.expectedVersion), 'kein Speichern ohne Version');
    await context.close();
  });

  test('meldet sich danach jemand anders an, landet die Zeichnung nicht auf diesem Konto', async () => {
    const { context, page, server } = await open(`${team}/templates`);
    const notice = page.getByRole('heading', { name: 'Bitte neu anmelden' });
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').waitFor();
    server.signedIn = false;
    await draw(page, 'Eine Hand');
    await page.getByText('Bitte neu anmelden', { exact: true }).waitFor();

    server.signedIn = true;
    server.user = 'jemand-anders';
    await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await draw(page, 'Zwei Hände');
    await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); });
    await page.clock.fastForward('06:00');
    await page.waitForTimeout(500);
    await page.goBack();
    await notice.waitFor();
    await page.getByRole('button', { name: 'Weiter' }).click();
    await page.goForward();
    await notice.waitFor();
    assert.equal(server.patches.length, 0);

    server.user = 'coach';
    await page.getByRole('button', { name: 'Weiter' }).click();
    await saved(server.pieces.a, 'Zwei Hände');
    await context.close();
  });

  test('scheitert beim Öffnen zuerst die Kontoabfrage, gehört die Zeichnung trotzdem dem richtigen Konto', async () => {
    const { context, page, server } = await open(editor('a'));
    await page.route('**/api/auth/user', route => route.abort(), { times: 1 });
    const account = page.waitForResponse('**/api/auth/user');
    await page.reload();
    await account;
    await page.getByText('Variante bearbeiten').waitFor();
    server.signedIn = false;
    await draw(page, 'Eine Hand');
    await page.getByText('Bitte neu anmelden', { exact: true }).waitFor();
    server.signedIn = true;
    server.user = 'jemand-anders';
    await draw(page, 'Zwei Hände');
    await page.waitForTimeout(3_000);
    assert.equal(server.patches.length, 0);
    await context.close();
  });

  test('am Handy: Beim Wechsel in eine andere App und beim Schliessen ohne Nachfrage geht der letzte Strich noch hinaus', async () => {
    const { context, page, server } = await open(editor('a'));
    await page.getByText('Variante bearbeiten').click();
    await page.evaluate(() => {
      const send = window.fetch;
      window.outlivesPage = [];
      window.fetch = (url, options) => { if (options?.method === 'PATCH') window.outlivesPage.push(options.keepalive === true); return send(url, options); };
    });
    const app = state => page.evaluate(state => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
    // Angehaltene Uhr: Das gewöhnliche Speichern zwei Sekunden nach dem Strich kommt nie dran.
    await page.clock.pauseAt(Date.now() + 60_000);
    await draw(page, 'Eine Hand');
    await app('hidden');
    await saved(server.pieces.a, 'Eine Hand');

    server.down = true;
    await draw(page, 'Zwei Hände');
    await app('hidden');
    await page.getByText('Noch nicht gespeichert', { exact: true }).waitFor();
    server.down = false;
    await draw(page, 'Drei Hände');
    await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); });
    await saved(server.pieces.a, 'Drei Hände');
    assert.deepEqual(await page.evaluate(() => window.outlivesPage), [false, false, true]);
    assert.ok(server.patches.every(patch => patch.expectedVersion), 'kein Speichern ohne Version');

    // Trennt das Handy die Verbindung im Hintergrund, speichert der Editor nach der Rückkehr ohne weiteren Strich.
    let cut;
    const connection = new Promise(resolve => { cut = resolve; });
    await page.route('**/set-pieces/a', async route => { await connection; await route.abort(); }, { times: 1 });
    await draw(page, 'Vier Hände');
    await app('hidden');
    await app('visible');
    cut();
    await saved(server.pieces.a, 'Vier Hände');
    await context.close();
  });

  test('stürzt das Spielfeld ab, bleibt der Editor offen und versucht es nochmals', async () => {
    const { context, page } = await open(`${team}/templates`);
    await page.route('**/src/components/editor/EditorCanvas.tsx*', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/(function EditorCanvas\w*\(\{[\s\S]*?\n\}, ref\) \{)/, '$1 if (window.crashPitch) throw new Error("Testabsturz");');
      await route.fulfill({ response, body });
    });
    await enter(page, 'Ecke Alpha');
    await draw(page, 'Eine Hand');
    await page.evaluate(() => { window.crashPitch = true; });
    await page.setViewportSize({ width: 1180, height: 860 });
    await page.getByRole('heading', { name: 'Das Spielfeld konnte nicht angezeigt werden' }).waitFor();
    await page.evaluate(() => { window.crashPitch = false; });
    await page.getByRole('button', { name: 'Nochmals versuchen' }).click();
    await expect(page.locator('[data-pitch-container] canvas').first()).toBeVisible();
    await expect(field(page)).toHaveValue('Eine Hand');
    await context.close();
  });

  test('grosse Zeichnung: Schliessen gleich nach dem letzten Strich fragt nach und speichert', async () => {
    const { context, page, server } = await open(`${team}/templates`);
    server.pieces.a.boardData.notiz = 'x'.repeat(61_000);
    await enter(page, 'Ecke Alpha');
    await draw(page, 'Eine Hand');
    const prompt = page.waitForEvent('dialog');
    void page.evaluate(() => { location.reload(); }).catch(() => {});
    assert.equal((await prompt).type(), 'beforeunload');
    await (await prompt).dismiss();
    await saved(server.pieces.a, 'Eine Hand');
    assert.equal(server.pieces.a.boardData.notiz.length, 61_000);
    await context.close();
  });

  test('direkter Sprung im Verlauf schreibt keine Zeichnung in einen anderen Standard', async () => {
    const { context, page, server } = await open(`${team}/templates`);
    await enter(page, 'Ecke Alpha');
    await page.getByText('Variante bearbeiten').waitFor();
    await back(page);
    await enter(page, 'Ecke Beta');
    await draw(page, 'Nur Beta');
    await page.evaluate(() => history.go(-2));
    await expect(page.getByRole('heading', { name: 'Ecke Alpha' })).toBeVisible();
    await saved(server.pieces.b, 'Nur Beta');
    if (!await field(page).isVisible()) await page.getByText('Variante bearbeiten').click();
    await expect(field(page)).toHaveValue('Zeichen a');
    assert.equal(signal(server.pieces.a), 'Zeichen a');
    assert.deepEqual(server.patches.filter(patch => patch.id === 'a'), []);
    await context.close();
  });

  test('ein Resultat auf der Teamseite setzt die Zeichnung nicht zurück', async () => {
    const { context, page, server } = await open(team);
    const goal = page.getByRole('button', { name: 'Tor: Ecke Alpha' });
    await goal.waitFor();
    await page.getByRole('link', { name: 'Ecke Alpha' }).click();
    await draw(page, 'Eine Hand');
    await saved(server.pieces.a, 'Eine Hand');
    // Ohne die Antwort abzuwarten, speichert der Editor beim Verlassen nochmals und stösst auf das Tablet.
    await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();
    await page.goBack();
    await goal.waitFor();
    otherDevice(server.pieces.a, 'Tablet');
    await goal.click();
    await expect.poll(() => server.pieces.a.boardData.outcomes?.length).toBe(1);
    assert.equal(signal(server.pieces.a), 'Tablet');
    await page.getByRole('link', { name: 'Ecke Alpha' }).click();
    await draw(page, 'Zwei Hände');
    await saved(server.pieces.a, 'Zwei Hände');
    assert.equal(server.pieces.a.boardData.outcomes.length, 1);
    await expect(conflict(page)).toHaveCount(0);
    await context.close();
  });
});
