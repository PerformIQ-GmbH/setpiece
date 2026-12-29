import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

// Run against the local Vite server. All API routes are intercepted.
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5173';
const channel = process.env.SETPIECE_EDITOR_TEST_BROWSER;
const screenshots = process.env.SETPIECE_EDITOR_TEST_SCREENSHOTS;
const teamPath = '/teams/fixture-team';
const piecePath = `${teamPath}/set-pieces/fixture-standard`;
const aiPath = `/api${teamPath}/ai-drafts`;
const from = { x: 0.12, y: 0.17 };
const to = { x: 0.23, y: 0.31 };
const category = 'offensive_corner_left';
const draft = {
  title: 'Kurze Ecke am ersten Pfosten',
  category,
  description: 'Wir spielen flach zur Anspielstation.',
  roles: [{ id: 'role-1', name: 'Anspielstation', position: to, task: 'Zum Ball starten.' }],
  ball: from,
  opponents: [{ id: 'opponent-1', position: { x: 0.22, y: 0.27 } }],
  steps: [
    { label: 'Erster Kontakt', arrows: [{ id: 'arrow-1', kind: 'run', from, to, roleId: 'role-1' }] },
    { label: 'Rückraum', arrows: [] },
  ],
  uncertainties: [{ id: 'question-1', message: 'Abspiel oder Startbewegung?', stepIndex: 0, arrowId: 'arrow-1' }],
  suggestions: [{ id: 'idea-1', title: 'Rückraum sichern', detail: 'Eine Rolle bleibt hinter dem Ball.' }],
};
const initialVariant = {
  id: 'variant-original', name: 'Direkte Ecke', recognitionCue: '', teamSignal: '', roleTasks: {},
  annotations: [], entities: [], steps: [{ id: 'step-original', label: 'Ausführung', sortOrder: 0 }],
  stepPositions: { 'step-original': { 'role-existing': { x: 22, y: 31 } } }, entityStepPositions: {},
};
const newVariant = { ...initialVariant, id: 'variant-imported', name: draft.title, coachingNotes: 'Rückraum sichern' };
const standard = {
  id: 'fixture-standard', category, title: 'Ecken Übungsteam', status: 'ready', versionNumber: 7,
  roles: [{ id: 'role-existing', name: 'Kurze Absicherung', startPosition: { x: 22, y: 31 } }], assignments: [],
  boardData: { ...initialVariant, schemaVersion: 2, defaultVariantId: initialVariant.id, activeVariantId: initialVariant.id,
    requiredVariantIds: [initialVariant.id], variants: [initialVariant], publishedContent: { fixture: true } },
};

function checkWidth(page, width, dialog) {
  return page.evaluate(({ width, dialog }) => {
    const element = dialog ? document.querySelector('[role="dialog"]') : document.documentElement;
    return !!element && element.getBoundingClientRect().right <= width + 1 && element.scrollWidth <= element.clientWidth + 1;
  }, { width, dialog });
}

