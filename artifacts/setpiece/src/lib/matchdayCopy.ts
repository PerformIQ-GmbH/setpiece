import type { Matchday } from '@workspace/api-client-react';

const timeOf = (match: Matchday) => Date.parse(match.date ?? match.createdAt);

/** Newest first. A match without a date counts from when it was created. */
export const byNewest = (matches: Matchday[]) => [...matches].sort((a, b) => timeOf(b) - timeOf(a));

/** The last match already played, or the newest one if all are still to come. */
export function lastMatch(matches: Matchday[], now = Date.now()): Matchday | undefined {
  const sorted = byNewest(matches);
  return sorted.find(match => timeOf(match) <= now) ?? sorted[0];
}
