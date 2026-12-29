import type { Matchday, MatchdayDetail, Player } from '@workspace/api-client-react';
import { Loader2 } from 'lucide-react';
import { tallyText } from '@/components/OutcomeLog';
import { localText } from '@/lib/frEditor';
import { DATE_LOCALE } from '@/lib/i18n';
import { byNewest } from '@/lib/matchdayCopy';
import { matchOutcomes, tally } from '@/lib/outcomes';
import { sideOf } from '@/lib/templateFilters';

/** Which earlier matchday the new one starts from, and which of its set pieces come along. */
export function MatchdayCopyFields({ matchdays, sourceId, onSourceChange, source, failed, players, left, onLeftChange }: {
  matchdays: Matchday[];
  /** Empty: start without anything. */
  sourceId: string;
  onSourceChange: (id: string) => void;
  source?: MatchdayDetail;
  failed: boolean;
  players: Player[];
  /** Set pieces the coach does not want to take over. */
  left: string[];
  onLeftChange: (ids: string[]) => void;
}) {
  const squadIds = [...source?.squad?.starters ?? [], ...source?.squad?.bench ?? []];
  const missing = players.filter(p => squadIds.includes(p.id) && p.status !== 'active');
  const staying = players.filter(p => squadIds.includes(p.id)).length - missing.length;

  return (
    <div className="space-y-2">
      <label htmlFor="matchday-copy-from" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{localText('Übernehmen von', 'Reprendre de')}</label>
      <select id="matchday-copy-from" value={sourceId} onChange={e => onSourceChange(e.target.value)} className="min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary">
        {byNewest(matchdays).map(m => (
          <option key={m.id} value={m.id}>{[m.title, m.opponent, m.date && new Date(m.date).toLocaleDateString(DATE_LOCALE)].filter(Boolean).join(' · ')}</option>
        ))}
        <option value="">{localText('Leer starten', 'Commencer à vide')}</option>
      </select>

      {sourceId && failed && <p role="alert" className="text-xs text-amber-300">{localText('Dieser Spieltag konnte nicht geladen werden. Wähle einen anderen oder starte leer.', 'Impossible de charger ce match. Choisis-en un autre ou commence à vide.')}</p>}
      {sourceId && !failed && !source && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> {localText('Spieltag wird geladen …', 'Chargement du match…')}</p>}
      {source && (
        <div className="space-y-2 rounded-lg border border-border p-3">
          {source.setPieces.length === 0 && <p className="text-xs text-muted-foreground">{localText('Dieser Spieltag hat keine Standards.', 'Ce match n’a aucune combinaison.')}</p>}
          {source.setPieces.map(piece => {
            const count = tally(matchOutcomes(piece.boardData, source.id));
            return (
              <label key={piece.id} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-primary" checked={!left.includes(piece.id)}
                  onChange={e => onLeftChange(e.target.checked ? left.filter(id => id !== piece.id) : [...left, piece.id])} />
                <span className="min-w-0">
                  <span className="block break-words text-sm text-white">{piece.title}</span>
                  {count.total > 0 && <span className="block text-xs text-muted-foreground">{tallyText(count, sideOf(piece.category))}</span>}
                </span>
              </label>
            );
          })}
          <p className="border-t border-border pt-2 text-xs text-muted-foreground">
            {squadIds.length === 0
              ? localText('Kein Aufgebot gespeichert.', 'Aucun effectif enregistré.')
              : `${localText('Aufgebot und Schützen kommen mit', 'L’effectif et les tireurs sont repris')}: ${staying} ${localText('Spieler', staying === 1 ? 'joueur' : 'joueurs')}.`}
            {' '}{localText('Notizen, Ergebnisse und Spielerlinks bleiben beim alten Spieltag.', 'Notes, résultats et liens joueurs restent avec l’ancien match.')}
          </p>
          {missing.length > 0 && <p className="break-words text-xs text-amber-300">{localText('Nicht verfügbar und deshalb nicht im Aufgebot', 'Indisponibles, donc hors effectif')}: {missing.map(p => `${p.firstName} ${p.lastName}`).join(', ')}</p>}
        </div>
      )}
    </div>
  );
}
