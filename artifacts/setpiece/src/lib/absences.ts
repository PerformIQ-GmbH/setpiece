import type { MatchdaySquad, Player, RoleAssignment, SetPieceDetail } from '@workspace/api-client-react';

type Piece = Pick<SetPieceDetail, 'id' | 'title' | 'roles' | 'assignments'>;
type Squad = Pick<MatchdaySquad, 'starters' | 'bench'> | null | undefined;
type Assignment = Pick<RoleAssignment, 'roleId' | 'playerId' | 'backupPlayerId'>;

export type AbsenceReason = 'injured' | 'suspended' | 'inactive' | 'not_in_squad';
export type Absence = { pieceId: string; pieceTitle: string; roleId: string; roleName: string; playerId: string; reason: AbsenceReason };
/** One role changing hands. `before` is what an undo restores. */
export type Swap = { pieceId: string; before: Assignment; playerId: string };

/** Without a saved line-up only the player's own status counts. */
export function absenceReason(player: Player, squad: Squad): AbsenceReason | null {
  if (player.status === 'injured' || player.status === 'suspended' || player.status === 'inactive') return player.status;
  return squad?.starters.length && !squad.starters.includes(player.id) && !squad.bench.includes(player.id) ? 'not_in_squad' : null;
}

export function findAbsences(pieces: Piece[], players: Player[], squad: Squad): Absence[] {
  const reasons = new Map(players.map(p => [p.id, absenceReason(p, squad)]));
  return pieces.flatMap(piece => piece.roles.flatMap(role => {
    const playerId = piece.assignments.find(a => a.roleId === role.id)?.playerId;
    const reason = playerId && reasons.get(playerId);
    return playerId && reason ? [{ pieceId: piece.id, pieceTitle: piece.title, roleId: role.id, roleName: role.name, playerId, reason }] : [];
  }));
}

/** Who can step in: available and without a role in this set piece. Starters first, then the bench. */
export function candidatesFor(piece: Piece, players: Player[], squad: Squad): Player[] {
  const busy = new Set(piece.assignments.map(a => a.playerId));
  const free = players.filter(p => !busy.has(p.id) && !absenceReason(p, squad));
  return squad?.starters.length ? [...free.filter(p => squad.starters.includes(p.id)), ...free.filter(p => !squad.starters.includes(p.id))] : free;
}

/**
 * One replacement per absence, never the same player twice in a set piece:
 * the stored backup first, then the best fit among starters, then the rest.
 * `ranked` holds player ids per role, best first.
 */
export function pickReplacements(absences: Absence[], pieces: Piece[], players: Player[], squad: Squad, ranked: Record<string, string[]> = {}): Record<string, string> {
  const picks: Record<string, string> = {};
  for (const piece of pieces) {
    const open = absences.filter(a => a.pieceId === piece.id);
    const free = candidatesFor(piece, players, squad).map(p => p.id);
    const take = (roleId: string, playerId: string | null | undefined) => {
      if (!playerId || !free.includes(playerId)) return false;
      picks[roleId] = playerId;
      free.splice(free.indexOf(playerId), 1);
      return true;
    };
    // All backups before any best fit, so nobody takes another role's backup.
    const rest = open.filter(({ roleId }) => !take(roleId, piece.assignments.find(a => a.roleId === roleId)?.backupPlayerId));
    for (const { roleId } of rest) {
      const order = [...(ranked[roleId] ?? []), ...free];
      const starters = squad?.starters ?? [];
      take(roleId, order.find(id => free.includes(id) && starters.includes(id)) ?? order.find(id => free.includes(id)));
    }
  }
  return picks;
}

/** Everything `outId` does goes to `inId`. Where `inId` already has a role, nothing can move. */
export function substitution(pieces: Piece[], outId: string, inId: string) {
  const affected = pieces.filter(piece => piece.assignments.some(a => a.playerId === outId));
  const blocked = affected.filter(piece => piece.assignments.some(a => a.playerId === inId));
  const swaps: Swap[] = affected.filter(piece => !blocked.includes(piece))
    .flatMap(piece => piece.assignments.filter(a => a.playerId === outId).map(before => ({ pieceId: piece.id, before, playerId: inId })));
  return { swaps, blocked };
}

/** Several swaps of one role undo to the first line-up. */
export function mergeSwaps(earlier: Swap[], next: Swap[]): Swap[] {
  const first = new Map(earlier.map(s => [s.before.roleId, s]));
  for (const swap of next) first.set(swap.before.roleId, { ...swap, before: first.get(swap.before.roleId)?.before ?? swap.before });
  return [...first.values()].filter(s => s.before.playerId !== s.playerId);
}

const TAKER_KINDS = ['penalty', 'directFreeKick'] as const;

export function absentTakers(squad: MatchdaySquad | null | undefined, players: Player[]) {
  return TAKER_KINDS.flatMap(kind => (squad?.takers?.[kind] ?? []).flatMap((playerId, index) => {
    const player = players.find(p => p.id === playerId);
    const reason = player && absenceReason(player, squad);
    return player && reason ? [{ kind, index, playerId, reason }] : [];
  }));
}

export function withoutAbsentTakers(squad: MatchdaySquad, players: Player[]): MatchdaySquad {
  const absent = new Set(absentTakers(squad, players).map(t => t.playerId));
  const keep = (ids: string[] = []) => ids.filter(id => !absent.has(id));
  return { ...squad, takers: { penalty: keep(squad.takers?.penalty), directFreeKick: keep(squad.takers?.directFreeKick) } };
}
