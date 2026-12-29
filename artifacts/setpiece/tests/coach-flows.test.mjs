import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { expect } from '@playwright/test';
import { launch, openApp, team } from './app-page.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const fixtureTeam = { id: 'fixture', name: 'Fiktivteam', clubName: 'FC Fiktiv', coachName: 'Alex', logoUrl: null, tier: 'team', role: 'head_coach' };
const players = [
  { id: 'p7', teamId: 'fixture', firstName: 'Robin', lastName: 'Muster', shirtNumber: 7, dominantFoot: 'left', height: 184, headingStrength: 6, speed: 8, status: 'active', tags: [], notes: 'Nur links' },
  { id: 'p9', teamId: 'fixture', firstName: 'Luca', lastName: 'Frei', shirtNumber: 9, status: 'active', tags: [] },
];

async function openEditor() {
  const piece = {
    id: 'a', teamId: 'fixture', title: 'Ecke Alpha', category: 'offensive_corner_left', status: 'draft', versionNumber: 1, media: [],
    roles: [{ id: 'r1', name: 'Schütze', startPosition: { x: 2, y: 2 } }], assignments: [],
    boardData: { schemaVersion: 2, activeVariantId: 'v', defaultVariantId: 'v', requiredVariantIds: ['v'], variants: [{
      id: 'v', name: 'Kurz', recognitionCue: '', teamSignal: '', roleTasks: {}, entities: [], stepPositions: {}, entityStepPositions: {},
      annotations: [{ id: 'note', type: 'label', label: 'Block', points: [{ x: 50, y: 20 }], color: '#ffffff', strokeWidth: 2.5, stepId: 's', layerOrder: 0 }],
      steps: [{ id: 's', label: 'Phase 1', sortOrder: 0 }],
    }] },
  };
  return openApp(browser, `${team}/set-pieces/a/editor`, body => ({
    'GET ': () => ({ json: fixtureTeam }),
    'GET /players': () => ({ json: players }),
    'GET /set-pieces': () => ({ json: [piece] }),
    'GET /set-pieces/a': () => ({ json: piece }),
    'PATCH /set-pieces/a': () => ({ json: piece }),
    'POST /set-pieces/a/role-suggestions': () => ({ json: { roles: [] } }),
    'PUT /set-pieces/a/assignments': () => { piece.assignments = [body]; return { json: body }; },
  }), { width: 1366 });
}

const onPitch = (page, text) => page.waitForFunction(text => window.Konva?.stages[0]?.find('Text').some(node => node.text() === text), text);
/** Bildschirmposition eines Textes auf dem Spielfeld. */
async function locate(page, text) {
  await onPitch(page, text);
  return page.evaluate(text => {
    const stage = window.Konva.stages[0];
    const box = stage.find('Text').find(node => node.text() === text).getClientRect();
    const { left, top } = stage.getContent().getBoundingClientRect();
    return { x: left + box.x + box.width / 2, y: top + box.y + box.height / 2 };
  }, text);
}

