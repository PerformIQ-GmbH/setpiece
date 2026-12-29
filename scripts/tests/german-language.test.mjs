import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';

const src = new URL('../../artifacts/setpiece/src/', import.meta.url);
globalThis.window = { location: new URL('https://example.org/?lang=de'), navigator: { language: 'de-CH' } };
const { LANG, t } = await import('../../artifacts/setpiece/src/lib/i18n.ts?german');

// Words that only occur in English copy. A hit means the German app would show English.
const ENGLISH = /\b(the|of|your|you|no|not|add|edit|save|search|remove|create|generate|never|opened|players?|squad|roles|missing|without|click|please|failed|could)\b/i;

test('Texts the coach sees in German have a German translation', () => {
  assert.equal(LANG, 'de');
  const open = [];
  for (const file of readdirSync(src, { recursive: true })) {
    // Not routed (TeamDetail), generic building blocks (ui) or English on purpose (labels of Claude's own settings in KiSteps).
    if (!/\.tsx?$/.test(file) || /TeamDetail|KiSteps|components.ui/.test(file)) continue;
    const text = readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8');
    const root = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const visit = node => {
      const call = ts.isCallExpression(node) && ['t', 'localText'].includes(node.expression.getText()) && node.arguments[0];
      const spoken = ts.isJsxAttribute(node) && ['aria-label', 'placeholder', 'title', 'alt', 'label'].includes(node.name.getText()) && node.initializer;
      // LANG === 'fr' ? 'French' : 'German'
      const other = ts.isConditionalExpression(node) && node.condition.getText() === "LANG === 'fr'" && node.whenFalse;
      const copy = call && ts.isStringLiteralLike(call) ? t(call.text)
        : [spoken, other].find(part => part && ts.isStringLiteralLike(part))?.text ?? (ts.isJsxText(node) ? node.text.trim() : '');
      if (ENGLISH.test(copy)) open.push(`${file}: ${copy}`);
      ts.forEachChild(node, visit);
    };
    visit(root);
  }
  assert.deepEqual(open, []);
});
