import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { expect } from '@playwright/test';
import { launch, openApp, team } from './app-page.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const player = { id: 'p1', teamId: 'fixture', firstName: 'Robin', lastName: 'Muster', shirtNumber: 7, status: 'active', tags: [] };
const teamLink = { id: 'l1', teamId: 'fixture', token: 'bestehend', matchdayScope: null, playerScope: null, allowedSetPieceIds: null, expiresAt: null, revokedAt: null, createdAt: '2026-12-01T10:00:00Z' };
const limit = { status: 403, json: { error: 'Plan limit reached', limit: 3, current: 3, entityType: 'share_links' } };

/** Editor mit einer Rolle. `fail` ersetzt einzelne Antworten, `share` stellt das Teilen des Geräts nach. */
async function editor({ width = 390, players = [player], assigned = true, links = [], fail = {}, share = true, status = 'draft', lang } = {}) {
  const server = { players, links, fail, invites: [] };
  const piece = {
    id: 'sp', teamId: 'fixture', title: 'Ecke Alpha', category: 'offensive_corner_left', status, versionNumber: 1, media: [],
    roles: [{ id: 'r1', name: 'Schütze', startPosition: { x: 2, y: 2 } }],
    assignments: assigned ? [{ id: 'a1', roleId: 'r1', playerId: 'p1' }] : [],
    boardData: { schemaVersion: 2, activeVariantId: 'v', defaultVariantId: 'v', requiredVariantIds: ['v'],
      variants: [{ id: 'v', name: 'Kurz', recognitionCue: '', teamSignal: '', roleTasks: {}, annotations: [], entities: [],
        steps: [{ id: 's', label: 'Phase 1', sortOrder: 0 }], stepPositions: {}, entityStepPositions: {} }] },
  };
  const app = await openApp(browser, `${team}/set-pieces/sp/editor${lang ? `?lang=${lang}` : ''}`, body => ({
    'GET ': () => ({ json: { id: 'fixture', name: 'Fiktivteam', tier: 'free', role: 'head_coach' } }),
    'GET /players': () => ({ json: server.players }),
    'GET /set-pieces': () => ({ json: [piece] }),
    'GET /set-pieces/sp': () => ({ json: piece }),
    'POST /set-pieces/sp/role-suggestions': () => ({ json: { roles: [] } }),
    'PATCH /set-pieces/sp': () => { Object.assign(piece, { boardData: body.boardData ?? piece.boardData, versionNumber: piece.versionNumber + 1 }); return { json: piece }; },
    'PATCH /set-pieces/sp/status': () => { piece.status = body.status; return { json: piece }; },
    'GET /share-links': () => ({ json: server.links }),
    'POST /share-links': () => { const link = { ...teamLink, id: 'l2', token: 'neu' }; server.links = [...server.links, link]; return { status: 201, json: link }; },
    'GET /invites': () => ({ json: server.invites }),
    'POST /invites': () => { const invite = { id: 'i1', token: 'einladung', expiresAt: null, revokedAt: null, maxUses: null, useCount: 0 }; server.invites.push(invite); return { status: 201, json: invite }; },
    ...server.fail,
  }), { width, height: 844 });
  await app.page.evaluate(on => {
    window.shared = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: on ? async data => { window.shared.push(data); } : undefined });
  }, share);
  const openButton = app.page.getByRole('button', { name: lang === 'fr' ? 'Envoyer aux joueurs' : 'An Spieler senden' });
  await openButton.click();
  return { ...app, server, piece, dialog: app.page.getByRole('dialog') };
}
const count = (state, key) => state.calls.filter(call => call === key).length;
const publishes = state => count(state, 'PATCH /set-pieces/sp/status');
const go = dialog => dialog.getByRole('button', { name: 'Veröffentlichen und Link holen' }).click();

