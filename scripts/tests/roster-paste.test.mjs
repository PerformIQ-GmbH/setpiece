import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRoster, rosterStates } from '../../artifacts/setpiece/src/lib/rosterPaste.ts';

// Nur erfundene Personen.
const short = text => parseRoster(text).map(r => [r.firstName, r.lastName, r.number, r.foot]);

test('Listen aus Nachrichten: Nummer vorne, hinten oder gar nicht', () => {
  assert.deepEqual(short('7 Robin Muster\n#9 Kim Beispiel\n10. Sascha van Test\n(11) Mika Probe\nNr. 4 Jona Fiktiv\n\n  \n12 - Luca Muster-Frei'), [
    ['Robin', 'Muster', '7', null], ['Kim', 'Beispiel', '9', null], ['Sascha', 'van Test', '10', null], ['Mika', 'Probe', '11', null], ['Jona', 'Fiktiv', '4', null], ['Luca', 'Muster-Frei', '12', null]]);
  assert.deepEqual(short('Robin Muster 7\r\nKim Beispiel (9)\r\nSascha Test - 10\r\n- Mika Probe\r\n• Jona Fiktiv (C) #4'), [
    ['Robin', 'Muster', '7', null], ['Kim', 'Beispiel', '9', null], ['Sascha', 'Test', '10', null], ['Mika', 'Probe', '', null], ['Jona', 'Fiktiv', '4', null]]);
  assert.deepEqual(short('1. Robin Muster 7\n2. Kim Beispiel 9'), [['Robin', 'Muster', '7', null], ['Kim', 'Beispiel', '9', null]], 'vorne steht nur die Zeilennummer');
});

test('Nachname zuerst und Fuss', () => {
  assert.deepEqual(short('Muster, Robin\n7 Beispiel, Kim\nTest, Sascha 10\nMUSTER Mika\nFREI TEST Jona 3'), [
    ['Robin', 'Muster', '', null], ['Kim', 'Beispiel', '7', null], ['Sascha', 'Test', '10', null], ['Mika', 'MUSTER', '', null], ['Jona', 'FREI TEST', '3', null]]);
  assert.deepEqual(short('7 Robin Muster links\nKim Beispiel (rechts)\nSascha Test beidfüßig\nMika Links'), [
    ['Robin', 'Muster', '7', 'left'], ['Kim', 'Beispiel', '', 'right'], ['Sascha', 'Test', '', 'both'], ['Mika', 'Links', '', null]]);
});

test('Excel mit und ohne Kopfzeile', () => {
  assert.deepEqual(short('Nr.\tName\tVorname\tJahrgang\tFuss\n7\tMuster\tRobin\t2009\tlinks\n\tBeispiel\tKim\t2010\tgauche'), [
    ['Robin', 'Muster', '7', 'left'], ['Kim', 'Beispiel', '', 'left']]);
  assert.deepEqual(short('Spieler;Trikot\nRobin Muster;7\nBeispiel, Kim;9'), [['Robin', 'Muster', '7', null], ['Kim', 'Beispiel', '9', null]]);
  assert.deepEqual(short('7\tRobin\tMuster\t12.03.2009\trechts\nTorwart\tKim\tBeispiel\t1\tkim@example.invalid'), [['Robin', 'Muster', '7', 'right'], ['Kim', 'Beispiel', '1', null]]);
  assert.deepEqual(short('Robin Muster\tVerteidiger\t5\nRobin,Muster,7'), [['Robin', 'Muster', '5', null], ['Robin', 'Muster', '7', null]]);
  assert.deepEqual(short('Name\nRobin Muster'), [['Robin', 'Muster', '', null]]);
  assert.deepEqual(parseRoster(' \n\n'), []);
});

test('Bekannte Spieler werden erkannt statt verdoppelt', () => {
  const players = [{ id: 'a', firstName: 'Zoé', lastName: 'Muster', shirtNumber: 7 }, { id: 'b', firstName: 'Kim', lastName: 'Beispiel', shirtNumber: null },
    { id: 'c', firstName: 'Mika', lastName: 'Test', shirtNumber: 3 }, { id: 'd', firstName: 'Mika', lastName: 'Test', shirtNumber: 4 }];
  const row = (firstName, lastName, number = '') => ({ firstName, lastName, number, foot: null });
  const states = rosterStates([row('zoe', 'MUSTER', '7'), row('Muster', 'Zoé'), row('Beispiel', 'Kim', '9'), row('Mika', 'Test', '5'), row('Jona', 'Neu', '8'), row('Jona', 'Neu', '12'), row('Einzel', ''), row('Zu', 'Gross', '123'), row('Null', 'Nummer', '0')], players);
  assert.deepEqual(states.map(s => s.kind), ['known', 'twice', 'number', 'known', 'new', 'twice', 'incomplete', 'incomplete', 'incomplete']);
  assert.equal(states[2].player.id, 'b');
});
