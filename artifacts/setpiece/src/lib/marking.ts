import type { MatchdayMarking, Player, SetPieceDetail } from '@workspace/api-client-react';
import type { Swap } from './absences.ts';
import { sideOf } from './templateFilters.ts';

type Piece = Pick<SetPieceDetail, 'id' | 'category' | 'assignments'>;
/** Typed in, not checked yet. */
export type MarkingDraft = Record<string, { number: string; hint: string }>;

const defending = (pieces: Piece[]) => pieces.filter(piece => sideOf(piece.category) === 'defense');

/** Everyone with a role in defence, plus who already has an opponent. */
export function markingPlayers(pieces: Piece[], players: Player[], marking: MatchdayMarking[]): Player[] {
  const ids = new Set([...defending(pieces).flatMap(piece => piece.assignments.map(a => a.playerId)), ...marking.map(m => m.playerId)]);
  return players.filter(p => ids.has(p.id));
}

export const toDraft = (marking: MatchdayMarking[]): MarkingDraft =>
  Object.fromEntries(marking.map(m => [m.playerId, { number: String(m.number), hint: m.hint ?? '' }]));

/** Null while a number is missing or not between 1 and 99. */
export function fromDraft(draft: MarkingDraft, players: Player[]): MatchdayMarking[] | null {
  const filled = players.flatMap(({ id }) => {
    const number = draft[id]?.number.trim() ?? '', hint = draft[id]?.hint.trim() ?? '';
    return number || hint ? [{ id, number, hint }] : [];
  });
  if (filled.some(({ number }) => !/^[1-9]\d?$/.test(number))) return null;
  return filled.map(({ id, number, hint }) => ({ playerId: id, number: Number(number), ...(hint && { hint }) }));
}

/** Passes opponents along with roles in defence. Nobody loses their own. Returns the same list if nothing changes. */
export function moveMarking(marking: MatchdayMarking[], swaps: Swap[], pieces: Piece[], undo = false): MatchdayMarking[] {
  const ids = defending(pieces).map(piece => piece.id);
  return swaps.filter(swap => ids.includes(swap.pieceId)).reduce((list, { before, playerId }) => {
    const [from, to] = undo ? [playerId, before.playerId] : [before.playerId, playerId];
    return list.some(m => m.playerId === from) && !list.some(m => m.playerId === to)
      ? list.map(m => m.playerId === from ? { ...m, playerId: to } : m) : list;
  }, marking);
}
