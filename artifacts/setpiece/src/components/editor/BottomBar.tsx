import { localText } from '../../lib/frEditor.ts';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { useEditorStore } from './editorStore';
import { ANNOTATION_COLORS, ACTION_SEMANTICS } from './types';
import { cn } from '@/lib/utils';
import { useConfirm } from '@/hooks/use-confirm';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import './editorCompact.css';
import { Pencil, Play, Pause, RotateCcw, Trash2, ArrowRight, Minus, ChevronLeft, ChevronRight, ChevronUp, ChevronDown as ChevronDownIcon, Plus, Check, X, Users, Presentation, Undo2 } from 'lucide-react';

const WIDTHS = [1.5, 2.5, 4, 6];

const TOOL_LABELS: Record<string, string> = {
  select: localText('Auswahl', "Sélection"),
  team_player: localText('Spieler platzieren', "Placer un joueur"),
  opponent: localText('Gegner platzieren', "Placer un adversaire"),
  goalkeeper: localText('Torwart platzieren', "Placer un gardien"),
  ball: localText('Ball platzieren', "Placer le ballon"),
  run_path: localText('Lauf zeichnen', "Tracer une course"),
  curved_run: localText('Gebogenen Lauf zeichnen', "Tracer une course en courbe"),
  pass_line: localText('Pass zeichnen', "Tracer une passe"),
  curved_cross: localText('Gebogenen Pass zeichnen', "Tracer une passe enroulée"),
  zone_circle: localText('Kreiszone', "Zone circulaire"),
  zone_rect: localText('Rechteckzone', "Zone rectangulaire"),
  label: localText('Text platzieren', "Placer un texte"),
  erase: localText('Radierer', "Gomme"),
};

const ANNOTATION_TYPE_LABELS: Record<string, string> = {
  run_path: localText('Laufweg', "Course"),
  curved_run: localText('Gebogener Lauf', "Course en courbe"),
  pass_line: localText('Pass', "Passe"),
  curved_cross: localText('Gebogener Pass', "Passe enroulée"),
  zone_circle: localText('Kreiszone', "Zone circulaire"),
  zone_rect: localText('Rechteckzone', "Zone rectangulaire"),
  label: localText('Text', "Texte"),
};

const ENTITY_TYPE_LABELS: Record<string, string> = {
  opponent: localText('Gegner', "Adversaire"),
  goalkeeper: localText('Torwart', "Gardien"),
  ball: localText('Ball', "Ballon"),
};

const SEMANTIC_TOOLS = new Set(['run_path', 'curved_run', 'pass_line', 'curved_cross']);

interface BottomBarProps {
  mobile?: boolean;
  onUndo?: () => void;
  canUndo?: boolean;
  onOpenInspector?: () => void;
  toolDrawer?: React.ReactNode;
}

