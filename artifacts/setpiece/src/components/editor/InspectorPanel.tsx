import { localText } from '../../lib/frEditor.ts';
import { useState, useRef, useEffect, useMemo, useId } from 'react';
import { useEditorStore } from './editorStore';
import { ANNOTATION_COLORS, ACTION_SEMANTICS } from './types';
import type { Annotation, AnnotationType, EntityMarker } from './types';
import { cn } from '@/lib/utils';
import { Users, Layers, Trash2, Copy, Plus, ChevronDown, ChevronRight, ArrowLeft, UserRound, Info, Search, X, Sparkles, Loader2, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BoardHealth } from './BoardHealth';
import { BADGE_STYLES, ROLE_CLASS_LABELS, hasProfileData } from '@/lib/roleSuitability';
import { useGetSetPieceRoleSuggestions, type RoleEvaluation } from '@workspace/api-client-react';
import type { SuitabilityBadge } from '@/lib/roleSuitability';

interface RoleData {
  id: string;
  name: string;
  description?: string | null;
  coachingPoint?: string | null;
  startPosition?: { x?: number | null; y?: number | null } | null;
}

interface AssignmentData {
  roleId: string;
  playerId: string;
  backupPlayerId?: string | null;
}

interface PlayerData {
  id: string;
  firstName: string;
  lastName: string;
  shirtNumber?: number | null;
  dominantFoot?: string | null;
  height?: number | null;
  status?: string | null;
  tags?: string[] | null;
  speed?: number | null;
  headingStrength?: number | null;
}

interface InspectorPanelProps {
  roles: RoleData[];
  assignments: AssignmentData[];
  players?: PlayerData[];
  activeRoleId: string | null;
  onRoleClick: (id: string) => void;
  onAssignPlayer: (roleId: string, playerId: string) => void;
  onAssignBackup: (roleId: string, backupPlayerId: string) => void;
  onDeleteRole: (roleId: string) => void;
  onDuplicateRole: (roleId: string) => void;
  onRenameRole: (roleId: string, newName: string) => void;
  onUpdateRoleField?: (roleId: string, field: string, value: string) => void;
  onAddRole: () => void;
  forceVisible?: boolean;
  /** Optional — when provided, the Inspector can fetch server-side role-fit. */
  teamId?: string;
  setPieceId?: string;
}

