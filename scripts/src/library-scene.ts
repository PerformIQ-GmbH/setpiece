import type { InsertSetPieceTemplate, TemplateProfile } from "@workspace/db";
import { buildBoard, type BoardSpec, type P } from "./library-board";

export type Entry = InsertSetPieceTemplate & { slug: string };
type Role = [name: string, position: P, assignment: string, coachingPoint: string];
export type Scene = {
  number: string;
  clipHash: string;
  slug: string;
  title: string;
  category: Entry["category"];
  observation: string;
  cue: string;
  signal: string;
  fallback: string;
  feedback: string;
  roles: Role[];
  board: Pick<BoardSpec, "steps" | "passes" | "runs" | "opponents" | "opponentMoves" | "gk">;
  against: TemplateProfile["against"];
  level: TemplateProfile["level"];
  header: boolean;
  benefit: [string, string];
  limit: [string, string];
  tip: string;
};

export const left: P = [0.7, 0.9];
export const right: P = [99.3, 0.9];
export const edge: Role = ["Rückraum", [52, 39], "Die erste kurze Klärung vor der Box aufnehmen.", "Seitlich offen stehen und bei Druck nach aussen sichern."];
export const cover: Role = ["Absicherung", [52, 65], "Den zentralen Konterweg hinter dem Ball schliessen.", "Erst nachrücken, wenn der zweite Ball kontrolliert ist."];
export const taker = (at: P, assignment: string, coachingPoint: string): Role => ["Ausführung", at, assignment, coachingPoint];
export const pass = (step: number, to: P, label: string, bend?: P) => ({ step, to: bend ? [bend, to] : [to], label, curved: !!bend });
export const run = (role: string, step: number, ...to: P[]) => ({ role, step, to, curved: to.length > 1 });

export function buildScene(scene: Scene, batch: string): Entry {
  const roles = scene.roles.map(([name, [x, y], description, coachingPoint], index) => ({
    id: `r${index + 1}`, name, startPosition: { x, y }, description, coachingPoint,
  }));
  const profile: TemplateProfile = {
    level: scene.level, against: scene.against, juniors: false, needsHeader: scene.header,
    effort: scene.level === "hard" ? "2 × 20 Min." : "2 × 15 Min.",
    pros: scene.benefit, cons: scene.limit, tip: scene.tip, basis: "ai",
  };
  return {
    slug: `${batch}-${scene.slug}`, title: scene.title, category: scene.category,
    description: `Referenzszene ${scene.number}. ${scene.observation}`,
    coachingNote: `Auslöser im Training: ${scene.cue} Signal: ${scene.signal}. Ausweichlösung: ${scene.fallback} Rückmeldung: ${scene.feedback}`,
    defaultRoles: roles, profile,
    boardData: buildBoard({ ...scene.board, ball: scene.roles[0][1], cue: scene.cue, signal: scene.signal }, roles),
  };
}
