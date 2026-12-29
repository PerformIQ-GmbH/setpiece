import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromDraft, markingPlayers, moveMarking, toDraft } from '../../artifacts/setpiece/src/lib/marking.ts';

const players = ['a', 'b', 'c', 'd'].map(id => ({ id }));
const pieces = [{ id: 'wehr', category: 'defensive_corner_left', assignments: [{ playerId: 'a' }, { playerId: 'b' }] }, { id: 'ecke', category: 'offensive_corner_left', assignments: [{ playerId: 'c' }] }];
const marking = [{ playerId: 'a', number: 9, hint: 'gross' }, { playerId: 'b', number: 4 }];
const swap = (pieceId, from, to) => ({ pieceId, before: { roleId: 'r', playerId: from, backupPlayerId: null }, playerId: to });

test('wer in der Abwehr eine Rolle oder schon einen Gegenspieler hat, steht zur Wahl', () => {
  assert.deepEqual(markingPlayers(pieces, players, []).map(p => p.id), ['a', 'b']);
  assert.deepEqual(markingPlayers(pieces, players, [{ playerId: 'd', number: 3 }]).map(p => p.id), ['a', 'b', 'd']);
});

test('Entwurf: hin und zurück gleich, leere Zeilen fallen weg, falsche Nummern werden abgelehnt', () => {
  assert.deepEqual(fromDraft(toDraft(marking), players), marking);
  assert.deepEqual(fromDraft({ a: { number: ' ', hint: '' }, b: { number: '7', hint: '  ' } }, players), [{ playerId: 'b', number: 7 }]);
  for (const number of ['', '0', '100', '9a', '-1']) assert.equal(fromDraft({ a: { number, hint: 'x' } }, players), null, number);
});

test('der Gegenspieler geht beim Tausch in der Abwehr mit, sonst nicht', () => {
  const moved = moveMarking(marking, [swap('wehr', 'a', 'c')], pieces);
  assert.deepEqual(moved, [{ playerId: 'c', number: 9, hint: 'gross' }, marking[1]]);
  assert.deepEqual(moveMarking(moved, [swap('wehr', 'a', 'c')], pieces, true), marking, 'und beim Zurückstellen zurück');
  assert.equal(moveMarking(marking, [swap('ecke', 'a', 'c')], pieces), marking);
  assert.equal(moveMarking(marking, [swap('wehr', 'a', 'b')], pieces), marking, 'niemand verliert seinen eigenen');
  assert.equal(moveMarking(marking, [swap('wehr', 'c', 'd')], pieces), marking);
});
