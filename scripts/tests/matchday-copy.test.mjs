import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byNewest, lastMatch } from '../../artifacts/setpiece/src/lib/matchdayCopy.ts';

const now = Date.parse('2026-10-10T12:00:00Z');
const match = (id, date, createdAt = '2026-08-01T10:00:00Z') => ({ id, date, createdAt });

test('Vorgewählt ist das letzte gespielte Spiel, nicht das nächste', () => {
  const matches = [match('alt', '2026-09-01T00:00:00Z'), match('naechstes', '2026-10-17T00:00:00Z'), match('letztes', '2026-10-03T00:00:00Z'), match('ohne', null)];
  assert.equal(lastMatch(matches, now).id, 'letztes');
  assert.deepEqual(byNewest(matches).map(m => m.id), ['naechstes', 'letztes', 'alt', 'ohne']);
  assert.equal(lastMatch([matches[1]], now).id, 'naechstes');
  assert.equal(lastMatch([], now), undefined);
});
