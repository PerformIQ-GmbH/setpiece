import { useMemo, useState } from 'react';
import {
  useSuggestMatchdayAssignments,
  useUpsertAssignment,
  getSetPiece,
  type Player,
  type AssignmentSuggestionsResponse,
  type RoleAssignmentSuggestion,
  type SetPieceSuggestionGroup,
  type SuggestionAlternative,
  type SuitabilityBadge,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Sparkles, ChevronDown, ChevronRight, Check, Loader2, AlertCircle,
  X, Info, ShieldAlert, ShieldCheck, ListChecks, HelpCircle, Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { localText } from '@/lib/frEditor';
import { BADGE_STYLES, ROLE_CLASS_LABELS, hasProfileData } from '@/lib/roleSuitability';

interface MatchdayAssistantProps {
  teamId: string;
  matchdayId: string;
  players: Player[];
  setPieces: Array<{ id: string; title: string }>;
  starterIds: Set<string>;
  benchIds: Set<string>;
  squadIsDirty?: boolean;
  onApplied?: () => void;
}

type ApplyState = 'idle' | 'applying' | 'done' | 'error';

export function MatchdayAssistant({ teamId, matchdayId, players, setPieces, starterIds, benchIds, squadIsDirty = false, onApplied }: MatchdayAssistantProps) {
  const [open, setOpen] = useState(false);
  const mode: 'fill_empty' | 'replace_all' = 'fill_empty';
  const [suggestions, setSuggestions] = useState<AssignmentSuggestionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [applyState, setApplyState] = useState<Record<string, ApplyState>>({});
  const [applyAllState, setApplyAllState] = useState<ApplyState>('idle');

  const suggest = useSuggestMatchdayAssignments();
  const upsert = useUpsertAssignment();

  const playersById = useMemo(() => new Map(players.map(p => [p.id, p])), [players]);

  const compute = async () => {
    setError(null);
    setSuggestions(null);
    setApplyState({});
    setApplyAllState('idle');
    if (starterIds.size === 0) {
      setError(localText("Pick a starting XI in the Squad section above before requesting suggestions.", "Choisis d’abord les titulaires dans l’effectif ci-dessus."));
      return;
    }
    if (setPieces.length === 0) {
      setError(localText("Add at least one set piece to this matchday before suggesting assignments.", "Ajoute d’abord au moins une combinaison à ce match."));
      return;
    }
    try {
      const res = await suggest.mutateAsync({
        teamId,
        matchdayId,
        data: {
          starterPlayerIds: Array.from(starterIds),
          benchPlayerIds: Array.from(benchIds),
          mode,
        },
      });
      setSuggestions(res);
      const expanded = new Set<string>();
      for (const grp of res.setPieces) {
        if (grp.roles.some(r => r.suggestedPlayerId && !r.skipped)) expanded.add(grp.setPieceId);
      }
      setExpandedGroups(expanded);
    } catch (err) {
      setError(err instanceof Error ? err.message : localText("Failed to compute suggestions", "Impossible de calculer les suggestions."));
    }
  };

  const SAFE_BADGES: ReadonlyArray<SuitabilityBadge> = ['best', 'good'];

  /** `false`, wenn nicht alles gespeichert wurde. */
  const applyGroup = async (group: SetPieceSuggestionGroup, opts?: { safeOnly?: boolean }) => {
    if (!suggestions) return false;
    // Bind to mode at compute time (not the mutable UI mode).
    const appliedMode = suggestions.mode;
    const safeOnly = !!opts?.safeOnly;
    setApplyState(prev => ({ ...prev, [group.setPieceId]: 'applying' }));
    try {
      const detail = await getSetPiece(teamId, group.setPieceId);
      const existing = new Map((detail.assignments ?? []).map(a => [a.roleId, a]));
      let applied = 0;
      for (const role of group.roles) {
        if (!role.suggestedPlayerId || role.skipped) continue;
        if (safeOnly && !SAFE_BADGES.includes(role.badge)) continue;
        const cur = existing.get(role.roleId);
        if (appliedMode === 'fill_empty' && cur) continue;

        // Prefer the server-suggested backup, but never reuse the primary
        // player as their own backup; fall back to the existing backup.
        const suggestedBackup =
          role.suggestedBackupPlayerId && role.suggestedBackupPlayerId !== role.suggestedPlayerId
            ? role.suggestedBackupPlayerId
            : (cur?.backupPlayerId && cur.backupPlayerId !== role.suggestedPlayerId
                ? cur.backupPlayerId
                : undefined);

        await upsert.mutateAsync({
          teamId,
          setPieceId: group.setPieceId,
          data: {
            roleId: role.roleId,
            playerId: role.suggestedPlayerId,
            ...(suggestedBackup ? { backupPlayerId: suggestedBackup } : {}),
            ...(cur?.notes ? { notes: cur.notes } : {}),
          },
        });
        applied += 1;
      }
      setApplyState(prev => ({ ...prev, [group.setPieceId]: applied > 0 ? 'done' : 'idle' }));
      return true;
    } catch {
      setApplyState(prev => ({ ...prev, [group.setPieceId]: 'error' }));
      return false;
    }
  };

  const applyAll = async (opts?: { safeOnly?: boolean }) => {
    if (!suggestions) return;
    setApplyAllState('applying');
    setError(null);
    let complete = true;
    for (const grp of suggestions.setPieces) {
      if (!await applyGroup(grp, opts)) complete = false;
    }
    setApplyAllState(complete ? 'done' : 'error');
    if (!complete) setError(localText("Not every assignment was saved. Check your connection and try again.", "Certaines attributions n’ont pas été enregistrées. Vérifie ta connexion et réessaie."));
    onApplied?.();
  };

  const summary = useMemo(() => {
    if (!suggestions) return null;
    let total = 0, protectedCount = 0, safe = 0, review = 0, problem = 0, missing = 0;
    for (const grp of suggestions.setPieces) {
      for (const r of grp.roles) {
        total += 1;
        if (r.skipped) { protectedCount += 1; continue; }
        if (r.missingProfileData) missing += 1;
        if (r.badge === 'best' || r.badge === 'good') safe += 1;
        else if (r.badge === 'review') review += 1;
        else if (r.badge === 'problem') problem += 1;
      }
    }
    return { total, protectedCount, safe, review, problem, missing };
  }, [suggestions]);

  const totalApplicable = suggestions
    ? suggestions.setPieces.reduce((acc, g) => acc + g.roles.filter(r => r.suggestedPlayerId && !r.skipped).length, 0)
    : 0;

  return (
    <Card data-tutorial="assistant" className="mb-5 border-primary/20 bg-gradient-to-br from-primary/[0.04] via-card to-card overflow-hidden">
      <CardContent className="p-0">
        <button
          onClick={() => setOpen(o => !o)}
          className="w-full flex items-center gap-3 px-5 py-4 hover:bg-white/[0.02] transition-colors text-left"
          data-testid="matchday-assistant-toggle"
        >
          <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-display font-bold text-sm text-white">{localText("Matchday Assistant", "Assistant de match")}</h3>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {localText("Pick your starting XI + bench, then get suggested assignments for every set piece.", "Choisis les titulaires et le banc, puis reçois des suggestions de rôles pour chaque combinaison.")}
            </p>
          </div>
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
        </button>

        {open && (
          <div className="border-t border-white/[0.06] p-5 space-y-5">
            {/* Squad selection now lives in the Squad section above. */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] text-muted-foreground">
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>
                {squadIsDirty ? localText("Using current (unsaved) squad", "Effectif actuel non enregistré") : localText("Using saved squad", "Effectif enregistré")}:{' '}
                <span className="text-white font-semibold">{starterIds.size}</span> {localText("in the starting XI", "titulaires")}
                {' · '}
                <span className="text-white font-semibold">{benchIds.size}</span> {localText("on the bench", "sur le banc")}
              </span>
              <span className="ml-auto flex items-center gap-1.5 text-[10px]">
                <Info className="w-3 h-3" /> {squadIsDirty ? localText("Save in Squad section to persist", "Enregistre l’effectif ci-dessus") : localText("Edit in the Squad section above", "Modifie l’effectif ci-dessus")}
              </span>
            </div>

            {/* Mode is fixed to fill_empty for MVP — backend supports
                replace_all but the UI keeps existing picks safe. */}

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                size="sm"
                onClick={compute}
                disabled={suggest.isPending || starterIds.size === 0}
                className="rounded-xl"
                data-testid="compute-suggestions"
              >
                {suggest.isPending ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-2" />}
                {suggest.isPending ? localText("Computing…", "Calcul…") : localText("Suggest assignments", "Suggérer les rôles")}
              </Button>
              {suggestions && summary && summary.safe > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => applyAll({ safeOnly: true })}
                  disabled={applyAllState === 'applying'}
                  className="rounded-xl border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10"
                  data-testid="apply-safe"
                >
                  {applyAllState === 'applying' ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-2" />}
                  {localText("Apply safe only", "Appliquer les sûres")} ({summary.safe})
                </Button>
              )}
              {suggestions && totalApplicable > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => applyAll()}
                  disabled={applyAllState === 'applying'}
                  className="rounded-xl text-muted-foreground hover:text-white"
                  data-testid="apply-all"
                  title={localText("Fill every empty role with its suggested player, regardless of fit quality", "Attribue chaque rôle libre au joueur suggéré, même s’il convient moins bien")}
                >
                  {applyAllState === 'done' ? localText("Applied to all", "Tout est appliqué") : `${localText("Fill empty roles", "Remplir les rôles libres")} (${totalApplicable})`}
                </Button>
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-300">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{error}</span>
                <button onClick={() => setError(null)} aria-label={localText("Close", "Fermer")} className="ml-auto text-red-300/60 hover:text-red-300"><X className="w-3 h-3" /></button>
              </div>
            )}

            {/* Summary cards */}
            {summary && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                <SummaryCard label={localText("Roles", "Rôles")} value={summary.total} icon={ListChecks} tone="muted" testId="summary-total" />
                <SummaryCard label={localText("Protected", "Déjà attribués")} value={summary.protectedCount} icon={ShieldCheck} tone="muted" testId="summary-protected" />
                <SummaryCard label={localText("Safe", "Sûres")} value={summary.safe} icon={Check} tone="emerald" testId="summary-safe" />
                <SummaryCard label={localText("Review", "À vérifier")} value={summary.review} icon={AlertCircle} tone="amber" testId="summary-review" />
                <SummaryCard label={localText("Problem", "Problème")} value={summary.problem} icon={ShieldAlert} tone="red" testId="summary-problem" />
                <SummaryCard label={localText("Missing data", "Données manquantes")} value={summary.missing} icon={HelpCircle} tone="muted" testId="summary-missing" />
              </div>
            )}

            {suggestions && suggestions.setPieces.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-4">{localText("No set pieces to assign in this matchday.", "Aucune combinaison à attribuer pour ce match.")}</p>
            )}

            {suggestions && suggestions.setPieces.length > 0 && (
              <div className="space-y-2">
                {suggestions.setPieces.map(group => (
                  <SuggestionGroupCard
                    key={group.setPieceId}
                    group={group}
                    expanded={expandedGroups.has(group.setPieceId)}
                    onToggle={() => setExpandedGroups(prev => {
                      const next = new Set(prev);
                      if (next.has(group.setPieceId)) next.delete(group.setPieceId);
                      else next.add(group.setPieceId);
                      return next;
                    })}
                    playersById={playersById}
                    onApply={async () => { await applyGroup(group); onApplied?.(); }}
                    state={applyState[group.setPieceId] ?? 'idle'}
                    mode={suggestions.mode}
                  />
                ))}
              </div>
            )}

            {suggestions && totalApplicable === 0 && suggestions.setPieces.length > 0 && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
                <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{localText("No applicable suggestions — every role already has a player. Clear an assignment in the editor to receive a suggestion for it.", "Aucune suggestion à appliquer. Retire une attribution dans l’éditeur pour recevoir une suggestion.")}</span>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SummaryCard({ label, value, icon: Icon, tone, testId }: {
  label: string;
  value: number;
  icon: React.ElementType;
  tone: 'emerald' | 'amber' | 'red' | 'muted';
  testId?: string;
}) {
  const styles: Record<typeof tone, string> = {
    emerald: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300',
    amber: 'bg-amber-500/10 border-amber-500/20 text-amber-300',
    red: 'bg-red-500/10 border-red-500/20 text-red-300',
    muted: 'bg-white/[0.03] border-white/[0.08] text-muted-foreground',
  };
  return (
    <div
      className={cn('flex items-center gap-2 px-2.5 py-2 rounded-xl border', styles[tone])}
      data-testid={testId}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <div className="min-w-0">
        <p className="text-[9px] uppercase tracking-wider opacity-80 leading-none">{label}</p>
        <p className="text-sm font-bold leading-tight mt-0.5">{value}</p>
      </div>
    </div>
  );
}

function SuggestionGroupCard({
  group, expanded, onToggle, playersById, onApply, state, mode,
}: {
  group: SetPieceSuggestionGroup;
  expanded: boolean;
  onToggle: () => void;
  playersById: Map<string, Player>;
  onApply: () => void;
  state: ApplyState;
  mode: AssignmentSuggestionsResponse['mode'];
}) {
  const applicable = group.roles.filter(r => r.suggestedPlayerId && !r.skipped).length;
  const reviewCount = group.roles.filter(r => r.badge === 'review' && r.suggestedPlayerId).length;
  const problemCount = group.roles.filter(r => r.badge === 'problem' && r.suggestedPlayerId).length;

  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button onClick={onToggle} className="flex items-center gap-2 flex-1 min-w-0 text-left" data-testid={`group-toggle-${group.setPieceId}`}>
          {expanded ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
          <span className="font-semibold text-xs text-white truncate">{group.setPieceTitle}</span>
          <span className="text-[10px] text-muted-foreground shrink-0">
            {applicable} {applicable === 1 ? localText("suggestion", "suggestion") : localText("suggestions", "suggestions")}
            {reviewCount > 0 && <span className="text-amber-400"> · {reviewCount} {localText("to review", "à vérifier")}</span>}
            {problemCount > 0 && <span className="text-red-400"> · {problemCount} {problemCount === 1 ? localText("problem", "problème") : localText("problems", "problèmes")}</span>}
          </span>
        </button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onApply}
          disabled={applicable === 0 || state === 'applying'}
          className="h-7 text-[11px] text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/10"
          data-testid={`apply-group-${group.setPieceId}`}
        >
          {state === 'applying' ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Check className="w-3 h-3 mr-1" />}
          {state === 'done' ? localText("Applied", "Appliqué") : state === 'error' ? localText("Retry", "Réessayer") : localText("Apply set piece", "Appliquer")}
        </Button>
      </div>

      {expanded && (
        <div className="border-t border-white/[0.06] divide-y divide-white/[0.04]">
          {group.roles.map(role => (
            <SuggestionRow key={role.roleId} role={role} playersById={playersById} mode={mode} />
          ))}
        </div>
      )}
    </div>
  );
}

function AlternativesList({ alternatives, playersById, primaryId }: {
  alternatives: SuggestionAlternative[];
  playersById: Map<string, Player>;
  primaryId: string | null | undefined;
}) {
  const top = alternatives.filter(a => a.playerId !== primaryId).slice(0, 3);
  if (top.length === 0) return null;
  return (
    <div className="mt-1.5 space-y-1">
      <p className="text-[9px] uppercase tracking-wider text-muted-foreground">{localText("Top alternatives", "Meilleures alternatives")}</p>
      <div className="flex flex-wrap gap-1.5">
        {top.map(alt => {
          const p = playersById.get(alt.playerId);
          const style = BADGE_STYLES[alt.badge];
          return (
            <span
              key={alt.playerId}
              className={cn(
                'flex items-center gap-1.5 px-1.5 py-0.5 rounded-full border text-[9px]',
                'bg-white/[0.03] border-white/[0.08]',
              )}
              data-testid={`alt-badge-${alt.playerId}`}
            >
              {p?.shirtNumber && <span className="font-mono text-muted-foreground">#{p.shirtNumber}</span>}
              <span className="text-white/90">{p ? `${p.firstName} ${p.lastName}` : localText("Unknown", "Inconnu")}</span>
              <span className={cn('flex items-center gap-1 px-1 py-px rounded-full border font-bold uppercase tracking-wider', style.bg, style.text, style.ring)}>
                <span className={cn('w-1 h-1 rounded-full', style.dot)} />
                {hasProfileData(p) ? alt.score : localText('Profil unvollständig', 'Profil incomplet')}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function SuggestionRow({ role, playersById, mode }: {
  role: RoleAssignmentSuggestion;
  playersById: Map<string, Player>;
  mode: AssignmentSuggestionsResponse['mode'];
}) {
  const player = role.suggestedPlayerId ? playersById.get(role.suggestedPlayerId) : null;
  const backup = role.suggestedBackupPlayerId ? playersById.get(role.suggestedBackupPlayerId) : null;
  const existing = role.existingPlayerId ? playersById.get(role.existingPlayerId) : null;
  const badge = BADGE_STYLES[role.badge];
  const classLabel = ROLE_CLASS_LABELS[role.primaryClass] ?? role.primaryClass;
  const skipped = role.skipped;

  return (
    <div className="px-3 py-2 flex flex-wrap items-start gap-x-3 gap-y-1.5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold text-white truncate">{role.roleName}</span>
          <span className="text-[9px] uppercase tracking-wider text-muted-foreground">{classLabel}</span>
          {role.missingProfileData && !skipped && (
            <span className="text-[9px] uppercase tracking-wider text-amber-300/80" data-testid={`missing-data-${role.roleId}`}>
              {localText('Profil unvollständig', 'Profil incomplet')}
            </span>
          )}
        </div>
        {(role.reasons.length > 0 || role.cautions.length > 0) && !skipped && (
          <div className="mt-1 space-y-0.5">
            {role.reasons.slice(0, 2).map((r, i) => (
              <p key={`r-${i}`} className="text-[10px] text-emerald-400/80 leading-snug">+ {r}</p>
            ))}
            {role.cautions.slice(0, 2).map((c, i) => (
              <p key={`c-${i}`} className="text-[10px] text-amber-300/80 leading-snug">! {c}</p>
            ))}
          </div>
        )}
        {backup && !skipped && (
          <p className="mt-1 text-[10px] text-muted-foreground leading-snug">
            {localText("Backup", "Remplaçant")}: {backup.shirtNumber ? `#${backup.shirtNumber} ` : ''}{backup.firstName} {backup.lastName}
          </p>
        )}
        {!skipped && role.alternatives && role.alternatives.length > 0 && (
          <AlternativesList
            alternatives={role.alternatives}
            playersById={playersById}
            primaryId={role.suggestedPlayerId}
          />
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {skipped ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground">{localText("Already assigned", "Déjà attribué")}</span>
            {existing && (
              <span className="text-[10px] text-white/80">
                {existing.shirtNumber ? `#${existing.shirtNumber} ` : ''}{existing.firstName} {existing.lastName}
              </span>
            )}
          </div>
        ) : player ? (
          <>
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/[0.04] border border-white/[0.06]">
              {player.shirtNumber && <span className="font-mono text-[10px] text-muted-foreground">#{player.shirtNumber}</span>}
              <span className="text-[11px] text-white">{player.firstName} {player.lastName}</span>
            </div>
            <span className={cn('flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-bold uppercase tracking-wider', badge.bg, badge.text, badge.ring)}>
              <span className={cn('w-1.5 h-1.5 rounded-full', badge.dot)} />
              {role.missingProfileData ? localText('Profil unvollständig', 'Profil incomplet') : `${badge.label} · ${role.score}`}
            </span>
            {mode === 'replace_all' && existing && existing.id !== player.id && (
              <span className="text-[9px] text-muted-foreground">{localText("replaces", "remplace")} {existing.firstName}</span>
            )}
          </>
        ) : (
          <span className="text-[10px] text-muted-foreground">{localText("No suggestion", "Aucune suggestion")}</span>
        )}
      </div>
    </div>
  );
}
