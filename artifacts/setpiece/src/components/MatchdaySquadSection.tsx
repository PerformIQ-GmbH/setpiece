import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getMatchday,
  useUpdateMatchday,
  type Player,
  type MatchdaySquad,
} from '@workspace/api-client-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Users, Check, Loader2, Info, ListChecks, AlertCircle, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { describeError } from '@/lib/apiErrors';
import { localText } from '@/lib/frEditor';

interface MatchdaySquadSectionProps {
  teamId: string;
  matchdayId: string;
  players: Player[];
  starterIds: Set<string>;
  benchIds: Set<string>;
  onChange: (next: { starters: Set<string>; bench: Set<string> }) => void;
  persistedSquad: MatchdaySquad | null | undefined;
  onSaved?: () => void;
}

const STATUS_TONE: Record<string, string> = {
  active: 'text-emerald-400/80',
  injured: 'text-red-400',
  suspended: 'text-red-400',
  inactive: 'text-amber-300',
};

const STATUS_FR: Record<string, string> = { injured: 'Blessé', suspended: 'Suspendu', inactive: 'Inactif' };

function statusBadge(p: Player) {
  const s = (p.status ?? 'active').toLowerCase();
  return s === 'active' ? null : (
    <span className={cn('ml-auto text-[8px] uppercase tracking-wider font-bold', STATUS_TONE[s] ?? 'text-amber-300')}>
      {localText(s, STATUS_FR[s] ?? s)}
    </span>
  );
}

type Takers = { penalty: string[]; directFreeKick: string[] };
const TAKER_KINDS: Array<{ key: keyof Takers; label: string }> = [
  { key: 'penalty', label: localText('Elfmeter', 'Penalty') },
  { key: 'directFreeKick', label: localText('Freistoss direkt', 'Coup franc direct') },
];
const takersOf = (squad: MatchdaySquad | null | undefined): Takers => ({
  penalty: squad?.takers?.penalty ?? [],
  directFreeKick: squad?.takers?.directFreeKick ?? [],
});

function setsEqual(a: Set<string>, b: Set<string>) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

