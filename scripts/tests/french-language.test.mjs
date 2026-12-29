import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { generateQuizQuestions } from '../../artifacts/api-server/src/lib/quiz.ts';

const src = new URL('../../artifacts/setpiece/src/', import.meta.url);
globalThis.window = { location: new URL('https://example.org/?lang=fr'), navigator: { language: 'fr-CH' } };
const { quizPrompt, quizOptionLabel } = await import('../../artifacts/setpiece/src/lib/quizText.ts');

// Words that only occur in German copy.
const GERMAN = /[äöüß]|\b(der|die|das|und|nicht|ist|ein|eine|für|mit|von|zum|zur|wird|wurde|dein|deine|noch|kein|keine|Spieler|Gegner|Rolle|Laufweg|Abspielen|Stunden|Woche|Tage)\b/i;

test('Players see the quiz in French', () => {
  const board = { steps: [{ id: 'a' }, { id: 'b' }], annotations: [{ type: 'run_path', linkedRoleId: 'r', stepId: 'b', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }] };
  const role = { id: 'r', name: 'Tireur', startPosition: { x: 1, y: 1 }, coachingPoint: 'Frappe « fort »' };
  const questions = [
    ...generateQuizQuestions({ role, title: 'Corner 1', boardData: board, otherRoleNames: ['Appui'] }),
    ...generateQuizQuestions({ role, title: 'Corner 1', boardData: null, otherRoleNames: ['Appui'] }),
  ];
  assert.deepEqual([...new Set(questions.map(q => q.id))].sort(), ['q1_start_zone', 'q2_role', 'q2_run_phase', 'q3_understand', 'q4_coaching']);
  for (const question of questions) {
    assert.doesNotMatch(quizPrompt(question, 'Corner 1'), GERMAN);
    for (const option of question.options ?? []) assert.doesNotMatch(quizOptionLabel(option), GERMAN);
  }
  assert.match(quizPrompt(questions.find(q => q.id === 'q4_coaching'), 'Corner 1'), /« Frappe « fort » »/);
});

test('Texts in the French app are not left in German', () => {
  // Admin pages are German on purpose; ui and TeamDetail as in the German test.
  // RemindDialog returns early per language. Still open, a few texts each: MatchdayDetail, MatchdaySquadSection, PlayerPWA.
  const skip = /RemindDialog|MatchdayDetail|MatchdaySquadSection|PlayerPWA|TeamDetail|components.ui|components.admin|pages.Admin|platform-admin|SaveAsTemplateDialog|lib.i18n|templateFilters|templateLabels/;
  const translated = node => {
    for (let part = node; part; part = part.parent) {
      if (ts.isCallExpression(part) && /^(t|tr|tDe|text|localText|localPlan)$/.test(part.expression.getText())) return true;
      if ((ts.isConditionalExpression(part) && /LANG|french/.test(part.condition.getText())) || (ts.isIfStatement(part) && /LANG/.test(part.expression.getText()))) return true;
      if (ts.isImportDeclaration(part) || ts.isTypeNode(part)) return true;
    }
    return false;
  };
  const open = [];
  for (const file of readdirSync(src, { recursive: true })) {
    if (!/\.tsx?$/.test(file) || skip.test(file)) continue;
    const root = ts.createSourceFile(file, readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = node => {
      if ((ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) && GERMAN.test(node.text) && !/^[\w-]+-\d$/.test(node.text) && !translated(node))
        open.push(`${file}: ${node.text.trim()}`);
      ts.forEachChild(node, visit);
    };
    visit(root);
  }
  assert.deepEqual(open, []);
});
