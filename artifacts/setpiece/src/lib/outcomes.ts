import type { Matchday, SetPiece } from '@workspace/api-client-react';
import { readOutcomes, type SetPieceOutcome } from '../components/editor/types.ts';
import { sideOf } from './templateFilters.ts';

type Match = Pick<Matchday, 'id' | 'opponent' | 'date'>;
type Piece = Pick<SetPiece, 'id' | 'title' | 'category' | 'boardData'>;
export type Tally = { goals: number; chances: number; total: number };

/** Results without a match, from before matches were recorded. */
export const NO_MATCH = 'no-match';
/** The match has no opponent yet. */
export const OPEN_OPPONENT = 'open';

/** «FC Muster» and «fc  muster » are the same opponent. */
export const opponentKey = (name: string) => `vs:${name.trim().replace(/\s+/g, ' ').toLowerCase()}`;

/** The matchday's current opponent wins over the copy, so a corrected name applies to earlier results too. */
function opponentOf(outcome: SetPieceOutcome, matches: Match[]) {
  if (!outcome.matchdayId) return { key: NO_MATCH, name: '' };
  const match = matches.find(m => m.id === outcome.matchdayId);
  const name = (match ? match.opponent : outcome.opponent)?.trim();
  return name ? { key: opponentKey(name), name } : { key: OPEN_OPPONENT, name: '' };
}

export function tally(outcomes: SetPieceOutcome[]): Tally {
  return {
    goals: outcomes.filter(o => o.result === 'goal').length,
    chances: outcomes.filter(o => o.result === 'chance').length,
    total: outcomes.length,
  };
}

export const matchOutcomes = (boardData: unknown, matchdayId: string) =>
  readOutcomes(boardData).filter(o => o.matchdayId === matchdayId);

/** Every opponent with results, by name. Results without one come last. */
export function listOpponents(pieces: Piece[], matches: Match[]) {
  const found = new Map<string, string>();
  for (const piece of pieces) for (const outcome of readOutcomes(piece.boardData)) {
    const { key, name } = opponentOf(outcome, matches);
    if (!found.has(key)) found.set(key, name);
  }
  // Shown as the coach spells it in the matchdays, if one still exists.
  const spelled = (key: string) => matches.find(m => m.opponent && opponentKey(m.opponent) === key)?.opponent?.trim();
  return [...found].map(([key, name]) => ({ key, name: spelled(key) ?? name }))
    .sort((a, b) => Number(!a.name) - Number(!b.name) || a.name.localeCompare(b.name));
}

/** Own set pieces and defended ones apart: a goal is a success in one and conceded in the other. */
export function matchRecord(pieces: Piece[], matches: Match[], { opponent, exceptMatch }: { opponent?: string; exceptMatch?: string } = {}) {
  const rows = pieces.map(piece => ({
    id: piece.id, title: piece.title, side: sideOf(piece.category),
    outcomes: readOutcomes(piece.boardData).filter(o =>
      (!opponent || opponentOf(o, matches).key === opponent) && (!exceptMatch || o.matchdayId !== exceptMatch)),
  })).filter(row => row.outcomes.length > 0);
  return (['attack', 'defense'] as const).map(side => {
    const own = rows.filter(row => row.side === side);
    return {
      side,
      sum: tally(own.flatMap(row => row.outcomes)),
      pieces: own.map(({ id, title, outcomes }) => ({ id, title, ...tally(outcomes) }))
        .sort((a, b) => b.goals - a.goals || b.chances - a.chances || b.total - a.total),
    };
  }).filter(group => group.pieces.length > 0);
}

/** Preselects a match only if exactly one is today, so no result lands on the wrong opponent. */
export function matchOfToday<T extends Match>(matches: T[], now = new Date()): T | undefined {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const today = matches.filter(m => m.date?.slice(0, 10) === day);
  return today.length === 1 ? today[0] : undefined;
}
