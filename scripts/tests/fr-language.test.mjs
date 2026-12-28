import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureSignupAttribution, signupAttribution } from '../../artifacts/setpiece/src/lib/signup-attribution.ts';

function store() {
  const items = new Map();
  return { getItem: key => items.get(key) ?? null, setItem: (key, v) => items.set(key, v), removeItem: key => items.delete(key) };
}

test('French links preserve first-touch signup attribution and explicit preferences', async () => {
  globalThis.localStorage = store();
  globalThis.sessionStorage = store();
  globalThis.document = { referrer: '' };
  const url = new URL('https://example.org/register?lang=fr&utm_source=setpiece_playbook&utm_medium=email&utm_campaign=playbook01_fr_pilot100_a_club');
  url.replace = next => { url.href = next; };
  globalThis.window = { location: url, navigator: { language: 'de-CH' } };
  const locale = n => import('../../artifacts/setpiece/src/lib/i18n.ts?run=' + n);
  localStorage.setItem('setpiece-lang', 'de');
  const first = await locale(1);
  assert.equal(first.LANG, 'fr');
  assert.equal(first.getLangSetting(), 'de');
  captureSignupAttribution();
  first.setLangSetting('fr');
  assert.equal(url.searchParams.has('lang'), false);
  assert.equal(url.searchParams.get('utm_medium'), 'email');
  url.search = '?lang=de&utm_campaign=second';
  assert.equal((await locale(2)).LANG, 'de');
  url.search = '';
  captureSignupAttribution();
  assert.equal(signupAttribution().signupUtmCampaign, 'playbook01_fr_pilot100_a_club');
  assert.equal((await locale(3)).LANG, 'de');
  globalThis.sessionStorage = store();
  assert.equal((await locale(4)).LANG, 'fr');
  localStorage.removeItem('setpiece-lang');
  window.navigator.language = 'fr-CH';
  assert.equal((await locale(5)).LANG, 'fr');
  window.navigator.language = 'it-CH';
  assert.equal((await locale(6)).LANG, 'en');
  url.search = '?lang=fr';
  globalThis.sessionStorage = null;
  assert.equal((await locale(7)).LANG, 'fr');
});
