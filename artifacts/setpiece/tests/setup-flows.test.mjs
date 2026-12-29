import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { launch, openApp } from './app-page.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const template = {
  id: 'tpl', slug: 'demo-corner', title: 'Fiktive Vorlage', category: 'offensive_corner_left', description: 'Kurz erklärt.', boardData: {}, media: [],
  defaultRoles: [{ name: 'Schütze' }], profile: { level: 'easy', against: [], juniors: true, needsHeader: false, effort: 'low', pros: ['Schnell gelernt'], cons: ['Leicht zu lesen'], tip: 'Kurz üben.', basis: 'Erfunden' },
};

/** Trainer richtet ein Team ein. `teams` wächst mit jedem POST, damit ein doppeltes Team auffällt. */
async function onboarding({ brokenDetails = 0, slow = 0 } = {}) {
  const teams = [];
  let failures = brokenDetails;
  const roles = [{ id: 'r1', name: 'Schütze' }, { id: 'r2', name: 'Erster Pfosten' }];
  const app = await openApp(browser, '/onboarding', body => ({
    'GET /teams': () => ({ json: teams }),
    'POST /teams': async () => {
      await new Promise(resolve => setTimeout(resolve, slow));
      teams.push({ id: teams.length ? `extra-${teams.length}` : 'fixture', name: body.name, tier: 'free' });
      return { status: 201, json: teams.at(-1) };
    },
    'GET ': () => ({ json: teams[0] }),
    'POST /invites': () => ({ status: 201, json: { id: 'i1', token: 'einladung' } }),
    'GET /templates': () => ({ json: [template] }),
    'GET /players': () => ({ json: [] }), 'GET /set-pieces': () => ({ json: [] }), 'GET /matchdays': () => ({ json: [] }),
    'POST /players': () => ({ status: 201, json: { id: 'p1', ...body } }),
    'POST /set-pieces': () => ({ status: 201, json: { id: 'sp', title: body.title } }),
    'DELETE /set-pieces/sp': () => ({ status: 204, body: '' }),
    'GET /set-pieces/sp': () => (failures-- > 0 ? { status: 503, json: { error: 'unavailable' } } : { json: { id: 'sp', title: 'Fiktive Vorlage', roles, assignments: [] } }),
  }), { width: 390 });
  return { ...app, teams };
}
const nameTeam = page => page.getByLabel('Wie heisst dein Team?').fill('FC Beispiel U15');

describe('Einrichtung und Beitritt', { concurrency: 4 }, () => {
test('Neu laden nach dem Anlegen führt ins Team statt zu einem zweiten Team', async () => {
  const { context, page, state, teams } = await onboarding();
  await nameTeam(page);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByText('/join/einladung').waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Deine Spieler' }).count(), 1, 'die Einrichtung läuft ohne Unterbruch weiter');
  await page.reload();
  await page.waitForURL('**/teams/fixture');
  await page.getByRole('heading', { name: 'FC Beispiel U15' }).waitFor();
  assert.equal(teams.length, 1);
  assert.deepEqual(state.pageErrors, []);
  await context.close();
});

test('Zweimal Enter legt nur ein Team an', async () => {
  const { context, page, teams } = await onboarding({ slow: 300 });
  await nameTeam(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.getByText('/join/einladung').waitFor();
  assert.equal(teams.length, 1);
  await context.close();
});

test('Nach einem Ladefehler führt der zweite Versuch zur Rollenverteilung', async () => {
  const { context, page, state } = await onboarding({ brokenDetails: 1 });
  await nameTeam(page);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByLabel('Vorname').first().fill('Robin');
  await page.getByLabel('Nachname').first().fill('Muster');
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByRole('button', { name: 'Wählen', exact: true }).click();
  const next = page.getByRole('button', { name: 'Weiter', exact: true });
  await next.click();
  await page.getByRole('alert').getByText(/nochmals/).waitFor();
  await next.click();
  await page.getByRole('heading', { name: 'Rollen verteilen' }).waitFor();
  await page.getByText('Erster Pfosten').waitFor();
  assert.equal(state.calls.filter(c => c === 'DELETE /set-pieces/sp').length, 1, 'der halbe Entwurf bleibt nicht liegen');
  await context.close();
});

test('Beim zweiten Gratisteam nennt das Dashboard den Weg zum Tarif', async () => {
  const { context, page } = await openApp(browser, '/dashboard', () => ({
    'GET /teams': () => ({ json: [{ id: 'fixture', name: 'FC Beispiel U15', tier: 'free' }] }),
    'POST /teams': () => ({ status: 403, json: { error: 'Plan limit reached', limit: 1, current: 1, tier: 'free', entityType: 'teams' } }),
  }), { width: 390 });
  await page.getByRole('button', { name: 'Team erstellen' }).click();
  await page.getByLabel('Teamname').fill('FC Beispiel U17');
  await page.getByRole('dialog').getByRole('button', { name: 'Team erstellen' }).click();
  await page.getByRole('alert').getByText(/ein Team dabei.*«Preise»/).waitFor();
  await context.close();
});

test('Ein alter Bestätigungslink lässt sich auch angemeldet neu anfordern', async () => {
  const { context, page, state } = await openApp(browser, '/login?error=expired_verification', () => ({
    'POST /auth/resend-verification': () => ({ json: { message: 'ok' } }),
  }), { width: 390 });
  await page.getByRole('alert').getByText(/Bestätigungslink ist abgelaufen/).waitFor();
  await page.getByRole('button', { name: 'Neuen Bestätigungslink senden' }).click();
  await page.getByText(/ein neuer Link unterwegs/).waitFor();
  assert.deepEqual(state.writes.map(write => write.body), [{ email: 'alex@example.invalid' }]);
  await context.close();
});

test('Bei vollem Kader erfährt der Spieler, was zu tun ist', async () => {
  const { context, page } = await openApp(browser, '/join/einladung', () => ({
    'GET /join/einladung': () => ({ json: { teamName: 'FC Beispiel U15', clubName: null, alreadyJoined: false } }),
    'POST /join/einladung': () => ({ status: 403, json: { error: 'Team player limit reached' } }),
  }), { width: 390 });
  await page.getByLabel('Vorname').fill('Robin');
  await page.getByLabel('Nachname').fill('Muster');
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByLabel('Grösse (cm)').fill('178');
  await page.getByRole('button', { name: 'Rechts' }).click();
  await page.getByRole('button', { name: 'Kopfball 3 von 5' }).click();
  await page.getByRole('button', { name: 'Tempo 3 von 5' }).click();
  await page.getByRole('group', { name: 'Was machst du bei Standards gern?' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Dem Kader beitreten' }).click();
  await page.getByRole('alert').getByText(/Kader ist voll.*Trainer/).waitFor();
  await context.close();
});
});
