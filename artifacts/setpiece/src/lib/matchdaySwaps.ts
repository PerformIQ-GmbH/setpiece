import type { Swap } from './absences.ts';

// Ids only, no names. Kept on the device so the original line-up can still be restored after the match.
// clearClientSession removes them on logout.
export const SWAPS_PREFIX = 'setpiece-swaps-';

export function readSwaps(matchdayId: string): Swap[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(SWAPS_PREFIX + matchdayId) ?? '[]');
    return Array.isArray(stored) ? stored.filter((s): s is Swap => !!s?.pieceId && !!s.playerId && !!s.before?.roleId && !!s.before.playerId) : [];
  } catch { return []; }
}

export function writeSwaps(matchdayId: string, swaps: Swap[]) {
  try {
    if (swaps.length) localStorage.setItem(SWAPS_PREFIX + matchdayId, JSON.stringify(swaps));
    else localStorage.removeItem(SWAPS_PREFIX + matchdayId);
  } catch { /* Private mode: undo works until the page is left. */ }
}
