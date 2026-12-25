import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { chromium } from '@playwright/test';

// Echte Seiten mit fiktiver API im Arbeitsspeicher, ohne Datenbank.
// Vite vorher auf 127.0.0.1 starten, siehe editor-audit.README.md.
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5189';
const outputDir = process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS;
let browser;
before(async () => {
  assert.match(baseUrl, /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/);
  browser = await chromium.launch({ channel: process.env.SETPIECE_EDITOR_TEST_BROWSER });
});
after(() => browser?.close());

const locked = { allFeatures: false, transitionEndsAt: null, freeQuizSetPieceId: 'piece' };
const transition = { ...locked, allFeatures: true, transitionEndsAt: '2027-01-31T23:00:00.000Z' };
const paid = { allFeatures: true, transitionEndsAt: null, freeQuizSetPieceId: null };

async function open(url, planFeatures, { width = 1280, quizAvailable, billing } = {}) {
  const roles = [{ id: 'r1', name: 'Schütze', startPosition: { x: 2, y: 2 } }];
  const assignments = [{ id: 'a1', roleId: 'r1', playerId: 'p1', backupPlayerId: null, notes: null }];
  const players = [{ id: 'p1', teamId: 'fixture', firstName: 'Robin', lastName: 'Muster', shirtNumber: 1, status: 'active', tags: [] }];
  const piece = { id: 'piece', teamId: 'fixture', title: 'Fiktive Ecke', category: 'offensive_corner_left', status: 'ready', boardData: {}, media: [], roles, assignments };
  const team = { id: 'fixture', name: 'Fiktivteam', tier: 'free', planFeatures, ...billing };
  const state = { writes: [], errors: [] };
  const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: true, locale: 'de-CH' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', error => state.errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('sp_player_link', 'p1');
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) { return key.includes('tour') ? 'true' : get.call(this, key); };
  });
  const replies = {
    'GET /auth/user': { user: { id: 'coach', firstName: 'Alex', email: 'alex@example.invalid' } },
    'GET /admin/status': { isPlatformAdmin: false },
    'GET /teams/fixture': team, 'GET /teams': [team],
    'GET /teams/fixture/players': players, 'GET /teams/fixture/set-pieces': [piece], 'GET /teams/fixture/set-pieces/piece': piece,
    'GET /teams/fixture/matchdays': [], 'GET /teams/fixture/share-links': [],
    'GET /teams/fixture/matchdays/match': { id: 'match', teamId: 'fixture', title: 'Runde 1', opponent: null, date: null, squad: null, setPieces: [piece] },
    'GET /teams/fixture/readiness': { summary: { totalPlayers: 1, notOpened: 1, opened: 0, passed: 0, needsReview: 0 }, players: [{ player: players[0], readiness: [] }] },
    'GET /p/link': { team, players, setPieces: [piece], shareScope: 'all' },
    'GET /p/link/player/p1': { player: players[0], setPieces: [{ ...piece, playerRole: roles[0], readiness: null, quizAvailable }] },
    'POST /p/link/ready': { id: 'x', playerId: 'p1', setPieceId: 'piece', status: 'opened' },
  };
  await page.route('**/api/**', route => {
    const request = route.request(), key = `${request.method()} ${new URL(request.url()).pathname.replace('/api', '')}`;
    if (request.method() !== 'GET') state.writes.push({ key, body: request.postDataJSON() });
    if (key === 'GET /p/link/quiz') return route.fulfill({ status: 403, json: { error: 'Quiz not included in plan' } });
    return route.fulfill(replies[key] ? { json: replies[key] } : { status: 404, json: { error: 'fixture route not found' } });
  });
  await page.goto(new URL(url, baseUrl).href, { waitUntil: 'domcontentloaded' });
  return { context, page, state };
}
async function finish({ context, page, state }, name) {
  if (outputDir) await page.screenshot({ path: path.join(outputDir, `${name}.png`) });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Seite scrollt seitlich');
  assert.deepEqual(state.errors, []);
  await context.close();
}

