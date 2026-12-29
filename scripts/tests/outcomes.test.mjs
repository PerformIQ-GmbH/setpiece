import test from 'node:test';
import assert from 'node:assert/strict';
import { listOpponents, matchOfToday, matchRecord, NO_MATCH, OPEN_OPPONENT, opponentKey } from '../../artifacts/setpiece/src/lib/outcomes.ts';

const outcome = (id, result, extra = {}) => ({ id, at: '2026-12-29T18:00:00Z', result, ...extra });
const piece = (id, category, outcomes) => ({ id, title: id, category, boardData: { outcomes } });
const matches = [{ id: 'm1', opponent: 'FC Muster', date: '2026-12-05T00:00:00.000Z' }, { id: 'm2', opponent: ' fc  muster ', date: null }, { id: 'm3', opponent: null, date: null }];

test('older results without a match stay in the record and are listed as such', () => {
  const pieces = [piece('Ecke', 'offensive_corner_left', [outcome('a', 'goal'), outcome('b', 'none', { matchdayId: 'm1' })])];
  assert.deepEqual(matchRecord(pieces, matches)[0].sum, { goals: 1, chances: 0, total: 2 });
  assert.deepEqual(listOpponents(pieces, matches).map(o => o.key), [opponentKey('FC Muster'), NO_MATCH]);
  assert.equal(matchRecord(pieces, matches, { opponent: NO_MATCH })[0].sum.total, 1);
});

test('one opponent despite spelling; a renamed one follows the matchday; a deleted matchday keeps its copy', () => {
  const pieces = [piece('Ecke', 'offensive_corner_left', [
    outcome('a', 'goal', { matchdayId: 'm1', opponent: 'Tippfehler' }),
    outcome('b', 'chance', { matchdayId: 'm2', opponent: 'fc muster' }),
    outcome('c', 'goal', { matchdayId: 'deleted', opponent: 'FC MUSTER' }),
    outcome('d', 'none', { matchdayId: 'm3' }),
  ])];
  assert.deepEqual(listOpponents(pieces, matches).map(o => o.key), [opponentKey('FC Muster'), OPEN_OPPONENT]);
  const [attack] = matchRecord(pieces, matches, { opponent: opponentKey('FC Muster') });
  assert.deepEqual(attack.sum, { goals: 2, chances: 1, total: 3 });
  assert.equal(matchRecord(pieces, matches, { opponent: opponentKey('FC Muster'), exceptMatch: 'm1' })[0].sum.goals, 1);
});

test('conceded goals never count as own goals', () => {
  const groups = matchRecord([
    piece('Abwehrecke', 'defensive_corner_left', [outcome('a', 'goal')]),
    piece('Freistoss', 'direct_free_kick_central', [outcome('b', 'goal'), outcome('c', 'goal')]),
    piece('Leer', 'attacking_throw_in', []),
  ], matches);
  assert.deepEqual(groups.map(g => [g.side, g.sum.goals, g.pieces.map(p => p.id)]), [['attack', 2, ['Freistoss']], ['defense', 1, ['Abwehrecke']]]);
});

test('only a single match today is preselected', () => {
  const now = new Date(2026, 11, 5, 23, 30);
  assert.equal(matchOfToday(matches, now)?.id, 'm1');
  assert.equal(matchOfToday([...matches, { ...matches[0], id: 'm4' }], now), undefined);
  assert.equal(matchOfToday(matches, new Date(2026, 11, 6)), undefined);
});
