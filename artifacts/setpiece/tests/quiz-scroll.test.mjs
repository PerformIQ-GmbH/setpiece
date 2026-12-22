import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from '@playwright/test';

// Echte Quizseite mit fiktiver API im Arbeitsspeicher, ohne Datenbank.
// Vite vorher auf 127.0.0.1 starten, siehe editor-audit.README.md.
const baseUrl = process.env.SETPIECE_EDITOR_TEST_URL ?? 'http://127.0.0.1:5189';
let browser;
before(async () => {
  assert.match(baseUrl, /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/);
  browser = await chromium.launch({ channel: process.env.SETPIECE_EDITOR_TEST_BROWSER });
});
after(() => browser?.close());

const options = ['Kurz', 'Ablage', 'Flanke', 'Kopfball', 'Kein Laufweg'].map((label, i) => ({ id: `o${i}`, label }));
const questions = [
  { id: 'q1', type: 'tap_zone', prompt: 'Tippe auf deine Startposition.' },
  { id: 'q2', type: 'choice', prompt: 'In welcher Phase beginnt dein erster Laufweg?', options },
  { id: 'q3', type: 'yes_no', prompt: 'Hast du deine Aufgabe verstanden?' },
];

for (const [width, height] of [[360, 640], [390, 780]]) {
  test(`Jede neue Frage und das Ergebnis stehen im Bild (${width} px)`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'de-CH' });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.route('**/api/**', route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/api/p/fixture/quiz') return route.fulfill({ json: route.request().method() === 'POST' ? { passed: false, score: 67, correct: 2, total: 3 } : { questions } });
      if (pathname === '/api/p/fixture') return route.fulfill({ json: { setPieces: [{ id: 'piece', title: 'Fiktive Ecke', category: 'offensive_corner_right', roles: [], assignments: [] }], players: [] } });
      return route.fulfill({ status: 404, json: { error: 'fixture route not found' } });
    });
    const visible = async locator => {
      await locator.waitFor();
      await page.waitForTimeout(500);
      const box = await locator.boundingBox();
      const header = await page.locator('header').first().boundingBox().catch(() => null);
      assert.ok(box.y >= (header ? header.y + header.height : 0) && box.y + box.height <= height, `ausserhalb des Bilds: ${JSON.stringify(box)}`);
    };
    const next = async name => {
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, 3000);
      await page.waitForTimeout(200);
      await page.getByRole('button', { name }).click();
    };
    await page.goto(new URL('/p/fixture/quiz?setPieceId=piece&playerId=p1', baseUrl).href);
    await visible(page.getByRole('heading', { name: questions[0].prompt }));
    await page.locator('svg.cursor-crosshair').click();
    await next('Nächste Frage');
    await visible(page.getByRole('heading', { name: questions[1].prompt }));
    await page.getByRole('button', { name: 'Flanke' }).click();
    await next('Nächste Frage');
    await visible(page.getByRole('heading', { name: questions[2].prompt }));
    await page.getByRole('button', { name: 'Ja' }).click();
    await next('Antworten abschicken');
    await page.getByText('Ergebnis').waitFor();
    assert.equal(await page.evaluate(() => scrollY), 0);
    await context.close();
  });
}
