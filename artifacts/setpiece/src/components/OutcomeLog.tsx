import type { Matchday, SetPiece } from '@workspace/api-client-react';
import { Loader2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { useRecordOutcome } from '@/hooks/useRecordOutcome';
import { localText } from '@/lib/frEditor';
import { matchOutcomes, tally, type matchRecord, type Tally } from '@/lib/outcomes';
import { sideOf, type Side } from '@/lib/templateFilters';

const RESULTS = ['goal', 'chance', 'none'] as const;

export function outcomeLabels(category: string) {
  return sideOf(category) === 'attack'
    ? { goal: localText('Tor', 'But'), chance: localText('Chance', 'Occasion'), none: localText('Ohne Wirkung', 'Sans effet') }
    : { goal: localText('Gegentor', 'But encaissé'), chance: localText('Chance zugelassen', 'Occasion concédée'), none: localText('Abgewehrt', 'Défendu') };
}

export function tallyText({ goals, chances, total }: Tally, side: Side) {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const executed = `${total}× ${localText('ausgeführt', 'exécuté')}`;
  return (side === 'attack'
    ? [count(goals, localText('Tor', 'but'), localText('Tore', 'buts')), count(chances, localText('Chance', 'occasion'), localText('Chancen', 'occasions')), executed]
    : [count(goals, localText('Gegentor', 'but encaissé'), localText('Gegentore', 'buts encaissés')), count(chances, localText('Chance zugelassen', 'occasion concédée'), localText('Chancen zugelassen', 'occasions concédées')), executed]
  ).join(' · ');
}

/** One tap per execution in this match, with the count so far. */
export function OutcomeButtons({ piece, match, log }: {
  piece: Pick<SetPiece, 'id' | 'title' | 'category' | 'boardData'>;
  match: Pick<Matchday, 'id' | 'opponent' | 'date'>;
  log: ReturnType<typeof useRecordOutcome>;
}) {
  const labels = outcomeLabels(piece.category);
  const attack = sideOf(piece.category) === 'attack';
  const outcomes = matchOutcomes(piece.boardData, match.id);
  const last = outcomes.at(-1);
  const busy = log.busyId !== null;
  const undo = localText('Letzten Eintrag zurücknehmen', 'Annuler la dernière entrée');
  const tone = { goal: attack ? 'border-emerald-500/30 text-emerald-400' : 'border-red-500/30 text-red-400', chance: 'border-amber-500/30 text-amber-400', none: 'text-muted-foreground' };
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        {RESULTS.map(result => (
          <Button key={result} size="sm" variant="outline" disabled={busy} onClick={() => { void log.record(piece, result, match); }}
            aria-label={`${labels[result]}: ${piece.title}`} className={`h-11 min-w-0 px-1.5 text-xs leading-tight whitespace-normal ${tone[result]}`}>
            {labels[result]}
          </Button>
        ))}
      </div>
      <div className="flex min-h-11 items-center justify-between gap-2 text-xs text-muted-foreground">
        <span aria-live="polite">{last ? tallyText(tally(outcomes), sideOf(piece.category)) : localText('Noch kein Eintrag für dieses Spiel', 'Aucune entrée pour ce match')}</span>
        {log.busyId === piece.id
          ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          : last && (
            <Button size="icon" variant="ghost" disabled={busy} onClick={() => { void log.remove(piece, last.id); }}
              aria-label={`${undo}: ${piece.title}`} title={undo} className="h-11 w-11 shrink-0">
              <Undo2 className="h-4 w-4" />
            </Button>
          )}
      </div>
    </div>
  );
}

export function RecordTable({ groups }: { groups: ReturnType<typeof matchRecord> }) {
  return (
    <div className="space-y-4">
      {groups.map(({ side, sum, pieces }) => (
        <section key={side}>
          <h3 className="text-sm font-semibold text-white">{side === 'attack' ? localText('Angriff', 'Attaque') : localText('Abwehr', 'Défense')}</h3>
          <p className="text-xs text-muted-foreground">{tallyText(sum, side)}</p>
          <ul className="mt-2 space-y-1.5">
            {pieces.map(piece => (
              <li key={piece.id} className="rounded-xl border border-white/[0.04] bg-secondary/20 p-2.5">
                <p className="break-words text-sm font-semibold text-white">{piece.title}</p>
                <p className="text-xs text-muted-foreground">{tallyText(piece, side)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
