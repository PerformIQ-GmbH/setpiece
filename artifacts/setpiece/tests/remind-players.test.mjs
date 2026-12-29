import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { expect } from '@playwright/test';
import { launch, openApp, team } from './app-page.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const teamLink = { id: 'l1', teamId: 'fixture', token: 'bestehend', matchdayScope: null, playerScope: null, allowedSetPieceIds: null, expiresAt: null, revokedAt: null, createdAt: '2026-12-01T10:00:00Z' };
const piece = { id: 'sp', teamId: 'fixture', title: 'Ecke Alpha', category: 'offensive_corner_left', status: 'ready', boardData: {}, media: [], roles: [], assignments: [] };

/** Seite «Aufgabenverständnis». Je Eintrag in `statuses` ein Spieler. */
async function readinessPage({ width = 390, statuses = ['not_opened', 'needs_review', 'opened', 'passed'], links = [], fail = {}, share = true, lang } = {}) {
  const server = { links, fail };
  const players = statuses.map((status, i) => ({
    player: { id: `p${i}`, teamId: 'fixture', firstName: 'Robin', lastName: `Muster${i}`, shirtNumber: i + 1, status: 'active', tags: [] },
    readiness: [{ id: `t${i}`, playerId: `p${i}`, setPieceId: 'sp', roleId: 'r', status, viewCount: 0 }],
  }));
  const n = status => statuses.filter(s => s === status).length;
  const summary = { total: statuses.length, notOpened: n('not_opened'), opened: n('opened'), passed: n('passed'), needsReview: n('needs_review') };
  const app = await openApp(browser, `${team}/readiness${lang ? `?lang=${lang}` : ''}`, () => ({
    'GET ': () => ({ json: { id: 'fixture', name: 'Fiktivteam', tier: 'team', role: 'head_coach' } }),
    'GET /readiness': () => ({ json: { summary, players } }),
    'GET /set-pieces': () => ({ json: [piece] }),
    'GET /matchdays': () => ({ json: [] }),
    'GET /share-links': () => ({ json: server.links }),
    'POST /share-links': () => { const link = { ...teamLink, token: 'neu' }; server.links = [link]; return { status: 201, json: link }; },
    ...server.fail,
  }), { width });
  await app.page.evaluate(on => {
    window.shared = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: on ? async data => { window.shared.push(data); } : undefined });
  }, share);
  return { ...app, server, dialog: app.page.getByRole('dialog'), text: app.page.getByTestId('reminder-text') };
}
const posts = state => state.calls.filter(call => call === 'POST /share-links').length;
const remind = page => page.getByRole('button', { name: /An offene Aufgaben erinnern/ }).click();

describe('An offene Aufgaben erinnern', { concurrency: 4 }, () => {
  for (const width of [390, 1280]) {
    test(`von der Anzahl zur fertigen Nachricht bei ${width} Pixeln`, async () => {
      const { context, page, state, dialog, text } = await readinessPage({ width });
      await expect(page.getByRole('button', { name: 'An offene Aufgaben erinnern (2)' })).toBeVisible();
      assert.equal(posts(state), 0, 'ohne Tipp entsteht kein Link');
      // Ein Filter ändert die Zahl nicht.
      await page.getByRole('button', { name: /Bestanden/ }).click();
      await remind(page);
      await expect(text).toHaveText(/^Fiktivteam: 2 Spieler haben ihre Aufgabe bei den Standards noch offen\. .* https?:\/\/\S+\/p\/neu$/);
      assert.doesNotMatch(await text.innerText(), /Robin|Muster/);
      assert.equal(posts(state), 1);
      await dialog.getByRole('button', { name: 'Teilen' }).click();
      const [shared] = await page.evaluate(() => window.shared);
      assert.equal(`${shared.text} ${shared.url}`, await text.innerText());
      const box = await dialog.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, 'das Fenster passt auf den Bildschirm');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS) await page.screenshot({ path: `${process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS}/remind-${width}.png` });
      assert.deepEqual(state.pageErrors, []);
      await context.close();
    });
  }

  test('Einzahl, bestehender Teamlink und WhatsApp ohne Teilen-Menü', async () => {
    const { context, page, state, dialog, text } = await readinessPage({ statuses: ['needs_review', 'passed'], links: [{ ...teamLink, id: 'a', token: 'einzeln', playerScope: ['p1'] }, teamLink], share: false });
    await remind(page);
    await expect(text).toHaveText(/1 Spieler hat seine Aufgabe .*\/p\/bestehend$/);
    assert.equal(posts(state), 0);
    const href = await dialog.getByRole('link', { name: 'WhatsApp' }).getAttribute('href');
    assert.equal(new URL(href).searchParams.get('text'), await text.innerText());
    await context.close();
  });

  test('«Nachricht kopieren» nimmt Text und Link', async () => {
    const { context, page, dialog, text } = await readinessPage();
    await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { window.copied = value; } } }); });
    await remind(page);
    await dialog.getByRole('button', { name: 'Nachricht kopieren' }).click();
    await expect(dialog.getByRole('button', { name: 'Nachricht kopiert' })).toBeVisible();
    assert.equal(await page.evaluate(() => window.copied), await text.innerText());
    await context.close();
  });

  test('ist niemand offen, gibt es keinen Knopf', async () => {
    const { context, page } = await readinessPage({ statuses: ['opened', 'passed'] });
    await expect(page.getByText('Muster0').first()).toBeAttached();
    await expect(page.getByRole('button', { name: /erinnern/ })).toHaveCount(0);
    await context.close();
  });

  test('fehlendes Recht wird erklärt, nach einer Störung geht es weiter', async () => {
    const { context, page, server, dialog, text } = await readinessPage({ fail: { 'POST /share-links': () => ({ status: 403, json: { error: 'Forbidden' } }) } });
    await remind(page);
    await expect(dialog.getByRole('alert')).toContainText('nur der Cheftrainer');
    server.fail = { 'POST /share-links': () => ({ status: 500, json: { error: 'kaputt' } }) };
    await dialog.getByRole('button', { name: 'Nochmals versuchen' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Prüfe die Verbindung');
    server.fail = {};
    await dialog.getByRole('button', { name: 'Nochmals versuchen' }).click();
    await expect(text).toHaveText(/\/p\/neu$/);
    await context.close();
  });

  test('auf Französisch', async () => {
    const { context, page, text } = await readinessPage({ lang: 'fr' });
    await page.getByRole('button', { name: 'Rappeler les missions ouvertes (2)' }).click();
    await expect(text).toHaveText(/^Fiktivteam : 2 joueurs ont encore une mission ouverte/);
    await context.close();
  });
});
