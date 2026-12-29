import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { launch, openApp, team } from './app-page.mjs';

const outputDir = process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS;
let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

async function open({ width = 1280, limit = 15, fails = () => null } = {}) {
  const players = [['p7', 'Robin', 'Muster', 7], ['p9', 'Kim', 'Beispiel', 9]].map(([id, firstName, lastName, shirtNumber]) => ({ id, teamId: 'fixture', firstName, lastName, shirtNumber, status: 'active', tags: [] }));
  const opened = await openApp(browser, `${team}/players`, body => ({
    'GET ': () => ({ json: { id: 'fixture', name: 'Fiktivteam', tier: 'free' } }), 'GET /invites': () => ({ json: [] }),
    'GET /pricing': () => ({ json: { tiers: [{ id: 'free', name: 'Free', price: 0, currency: 'CHF', interval: 'month', features: [], limits: { maxPlayers: limit } }] } }),
    'GET /players': () => ({ json: players }),
    'POST /players': () => {
      const failure = fails(body, players);
      if (failure) return failure;
      const made = { id: `n${players.length}`, teamId: 'fixture', status: 'active', tags: [], ...body };
      players.push(made);
      return { status: 201, json: made };
    },
    'PATCH /players/p9': () => ({ json: Object.assign(players[1], body) }),
  }), { width });
  await opened.page.getByRole('button', { name: 'Liste einfügen' }).click();
  const dialog = opened.page.getByRole('dialog');
  const paste = async text => { await dialog.getByLabel('Spielerliste').fill(text); await dialog.getByRole('button', { name: 'Liste prüfen' }).click(); };
  const writes = () => opened.state.writes.map(({ method, body }) => [method, body]);
  return { ...opened, dialog, paste, writes, save: dialog.getByRole('button', { name: 'In den Kader speichern' }) };
}
const shot = async (page, name) => { if (outputDir) await page.screenshot({ path: path.join(outputDir, `${name}.png`) }); };

describe('Kader als Liste einfügen', { concurrency: 4 }, () => {
for (const width of [390, 1280]) test(`Einfügen, prüfen, speichern (${width})`, async () => {
  const { context, page, state, dialog, paste, writes, save } = await open({ width });
  await paste('Robin Muster 7\nKim Beispiel 19\n10 Sascha Test links\nMika\n10 Sascha Test');
  await dialog.getByText('Schon im Kader, bleibt unverändert').waitFor();
  await dialog.getByText('Schon im Kader, neue Nummer: 9 → 19').waitFor();
  await dialog.getByText('Neu · Links').waitFor();
  await dialog.getByText('Steht zweimal in der Liste, wird übersprungen').waitFor();
  await dialog.getByText('Freie Plätze in deinem Plan: 13.').waitFor();
  assert.ok(await save.isDisabled(), 'unvollständige Zeile');
  await dialog.getByLabel('Zeile 4: Nachname').fill('Neu');
  await dialog.getByText('2 neue Spieler · 1 neue Nummer').waitFor();
  await dialog.evaluate(element => element.scrollTo(0, 0));
  await shot(page, `kader-liste-${width}`);
  assert.ok(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth), 'kein horizontaler Überlauf');
  await save.dblclick();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(writes(), [['PATCH', { shirtNumber: 19 }],
    ['POST', { firstName: 'Sascha', lastName: 'Test', shirtNumber: 10, dominantFoot: 'left' }], ['POST', { firstName: 'Mika', lastName: 'Neu', shirtNumber: null, dominantFoot: null }]]);
  await page.getByText('Mika Neu', { exact: true }).filter({ visible: true }).waitFor();
  assert.deepEqual(state.pageErrors, []);
  await context.close();
});

test('Namen tauschen, Zeilen entfernen, freie Plätze', async () => {
  const { context, dialog, paste, writes, save } = await open({ limit: 3 });
  await paste('Test Sascha\nProbe Mika');
  await dialog.getByText(/Freie Plätze in deinem Plan: 1\. Entferne Zeilen/).waitFor();
  assert.ok(await save.isDisabled());
  await dialog.getByRole('button', { name: 'Vor- und Nachname tauschen' }).click();
  await dialog.getByRole('button', { name: 'Zeile 2 entfernen' }).click();
  await save.click();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(writes(), [['POST', { firstName: 'Sascha', lastName: 'Test', shirtNumber: null, dominantFoot: null }]]);
  await context.close();
});

test('Gescheiterte Zeilen bleiben, ein zweiter Versuch verdoppelt niemanden', async () => {
  let broken = true;
  const { context, dialog, paste, writes, save } = await open({ fails: (body, players) => {
    if (!broken || body.firstName === 'Sascha') return null;
    // Gespeichert, aber die Antwort kam nicht an.
    if (body.firstName === 'Jona') players.push({ id: 'jona', teamId: 'fixture', status: 'active', tags: [], ...body });
    return { status: 500, json: { error: 'Internal Server Error' } };
  } });
  await paste('Sascha Test\nMika Probe\nJona Fiktiv');
  await save.click();
  await dialog.getByText(/1 Spieler gespeichert\. Der Rest steht noch hier/).waitFor();
  assert.equal(await dialog.getByRole('listitem').count(), 2);
  await dialog.getByText('1 neuer Spieler').waitFor();
  broken = false;
  await save.click();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(writes().map(([, body]) => body.firstName), ['Sascha', 'Mika', 'Jona', 'Mika']);
  await context.close();
});

test('Volles Planlimit beendet das Speichern mit Erklärung', async () => {
  const { context, dialog, paste, writes, save } = await open({ limit: 15, fails: body => body.firstName === 'Sascha' ? null : { status: 403, json: { error: 'Plan limit reached', limit: 15, current: 15, tier: 'free', entityType: 'players' } } });
  await paste('Sascha Test\nMika Probe\nJona Fiktiv');
  await save.click();
  await dialog.getByText(/1 Spieler gespeichert\. Dein Plan erlaubt höchstens 15 Spieler/).waitFor();
  assert.equal(writes().length, 2, 'nach dem Limit wird nicht weiter versucht');
  assert.equal(await dialog.getByRole('listitem').count(), 2);
  await context.close();
});
});
