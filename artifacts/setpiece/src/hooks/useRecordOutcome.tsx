import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getListSetPiecesQueryKey, getSetPiece, useUpdateSetPiece } from '@workspace/api-client-react';
import type { Matchday, SetPiece } from '@workspace/api-client-react';
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/hooks/use-toast';
import { readOutcomes, type SetPieceOutcome } from '@/components/editor/types';
import { outcomeLabels } from '@/components/OutcomeLog';
import { localText } from '@/lib/frEditor';

type Piece = Pick<SetPiece, 'id' | 'title' | 'category'>;

/** Results live inside each set piece's boardData, so they need no table of their own. */
export function useRecordOutcome(teamId: string) {
  const queryClient = useQueryClient();
  const updateSetPiece = useUpdateSetPiece();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const writeOutcomes = async (piece: Piece, change: (outcomes: SetPieceOutcome[]) => SetPieceOutcome[]) => {
    setBusyId(piece.id);
    try {
      // The listed board can be older than the last editor save, so write into the
      // current one and never over a newer one.
      const { boardData, versionNumber } = await getSetPiece(teamId, piece.id);
      await updateSetPiece.mutateAsync({
        teamId,
        setPieceId: piece.id,
        data: { boardData: { ...boardData, outcomes: change(readOutcomes(boardData)) }, expectedVersion: versionNumber },
      });
      await queryClient.invalidateQueries({ queryKey: getListSetPiecesQueryKey(teamId) });
      return true;
    } catch {
      toast({ title: localText('Ergebnis nicht gespeichert', 'Résultat non enregistré'), description: localText('Bitte versuche es nochmals.', 'Réessaie.'), variant: 'destructive' });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const remove = (piece: Piece, outcomeId: string) => writeOutcomes(piece, outcomes => outcomes.filter(o => o.id !== outcomeId));

  const record = async (piece: Piece, result: SetPieceOutcome['result'], match: Pick<Matchday, 'id' | 'opponent' | 'date'>) => {
    const outcome: SetPieceOutcome = {
      id: crypto.randomUUID(), at: new Date().toISOString(), result,
      matchdayId: match.id, opponent: match.opponent ?? null, matchDate: match.date ?? null,
    };
    if (!await writeOutcomes(piece, outcomes => [...outcomes, outcome])) return;
    const undo = localText('Rückgängig', 'Annuler');
    toast({
      title: `${outcomeLabels(piece.category)[result]} ${localText('eingetragen', 'enregistré')}: ${piece.title}`,
      action: <ToastAction altText={undo} onClick={() => { void remove(piece, outcome.id); }}>{undo}</ToastAction>,
    });
  };

  return { record, remove, busyId };
}
