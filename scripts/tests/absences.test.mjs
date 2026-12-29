import test from 'node:test';
import assert from 'node:assert/strict';
import { absentTakers, findAbsences, mergeSwaps, pickReplacements, substitution, withoutAbsentTakers } from '../../artifacts/setpiece/src/lib/absences.ts';

const player = (id, status = 'active') => ({ id, firstName: id, lastName: 'Muster', status });
const piece = (id, ...roles) => ({
  id, title: id, roles: roles.map(([roleId]) => ({ id: roleId, name: roleId })),
  assignments: roles.filter(r => r[1]).map(([roleId, playerId, backupPlayerId = null]) => ({ roleId, playerId, backupPlayerId })),
});
const players = [player('a', 'injured'), player('b'), player('c'), player('d'), player('e'), player('f')];
const squad = { starters: ['b', 'c'], bench: ['d', 'e'] };

test('injured players and players outside the saved squad are absent, without a squad only the status counts', () => {
  const pieces = [piece('Ecke', ['r1', 'a'], ['r2', 'b'], ['r3', 'f'], ['r4'])];
  assert.deepEqual(findAbsences(pieces, players, squad).map(a => [a.roleId, a.reason]), [['r1', 'injured'], ['r3', 'not_in_squad']]);
  assert.deepEqual(findAbsences(pieces, players, null).map(a => a.roleId), ['r1']);
  assert.deepEqual(findAbsences(pieces, players, { starters: [], bench: [] }).map(a => a.roleId), ['r1']);
});

test('the available backup comes first, then the best starter, never twice in one set piece', () => {
  const pieces = [piece('Ecke', ['r1', 'a'], ['r2', 'f', 'c'], ['r3', 'b'])];
  const absences = findAbsences(pieces, players, squad);
  assert.deepEqual(pickReplacements(absences, pieces, players, squad, { r1: ['c', 'e', 'd'] }), { r1: 'e', r2: 'c' });
  const open = [piece('Ecke', ['r1', 'a', 'f'])];
  assert.deepEqual(pickReplacements(findAbsences(open, players, squad), open, players, squad, { r1: ['e', 'c', 'b'] }), { r1: 'c' }, 'absent backup is no replacement');
});

test('nobody free means no proposal', () => {
  const pieces = [piece('Ecke', ['r1', 'a'], ['r2', 'b'])];
  assert.deepEqual(pickReplacements(findAbsences(pieces, players, { starters: ['b'], bench: [] }), pieces, players, { starters: ['b'], bench: [] }), {});
});

test('a substitute takes every role, except where they already have one', () => {
  const pieces = [piece('Ecke', ['r1', 'b'], ['r2', 'c']), piece('Freistoss', ['r3', 'b'], ['r4', 'd']), piece('Einwurf', ['r5', 'c'])];
  const { swaps, blocked } = substitution(pieces, 'b', 'd');
  assert.deepEqual(swaps.map(s => [s.pieceId, s.before.roleId, s.playerId]), [['Ecke', 'r1', 'd']]);
  assert.deepEqual(blocked.map(p => p.id), ['Freistoss']);
});

test('undo returns to the first line-up, a role swapped back needs none', () => {
  const swap = (from, to, backupPlayerId = null) => ({ pieceId: 'Ecke', before: { roleId: 'r1', playerId: from, backupPlayerId }, playerId: to });
  const twice = mergeSwaps([swap('b', 'c', 'e')], [swap('c', 'd', 'b')]);
  assert.deepEqual(twice, [swap('b', 'd', 'e')]);
  assert.deepEqual(mergeSwaps(twice, [swap('d', 'b', 'c')]), []);
});

test('absent takers leave the list in order', () => {
  const withTakers = { ...squad, takers: { penalty: ['a', 'b', 'f'], directFreeKick: ['c'] } };
  assert.deepEqual(absentTakers(withTakers, players).map(t => [t.kind, t.index]), [['penalty', 0], ['penalty', 2]]);
  assert.deepEqual(withoutAbsentTakers(withTakers, players), { ...squad, takers: { penalty: ['b'], directFreeKick: ['c'] } });
});
