import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { demoTeam, demoPlayers, demoSetPieces, demoMatchday, demoReadinessFor } from '@/lib/demo-fixture';
import { useDemoStore } from '@/lib/demoStore';

export function useDemoTeam() {
  return useQuery({
    queryKey: ['demo', 'team'],
    queryFn: () => demoTeam,
  });
}

export function useDemoPlayers(teamId: string) {
  return useQuery({
    queryKey: ['demo', 'players', teamId],
    queryFn: () => teamId === demoTeam.id ? demoPlayers : [],
    enabled: !!teamId,
  });
}

export function useDemoSetPieces(teamId: string) {
  return useQuery({
    queryKey: ['demo', 'set-pieces', teamId],
    queryFn: () => teamId === demoTeam.id ? demoSetPieces : [],
    enabled: !!teamId,
  });
}

export function useDemoSetPiece(teamId: string, setPieceId: string) {
  return useQuery({
    queryKey: ['demo', 'set-piece', teamId, setPieceId],
    queryFn: () => teamId === demoTeam.id ? demoSetPieces.find(piece => piece.id === setPieceId) ?? null : null,
    enabled: !!teamId && !!setPieceId,
  });
}

export function useDemoMatchdays(teamId: string) {
  return useQuery({
    queryKey: ['demo', 'matchdays', teamId],
    queryFn: () => teamId === demoTeam.id ? [demoMatchday] : [],
    enabled: !!teamId,
  });
}

export function useDemoMatchday(teamId: string, matchdayId: string) {
  return useQuery({
    queryKey: ['demo', 'matchday', teamId, matchdayId],
    queryFn: () => teamId === demoTeam.id && matchdayId === demoMatchday.id ? demoMatchday : null,
    enabled: !!teamId && !!matchdayId,
  });
}

export function useDemoReadiness() {
  const status = useDemoStore(state => state.status);
  return useMemo(() => demoReadinessFor(status), [status]);
}
