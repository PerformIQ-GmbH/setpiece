import test from 'node:test';
import assert from 'node:assert/strict';
import { generateQuizQuestions, publicQuestion, scoreAnswers, NO_RUN } from '../src/lib/quiz.ts';
import { variantTask, taskScopeAnswer, taskReadiness } from '../src/lib/variantContent.ts';

// Fictional corner: role 8 runs in phase 2, role 7 takes the kick and never runs.
const role = (id, name, extra = {}) => ({ id, name, description: null, coachingPoint: null, startPosition: { x: 30, y: 50 }, movementPath: null, ...extra });
const eight = role('r8', 'Rückraum', { coachingPoint: 'Flach abschliessen.' });
const seven = role('r7', 'Ausführung');
const run = (roleId, stepId, extra = {}) => ({ id: `run-${roleId}-${stepId}`, type: 'run_path', linkedRoleId: roleId, stepId, points: [{ x: 30, y: 50 }, { x: 50, y: 30 }], ...extra });
const board = (extra = {}) => ({
  // Stored out of order on purpose: sortOrder decides what players see as phase 1.
  steps: [{ id: 's2', label: 'Ablage auf die 8', sortOrder: 1 }, { id: 's1', label: 'Phase 1', sortOrder: 0 }, { id: 's3', label: 'Abschluss', sortOrder: 2 }],
  annotations: [run('r8', 's2')], ...extra,
});
const questions = (own = eight, boardData = board(), otherRoleNames = ['Ausführung', 'Erster Pfosten']) =>
  generateQuizQuestions({ role: own, title: 'Ecke kurz', boardData, otherRoleNames });
const choice = (...args) => questions(...args).find(question => question.type === 'choice');
const rightAnswers = list => list.map(question => ({ questionId: question.id, answer: question.correctAnswer }));

test('all prompts are German and quote the coach unchanged', () => {
  const list = questions();
  assert.deepEqual(list.map(q => q.id), ['q1_start_zone', 'q2_run_phase', 'q3_understand', 'q4_coaching']);
  assert.equal(list[0].prompt, 'Tippe auf deine Startposition bei «Ecke kurz».');
  assert.match(list[3].prompt, /«Flach abschliessen\.»/);
  assert.doesNotMatch(list.map(q => q.prompt).join(' '), /\b(tap|your|role|understand|coaching|got it)\b/i);
});

test('the phase question follows the drawn run and lists the phases in playing order', () => {
  const question = choice();
  assert.equal(question.correctAnswer, 's2');
  assert.deepEqual(question.options, [
    { id: 's1', label: 'Phase 1' }, { id: 's2', label: 'Phase 2 · Ablage auf die 8' }, { id: 's3', label: 'Phase 3 · Abschluss' },
    { id: NO_RUN, label: 'Für mich ist kein Laufweg eingezeichnet' },
  ]);
  assert.equal(choice(eight, board({ annotations: [run('r8', 's3'), run('r8', 's2')] })).correctAnswer, 's2', 'the earliest run counts');
  assert.equal(choice(seven).correctAnswer, NO_RUN);
  assert.deepEqual(choice(seven).options, question.options, 'options do not reveal whether the player has a run');
});

test('an ambiguous drawing never becomes a phase question', () => {
  const ambiguous = {
    'free line may belong to this player': [seven, board({ annotations: [run('r8', 's2'), run(undefined, 's1')] })],
    'earlier free line': [eight, board({ annotations: [run('r8', 's2'), run(undefined, 's1')] })],
    'own run is visible in every phase': [eight, board({ annotations: [run('r8', undefined)] })],
    'marker moved without a run': [seven, board({ stepPositions: { s1: { r7: { x: 1, y: 1 } }, s2: { r7: { x: 9, y: 9 } } } })],
    'marker moved before the first run': [eight, board({ stepPositions: { s1: { r8: { x: 1, y: 1 } }, s2: { r8: { x: 30, y: 50 } } } })],
    'legacy movement path without drawing': [role('r7', 'Ausführung', { movementPath: [{ x: 1, y: 1 }, { x: 5, y: 5 }] }), board()],
    'nobody runs': [seven, board({ annotations: [] })],
    'only passes': [seven, board({ annotations: [run('r8', 's2', { type: 'pass_line' })] })],
    'run without length': [seven, board({ annotations: [run('r8', 's2', { points: [{ x: 3, y: 3 }, { x: 3, y: 3 }] })] })],
    'run of a deleted phase': [eight, board({ annotations: [run('r8', 'gone')] })],
    'single phase': [eight, board({ steps: [{ id: 's2', label: 'Phase 1', sortOrder: 0 }] })],
    'no drawing': [eight, null],
  };
  for (const [reason, [own, boardData]] of Object.entries(ambiguous)) assert.equal(choice(own, boardData).id, 'q2_role', reason);
  assert.equal(choice(eight, board({ annotations: [run('r8', 's2'), run(undefined, 's3')] })).id, 'q2_run_phase', 'a later free line changes nothing');
  const moved = board({ stepPositions: { s1: { r8: { x: 30, y: 50 } }, s2: { r8: { x: 30, y: 50 } }, s3: { r8: { x: 50, y: 30 } } } });
  assert.equal(choice(eight, moved).correctAnswer, 's2', 'the position after the own run is expected to change');
});

