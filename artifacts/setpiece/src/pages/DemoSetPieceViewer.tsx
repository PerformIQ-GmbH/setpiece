import { localText } from '../lib/frEditor.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useRoute } from 'wouter';
import { ArrowLeft, ArrowRight, Move, Pause, Play, RotateCcw, Undo2, Users } from 'lucide-react';
import { DemoBanner } from '@/components/DemoBanner';
import { EditorCanvas, useEditorStore } from '@/components/editor';
import type { BoardData, Point } from '@/components/editor';
import { clampViewAxis } from '@/components/editor/EditorCanvas';
import { REDUCED_MOTION } from '@/components/editor/pathUtils';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer';
import { useBreakpoint } from '@/hooks/use-mobile';
import { useDemoPlayers, useDemoSetPiece } from '@/hooks/useDemoData';
import { useDemoStore } from '@/lib/demoStore';
import { moveMarker, type PlaybackBoard } from '@/lib/setPiecePlayback';
import { categoryLabel } from '@/lib/templateLabels';
import { cn } from '@/lib/utils';
import { buildPitchGeometry, editorPitchPadding } from '@/utils/pitchGeometry';

/** The visitor can move markers, not delete arrows or lift the ball out of the corner arc. */
const LOCKED_LAYERS = ['actions', 'ball'];