for (const width of [390, 1280]) {
  test(`Fotoimport und Variantenübergabe bei ${width} px`, async () => {
    assert.match(baseUrl, /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/);
    const browser = await chromium.launch({ channel });
    try {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width === 390, hasTouch: width === 390,
        reducedMotion: 'reduce', serviceWorkers: 'block' });
      const page = await context.newPage();
      await page.addInitScript(() => localStorage.setItem('setpiece-tour-v2', 'true'));
      const analysis = [];
      const saves = [];
      const patches = [];
      let imported = false;
      let releaseFirst;
      const firstRequest = new Promise(resolve => { releaseFirst = resolve; });

      await context.route(url => url.origin !== new URL(baseUrl).origin, route => route.abort());
      await context.route('**/api/**', async route => {
        const pathname = new URL(route.request().url()).pathname;
        const method = route.request().method();
        if (pathname === `${aiPath}/status`) {
          return route.fulfill({ json: { enabled: true, photoEnabled: true, textEnabled: true, freeTextEnabled: true, remaining: 5, limit: 5 } });
        }
        if (pathname === `${aiPath}/analyze`) {
          analysis.push(route.request().postDataJSON());
          if (analysis.length === 1) {
            await firstRequest;
            return route.abort().catch(() => {});
          }
          if (analysis.length === 2) return route.fulfill({ status: 503, json: { code: 'provider_unavailable' } });
          return route.fulfill({ json: { draft } });
        }
        if (pathname === aiPath || pathname === `${aiPath}/variants`) {
          saves.push(route.request().postDataJSON());
          if (pathname.endsWith('/variants')) {
            imported = true;
            return route.fulfill({ json: { id: standard.id, editorPath: `${piecePath}/editor`, variantId: newVariant.id } });
          }
          return route.fulfill({ json: { id: standard.id, editorPath: `${piecePath}/editor` } });
        }
        if (pathname === `/api${piecePath}`) {
          if (method === 'PATCH') patches.push(route.request().postDataJSON());
          return route.fulfill({ json: imported ? { ...standard, versionNumber: 8,
            boardData: { ...standard.boardData, variants: [initialVariant, newVariant] } } : standard });
        }
        if (pathname === '/api/auth/user') return route.fulfill({ json: { user: { id: 'fixture-user', firstName: 'Robin', email: 'robin@example.invalid' } } });
        if (pathname === '/api/admin/status') return route.fulfill({ json: { isPlatformAdmin: false } });
        if (pathname.endsWith('/role-suggestions')) return route.fulfill({ json: { roles: [] } });
        if (pathname === '/api/templates') return route.fulfill({ json: [
          { id: 'curated-corner', title: 'Kuratierte kurze Ecke', category, media: [], defaultRoles: [], description: 'Eine Bibliotheksvorlage für die kurze Ecke.' },
        ] });
        if (pathname === `/api${teamPath}`) return route.fulfill({ json: { id: 'fixture-team', name: 'Übungsteam', tier: 'team' } });
        return route.fulfill({ json: [] });
      });

      await page.goto(new URL(`${teamPath}/templates`, baseUrl).href, { waitUntil: 'domcontentloaded' });
      const importButton = page.getByRole('button', { name: 'Mit KI importieren' });
      await importButton.waitFor();
      assert.ok(await checkWidth(page, width, false));
      await importButton.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      assert.ok(await checkWidth(page, width, true));
      const png = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 840;
        canvas.height = 600;
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, 840, 600);
        context.fillStyle = '#173b30';
        context.fillRect(100, 100, 640, 400);
        return canvas.toDataURL('image/png').split(',')[1];
      });
      await dialog.getByLabel('Foto aufnehmen oder auswählen').setInputFiles({ name: 'skizze.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await expect(dialog.getByAltText('Ausschnitt der Skizze für die Analyse')).toBeVisible();
      await dialog.getByText('Ränder zuschneiden').click();
      await dialog.getByRole('slider', { name: /^Links/ }).focus();
      await page.keyboard.press('ArrowRight');
      await dialog.getByRole('button', { name: 'Drehen' }).click();
      const prepared = dialog.getByAltText('Ausschnitt der Skizze für die Analyse');
      await expect(prepared).toBeVisible();
      await expect.poll(() => prepared.evaluate(image => [image.naturalWidth, image.naturalHeight])).toEqual([600, 823]);
      await dialog.getByRole('button', { name: 'Vorschau erstellen' }).click();
      await expect.poll(() => analysis.length).toBe(1);
      await dialog.getByRole('button', { name: 'Analyse abbrechen' }).click();
      releaseFirst();
      await expect(dialog.getByRole('button', { name: 'Vorschau erstellen' })).toBeFocused();
      await dialog.getByRole('button', { name: 'Vorschau erstellen' }).click();
      await expect(dialog.getByRole('alert')).toContainText('KI-Dienst');
      await dialog.getByRole('button', { name: 'Erneut versuchen' }).click();
      await expect(dialog.getByRole('heading', { name: 'Entwurf prüfen' })).toBeFocused();
      if (screenshots) await page.screenshot({ path: path.join(screenshots, `ai-draft-preview-${width}.png`) });
      assert.equal(analysis[0].requestId, analysis[1].requestId);
      assert.notEqual(analysis[1].requestId, analysis[2].requestId);
      assert.equal(analysis[0].image.mimeType, 'image/jpeg');
      assert.match(analysis[0].image.data, /^\/9j\//);
      assert.ok(await checkWidth(page, width, true));
      if (width === 390) {
        const submit = await dialog.getByRole('button', { name: 'Als Entwurf übernehmen' }).boundingBox();
        assert.ok(submit && submit.y + submit.height < 900, 'die Übernahme bleibt im mobilen Dialog sichtbar');
      }
      const example = dialog.getByRole('link', { name: 'Kuratierte kurze Ecke (neuer Tab)' });
      const [library] = await Promise.all([context.waitForEvent('page'), example.click()]);
      await expect(library.getByRole('dialog').getByRole('heading', { name: 'Kuratierte kurze Ecke' })).toBeVisible();
      await library.close();
      await page.bringToFront();

      await dialog.getByRole('button', { name: '2. Rückraum' }).click();
      await expect(dialog.getByRole('img', { name: /Halbfeld, Rückraum/ })).toBeVisible();
      await dialog.getByRole('button', { name: '1. Erster Kontakt' }).click();
      await dialog.getByRole('combobox', { name: /Abspiel oder Startbewegung/ }).click();
      await page.getByRole('option', { name: 'Als Pass zeichnen' }).click();
      await expect(dialog.getByRole('heading', { name: 'Vorschau', exact: true })).toBeFocused();
      await expect(dialog.getByText('Offene Punkte in dieser Phase')).toHaveCount(0);
      await dialog.getByLabel(/Rückraum sichern/).check();
      await dialog.getByRole('button', { name: 'Als Entwurf übernehmen' }).click();
      await expect(page).toHaveURL(`${baseUrl.replace(/\/$/, '')}${piecePath}/editor`);
      assert.equal(saves[0].draft.steps[0].arrows[0].kind, 'pass');
      assert.deepEqual(saves[0].acceptedSuggestionIds, ['idea-1']);

      await page.getByText('Variante bearbeiten', { exact: true }).click();
      await page.getByRole('button', { name: 'Variante mit KI importieren' }).click();
      await dialog.getByRole('button', { name: 'Text', exact: true }).click();
      await dialog.getByLabel('Ablauf beschreiben oder Entwurf einfügen').fill('Kurzer Pass und anschliessend ein Lauf in den Rückraum.');
      await dialog.getByRole('button', { name: 'Vorschau erstellen' }).click();
      const variantSubmit = dialog.getByRole('button', { name: 'Variante übernehmen' });
      await expect(variantSubmit).toBeDisabled();
      await dialog.getByRole('combobox', { name: 'Bestehende Rolle für «Anspielstation»' }).click();
      await page.getByRole('option', { name: standard.roles[0].name }).click();
      await variantSubmit.click();
      const importedVariant = page.locator(`button[data-variant-id="${newVariant.id}"]`);
      await expect(importedVariant).toHaveAttribute('aria-pressed', 'true');
      await expect(importedVariant).toBeFocused();
      await expect(page.getByText('Coachinghinweise für diese Variante')).toBeVisible();
      assert.deepEqual(saves[1].roleMap, { 'role-1': 'role-existing' });
      assert.equal(saves[1].expectedVersion, standard.versionNumber);
      await new Promise(resolve => setTimeout(resolve, 2200));
      assert.deepEqual(patches, [], 'die Editorübergabe soll keine weiteren Änderungen speichern');
    } finally {
      await browser.close();
    }
  });
}

