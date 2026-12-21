import type { ContentRole } from "./variantContent";

type Json = Record<string, any>;
type Point = { x: number; y: number };
interface QuizOption { id: string; label: string }
export interface QuizQuestion {
  id: string;
  type: "tap_zone" | "yes_no" | "choice";
  prompt: string;
  options?: QuizOption[];
  correctAnswer: unknown;
}
export interface QuizSource {
  role: ContentRole;
  title: string;
  boardData?: Json | null;
  /** Names of roles in the same set piece that this player does not have. */
  otherRoleNames: string[];
}

export const NO_RUN = "no_run";
const MAX_ROLE_OPTIONS = 4;

const differs = (a: Point, b: Point) => a.x !== b.x || a.y !== b.y;
const hasLength = (points: unknown): boolean =>
  Array.isArray(points) && points.some(point => point && points[0] && differs(point, points[0]));

/**
 * Asks when the player's own drawn run starts. Returns null whenever the drawing
 * leaves the answer open, so the quiz never states more than the coach entered.
 */
function runPhaseQuestion(role: ContentRole, board: Json): QuizQuestion | null {
  const steps: Json[] = Array.isArray(board.steps) ? board.steps.filter(step => step && typeof step.id === "string" && step.id) : [];
  if (steps.length < 2) return null;
  if (steps.every(step => Number.isFinite(step.sortOrder))) steps.sort((a, b) => a.sortOrder - b.sortOrder);

  const runs = (Array.isArray(board.annotations) ? board.annotations as Json[] : [])
    .filter(line => line && (line.type === "run_path" || line.type === "curved_run") && hasLength(line.points))
    // A line without a phase is visible in every phase, a line of a deleted phase in none.
    .map(line => ({ roleId: line.linkedRoleId, phase: line.stepId ? steps.findIndex(step => step.id === line.stepId) : null }))
    .filter(run => run.phase !== -1);
  const own = runs.filter(run => run.roleId === role.id);
  const unassigned = runs.filter(run => !run.roleId);
  if ([...own, ...unassigned].some(run => run.phase === null)) return null;

  const first = own.length ? Math.min(...own.map(run => run.phase!)) : null;
  // A free line may be meant for this player.
  if (unassigned.some(run => first === null || run.phase! < first)) return null;
  // Moving the marker between phases is a movement as well, just without a drawn run.
  const positions = steps.slice(0, (first ?? steps.length) + 1)
    .map(step => board.stepPositions?.[step.id]?.[role.id] as Point | undefined).filter(point => point != null);
  if (positions.some(point => differs(point, positions[0]))) return null;
  if (first === null && (!runs.length || hasLength(role.movementPath))) return null;

  return {
    id: "q2_run_phase",
    type: "choice",
    prompt: "In welcher Phase beginnt dein erster Laufweg?",
    options: [
      ...steps.map((step, index) => {
        const label = typeof step.label === "string" ? step.label.trim() : "";
        return { id: step.id as string, label: !label || /^Phase \d+$/.test(label) ? `Phase ${index + 1}` : `Phase ${index + 1} · ${label}` };
      }),
      { id: NO_RUN, label: "Für mich ist kein Laufweg eingezeichnet" },
    ],
    correctAnswer: first === null ? NO_RUN : steps[first].id,
  };
}

function roleQuestion({ role, title, otherRoleNames }: QuizSource): QuizQuestion | null {
  const own = role.name.trim();
  const names = [...new Set([own, ...otherRoleNames.map(name => name.trim())])].filter(Boolean).sort((a, b) => a.localeCompare(b, "de"));
  if (!own || names.length < 2) return null;
  // Same options on every request; alphabetical order says nothing about the answer.
  const start = names.indexOf(own);
  const picked = names.map((_, index) => names[(start + index) % names.length]).slice(0, MAX_ROLE_OPTIONS);
  return {
    id: "q2_role",
    type: "choice",
    prompt: `Welche Rolle hast du bei «${title}»?`,
    options: names.filter(name => picked.includes(name)).map(name => ({ id: name, label: name })),
    correctAnswer: own,
  };
}

/** Question ids are stored with every attempt. Keep existing ids and their meaning. */
export function generateQuizQuestions(source: QuizSource): QuizQuestion[] {
  const { role, title, boardData } = source;
  const questions: QuizQuestion[] = [];

  if (role.startPosition) {
    questions.push({
      id: "q1_start_zone",
      type: "tap_zone",
      prompt: `Tippe auf deine Startposition bei «${title}».`,
      correctAnswer: role.startPosition,
    });
  }

  const choice = runPhaseQuestion(role, boardData ?? {}) ?? roleQuestion(source);
  if (choice) questions.push(choice);

  questions.push({
    id: "q3_understand",
    type: "yes_no",
    // Without the role name: it would give away the answer to the role question.
    prompt: `Hast du deine Aufgabe bei «${title}» verstanden?`,
    correctAnswer: true,
  });

  if (role.coachingPoint) {
    questions.push({
      id: "q4_coaching",
      type: "yes_no",
      prompt: `Hinweis deines Trainers: «${role.coachingPoint}» Hast du ihn verstanden?`,
      correctAnswer: true,
    });
  }

  return questions;
}

/** The only shape of a question that may leave the server. */
export function publicQuestion({ id, type, prompt, options }: QuizQuestion) {
  return { id, type, prompt, ...(options ? { options } : {}) };
}

function isCorrect(question: QuizQuestion, answer: any): boolean {
  if (question.type === "yes_no") return (answer === true || answer === "yes" || answer === "true") === question.correctAnswer;
  if (question.type === "choice") return answer === question.correctAnswer;
  const target = question.correctAnswer as Point;
  return typeof answer?.x === "number" && typeof answer?.y === "number" && Math.hypot(target.x - answer.x, target.y - answer.y) <= 15;
}

export function scoreAnswers(submitted: Array<{ questionId: string; answer?: unknown }>, canonical: QuizQuestion[]) {
  const gradedAnswers = canonical.map(question => {
    const given = submitted.find(answer => answer.questionId === question.id);
    return { questionId: question.id, answer: given?.answer ?? null, correct: given ? isCorrect(question, given.answer) : false };
  });
  const total = canonical.length;
  const correct = gradedAnswers.filter(answer => answer.correct).length;
  return {
    score: total ? Math.round((correct / total) * 100) : 0,
    correct,
    total,
    // The former 70 % rule already required every answer with up to three questions.
    // With four, it would hide a wrong answer or a "Nein" from the coach.
    passed: correct === total,
    gradedAnswers,
  };
}
