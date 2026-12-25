import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { chromium } from '@playwright/test';

// Echte Trainerseiten mit fiktiver API im Arbeitsspeicher, ohne Datenbank.
// Vite vorher auf 127.0.0.1 starten, siehe editor-audit.README.md.
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5189';
const outputDir = process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS;
const team = '/teams/fixture';
const matchPath = `${team}/matchdays/match`;
let browser;

before(async () => {
  assert.match(baseUrl, /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/);
  browser = await chromium.launch({ channel: process.env.SETPIECE_EDITOR_TEST_BROWSER });
});
after(() => browser?.close());

const planLimit = (entityType, limit) => ({ status: 403, json: { error: 'Plan limit reached', limit, current: limit, tier: 'free', entityType } });
const link = (token, extra = {}) => ({ id: token, teamId: 'fixture', token, matchdayScope: 'match', playerScope: null, allowedSetPieceIds: null, expiresAt: null, revokedAt: null, createdAt: '2026-08-01T10:00:00Z', ...extra });

async function open(url, { links = [], shareFailure, revokeFailure, limit = Infinity, createFailure, pieceStatus = 'active_matchday', width = 1280 } = {}) {
  const players = ['Robin', 'Kim', 'Sascha', 'Mika'].map((firstName, i) => ({ id: `p${i + 1}`, teamId: 'fixture', firstName, lastName: 'Muster', shirtNumber: i + 1, status: 'active', tags: [] }));
  const piece = {
    id: 'piece', teamId: 'fixture', title: 'Fiktive Ecke', category: 'offensive_corner_left', status: pieceStatus, boardData: {}, media: [],
    roles: [{ id: 'r1', name: 'Schütze', startPosition: { x: 2, y: 2 } }, { id: 'r2', name: 'Erster Pfosten', startPosition: { x: 45, y: 12 } }],
    assignments: [{ id: 'a1', roleId: 'r1', playerId: 'p1', backupPlayerId: 'p4', notes: 'Kurzer Anlauf' }, { id: 'a2', roleId: 'r2', playerId: 'p2', backupPlayerId: null, notes: null }],
  };
  const matchday = { id: 'match', teamId: 'fixture', title: 'Runde 1', opponent: 'FC Fiktiv', date: null, squad: { starters: ['p1', 'p2'], bench: ['p3', 'p4'] }, setPieces: [piece] };
  const state = { links: [...links], piece, writes: [], pageErrors: [] };
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: true, locale: 'de-CH' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', error => state.pageErrors.push(error.message));
  await page.addInitScript(() => {
    // Geführte Touren würden die Bedienung überdecken.
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) { return key.includes('tour') ? 'true' : get.call(this, key); };
  });
  await page.route('**/api/**', async route => {
    const request = route.request(), method = request.method();
    const pathname = new URL(request.url()).pathname.replace('/api', '');
    const body = method === 'GET' ? null : request.postDataJSON();
    if (body) state.writes.push({ method, pathname, body });
    const key = `${method} ${pathname.replace(team, '')}`;
    const replies = {
      'GET /auth/user': () => ({ json: { user: { id: 'coach', firstName: 'Alex', email: 'alex@example.invalid' } } }),
      'GET /admin/status': () => ({ json: { isPlatformAdmin: false } }),
      'GET ': () => ({ json: { id: 'fixture', name: 'Fiktivteam', tier: 'free' } }),
      'GET /players': () => ({ json: players }), 'GET /invites': () => ({ json: [] }),
      'GET /matchdays': () => ({ json: [matchday] }), 'GET /matchdays/match': () => ({ json: matchday }),
      'GET /set-pieces': () => ({ json: [piece] }), 'GET /set-pieces/piece': () => ({ json: piece }),
      'GET /share-links': () => ({ json: state.links }),
      'POST /share-links': () => {
        if (shareFailure) return shareFailure;
        const valid = l => !l.revokedAt && (!l.expiresAt || new Date(l.expiresAt) > new Date());
        if (state.links.filter(valid).length >= limit) return planLimit('share_links', limit);
        const created = link(`created-${state.links.length + 1}`, { expiresAt: body.expiresAt ?? null, playerScope: body.playerScope ?? null });
        state.links.push(created);
        return { status: 201, json: created };
      },
      ...Object.fromEntries(state.links.map(l => [`POST /share-links/${l.id}/revoke`, () => revokeFailure ?? { json: Object.assign(l, { revokedAt: new Date().toISOString() }) }])),
      'POST /matchdays': () => createFailure, 'POST /players': () => createFailure,
      'POST /set-pieces/piece/ghost': () => {
        const mapped = piece.assignments.filter(a => a.playerId === body.playerOutId);
        const role = id => piece.roles.find(r => r.id === id);
        return { json: { beforePositions: [], warnings: [], suitabilityHints: [],
          afterPositions: piece.assignments.map(a => ({ roleId: a.roleId, roleName: role(a.roleId).name, position: role(a.roleId).startPosition, isGhost: mapped.includes(a) })),
          updatedRoleMapping: mapped.map(a => ({ roleId: a.roleId, roleName: role(a.roleId).name, previousPlayerId: body.playerOutId, newPlayerId: body.playerInId })) } };
      },
      'PUT /set-pieces/piece/assignments': () => ({ json: Object.assign(piece.assignments.find(a => a.roleId === body.roleId), body) }),
    };
    return route.fulfill(replies[key]?.() ?? { status: 404, json: { error: 'fixture route not found' } });
  });
  await page.goto(new URL(url, baseUrl).href, { waitUntil: 'domcontentloaded' });
  return { context, page, state };
}

