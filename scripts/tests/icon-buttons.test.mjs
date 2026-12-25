import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ts = createRequire(import.meta.url)('typescript');
const src = fileURLToPath(new URL('../../artifacts/setpiece/src/', import.meta.url));

/** Knöpfe, die nur ein Symbol zeigen und keinen Namen haben. Vorleseprogramme sagen dort nur «Schaltfläche». */
function namelessButtons(file) {
  const source = ts.createSourceFile(file, readFileSync(src + file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const named = ({ attributes }) => attributes.properties.some(attribute => !attribute.name || /^(aria-label|aria-labelledby|title)$/.test(attribute.name.text));
  // Text, Ausdrücke und Symbole mit Namen gelten als Beschriftung, leere Zeichen und reine Symbole nicht.
  const labelled = node => ts.isJsxText(node) ? node.text.trim() !== ''
    : ts.isJsxExpression(node) ? !!node.expression && !iconsOnly(node.expression)
      : ts.isJsxSelfClosingElement(node) ? named(node)
        : ts.isJsxElement(node) ? named(node.openingElement) || node.children.some(labelled) : true;
  const iconsOnly = node => ts.isParenthesizedExpression(node) ? iconsOnly(node.expression)
    : ts.isConditionalExpression(node) ? iconsOnly(node.whenTrue) && iconsOnly(node.whenFalse)
      : ts.isJsxSelfClosingElement(node) && !named(node);
  const found = [];
  (function visit(node) {
    if (ts.isJsxElement(node) && /^(button|Button)$/.test(node.openingElement.tagName.getText()) && !named(node.openingElement) && !node.children.some(labelled)) {
      found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
    }
    ts.forEachChild(node, visit);
  })(source);
  return found;
}

test('every icon button has a name for screen readers', () => {
  const files = globSync('**/*.tsx', { cwd: src }).filter(file => !/^components[\\/]ui[\\/]/.test(file));
  assert.ok(files.length > 50);
  assert.deepEqual(files.flatMap(namelessButtons), []);
});