test('the role question offers up to four real role names and always contains the own one', () => {
  const others = ['Köder', 'Ablage', 'Sichtschutz', 'Sichtschutz', 'Konterabsicherung', 'Rückraum'];
  const question = choice(eight, null, others);
  assert.equal(question.correctAnswer, 'Rückraum');
  assert.equal(question.options.length, 4);
  assert.ok(question.options.some(option => option.id === 'Rückraum'));
  assert.equal(new Set(question.options.map(option => option.id)).size, 4);
  assert.ok(question.options.every(option => [...others].includes(option.label)));
  assert.deepEqual(choice(eight, null, [...others].reverse()), question, 'independent of database order');
  assert.equal(choice(eight, null, []), undefined, 'one role alone leaves nothing to choose from');
  assert.equal(choice(eight, null, ['Rückraum']), undefined);
});

test('public questions carry no answer, not even through another prompt', () => {
  for (const list of [questions(), questions(seven, null)]) {
    const safe = list.map(publicQuestion);
    assert.ok(safe.every(question => Object.keys(question).every(key => ['id', 'type', 'prompt', 'options'].includes(key))));
  }
  const roleQuiz = questions(seven, null).map(publicQuestion);
  assert.ok(roleQuiz.every(question => !question.prompt.includes('Ausführung')));
});

test('grading: every question counts, a wrong choice or a "Nein" reaches the coach', () => {
  const list = questions(), right = rightAnswers(list);
  const grade = (id, answer) => scoreAnswers(right.map(item => item.questionId === id ? { ...item, answer } : item), list);
  assert.deepEqual({ ...scoreAnswers(right, list), gradedAnswers: undefined }, { score: 100, correct: 4, total: 4, passed: true, gradedAnswers: undefined });
  for (const [id, answer] of [['q2_run_phase', 's1'], ['q2_run_phase', 'unknown'], ['q2_run_phase', true], ['q2_run_phase', null],
    ['q3_understand', false], ['q1_start_zone', { x: 90, y: 90 }], ['q1_start_zone', null]]) {
    const result = grade(id, answer);
    assert.equal(result.passed, false, `${id}: ${JSON.stringify(answer)}`);
    assert.equal(result.score, 75);
    assert.deepEqual(result.gradedAnswers.filter(item => !item.correct).map(item => item.questionId), [id]);
  }
  assert.equal(grade('q1_start_zone', { x: 40, y: 55 }).passed, true, 'position tolerance is unchanged');
  assert.equal(grade('q3_understand', 'yes').passed, true, 'older clients send yes/true');
  assert.equal(scoreAnswers(right.slice(0, 3), list).passed, false, 'a missing answer is not a passed quiz');
  assert.equal(scoreAnswers([...right, { questionId: 'invented', answer: true }], list).total, 4);
});

test('attempts stored before the choice questions keep their status', () => {
  const piece = { id: 'piece', title: 'Ecke kurz', status: 'ready', boardData: { schemaVersion: 2, defaultVariantId: 'A', variants: [{ id: 'A', name: 'A', ...board() }] } };
  const task = variantTask(piece, eight, 'A');
  const old = (passed) => ({ playerId: 'p', setPieceId: 'piece', roleId: 'r8', completedAt: new Date('2026-11-05'), passed, answers: [
    { questionId: 'q1_start_zone', answer: { x: 30, y: 50 }, correct: true }, { questionId: 'q3_understand', answer: passed, correct: passed },
    { questionId: 'q4_coaching', answer: true, correct: true }, taskScopeAnswer(task, passed ? 'passed' : 'needs_review')] });
  assert.equal(taskReadiness(task, [old(true)], 'p', 'piece').status, 'passed');
  assert.equal(taskReadiness(task, [old(false)], 'p', 'piece').status, 'needs_review');
  // Pinned with the code before this change: a new hash would reopen every finished task.
  assert.equal(task.contentVersion, '379a2512a220c56a08a488aa263178e13d61f14977ca2f14874b6b8532e24077');
});
