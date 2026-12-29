import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, openApp } from './app-page.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const role = { id: 'r1', name: 'Erster Pfosten', description: 'Lauf an den kurzen Pfosten.', startPosition: { x: 40, y: 20 } };

/** Spielerlink mit einer Aufgabe. `state.version` steht für die Freigabe des Trainers, `fail` für den Status je Pfad. */
async function playerLink(url = '/p/link', { fail = {}, marking = null } = {}) {
  const live = { version: 'alt', fail };
  const failing = key => (live.fail[key] ? { status: live.fail[key], json: { error: 'fixture failure' } } : null);
  const piece = (id, title) => ({ id, title, category: 'offensive_corner_left', status: 'ready', roles: [role], assignments: [{ id: 'a1', roleId: 'r1', playerId: 'p1' }], media: [] });
  const pieces = () => [piece('sp', `Ecke ${live.version}`), ...(live.added ? [piece('neu', live.added)] : [])];
  const app = await openApp(browser, url, body => ({
    'GET /p/link': () => failing('team') ?? { json: { team: { id: 'fixture', name: 'FC Beispiel U15' }, players: [{ id: 'p1', firstName: 'Robin', lastName: 'Muster', shirtNumber: 7 }], setPieces: pieces(), shareScope: 'all' } },
    'GET /p/link/player/p1': () => failing('player') ?? { json: {
      player: { id: 'p1', firstName: 'Robin', lastName: 'Muster', shirtNumber: 7 },
      setPieces: pieces().map(item => ({ ...item, playerRole: role, quizAvailable: true, marking, readiness: null, tasks: [{ id: `t-${item.id}`, playerId: 'p1', setPieceId: item.id, roleId: 'r1', roleName: role.name, variantId: 'v1', variantName: 'Kurz', contentVersion: live.version, status: 'not_opened', required: true, playerRole: role, boardData: {} }] })),
    } },
    'GET /p/link/quiz': () => failing('quiz') ?? ({ json: { setPieceId: 'sp', roleId: 'r1', variantId: 'v1', contentVersion: live.version, questions: [{ id: 'q1', type: 'tap_zone', prompt: 'Wo beginnst du?' }] } }),
    'POST /p/link/ready': () => ({ json: {} }),
    'POST /p/link/quiz': () => (body.contentVersion === live.version ? { json: { passed: true, score: 100, correct: 1, total: 1 } } : { status: 409, json: { error: 'Task changed' } }),
  }), { width: 390 });
  return { ...app, live };
}
async function openTask(page, title) {
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await page.getByRole('link', { name: 'Quiz starten' }).click();
}