function CollapsibleSection({ title, icon: Icon, defaultOpen = true, children }: {
  title: string;
  icon?: React.ElementType;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-white/[0.04] last:border-b-0">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-4 py-3 text-[10px] font-bold text-muted-foreground uppercase tracking-[0.12em] hover:text-white transition-colors"
      >
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        {Icon && <Icon className="w-3.5 h-3.5 text-primary" />}
        {title}
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}

function PlayerCombobox({ players, assignments, roles, currentRoleId, value, onChange, teamId, setPieceId }: {
  players?: PlayerData[];
  assignments: AssignmentData[];
  roles: RoleData[];
  currentRoleId: string;
  value: string;
  onChange: (playerId: string) => void;
  teamId?: string;
  setPieceId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const choose = (playerId: string) => { onChange(playerId); setOpen(false); triggerRef.current?.focus(); };

  // Server-driven fit data for the *current* role. Lazily fetched the first
  // time the user opens the combobox so we don't hammer the API on render.
  const suggest = useGetSetPieceRoleSuggestions();
  const [fitByPlayer, setFitByPlayer] = useState<Map<string, { score: number; badge: SuitabilityBadge }>>(new Map());
  const fetchedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open || !teamId || !setPieceId) return;
    const key = `${teamId}|${setPieceId}|${currentRoleId}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;
    suggest.mutate(
      { teamId, setPieceId, data: {} },
      {
        onSuccess: (res) => {
          const role = res.roles.find(r => r.roleId === currentRoleId);
          const map = new Map<string, { score: number; badge: SuitabilityBadge }>();
          if (role) {
            for (const c of role.candidates) map.set(c.playerId, { score: c.score, badge: c.badge });
          }
          setFitByPlayer(map);
        },
        onError: () => { fetchedRef.current = null; },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, teamId, setPieceId, currentRoleId]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.scrollIntoView({ block: 'nearest' });
    // Auf Touchgeräten würde die Bildschirmtastatur die Liste verdecken.
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true });
    const handler = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('click', handler, true);
    return () => document.removeEventListener('click', handler, true);
  }, [open]);

  const selectedPlayer = value ? players?.find(p => p.id === value) : null;

  const filteredPlayers = useMemo(() => {
    if (!players) return [];
    const q = search.toLowerCase();
    const matches = players.filter(p => {
      const fullName = `${p.firstName} ${p.lastName}`.toLowerCase();
      const num = String(p.shirtNumber ?? '');
      return fullName.includes(q) || num.includes(q);
    });
    if (fitByPlayer.size === 0) return matches;
    // Sort by server fit score (desc); unscored players keep original order.
    return [...matches].sort((a, b) => {
      const sa = fitByPlayer.get(a.id)?.score ?? -1;
      const sb = fitByPlayer.get(b.id)?.score ?? -1;
      return sb - sa;
    });
  }, [players, search, fitByPlayer]);

  const getAssignedRoleName = (playerId: string): string | null => {
    const a = assignments.find(a => a.playerId === playerId && a.roleId !== currentRoleId);
    if (!a) return null;
    const role = roles.find(r => r.id === a.roleId);
    return role?.name ?? localText('eine andere Rolle', "un autre rôle");
  };

  return (
    <div ref={containerRef}>
      <div
        className={cn(
          "w-full bg-secondary border rounded-lg text-[11px] pointer-coarse:text-sm flex items-center transition-colors",
          open ? "border-primary" : "border-border hover:border-muted-foreground",
          !selectedPlayer && "text-muted-foreground",
        )}
      >
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          onClick={() => { setOpen(!open); setSearch(''); }}
          className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left pointer-coarse:min-h-11"
        >
          <span className={cn("flex-1 truncate", selectedPlayer && "text-foreground")}>
            {selectedPlayer ? `${selectedPlayer.shirtNumber ? `#${selectedPlayer.shirtNumber} ` : ''}${selectedPlayer.firstName} ${selectedPlayer.lastName}` : localText('Noch nicht zugewiesen', "Non attribué")}
          </span>
          <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
        </button>
        {selectedPlayer && (
          <button
            type="button"
            onPointerDown={(e) => { e.stopPropagation(); }}
            onClick={(e) => { e.stopPropagation(); choose(''); }}
            aria-label={localText("Spielerzuweisung entfernen", "Retirer le joueur")}
            className="p-1.5 pointer-coarse:p-3.5 text-muted-foreground hover:text-red-400 transition-colors touch-manipulation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Im Fluss statt als Portal: Ausserhalb der Rollen-Schublade nimmt die Liste keine Tipps an. */}
      {open && (
        <div ref={listRef} className="mt-1 bg-card border border-border rounded-lg shadow-xl max-h-56 pointer-coarse:max-h-80 flex flex-col">
          <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-border">
            <Search className="w-3 h-3 text-muted-foreground shrink-0" />
            <input
              ref={inputRef}
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={localText("Name oder Nummer suchen …", "Rechercher par nom ou numéro…")}
              className="flex-1 bg-transparent text-[11px] pointer-coarse:text-base text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="overflow-y-auto flex-1">
            <button
              onClick={() => choose('')}
              className={cn(
                "w-full text-left px-2 py-1.5 text-[11px] pointer-coarse:min-h-11 pointer-coarse:text-sm hover:bg-secondary transition-colors",
                !value ? "text-primary font-medium" : "text-muted-foreground",
              )}
            >
              {localText("Noch nicht zugewiesen", "Non attribué")}
            </button>
            {filteredPlayers.map(p => {
              const takenByRoleName = getAssignedRoleName(p.id);
              const isCurrent = p.id === value;
              const isTaken = !!takenByRoleName;

              return (
                <button
                  key={p.id}
                  onClick={() => { if (!isTaken || isCurrent) choose(p.id); }}
                  disabled={isTaken && !isCurrent}
                  className={cn(
                    "w-full text-left px-2 py-1.5 text-[11px] pointer-coarse:min-h-11 pointer-coarse:text-sm flex items-center gap-1.5 transition-colors",
                    isCurrent && "bg-primary/10 text-primary font-medium",
                    isTaken && !isCurrent && "opacity-40 cursor-not-allowed",
                    !isTaken && !isCurrent && "hover:bg-secondary text-foreground",
                  )}
                >
                  {p.shirtNumber && (
                    <span className={cn("font-mono text-[10px] w-5 text-right shrink-0", isCurrent ? "text-primary" : "text-muted-foreground")}>
                      #{p.shirtNumber}
                    </span>
                  )}
                  <span className="truncate flex-1">{p.firstName} {p.lastName}</span>
                  {(() => {
                    const fit = fitByPlayer.get(p.id);
                    if (!fit) return null;
                    const style = BADGE_STYLES[fit.badge];
                    return (
                      <span
                        className={cn('flex items-center gap-1 px-1.5 py-px rounded-full border text-[8px] font-bold uppercase tracking-wider shrink-0', style.bg, style.text, style.ring)}
                        title={hasProfileData(p) ? `${style.label} · ${fit.score}/100` : localText('Profil unvollständig', "Profil incomplet")}
                      >
                        <span className={cn('w-1 h-1 rounded-full', style.dot)} />
                        {hasProfileData(p) ? <>{style.label}<span className="opacity-70 font-mono">{fit.score}</span></> : localText('Profil unvollständig', "Profil incomplet")}
                      </span>
                    );
                  })()}
                  {p.status === 'injured' && (
                    <span className="text-[8px] px-1 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20 shrink-0">{localText("Verletzt", "Blessé")}</span>
                  )}
                  {p.status === 'suspended' && (
                    <span className="text-[8px] px-1 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20 shrink-0">{localText("Gesperrt", "Suspendu")}</span>
                  )}
                  {isTaken && !isCurrent && (
                    <span className="text-[8px] text-muted-foreground shrink-0 truncate max-w-[80px]" title={localText(`Taken by: ${takenByRoleName}`, `Déjà attribué : ${takenByRoleName}`)}>
                      {takenByRoleName}
                    </span>
                  )}
                </button>
              );
            })}
            {filteredPlayers.length === 0 && (
              <div className="px-2 py-3 text-[11px] text-muted-foreground text-center">{localText("Keine Spieler gefunden", "Aucun joueur trouvé")}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function InspectorPanel({
  roles, assignments, players, activeRoleId,
  onRoleClick, onAssignPlayer, onAssignBackup, onDeleteRole, onDuplicateRole, onRenameRole, onUpdateRoleField, onAddRole,
  forceVisible, teamId, setPieceId,
}: InspectorPanelProps) {
  const selectedAnnotationId = useEditorStore((s) => s.selectedAnnotationId);
  const annotations = useEditorStore((s) => s.annotations);
  const updateAnnotation = useEditorStore((s) => s.updateAnnotation);
  const deleteAnnotation = useEditorStore((s) => s.deleteAnnotation);
  const inspectorCollapsed = useEditorStore((s) => s.inspectorCollapsed);

  const selectedEntityId = useEditorStore((s) => s.selectedEntityId);
  const entities = useEditorStore((s) => s.entities);
  const updateEntity = useEditorStore((s) => s.updateEntity);
  const deleteEntity = useEditorStore((s) => s.deleteEntity);

  const selectedAnn = selectedAnnotationId ? annotations.find(a => a.id === selectedAnnotationId) : null;
  const selectedEnt = selectedEntityId ? entities.find(e => e.id === selectedEntityId) : null;

  if (inspectorCollapsed && !forceVisible) return null;

  /** Jede Änderung ist ein Rückgängig-Schritt, Tippen oder Ziehen (`typing`) in einem Feld zusammen einer. */
  const edit = <T extends { id: string }>(item: T, apply: (id: string, updates: Partial<T>) => void) =>
    (updates: Partial<T>, typing = false) => {
      const fields = Object.keys(updates) as (keyof T)[];
      if (fields.every(field => item[field] === updates[field])) return;
      useEditorStore.getState().snapshotBoard(typing ? `${item.id}:${fields}` : undefined);
      apply(item.id, updates);
    };

  return (
    <aside data-tutorial="inspector" className="flex flex-col h-full">
      {selectedAnn ? (
        <AnnotationInspector
          annotation={selectedAnn}
          onUpdate={edit(selectedAnn, updateAnnotation)}
          onDelete={() => deleteAnnotation(selectedAnn.id)}
          roles={roles}
        />
      ) : selectedEnt ? (
        <EntityInspector
          entity={selectedEnt}
          onUpdate={edit(selectedEnt, updateEntity)}
          onDelete={() => deleteEntity(selectedEnt.id)}
        />
      ) : activeRoleId && roles.find(r => r.id === activeRoleId) ? (
        <RoleMarkerInspector
          role={roles.find(r => r.id === activeRoleId)!}
          assignment={assignments.find(a => a.roleId === activeRoleId)}
          player={(() => { const a = assignments.find(a => a.roleId === activeRoleId); return a ? players?.find(p => p.id === a.playerId) : undefined; })()}
          linkedAnnotations={annotations.filter(a => a.linkedRoleId === activeRoleId)}
          players={players}
          assignments={assignments}
          roles={roles}
          activeRoleId={activeRoleId}
          onAssignPlayer={(playerId) => onAssignPlayer(activeRoleId, playerId)}
          onAssignBackup={(backupId) => onAssignBackup(activeRoleId, backupId)}
          onDeleteRole={() => onDeleteRole(activeRoleId)}
          onDuplicateRole={() => onDuplicateRole(activeRoleId)}
          onRenameRole={(newName) => onRenameRole(activeRoleId, newName)}
          onUpdateRoleField={onUpdateRoleField ? (field, value) => onUpdateRoleField(activeRoleId, field, value) : undefined}
          onBack={() => onRoleClick(activeRoleId)}
          teamId={teamId}
          setPieceId={setPieceId}
        />
      ) : (
        <RolesPanel
          roles={roles}
          assignments={assignments}
          players={players}
          activeRoleId={activeRoleId}
          onRoleClick={onRoleClick}
          onAssignPlayer={onAssignPlayer}
          onDeleteRole={onDeleteRole}
          onDuplicateRole={onDuplicateRole}
          onAddRole={onAddRole}
          teamId={teamId}
          setPieceId={setPieceId}
        />
      )}
    </aside>
  );
}

function AnnotationInspector({ annotation, onUpdate, onDelete, roles }: {
  annotation: Annotation;
  onUpdate: (updates: Partial<Annotation>, typing?: boolean) => void;
  onDelete: () => void;
  roles?: RoleData[];
}) {
  const steps = useEditorStore((s) => s.steps);

  const typeLabels: Record<string, string> = {
    run_path: localText('Laufweg', "Course"),
    curved_run: localText('Gebogener Lauf', "Course en courbe"),
    pass_line: localText('Pass', "Passe"),
    curved_cross: localText('Gebogener Pass', "Passe enroulée"),
    zone_circle: localText('Kreiszone', "Zone circulaire"),
    zone_rect: localText('Rechteckzone', "Zone rectangulaire"),
    label: localText('Beschriftung', "Texte"),
  };

  const semanticHint = ACTION_SEMANTICS[annotation.type]?.description;

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-border flex justify-between items-center">
        <h2 className="font-display font-bold text-sm flex items-center gap-2">
          <Layers className="w-4 h-4 text-primary" /> {typeLabels[annotation.type] || annotation.type}
        </h2>
        <Button size="sm" variant="ghost" onClick={onDelete} aria-label={localText("Auswahl entfernen", "Désélectionner")} className="h-7 text-red-400 hover:text-red-300 hover:bg-red-500/10">
          <Trash2 className="w-3.5 h-3.5" />
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {semanticHint && (
          <div className="mx-3 mt-3 flex items-start gap-2 p-2 rounded-lg bg-primary/5 border border-primary/10">
            <Info className="w-3 h-3 text-primary mt-0.5 shrink-0" />
            <span className="text-[10px] text-primary/80 leading-snug">{semanticHint}</span>
          </div>
        )}

        {annotation.type === 'label' && (
          <CollapsibleSection title={localText("Text", "Texte")}>
            <input
              aria-label={localText("Text", "Texte")}
              value={annotation.label || ''}
              onChange={(e) => onUpdate({ label: e.target.value }, true)}
              className="w-full bg-secondary border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
            />
          </CollapsibleSection>
        )}

        <CollapsibleSection title={localText("Farbe", "Couleur")}>
          <div className="flex flex-wrap gap-1.5">
            {ANNOTATION_COLORS.map((c, index) => (
              <button
                key={c}
                title={localText(`Farbe: ${['Weiss', 'Grün', 'Rot', 'Blau', 'Orange', 'Violett', 'Pink', 'Türkis'][index]}`, `Couleur : ${['Blanc', 'Vert', 'Rouge', 'Bleu', 'Orange', 'Violet', 'Rose', 'Turquoise'][index]}`)}
                aria-label={localText(`Farbe: ${['Weiss', 'Grün', 'Rot', 'Blau', 'Orange', 'Violett', 'Pink', 'Türkis'][index]}`, `Couleur : ${['Blanc', 'Vert', 'Rouge', 'Bleu', 'Orange', 'Violet', 'Rose', 'Turquoise'][index]}`)}
                onClick={() => onUpdate({ color: c })}
                className={cn(
                  "w-7 h-7 rounded-full border-2 transition-all",
                  annotation.color === c ? "border-white scale-110" : "border-transparent hover:border-white/40"
                )}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </CollapsibleSection>

        {!['label', 'zone_circle', 'zone_rect'].includes(annotation.type) && (() => {
          const isSemantic = ['run_path', 'curved_run', 'pass_line', 'curved_cross'].includes(annotation.type);
          return (
            <CollapsibleSection title={localText("Linienstil", "Style du trait")}>
              <div className="space-y-3">
                {isSemantic ? (
                  <button
                    onClick={() => { const conversions: Record<string, AnnotationType> = { run_path: 'pass_line', pass_line: 'run_path', curved_run: 'curved_cross', curved_cross: 'curved_run' }; const type = conversions[annotation.type]; onUpdate({ type, dashed: type === 'run_path' || type === 'curved_run', arrowhead: true }); }}
                    className="min-h-10 px-3 rounded border border-border text-xs font-semibold hover:bg-secondary"
                  >{annotation.type === 'run_path' || annotation.type === 'curved_run' ? localText('In Pass umwandeln', "Convertir en passe") : localText('In Lauf umwandeln', "Convertir en course")}</button>
                ) : (
                  <>
                    <div className="space-y-1">
                      <label className="text-[10px] text-muted-foreground">{localText("Linienstil", "Style du trait")}</label>
                      <div className="flex gap-2">
                        <button
                          onClick={() => onUpdate({ dashed: false })}
                          className={cn("flex-1 py-1.5 rounded border text-xs font-semibold transition-all",
                            !annotation.dashed ? "bg-primary/20 border-primary text-primary" : "border-border text-muted-foreground hover:border-muted-foreground")}
                        >
                          {localText("Durchgezogen", "Trait plein")}
                        </button>
                        <button
                          onClick={() => onUpdate({ dashed: true })}
                          className={cn("flex-1 py-1.5 rounded border text-xs font-semibold transition-all",
                            annotation.dashed ? "bg-primary/20 border-primary text-primary" : "border-border text-muted-foreground hover:border-muted-foreground")}
                        >
                          {localText("Gestrichelt", "Pointillés")}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] text-muted-foreground">{localText("Pfeilspitze", "Pointe de flèche")}</label>
                      <button
                        onClick={() => onUpdate({ arrowhead: !annotation.arrowhead })}
                        className={cn("px-3 py-1.5 rounded border text-xs font-semibold transition-all",
                          annotation.arrowhead ? "bg-primary/20 border-primary text-primary" : "border-border text-muted-foreground hover:border-muted-foreground")}
                      >
                        {annotation.arrowhead ? localText('Ein', "Oui") : localText('Aus', "Non")}
                      </button>
                    </div>
                  </>
                )}

                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground">{localText("Linienstärke", "Épaisseur")}</label>
                  <input
                    type="range" min={1} max={8} step={0.5}
                    aria-label={localText("Linienstärke", "Épaisseur")}
                    value={annotation.strokeWidth}
                    onChange={(e) => onUpdate({ strokeWidth: Number(e.target.value) }, true)}
                    className="w-full accent-primary"
                  />
                </div>
              </div>
            </CollapsibleSection>
          );
        })()}

        {(annotation.type === 'run_path' || annotation.type === 'curved_run' || annotation.type === 'pass_line' || annotation.type === 'curved_cross') && (
          <CollapsibleSection title={localText("Wechsel anzeigen", "Afficher les permutations")}>
            <div className="space-y-1">
              <button
                onClick={() => onUpdate({ ghost: !annotation.ghost })}
                className={cn("w-full py-1.5 rounded border text-xs font-semibold transition-all",
                  annotation.ghost ? "bg-blue-500/20 border-blue-500/30 text-blue-400" : "border-border text-muted-foreground hover:border-muted-foreground")}
              >
                {annotation.ghost ? localText('Wechsel hervorgehoben', "Permutations en évidence") : localText('Wechsel hervorheben', "Mettre en évidence les permutations")}
              </button>
              <p className="text-[9px] text-muted-foreground">{localText("Halbtransparente blaue Linie für Wechselbewegungen", "Ligne bleue translucide pour les permutations")}</p>
            </div>
          </CollapsibleSection>
        )}

        {roles && roles.length > 0 && (annotation.type === 'run_path' || annotation.type === 'curved_run') && (
          <CollapsibleSection title={localText("Mit Rolle verknüpfen", "Lier à un rôle")}>
            <div className="space-y-1">
              <select
                value={annotation.linkedRoleId || ''}
                onChange={(e) => onUpdate({ linkedRoleId: e.target.value || undefined })}
                className="w-full bg-secondary border border-border rounded-lg px-2 py-1.5 text-[11px] text-foreground focus:outline-none focus:border-primary"
              >
                <option value="">{localText("Keine Rolle – freie Zeichnung", "Aucun rôle – dessin libre")}</option>
                {roles.map(r => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
              <p className="text-[10px] text-muted-foreground">{localText("Nur die gewählte Rolle bewegt sich entlang dieses Laufwegs.", "Seul le rôle sélectionné suit cette course.")}</p>
            </div>
          </CollapsibleSection>
        )}

        {steps.length > 1 && (
          <CollapsibleSection title={localText("Phase", "Étape")}>
            <div className="space-y-1">
              <select
                value={annotation.stepId || ''}
                onChange={(e) => onUpdate({ stepId: e.target.value || undefined })}
                className="w-full bg-secondary border border-border rounded-lg px-2 py-1.5 text-[11px] text-foreground focus:outline-none focus:border-primary"
              >
                {steps.map((st, idx) => (
                  <option key={st.id} value={st.id}>{idx + 1}. {st.label}</option>
                ))}
              </select>
              <p className="text-[9px] text-muted-foreground">{localText("Diese Zeichnung erscheint in der gewählten Phase.", "Ce dessin apparaît à l’étape sélectionnée.")}</p>
            </div>
          </CollapsibleSection>
        )}
      </div>
    </div>
  );
}

function RoleMarkerInspector({ role, assignment, player, linkedAnnotations, players, assignments, roles, activeRoleId, onAssignPlayer, onAssignBackup, onDeleteRole, onDuplicateRole, onRenameRole, onUpdateRoleField, onBack, teamId, setPieceId }: {
  role: RoleData;
  assignment?: AssignmentData;
  player?: PlayerData;
  linkedAnnotations: Annotation[];
  players?: PlayerData[];
  assignments: AssignmentData[];
  roles: RoleData[];
  activeRoleId: string;
  onAssignPlayer: (playerId: string) => void;
  onAssignBackup: (backupPlayerId: string) => void;
  onDeleteRole: () => void;
  onDuplicateRole: () => void;
  onRenameRole: (newName: string) => void;
  onUpdateRoleField?: (field: string, value: string) => void;
  onBack: () => void;
  teamId?: string;
  setPieceId?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(role.name);
  const [editDescription, setEditDescription] = useState(role.description || '');
  const [editCoachingPoint, setEditCoachingPoint] = useState(role.coachingPoint || '');
  const roleNoteId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setEditName(role.name); }, [role.name]);
  useEffect(() => { setEditDescription(role.description || ''); }, [role.description]);
  useEffect(() => { setEditCoachingPoint(role.coachingPoint || ''); }, [role.coachingPoint]);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  const commitDescription = () => {
    const trimmed = editDescription.trim();
    if (trimmed !== (role.description || '')) {
      onUpdateRoleField?.('description', trimmed);
    }
  };

  const commitCoachingPoint = () => {
    const trimmed = editCoachingPoint.trim();
    if (trimmed !== (role.coachingPoint || '')) {
      onUpdateRoleField?.('coachingPoint', trimmed);
    }
  };

  const commitRename = () => {
    const trimmed = editName.trim();
    setEditing(false);
    if (trimmed && trimmed !== role.name) {
      onRenameRole(trimmed);
    } else {
      setEditName(role.name);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-white/[0.06] bg-white/[0.02]">
        <div className="flex items-center gap-3">
          <button onClick={onBack} aria-label={localText("Zur Rollenliste", "Retour aux rôles")} className="w-8 h-8 rounded-lg bg-white/[0.06] flex items-center justify-center text-muted-foreground hover:text-white transition-colors shrink-0">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className={cn(
            "w-9 h-9 rounded-xl border-2 flex items-center justify-center shrink-0",
            assignment ? "bg-emerald-700/50 border-emerald-500/50" : "bg-white/[0.04] border-white/10 border-dashed",
          )}>
            {assignment ? (
              <UserRound className="w-4 h-4 text-white" />
            ) : (
              <span className="text-muted-foreground text-xs font-bold">?</span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            {editing ? (
              <input
                ref={inputRef}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') { setEditName(role.name); setEditing(false); } }}
                className="font-display font-bold text-sm text-white bg-white/[0.06] border border-primary rounded-lg px-2 py-1 outline-none w-full max-w-[160px]"
                maxLength={100}
              />
            ) : (
              <h2 className="font-display font-bold text-sm text-white">
                <button type="button" className="block max-w-full truncate hover:text-primary"
                  onClick={() => setEditing(true)} title={localText("Umbenennen", "Renommer")}>{role.name}</button>
              </h2>
            )}
            <p className="text-[10px] text-muted-foreground mt-0.5">{assignment ? localText('Zugewiesen', "Attribué") : localText('Noch nicht zugewiesen', "Non attribué")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 mt-3 ml-11">
          <Button size="sm" variant="ghost" onClick={onDuplicateRole} className="h-7 text-muted-foreground hover:text-white text-[10px] gap-1" title={localText("Rolle duplizieren", "Dupliquer le rôle")}>
            <Copy className="w-3 h-3" /> {localText("Duplizieren", "Dupliquer")}
          </Button>
          <Button size="sm" variant="ghost" onClick={onDeleteRole} className="h-7 text-red-400 hover:text-red-300 hover:bg-red-500/10 text-[10px] gap-1">
            <Trash2 className="w-3 h-3" /> {localText("Löschen", "Supprimer")}
          </Button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        <CollapsibleSection title={localText("Zuweisung", "Attribution")} icon={Users}>
          <PlayerCombobox
            players={players}
            assignments={assignments}
            roles={roles}
            currentRoleId={activeRoleId}
            value={assignment?.playerId || ''}
            onChange={onAssignPlayer}
            teamId={teamId}
            setPieceId={setPieceId}
          />
          {!assignment && (
            <p className="text-[9px] text-amber-300 mt-2 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              {localText("Weise dieser Rolle einen Spieler aus dem Kader zu.", "Choisis un joueur de l’effectif pour ce rôle.")}
            </p>
          )}
        </CollapsibleSection>

        <CollapsibleSection title={localText("Ersatzspieler", "Remplaçant")} defaultOpen={!!assignment?.backupPlayerId}>
          <PlayerCombobox
            players={players}
            assignments={assignments}
            roles={roles}
            currentRoleId={activeRoleId}
            value={assignment?.backupPlayerId || ''}
            onChange={onAssignBackup}
            teamId={teamId}
            setPieceId={setPieceId}
          />
          <p className="text-[9px] text-muted-foreground mt-2">{localText("Optionaler Ersatz bei Ausfall des vorgesehenen Spielers", "Remplaçant facultatif si le titulaire est indisponible")}</p>
        </CollapsibleSection>

        {onUpdateRoleField && (
          <CollapsibleSection title={localText("Auftrag für diese Variante", "Mission pour cette variante")} defaultOpen={!!(role.description || role.coachingPoint)}>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor={`${roleNoteId}-task`} className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">{localText("Spielerauftrag", "Mission du joueur")}</label>
                <textarea
                  id={`${roleNoteId}-task`}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  onBlur={commitDescription}
                  placeholder={localText("Was soll der Spieler tun?", "Que doit faire le joueur ?")}
                  rows={2}
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/20 resize-none transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${roleNoteId}-coaching`} className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">{localText("Trainerhinweis", "Consigne de l’entraîneur")}</label>
                <textarea
                  id={`${roleNoteId}-coaching`}
                  value={editCoachingPoint}
                  onChange={(e) => setEditCoachingPoint(e.target.value)}
                  onBlur={commitCoachingPoint}
                  placeholder={localText("Worauf soll der Spieler achten?", "À quoi le joueur doit-il faire attention ?")}
                  rows={2}
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/20 resize-none transition-all"
                />
                <p className="text-[10px] text-muted-foreground">{localText("Nach der Veröffentlichung sieht der Spieler diesen Auftrag für die Variante.", "Une fois la variante publiée, le joueur verra cette mission.")}</p>
              </div>
            </div>
          </CollapsibleSection>
        )}

        {player && (
          <CollapsibleSection title={localText("Spielerdetails", "Fiche du joueur")}>
            <div className="space-y-2 p-2.5 rounded-xl bg-background border border-border">
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-muted-foreground">{localText("Name", "Nom")}</span>
                  <p className="text-white font-medium">{player.firstName} {player.lastName}</p>
                </div>
                {player.shirtNumber && (
                  <div>
                    <span className="text-muted-foreground">{localText("Nummer", "Numéro")}</span>
                    <p className="text-primary font-bold">#{player.shirtNumber}</p>
                  </div>
                )}
                {player.dominantFoot && (
                  <div>
                    <span className="text-muted-foreground">{localText("Starker Fuss", "Pied fort")}</span>
                    <p className="text-white">{({ left: localText('Links', "Gauche"), right: localText('Rechts', "Droit"), both: localText('Beide', "Les deux") } as Record<string, string>)[player.dominantFoot] ?? player.dominantFoot}</p>
                  </div>
                )}
                {player.height && (
                  <div>
                    <span className="text-muted-foreground">{localText("Grösse", "Taille")}</span>
                    <p className="text-white">{player.height}cm</p>
                  </div>
                )}
              </div>
              {player.status === 'injured' && (
                <div className="flex items-center gap-1 px-2 py-1 rounded bg-red-500/10 border border-red-500/20">
                  <span className="text-[9px] text-red-400 font-medium">{localText("Verletzt", "Blessé")}</span>
                </div>
              )}
              {player.tags && player.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {player.tags.map(tag => (
                    <span key={tag} className="text-[8px] px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">{tag}</span>
                  ))}
                </div>
              )}
            </div>
          </CollapsibleSection>
        )}

        {teamId && setPieceId && (
          <RoleFitSection
            teamId={teamId}
            setPieceId={setPieceId}
            roleId={role.id}
            currentPlayerId={assignment?.playerId ?? null}
            players={players}
            onAssignPlayer={onAssignPlayer}
          />
        )}

        <CollapsibleSection title="Position" defaultOpen={false}>
          <p className="text-[11px] text-white">x: {(role.startPosition?.x ?? 50).toFixed(1)}% &nbsp; y: {(role.startPosition?.y ?? 50).toFixed(1)}%</p>
        </CollapsibleSection>

        {linkedAnnotations.length > 0 && (
          <CollapsibleSection title={localText(`Verknüpfte Wege (${linkedAnnotations.length})`, `Trajets liés (${linkedAnnotations.length})`)} defaultOpen={false}>
            {linkedAnnotations.map(a => (
              <div key={a.id} className="text-[10px] text-muted-foreground flex items-center gap-1.5 py-0.5">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: a.color }} />
                {a.type === 'run_path' ? localText('Laufweg', "Course") : localText('Gebogener Lauf', "Course en courbe")} ({a.points.length} {localText("Punkte)", "points)")}
              </div>
            ))}
          </CollapsibleSection>
        )}
      </div>
    </div>
  );
}

