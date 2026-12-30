import { useEffect, useMemo, useRef, useState } from 'react';
import { getMatchday, getSetPiece, getSetPieceRoleSuggestions, useUpdateMatchday, useUpsertAssignment } from '@workspace/api-client-react';
import type { MatchdaySquad, Player, SetPieceDetail } from '@workspace/api-client-react';
import { ArrowRight, Loader2, Undo2, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  absentTakers, candidatesFor, findAbsences, mergeSwaps, pickReplacements, substitution, withoutAbsentTakers, absenceReason,
  type Absence, type AbsenceReason, type Swap,
} from '@/lib/absences';
import { localText } from '@/lib/frEditor';
import { moveMarking } from '@/lib/marking';
import { readSwaps, writeSwaps } from '@/lib/matchdaySwaps';

const REASONS: Record<AbsenceReason, string> = {
  injured: localText('Verletzt', 'Blessé'),
  suspended: localText('Gesperrt', 'Suspendu'),
  inactive: localText('Inaktiv', 'Inactif'),
  not_in_squad: localText('Nicht im Aufgebot', 'Hors effectif'),
};
const TAKERS = { penalty: localText('Elfmeter', 'Penalty'), directFreeKick: localText('Freistoss direkt', 'Coup franc direct') };
const nameOf = (player?: Player) => player ? `${player.shirtNumber ? `#${player.shirtNumber} ` : ''}${player.firstName} ${player.lastName}` : '–';
const selectClass = 'min-h-11 w-full min-w-0 rounded-lg border border-white/[0.12] bg-background px-3 text-sm text-white disabled:opacity-50';

