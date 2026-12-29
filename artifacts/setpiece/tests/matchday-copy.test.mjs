import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { launch, openApp, team } from './app-page.mjs';

const outputDir = process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS;
let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const piece = (id, title, category = 'offensive_corner_left', outcomes = []) => ({ id, teamId: 'fixture', title, category, versionNumber: 1, status: 'active_matchday', boardData: { outcomes }, roles: [], assignments: [], media: [] });
const match = (id, title, date, extra = {}) => ({ id, teamId: 'fixture', title, opponent: 'FC Fiktiv', date, squad: null, createdAt: '2026-01-01T10:00:00Z', ...extra });
const outcome = (id, result, matchdayId = 'letztes') => ({ id, result, matchdayId, recordedAt: '2026-02-01T10:00:00Z' });

async function open({ width = 1280, matches, detailFailure } = {}) {
  const players = [['p1', 'Robin', 'active'], ['p2', 'Kim', 'injured'], ['p3', 'Sascha', 'active']].map(([id, firstName, status]) => ({ id, teamId: 'fixture', firstName, lastName: 'Muster', status, tags: [] }));
  const last = match('letztes', 'Runde 2', '2026-02-01T00:00:00Z', { squad: { starters: ['p1', 'p2'], bench: ['p3'] } });
  const list = matches ?? [match('altes', 'Runde 1', '2026-01-10T00:00:00Z'), match('naechstes', 'Runde 3', '2999-01-01T00:00:00Z'), last];
  const pieces = [piece('ecke', 'Fiktive Ecke', undefined, [outcome('o1', 'goal'), outcome('o2', 'chance'), outcome('o3', 'goal', 'altes')]), piece('wehr', 'Abwehr Ecke', 'defensive_corner_left', [outcome('o4', 'goal')]), piece('frei', 'Fiktiver Freistoss')];
  return openApp(browser, `${team}/matchdays`, body => ({
    'GET ': () => ({ json: { id: 'fixture', name: 'Fiktivteam', tier: 'free' } }),
    'GET /players': () => ({ json: players }), 'GET /share-links': () => ({ json: [] }), 'GET /set-pieces': () => ({ json: pieces }),
    'GET /matchdays': () => ({ json: list }),
    'GET /matchdays/letztes': () => detailFailure ?? { json: { ...last, setPieces: pieces } },
    'GET /matchdays/altes': () => ({ json: { ...list[0], setPieces: [] } }),
    'POST /matchdays': () => { const made = match('neu', body.title, null); list.push(made); return { status: 201, json: made }; },
  }), { width });
}
const shot = async (page, name) => { if (outputDir) await page.screenshot({ path: path.join(outputDir, `${name}.png`) }); };
const created = state => state.writes.filter(w => w.method === 'POST' && w.pathname.endsWith('/matchdays')).map(w => w.body);

describe('Spieltag übernehmen', { concurrency: 4 }, () => {
for (const width of [390, 1280]) test(`Letztes Spiel ist vorgewählt, einzelne Standards bleiben weg (${width})`, async () => {
  const { context, page, state } = await open({ width });
  await page.getByRole('button', { name: 'Neuer Spieltag' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Fiktive Ecke').waitFor();
  assert.equal(await dialog.getByLabel('Übernehmen von').inputValue(), 'letztes');
  await dialog.getByText('1 Tor · 1 Chance · 2× ausgeführt').waitFor();
  await dialog.getByText('1 Gegentor · 0 Chancen zugelassen · 1× ausgeführt').waitFor();
  await dialog.getByText(/Aufgebot und Schützen kommen mit: 2 Spieler/).waitFor();
  await dialog.getByText('Nicht verfügbar und deshalb nicht im Aufgebot: Kim Muster').waitFor();
  await shot(page, `uebernehmen-${width}`);
  await dialog.getByLabel('Abwehr Ecke').uncheck();
  await dialog.locator('input').first().fill('Runde 4');
  const save = dialog.getByRole('button', { name: 'Spieltag erstellen' });
  assert.ok(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth), 'kein horizontaler Überlauf');
  await save.dblclick();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(created(state).map(body => body.copyFrom), [{ matchdayId: 'letztes', setPieceIds: ['ecke', 'frei'] }]);
  await page.getByRole('heading', { name: 'Runde 4' }).waitFor();
  assert.deepEqual(state.pageErrors, []);
  await context.close();
});

test('Anderes Spiel oder leer starten', async () => {
  const { context, page, state } = await open();
  const start = async title => {
    await page.getByRole('button', { name: 'Neuer Spieltag' }).click();
    await page.getByRole('dialog').locator('input').first().fill(title);
    return page.getByRole('dialog');
  };
  let dialog = await start('Leer');
  await dialog.getByLabel('Übernehmen von').selectOption({ label: 'Leer starten' });
  await dialog.getByRole('button', { name: 'Spieltag erstellen' }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.equal(created(state)[0].copyFrom, undefined);

  dialog = await start('Älter');
  assert.equal(await dialog.getByLabel('Übernehmen von').inputValue(), 'letztes', 'Vorwahl gilt wieder');
  await dialog.getByLabel('Übernehmen von').selectOption('altes');
  await dialog.getByText('Dieser Spieltag hat keine Standards.').waitFor();
  await dialog.getByRole('button', { name: 'Spieltag erstellen' }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(created(state)[1].copyFrom, { matchdayId: 'altes', setPieceIds: [] });
  await context.close();
});

test('Nicht ladbarer Spieltag blockiert nur das Übernehmen, erster Spieltag zeigt kein Feld', async () => {
  const broken = await open({ detailFailure: { status: 404, json: { error: 'Matchday not found' } } });
  await broken.page.getByRole('button', { name: 'Neuer Spieltag' }).click();
  const dialog = broken.page.getByRole('dialog');
  await dialog.getByText(/konnte nicht geladen werden/).waitFor();
  assert.ok(await dialog.getByRole('button', { name: 'Spieltag erstellen' }).isDisabled());
  await dialog.getByLabel('Übernehmen von').selectOption('');
  assert.ok(await dialog.getByRole('button', { name: 'Spieltag erstellen' }).isEnabled());
  await broken.context.close();

  const first = await open({ matches: [] });
  await first.page.getByRole('button', { name: 'Neuer Spieltag' }).click();
  await first.page.getByRole('dialog').getByRole('button', { name: 'Spieltag erstellen' }).waitFor();
  assert.equal(await first.page.getByLabel('Übernehmen von').count(), 0);
  await first.context.close();
});
});