async function shot(page, name) {
  if (outputDir) await page.screenshot({ path: path.join(outputDir, `${name}.png`) });
}

async function print(page, item, name) {
  await page.getByRole('button', { name: 'Drucken' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.getByRole('menuitem', { name: item }).click()]);
  if (outputDir) await download.saveAs(path.join(outputDir, `${name}.pdf`));
  await page.getByRole('button', { name: 'Drucken' }).waitFor();
}
const shareWrites = state => state.writes.filter(w => w.pathname.endsWith('/share-links'));
const toast = (page, text) => page.getByText(text, { exact: true }).first();

// Jeder Ablauf hat einen eigenen Browserkontext und läuft deshalb parallel.
describe('Spieltag-Abläufe', { concurrency: 5 }, () => {
test('Checkliste wird mit freigegebenem Standard am Spieltag fertig', async () => {
  const done = await open(matchPath, { links: [link('permanent')] });
  await done.page.getByText('5 of 5 steps complete').waitFor();
  await done.page.getByText('100%').waitFor();
  await shot(done.page, 'checkliste-fertig');
  await done.context.close();

  const draft = await open(matchPath, { links: [link('old', { expiresAt: '2020-01-01T00:00:00Z' })], pieceStatus: 'draft' });
  await draft.page.getByText('3 of 5 steps complete').waitFor();
  await draft.page.getByText('1 not ready').first().waitFor();
  await draft.page.getByText('Not shared').first().waitFor();
  await draft.context.close();
});

test('Mehrfaches Drucken braucht nur einen Spielerlink', async () => {
  const { context, page, state } = await open(matchPath);
  await print(page, /A4/, 'garderobe-neu');
  await print(page, /A3/, 'garderobe-wieder');
  await print(page, /Detailmappe/, 'mappe-wieder');
  assert.equal(shareWrites(state).length, 1);
  assert.equal(state.links.length, 1);
  assert.equal(await toast(page, 'PDF ohne QR-Code erstellt').count(), 0);
  await context.close();
});

test('Ohne möglichen Link erscheint eine Meldung statt eines falschen QR-Codes', async () => {
  const limited = await open(matchPath, { shareFailure: planLimit('share_links', 3) });
  await print(limited.page, /A4/, 'garderobe-limit');
  await toast(limited.page, 'PDF ohne QR-Code erstellt').waitFor();
  await limited.page.getByText(/höchstens 3 Spielerlinks/).first().waitFor();
  await shot(limited.page, 'druck-limit');
  await print(limited.page, /Detailmappe/, 'mappe-limit');
  await limited.context.close();

  const headCoachOnly = { status: 403, json: { error: 'Head coach access required' } };
  const assistant = await open(matchPath, { shareFailure: headCoachOnly });
  await print(assistant.page, /A4/, 'garderobe-assistenz');
  await assistant.page.getByText(/darf nur der Cheftrainer/).first().waitFor();
  await assistant.context.close();

  const reuse = await open(matchPath, { shareFailure: headCoachOnly, links: [link('permanent')] });
  await print(reuse.page, /A4/, 'garderobe-assistenz-link');
  assert.equal(shareWrites(reuse.state).length, 0);
  assert.equal(await toast(reuse.page, 'PDF ohne QR-Code erstellt').count(), 0);
  await reuse.context.close();

  const temporary = await open(matchPath, { shareFailure: headCoachOnly, links: [link('week', { expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() })] });
  await print(temporary.page, /A4/, 'garderobe-befristet');
  await toast(temporary.page, 'QR-Code ist befristet').waitFor();
  await temporary.context.close();
});

test('Volles Planlimit: Trainer widerruft einen alten Link und erstellt danach einen neuen', async () => {
  const { context, page, state } = await open(matchPath, { limit: 3, links: [
    link('onboarding', { matchdayScope: null }), link('alt', { matchdayScope: 'geloescht' }), link('robin', { playerScope: ['p1'] }),
    link('abgelaufen', { expiresAt: '2020-01-01T00:00:00Z' }), link('widerrufen', { revokedAt: '2020-01-01T00:00:00Z' }),
  ] });
  await page.getByRole('button', { name: 'Share' }).click();
  const active = page.getByRole('region', { name: 'Aktive Spielerlinks' });
  await active.getByText('Alle freigegebenen Standards').waitFor();
  assert.equal(await active.getByRole('listitem').count(), 3);
  await active.getByRole('listitem').filter({ hasText: 'Runde 1' }).getByText('Robin Muster').waitFor();
  await page.getByRole('button', { name: 'Generate Share Link' }).click();
  await page.getByText(/höchstens 3 Spielerlinks.*Widerrufe/).waitFor();
  await shot(page, 'spielerlinks-limit');

  await active.getByRole('listitem').filter({ hasText: 'Gelöschter Spieltag' }).getByRole('button', { name: 'Widerrufen' }).click();
  const question = page.getByRole('alertdialog', { name: 'Spielerlink widerrufen?' });
  await question.getByRole('button', { name: 'Abbrechen' }).click();
  assert.equal(state.links[1].revokedAt, null);
  await active.getByRole('listitem').filter({ hasText: 'Gelöschter Spieltag' }).getByRole('button', { name: 'Widerrufen' }).click();
  await question.getByRole('button', { name: 'Widerrufen' }).click();
  await active.getByText('Gelöschter Spieltag').waitFor({ state: 'detached' });
  assert.ok(state.links[1].revokedAt);

  await page.getByRole('button', { name: 'Generate Share Link' }).click();
  await page.locator('input[readonly][value$="/p/created-6"]').waitFor();
  await context.close();
});

test('Ein passender Spielerlink wird wieder angezeigt statt neu erstellt', async () => {
  const { context, page, state } = await open(matchPath, { links: [link('permanent'), link('robin', { playerScope: ['p1'] })] });
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Generate Share Link' }).click();
  await page.locator('input[readonly][value$="/p/permanent"]').waitFor();
  await page.getByRole('button', { name: 'Generate New Link' }).click();
  await page.getByRole('listitem').filter({ hasText: 'Robin Muster' }).getByRole('button', { name: 'Anzeigen' }).click();
  await page.locator('input[readonly][value$="/p/robin"]').waitFor();
  assert.equal(shareWrites(state).length, 0);
  await context.close();
});

test('Assistenztrainer erfährt, wer Links widerrufen darf', async () => {
  const { context, page, state } = await open(matchPath, { links: [link('permanent')], revokeFailure: { status: 403, json: { error: 'Head coach access required' } } });
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Widerrufen' }).click();
  await page.getByText(/widerrufen darf nur der Cheftrainer/).waitFor();
  assert.equal(state.links[0].revokedAt, null);
  await context.close();
});

test('Zwei Auswechslungen nacheinander werden beide gespeichert', async () => {
  const { context, page, state } = await open(`${team}/ghost/piece`, { width: 390 });
  const substitute = async (out, into) => {
    await page.getByLabel('Spieler raus').selectOption(out);
    await page.getByLabel('Spieler rein').selectOption(into);
    await page.getByRole('button', { name: 'Auswechslung ansehen' }).click();
    const save = page.getByRole('button', { name: 'Auswechslung speichern' });
    await save.waitFor();
    assert.equal(await page.getByText('Auswechslung gespeichert').count(), 0, 'Erfolg erst nach dem Speichern');
    await save.click();
    await page.getByText('Auswechslung gespeichert').waitFor();
  };
  await substitute('p1', 'p3');
  await page.waitForFunction(() => ![...document.querySelector('#ghost-out').options].some(o => o.value === 'p1'));
  await shot(page, 'auswechslung-gespeichert');
  await substitute('p2', 'p1');
  assert.deepEqual(state.writes.filter(w => w.method === 'PUT').map(w => w.body), [{ roleId: 'r1', playerId: 'p3' }, { roleId: 'r2', playerId: 'p1' }]);
  assert.deepEqual(state.piece.assignments.map(a => a.playerId), ['p3', 'p1']);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'kein horizontaler Überlauf');
  await context.close();
});

test('Planlimit bei Spieltagen und Spielern erscheint im Formular', async () => {
  const matchdays = await open(`${team}/matchdays`, { createFailure: planLimit('matchdays', 2), width: 390 });
  await matchdays.page.getByRole('button', { name: 'New Matchday' }).click();
  await matchdays.page.getByPlaceholder('e.g. Round 12 vs City').fill('Runde 4');
  await matchdays.page.getByRole('dialog').getByRole('button', { name: 'Create Matchday' }).click();
  await matchdays.page.getByRole('alert').getByText(/höchstens 2 Spieltage/).waitFor();
  assert.equal(await matchdays.page.getByPlaceholder('e.g. Round 12 vs City').inputValue(), 'Runde 4', 'Eingaben bleiben erhalten');
  assert.deepEqual(matchdays.state.pageErrors, []);
  await shot(matchdays.page, 'limit-spieltage');
  await matchdays.context.close();

  const players = await open(`${team}/players`, { createFailure: planLimit('players', 15), width: 390 });
  await players.page.getByRole('button', { name: 'Add Player' }).click();
  const dialog = players.page.getByRole('dialog');
  const required = dialog.locator('input[required]');
  for (let i = 0; i < await required.count(); i++) await required.nth(i).fill('Fiktiv');
  await dialog.locator('button[type="submit"]').click();
  await dialog.getByRole('alert').getByText(/höchstens 15 Spieler/).waitFor();
  assert.deepEqual(players.state.pageErrors, []);
  await shot(players.page, 'limit-spieler');
  await players.context.close();
});
});