/** Roles whose player is missing, and substitutions across every set piece of the matchday. */
export function MatchdayAbsences({ teamId, matchdayId, pieces, players, squad, squadIsDirty, onChanged, onSquadSaved }: {
  teamId: string;
  matchdayId: string;
  pieces: SetPieceDetail[];
  players: Player[];
  /** The saved line-up, not one still being picked. */
  squad: MatchdaySquad | null;
  squadIsDirty: boolean;
  onChanged: () => void;
  onSquadSaved: () => void;
}) {
  const upsert = useUpsertAssignment();
  const updateMatchday = useUpdateMatchday();
  const [ranked, setRanked] = useState<Record<string, string[]>>({});
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [swaps, setSwaps] = useState<Swap[]>(() => readSwaps(matchdayId));
  const [playerOut, setPlayerOut] = useState('');
  const [playerIn, setPlayerIn] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null);
  const running = useRef(false);

  const byId = useMemo(() => new Map(players.map(p => [p.id, p])), [players]);
  const absences = useMemo(() => findAbsences(pieces, players, squad), [pieces, players, squad]);
  const takers = absentTakers(squad, players);
  const picks = useMemo(() => pickReplacements(absences, pieces, players, squad, ranked), [absences, pieces, players, squad, ranked]);

  // The server knows who fits a role. Until it answers, or if it does not, line-up order decides.
  const absentKey = absences.map(a => `${a.roleId}:${a.playerId}`).join();
  useEffect(() => {
    setChosen({});
    let cancelled = false;
    for (const piece of pieces.filter(p => absences.some(a => a.pieceId === p.id))) {
      const playerIds = candidatesFor(piece, players, squad).map(p => p.id);
      if (playerIds.length === 0) continue;
      getSetPieceRoleSuggestions(teamId, piece.id, { playerIds }).then(({ roles }) => {
        if (!cancelled) setRanked(prev => ({ ...prev, ...Object.fromEntries(roles.map(r => [r.roleId, r.candidates.map(c => c.playerId)])) }));
      }).catch(() => { /* Line-up order stays. */ });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, absentKey]);

  /** Whoever takes over a role in defence also takes over the opponent. */
  const passOpponents = async (done: Swap[], undo: boolean) => {
    const own = squad?.marking;
    if (!own || moveMarking(own, done, pieces, undo) === own) return 'none';
    try {
      const { squad: current } = await getMatchday(teamId, matchdayId);
      const marking = moveMarking(current?.marking ?? [], done, pieces, undo);
      if (!current || marking === current.marking) return 'none';
      await updateMatchday.mutateAsync({ teamId, matchdayId, data: { squad: { ...current, marking } } });
      onSquadSaved();
      return 'moved';
    } catch {
      return 'failed';
    }
  };

  /** Writes role by role and leaves alone what someone else changed since. */
  const save = async (changes: Swap[], undo = false) => {
    if (running.current || changes.length === 0) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    const done: Swap[] = [];
    let skipped = 0;
    let failed = false;
    for (const pieceId of new Set(changes.map(c => c.pieceId))) {
      const own = changes.filter(c => c.pieceId === pieceId);
      let handled = 0;
      try {
        const { assignments } = await getSetPiece(teamId, pieceId);
        for (const swap of own) {
          const { roleId, playerId: originalId, backupPlayerId } = swap.before;
          if (assignments.find(a => a.roleId === roleId)?.playerId === (undo ? swap.playerId : originalId)) {
            await upsert.mutateAsync({ teamId, setPieceId: pieceId, data: undo
              ? { roleId, playerId: originalId, backupPlayerId: backupPlayerId ?? null }
              : { roleId, playerId: swap.playerId, backupPlayerId: originalId } });
            done.push(swap);
          } else skipped += 1;
          handled += 1;
        }
      } catch (err) {
        // 400 and 404: the set piece, role or player no longer exists, so trying again cannot help.
        if ([400, 404].includes((err as { status?: number }).status ?? 0)) skipped += own.length - handled;
        else failed = true;
      }
    }
    // After an undo, only what could not be written because of an error is worth another try.
    const next = undo ? (failed ? swaps.filter(s => !done.includes(s)) : []) : mergeSwaps(swaps, done);
    setSwaps(next);
    writeSwaps(matchdayId, next);
    const opponents = await passOpponents(done, undo);
    const count = `${done.length} ${done.length === 1 ? localText('Rolle', 'rôle') : localText('Rollen', 'rôles')}`;
    setMessage({
      failed: failed || skipped > 0 || opponents === 'failed',
      text: [
        undo ? `${count} ${localText('zurückgestellt.', 'rétablis.')}` : `${count} ${localText('getauscht.', 'remplacés.')}`,
        failed ? localText('Der Rest wurde nicht gespeichert. Prüfe die Verbindung und versuche es nochmals.', 'Le reste n’a pas été enregistré. Vérifie ta connexion et réessaie.') : '',
        skipped ? `${skipped} ${localText('unverändert gelassen, weil sich dort inzwischen etwas geändert hat.', 'laissés tels quels, car modifiés entre-temps.')}` : '',
        opponents === 'moved' ? localText('Der Gegenspieler ist mit übergeben.', 'L’adversaire à marquer est transmis aussi.') : '',
        opponents === 'failed' ? localText('Der Gegenspieler wurde nicht übergeben. Trage ihn unten neu ein.', 'L’adversaire à marquer n’a pas été transmis. Saisis-le à nouveau ci-dessous.') : '',
      ].filter(Boolean).join(' '),
    });
    if (!undo && !failed) { setPlayerOut(''); setPlayerIn(''); }
    running.current = false;
    setBusy(false);
    onChanged();
  };

  const swapFor = (absence: Absence): Swap | null => {
    const before = pieces.find(p => p.id === absence.pieceId)?.assignments.find(a => a.roleId === absence.roleId);
    const playerId = chosen[absence.roleId] ?? picks[absence.roleId];
    return before && playerId ? { pieceId: absence.pieceId, before: { roleId: before.roleId, playerId: before.playerId, backupPlayerId: before.backupPlayerId }, playerId } : null;
  };
  // Two rows of one set piece could be set to the same player by hand.
  const proposals = absences.flatMap(a => swapFor(a) ?? []);
  const clash = proposals.some((s, i) => proposals.findIndex(o => o.pieceId === s.pieceId && o.playerId === s.playerId) !== i);

  const removeTakers = async () => {
    if (!squad || running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      // Fresh, so opponents or a line-up another coach saved meanwhile stay.
      const { squad: current } = await getMatchday(teamId, matchdayId);
      if (current) await updateMatchday.mutateAsync({ teamId, matchdayId, data: { squad: withoutAbsentTakers(current, players) } });
      onSquadSaved();
    } catch {
      setMessage({ failed: true, text: localText('Die Schützen wurden nicht gespeichert. Bitte versuche es nochmals.', 'Les tireurs n’ont pas été enregistrés. Réessaie.') });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const assigned = players.filter(p => pieces.some(piece => piece.assignments.some(a => a.playerId === p.id)));
  const available = players.filter(p => p.id !== playerOut && !absenceReason(p, squad));
  // The bench comes on, so it leads the list.
  const incoming = [...available.filter(p => squad?.bench.includes(p.id)), ...available.filter(p => !squad?.bench.includes(p.id))];
  const sub = playerOut && playerIn ? substitution(pieces, playerOut, playerIn) : null;
  const roleName = (s: Swap) => {
    const piece = pieces.find(p => p.id === s.pieceId);
    return `${piece?.title}: ${piece?.roles.find(r => r.id === s.before.roleId)?.name}`;
  };

  if (assigned.length === 0 && takers.length === 0) return null;

  return (
    <Card data-testid="matchday-absences" className="mb-4 border-white/[0.08] bg-card/80">
      <CardContent className="space-y-5 p-5">
        <div className="flex items-center gap-3">
          <UserX className={`h-5 w-5 shrink-0 ${absences.length ? 'text-amber-400' : 'text-muted-foreground'}`} aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-white">{localText('Ausfälle und Wechsel', 'Absences et remplacements')}</h2>
            <p className="text-xs text-muted-foreground">
              {absences.length === 0
                ? localText('Alle besetzten Rollen haben einen verfügbaren Spieler.', 'Tous les rôles attribués ont un joueur disponible.')
                : `${absences.length} ${absences.length === 1 ? localText('Rolle braucht Ersatz.', 'rôle à remplacer.') : localText('Rollen brauchen Ersatz.', 'rôles à remplacer.')}`}
            </p>
          </div>
        </div>

        {absences.length > 0 && (
          <div className="space-y-2">
            <ul className="space-y-2">
              {absences.map(absence => {
                const piece = pieces.find(p => p.id === absence.pieceId)!;
                const options = candidatesFor(piece, players, squad);
                const swap = swapFor(absence);
                const label = `${absence.pieceTitle}, ${absence.roleName}`;
                return (
                  <li key={absence.roleId} className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3">
                    <p className="break-words text-sm font-semibold text-white">{absence.roleName} <span className="font-normal text-muted-foreground">· {absence.pieceTitle}</span></p>
                    <p className="mt-0.5 break-words text-xs text-amber-300">{nameOf(byId.get(absence.playerId))} · {REASONS[absence.reason]}</p>
                    {options.length === 0
                      ? <p className="mt-2 text-xs text-muted-foreground">{localText('Niemand ist frei. Alle verfügbaren Spieler haben in diesem Standard schon eine Rolle.', 'Personne n’est libre. Tous les joueurs disponibles ont déjà un rôle dans cette combinaison.')}</p>
                      : <div className="mt-2 flex gap-2">
                          <select aria-label={`${localText('Ersatz für', 'Remplaçant pour')} ${label}`} className={selectClass} disabled={busy}
                            value={swap?.playerId ?? ''} onChange={e => setChosen(prev => ({ ...prev, [absence.roleId]: e.target.value }))}>
                            {!swap && <option value="">{localText('Spieler wählen …', 'Choisir un joueur…')}</option>}
                            {options.map(p => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
                          </select>
                          <Button variant="outline" className="min-h-11 shrink-0" disabled={busy || !swap} onClick={() => { if (swap) void save([swap]); }}
                            aria-label={`${localText('Tauschen', 'Remplacer')}: ${label}`}>
                            {localText('Tauschen', 'Remplacer')}
                          </Button>
                        </div>}
                  </li>
                );
              })}
            </ul>
            {proposals.length > 1 && (
              <Button className="min-h-11 w-full whitespace-normal" disabled={busy || clash} onClick={() => { void save(proposals); }}>
                {localText('Alle Vorschläge übernehmen', 'Appliquer toutes les propositions')} ({proposals.length})
              </Button>
            )}
            {clash && <p role="alert" className="text-xs text-amber-300">{localText('Ein Spieler steht im selben Standard zweimal. Wähle für eine Rolle jemand anderen.', 'Un joueur figure deux fois dans la même combinaison. Choisis quelqu’un d’autre pour un des rôles.')}</p>}
          </div>
        )}

        {takers.length > 0 && (
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3">
            <p className="text-sm font-semibold text-white">{localText('Schützen fallen aus', 'Des tireurs sont absents')}</p>
            <ul className="mt-1 text-xs text-amber-300">
              {takers.map(taker => <li key={`${taker.kind}-${taker.index}`} className="break-words">{TAKERS[taker.kind]}, {taker.index + 1}.: {nameOf(byId.get(taker.playerId))} · {REASONS[taker.reason]}</li>)}
            </ul>
            <Button variant="outline" className="mt-2 min-h-11 w-full whitespace-normal" disabled={busy || squadIsDirty} onClick={() => { void removeTakers(); }}>
              {localText('Von der Liste nehmen, der Nächste rückt nach', 'Retirer de la liste, le suivant avance')}
            </Button>
            {squadIsDirty && <p className="mt-1 text-xs text-muted-foreground">{localText('Speichere zuerst das Aufgebot.', 'Enregistre d’abord l’effectif.')}</p>}
          </div>
        )}

        {assigned.length > 0 && (
          <section className="border-t border-white/[0.06] pt-4">
            <h3 className="text-sm font-semibold text-white">{localText('Wechsel im Spiel', 'Remplacement en match')}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">{localText('Der Neue übernimmt alle Rollen des anderen in diesem Spieltag.', 'Le remplaçant reprend tous les rôles de l’autre joueur pour ce match.')}</p>
            <div className="mt-3 grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
              <select aria-label={localText('Spieler raus', 'Joueur sortant')} className={selectClass} disabled={busy} value={playerOut}
                onChange={e => { setPlayerOut(e.target.value); if (e.target.value === playerIn) setPlayerIn(''); }}>
                <option value="">{localText('Spieler raus …', 'Joueur sortant…')}</option>
                {assigned.map(p => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
              </select>
              <ArrowRight className="hidden h-4 w-4 text-muted-foreground sm:block" aria-hidden="true" />
              <select aria-label={localText('Spieler rein', 'Joueur entrant')} className={selectClass} disabled={busy || !playerOut} value={playerIn} onChange={e => setPlayerIn(e.target.value)}>
                <option value="">{localText('Spieler rein …', 'Joueur entrant…')}</option>
                {incoming.map(p => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
              </select>
            </div>
            {sub && (
              <div className="mt-3 space-y-2">
                {sub.swaps.length > 0 && <ul className="space-y-1 text-sm text-white">{sub.swaps.map(s => <li key={s.before.roleId} className="break-words">{roleName(s)}</li>)}</ul>}
                {sub.blocked.map(piece => (
                  <p key={piece.id} className="break-words text-xs text-amber-300">
                    {piece.title}: {localText('Der neue Spieler hat hier schon eine Rolle. Besetze diesen Standard im Editor.', 'Le remplaçant y a déjà un rôle. Modifie cette combinaison dans l’éditeur.')}
                  </p>
                ))}
                <Button className="min-h-11 w-full" disabled={busy || sub.swaps.length === 0} onClick={() => { void save(sub.swaps); }}>
                  {localText('Wechsel speichern', 'Enregistrer le remplacement')}
                </Button>
              </div>
            )}
          </section>
        )}

        {busy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {localText('Wird gespeichert …', 'Enregistrement…')}</p>}
        {message && <p role={message.failed ? 'alert' : 'status'} className={`text-sm ${message.failed ? 'text-amber-300' : 'text-emerald-400'}`}>{message.text}</p>}
        {swaps.length > 0 && (
          <div className="rounded-xl border border-white/[0.08] p-3">
            <p className="text-xs text-muted-foreground">{localText('Die neue Besetzung gilt für diese Standards auch in anderen Spieltagen, bis du sie zurückstellst.', 'La nouvelle attribution vaut aussi pour les autres matchs, jusqu’à ce que tu la rétablisses.')}</p>
            <Button variant="outline" className="mt-2 min-h-11 w-full whitespace-normal" disabled={busy} onClick={() => { void save(swaps, true); }}>
              <Undo2 className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" /> {localText('Ursprüngliche Besetzung wiederherstellen', 'Rétablir l’attribution d’origine')} ({swaps.length})
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