describe('Editor, Kader und Einstellungen', { concurrency: 3 }, () => {
  test('ein Klick ins leere Feld lässt eine Rolle stehen, Ziehen verschiebt und speichert sie', async () => {
    const { context, page, state } = await openEditor();
    const saves = () => state.writes.filter(write => write.method === 'PATCH');
    const start = await locate(page, 'R1');
    await page.mouse.click(start.x, start.y);
    await page.mouse.click(start.x + 250, start.y + 200);
    assert.deepEqual(await locate(page, 'R1'), start);
    assert.deepEqual(saves(), []);

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 150, start.y + 100, { steps: 10 });
    await page.mouse.up();
    const end = await locate(page, 'R1');
    assert.ok(Math.hypot(end.x - start.x - 150, end.y - start.y - 100) < 10, JSON.stringify({ start, end }));
    const saved = () => saves().at(-1)?.body.boardData?.variants[0].stepPositions.s?.r1;
    await expect.poll(saved).toBeTruthy();
    assert.ok(saved().x > 5 && saved().y > 5, JSON.stringify(saved()));
    await context.close();
  });

  test('das Spielfeld passt auch beim zweiten Öffnen genau in seinen Bereich', async () => {
    const { context, page } = await openEditor();
    const scale = () => page.evaluate(() => {
      const [pitch, area] = ['[data-pitch-container] canvas', '[data-pitch-container]'].map(selector => document.querySelector(selector).getBoundingClientRect());
      return Math.max(pitch.width / area.width, pitch.height / area.height);
    });
    await onPitch(page, 'R1');
    await expect.poll(scale).toBeCloseTo(1, 1);
    await page.getByRole('link', { name: 'Zurück zum Playbook' }).click();
    await page.getByRole('link', { name: /Ecke Alpha/ }).first().click();
    await page.locator('[data-pitch-container] canvas').first().waitFor();
    await expect.poll(scale).toBeCloseTo(1, 1);
    await context.close();
  });

  test('ein neuer Text ist ein einzelner Schritt und lässt sich zurücknehmen', async () => {
    const { context, page } = await openEditor();
    const text = value => onPitch(page, value);
    const position = await locate(page, 'Block');
    await page.mouse.click(position.x, position.y);
    const input = page.getByLabel('Text', { exact: true });
    await expect(input).toHaveValue('Block');
    await input.fill('');
    await input.pressSequentially('Sperre');
    await text('Sperre');
    const undo = page.getByTitle(/^Rückgängig/);
    await undo.click();
    await text('Block');
    await expect(undo).toBeDisabled();
    await context.close();
  });

  test('Rolle und Spieler lassen sich mit der Tastatur wählen', async () => {
    const { context, page, state } = await openEditor();
    const picker = page.getByRole('button', { name: 'Noch nicht zugewiesen' });
    await picker.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.type('Luca');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect.poll(() => state.writes.find(call => call.pathname.endsWith('/assignments'))?.body.playerId).toBe('p9');
    await expect(page.getByRole('button', { name: '#9 Luca Frei' })).toBeFocused();
    await page.getByRole('button', { name: 'Schütze', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Zur Rollenliste' })).toBeVisible();
    await context.close();
  });

  test('geleerte Angaben eines Spielers werden gelöscht, der Rest bleibt', async () => {
    const { context, page, state } = await openApp(browser, `${team}/players`, () => ({
      'GET ': () => ({ json: fixtureTeam }), 'GET /players': () => ({ json: players }), 'GET /invites': () => ({ json: [] }),
      'PATCH /players/p7': () => ({ json: players[0] }), 'PATCH /players/p9': () => ({ json: players[1] }),
    }));
    const dialog = page.getByRole('dialog');
    const field = name => dialog.locator('div', { has: page.locator(`> label:text-is("${name}")`) }).last().locator('input, textarea, select');
    await page.getByRole('button', { name: 'Bearbeiten: Robin Muster' }).click();
    for (const name of ['Trikotnummer', 'Grösse (cm)', 'Notizen']) await field(name).fill('');
    await dialog.getByRole('button', { name: 'Änderungen speichern' }).click();
    await expect(dialog).toBeHidden();
    assert.deepEqual(state.writes[0].body, { firstName: 'Robin', lastName: 'Muster', shirtNumber: null, dominantFoot: 'left', height: null,
      status: 'active', tags: [], headingStrength: 6, speed: 8, notes: null });

    // Der starke Fuss ist unbekannt und bleibt es, bis jemand ihn wählt.
    await page.getByRole('button', { name: 'Bearbeiten: Luca Frei' }).click();
    await field('Trikotnummer').fill('10');
    await dialog.getByRole('button', { name: 'Änderungen speichern' }).click();
    await expect(dialog).toBeHidden();
    assert.equal(state.writes[1].body.shirtNumber, 10);
    assert.equal(state.writes[1].body.dominantFoot, null);

    // Auch die Schnellerfassung in der Liste löscht einen geleerten Wert.
    const height = page.getByLabel('Grösse (cm) Robin Muster');
    await height.fill('');
    await height.blur();
    await expect.poll(() => state.writes[2]?.body).toEqual({ height: null, tags: [] });
    await context.close();
  });

  test('ein nicht gespeicherter Wert wird gemeldet und zurückgesetzt', async () => {
    const failed = () => ({ status: 500, json: { error: 'fixture failure' } });
    const { context, page } = await openApp(browser, `${team}/players`, () => ({
      'GET ': () => ({ json: fixtureTeam }), 'GET /players': () => ({ json: players }), 'GET /invites': () => ({ json: [] }),
      'PATCH /players/p7': failed, 'POST /invites': failed,
    }));
    const height = page.getByLabel('Grösse (cm) Robin Muster');
    await height.fill('190');
    await height.blur();
    await expect(page.getByText('Robin Muster wurde nicht gespeichert', { exact: true })).toBeVisible();
    await expect(height).toHaveValue('184');
    const foot = page.getByLabel('Fuss Robin Muster');
    await foot.selectOption('right');
    await expect(foot).toHaveValue('left');
    await page.getByRole('button', { name: 'Spieler einladen' }).click();
    await page.getByRole('button', { name: 'Einladungslink erstellen' }).click();
    await expect(page.getByText('Der Einladungslink wurde nicht geändert', { exact: true })).toBeVisible();
    await context.close();
  });

  test('am Handy ist jeder Spieler eine Karte: Antippen bearbeitet, Löschen steht im Fenster', async () => {
    const roster = structuredClone(players);
    let deletes = 0;
    const { context, page, state } = await openApp(browser, `${team}/players`, body => ({
      'GET ': () => ({ json: fixtureTeam }), 'GET /players': () => ({ json: state.writes.length ? roster.toReversed() : roster }), 'GET /invites': () => ({ json: [] }),
      'PATCH /players/p9': () => { Object.assign(roster[1], body); return { json: roster[1] }; },
      'DELETE /players/p9': () => {
        deletes += 1;
        if (deletes === 1) return { status: 500, json: { error: 'fixture failure' } };
        roster.splice(1, 1);
        return { status: 204 };
      },
    }), { width: 390 });
    const cards = page.locator('[data-tutorial="roster-cards"] button');
    await expect(cards).toHaveCount(2);
    await expect(page.locator('table')).toBeHidden();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await expect(cards.first()).toContainText('184 cm');
    await expect(cards.first()).not.toContainText('fehlt');
    for (const missing of ['Fuss fehlt', 'Grösse fehlt', 'Kopfball fehlt', 'Tempo fehlt']) await expect(cards.nth(1)).toContainText(missing);

    await cards.nth(1).click();
    const dialog = page.getByRole('dialog', { name: 'Spieler bearbeiten' });
    await dialog.getByLabel('Grösse (cm)').fill('179');
    await dialog.getByRole('button', { name: 'Änderungen speichern' }).click();
    await expect(dialog).toBeHidden();
    assert.equal(state.writes[0].body.height, 179);
    await expect(cards.nth(1)).toContainText('179 cm');

    // Scheitert das Löschen, bleibt das Fenster offen und der Spieler im Kader.
    await cards.nth(1).click();
    const remove = async () => {
      await dialog.getByRole('button', { name: 'Spieler löschen' }).click();
      await page.getByRole('button', { name: 'Entfernen', exact: true }).click();
    };
    await dialog.getByRole('button', { name: 'Spieler löschen' }).click();
    await page.getByRole('button', { name: 'Abbrechen' }).click();
    assert.equal(deletes, 0);
    await remove();
    await expect(page.getByText('Luca Frei wurde nicht gelöscht', { exact: true })).toBeVisible();
    await expect(dialog).toBeVisible();
    await remove();
    await expect(dialog).toBeHidden();
    await expect(cards).toHaveCount(1);

    await page.getByRole('button', { name: 'Spieler hinzufügen' }).click();
    await expect(page.getByRole('button', { name: 'Spieler löschen' })).toHaveCount(0);
    await context.close();
  });

  test('Einstellungen: geleerter Verein wird gelöscht, Initialen kommen aus der App', async () => {
    const { context, page, state } = await openApp(browser, '/settings', () => ({
      'GET /auth/user': () => ({ json: { user: { id: 'coach', firstName: 'Alex', lastName: 'Beispiel', email: 'alex@example.invalid' } } }),
      'GET /teams': () => ({ json: [fixtureTeam] }),
      'PATCH ': () => ({ json: fixtureTeam }),
    }));
    await expect(page.getByRole('main').getByText('AB', { exact: true })).toBeVisible();
    await expect(page.locator('img[src^="http"]')).toHaveCount(0);
    const club = page.locator('div', { has: page.locator('> label:text-is("Verein")') }).last().locator('input');
    await expect(club).toHaveValue('FC Fiktiv');
    await club.fill('');
    await page.getByRole('button', { name: 'Änderungen speichern' }).click();
    await expect.poll(() => state.writes.find(call => call.method === 'PATCH')?.body).toMatchObject({ clubName: null, coachName: 'Alex', logoUrl: null });
    await context.close();
  });
});