export function BottomBar({ mobile = false, onUndo, canUndo, onOpenInspector, toolDrawer }: BottomBarProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const editorMode = useEditorStore((s) => s.editorMode);
  const strokeColor = useEditorStore((s) => s.strokeColor);
  const setStrokeColor = useEditorStore((s) => s.setStrokeColor);
  const strokeWidth = useEditorStore((s) => s.strokeWidth);
  const setStrokeWidth = useEditorStore((s) => s.setStrokeWidth);
  const showArrowhead = useEditorStore((s) => s.showArrowhead);
  const setShowArrowhead = useEditorStore((s) => s.setShowArrowhead);
  const forceDashed = useEditorStore((s) => s.forceDashed);
  const setForceDashed = useEditorStore((s) => s.setForceDashed);
  const clearAnnotations = useEditorStore((s) => s.clearAnnotations);
  const confirm = useConfirm();
  const animation = useEditorStore((s) => s.animation);
  const setPlaying = useEditorStore((s) => s.setAnimationPlaying);
  const setProgress = useEditorStore((s) => s.setAnimationProgress);
  const setSpeed = useEditorStore((s) => s.setAnimationSpeed);
  const setActiveStepIndex = useEditorStore((s) => s.setActiveStepIndex);
  const selectedAnnotationId = useEditorStore((s) => s.selectedAnnotationId);
  const selectedEntityId = useEditorStore((s) => s.selectedEntityId);
  const deleteAnnotation = useEditorStore((s) => s.deleteAnnotation);
  const updateAnnotation = useEditorStore((s) => s.updateAnnotation);
  const deleteEntity = useEditorStore((s) => s.deleteEntity);
  const annotations = useEditorStore((s) => s.annotations);
  const entities = useEditorStore((s) => s.entities);
  const steps = useEditorStore((s) => s.steps);
  const goToNextStep = useEditorStore((s) => s.goToNextStep);
  const goToPrevStep = useEditorStore((s) => s.goToPrevStep);
  const addStep = useEditorStore((s) => s.addStep);
  const updateStep = useEditorStore((s) => s.updateStep);
  const deleteStep = useEditorStore((s) => s.deleteStep);
  const reorderStep = useEditorStore((s) => s.reorderStep);
  const setPlayMode = useEditorStore((s) => s.setPlayMode);

  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');

  const isDrawTool = ['run_path', 'curved_run', 'pass_line', 'curved_cross', 'zone_circle', 'zone_rect', 'label'].includes(activeTool);
  const selectedAnn = selectedAnnotationId ? annotations.find(a => a.id === selectedAnnotationId) : null;
  const selectedEnt = selectedEntityId ? entities.find(e => e.id === selectedEntityId) : null;

  const isSemanticTool = SEMANTIC_TOOLS.has(activeTool);
  const isSemanticSelection = selectedAnn && SEMANTIC_TOOLS.has(selectedAnn.type);
  const semanticLocked = isSemanticTool || isSemanticSelection;

  const selectionSummary = selectedAnn
    ? localText(`${ANNOTATION_TYPE_LABELS[selectedAnn.type] || selectedAnn.type}${selectedAnn.linkedRoleId ? ' (verknüpft)' : ''}`, `${ANNOTATION_TYPE_LABELS[selectedAnn.type] || selectedAnn.type}${selectedAnn.linkedRoleId ? ' (lié)' : ''}`)
    : selectedEnt
    ? `${ENTITY_TYPE_LABELS[selectedEnt.type] || selectedEnt.type}${selectedEnt.shirtNumber ? ` #${selectedEnt.shirtNumber}` : ''}`
    : null;

  const showStyleControls = isDrawTool || !!selectedAnn;
  const activeStep = steps[animation.activeStepIndex];
  const stepListRef = useRef<HTMLDivElement>(null);
  const phaseDialogTitle = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const row = stepListRef.current;
    const current = row?.querySelector('[aria-current="step"]');
    if (!row || !current) return;
    // Keep the pitch stationary. Only scroll the phase strip horizontally.
    const bounds = row.getBoundingClientRect();
    const button = current.getBoundingClientRect();
    if (button.left < bounds.left) row.scrollLeft += button.left - bounds.left;
    else if (button.right > bounds.right) row.scrollLeft += button.right - bounds.right;
  }, [activeStep?.id, animation.activeStepIndex, mobile, editingStepId]);

  const confirmDeleteStep = async () => {
    if (!activeStep || steps.length < 2) return;
    setEditingStepId(null);
    const ok = await confirm({
      title: localText('Phase löschen?', "Supprimer l’étape ?"),
      description: localText(`«${activeStep.label}» und die zugehörigen Zeichnungen werden entfernt.`, `« ${activeStep.label} » et les dessins associés seront supprimés.`),
      confirmText: localText('Löschen', "Supprimer"),
      cancelText: localText('Abbrechen', "Annuler"),
      destructive: true,
    });
    if (ok) deleteStep(activeStep.id);
  };

  const semanticHint = isSemanticTool
    ? ACTION_SEMANTICS[activeTool]
    : isSemanticSelection
    ? ACTION_SEMANTICS[selectedAnn!.type]
    : null;

  const setPresentationMode = useEditorStore((s) => s.setPresentationMode);

  const handleReset = () => {
    setPlaying(false);
    setProgress(0);
    setActiveStepIndex(0);
  };

  if (mobile) {
    const touchAction = 'flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-white disabled:opacity-35';
    return (
      <div className="editor-mobile-bar shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
        <div aria-label={localText("Phasen", "Étapes")} role="group" className="col-span-full flex min-w-0 items-center gap-1 border-b border-border px-2">
          <div ref={stepListRef} className="hide-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {steps.map((step, index) => (
              <button key={step.id} type="button" onClick={() => setActiveStepIndex(index)}
                aria-current={index === animation.activeStepIndex ? 'step' : undefined}
                className={cn(touchAction, index === animation.activeStepIndex && 'bg-primary/15 text-primary')}>
                <span className="max-w-32 truncate">{index + 1} · {step.label}</span>
              </button>
            ))}
          </div>
          {activeStep && (
            <Dialog key={activeStep.id} open={editingStepId === activeStep.id} onOpenChange={open => {
              if (open) {
                setPlaying(false);
                setEditLabel(activeStep.label);
              }
              setEditingStepId(open ? activeStep.id : null);
            }}>
              <DialogTrigger asChild>
                <button type="button" aria-label={localText("Phase bearbeiten", "Modifier l’étape")} className={touchAction + ' min-w-11'}>
                  <Pencil className="size-4" aria-hidden="true" />
                </button>
              </DialogTrigger>
              <DialogContent closeLabel={localText("Schliessen", "Fermer")} aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto"
                onOpenAutoFocus={event => {
                  // Keep the touch keyboard closed while choosing a phase action.
                  event.preventDefault();
                  phaseDialogTitle.current?.focus();
                }}>
                <DialogTitle ref={phaseDialogTitle} tabIndex={-1}>{localText("Phase bearbeiten", "Modifier l’étape")}</DialogTitle>
                <form className="flex items-end gap-2" onSubmit={event => {
                  event.preventDefault();
                  if (editLabel.trim() && editLabel.trim() !== activeStep.label) {
                    updateStep(activeStep.id, { label: editLabel.trim() });
                  }
                  setEditingStepId(null);
                }}>
                  <label className="grid flex-1 min-w-0 gap-1 text-sm">
                    {localText("Phasenname", "Nom de l’étape")}
                    <input value={editLabel} onChange={e => setEditLabel(e.target.value)}
                      className="min-w-0 h-11 rounded-lg bg-secondary px-3 text-base" />
                  </label>
                  <button disabled={!editLabel.trim()} className={cn(touchAction, 'bg-primary text-primary-foreground hover:bg-primary/90')}>{localText("Speichern", "Enregistrer")}</button>
                </form>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className={cn(touchAction, 'border border-border')} disabled={animation.activeStepIndex === 0}
                    onClick={() => reorderStep(activeStep.id, 'up')}>
                    <ChevronLeft className="size-4" /> {localText("Nach vorne", "Avancer")}
                  </button>
                  <button type="button" className={cn(touchAction, 'border border-border')} disabled={animation.activeStepIndex === steps.length - 1}
                    onClick={() => reorderStep(activeStep.id, 'down')}>
                    {localText("Nach hinten", "Reculer")} <ChevronRight className="size-4" />
                  </button>
                </div>
                <button type="button" disabled={steps.length < 2} onClick={confirmDeleteStep} className={cn(touchAction, 'text-red-400')}>
                  <Trash2 className="size-4" /> {localText("Phase löschen", "Supprimer l’étape")}
                </button>
              </DialogContent>
            </Dialog>
          )}
          <button type="button" onClick={addStep} aria-label={localText("Phase hinzufügen", "Ajouter une étape")} className={touchAction + ' min-w-11'}>
            <Plus className="size-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setPlaying(!animation.playing)}
            aria-label={animation.playing ? localText('Pausieren', "Pause") : localText('Abspielen', "Lecture")} className={touchAction + ' min-w-11'}>
            {animation.playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <button type="button" onClick={() => setPlayMode(animation.playMode === 'step' ? 'all' : 'step')}
            aria-label={animation.playMode === 'all' ? localText('Alle Phasen werden abgespielt', "Lecture de toutes les étapes") : localText('Aktuelle Phase wird abgespielt', "Lecture de l’étape actuelle")}
            className={touchAction + ' min-w-11'}>
            {animation.playMode === 'all' ? localText('Alle', "Toutes") : localText('Einzeln', "Une seule")}
          </button>
        </div>
        <div data-tutorial="mobile-tools" className="grid grid-cols-5 gap-1 px-2 py-1">
          {toolDrawer}
        </div>
        <div className="editor-mobile-actions flex items-center justify-between border-t border-border px-2">
          <button type="button" onClick={onUndo} disabled={!canUndo} className={touchAction}>
            <Undo2 className="size-4" aria-hidden="true" /> {localText("Rückgängig", "Annuler")}
          </button>
          {onOpenInspector && (
            <button type="button" onClick={onOpenInspector} data-tutorial="mobile-roles" className={touchAction}>
              <Users className="size-4" aria-hidden="true" /> {localText("Rollen", "Rôles")}
            </button>
          )}
          <button type="button" onClick={() => setPresentationMode(true)} className={touchAction}>
            <Presentation className="size-4" aria-hidden="true" /> {localText("Vorschau", "Aperçu")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="bg-card/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/[0.08] shrink-0">
      <div role="group" aria-label={localText("Phasen", "Étapes")} className="h-9 flex items-center px-2 gap-1 border-b border-white/[0.06] overflow-x-auto rounded-t-2xl">
        <button
          aria-label={localText("Vorherige Phase", "Étape précédente")} onClick={goToPrevStep}
          disabled={animation.activeStepIndex === 0}
          className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-white disabled:opacity-30 transition-colors shrink-0"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <div ref={stepListRef} className="hide-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto">
          {steps.map((step, idx) => {
            const stepAnns = annotations.filter(a => a.stepId === step.id);
            const actionSummary = stepAnns.reduce((acc, a) => {
              const label = ANNOTATION_TYPE_LABELS[a.type] || a.type;
              acc[label] = (acc[label] || 0) + 1;
              return acc;
            }, {} as Record<string, number>);
            const actionList = Object.entries(actionSummary).map(([k, v]) => `${v} ${k}`).join(', ');

            return (
              <div key={step.id} className="shrink-0 group relative">
                {editingStepId === step.id ? (
                  <div className="flex items-center gap-0.5">
                    <input
                      aria-label={localText("Phasenname", "Nom de l’étape")} autoFocus
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          updateStep(step.id, { label: editLabel.trim() || step.label });
                          setEditingStepId(null);
                        }
                        if (e.key === 'Escape') setEditingStepId(null);
                      }}
                      className="w-16 bg-secondary border border-primary rounded px-1 py-0.5 text-[10px] text-foreground outline-none"
                    />
                    <button
                      onClick={() => {
                        updateStep(step.id, { label: editLabel.trim() || step.label });
                        setEditingStepId(null);
                      }}
                      aria-label={localText("Speichern", "Enregistrer")} className="w-4 h-4 text-primary"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center">
                    <button
                      onClick={() => setActiveStepIndex(idx)}
                      aria-current={idx === animation.activeStepIndex ? 'step' : undefined}
                      onDoubleClick={() => {
                        setEditLabel(step.label);
                        setEditingStepId(step.id);
                      }}
                      title={actionList || localText('Keine Aktionen', "Aucune action")}
                      className={cn(
                        "px-2.5 py-1 rounded-l text-[10px] font-semibold transition-all flex items-center gap-1",
                        idx === animation.activeStepIndex
                          ? "bg-primary/20 text-primary border border-primary/30 border-r-0"
                          : "text-muted-foreground hover:text-white hover:bg-secondary border border-transparent"
                      )}
                    >
                      <span className={cn(
                        "w-4 h-4 rounded-full text-[8px] flex items-center justify-center font-bold",
                        idx === animation.activeStepIndex ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"
                      )}>
                        {idx + 1}
                      </span>
                      {step.label}
                      <span className="text-[8px] text-muted-foreground/60">
                        ({stepAnns.length})
                      </span>
                    </button>

                    {idx === animation.activeStepIndex && steps.length > 1 && (
                      <div className="flex flex-col border border-primary/30 border-l-0 rounded-r overflow-hidden">
                        <button
                          aria-label={localText("Nach vorne", "Avancer")} onClick={() => reorderStep(step.id, 'up')}
                          disabled={idx === 0}
                          className="h-[14px] w-4 flex items-center justify-center text-muted-foreground hover:text-primary disabled:opacity-30 transition-colors bg-primary/10"
                        >
                          <ChevronUp className="w-2.5 h-2.5" />
                        </button>
                        <button
                          aria-label={localText("Nach hinten", "Reculer")} onClick={() => reorderStep(step.id, 'down')}
                          disabled={idx === steps.length - 1}
                          className="h-[14px] w-4 flex items-center justify-center text-muted-foreground hover:text-primary disabled:opacity-30 transition-colors bg-primary/10"
                        >
                          <ChevronDownIcon className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          aria-label={localText("Nächste Phase", "Étape suivante")} onClick={goToNextStep}
          disabled={animation.activeStepIndex >= steps.length - 1}
          className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-white disabled:opacity-30 transition-colors shrink-0"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-border shrink-0 mx-0.5" />

        <button
          onClick={addStep}
          title={localText("Phase hinzufügen", "Ajouter une étape")}
          className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors shrink-0"
        >
          <Plus className="w-3 h-3" />
        </button>

        {steps.length > 1 && activeStep && (
          <button
            onClick={confirmDeleteStep}
            title={localText("Phase löschen", "Supprimer l’étape")}
            className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        )}

        <div className="flex-1" />

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setPlayMode('step')}
            className={cn(
              "px-2 py-0.5 rounded text-[9px] font-semibold transition-all",
              animation.playMode === 'step' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"
            )}
          >
            {localText("Einzeln", "Une seule")}
          </button>
          <button
            onClick={() => setPlayMode('all')}
            className={cn(
              "px-2 py-0.5 rounded text-[9px] font-semibold transition-all",
              animation.playMode === 'all' ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"
            )}
          >
            {localText("Alle", "Toutes")}
          </button>
        </div>
      </div>

      <div className="h-10 flex items-center px-3 gap-3 overflow-x-auto">
        <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
          <div className={cn(
            "w-2 h-2 rounded-full",
            activeTool === 'erase' ? "bg-red-400" : "bg-primary"
          )} />
          <span className="font-semibold text-white text-[11px]">{TOOL_LABELS[activeTool] || activeTool}</span>
          {semanticHint && (
            <span className="text-[9px] text-primary/70 italic">{semanticHint.style === 'dashed' ? 'gestrichelt' : 'durchgezogen'}</span>
          )}
        </div>

        {selectionSummary && (
          <>
            <div className="w-px h-5 bg-border shrink-0" />
            <span className="text-[10px] text-primary/80 font-medium shrink-0 truncate max-w-[120px]">{selectionSummary}</span>
          </>
        )}

        {showStyleControls && (
          <>
            <div className="w-px h-5 bg-border shrink-0" />

            <div className="flex items-center gap-1 shrink-0">
              {ANNOTATION_COLORS.map((c, index) => (
                <button
                  key={c}
                title={localText(`Farbe: ${['Weiss', 'Grün', 'Rot', 'Blau', 'Orange', 'Violett', 'Pink', 'Türkis'][index]}`, `Couleur : ${['Blanc', 'Vert', 'Rouge', 'Bleu', 'Orange', 'Violet', 'Rose', 'Turquoise'][index]}`)}
                aria-label={localText(`Farbe: ${['Weiss', 'Grün', 'Rot', 'Blau', 'Orange', 'Violett', 'Pink', 'Türkis'][index]}`, `Couleur : ${['Blanc', 'Vert', 'Rouge', 'Bleu', 'Orange', 'Violet', 'Rose', 'Turquoise'][index]}`)}
                  onClick={() => { if (!selectedAnn) setStrokeColor(c); else if (selectedAnn.color !== c) { useEditorStore.getState().snapshotBoard(); updateAnnotation(selectedAnn.id, { color: c }); } }}
                  className={cn(
                    "w-7 h-7 rounded-full border-2 transition-all",
                    (selectedAnn?.color ?? strokeColor) === c ? "border-white scale-110" : "border-transparent hover:border-white/40"
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            {(editorMode === 'advanced' || selectedAnn) && (
              <>
                <div className="w-px h-5 bg-border shrink-0" />
                <div className="flex items-center gap-1 shrink-0">
                  {WIDTHS.map((w) => (
                    <button
                      key={w}
                      onClick={() => { if (!selectedAnn) setStrokeWidth(w); else if (selectedAnn.strokeWidth !== w) { useEditorStore.getState().snapshotBoard(); updateAnnotation(selectedAnn.id, { strokeWidth: w }); } }}
                      title={localText(`Linienstärke ${w}`, `Épaisseur ${w}`)} aria-label={localText(`Linienstärke ${w}`, `Épaisseur ${w}`)}
                      className={cn(
                        "w-7 h-7 rounded flex items-center justify-center transition-all",
                        (selectedAnn?.strokeWidth ?? strokeWidth) === w ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary"
                      )}
                    >
                      <div className="rounded-full bg-current" style={{ width: w * 2, height: w * 2 }} />
                    </button>
                  ))}
                </div>

                {!semanticLocked && !selectedAnn && <><div className="w-px h-5 bg-border shrink-0" />

                <button
                  onClick={() => setShowArrowhead(!showArrowhead)}
                  title={localText("Pfeilspitze umschalten", "Afficher ou masquer la pointe de flèche")}
                  className={cn(
                    "w-7 h-7 rounded flex items-center justify-center transition-all",
                    showArrowhead ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary"
                  )}
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={() => setForceDashed(!forceDashed)}
                  title={localText("Gestrichelt oder durchgezogen", "Pointillés ou trait plein")}
                  className={cn(
                    "w-7 h-7 rounded flex items-center justify-center transition-all",
                    forceDashed ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary"
                  )}
                >
                  <Minus className="w-3.5 h-3.5" strokeDasharray={forceDashed ? "3 3" : undefined} />
                </button></>}
              </>
            )}

            {semanticLocked && (
              <>
                <div className="w-px h-5 bg-border shrink-0" />
                <span className="text-[9px] text-muted-foreground/60 italic shrink-0">{localText("Linienstil durch Lauf oder Pass bestimmt", "Le style du trait dépend de la course ou de la passe")}</span>
              </>
            )}
          </>
        )}

        <div className="flex-1" />

        {(selectedAnnotationId || selectedEntityId) && (
          <button
            onClick={() => {
              if (selectedAnnotationId) deleteAnnotation(selectedAnnotationId);
              if (selectedEntityId) deleteEntity(selectedEntityId);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
          >
            <Trash2 className="w-3 h-3" /> {localText("Auswahl löschen", "Supprimer la sélection")}
          </button>
        )}

        <div className="w-px h-5 bg-border shrink-0" />

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setPlaying(!animation.playing)}
            title={animation.playing ? localText('Pausieren', "Pause") : animation.playMode === 'all' ? localText('Alle Phasen abspielen', "Lire toutes les étapes") : localText(`Phase ${animation.activeStepIndex + 1} abspielen`, `Lire l’étape ${animation.activeStepIndex + 1}`)}
            className={cn("w-8 h-8 rounded-lg flex items-center justify-center transition-all",
              animation.playing ? "bg-amber-500/20 text-amber-400" : "text-muted-foreground hover:bg-secondary hover:text-white")}
          >
            {animation.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            onClick={handleReset}
            title={localText("Zurück zu Phase 1", "Revenir à l’étape 1")}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-white transition-all"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <input
            type="range" aria-label={localText("Fortschritt der Phase", "Progression de l’étape")}
            min={0}
            max={1}
            step={0.01}
            value={animation.progress}
            onChange={(e) => { setPlaying(false); setProgress(Number(e.target.value)); }}
            className="w-24 h-1.5 accent-primary"
          />
          <select
            aria-label={localText("Geschwindigkeit", "Vitesse")} value={animation.speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="bg-secondary border border-border rounded-md px-1.5 py-1 text-[10px] text-muted-foreground"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={1.5}>1.5x</option>
            <option value={2}>2x</option>
          </select>
        </div>

        <div className="w-px h-5 bg-border shrink-0" />

        <button
          onClick={async () => {
            const ok = await confirm({
              title: localText('Alle Zeichnungen löschen?', "Supprimer tous les dessins ?"),
              description: localText('Alle Linien, Zonen und Texte dieser Variante werden gelöscht.', "Toutes les lignes, zones et étiquettes de cette variante seront supprimées."),
              confirmText: localText('Löschen', "Supprimer"),
              cancelText: localText('Abbrechen', "Annuler"),
              destructive: true,
            });
            if (ok) clearAnnotations();
          }}
          className="text-[10px] text-muted-foreground hover:text-red-400 transition-colors shrink-0 px-1"
        >
          {localText("Alles löschen", "Tout supprimer")}
        </button>
      </div>
    </div>
  );
}
