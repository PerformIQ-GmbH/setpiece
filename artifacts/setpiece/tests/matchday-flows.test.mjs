import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { after, before, describe, test } from 'node:test';
import { launch, openApp, team } from './app-page.mjs';

const outputDir = process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS;
const matchPath = `${team}/matchdays/match`;
let browser;

before(async () => { browser = await launch(); });
after(() => browser?.close());

const planLimit = (entityType, limit) => ({ status: 403, json: { error: 'Plan limit reached', limit, current: limit, tier: 'free', entityType } });
const link = (token, extra = {}) => ({ id: token, teamId: 'fixture', token, matchdayScope: 'match', playerScope: null, allowedSetPieceIds: null, expiresAt: null, revokedAt: null, createdAt: '2026-08-01T10:00:00Z', ...extra });

async function open(url, { links = [], shareFailure, revokeFailure, limit = Infinity, createFailure, pieceStatus = 'active_matchday', pieceChanges = {}, otherPieces = [], suggestions, assignFailure, readiness, adding, otherMatchdays = [], playerChanges = {}, matchdayChanges = {}, ranked = {}, matchdayFailures = [], width = 1280 } = {}) {
  const players = ['Robin', 'Kim', 'Sascha', 'Mika'].map((firstName, i) => ({ id: `p${i + 1}`, teamId: 'fixture', firstName, lastName: 'Muster', shirtNumber: i + 1, status: 'active', tags: [], ...playerChanges[`p${i + 1}`] }));
  const piece = {
    id: 'piece', teamId: 'fixture', title: 'Fiktive Ecke', category: 'offensive_corner_left', versionNumber: 1, status: pieceStatus, boardData: {}, media: [],
    roles: [{ id: 'r1', name: 'Schütze', startPosition: { x: 2, y: 2 } }, { id: 'r2', name: 'Erster Pfosten', startPosition: { x: 45, y: 12 } }],
    assignments: [{ id: 'a1', roleId: 'r1', playerId: 'p1', backupPlayerId: 'p4', notes: 'Kurzer Anlauf' }, { id: 'a2', roleId: 'r2', playerId: 'p2', backupPlayerId: null, notes: null }],
    ...pieceChanges,
  };
  const matchday = { id: 'match', teamId: 'fixture', title: 'Runde 1', opponent: 'FC Fiktiv', date: null, squad: { starters: ['p1', 'p2'], bench: ['p3', 'p4'] }, setPieces: [piece], ...matchdayChanges };
  const state = { links: [...links], piece, matchday, assignFailure };
  const { context, page, state: { writes, pageErrors } } = await openApp(browser, url, body => ({
    'GET ': () => ({ json: { id: 'fixture', name: 'Fiktivteam', tier: 'free' } }),
    'GET /players': () => ({ json: players }), 'GET /invites': () => ({ json: [] }),
    'GET /matchdays': () => ({ json: [matchday, ...otherMatchdays] }), 'GET /matchdays/match': () => ({ json: matchday }),
    'GET /set-pieces': () => ({ json: [piece, ...otherPieces] }), 'GET /set-pieces/piece': () => ({ json: piece }),
    ...Object.fromEntries(otherPieces.map(other => [`GET /set-pieces/${other.id}`, () => ({ json: other })])),
    'PATCH /set-pieces/piece': () => {
      if (body.expectedVersion !== piece.versionNumber) return { status: 409, json: { code: 'board_changed' } };
      return { json: Object.assign(piece, { boardData: body.boardData, versionNumber: piece.versionNumber + 1 }) };
    },
    'GET /collections': () => ({ json: [] }), 'GET /readiness': () => ({ json: readiness }),
    'POST /matchdays/match/set-pieces': async () => {
      await adding;
      matchday.setPieces.push(otherPieces.find(other => other.id === body.setPieceId));
      return { status: 201, json: { id: 'entry', matchdayId: 'match', setPieceId: body.setPieceId, sortOrder: 0 } };
    },
    'PATCH /matchdays/match': () => matchdayFailures.shift() ?? { json: Object.assign(matchday, body) },
    'POST /set-pieces/piece/role-suggestions': () => ({ json: { setPieceId: 'piece', roles: Object.entries(ranked).map(([roleId, ids]) => ({ roleId, candidates: ids.map(playerId => ({ playerId })) })) } }),
    'POST /matchdays/match/assignment-suggestions': () => ({ json: suggestions }),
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
    'PUT /set-pieces/piece/assignments': () => {
      if (state.assignFailure === body.roleId) return { status: 500, json: { error: 'Internal Server Error' } };
      const saved = piece.assignments.find(a => a.roleId === body.roleId);
      if (!saved) piece.assignments.push({ id: `a-${body.roleId}`, backupPlayerId: null, notes: null, ...body });
      return { json: Object.assign(saved ?? piece.assignments.at(-1), body) };
    },
  }), { width });
  return { context, page, state: Object.assign(state, { writes, pageErrors }) };
}