describe('Funktionen im Gratistarif', { concurrency: 4 }, () => {
  for (const width of [390, 1280]) test(`Teamseite nennt Gratisquiz und Frist (${width} px)`, async () => {
    const during = await open('/teams/fixture', transition, { width });
    await during.page.getByText('Bis 31. Januar 2027 nutzt du alle Funktionen gratis.').waitFor();
    await finish(during, `uebergang-${width}`);
    const after = await open('/teams/fixture', locked, { width });
    await after.page.getByText('Im Gratistarif ist das Quiz für «Fiktive Ecke» dabei.').waitFor();
    await finish(after, `gratis-${width}`);
  });

  test('Mit Solo Coach erscheint kein Hinweis', async () => {
    const run = await open('/teams/fixture/ghost/piece', paid);
    await run.page.getByLabel('Spieler raus').waitFor();
    assert.equal(await run.page.getByLabel('Dein Tarif').count(), 0);
    await finish(run, 'solo');
  });

  test('Wechselvorschau führt im Gratistarif zu den Tarifen, im Übergang bleibt sie offen', async () => {
    const run = await open('/teams/fixture/ghost/piece', locked, { width: 390 });
    await run.page.getByRole('heading', { name: 'Wechselvorschau mit Solo Coach' }).waitFor();
    assert.equal(await run.page.getByLabel('Spieler raus').count(), 0);
    await finish(run, 'wechsel-gesperrt');
    const during = await open('/teams/fixture/ghost/piece', transition);
    await during.page.getByLabel('Spieler raus').waitFor();
    await finish(during, 'wechsel-uebergang');
  });

  test('Einstellungen führen auch bei offener Zahlung zum Abo und sagen, wenn das nicht klappt', async () => {
    const manage = run => run.page.getByRole('button', { name: 'Manage Subscription' });
    const upgrade = run => run.page.getByRole('button', { name: 'Upgrade Plan' });
    // Eine nicht bezahlte Rechnung setzt den Tarif auf «free», das Abo besteht aber weiter.
    const unpaid = await open('/settings', locked, { width: 390, billing: { stripeCustomerId: 'cus_fiktiv', stripeSubscriptionId: 'sub_fiktiv', stripeSubscriptionStatus: 'unpaid' } });
    await manage(unpaid).click();
    await unpaid.page.getByRole('alert').getByText(/Abo-Verwaltung konnte nicht geöffnet werden/).waitFor();
    assert.deepEqual(unpaid.state.writes, [{ key: 'POST /billing/portal', body: { teamId: 'fixture' } }]);
    assert.equal(await upgrade(unpaid).count(), 1);
    await finish(unpaid, 'einstellungen-abo-offen');

    const free = await open('/settings', locked);
    await upgrade(free).waitFor();
    assert.equal(await manage(free).count(), 0);
    await finish(free, 'einstellungen-gratis');

    const paying = await open('/settings', paid, { billing: { tier: 'solo_coach', stripeCustomerId: 'cus_fiktiv' } });
    await manage(paying).waitFor();
    assert.equal(await upgrade(paying).count(), 0);
    await finish(paying, 'einstellungen-solo');
  });

  test('Kein PDF im Gratistarif: Spieltag, Editor und Rückmeldungen', async () => {
    const downloads = [];
    for (const [url, item] of [['matchdays/match', /Detailmappe/], ['matchdays/match', /Garderobe · A4/], ['set-pieces/piece/editor', 'Standard · A4'], ['readiness', null]]) {
      const run = await open(`/teams/fixture/${url}`, locked);
      run.page.on('download', download => downloads.push(download));
      await run.page.getByRole('button', { name: item ? 'Drucken' : /Print/ }).first().click();
      if (item) await run.page.getByRole('menuitem', { name: item }).click();
      await run.page.getByText('PDF-Export gehört zu Solo Coach', { exact: true }).first().waitFor();
      if (!item) {
        await run.page.getByRole('button', { name: 'Tarife ansehen' }).click();
        await run.page.waitForURL('**/pricing');
      }
      await finish(run, `pdf-${url.replaceAll('/', '-')}`);
    }
    assert.equal(downloads.length, 0);
  });

  test('Spieler ohne Quiz bestätigen die Aufgabe und sehen keinen Tarifhinweis', async () => {
    const run = await open('/p/link', locked, { width: 390, quizAvailable: false });
    await run.page.getByRole('button', { name: /Fiktive Ecke/ }).click();
    const seen = run.page.getByRole('button', { name: 'Angesehen' });
    await seen.waitFor();
    assert.equal(await run.page.getByRole('link', { name: /Quiz/ }).count(), 0);
    assert.equal(await run.page.getByText(/Solo Coach|Tarif/).count(), 0);
    if (outputDir) await run.page.screenshot({ path: path.join(outputDir, 'spieler-ohne-quiz.png') });
    await seen.click();
    await run.page.waitForTimeout(300);
    assert.equal(run.state.writes[0]?.key, 'POST /p/link/ready');
    await finish(run, 'spieler-bestaetigt');
  });

  test('Spieler mit Quiz sehen den Quizknopf; ein alter Quizlink erklärt den Weg', async () => {
    const run = await open('/p/link', locked, { width: 390, quizAvailable: true });
    await run.page.getByRole('button', { name: /Fiktive Ecke/ }).click();
    await run.page.getByRole('link', { name: 'Quiz starten' }).waitFor();
    await finish(run, 'spieler-mit-quiz');
    const old = await open('/p/link/quiz?setPieceId=piece&playerId=p1', locked, { width: 390 });
    await old.page.getByText('Zu diesem Standard gibt es kein Quiz.', { exact: false }).waitFor();
    await finish(old, 'alter-quizlink');
  });
});