function EntityInspector({ entity, onUpdate, onDelete }: {
  entity: EntityMarker;
  onUpdate: (updates: Partial<EntityMarker>, typing?: boolean) => void;
  onDelete: () => void;
}) {
  const typeLabels = { opponent: localText('Gegner', "Adversaire"), goalkeeper: localText('Torwart', "Gardien"), ball: localText('Ball', "Ballon") };

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-border flex justify-between items-center">
        <h2 className="font-display font-bold text-sm flex items-center gap-2">
          <Layers className="w-4 h-4 text-primary" /> {typeLabels[entity.type]}
        </h2>
        <Button size="sm" variant="ghost" onClick={onDelete} aria-label={localText("Auswahl entfernen", "Désélectionner")} className="h-7 text-red-400 hover:text-red-300 hover:bg-red-500/10">
          <Trash2 className="w-3.5 h-3.5" />
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {entity.type !== 'ball' ? (
          <>
            <CollapsibleSection title={localText("Details", "Détails")}>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground">{localText("Rückennummer", "Numéro de maillot")}</label>
                  <input
                    type="number" min={1} max={99}
                    aria-label={localText("Rückennummer", "Numéro de maillot")}
                    value={entity.shirtNumber ?? ''}
                    onChange={(e) => onUpdate({ shirtNumber: e.target.value ? Number(e.target.value) : undefined }, true)}
                    className="w-full bg-secondary border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground">{localText("Beschriftung", "Texte")}</label>
                  <input
                    aria-label={localText("Beschriftung", "Texte")}
                    value={entity.label || ''}
                    onChange={(e) => onUpdate({ label: e.target.value }, true)}
                    className="w-full bg-secondary border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
            </CollapsibleSection>
          </>
        ) : (
          <div className="p-4 text-center">
            <p className="text-[11px] text-muted-foreground">{localText("Ziehe den Ball an die gewünschte Position.", "Fais glisser le ballon à l’endroit souhaité.")}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Server-driven role-fit panel. Calls
 * POST /teams/:teamId/set-pieces/:setPieceId/role-suggestions and shows the
 * current player's fit + Top 3 alternative players for this role. The server
 * is the single source of truth for scoring — no client-side engine.
 */
function RoleFitSection({
  teamId, setPieceId, roleId, currentPlayerId, players, onAssignPlayer,
}: {
  teamId: string;
  setPieceId: string;
  roleId: string;
  currentPlayerId: string | null;
  players?: PlayerData[];
  onAssignPlayer: (playerId: string) => void;
}) {
  const playersById = useMemo(() => new Map((players ?? []).map(p => [p.id, p])), [players]);
  const suggest = useGetSetPieceRoleSuggestions();
  const [data, setData] = useState<RoleEvaluation | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Re-fetch whenever the role, set piece, or current assignment changes.
  // playerIds is omitted so the server uses the full active squad.
  useEffect(() => {
    let cancelled = false;
    setError(null);
    setData(null);
    suggest.mutate(
      { teamId, setPieceId, data: {} },
      {
        onSuccess: (res) => {
          if (cancelled) return;
          const r = res.roles.find(x => x.roleId === roleId) ?? null;
          setData(r);
        },
        onError: (err) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : localText('Vorschläge konnten nicht geladen werden', "Impossible de charger les suggestions"));
        },
      },
    );
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, setPieceId, roleId, currentPlayerId]);

  const currentBadge = data?.currentBadge ? BADGE_STYLES[data.currentBadge] : null;
  const classLabel = data ? (ROLE_CLASS_LABELS[data.primaryClass] ?? data.primaryClass) : '';

  // Top alternatives: exclude the current player; cap at 3.
  const alternatives = useMemo(() => {
    if (!data) return [];
    return data.candidates
      .filter(c => c.playerId !== currentPlayerId)
      .slice(0, 3);
  }, [data, currentPlayerId]);

  const bestAlternative = alternatives[0] ?? null;
  const isLoading = suggest.isPending && !data;

  return (
    <CollapsibleSection title={localText("Eignung für die Rolle", "Adéquation au rôle")} icon={Sparkles} defaultOpen>
      <div className="space-y-3 p-2.5 rounded-xl bg-background border border-border" data-testid={`role-fit-${roleId}`}>
        {isLoading && (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> {localText("Eignung wird ermittelt …", "Évaluation en cours…")}
          </div>
        )}
        {error && !isLoading && (
          <p className="text-[11px] text-red-300">{error}</p>
        )}

        {data && !isLoading && (
          <>
            {/* Current assignment fit */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">{localText("Aktuell", "Actuellement")}</span>
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground">{classLabel}</span>
              </div>
              {currentPlayerId && currentBadge && data.currentScore != null ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={cn('flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider', currentBadge.bg, currentBadge.text, currentBadge.ring)}>
                    <span className={cn('w-1.5 h-1.5 rounded-full', currentBadge.dot)} />
                    {currentBadge.label} · {data.currentScore}
                  </span>
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">{localText("Noch kein Spieler zugewiesen.", "Aucun joueur attribué.")}</p>
              )}
              {data.currentReasons.slice(0, 2).map((r, i) => (
                <p key={`r-${i}`} className="text-[10px] text-emerald-400/90 leading-snug">+ {r}</p>
              ))}
              {data.currentCautions.slice(0, 2).map((c, i) => (
                <p key={`c-${i}`} className="text-[10px] text-amber-300/90 leading-snug">! {c}</p>
              ))}
            </div>

            {/* Top 3 alternatives */}
            {alternatives.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/[0.05]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">{localText("Beste Alternativen", "Meilleures alternatives")}</span>
                  {bestAlternative && bestAlternative.playerId !== currentPlayerId && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onAssignPlayer(bestAlternative.playerId)}
                      className="h-6 px-2 text-[10px] text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/10"
                      data-testid={`assign-best-${roleId}`}
                    >
                      <Wand2 className="w-3 h-3 mr-1" /> {localText("Besten zuweisen", "Choisir le meilleur profil")}
                    </Button>
                  )}
                </div>
                <div className="space-y-1.5">
                  {alternatives.map(c => {
                    const p = playersById.get(c.playerId);
                    const style = BADGE_STYLES[c.badge];
                    return (
                      <button
                        key={c.playerId}
                        onClick={() => onAssignPlayer(c.playerId)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.06] hover:border-white/[0.12] transition-all text-left"
                        data-testid={`alt-${roleId}-${c.playerId}`}
                      >
                        {p?.shirtNumber && <span className="font-mono text-[10px] text-muted-foreground">#{p.shirtNumber}</span>}
                        <span className="text-[11px] text-white truncate flex-1 min-w-0">
                          {p ? `${p.firstName} ${p.lastName}` : localText('Unbekannter Spieler', "Joueur inconnu")}
                        </span>
                        <span className={cn('flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-bold uppercase tracking-wider shrink-0', style.bg, style.text, style.ring)}>
                          <span className={cn('w-1.5 h-1.5 rounded-full', style.dot)} />
                          {hasProfileData(p) ? c.score : localText('Profil unvollständig', "Profil incomplet")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {alternatives.length === 0 && currentPlayerId && (
              <p className="text-[10px] text-muted-foreground pt-1">{localText("Keine besser geeigneten Spieler im Kader.", "Aucun joueur de l’effectif ne correspond mieux au rôle.")}</p>
            )}
          </>
        )}
      </div>
    </CollapsibleSection>
  );
}

function RolesPanel({ roles, assignments, players, activeRoleId, onRoleClick, onAssignPlayer, onDeleteRole, onDuplicateRole, onAddRole, teamId, setPieceId }: {
  roles: RoleData[];
  assignments: AssignmentData[];
  players?: PlayerData[];
  activeRoleId: string | null;
  onRoleClick: (id: string) => void;
  onAssignPlayer: (roleId: string, playerId: string) => void;
  onDeleteRole: (roleId: string) => void;
  onDuplicateRole: (roleId: string) => void;
  onAddRole: () => void;
  teamId?: string;
  setPieceId?: string;
}) {
  return (
    <>
      <div className="p-4 border-b border-white/[0.06] bg-white/[0.02] flex justify-between items-center">
        <h2 className="font-display font-bold text-sm flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" /> {localText("Rollen", "Rôles")} <span className="text-muted-foreground font-normal">({roles.length})</span>
        </h2>
        <Button size="sm" variant="outline" onClick={onAddRole} className="h-7 text-xs rounded-lg">
          <Plus className="w-3.5 h-3.5 mr-1" /> {localText("Hinzufügen", "Ajouter")}
        </Button>
      </div>

      <BoardHealth roles={roles} assignments={assignments} players={players} teamId={teamId} setPieceId={setPieceId} />

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {roles.length === 0 && (
          <div className="flex flex-col items-center py-10 text-center">
            <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
              <UserRound className="w-6 h-6 text-primary" />
            </div>
            <p className="text-sm text-white font-semibold mb-1">{localText("Noch keine Rollen", "Aucun rôle")}</p>
            <p className="text-[11px] text-muted-foreground max-w-[200px] leading-relaxed">
              {localText("Füge eine Rolle hinzu oder platziere mit dem Spieler-Werkzeug die erste Rolle auf dem Feld.", "Ajoute un rôle ou utilise l’outil Joueur pour placer le premier rôle sur le terrain.")}
            </p>
          </div>
        )}
        {roles.map((role) => {
          const assignment = assignments.find(a => a.roleId === role.id);
          const isActive = role.id === activeRoleId;
          const assignedPlayer = assignment ? players?.find(p => p.id === assignment.playerId) : null;

          return (
            <div
              key={role.id}
              className={cn(
                "p-3 rounded-xl border transition-all cursor-pointer",
                isActive ? "bg-primary/[0.08] border-primary/40 shadow-md shadow-primary/10" : "bg-white/[0.02] border-white/[0.06] hover:border-white/[0.12]"
              )}
              onClick={() => onRoleClick(role.id)}
            >
              <div className="flex justify-between items-start mb-1.5">
                <h3 className="font-bold text-xs text-white flex items-center gap-1.5">
                  <div className={cn(
                    "w-2 h-2 rounded-full",
                    assignment ? (isActive ? "bg-primary animate-pulse" : "bg-primary") : "bg-amber-400 animate-pulse",
                  )} />
                  {/* Klick und Enter laufen zur Karte weiter. */}
                  <button type="button" className="text-left">{role.name}</button>
                </h3>
                <div className="flex items-center gap-0.5">
                  <button
                    onClick={(e) => { e.stopPropagation(); onDuplicateRole(role.id); }}
                    className="text-muted-foreground hover:text-white p-0.5"
                    title={localText("Rolle duplizieren", "Dupliquer le rôle")}
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); onDeleteRole(role.id); }}
                    title={localText("Rolle löschen", "Supprimer le rôle")}
                    className="text-muted-foreground hover:text-destructive p-0.5"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div onClick={e => e.stopPropagation()}>
                <PlayerCombobox
                  players={players}
                  assignments={assignments}
                  roles={roles}
                  currentRoleId={role.id}
                  value={assignment?.playerId || ''}
                  onChange={(playerId) => onAssignPlayer(role.id, playerId)}
                  teamId={teamId}
                  setPieceId={setPieceId}
                />
                {!assignment && (
                  <div className="flex items-center gap-1 mt-1 px-1 py-0.5 rounded bg-amber-500/10 border border-amber-500/20">
                    <span className="text-[8px] text-amber-300 font-medium">{localText("Noch nicht zugewiesen", "Non attribué")}</span>
                  </div>
                )}
                {assignedPlayer && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {assignedPlayer.shirtNumber && (
                      <span className="text-[8px] px-1 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">#{assignedPlayer.shirtNumber}</span>
                    )}
                    {assignedPlayer.status === 'injured' && (
                      <span className="text-[8px] px-1 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20">{localText("Verletzt", "Blessé")}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