async function shot(page, name) {
  if (outputDir) await page.screenshot({ path: path.join(outputDir, `${name}.png`) });
}

async function print(page, item, name) {
  await page.getByRole('button', { name: 'Drucken' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.getByRole('menuitem', { name: item }).click()]);
  if (outputDir) await download.saveAs(path.join(outputDir, `${name}.pdf`));
  await page.getByRole('button', { name: 'Drucken' }).waitFor();
  // jsPDF komprimiert nicht: Der gedruckte Text steht lesbar in der Datei.
  return readFile(await download.path(), 'latin1');
}
const shareWrites = state => state.writes.filter(w => w.pathname.endsWith('/share-links'));
const toast = (page, text) => page.getByText(text, { exact: true }).first();

// Jeder Ablauf hat einen eigenen Browserkontext und läuft deshalb parallel.
describe('Spieltag-Abläufe', { concurrency: 5 }, () => {
test('Checkliste wird mit freigegebenem Standard am Spieltag fertig', async () => {
  const done = await open(matchPath, { links: [link('permanent')] });
  await done.page.getByText('5 von 5 Schritten erledigt').waitFor();
  await done.page.getByText('100%').waitFor();
  await shot(done.page, 'checkliste-fertig');
  await done.context.close();

  const draft = await open(matchPath, { links: [link('old', { expiresAt: '2020-01-01T00:00:00Z' })], pieceStatus: 'draft' });
  await draft.page.getByText('3 von 5 Schritten erledigt').waitFor();
  await draft.page.getByText('1 nicht freigegeben').first().waitFor();
  await draft.page.getByText('Nicht geteilt').first().waitFor();
  await draft.context.close();
});

for (const width of [390, 1280]) test(`Spieltag nachträglich bearbeiten bei ${width} Pixeln: nur Geändertes, Leeren, Fehler`, async () => {
  const { context, page, state } = await open(`${team}/matchdays/match`, {
    width, matchdayFailures: [{ status: 500, json: { error: 'fixture failure' } }],
    matchdayChanges: { date: '2027-03-06T00:00:00.000Z', notes: 'Kunstrasen', squad: { starters: ['p1', 'p2'], bench: [], marking: [{ playerId: 'p2', number: 9 }] } },
  });
  const dialog = page.getByRole('dialog', { name: 'Spieltag bearbeiten' });
  const edit = page.getByRole('button', { name: 'Spieltag bearbeiten' });
  const save = dialog.getByRole('button', { name: 'Änderungen speichern' });
  const outdated = dialog.getByText('gehören noch zum bisherigen Gegner');
  const patches = () => state.writes.filter(w => w.method === 'PATCH' && w.pathname.endsWith('/matchdays/match')).map(w => w.body);

  await edit.click();
  await expect(dialog.getByLabel('Datum')).toHaveValue('2027-03-06');
  await expect(outdated).toHaveCount(0);
  await save.click();
  await expect(dialog).toBeHidden();
  assert.deepEqual(patches(), []);

  await edit.click();
  await dialog.getByLabel('Gegner').fill('FC Neu');
  await expect(outdated).toBeVisible();
  await dialog.getByLabel('Notizen').fill('');
  await save.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Gegner')).toHaveValue('FC Neu');
  await save.click();
  await expect(dialog).toBeHidden();
  assert.deepEqual(patches(), Array(2).fill({ opponent: 'FC Neu', notes: null }));
  await expect(page.getByText('gegen FC Neu')).toBeVisible();

  await edit.click();
  await dialog.getByLabel('Titel des Spieltags').fill('Runde 2');
  await dialog.getByLabel('Datum').fill('');
  await save.click();
  await expect(page.getByRole('heading', { name: 'Runde 2', level: 1 })).toBeVisible();
  assert.deepEqual(patches().at(-1), { title: 'Runde 2', date: null });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await context.close();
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

test('Detailmappe und Garderobe drucken nur, was Spieler sehen', async () => {
  const publishedContent = { version: 'p1', requiredVariantIds: [], title: 'Freigegebene Ecke', description: 'Alle zum ersten Pfosten', coachingNotes: null,
    boardData: { annotations: [], entities: [], steps: [{ id: 's1', name: 'Anlauf', sortOrder: 0 }] }, roles: [{ id: 'r1', name: 'Ausführung', startPosition: { x: 2, y: 2 } }, { id: 'geloescht', name: 'Alte Rolle', startPosition: null }] };
  const { context, page } = await open(matchPath, { links: [link('permanent')], pieceChanges: { title: 'Halbfertiger Entwurf', description: 'Noch nicht zeigen', boardData: { variants: [], publishedContent } } });
  const pack = await print(page, /Detailmappe/, 'mappe-freigegeben');
  for (const text of ['Freigegebene Ecke', 'Alle zum ersten Pfosten', 'Ausführung', 'Robin Muster']) assert.ok(pack.includes(text), `Detailmappe zeigt «${text}»`);
  const sheet = await print(page, /A4/, 'garderobe-freigegeben');
  assert.ok(sheet.includes('Freigegebene Ecke'), 'Garderobe zeigt den freigegebenen Titel');
  for (const text of ['Halbfertiger Entwurf', 'Noch nicht zeigen', 'Erster Pfosten', 'Alte Rolle']) assert.ok(!pack.includes(text) && !sheet.includes(text), `«${text}» ist nicht freigegeben`);
  await context.close();

  const draft = await open(matchPath, { links: [link('permanent')], pieceStatus: 'draft', pieceChanges: { description: 'Noch nicht zeigen' } });
  const unreleased = await print(draft.page, /Detailmappe/, 'mappe-entwurf');
  assert.ok(unreleased.includes('Noch nicht für Spieler freigegeben'));
  assert.ok(!unreleased.includes('Noch nicht zeigen'));
  await draft.context.close();
});

test('Assistent: Vorschläge stehen sofort in der Liste, ein gescheiterter Teil wird gemeldet', async () => {
  const suggestion = (roleId, roleName, suggestedPlayerId) => ({ roleId, roleName, primaryClass: 'generic', suggestedPlayerId, suggestedBackupPlayerId: null, score: 80, badge: 'good', reasons: [], cautions: [], alternatives: [], skipped: false, existingPlayerId: null });
  const suggestions = { matchdayId: 'match', mode: 'fill_empty', playersConsidered: 4, setPieces: [{ setPieceId: 'piece', setPieceTitle: 'Fiktive Ecke', roles: [suggestion('r1', 'Schütze', 'p1'), suggestion('r2', 'Erster Pfosten', 'p2')] }] };
  const { context, page, state } = await open(matchPath, { suggestions, assignFailure: 'r2', pieceChanges: { assignments: [] } });
  await page.getByText('0/2', { exact: true }).waitFor();
  await page.getByTestId('matchday-assistant-toggle').click();
  await page.getByTestId('compute-suggestions').click();
  const fill = page.getByTestId('apply-all');
  await fill.click();
  await page.getByText(/Nicht alle Zuteilungen wurden gespeichert/).waitFor();
  await page.getByText('1/2', { exact: true }).waitFor();
  assert.equal(await fill.textContent(), 'Offene Rollen besetzen (2)');
  await shot(page, 'assistent-teilfehler');

  state.assignFailure = undefined;
  await fill.click();
  await page.getByText('Alle übernommen').waitFor();
  await page.getByText('2/2', { exact: true }).waitFor();
  assert.equal(await page.getByText(/Nicht alle Zuteilungen wurden gespeichert/).count(), 0);
  assert.deepEqual(state.writes.filter(w => w.method === 'PUT').map(w => w.body.roleId), ['r1', 'r2', 'r2'], 'Gespeichertes wird nicht nochmals geschickt');
  await context.close();
});

test('Doppelklick nimmt einen Standard nur einmal in den Spieltag auf', async () => {
  const other = { id: 'free', teamId: 'fixture', title: 'Fiktiver Freistoss', category: 'offensive_free_kick_wide_left', status: 'draft', boardData: {}, media: [], roles: [], assignments: [] };
  const adding = Promise.withResolvers();
  const { context, page, state } = await open(matchPath, { otherPieces: [other], adding: adding.promise });
  await page.getByRole('button', { name: 'Standard hinzufügen' }).click();
  // Beide Klicks kommen, bevor React den Knopf sperren kann.
  await page.getByRole('dialog').getByRole('button', { name: /Fiktiver Freistoss/ }).evaluate(button => { button.click(); button.click(); });
  adding.resolve();
  await page.getByText('Spieltagsmappe (2 Standards)').waitFor();
  assert.equal(state.writes.filter(w => w.pathname.endsWith('/matchdays/match/set-pieces')).length, 1);
  await context.close();
});

test('Rückmeldungen: Zeitpunkt und Aufrufe je Aufgabe, ohne Aufgabe keine Mahnung', async () => {
  const player = (id, firstName) => ({ id, teamId: 'fixture', firstName, lastName: 'Muster', shirtNumber: null, status: 'active', tags: [] });
  const task = { id: 't1', playerId: 'p1', setPieceId: 'piece', roleId: 'r1', roleName: 'Schütze', variantId: 'v1', variantName: 'Kurz', status: 'opened', lastOpenedAt: '2026-12-20T18:00:00Z', viewCount: 2 };
  const readiness = { summary: { total: 1, notOpened: 0, opened: 1, passed: 0, needsReview: 0 }, players: [{ player: player('p1', 'Robin'), readiness: [task] }, { player: player('p3', 'Sascha'), readiness: [] }] };
  const day = new Date(task.lastOpenedAt).toLocaleDateString('de-CH');
  const { context, page } = await open(`${team}/readiness`, { readiness });
  const row = name => page.getByRole('row').filter({ hasText: name });
  await row('Robin Muster').getByText(day).waitFor();
  assert.deepEqual((await row('Sascha Muster').getByRole('cell').allTextContents()).slice(1), ['—', '0', '—', '—']);
  await page.getByText('Mit Aufgaben', { exact: true }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Drucken/ }).click()]);
  const pdf = await readFile(await download.path(), 'latin1');
  assert.ok(pdf.includes(day) && pdf.includes('Keine Aufgabe') && !pdf.includes('Nie') && !pdf.includes('Nicht geöffnet'));
  await page.getByRole('button', { name: 'Robin Muster' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByText('Kurz · Rolle: Schütze').waitFor();
  await page.getByRole('dialog').getByText('2 Aufrufe').waitFor();
  await page.getByRole('dialog').getByText(`Zuletzt geöffnet ${day}`).waitFor();
  await context.close();

  const phone = await open(`${team}/readiness`, { readiness, width: 390 });
  await phone.page.getByText('Keine Aufgabe', { exact: true }).waitFor();
  // Nur die Kachel heisst so, keine Aufgabe.
  assert.equal(await phone.page.getByText('Nicht geöffnet').count(), 1);
  await shot(phone.page, 'rueckmeldungen-telefon');
  await phone.context.close();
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
  await page.getByRole('button', { name: 'Teilen' }).click();
  const active = page.getByRole('region', { name: 'Aktive Spielerlinks' });
  await active.getByText('Alle freigegebenen Standards').waitFor();
  assert.equal(await active.getByRole('listitem').count(), 3);
  await active.getByRole('listitem').filter({ hasText: 'Runde 1' }).getByText('Robin Muster').waitFor();
  await page.getByRole('button', { name: 'Link erstellen' }).click();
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

  await page.getByRole('button', { name: 'Link erstellen' }).click();
  await page.locator('input[readonly][value$="/p/created-6"]').waitFor();
  await context.close();
});

test('Ein passender Spielerlink wird wieder angezeigt statt neu erstellt', async () => {
  const { context, page, state } = await open(matchPath, { links: [link('permanent'), link('robin', { playerScope: ['p1'] })] });
  await page.getByRole('button', { name: 'Teilen' }).click();
  await page.getByRole('button', { name: 'Link erstellen' }).click();
  await page.locator('input[readonly][value$="/p/permanent"]').waitFor();
  await page.getByRole('button', { name: 'Neuen Link erstellen' }).click();
  await page.getByRole('listitem').filter({ hasText: 'Robin Muster' }).getByRole('button', { name: 'Anzeigen' }).click();
  await page.locator('input[readonly][value$="/p/robin"]').waitFor();
  assert.equal(shareWrites(state).length, 0);
  await context.close();
});

test('Assistenztrainer erfährt, wer Links widerrufen darf', async () => {
  const { context, page, state } = await open(matchPath, { links: [link('permanent')], revokeFailure: { status: 403, json: { error: 'Head coach access required' } } });
  await page.getByRole('button', { name: 'Teilen' }).click();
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

test('Ausfälle: Vorschläge übernehmen, Schützen nachrücken und alles zurückstellen', async () => {
  const { context, page, state } = await open(matchPath, {
    width: 390, links: [link('permanent')], playerChanges: { p1: { status: 'injured' }, p2: { status: 'suspended' } }, ranked: { r2: ['p4', 'p3'] },
    matchdayChanges: { squad: { starters: ['p1', 'p2'], bench: ['p3', 'p4'], takers: { penalty: ['p1', 'p3'], directFreeKick: [] } } },
  });
  const card = page.getByTestId('matchday-absences');
  await card.getByText('2 Rollen brauchen Ersatz.').waitFor();
  await page.getByText('2 Rollen offen').first().waitFor();
  assert.equal(await card.getByLabel('Ersatz für Fiktive Ecke, Schütze').inputValue(), 'p4', 'hinterlegter Ersatzspieler zuerst');
  assert.equal(await card.getByLabel('Ersatz für Fiktive Ecke, Erster Pfosten').inputValue(), 'p3', 'niemand zweimal im selben Standard');
  await card.evaluate(element => element.scrollIntoView());
  await shot(page, 'ausfaelle-390');
  await card.getByLabel('Ersatz für Fiktive Ecke, Erster Pfosten').selectOption('p4');
  await card.getByText(/steht im selben Standard zweimal/).waitFor();
  assert.ok(await card.getByRole('button', { name: /Alle Vorschläge übernehmen/ }).isDisabled());
  await card.getByLabel('Ersatz für Fiktive Ecke, Erster Pfosten').selectOption('p3');
  await card.getByRole('button', { name: 'Alle Vorschläge übernehmen (2)' }).click();
  await card.getByText('2 Rollen getauscht.').waitFor();
  await card.getByText('Alle besetzten Rollen haben einen verfügbaren Spieler.').waitFor();
  const puts = () => state.writes.filter(w => w.method === 'PUT').map(w => w.body);
  assert.deepEqual(puts(), [{ roleId: 'r1', playerId: 'p4', backupPlayerId: 'p1' }, { roleId: 'r2', playerId: 'p3', backupPlayerId: 'p2' }]);

  // Ein anderer Trainer hat inzwischen Gegenspieler eingetragen.
  state.matchday.squad = { ...state.matchday.squad, marking: [{ playerId: 'p3', number: 9 }] };
  await card.getByRole('button', { name: /der Nächste rückt nach/ }).click();
  await card.getByText('Schützen fallen aus').waitFor({ state: 'detached' });
  const { takers, marking } = state.writes.find(w => w.method === 'PATCH').body.squad;
  assert.deepEqual({ takers, marking }, { takers: { penalty: ['p3'], directFreeKick: [] }, marking: [{ playerId: 'p3', number: 9 }] });

  // Nach dem Spiel, auf neu geladener Seite.
  await page.reload();
  await card.getByRole('button', { name: 'Ursprüngliche Besetzung wiederherstellen (2)' }).click();
  await card.getByText('2 Rollen zurückgestellt.').waitFor();
  assert.deepEqual(puts().slice(2), [{ roleId: 'r1', playerId: 'p1', backupPlayerId: 'p4' }, { roleId: 'r2', playerId: 'p2', backupPlayerId: null }]);
  assert.equal(await card.getByRole('button', { name: /Ursprüngliche Besetzung/ }).count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'kein horizontaler Überlauf');
  assert.deepEqual(state.pageErrors, []);
  await context.close();
});

test('Wechsel im Spiel übernimmt alle Rollen, ein gescheiterter Teil bleibt offen', async () => {
  const other = { id: 'free', teamId: 'fixture', title: 'Fiktiver Freistoss', category: 'direct_free_kick_left', versionNumber: 1, status: 'ready', boardData: {}, media: [],
    roles: [{ id: 'r9', name: 'Mauer', startPosition: null }], assignments: [{ id: 'a9', roleId: 'r9', playerId: 'p1', backupPlayerId: null, notes: null }, { id: 'a10', roleId: 'r10', playerId: 'p3', backupPlayerId: null, notes: null }] };
  const { context, page, state } = await open(matchPath, { otherPieces: [other], assignFailure: 'r1' });
  await page.getByRole('button', { name: 'Standard hinzufügen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Fiktiver Freistoss/ }).click();
  await page.getByText('Spieltagsmappe (2 Standards)').waitFor();
  await page.keyboard.press('Escape');
  const card = page.getByTestId('matchday-absences');
  await card.getByLabel('Spieler raus').selectOption('p1');
  await card.getByLabel('Spieler rein').selectOption('p3');
  await card.getByText('Fiktive Ecke: Schütze').waitFor();
  await card.getByText(/^Fiktiver Freistoss: Der neue Spieler hat hier schon eine Rolle/).waitFor();
  await card.evaluate(element => element.scrollIntoView());
  await shot(page, 'wechsel-1280');
  await card.getByRole('button', { name: 'Wechsel speichern' }).click();
  await card.getByRole('alert').getByText(/0 Rollen getauscht. Der Rest wurde nicht gespeichert/).waitFor();
  state.assignFailure = undefined;
  await card.getByRole('button', { name: 'Wechsel speichern' }).click();
  await card.getByText('1 Rolle getauscht.').waitFor();
  assert.deepEqual(state.writes.filter(w => w.method === 'PUT').at(-1).body, { roleId: 'r1', playerId: 'p3', backupPlayerId: 'p1' });
  assert.deepEqual(state.pageErrors, []);
  await context.close();
});

for (const width of [390, 1280]) test(`Gegenspieler zuordnen, Aufgebot ändern und beim Wechsel übergeben (${width})`, async () => {
  const { context, page, state } = await open(matchPath, { width, pieceChanges: { title: 'Abwehr Ecke', category: 'defensive_corner_left' } });
  const card = page.getByTestId('matchday-marking');
  const number = name => card.getByLabel(`Nummer des Gegenspielers für ${name} Muster`), hint = name => card.getByLabel(`Hinweis für ${name} Muster`);
  const save = card.getByRole('button', { name: 'Gegenspieler speichern' });
  const squads = () => state.writes.filter(w => w.method === 'PATCH').map(w => w.body.squad);
  await number('Robin').waitFor();
  assert.equal(await card.getByRole('listitem').count(), 2, 'nur wer in der Abwehr eine Rolle hat');
  assert.ok(await save.isDisabled());
  await hint('Robin').fill('kopfballstark');
  await card.getByText('Jeder Gegenspieler braucht eine Nummer von 1 bis 99.').waitFor();
  await number('Robin').fill('9');
  await number('Kim').fill('4');
  // Ungespeicherte Schützen überstehen das Speichern der Gegenspieler.
  await page.getByTestId('taker-penalty-0').selectOption('p2');
  await save.click();
  await card.getByText('Gegenspieler gespeichert.').waitFor();
  assert.deepEqual(squads(), [{ starters: ['p1', 'p2'], bench: ['p3', 'p4'], marking: [{ playerId: 'p1', number: 9, hint: 'kopfballstark' }, { playerId: 'p2', number: 4 }] }]);
  await card.evaluate(element => element.scrollIntoView());
  await shot(page, `gegenspieler-${width}`);
  assert.equal(await page.getByTestId('taker-penalty-0').inputValue(), 'p2');
  // Ein anderer Trainer ändert inzwischen eine Nummer.
  const marking = [{ playerId: 'p1', number: 9, hint: 'kopfballstark' }, { playerId: 'p2', number: 5 }];
  state.matchday.squad = { ...state.matchday.squad, marking };
  await page.getByTestId('save-squad').click();
  await page.getByTestId('squad-saved-indicator').waitFor();
  assert.deepEqual(squads()[1].marking, marking, 'das Aufgebot behält die aktuellen Gegenspieler');

  const absences = page.getByTestId('matchday-absences');
  await absences.getByLabel('Spieler raus').selectOption('p1');
  await absences.getByLabel('Spieler rein').selectOption('p3');
  await absences.getByRole('button', { name: 'Wechsel speichern' }).click();
  await absences.getByText('1 Rolle getauscht. Der Gegenspieler ist mit übergeben.').waitFor();
  await card.getByText('#3 Sascha Muster').waitFor();
  assert.deepEqual([await number('Sascha').inputValue(), await hint('Sascha').inputValue()], ['9', 'kopfballstark']);
  await absences.getByRole('button', { name: /Ursprüngliche Besetzung/ }).click();
  await absences.getByText('1 Rolle zurückgestellt. Der Gegenspieler ist mit übergeben.').waitFor();
  assert.deepEqual(squads().at(-1).marking, marking);
  assert.ok(await page.evaluate(width => document.documentElement.scrollWidth <= width, width), 'kein horizontaler Überlauf');
  assert.deepEqual(state.pageErrors, []);
  await context.close();
});

test('Ohne Standard in der Abwehr gibt es keine Gegenspieler', async () => {
  const { context, page } = await open(matchPath);
  await page.getByTestId('matchday-absences').waitFor();
  assert.equal(await page.getByTestId('matchday-marking').count(), 0);
  await context.close();
});

test('Planlimit bei Spieltagen und Spielern erscheint im Formular', async () => {
  const matchdays = await open(`${team}/matchdays`, { createFailure: planLimit('matchdays', 2), width: 390 });
  await matchdays.page.getByRole('button', { name: 'Neuer Spieltag' }).click();
  await matchdays.page.getByPlaceholder('z. B. Runde 12 gegen FC Muster').fill('Runde 4');
  await matchdays.page.getByRole('dialog').getByRole('button', { name: 'Spieltag erstellen' }).click();
  await matchdays.page.getByRole('alert').getByText(/höchstens 2 Spieltage/).waitFor();
  assert.equal(await matchdays.page.getByPlaceholder('z. B. Runde 12 gegen FC Muster').inputValue(), 'Runde 4', 'Eingaben bleiben erhalten');
  assert.deepEqual(matchdays.state.pageErrors, []);
  await shot(matchdays.page, 'limit-spieltage');
  await matchdays.context.close();

  const players = await open(`${team}/players`, { createFailure: planLimit('players', 15), width: 390 });
  await players.page.getByRole('button', { name: 'Spieler hinzufügen' }).click();
  const dialog = players.page.getByRole('dialog');
  const required = dialog.locator('input[required]');
  for (let i = 0; i < await required.count(); i++) await required.nth(i).fill('Fiktiv');
  await dialog.locator('button[type="submit"]').click();
  await dialog.getByRole('alert').getByText(/höchstens 15 Spieler/).waitFor();
  assert.deepEqual(players.state.pageErrors, []);
  await shot(players.page, 'limit-spieler');
  await players.context.close();
});
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const earlierGoal = { id: 'frueher', at: '2026-08-01T18:00:00Z', result: 'goal', matchdayId: 'geloescht', opponent: 'fc fiktiv', matchDate: null };
for (const width of [390, 1280]) {
  test(`Ergebnisse im Spieltag eintragen und zurücknehmen (${width})`, async () => {
    const { context, page, state } = await open(matchPath, { width, pieceChanges: { boardData: { outcomes: [earlierGoal] } } });
    const earlier = page.getByRole('heading', { name: 'Bisher gegen FC Fiktiv' });
    await earlier.waitFor();
    await page.getByText('Noch kein Eintrag für dieses Spiel').waitFor();
    // Ein anderes Gerät hat inzwischen gezeichnet.
    state.piece.boardData = { ...state.piece.boardData, teamSignal: 'Tablet' };
    state.piece.versionNumber++;
    await page.getByRole('button', { name: 'Chance: Fiktive Ecke' }).click();
    await page.getByText('0 Tore · 1 Chance · 1× ausgeführt').waitFor();
    const saved = state.piece.boardData.outcomes.at(-1);
    assert.deepEqual([saved.result, saved.matchdayId, saved.opponent], ['chance', 'match', 'FC Fiktiv']);
    assert.equal(state.piece.boardData.teamSignal, 'Tablet');
    await earlier.scrollIntoViewIfNeeded();
    await shot(page, `ergebnis-spieltag-${width}`);
    await page.getByRole('button', { name: 'Letzten Eintrag zurücknehmen: Fiktive Ecke' }).click();
    await page.getByText('Noch kein Eintrag für dieses Spiel').waitFor();
    assert.deepEqual(state.piece.boardData.outcomes, [earlierGoal]);
    assert.ok(await overflow(page) <= 0, 'Seite passt in die Breite');
    assert.deepEqual(state.pageErrors, []);
    await context.close();
  });

  test(`Dashboard: Spiel wählen, eintragen, nach Gegner filtern (${width})`, async () => {
    const defence = { id: 'abwehr', teamId: 'fixture', title: 'Fiktive Abwehrecke', category: 'defensive_corner_left', status: 'archived', versionNumber: 1, media: [], roles: [], assignments: [],
      boardData: { outcomes: [{ id: 'g', at: '2026-08-01T18:00:00Z', result: 'goal', matchdayId: 'rueck', opponent: 'SV Beispiel' }] } };
    const { context, page, state } = await open(team, { width, otherPieces: [defence], pieceChanges: { boardData: { outcomes: [earlierGoal, { id: 'alt', at: '2026-07-01T18:00:00Z', result: 'none' }] } },
      otherMatchdays: [{ id: 'rueck', teamId: 'fixture', title: 'Runde 2', opponent: 'SV Beispiel', date: null }] });
    const goal = page.getByRole('button', { name: 'Tor: Fiktive Ecke' });
    await page.getByText('1 Gegentor · 0 Chancen zugelassen · 1× ausgeführt').first().waitFor();
    assert.equal(await goal.count(), 0, 'ohne Spiel kein Eintrag');
    await page.getByLabel('Ergebnis eintragen für').click();
    await page.getByRole('option', { name: 'Runde 1 · gegen FC Fiktiv' }).click();
    await goal.click();
    await page.getByText('1 Tor · 0 Chancen · 1× ausgeführt').first().waitFor();
    assert.equal(state.piece.boardData.outcomes.at(-1).matchdayId, 'match');
    await page.getByLabel('Bilanz gegen').click();
    await page.getByRole('option', { name: 'FC Fiktiv', exact: true }).click();
    await page.getByText('2 Tore · 0 Chancen · 2× ausgeführt').first().waitFor();
    assert.equal(await page.getByText('Fiktive Abwehrecke').count(), 0);
    await page.getByLabel('Bilanz gegen').scrollIntoViewIfNeeded();
    await shot(page, `ergebnis-dashboard-${width}`);
    assert.ok(await overflow(page) <= 0, 'Seite passt in die Breite');
    assert.deepEqual(state.pageErrors, []);
    await context.close();
  });
}
});
