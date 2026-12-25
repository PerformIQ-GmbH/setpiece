import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, expect } from '@playwright/test';

// Nach einem Release gibt es die Dateien der alten Version nicht mehr. Wer die App noch
// offen hat, bekommt beim nächsten Seitenwechsel einen 404 auf den Seitenteil.
// Vite vorher auf 127.0.0.1 starten, siehe editor-audit.README.md.
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5189';
let browser;

before(async () => {
  assert.match(baseUrl, /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/);
  browser = await chromium.launch({ channel: process.env.SETPIECE_EDITOR_TEST_BROWSER });
});
after(() => browser?.close());

/** `missing`: So oft fehlt der Seitenteil der Startseite. */
async function openHomeAfterRelease(missing) {
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'de-CH' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const state = { missing, loads: 0 };
  page.on('domcontentloaded', () => { state.loads++; });
  await page.route('**/api/**', route => route.fulfill({ json: { user: null } }));
  await page.route('**/src/pages/Landing.tsx*', route => state.missing-- > 0 ? route.fulfill({ status: 404, body: 'Not Found' }) : route.continue());
  await page.goto(new URL('/kontakt', baseUrl).href);
  await page.locator('a[href="/"]').first().click();
  return { context, page, state, home: page.getByRole('heading', { level: 1, name: /Rollen verstehen/ }) };
}

test('fehlt ein Seitenteil nach einem Release, lädt die App einmal neu und zeigt die Seite', async () => {
  const { context, page, state, home } = await openHomeAfterRelease(1);
  await expect(home).toBeVisible();
  await expect(page).toHaveURL(new URL('/', baseUrl).href);
  assert.equal(state.loads, 2);
  await context.close();
});

test('bleibt der Seitenteil weg, steht dort eine Meldung mit Knopf statt einer leeren Seite', async () => {
  const { context, page, state, home } = await openHomeAfterRelease(Infinity);
  await expect(page.getByRole('heading', { name: 'Die Seite konnte nicht geladen werden' })).toBeVisible();
  await page.waitForTimeout(500);
  assert.equal(state.loads, 2, 'kein endloses Neuladen');
  state.missing = 0;
  await page.getByRole('button', { name: 'Seite neu laden' }).click();
  await expect(home).toBeVisible();
  await context.close();
});
