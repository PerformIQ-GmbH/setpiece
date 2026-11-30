import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { drawRoleAssignments } from '../../artifacts/setpiece/src/utils/roleAssignmentsPdf.ts';

const require = createRequire(new URL('../../artifacts/setpiece/package.json', import.meta.url));
const { jsPDF } = require('jspdf');

test('role assignments print player and backup names, wrap and repeat the header on new A4 pages', () => {
  const pdf = new jsPDF('l', 'mm', 'a4');
  const calls = [];
  const text = pdf.text.bind(pdf);
  pdf.text = (value, x, y, ...options) => {
    calls.push({ value: Array.isArray(value) ? value.join(' ') : value, y, page: pdf.getCurrentPageInfo().pageNumber });
    return text(value, x, y, ...options);
  };
  const rows = Array.from({ length: 35 }, (_, i) => ({
    role: `Rolle ${i + 1}`,
    player: i % 2 ? 'Offen' : '#14 Alex Muster',
    backup: i === 1 ? '#8 Kim Beispiel' : 'Offen',
  }));
  rows[0].role = 'Langer Rollenname für einen Spielzug mit mehreren Aufgaben und Laufwegen am ersten Pfosten';
  drawRoleAssignments(pdf, 'Ecke kurz', 'Variante A', rows);
  assert.ok(pdf.getNumberOfPages() > 1);
  assert.equal(calls.filter(call => call.value === 'Rollenvergabe').length, pdf.getNumberOfPages());
  assert.equal(calls.filter(call => call.value === 'Ersatz').length, pdf.getNumberOfPages());
  assert.ok(calls.some(call => call.value === '#8 Kim Beispiel'));
  assert.ok(calls.some(call => call.value === 'Rolle 35' && call.page > 1));
  assert.ok(calls.every(call => call.y < 193));
  assert.ok(pdf.output('arraybuffer').byteLength > 0);
});