describe('Spielerseite', { concurrency: 4 }, () => {
test('Nach einer neuen Freigabe führt jeder Weg zurück zur aktuellen Aufgabe', async () => {
  const { context, page, live, state } = await playerLink();
  await page.getByRole('button', { name: /Robin Muster/ }).click();
  await page.getByRole('button', { name: /Ecke alt/ }).waitFor();
  live.version = 'neu';
  await openTask(page, 'Ecke alt');
  await page.getByRole('heading', { name: 'Aufgabe wurde geändert' }).waitFor();
  await page.goBack();
  await openTask(page, 'Ecke neu');
  await page.getByRole('heading', { name: 'Wo beginnst du?' }).waitFor();

  // Der Trainer gibt nochmals frei, während das Quiz offen ist.
  live.version = 'neuer';
  await page.locator('svg.cursor-crosshair').click();
  await page.getByRole('button', { name: 'Antworten abschicken' }).click();
  await page.getByText(/Quiz konnte nicht gespeichert werden/).first().waitFor();
  await page.getByRole('link', { name: 'Zurück zu den Aufgaben' }).click();
  await page.getByRole('button', { name: /Ecke neuer/ }).waitFor();

  // Die Variante gibt es in der nächsten Freigabe nicht mehr.
  live.version = 'zuletzt';
  live.fail.quiz = 400;
  await openTask(page, 'Ecke neuer');
  await page.getByRole('link', { name: 'Zurück zu den Aufgaben' }).click();
  await page.getByRole('button', { name: /Ecke zuletzt/ }).waitFor();
  assert.deepEqual(state.pageErrors, []);
  await context.close();
});

test('Der Spieler sieht seinen Gegenspieler in der Liste und in der Aufgabe', async () => {
  const { context, page, state } = await playerLink('/p/link', { marking: { number: 9, hint: 'kopfballstark, startet spät' } });
  await page.getByRole('button', { name: /Robin Muster/ }).click();
  await page.getByText('Du deckst: Nr. 9').waitFor();
  await page.getByRole('button', { name: /Ecke alt/ }).click();
  await page.getByRole('heading', { name: 'Du deckst' }).waitFor();
  await page.getByText('Nr. 9', { exact: true }).waitFor();
  await page.getByText('kopfballstark, startet spät').waitFor();
  if (process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS) await page.screenshot({ path: `${process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS}/gegenspieler-spieler.png` });
  assert.deepEqual(state.pageErrors, []);
  await context.close();
});

test('Das Quiz passt immer zur aktuellen Aufgabenliste, auch bei einer eben erst freigegebenen Aufgabe', async () => {
  const { context, page, live } = await playerLink();
  const question = page.getByRole('heading', { name: 'Wo beginnst du?' });
  await page.getByRole('button', { name: /Robin Muster/ }).click();
  await openTask(page, 'Ecke alt');
  await question.waitFor();
  await page.goBack();

  // Der Trainer gibt die Ecke neu und den Freistoss erstmals frei. Die Bestätigung lädt die Liste neu.
  live.version = 'neu';
  live.added = 'Freistoss';
  await page.getByRole('button', { name: /Ecke alt/ }).click();
  await page.getByRole('button', { name: 'Angesehen' }).click();
  await page.getByRole('heading', { name: 'Ecke neu' }).waitFor();
  await page.getByRole('link', { name: 'Quiz starten' }).click();
  await question.waitFor();
  await page.goBack();
  await openTask(page, 'Freistoss');
  await question.waitFor();
  await context.close();
});

test('Eine Störung lässt sich wiederholen, nur ein ungültiger Link verweist an den Trainer', async () => {
  const { context, page, live } = await playerLink('/p/link', { fail: { team: 503, player: 503 } });
  const retry = page.getByRole('button', { name: 'Erneut versuchen' });
  await retry.waitFor();
  assert.equal(await page.getByText(/aktuellen Link/).count(), 0);
  live.fail.team = 0;
  await retry.click();
  await page.getByRole('button', { name: /Robin Muster/ }).click();
  await retry.waitFor();
  // Klappt es für einen Namen dauerhaft nicht, bleibt der Weg zurück zur Auswahl offen.
  await page.getByRole('button', { name: 'Zur Spielerauswahl' }).click();
  await page.getByRole('button', { name: /Robin Muster/ }).click();
  await retry.waitFor();
  live.fail.player = 0;
  await retry.click();
  await page.getByRole('heading', { name: 'Deine Aufgaben' }).waitFor();

  for (const status of [403, 404]) {
    live.fail.team = status;
    await page.reload();
    await page.getByRole('heading', { name: 'Link nicht verfügbar' }).waitFor();
    assert.equal(await retry.count(), 0, `Status ${status}`);
  }
  await context.close();
});

test('Vom Spielerlink aus merkt sich der Startbildschirm den Link statt der Startseite', async () => {
  const offerInstall = page => page.evaluate(() => {
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed' }) }));
  });
  const { context, page } = await playerLink();
  await page.getByRole('button', { name: /Robin Muster/ }).waitFor();
  await offerInstall(page);
  assert.equal(await page.locator('link[rel="manifest"]').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'App installieren' }).count(), 0);

  await page.goto(new URL('/login', page.url()).href);
  assert.equal(await page.locator('link[rel="manifest"]').count(), 1);
  await page.getByRole('heading').first().waitFor();
  await offerInstall(page);
  await page.getByRole('button', { name: 'App installieren' }).waitFor();
  await page.getByRole('button', { name: 'Hinweis schliessen' }).click();
  await page.getByRole('button', { name: 'App installieren' }).waitFor({ state: 'detached' });
  await context.close();
});

test('Die Tippfrage lässt sich mit den Pfeiltasten beantworten', async () => {
  const { context, page, state } = await playerLink('/p/link/quiz?setPieceId=sp&playerId=p1&roleId=r1&variantId=v1&contentVersion=alt');
  await page.getByRole('application', { name: 'Spielfeld' }).focus();
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowLeft']) await page.keyboard.press(key);
  await page.getByRole('button', { name: 'Antworten abschicken' }).click();
  await page.getByText('Quiz bestanden').waitFor();
  const [{ body }] = state.writes;
  const { x, y } = body.answers[0].answer;
  assert.ok(x < 50 && x > 40, `x ${x}`);
  assert.ok(y !== 50 && Math.abs(y - 50) < 15, `y ${y}`);
  await context.close();
});
});