describe('An Spieler senden', { concurrency: 4 }, () => {
  for (const width of [390, 1280]) {
    test(`vom Standard zum Teamlink bei ${width} Pixeln`, async () => {
      const { context, page, state, piece, dialog } = await editor({ width });
      assert.equal(publishes(state), 0, 'Öffnen allein veröffentlicht nichts');
      await go(dialog);
      await expect(dialog.getByRole('heading', { name: 'Bereit für den Teamchat' })).toBeFocused();
      await expect(dialog.getByText('/p/neu')).toBeVisible();
      assert.equal(piece.status, 'ready');
      const writes = state.writes.filter(write => !write.pathname.endsWith('/role-suggestions')).map(write => `${write.method} ${write.pathname.replace(team, '')}`);
      assert.deepEqual(writes, ['PATCH /set-pieces/sp', 'PATCH /set-pieces/sp/status', 'POST /share-links'], 'erst speichern, dann veröffentlichen, dann der Link');
      assert.deepEqual(state.writes.at(-1).body, {}, 'der Link gilt für alle Standards');
      await dialog.getByRole('button', { name: 'Teilen' }).click();
      const [shared] = await page.evaluate(() => window.shared);
      assert.match(shared.url, /\/p\/neu$/);
      assert.match(shared.text, /Fiktivteam/);
      const box = await dialog.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, 'das Fenster passt auf den Bildschirm');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(state.pageErrors, []);
      await context.close();
    });
  }

  test('ein bestehender Teamlink wird wiederverwendet, andere Links nicht', async () => {
    const { context, state, dialog } = await editor({ links: [
      { ...teamLink, id: 'a', token: 'spieltag', matchdayScope: 'm1' }, { ...teamLink, id: 'b', token: 'befristet', expiresAt: '2099-01-01T00:00:00Z' },
      { ...teamLink, id: 'c', token: 'widerrufen', revokedAt: '2026-12-02T00:00:00Z' }, { ...teamLink, id: 'd', token: 'einzeln', playerScope: ['p1'] }, teamLink,
    ] });
    await go(dialog);
    await expect(dialog.getByText('/p/bestehend')).toBeVisible();
    assert.equal(count(state, 'POST /share-links'), 0);
    await context.close();
  });

  for (const width of [390, 1280]) {
    test(`offene Rollen: Hinweis führt zur Zuteilung, Senden bleibt möglich, ${width} Pixel`, async () => {
      const { context, page, state, dialog } = await editor({ width, assigned: false });
      await expect(dialog.getByText('1 Rolle offen')).toBeVisible();
      await dialog.getByRole('button', { name: 'Rollen zuteilen' }).click();
      await expect(page.getByRole('heading', { name: 'An Spieler senden' })).toHaveCount(0);
      await expect(page.getByText('Schütze').last()).toBeVisible();
      assert.equal(publishes(state), 0);
      if (width === 390) { await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0); }
      await page.getByRole('button', { name: 'An Spieler senden' }).click();
      await dialog.getByRole('button', { name: 'Trotzdem senden' }).click();
      await expect(dialog.getByText('/p/neu')).toBeVisible();
      await context.close();
    });
  }

  test('ohne Spieler kommt zuerst die Einladung, veröffentlicht wird nichts', async () => {
    const { context, state, server, dialog } = await editor({ players: [], assigned: false });
    await expect(dialog.getByRole('heading', { name: 'Zuerst Spieler einladen' })).toBeVisible();
    await expect(dialog.getByText('/join/einladung')).toBeVisible();
    assert.equal(count(state, 'POST /invites'), 1);
    assert.equal(publishes(state) + count(state, 'POST /share-links'), 0);
    server.players = [player];
    await dialog.getByRole('button', { name: '1 Spieler ist dabei, weiter' }).click();
    await expect(dialog.getByRole('button', { name: 'Trotzdem senden' })).toBeVisible();
    await context.close();
  });

  test('ein Doppeltipp veröffentlicht nur einmal', async () => {
    const { context, state, dialog } = await editor();
    await dialog.getByRole('button', { name: 'Veröffentlichen und Link holen' }).evaluate(button => { button.click(); button.click(); });
    await expect(dialog.getByText('/p/neu')).toBeVisible();
    assert.equal(publishes(state), 1);
    assert.equal(count(state, 'POST /share-links'), 1);
    await context.close();
  });

  test('Speichern gescheitert: nichts veröffentlicht, kein Link, zweiter Versuch klappt', async () => {
    const { context, state, server, dialog } = await editor({ fail: { 'PATCH /set-pieces/sp': () => ({ status: 503, json: { error: 'unavailable' } }) } });
    await go(dialog);
    await expect(dialog.getByRole('alert')).toContainText('noch nicht gespeichert');
    assert.equal(publishes(state) + count(state, 'POST /share-links'), 0);
    server.fail = {};
    await go(dialog);
    await expect(dialog.getByText('/p/neu')).toBeVisible();
    await context.close();
  });

  test('an anderer Stelle geändert: statt des Fensters erscheint die bekannte Rückfrage', async () => {
    const { context, page, state, piece, dialog } = await editor({ fail: { 'PATCH /set-pieces/sp': () => ({ status: 409, json: { code: 'board_changed', error: 'changed' } }) } });
    piece.boardData.variants[0].teamSignal = 'Von einem anderen Gerät';
    await go(dialog);
    await expect(page.getByRole('alertdialog', { name: 'An anderer Stelle geändert' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'An Spieler senden' })).toHaveCount(0);
    assert.equal(publishes(state), 0);
    await context.close();
  });

  test('kein Recht: Assistenztrainer erfährt, wer senden darf', async () => {
    const { context, state, dialog } = await editor({ fail: { 'PATCH /set-pieces/sp/status': () => ({ status: 403, json: { error: 'Head coach access required' } }) } });
    await go(dialog);
    await expect(dialog.getByRole('alert')).toContainText('nur der Cheftrainer');
    assert.equal(count(state, 'POST /share-links'), 0);
    await context.close();
  });

  test('Linklimit erreicht: veröffentlicht, der Link lässt sich danach nochmals holen', async () => {
    const { context, state, server, dialog } = await editor({ fail: { 'POST /share-links': () => limit } });
    await go(dialog);
    await expect(dialog.getByRole('heading', { name: 'Veröffentlicht, aber noch ohne Link' })).toBeVisible();
    await expect(dialog.getByRole('alert')).toContainText('höchstens 3 Spielerlinks');
    server.fail = {};
    await dialog.getByRole('button', { name: 'Link nochmals holen' }).click();
    await expect(dialog.getByText('/p/neu')).toBeVisible();
    assert.equal(publishes(state), 1, 'nur der Link wird wiederholt');
    await context.close();
  });

  test('ohne Teilen-Funktion des Geräts öffnet der Knopf WhatsApp', async () => {
    const { context, dialog } = await editor({ share: false, width: 1280 });
    await go(dialog);
    const href = await dialog.getByRole('link', { name: 'WhatsApp' }).getAttribute('href');
    assert.match(decodeURIComponent(href), /^https:\/\/wa\.me\/\?text=.*\/p\/neu$/);
    await context.close();
  });

  test('auf Französisch', async () => {
    const { context, dialog } = await editor({ lang: 'fr' });
    await dialog.getByRole('button', { name: 'Publier et obtenir le lien' }).click();
    await expect(dialog.getByRole('heading', { name: 'Prêt pour le groupe de l’équipe' })).toBeVisible();
    await context.close();
  });
});