export function MatchdaySquadSection({
  teamId,
  matchdayId,
  players,
  starterIds,
  benchIds,
  onChange,
  persistedSquad,
  onSaved,
}: MatchdaySquadSectionProps) {
  const update = useUpdateMatchday();
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const persistedStarterSet = useMemo(
    () => new Set(persistedSquad?.starters ?? []),
    [persistedSquad],
  );
  const persistedBenchSet = useMemo(
    () => new Set(persistedSquad?.bench ?? []),
    [persistedSquad],
  );

  const persistedTakers = useMemo(() => takersOf(persistedSquad), [persistedSquad]);
  const [takers, setTakers] = useState<Takers>(persistedTakers);
  // Compared by content: saving opponents or swaps must not drop unsaved takers.
  const persistedTakersKey = JSON.stringify(persistedTakers);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setTakers(persistedTakers), [persistedTakersKey]);
  const setTaker = (kind: keyof Takers, index: number, playerId: string) => {
    setTakers(prev => {
      const list = [...prev[kind]];
      list[index] = playerId;
      // Reihenfolge ohne Lücken und ohne Doppelnennung speichern.
      return { ...prev, [kind]: list.filter((id, i) => id && list.indexOf(id) === i) };
    });
  };
  const takerCandidates = useMemo(() => {
    const inSquad = players.filter(p => starterIds.has(p.id) || benchIds.has(p.id));
    return inSquad.length ? inSquad : players.filter(p => (p.status ?? 'active') === 'active');
  }, [players, starterIds, benchIds]);

  const dirty =
    !setsEqual(starterIds, persistedStarterSet) || !setsEqual(benchIds, persistedBenchSet) ||
    JSON.stringify(takers) !== JSON.stringify(persistedTakers);

  // Clear the "Saved" pill if the user starts editing again.
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    if (dirty && !dirtyRef.current) setSavedAt(null);
    dirtyRef.current = dirty;
  }, [dirty]);

  const toggleStarter = (id: string) => {
    const nextStarters = new Set(starterIds);
    const nextBench = new Set(benchIds);
    if (nextStarters.has(id)) nextStarters.delete(id);
    else {
      nextStarters.add(id);
      nextBench.delete(id);
    }
    onChange({ starters: nextStarters, bench: nextBench });
  };

  const toggleBench = (id: string) => {
    const nextStarters = new Set(starterIds);
    const nextBench = new Set(benchIds);
    if (nextBench.has(id)) nextBench.delete(id);
    else {
      nextBench.add(id);
      nextStarters.delete(id);
    }
    onChange({ starters: nextStarters, bench: nextBench });
  };

  const autoFillFromRoster = () => {
    const active = players.filter(p => (p.status ?? 'active') === 'active');
    const starters = active.slice(0, 11).map(p => p.id);
    const bench = active.slice(11, 18).map(p => p.id);
    onChange({ starters: new Set(starters), bench: new Set(bench) });
  };

  const clearAll = () => {
    onChange({ starters: new Set(), bench: new Set() });
  };

  const save = async () => {
    setError(null);
    try {
      // Fresh, so opponents another coach saved meanwhile stay.
      const { squad: current } = await getMatchday(teamId, matchdayId);
      await update.mutateAsync({
        teamId,
        matchdayId,
        data: {
          squad: {
            ...current,
            starters: Array.from(starterIds),
            bench: Array.from(benchIds),
            takers,
          },
        },
      });
      setSavedAt(Date.now());
      onSaved?.();
    } catch (err) {
      setError(describeError(err, localText("Das Aufgebot konnte nicht gespeichert werden. Prüfe die Verbindung und versuche es nochmals.", "Impossible d’enregistrer l’effectif. Vérifie ta connexion et réessaie.")));
    }
  };

  return (
    <Card data-tutorial="squad" className="mb-4 border-white/[0.08] bg-card/80 overflow-hidden">
      <CardContent className="p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0">
            <ListChecks className="w-4 h-4 text-white/80" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-display font-bold text-sm text-white">{localText("Squad for this matchday", "Effectif du match")}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {localText("Pick your starting XI + bench once. The Matchday Assistant and other tools will use this squad by default.", "Choisis une fois les titulaires et le banc. L’assistant utilise cet effectif.")}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!dirty && savedAt !== null && (
              <span className="text-[10px] text-emerald-300 flex items-center gap-1" data-testid="squad-saved-indicator">
                <Check className="w-3 h-3" /> {localText("Saved", "Enregistré")}
              </span>
            )}
            <Button
              size="sm"
              onClick={save}
              disabled={!dirty || update.isPending}
              className="rounded-xl"
              data-testid="save-squad"
            >
              {update.isPending ? (
                <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> {localText("Saving…", "Enregistrement…")}</>
              ) : (
                <>{localText("Save squad", "Enregistrer l’effectif")}</>
              )}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <SquadList
            title={localText("Starting XI", "Titulaires")}
            accent="primary"
            count={starterIds.size}
            total={players.length}
            players={players}
            selected={starterIds}
            otherSelected={benchIds}
            onToggle={toggleStarter}
          />
          <SquadList
            title={localText("Bench", "Banc")}
            accent="muted"
            count={benchIds.size}
            total={players.length}
            players={players}
            selected={benchIds}
            otherSelected={starterIds}
            onToggle={toggleBench}
          />
        </div>

        <div className="flex items-center gap-3 mt-3 flex-wrap">
          <button
            onClick={autoFillFromRoster}
            className="text-[11px] text-primary hover:underline"
            data-testid="autofill-squad"
          >
            {localText("Prefill from active roster", "Remplir avec l’effectif actif")}
          </button>
          <button
            onClick={clearAll}
            className="text-[11px] text-muted-foreground hover:text-white"
            data-testid="clear-squad"
          >
            {localText("Clear", "Vider")}
          </button>
          <p className="text-[10px] text-muted-foreground ml-auto flex items-center gap-1.5">
            <Info className="w-3 h-3" /> {localText("A player can only be on one list.", "Un joueur ne peut figurer que sur une liste.")}
          </p>
        </div>

        <div className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3" data-testid="squad-takers" data-tutorial="takers">
          <label className="section-label flex items-center gap-2 mb-2">
            <Target className="h-3.5 w-3.5" /> {localText('Schützen (erscheinen auf dem Garderoben-Aushang)', 'Tireurs (affichés sur la feuille de vestiaire)')}
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {TAKER_KINDS.map(kind => (
              <div key={kind.key}>
                <p className="text-[11px] text-white mb-1.5">{kind.label}</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 1, 2].map(i => (
                    <select
                      key={i}
                      aria-label={`${kind.label} ${i + 1}. ${localText('Schütze', 'tireur')}`}
                      value={takers[kind.key][i] ?? ''}
                      disabled={i > takers[kind.key].length}
                      onChange={e => setTaker(kind.key, i, e.target.value)}
                      className="min-h-9 rounded-lg border border-white/[0.08] bg-background px-2 text-[11px] text-white disabled:opacity-40"
                      data-testid={`taker-${kind.key}-${i}`}
                    >
                      <option value="">{i + 1}. –</option>
                      {takerCandidates.map(p => (
                        <option key={p.id} value={p.id}>{i + 1}. {p.shirtNumber ? `#${p.shirtNumber} ` : ''}{p.firstName} {p.lastName}</option>
                      ))}
                    </select>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-300">
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SquadList({
  title, count, total, players, selected, otherSelected, onToggle, accent,
}: {
  title: string;
  count: number;
  total: number;
  players: Player[];
  selected: Set<string>;
  otherSelected: Set<string>;
  onToggle: (id: string) => void;
  accent: 'primary' | 'muted';
}) {
  const isPrimary = accent === 'primary';
  return (
    <div>
      <div className="flex items-center justify-between mb-2.5">
        <label className="section-label flex items-center gap-2">
          <Users className="h-3.5 w-3.5" /> {title} ({count}/{total})
        </label>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto rounded-xl border border-white/[0.06] p-2 bg-white/[0.02]">
        {players.length === 0 && (
          <p className="text-xs text-muted-foreground p-2 col-span-full">{localText("No players in this team yet.", "Aucun joueur dans cette équipe.")}</p>
        )}
        {players.map(p => {
          const sel = selected.has(p.id);
          const inOther = otherSelected.has(p.id);
          const blocked = p.status === 'injured' || p.status === 'suspended' || p.status === 'inactive';
          return (
            <button
              key={p.id}
              onClick={() => onToggle(p.id)}
              aria-pressed={sel}
              className={cn(
                'flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] text-left transition-all',
                sel
                  ? (isPrimary
                    ? 'bg-primary/15 border-primary/40 text-white'
                    : 'bg-white/[0.08] border-white/30 text-white')
                  : 'bg-white/[0.02] border-white/[0.06] text-muted-foreground hover:border-white/[0.12]',
                inOther && !sel && 'opacity-80',
                blocked && !sel && 'opacity-80',
              )}
              data-testid={`squad-${isPrimary ? 'starter' : 'bench'}-toggle-${p.id}`}
              title={inOther ? (isPrimary ? localText("Currently on the bench. Selecting moves the player here.", "Sur le banc. Le choisir le déplace ici.") : localText("Currently in the starting XI. Selecting moves the player here.", "Titulaire. Le choisir le déplace ici.")) : undefined}
            >
              <span className={cn(
                'w-3 h-3 rounded border flex items-center justify-center shrink-0',
                sel ? (isPrimary ? 'bg-primary border-primary' : 'bg-white/80 border-white') : 'border-white/20',
              )}>
                {sel && <Check className={cn('w-2.5 h-2.5 text-black')} />}
              </span>
              {p.shirtNumber && <span className="font-mono text-[10px] text-muted-foreground">#{p.shirtNumber}</span>}
              <span className="truncate">{p.firstName} {p.lastName}</span>
              {statusBadge(p)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
