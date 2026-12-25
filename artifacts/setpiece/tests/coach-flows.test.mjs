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

describe('Editor, Kader und Einstellungen', { concurrency: 3 }, () => {
  test('ein neuer Text ist ein einzelner Schritt und lässt sich zurücknehmen', async () => {
    const { context, page } = await openEditor();
    const text = value => page.waitForFunction(value => window.Konva?.stages[0]?.find('Text').some(node => node.text() === value), value);
    await text('Block');
    const position = await page.evaluate(() => {
      const stage = window.Konva.stages[0];
      const box = stage.find('Text').find(node => node.text() === 'Block').getClientRect();
      const { left, top } = stage.getContent().getBoundingClientRect();
      return { x: left + box.x + box.width / 2, y: top + box.y + box.height / 2 };
    });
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
    await page.getByRole('button', { name: 'Edit Robin Muster' }).click();
    for (const name of ['Shirt No.', 'Height (cm)', 'Notes']) await field(name).fill('');
    await dialog.getByRole('button', { name: 'Save Changes' }).click();
    await expect(dialog).toBeHidden();
    assert.deepEqual(state.writes[0].body, { firstName: 'Robin', lastName: 'Muster', shirtNumber: null, dominantFoot: 'left', height: null,
      status: 'active', tags: [], headingStrength: 6, speed: 8, notes: null });

    // Der starke Fuss ist unbekannt und bleibt es, bis jemand ihn wählt.
    await page.getByRole('button', { name: 'Edit Luca Frei' }).click();
    await field('Shirt No.').fill('10');
    await dialog.getByRole('button', { name: 'Save Changes' }).click();
    await expect(dialog).toBeHidden();
    assert.equal(state.writes[1].body.shirtNumber, 10);
    assert.equal(state.writes[1].body.dominantFoot, null);

    // Auch die Schnellerfassung in der Liste löscht einen geleerten Wert.
    const height = page.getByLabel('Height (cm) Robin Muster');
    await height.fill('');
    await height.blur();
    await expect.poll(() => state.writes[2]?.body).toEqual({ height: null, tags: [] });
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
    const club = page.locator('div', { has: page.locator('> label:text-is("Club Name")') }).last().locator('input');
    await expect(club).toHaveValue('FC Fiktiv');
    await club.fill('');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect.poll(() => state.writes.find(call => call.method === 'PATCH')?.body).toMatchObject({ clubName: null, coachName: 'Alex', logoUrl: null });
    await context.close();
  });
});
