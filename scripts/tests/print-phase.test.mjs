import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { addPrintPhase } from '../../artifacts/setpiece/src/utils/printPhase.ts';

const require = createRequire(new URL('../../artifacts/setpiece/package.json', import.meta.url));
const { jsPDF } = require('jspdf');

test('print draws clipped vector shafts and tips below the marker image', () => {
  const pdf = new jsPDF({ unit: 'mm' });
  const images = [];
  pdf.addImage = data => {
    images.push(data);
    pdf.comment(data);
    return pdf;
  };
  const tips = [];
  const triangle = pdf.triangle.bind(pdf);
  pdf.triangle = (...args) => {
    tips.push(args.slice(0, 2));
    return triangle(...args);
  };
  const arrow = { points: [{ x: 30, y: 10 }, { x: 90, y: 10 }], color: '#0b1f12', strokeWidth: 4, endInset: 10 };
  const dashed = { ...arrow, points: [{ x: 10, y: 15 }, { x: 45, y: 25 }, { x: 90, y: 30 }], dashed: true, endInset: 0 };
  addPrintPhase(pdf, {
    dataUrl: 'pitch', aspect: 2,
    vectors: { width: 100, arrows: [arrow, dashed], markersDataUrl: 'markers' },
  }, 10, 20, 100, 50);

  assert.deepEqual(images, ['pitch', 'markers']);
  assert.deepEqual(tips, [[90, 30], [100, 50]]);
  const commands = pdf.internal.pages[1].join('\n');
  assert.match(commands, /#pitch[\s\S]*\nW\n[\s\S]*\nS\n[\s\S]*#markers/);
  assert.match(commands, /\[\d+(?:\.\d+)? \d+(?:\.\d+)?\] 0(?:\.)? d/, 'PDF contains a dash pattern');
});