export default function DemoSetPieceViewer() {
  const [, params] = useRoute('/demo/teams/:teamId/set-pieces/:setPieceId/editor');
  const teamId = params?.teamId ?? '';
  const setPieceId = params?.setPieceId ?? '';
  const { data: setPiece, isLoading } = useDemoSetPiece(teamId, setPieceId);
  const { data: players } = useDemoPlayers(teamId);

  const steps = useEditorStore(state => state.steps);
  const animation = useEditorStore(state => state.animation);
  const activeTool = useEditorStore(state => state.activeTool);
  const undoStack = useEditorStore(state => state.undoStack);
  const changed = useDemoStore(state => !!state.boards[setPieceId]);
  const setBoard = useDemoStore(state => state.setBoard);
  const isMobile = useBreakpoint() !== 'desktop';

  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [loadedId, setLoadedId] = useState<string>();
  const [activeRoleId, setActiveRoleId] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  // Load the example, or the version this visitor already changed.
  useEffect(() => {
    if (!setPiece) return;
    const store = useEditorStore.getState();
    store.resetStore();
    store.loadBoardData(useDemoStore.getState().boards[setPiece.id] ?? setPiece.boardData as Partial<BoardData>, setPiece.roles);
    store.setPlayMode('all');
    for (const layer of LOCKED_LAYERS) store.setLayerLocked(layer, true);
    // The recorded routine runs through once, so that visitors see what they can change.
    useEditorStore.setState(state => ({ animation: { ...state.animation, speed: 2.4 } }));
    setActiveRoleId(null);
    setTouched(false);
    setLoadedId(setPiece.id);
    const start = REDUCED_MOTION ? undefined : window.setTimeout(() => useEditorStore.getState().setAnimationPlaying(true), 700);
    return () => {
      window.clearTimeout(start);
      const current = useEditorStore.getState();
      for (const layer of LOCKED_LAYERS) current.setLayerLocked(layer, false);
      current.resetStore();
    };
  }, [setPiece]);

  // The board has no drawing tools here, so ignore their keyboard shortcuts.
  useEffect(() => { if (activeTool !== 'select') useEditorStore.getState().setActiveTool('select'); }, [activeTool]);

  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [setPiece?.id]);

  // Start with the part of the half pitch where the routine happens.
  useEffect(() => {
    if (!setPiece || loadedId !== setPiece.id || size.width < 50 || size.height < 50) return;
    const { width, height } = size;
    const geometry = buildPitchGeometry({ width, height, pad: editorPitchPadding(width, 'half'), orientation: 'half' });
    const from = geometry.percentToPixel({ x: setPiece.focus.x0, y: setPiece.focus.y0 });
    const to = geometry.percentToPixel({ x: setPiece.focus.x1, y: setPiece.focus.y1 });
    const margin = geometry.scale(3);
    const scale = Math.max(1, Math.min(4, Math.min(width / (to.x - from.x + 2 * margin), height / (to.y - from.y + 2 * margin))));
    const { boundary } = geometry;
    // Centre the focus, but spend spare room on the pitch instead of the area beside it.
    const offset = (size: number, start: number, end: number, pitchStart: number, pitchEnd: number) => {
      const shown = size / scale;
      const first = Math.max(pitchStart - margin, Math.min(pitchEnd + margin - shown, (start + end - shown) / 2));
      return clampViewAxis(-first * scale, size, scale);
    };
    useEditorStore.getState().setView({ scale,
      x: offset(width, from.x, to.x, boundary.x, boundary.x + boundary.width),
      y: offset(height, from.y, to.y, boundary.y, boundary.y + boundary.height) });
  }, [setPiece, loadedId, size]);

  const applyMove = useCallback((markerId: string, position: Point) => {
    const state = useEditorStore.getState();
    const board: PlaybackBoard = { annotations: state.annotations, entities: state.entities, steps: state.steps,
      stepPositions: state.stepPositions, entityStepPositions: state.entityStepPositions };
    const next = moveMarker(board, state.animation.activeStepIndex, markerId, position);
    useEditorStore.setState({ annotations: next.annotations, entities: next.entities,
      stepPositions: next.stepPositions ?? {}, entityStepPositions: next.entityStepPositions ?? {} });
    setBoard(setPieceId, useEditorStore.getState().serializeBoardData());
    setTouched(true);
  }, [setBoard, setPieceId]);

  const handleRoleDragEnd = useCallback((roleId: string, position: Point) => {
    applyMove(roleId, position);
    useEditorStore.getState().commitDrag();
  }, [applyMove]);

  if (isLoading || !setPiece) return <div className="min-h-screen bg-background text-foreground">
    <DemoBanner />
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-5 text-center">
      <p role="status">{isLoading ? localText('Taktiktafel wird geladen …', "Chargement du tableau tactique…") : localText('Diese Variante gibt es in der Demo nicht mehr.', "Cette variante n’est plus disponible dans la démo.")}</p>
      {!isLoading && <Button asChild variant="outline"><Link href="/demo">{localText("Zur Demo", "Retour à la démo")}</Link></Button>}
    </div>
  </div>;

  const resetBoard = () => {
    setBoard(setPiece.id, null);
    const { view, loadBoardData, setView } = useEditorStore.getState();
    loadBoardData(setPiece.boardData as Partial<BoardData>, setPiece.roles);
    setView(view);
    setActiveRoleId(null);
  };
  const undo = () => {
    const state = useEditorStore.getState();
    state.undo();
    const rest = useEditorStore.getState();
    setBoard(setPiece.id, rest.undoStack.length ? rest.serializeBoardData() : null);
  };
  const finished = animation.activeStepIndex === steps.length - 1 && animation.progress >= 1;
  const togglePlay = () => {
    const state = useEditorStore.getState();
    if (finished) state.setActiveStepIndex(0);
    state.setAnimationPlaying(!animation.playing);
  };

  const playerFor = (roleId: string) => players?.find(item => item.id === setPiece.assignments.find(assignment => assignment.roleId === roleId)?.playerId);
  const activeRole = setPiece.roles.find(role => role.id === activeRoleId);
  const hint = touched ? localText('Spiel die Variante mit deiner Änderung ab.', "Lance l’animation avec ta modification.") : localText('Zieh einen Spieler an eine andere Stelle.', "Déplace un joueur sur le terrain.");

  const rolesPanel = <div className="p-4">
    <h2 className="text-base font-semibold">{localText("Rollen und Spieler", "Rôles et joueurs")}</h2>
    <p className="mt-1 text-xs text-muted-foreground">{localText("Tippe auf eine Rolle, um sie auf der Tafel hervorzuheben.", "Appuie sur un rôle pour le mettre en évidence sur le terrain.")}</p>
    <ul className="mt-3 space-y-2">
      {setPiece.roles.map(role => {
        const player = playerFor(role.id);
        const active = role.id === activeRoleId;
        return <li key={role.id}><button type="button" aria-pressed={active} onClick={() => setActiveRoleId(active ? null : role.id)}
          className={cn('flex w-full gap-3 rounded-lg border p-3 text-left', active ? 'border-primary bg-primary/10' : 'border-border bg-secondary/30 hover:border-primary/40')}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-primary">{player?.shirtNumber}</span>
          <span className="min-w-0"><span className="block text-sm font-semibold">{role.name}</span>
            <span className="block text-xs text-muted-foreground">{player?.firstName} {player?.lastName}</span>
            <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{role.description}</span></span>
        </button></li>;
      })}
    </ul>
    <h2 className="mt-5 text-sm font-semibold">{localText("Trainerhinweis", "Consigne de l’entraîneur")}</h2>
    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{setPiece.coachingNotes}</p>
  </div>;

  return <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
    <DemoBanner setPieceId={setPiece.id} />
    <header className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1.5 sm:px-4">
      <Button asChild variant="ghost" size="icon" className="size-11 shrink-0"><Link href={`/demo/teams/${teamId}`} aria-label={localText("Zur Teamübersicht", "Retour à l’équipe")}><ArrowLeft className="size-4" aria-hidden="true" /></Link></Button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-sm font-semibold sm:text-base">{setPiece.title}</h1>
        <p className="truncate text-xs text-muted-foreground">{categoryLabel(setPiece.category)}</p>
      </div>
      <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={localText("Rückgängig", "Annuler")} title={localText("Rückgängig", "Annuler")} disabled={!undoStack.length} onClick={undo}><Undo2 className="size-4" aria-hidden="true" /></Button>
      <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-3 text-xs" disabled={!changed} onClick={resetBoard}><RotateCcw className="size-4" aria-hidden="true" /><span className="hidden sm:inline">{localText("Zurücksetzen", "Réinitialiser")}</span><span className="sr-only sm:hidden">{localText("Zurücksetzen", "Réinitialiser")}</span></Button>
      {isMobile && <Drawer>
        <DrawerTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={localText("Rollen und Spieler anzeigen", "Afficher les rôles et les joueurs")}><Users className="size-4" aria-hidden="true" /></Button></DrawerTrigger>
        <DrawerContent aria-describedby={undefined} className="max-h-[80vh] border-border bg-card"><DrawerTitle className="sr-only">{localText("Rollen und Spieler", "Rôles et joueurs")}</DrawerTitle><div className="overflow-y-auto">{rolesPanel}</div></DrawerContent>
      </Drawer>}
    </header>

    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div ref={canvasRef} data-demo-board className="relative min-h-0 flex-1 overflow-hidden max-md:flex-[0_1_100vw]">
          {size.width > 0 && loadedId === setPiece.id && <EditorCanvas width={size.width} height={size.height} roles={setPiece.roles} assignments={setPiece.assignments}
            players={players ?? []} activeRoleId={activeRoleId} category={setPiece.category} compact
            onRoleClick={id => setActiveRoleId(current => current === id ? null : id)} onRoleDragEnd={handleRoleDragEnd} onMarkerMove={applyMove}
            onPitchClick={() => setActiveRoleId(null)} onLabelPrompt={() => {}} />}
          {!animation.playing && <p className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto hidden md:flex w-fit max-w-[92%] items-center gap-2 rounded-full bg-black/75 px-4 py-2 text-center text-xs font-medium text-white sm:text-sm">
            <Move className="size-4 shrink-0" aria-hidden="true" />{hint}
          </p>}
        </div>
        <div aria-live="polite" className="min-h-0 flex-1 overflow-y-auto border-t border-border px-4 py-3 md:hidden">
          {activeRole ? <>
            <p className="text-sm font-semibold">{activeRole.name}, {playerFor(activeRole.id)?.firstName} {playerFor(activeRole.id)?.lastName}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{activeRole.description}</p>
          </> : <>
            <p className="flex items-center gap-2 text-sm font-semibold"><Move className="size-4 shrink-0 text-primary" aria-hidden="true" />{hint}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{localText("Tippe einen Spieler an, um seine Aufgabe zu lesen.", "Appuie sur un joueur pour lire sa mission.")}</p>
          </>}
        </div>
        <div className="shrink-0 border-t border-border bg-card px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4">
          <div className="flex items-center gap-2">
            <Button type="button" className="min-h-11 shrink-0 px-4" onClick={togglePlay}>{animation.playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}{animation.playing ? localText('Pause', "Pause") : localText('Abspielen', "Lecture")}</Button>
            <div role="group" aria-label={localText("Phasen", "Étapes")} className="hide-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto">
              {steps.map((step, index) => <button key={step.id} type="button" aria-label={`${index + 1}. ${step.label}`} aria-current={index === animation.activeStepIndex ? 'step' : undefined}
                onClick={() => useEditorStore.getState().setActiveStepIndex(index)}
                className={cn('min-h-11 min-w-9 shrink-0 rounded-lg px-3 text-xs font-medium sm:text-sm', index === animation.activeStepIndex ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-secondary hover:text-foreground')}>
                {index + 1}<span className={index === animation.activeStepIndex ? undefined : 'max-sm:sr-only'}>. {step.label}</span>
              </button>)}
            </div>
            <Button asChild variant="outline" className="hidden min-h-11 shrink-0 lg:inline-flex"><Link href={`/demo/teams/${teamId}/set-pieces/${setPiece.id}/player`}>{localText("Als Spieler ansehen", "Vue joueur")} <ArrowRight className="size-4" aria-hidden="true" /></Link></Button>
          </div>
          <Button asChild variant="outline" className="mt-2 min-h-11 w-full lg:hidden"><Link href={`/demo/teams/${teamId}/set-pieces/${setPiece.id}/player`}>{localText("Als Spieler ansehen", "Vue joueur")} <ArrowRight className="size-4" aria-hidden="true" /></Link></Button>
        </div>
      </div>
      <aside aria-label={localText("Rollen und Spieler", "Rôles et joueurs")} className="hidden w-[300px] shrink-0 overflow-y-auto border-l border-border bg-card/40 lg:block">{rolesPanel}</aside>
    </div>
  </div>;
}
