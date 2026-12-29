import { useMemo, useRef, useState } from 'react';
import { useCreatePlayer, useGetPricingData, useUpdatePlayer } from '@workspace/api-client-react';
import type { Player, Team } from '@workspace/api-client-react';
import { ArrowLeftRight, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { describeError, planLimitOf } from '@/lib/apiErrors';
import { localText } from '@/lib/frEditor';
import { parseRoster, rosterStates, type Foot, type RosterRow, type RosterState } from '@/lib/rosterPaste';

type Row = RosterRow & { id: number; failed?: boolean };
const FOOT: Record<Foot, string> = { left: localText('Links', 'Gauche'), right: localText('Rechts', 'Droit'), both: localText('Beidfüssig', 'Les deux pieds') };
const fieldClass = 'min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-2.5 text-sm text-white outline-none focus:border-primary';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function stateText(state: RosterState, row: Row) {
  switch (state.kind) {
    case 'new': return row.foot ? `${localText('Neu', 'Nouveau')} · ${FOOT[row.foot]}` : localText('Neu', 'Nouveau');
    case 'known': return localText('Schon im Kader, bleibt unverändert', 'Déjà dans l’effectif, inchangé');
    case 'number': return `${localText('Schon im Kader, neue Nummer', 'Déjà dans l’effectif, nouveau numéro')}: ${state.player.shirtNumber ?? '–'} → ${Number(row.number)}`;
    case 'twice': return localText('Steht zweimal in der Liste, wird übersprungen', 'En double dans la liste, ignoré');
    case 'incomplete': return localText('Vorname, Nachname und eine Nummer von 1 bis 99 oder keine', 'Prénom, nom et un numéro de 1 à 99, ou aucun');
  }
}

/** Paste a list, check it, save it. Rows that fail stay for another try. */
export function RosterPasteDialog({ teamId, team, players, onClose, onSaved }: {
  teamId: string;
  team?: Team;
  players: Player[];
  onClose: () => void;
  /** Resolves once the roster is fresh, so a retry does not add someone twice. */
  onSaved: () => Promise<unknown>;
}) {
  const createPlayer = useCreatePlayer();
  const updatePlayer = useUpdatePlayer();
  const { data: pricing } = useGetPricingData();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null);
  const running = useRef(false);

  const states = useMemo(() => rosterStates(rows ?? [], players), [rows, players]);
  const count = (kind: RosterState['kind']) => states.filter(s => s.kind === kind).length;
  const added = count('new'), renumbered = count('number'), open = count('incomplete');
  const limit = pricing?.tiers.find(tier => tier.id === (team?.effectiveTier ?? team?.tier))?.limits?.maxPlayers;
  const free = limit === undefined ? undefined : Math.max(0, limit - players.length);
  const tooMany = free !== undefined && added > free;
  const busy = progress !== null;

  const edit = (id: number, patch: Partial<Row>) => setRows(prev => prev && prev.map(row => row.id === id ? { ...row, ...patch, failed: false } : row));
  const preview = () => {
    const found = parseRoster(text).map((row, id) => ({ ...row, id }));
    setMessage(found.length ? null : { failed: true, text: localText('In diesem Text steht kein Spieler.', 'Aucun joueur dans ce texte.') });
    if (found.length) setRows(found);
  };

  const save = async () => {
    if (running.current || !rows) return;
    running.current = true;
    setMessage(null);
    const todo = rows.flatMap((row, i) => states[i].kind === 'new' || states[i].kind === 'number' ? [{ row, state: states[i] }] : []);
    const saved = new Set<number>();
    const failed = new Set<number>();
    let error: unknown;
    for (const [i, { row, state }] of todo.entries()) {
      setProgress({ done: i, of: todo.length });
      const shirtNumber = row.number.trim() ? Number(row.number) : null;
      try {
        if (state.kind === 'number') await updatePlayer.mutateAsync({ teamId, playerId: state.player.id, data: { shirtNumber } });
        else await createPlayer.mutateAsync({ teamId, data: { firstName: row.firstName.trim(), lastName: row.lastName.trim(), shirtNumber, dominantFoot: row.foot } });
        saved.add(row.id);
      } catch (err) {
        error = err;
        failed.add(row.id);
        // Full plan or signed out: the remaining rows would fail the same way.
        if (planLimitOf(err) || (err as { status?: number })?.status === 401) break;
      }
    }
    await onSaved();
    running.current = false;
    setProgress(null);
    if (!error) { onClose(); return; }
    setRows(rows.filter(row => !saved.has(row.id)).map(row => ({ ...row, failed: failed.has(row.id) })));
    setMessage({ failed: true, text: `${plural(saved.size, localText('Spieler gespeichert.', 'joueur enregistré.'), localText('Spieler gespeichert.', 'joueurs enregistrés.'))} ${describeError(error,
      localText('Der Rest steht noch hier. Prüfe die Verbindung und speichere nochmals.', 'Le reste est encore ici. Vérifie ta connexion et enregistre à nouveau.'),
      localText('Entferne Zeilen oder wechsle unter «Preise» auf einen grösseren Plan.', 'Supprime des lignes ou change d’offre dans les tarifs.'))}` });
  };

  return (
    <Dialog open onOpenChange={next => { if (!next && !busy) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto border-border bg-card sm:max-w-lg" onInteractOutside={e => { if (text) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{localText('Kader als Liste einfügen', 'Coller une liste de joueurs')}</DialogTitle>
          <DialogDescription>{rows
            ? localText('Prüfe die Namen. Gespeichert wird erst mit dem Knopf unten.', 'Vérifie les noms. Rien n’est enregistré avant le bouton du bas.')
            : localText('Kopiere deine Liste aus einer Nachricht, einem Dokument oder aus Excel. Ein Spieler pro Zeile, die Nummer davor oder dahinter.', 'Copie ta liste depuis un message, un document ou Excel. Un joueur par ligne, le numéro avant ou après.')}</DialogDescription>
        </DialogHeader>

        {!rows ? (
          <div className="space-y-3">
            <textarea aria-label={localText('Spielerliste', 'Liste des joueurs')} rows={10} value={text} onChange={e => setText(e.target.value)}
              placeholder={localText('7 Robin Muster\n9 Kim Beispiel links\nTest, Sascha 10', '7 Robin Exemple\n9 Kim Modèle gauche\nTest, Sascha 10')}
              className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-base outline-none focus:border-primary sm:text-sm" />
            {message && <p role="alert" className="text-sm text-amber-300">{message.text}</p>}
            <Button className="min-h-11 w-full" disabled={!text.trim()} onClick={preview}>{localText('Liste prüfen', 'Vérifier la liste')}</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" className="min-h-11" disabled={busy} onClick={() => { setRows(null); setMessage(null); }}>{localText('Zurück zum Text', 'Revenir au texte')}</Button>
              <Button variant="outline" size="sm" className="min-h-11" disabled={busy} onClick={() => setRows(rows.map(row => ({ ...row, firstName: row.lastName, lastName: row.firstName })))}>
                <ArrowLeftRight className="mr-2 h-4 w-4" aria-hidden="true" /> {localText('Vor- und Nachname tauschen', 'Inverser prénom et nom')}
              </Button>
            </div>
            <ul className="space-y-2">
              {rows.map((row, i) => {
                const state = states[i];
                const label = `${localText('Zeile', 'Ligne')} ${i + 1}`;
                const quiet = state.kind === 'known' || state.kind === 'twice';
                return (
                  <li key={row.id} className={`rounded-xl border p-2.5 ${row.failed || state.kind === 'incomplete' ? 'border-amber-500/40' : 'border-border'} ${quiet ? 'opacity-70' : ''}`}>
                    <div className="grid grid-cols-[3.25rem_1fr_1fr_2.75rem] items-center gap-1.5">
                      <input aria-label={`${label}: ${localText('Nummer', 'Numéro')}`} inputMode="numeric" maxLength={3} placeholder={localText('Nr.', 'Nº')} className={fieldClass} disabled={busy} value={row.number} onChange={e => edit(row.id, { number: e.target.value })} />
                      <input aria-label={`${label}: ${localText('Vorname', 'Prénom')}`} maxLength={100} placeholder={localText('Vorname', 'Prénom')} className={fieldClass} disabled={busy} value={row.firstName} onChange={e => edit(row.id, { firstName: e.target.value })} />
                      <input aria-label={`${label}: ${localText('Nachname', 'Nom')}`} maxLength={100} placeholder={localText('Nachname', 'Nom')} className={fieldClass} disabled={busy} value={row.lastName} onChange={e => edit(row.id, { lastName: e.target.value })} />
                      <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" disabled={busy} aria-label={`${label} ${localText('entfernen', 'supprimer')}`} onClick={() => setRows(rows.filter(other => other.id !== row.id))}><X className="h-4 w-4" /></Button>
                    </div>
                    <p className={`mt-1.5 text-xs ${row.failed || state.kind === 'incomplete' ? 'text-amber-300' : 'text-muted-foreground'}`}>{row.failed ? localText('Nicht gespeichert', 'Non enregistré') : stateText(state, row)}</p>
                  </li>
                );
              })}
            </ul>
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-sm text-white">{[
                plural(added, localText('neuer Spieler', 'nouveau joueur'), localText('neue Spieler', 'nouveaux joueurs')),
                renumbered ? plural(renumbered, localText('neue Nummer', 'nouveau numéro'), localText('neue Nummern', 'nouveaux numéros')) : '',
              ].filter(Boolean).join(' · ')}</p>
              {free !== undefined && <p role={tooMany ? 'alert' : undefined} className={`text-xs ${tooMany ? 'text-amber-300' : 'text-muted-foreground'}`}>
                {`${localText('Freie Plätze in deinem Plan', 'Places libres dans ton offre')}: ${free}.`}
                {tooMany && ` ${localText('Entferne Zeilen oder wechsle unter «Preise» auf einen grösseren Plan.', 'Supprime des lignes ou change d’offre dans les tarifs.')}`}
              </p>}
              {open > 0 && <p className="text-xs text-amber-300">{plural(open, localText('Zeile ist unvollständig. Ergänze oder entferne sie.', 'ligne incomplète. Complète-la ou supprime-la.'), localText('Zeilen sind unvollständig. Ergänze oder entferne sie.', 'lignes incomplètes. Complète-les ou supprime-les.'))}</p>}
              {message && <p role="alert" className="text-sm text-amber-300">{message.text}</p>}
              <Button className="min-h-11 w-full" disabled={busy || tooMany || open > 0 || added + renumbered === 0} onClick={() => { void save(); }}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {busy ? `${localText('Wird gespeichert', 'Enregistrement')} ${progress.done + 1}/${progress.of}` : localText('In den Kader speichern', 'Enregistrer dans l’effectif')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
