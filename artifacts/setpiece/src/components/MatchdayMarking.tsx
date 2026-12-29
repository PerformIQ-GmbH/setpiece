import { useEffect, useState } from 'react';
import { getMatchday, useUpdateMatchday } from '@workspace/api-client-react';
import type { MatchdaySquad, Player, SetPieceDetail } from '@workspace/api-client-react';
import { Loader2, Shield } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { absenceReason } from '@/lib/absences';
import { localText } from '@/lib/frEditor';
import { fromDraft, markingPlayers, toDraft } from '@/lib/marking';

const fieldClass = 'min-h-11 w-full min-w-0 rounded-lg border border-white/[0.12] bg-background px-3 text-sm text-white outline-none focus:border-primary disabled:opacity-50';

/** Who marks which opponent, once per match. Each player sees only their own, through the link of this matchday. */
export function MatchdayMarking({ teamId, matchdayId, pieces, players, squad, onSaved }: {
  teamId: string;
  matchdayId: string;
  pieces: SetPieceDetail[];
  players: Player[];
  /** The saved line-up. */
  squad: MatchdaySquad | null;
  onSaved: () => void;
}) {
  const update = useUpdateMatchday();
  const saved = squad?.marking ?? [];
  const savedKey = JSON.stringify(saved);
  const [draft, setDraft] = useState(() => toDraft(saved));
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(toDraft(saved)), [savedKey]);

  const rows = markingPlayers(pieces, players, saved);
  const marking = fromDraft(draft, rows);
  const dirty = JSON.stringify(marking) !== JSON.stringify(fromDraft(toDraft(saved), rows));
  if (rows.length === 0) return null;

  const edit = (id: string, patch: { number?: string; hint?: string }) => {
    setMessage(null);
    setDraft(prev => ({ ...prev, [id]: { ...(prev[id] ?? { number: '', hint: '' }), ...patch } }));
  };
  const save = async () => {
    if (!marking) return;
    try {
      // Fresh, so a line-up another coach saved meanwhile stays.
      const { squad: current } = await getMatchday(teamId, matchdayId);
      await update.mutateAsync({ teamId, matchdayId, data: { squad: { ...(current ?? { starters: [], bench: [] }), marking } } });
      setMessage({ text: localText('Gegenspieler gespeichert.', 'Adversaires enregistrés.') });
      onSaved();
    } catch {
      setMessage({ failed: true, text: localText('Die Gegenspieler wurden nicht gespeichert. Bitte versuche es nochmals.', 'Les adversaires n’ont pas été enregistrés. Réessaie.') });
    }
  };

  return (
    <Card data-testid="matchday-marking" className="mb-4 border-white/[0.08] bg-card/80">
      <CardContent className="space-y-3 p-5">
        <div className="flex items-center gap-3">
          <Shield className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-white">{localText('Wer deckt wen', 'Qui marque qui')}</h2>
            <p className="text-xs text-muted-foreground">{localText('Gilt für alle Standards in der Abwehr. Jeder sieht nur seinen eigenen Gegenspieler, und nur über den Link dieses Spieltags. Schreib keine Namen, die Nummer genügt.', 'Vaut pour toutes les combinaisons défensives. Chacun ne voit que son adversaire, et seulement avec le lien de ce match. N’écris pas de noms, le numéro suffit.')}</p>
          </div>
        </div>
        <ul className="space-y-3">
          {rows.map(player => {
            const name = `${player.firstName} ${player.lastName}`;
            return (
              <li key={player.id} className="grid grid-cols-[4.5rem_1fr] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_minmax(0,1.5fr)]">
                <p className="col-span-2 break-words text-sm text-white sm:col-span-1">
                  {player.shirtNumber ? `#${player.shirtNumber} ` : ''}{name}
                  {absenceReason(player, squad) && <span className="text-xs text-amber-300"> · {localText('fällt aus', 'absent')}</span>}
                </p>
                <input aria-label={`${localText('Nummer des Gegenspielers für', 'Numéro de l’adversaire pour')} ${name}`} inputMode="numeric" maxLength={2} placeholder={localText('Nr.', 'Nº')}
                  className={fieldClass} disabled={update.isPending} value={draft[player.id]?.number ?? ''} onChange={e => edit(player.id, { number: e.target.value })} />
                <input aria-label={`${localText('Hinweis für', 'Conseil pour')} ${name}`} maxLength={60} placeholder={localText('z. B. kopfballstark', 'p. ex. fort de la tête')}
                  className={fieldClass} disabled={update.isPending} value={draft[player.id]?.hint ?? ''} onChange={e => edit(player.id, { hint: e.target.value })} />
              </li>
            );
          })}
        </ul>
        {!marking && <p role="alert" className="text-xs text-amber-300">{localText('Jeder Gegenspieler braucht eine Nummer von 1 bis 99.', 'Chaque adversaire a besoin d’un numéro de 1 à 99.')}</p>}
        {message && <p role={message.failed ? 'alert' : 'status'} className={`text-sm ${message.failed ? 'text-amber-300' : 'text-emerald-400'}`}>{message.text}</p>}
        <Button className="min-h-11 w-full" disabled={!marking || !dirty || update.isPending} onClick={() => { void save(); }}>
          {update.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {localText('Gegenspieler speichern', 'Enregistrer les adversaires')}
        </Button>
      </CardContent>
    </Card>
  );
}
