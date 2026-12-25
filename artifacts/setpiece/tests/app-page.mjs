import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

// Echte Seiten mit fiktiver API im Arbeitsspeicher, ohne Datenbank.
// Vite vorher auf 127.0.0.1 starten, siehe editor-audit.README.md.
export const team = '/teams/fixture';
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5189';

export function launch() {
  assert.match(baseUrl, /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/);
  return chromium.launch({ channel: process.env.SETPIECE_EDITOR_TEST_BROWSER });
}

/**
 * `replies(body)` liefert Antworten nach «METHODE /pfad», Pfade des Teams ohne `/teams/fixture`.
 * Alle Aufrufe stehen in `state.calls`, Schreibzugriffe mit Inhalt in `state.writes`.
 */
export async function openApp(browser, url, replies, { width = 1280, ...options } = {}) {
  const state = { calls: [], writes: [], pageErrors: [] };
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: true, locale: 'de-CH', ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', error => state.pageErrors.push(error.message));
  await page.addInitScript(() => {
    // Geführte Touren würden die Bedienung überdecken.
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) { return key.includes('tour') ? 'true' : get.call(this, key); };
  });
  await page.route('**/api/**', async route => {
    const request = route.request(), method = request.method();
    const pathname = new URL(request.url()).pathname.replace('/api', '');
    const body = method === 'GET' ? null : request.postDataJSON();
    const key = `${method} ${pathname.replace(team, '')}`;
    state.calls.push(key);
    if (body) state.writes.push({ method, pathname, body });
    const known = {
      'GET /auth/user': () => ({ json: { user: { id: 'coach', firstName: 'Alex', email: 'alex@example.invalid' } } }),
      'GET /admin/status': () => ({ json: { isPlatformAdmin: false } }),
      ...replies(body),
    };
    return route.fulfill(await known[key]?.() ?? { status: 404, json: { error: 'fixture route not found' } });
  });
  await page.goto(new URL(url, baseUrl).href, { waitUntil: 'domcontentloaded' });
  return { context, page, state };
}