test('Einwurf aus Text auf dem ganzen Feld, auf Französisch', async () => {
  const browser = await chromium.launch({ channel });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.addInitScript(() => { localStorage.setItem('setpiece-tour-v2', 'true'); localStorage.setItem('setpiece-lang', 'fr'); });
    const analysis = [];
    await context.route(url => url.origin !== new URL(baseUrl).origin, route => route.abort());
    await context.route('**/api/**', route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === `${aiPath}/status`) return route.fulfill({ json: { enabled: true, photoEnabled: true, textEnabled: true, freeTextEnabled: true, remaining: 5, limit: 5 } });
      if (pathname === `${aiPath}/analyze`) {
        analysis.push(route.request().postDataJSON());
        return route.fulfill({ json: { draft: { ...draft, category: 'attacking_throw_in' } } });
      }
      if (pathname === '/api/auth/user') return route.fulfill({ json: { user: { id: 'fixture-user', firstName: 'Robin', email: 'robin@example.invalid' } } });
      if (pathname === '/api/admin/status') return route.fulfill({ json: { isPlatformAdmin: false } });
      if (pathname === `/api${teamPath}`) return route.fulfill({ json: { id: 'fixture-team', name: 'Übungsteam', tier: 'team' } });
      return route.fulfill({ json: [] });
    });
    await page.goto(new URL(`${teamPath}/templates`, baseUrl).href, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Importer avec l’IA' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Texte', exact: true }).click();
    await dialog.getByRole('combobox', { name: 'Type de combinaison' }).click();
    await page.getByRole('option', { name: 'Touche · Attaque' }).click();
    await expect(dialog.getByText('Sens de l’attaque dans la source')).toBeVisible();
    await dialog.getByRole('button', { name: 'Insérer un exemple' }).click();
    await dialog.getByRole('button', { name: 'Créer l’aperçu' }).click();
    await expect(dialog.getByRole('img', { name: /Terrain entier/ })).toBeVisible();
    assert.equal(analysis[0].category, 'attacking_throw_in');
    assert.equal(analysis[0].language, 'fr');
    assert.equal(JSON.parse(analysis[0].text).ball.x, 0);
    assert.ok(await checkWidth(page, 390, true));
    if (screenshots) await page.screenshot({ path: path.join(screenshots, 'ai-draft-throw-in-fr.png') });
  } finally {
    await browser.close();
  }
});
