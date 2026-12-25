import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useLocation, useRoute } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { usePdfGate } from '@/components/PlanNotice';
import { useGetTeam, useGetSetPiece, useCreateRole, useUpdateRole, useDeleteRole, useUpsertAssignment, useDeleteAssignment, useListPlayers, useUpdateSetPieceStatus, useUpdateSetPiece, useGetAdminStatus, getGetAdminStatusQueryKey, getGetSetPieceQueryKey, getListSetPiecesQueryKey, getSetPiece, getCurrentAuthUser, useGetCurrentAuthUser, getGetCurrentAuthUserQueryKey, updateSetPiece as updateSetPieceRequest } from '@workspace/api-client-react';
import type { SetPiece, SetPieceDetail, SetPieceRole, RoleAssignment } from '@workspace/api-client-react';
import { EditorCanvas, EditorToolbar, MobileToolDrawer, BottomBar, InspectorPanel, TutorialOverlay, ContextualTip, QuickLegend, PresentationMode, EditorContextMenu, ContextualMiniBar, useEditorStore } from '@/components/editor';
import type { Point, Annotation, BoardData, EditorCanvasHandle, PitchTheme } from '@/components/editor';
import { VariantPanel } from '@/components/editor/VariantPanel';
import { resetTutorial, shouldShowTutorial } from '@/components/editor/TutorialOverlay';
import { resetAllTips } from '@/components/editor/ContextualTip';
import { StatusBadge } from '@/components/StatusBadge';
import { VideoClipEditor } from '@/components/VideoClips';
import { SaveAsTemplateDialog } from '@/components/SaveAsTemplateDialog';
import { AiDraftImport } from '@/components/ai-drafts/AiDraftImport';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { ArrowLeft, ShieldCheck, Ghost, FileDown, Loader2, Cloud, CloudOff, HelpCircle, Info, Sun, Trees, Moon, MoreVertical, Check, ZoomIn, ZoomOut, Maximize, Clapperboard, Film, LayoutTemplate, ScanLine, Presentation } from 'lucide-react';
import { recordBoardVideo, shareOrDownloadVideo, videoExportSupported } from '@/components/editor/videoExport';
import { clampViewAxis } from '@/components/editor/EditorCanvas';
import { getThrowInView } from '@/components/editor/throwInCamera';
import { FIFA_PITCH } from '@/utils/pitchGeometry';
import { cn } from '@/lib/utils';
import { categoryLabel } from '@/lib/templateFilters';
import { Link } from 'wouter';
import { useBreakpoint } from '@/hooks/use-mobile';
import type { Breakpoint } from '@/hooks/use-mobile';
import { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import { boardSync, isSameBoard, ownsBoards, setUnsavedBoard } from '@/lib/boardSync';
import { UnsavedNotice } from '@/components/UnsavedNotice';
import { useConfirm } from '@/hooks/use-confirm';
import { t } from '@/lib/i18n';
import { editorKeyboardBlocked } from '@/components/editor/keyboardScope';
import { aiDraftCategories, useAiDraftStatus } from '@/lib/aiDraft';
import type { AiDraftResult } from '@/lib/aiDraft';

type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';
type SnapTarget = { id: string; kind: 'ball' | 'role' | 'marker'; label?: string };
const HAPTICS_KEY = 'setpiece-editor-haptics';
function useEditorMedia(query: string) {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

const THEME_OPTIONS: { value: PitchTheme; label: string; icon: React.ElementType }[] = [
  { value: 'dark', label: 'Dunkel', icon: Moon },
  { value: 'green', label: 'Grün', icon: Trees },
  { value: 'light', label: 'Hell', icon: Sun },
];

/** Bleibt eine Antwort 30 Sekunden aus, gilt sie als gescheitert. Sonst wartet jedes weitere Speichern darauf. */
const timeLimit = (): RequestInit => {
  const request = new AbortController();
  setTimeout(() => request.abort(new Error('Keine Antwort vom Server')), 30_000);
  return { signal: request.signal };
};

export default function SetPieceEditor() {
  const [, params] = useRoute('/teams/:teamId/set-pieces/:setPieceId/editor');
  // Ohne Antwort wüsste niemand, wem ungespeicherte Zeichnungen gehören. Darum versucht es diese Abfrage mehrmals.
  const { data: auth } = useGetCurrentAuthUser({ query: { queryKey: getGetCurrentAuthUserQueryKey(), retry: 3 } });
  const setPieceId = params?.setPieceId || '';
  if (auth?.user && !ownsBoards(auth.user.id)) return <UnsavedNotice auth={auth} />;
  // Ein eigener Editor je Standard: Beim direkten Wechsel speichert der alte noch unter seiner eigenen ID.
  return <Editor key={setPieceId} teamId={params?.teamId || ''} setPieceId={setPieceId} />;
}

function Editor({ teamId, setPieceId }: { teamId: string; setPieceId: string }) {
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const [sync] = useState(() => boardSync(setPieceId));
  const { data: team } = useGetTeam(teamId);
  const pdfLocked = usePdfGate(team);
  const pieceKey = getGetSetPieceQueryKey(teamId, setPieceId);
  const { data: setPiece, isLoading, isFetchedAfterMount, fetchStatus, refetch } = useGetSetPiece(teamId, setPieceId, { query: { queryKey: pieceKey, refetchOnMount: 'always' } });
  // Mit Netz nie auf einer zwischengespeicherten Zeichnung aufbauen: Sie kann älter sein als der letzte Stand.
  const [boardReady, setBoardReady] = useState(false);
  if (!boardReady && setPiece && (isFetchedAfterMount || fetchStatus === 'paused')) setBoardReady(true);
  const { data: players } = useListPlayers(teamId);
  const { data: aiDraftStatus } = useAiDraftStatus(teamId);
  const aiDraftCategory = aiDraftCategories.find(item => item === setPiece?.category);

  const createRole = useCreateRole();
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const upsertAssignment = useUpsertAssignment();
  const deleteAssignment = useDeleteAssignment();
  const updateStatus = useUpdateSetPieceStatus();
  const updateSetPiece = useUpdateSetPiece({ mutation: {
    mutationFn: async ({ teamId, setPieceId, data }) => {
      // Nach einem Fehler hat sich vielleicht jemand anders angemeldet. Auf dieses Konto gehört die Zeichnung nicht.
      if (sync.failed) {
        const { user } = await getCurrentAuthUser(timeLimit());
        if (user && !ownsBoards(user.id)) throw Object.assign(new Error('Anderes Konto angemeldet'), { status: 401 });
      }
      return updateSetPieceRequest(teamId, setPieceId, data, timeLimit());
    },
  } });

  const { toast } = useToast();
  const confirm = useConfirm();

  const showActionError = useCallback((action: string, err: unknown) => {
    setSaveState('error');
    const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      ?? (err as { message?: string })?.message
      ?? `Could not ${action}. Please try again.`;
    toast({ title: `Couldn't ${action}`, description: msg, variant: 'destructive' });
  }, [toast]);

  const [activeRoleId, setActiveRoleId] = useState<string | null>(null);
  const [roleFormOpen, setRoleFormOpen] = useState(false);
  const [labelFormOpen, setLabelFormOpen] = useState(false);
  const [labelText, setLabelText] = useState('');
  const [labelPos, setLabelPos] = useState<Point | null>(null);
  const [newRoleName, setNewRoleName] = useState('');
  const [publishing, setPublishing] = useState(false);
  const publishingRef = useRef(false);
  const pendingMetadataWrites = useRef(new Set<Promise<unknown>>());
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [conflict, setConflict] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [exportingPDF, setExportingPDF] = useState(false);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [pendingPos, setPendingPos] = useState<{ x: number; y: number } | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [clipsOpen, setClipsOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const { data: adminStatus } = useGetAdminStatus({ query: { queryKey: getGetAdminStatusQueryKey(), staleTime: 5 * 60 * 1000, retry: false } });

  const showTutorial = useEditorStore((s) => s.showTutorial);
  const setShowTutorial = useEditorStore((s) => s.setShowTutorial);
  const pitchTheme = useEditorStore((s) => s.pitchTheme);
  const setPitchTheme = useEditorStore((s) => s.setPitchTheme);
  const showLegend = useEditorStore((s) => s.showLegend);
  const setShowLegend = useEditorStore((s) => s.setShowLegend);
  const showTips = useEditorStore((s) => s.showTips);
  const setShowTips = useEditorStore((s) => s.setShowTips);
  const inspectorCollapsed = useEditorStore((s) => s.inspectorCollapsed);
  const mirrorBoard = useEditorStore((s) => s.mirrorBoard);
  const mirrored = useEditorStore(s => s.mirrored);
  // Role edits refetch metadata without reloading the local drawing.
  useEffect(() => {
    if (setPiece?.roles) useEditorStore.setState({ roleIds: new Set(setPiece.roles.map(role => role.id)) });
  }, [setPiece?.roles]);
  const presentationMode = useEditorStore((s) => s.presentationMode);
  const setPresentationMode = useEditorStore((s) => s.setPresentationMode);

  const bp: Breakpoint = useBreakpoint();
  const portraitTablet = useEditorMedia('(max-width: 1100px) and (orientation: portrait)');
  const inlineCamera = useEditorMedia('(min-width: 580px) and (max-width: 1023px) and (max-height: 500px) and (orientation: landscape)');
  const isMobile = bp !== 'desktop' || portraitTablet;
  const isDesktop = !isMobile;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [hapticsEnabled, setHapticsEnabled] = useState(() => {
    try { return localStorage.getItem(HAPTICS_KEY) !== 'off'; } catch { return true; }
  });
  const supportsHaptics = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const toggleHaptics = () => {
    setHapticsEnabled(!hapticsEnabled);
    try { localStorage.setItem(HAPTICS_KEY, hapticsEnabled ? 'off' : 'on'); } catch { /* Current session still honours the preference. */ }
  };
  const [snapTarget, setSnapTarget] = useState<SnapTarget | null>(null);

  const handleMirror = useCallback(() => mirrorBoard(setPiece?.roles ?? []), [mirrorBoard, setPiece?.roles]);

  const canUndo = useEditorStore((s) => s.undoStack.length > 0);
  const canRedo = useEditorStore((s) => s.redoStack.length > 0);
  const storeUndo = useEditorStore((s) => s.undo);
  const storeRedo = useEditorStore((s) => s.redo);
  const commitDrag = useEditorStore((s) => s.commitDrag);
  const editorView = useEditorStore((s) => s.view);
  const setEditorView = useEditorStore((s) => s.setView);

  const canvasRef = useRef<HTMLDivElement>(null);
  const variantPanelRef = useRef<HTMLDivElement>(null);
  const canvasHandleRef = useRef<EditorCanvasHandle>(null);
  const [loadedBoardId, setLoadedBoardId] = useState<string>();
  const [canvasSize, setCanvasSize] = useState({ width: 600, height: 500 });
  const [measuredCanvasSize, setMeasuredCanvasSize] = useState(canvasSize);
  const [cameraChoice, setCameraChoice] = useState<{ pieceId: string; mode: 'zone' | 'full'; revision: number }>();
  const [pointerOnPitch, setPointerOnPitch] = useState(false);
  const pitchPointers = useRef(new Set<number>());
  const appliedCamera = useRef('');

  useEffect(() => {
    const endPointer = (event: PointerEvent) => {
      if (pitchPointers.current.delete(event.pointerId) && pitchPointers.current.size === 0) setPointerOnPitch(false);
    };
    const clearPointers = () => {
      pitchPointers.current.clear();
      setPointerOnPitch(false);
    };
    window.addEventListener('pointerup', endPointer, true);
    window.addEventListener('pointercancel', endPointer, true);
    window.addEventListener('blur', clearPointers);
    return () => {
      window.removeEventListener('pointerup', endPointer, true);
      window.removeEventListener('pointercancel', endPointer, true);
      window.removeEventListener('blur', clearPointers);
    };
  }, []);

  const zoomTo = useCallback((scale: number) => {
    const s = Math.max(1, Math.min(4, scale));
    if (s === 1) {
      setEditorView({ scale: 1, x: 0, y: 0 });
      return;
    }
    const v = useEditorStore.getState().view;
    const cx = canvasSize.width / 2;
    const cy = canvasSize.height / 2;
    const mx = (cx - v.x) / v.scale;
    const my = (cy - v.y) / v.scale;
    setEditorView({
      scale: s,
      x: clampViewAxis(cx - mx * s, canvasSize.width, s),
      y: clampViewAxis(cy - my * s, canvasSize.height, s),
    });
  }, [canvasSize, setEditorView]);

  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const annotations = useEditorStore((s) => s.annotations);
  const entities = useEditorStore((s) => s.entities);
  const addAnnotation = useEditorStore((s) => s.addAnnotation);
  const strokeColor = useEditorStore((s) => s.strokeColor);
  const strokeWidth = useEditorStore((s) => s.strokeWidth);
  const showArrowhead = useEditorStore((s) => s.showArrowhead);
  const drawingPoints = useEditorStore((s) => s.drawingPoints);
  const resetStore = useEditorStore((s) => s.resetStore);
  const steps = useEditorStore((s) => s.steps);

  const variants = useEditorStore((s) => s.variants);
  const activeVariantId = useEditorStore((s) => s.activeVariantId);
  const defaultVariantId = useEditorStore((s) => s.defaultVariantId);
  const requiredVariantIds = useEditorStore((s) => s.requiredVariantIds);
  const activeVariant = variants.find((variant) => variant.id === activeVariantId)!;
  const editorRoles = (setPiece?.roles ?? []).map(role => {
    const task = activeVariant.roleTasks[role.id];
    return {
      ...role,
      description: task?.description ?? role.description,
      coachingPoint: task?.coachingPoint ?? role.coachingPoint,
    };
  });

  const dirtyRef = useRef(false);
  const mounted = useRef(true);
  const loadingServerBoard = useRef(false);
  const boardRevisionRef = useRef(0);
  const pendingSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const buildBoardDataPayload = useCallback(() => {
    const board = useEditorStore.getState().serializeBoardData();
    delete board.publishedContent;
    // Resultate entstehen auf der Teamseite; der Editor gibt nur den letzten bekannten Stand weiter.
    board.outcomes = sync.known[0]?.outcomes;
    return board;
  }, [sync]);

  const animationState = useEditorStore((s) => s.animation);

  // Erstbesuch: Tour einmal automatisch starten, sobald der Standard geladen ist.
  const tourOffered = useRef(false);
  useEffect(() => {
    if (!setPiece?.id || tourOffered.current || !shouldShowTutorial()) return;
    const timer = window.setTimeout(() => { tourOffered.current = true; setShowTutorial(true); }, 900);
    return () => window.clearTimeout(timer);
  }, [setPiece?.id, setShowTutorial]);

  useEffect(() => {
    if (!boardReady || !setPiece) return;
    const markChanged = () => {
      boardRevisionRef.current++;
      dirtyRef.current = true;
      sync.changed = true;
      setSaveState('unsaved');
      if (pendingSaveTimerRef.current) clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = setTimeout(() => {
        pendingSaveTimerRef.current = null;
        void saveBoardDataRef.current();
      }, 2000);
    };
    resetStore();
    // Beim letzten Verlassen noch nicht gespeichert: mit dieser Zeichnung weiterarbeiten statt mit dem Serverstand.
    const unsaved = sync.unsaved;
    if (!unsaved) serverHas(setPiece);
    const store = useEditorStore.getState();
    store.loadBoardData((unsaved ?? setPiece.boardData) as Partial<BoardData> | null, setPiece.roles);
    setLoadedBoardId(setPiece.id);
    if (unsaved) markChanged();
    return useEditorStore.subscribe((next, previous) => {
      if (loadingServerBoard.current) return;
      if (
        next.variants === previous.variants && next.activeVariantId === previous.activeVariantId &&
        next.defaultVariantId === previous.defaultVariantId && next.requiredVariantIds === previous.requiredVariantIds &&
        next.annotations === previous.annotations && next.entities === previous.entities &&
        next.steps === previous.steps && next.stepPositions === previous.stepPositions &&
        next.entityStepPositions === previous.entityStepPositions
      ) return;
      markChanged();
    });
  }, [boardReady]);

  useEffect(() => {
    // On tab close a normal async mutation gets aborted; `keepalive` lets the
    // browser finish the PATCH after the page is gone.
    const flushOnUnload = (event: Event) => {
      if (pendingSaveTimerRef.current) {
        clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
      }
      if (!dirtyRef.current) return;
      const boardData = buildBoardDataPayload();
      const expectedVersion = sync.version;
      // Beim Schliessen verschickt der Browser höchstens 64 KiB. Und nach einem Fehler oder während eines Speicherns ist der Serverstand
      // unbekannt, der Server könnte ablehnen. In diesen Fällen normal speichern und so lange nachfragen.
      // Das iPhone fragt nicht nach und meldet nur «pagehide». Dort geht es nach einem Fehler trotzdem hinaus, ausser das richtige Konto fehlt.
      const unsure = event.type === 'beforeunload' ? sync.failed : sync.failed === 401;
      if (unsure || expectedVersion === undefined || JSON.stringify(boardData).length > 60_000) {
        event.preventDefault();
        void saveBoardDataRef.current(boardData);
        return;
      }
      dirtyRef.current = false;
      sync.version = undefined;
      const flush = updateSetPieceRequest(teamId, setPieceId, { boardData, expectedVersion }, { keepalive: true, ...timeLimit() });
      setUnsavedBoard(sync, boardData);
      // Bleibt die Seite doch offen, wartet das nächste Speichern auf dieses Ergebnis.
      sync.pending = flush.then(piece => {
        confirmSaved(boardData, piece);
        if (!dirtyRef.current) setSaveState('saved');
        return true;
      }, err => {
        sync.version = expectedVersion;
        dirtyRef.current = true;
        reportSaveError(err, boardData);
        return false;
      });
    };
    const saveOnTabSwitch = () => {
      if (document.visibilityState === 'hidden') {
        // Am Handy ist der Wechsel in eine andere App oft das letzte Signal: nicht auf die Pause nach dem Strich warten.
        if (!pendingSaveTimerRef.current) return;
        clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
        void saveBoardDataRef.current();
      } else {
        // Zum Beispiel nach dem Anmelden in einem anderen Tab, oder wenn das Handy die Verbindung im Hintergrund getrennt hat.
        void sync.pending.then(() => { if (sync.failed && dirtyRef.current) void saveBoardDataRef.current(); });
      }
    };
    mounted.current = true;
    window.addEventListener('beforeunload', flushOnUnload);
    window.addEventListener('pagehide', flushOnUnload);
    document.addEventListener('visibilitychange', saveOnTabSwitch);
    return () => {
      window.removeEventListener('beforeunload', flushOnUnload);
      window.removeEventListener('pagehide', flushOnUnload);
      document.removeEventListener('visibilitychange', saveOnTabSwitch);
      if (pendingSaveTimerRef.current) {
        clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
      }
      if (dirtyRef.current) {
        saveBoardDataRef.current();
      }
      mounted.current = false;
      resetStore();
    };
  }, [teamId, setPieceId]);

  // Keep the board at true FIFA proportions and letterbox it inside the
  // container. Re-runs once the set piece has loaded — the container only
  // exists then, so an empty dependency list would never attach the observer.
  const category = setPiece?.category ?? '';
  const isThrowIn = category.includes('throw');
  const cameraMode = cameraChoice?.pieceId === setPieceId ? cameraChoice.mode : 'zone';
  const cameraRevision = cameraChoice?.pieceId === setPieceId ? cameraChoice.revision : 0;
  const chooseCamera = (mode: 'zone' | 'full') => setCameraChoice({ pieceId: setPieceId, mode, revision: cameraRevision + 1 });
  const cameraBusy = pointerOnPitch || animationState.playing || drawingPoints.length > 0;

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const halfView = category.includes('corner') || category.includes('free_kick');
    const ratio = halfView
      ? FIFA_PITCH.fieldWidth / (FIFA_PITCH.fieldLength / 2)
      : FIFA_PITCH.fieldWidth / FIFA_PITCH.fieldLength;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: cw, height: ch } = entry.contentRect;
        if (cw <= 0 || ch <= 0) continue;
        let width = cw;
        let height = isThrowIn ? ch : cw / ratio;
        if (height > ch) {
          height = ch;
          width = ch * ratio;
        }
        width = Math.floor(width);
        height = Math.floor(height);
        setMeasuredCanvasSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [setPiece?.id, category, isThrowIn]);

  useLayoutEffect(() => {
    if (isThrowIn && (cameraBusy || loadedBoardId !== setPieceId)) return;
    const { width, height } = measuredCanvasSize;
    setCanvasSize(previous => previous.width === width && previous.height === height ? previous : measuredCanvasSize);
    if (!isThrowIn) {
      appliedCamera.current = '';
      return;
    }
    const key = `${setPieceId}:${activeVariantId}:${cameraMode}:${cameraRevision}:${cameraMode === 'zone' && mirrored}:${width}:${height}`;
    if (appliedCamera.current === key) return;
    appliedCamera.current = key;
    if (cameraMode === 'full') {
      setEditorView({ scale: 1, x: 0, y: 0 });
      return;
    }
    const state = useEditorStore.getState();
    const phaseId = state.steps[state.animation.activeStepIndex]?.id;
    const ball = state.entities.find(entity => entity.type === 'ball');
    const positions = state.stepPositions[phaseId];
    const rolePoints = setPiece?.roles.flatMap(role => {
      const point = positions?.[role.id] ?? role.startPosition;
      return typeof point?.x === 'number' && typeof point.y === 'number' ? [{ x: point.x, y: point.y }] : [];
    }) ?? [];
    const roleNearTouchline = rolePoints.reduce<Point | undefined>((closest, point) =>
      !closest || Math.min(point.x, 100 - point.x) < Math.min(closest.x, 100 - closest.x) ? point : closest, undefined);
    const focus = ball ? state.entityStepPositions[phaseId]?.[ball.id] ?? ball.position : roleNearTouchline;
    setEditorView(getThrowInView(width, height, focus));
  }, [activeVariantId, cameraBusy, cameraMode, cameraRevision, mirrored, isThrowIn, loadedBoardId, measuredCanvasSize, setEditorView, setPieceId, setPiece?.roles]);

  const serverHas = (piece: SetPiece) => {
    sync.version = piece.versionNumber;
    sync.known = [piece.boardData as Partial<BoardData> | null];
  };

  const confirmSaved = (boardData: BoardData, piece: SetPiece) => {
    serverHas(piece);
    if (sync.unsaved === boardData) setUnsavedBoard(sync, undefined);
    if (!sync.failed) return;
    sync.failed = false;
    toast({ title: 'Änderungen gespeichert' });
  };

  const showSavedPieceEverywhere = async (piece: SetPiece) => {
    // Ein Abruf von vor dem Speichern dürfte einen gerade wieder geöffneten Editor nicht mehr füllen.
    if (!mounted.current) await queryClient.cancelQueries({ queryKey: pieceKey });
    queryClient.setQueryData<SetPieceDetail>(pieceKey, old => old && { ...old, boardData: piece.boardData, versionNumber: piece.versionNumber });
    void queryClient.invalidateQueries({ queryKey: getListSetPiecesQueryKey(teamId) });
  };

  const reportSaveError = (err: unknown, boardData: BoardData) => {
    const status = (err as { status?: number } | null)?.status;
    // Ohne klare Ablehnung kann der Server trotzdem gespeichert haben.
    if (!status || status < 400 || status >= 500) sync.known.push(boardData);
    sync.failed = status || true;
    setSaveState('error');
    if (!mounted.current) {
      if (status === 404) { setUnsavedBoard(sync, undefined); return; }
      toast({
        title: 'Letzte Änderungen noch nicht gespeichert',
        description: 'Öffne den Standard nochmals. Deine Zeichnung ist noch da, solange du die Seite nicht schliesst.',
        variant: 'destructive', duration: Infinity,
      });
    } else if (status === 409) {
      if (pendingSaveTimerRef.current) clearTimeout(pendingSaveTimerRef.current);
      setConflict(true);
    } else if (status === 401) {
      toast({
        title: 'Bitte neu anmelden',
        description: 'Deine Änderungen sind noch nicht gespeichert. Melde dich in einem neuen Tab mit demselben Konto an und komm hierher zurück.',
        variant: 'destructive', duration: Infinity,
        action: (
          <ToastAction altText="Anmeldung in neuem Tab öffnen" onClick={() => window.open(`${import.meta.env.BASE_URL}login`, '_blank', 'noopener')}>
            Anmelden
          </ToastAction>
        ),
      });
    } else {
      toast({
        title: 'Noch nicht gespeichert',
        description: 'Deine Zeichnung ist noch hier. Prüfe die Verbindung und zeichne weiter, dann versuchen wir es erneut.',
        variant: 'destructive', duration: 10_000,
      });
    }
  };

  const saveBoardData = (boardData: BoardData = buildBoardDataPayload()) => {
    // Nach dem Verlassen gehört der gemeinsame Store schon dem nächsten Standard.
    if (!mounted.current) return Promise.resolve(false);
    const revision = boardRevisionRef.current;
    setUnsavedBoard(sync, boardData);
    const save = sync.pending.then(async () => {
      const expectedVersion = sync.version;
      sync.version = undefined;
      setSaveState('saving');
      try {
        const write = (version?: number, outcomes = boardData.outcomes) => updateSetPiece.mutateAsync({ teamId, setPieceId, data: { boardData: { ...boardData, outcomes }, expectedVersion: version } });
        const piece = await write(expectedVersion).catch(async err => {
          if (err.status !== 409) throw err;
          // Keine fremde Zeichnung: Unsere Antwort ging verloren, oder anderswo kam nur ein Resultat dazu oder eine andere Variante wurde geöffnet.
          const latest = await getSetPiece(teamId, setPieceId, timeLimit());
          const theirs = latest.boardData as Partial<BoardData> | null;
          if (!sync.known.some(board => isSameBoard(board, theirs))) throw err;
          return write(latest.versionNumber, theirs?.outcomes);
        });
        confirmSaved(boardData, piece);
        await showSavedPieceEverywhere(piece);
        if (boardRevisionRef.current === revision) dirtyRef.current = false;
        setSaveState(dirtyRef.current ? 'unsaved' : 'saved');
        return true;
      } catch (err) {
        sync.version = expectedVersion;
        reportSaveError(err, boardData);
        return false;
      }
    });
    sync.pending = save;
    return save;
  };

  const saveBoardDataRef = useRef(saveBoardData);
  saveBoardDataRef.current = saveBoardData;

  const trackMetadataWrite = <T,>(promise: Promise<T>) => {
    pendingMetadataWrites.current.add(promise);
    const done = () => { pendingMetadataWrites.current.delete(promise); };
    void promise.then(done, done);
    return promise;
  };

  // Same flush as publishing: the template must contain what is on screen.
  const flushBoardForTemplate = async () => {
    await Promise.all(pendingMetadataWrites.current);
    if (pendingSaveTimerRef.current) {
      clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = null;
    }
    return saveBoardData(buildBoardDataPayload());
  };

  const prepareVariantImport = async () => {
    await Promise.all(pendingMetadataWrites.current);
    if (pendingSaveTimerRef.current) {
      clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = null;
    }
    await sync.pending;
    if (dirtyRef.current && !await saveBoardData()) {
      throw new Error('Die Editor-Änderungen konnten nicht gespeichert werden. Versuche es erneut.');
    }
    const latest = (await refetch()).data;
    if (!latest || latest.id !== setPieceId) throw new Error('Der aktuelle Standard konnte nicht geladen werden.');
    return latest.versionNumber;
  };

  const showServerBoard = (piece: SetPieceDetail, board: Partial<BoardData> | null) => {
    if (!mounted.current) return;
    if (pendingSaveTimerRef.current) {
      clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = null;
    }
    loadingServerBoard.current = true;
    try {
      useEditorStore.getState().loadBoardData(board, piece.roles);
    } finally {
      loadingServerBoard.current = false;
    }
    serverHas(piece);
    sync.failed = false;
    sync.changed = false;
    setUnsavedBoard(sync, undefined);
    dirtyRef.current = false;
    setSaveState('saved');
    setActiveRoleId(null);
  };

  const resolveConflict = async (keepMine: boolean) => {
    setResolvingConflict(true);
    try {
      await sync.pending;
      const latest = (await refetch({ throwOnError: true })).data;
      if (!latest) throw new Error();
      if (keepMine) serverHas(latest);
      else showServerBoard(latest, latest.boardData as Partial<BoardData> | null);
      setConflict(false);
      if (keepMine) await saveBoardData();
    } catch {
      toast({ title: 'Die andere Version ist gerade nicht erreichbar', description: 'Prüfe die Verbindung und versuche es erneut.', variant: 'destructive' });
    } finally {
      setResolvingConflict(false);
    }
  };

  // Browser-Zurück lässt sich nicht aufhalten; dort bleibt die Zeichnung in boardSync.
  const askBeforeLeaving = (event: React.MouseEvent) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!link || link.target === '_blank' || event.ctrlKey || event.metaKey || !sync.failed || !dirtyRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    void confirm({
      title: 'Ohne Speichern verlassen?',
      description: 'Deine letzten Änderungen sind noch nicht gespeichert und können verloren gehen.',
      confirmText: 'Verlassen',
      cancelText: 'Im Editor bleiben',
      destructive: true,
    }).then(leave => { if (leave) navigate(`~${link.getAttribute('href')}`); });
  };

  const showImportedVariant = async ({ variantId }: AiDraftResult) => {
    try {
      const latest = (await refetch({ throwOnError: true })).data;
      const board = latest?.boardData as Partial<BoardData> | null | undefined;
      if (!latest || !board || !variantId || !board.variants?.some(variant => variant.id === variantId)) throw new Error();
      showServerBoard(latest, { ...board, activeVariantId: variantId });
      toast({ title: 'Variante als Entwurf hinzugefügt', description: 'Die Variante ist im Editor ausgewählt.' });
      requestAnimationFrame(() => variantPanelRef.current?.querySelector<HTMLButtonElement>('button[data-variant-id][aria-pressed="true"]')?.focus());
    } catch {
      toast({ title: 'Variante gespeichert', description: 'Aktualisiere die Seite, um die neue Variante im Editor zu sehen.' });
    }
  };

  const handlePublish = async () => {
    if (!setPiece || publishingRef.current) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    publishingRef.current = true;
    setPublishing(true);
    try {
      await Promise.all(pendingMetadataWrites.current);
      if (pendingSaveTimerRef.current) {
        clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
      }
      const boardData = buildBoardDataPayload();
      if (!await saveBoardData(boardData)) return;
      await updateStatus.mutateAsync({
        teamId, setPieceId,
        data: {
          status: setPiece.status === 'active_matchday' ? 'active_matchday' : 'ready',
          requiredVariantIds: boardData.requiredVariantIds,
        },
      });
      await refetch();
      setMobileMenuOpen(false);
      toast({ title: 'Varianten für Spieler veröffentlicht' });
    } catch (err) {
      showActionError('publish the variants', err);
    } finally {
      publishingRef.current = false;
      setPublishing(false);
    }
  };

  const handleRoleDragEnd = useCallback((roleId: string, pos: Point) => {
    if (publishingRef.current) return;
    const state = useEditorStore.getState();
    const stepId = state.steps[state.animation.activeStepIndex]?.id;
    if (!stepId) return;
    state.setStepRolePosition(stepId, roleId, pos);
    commitDrag();
  }, [commitDrag]);

  const handleUndo = storeUndo;
  const handleRedo = storeRedo;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (publishingRef.current || editorKeyboardBlocked(e) || e.altKey) return;
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); }
      if ((e.metaKey || e.ctrlKey) && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); handleRedo(); }
      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen(true);
        setHelpOpen(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleUndo, handleRedo]);

  const handlePitchClick = async (pos: { x: number; y: number }) => {
    if (activeTool === 'team_player') {
      setPendingPos(pos);
      setNewRoleName('');
      setRoleFormOpen(true);
    } else if (activeTool === 'select' && activeRoleId) {
      // Clicking an empty area of the pitch in select mode only clears the
      // current selection. Markers are repositioned exclusively via drag.
      setActiveRoleId(null);
    }
  };

  const handleLabelPrompt = (pos: Point) => {
    setLabelPos(pos);
    setLabelText('');
    setLabelFormOpen(true);
  };

  const handleCreateLabel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!labelText || !labelPos) return;
    addAnnotation({
      id: crypto.randomUUID(),
      type: 'label',
      points: [labelPos],
      color: strokeColor,
      strokeWidth,
      dashed: false,
      arrowhead: false,
      label: labelText,
      layerOrder: annotations.length,
    });
    setLabelFormOpen(false);
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName) return;
    setSaveState('saving');
    try {
      const position = pendingPos || { x: 50, y: 50 };
      const res = await trackMetadataWrite(createRole.mutateAsync({ teamId, setPieceId, data: { name: newRoleName, startPosition: position } }));
      setRoleFormOpen(false);
      setPendingPos(null);
      setActiveRoleId(res.id);
      setActiveTool('select');
      await refetch();
      setSaveState(dirtyRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      showActionError('add the role', err);
    }
  };

  const assignPlayer = async (roleId: string, playerId: string) => {
    setSaveState('saving');
    try {
      if (playerId) {
        await trackMetadataWrite(upsertAssignment.mutateAsync({ teamId, setPieceId, data: { roleId, playerId } }));
      } else {
        await trackMetadataWrite(deleteAssignment.mutateAsync({ teamId, setPieceId, roleId }));
      }
      await refetch();
      setSaveState(dirtyRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      showActionError('assign the player', err);
    }
  };

  const assignBackupPlayer = async (roleId: string, backupPlayerId: string) => {
    const assignment = setPiece?.assignments?.find((a: RoleAssignment) => a.roleId === roleId);
    if (!assignment) return;
    setSaveState('saving');
    try {
      await trackMetadataWrite(upsertAssignment.mutateAsync({
        teamId, setPieceId,
        data: { roleId, playerId: assignment.playerId, backupPlayerId: backupPlayerId || null },
      }));
      await refetch();
      setSaveState(dirtyRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      showActionError('assign the backup player', err);
    }
  };

  const handleDeleteRole = async (roleId: string) => {
    const ok = await confirm({
      title: t('Delete this role?'),
      description: t('This will remove the role and its assignment from this set piece.'),
      confirmText: t('Delete'),
      destructive: true,
    });
    if (!ok) return;
    setSaveState('saving');
    try {
      await trackMetadataWrite(deleteRole.mutateAsync({ teamId, setPieceId, roleId }));
      if (activeRoleId === roleId) setActiveRoleId(null);
      await refetch();
      setSaveState(dirtyRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      setSaveState('error');
      const msg = (err as { response?: { data?: { error?: string } }; message?: string })?.response?.data?.error
        ?? (err as { message?: string })?.message
        ?? 'Could not delete role.';
      toast({ title: 'Delete failed', description: msg, variant: 'destructive' });
    }
  };

  const handleDuplicateRole = async (roleId: string) => {
    const sourceRole = editorRoles.find(r => r.id === roleId);
    if (!sourceRole) return;
    setSaveState('saving');
    try {
      const state = useEditorStore.getState();
      const start = state.stepPositions[state.steps[0]?.id]?.[roleId] ?? sourceRole.startPosition;
      const srcX = start?.x ?? 50;
      const srcY = start?.y ?? 50;
      const offsetX = Math.min(srcX + 3, 98);
      const offsetY = Math.min(srcY + 3, 98);
      const res = await trackMetadataWrite(createRole.mutateAsync({
        teamId, setPieceId,
        data: { name: `${sourceRole.name} (Kopie)`, startPosition: { x: offsetX, y: offsetY } },
      }));
      setActiveRoleId(res.id);
      setActiveTool('select');
      await refetch();
      setSaveState(dirtyRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      showActionError('duplicate the role', err);
    }
  };

  const handleUpdateRoleField = (roleId: string, field: string, value: string) => {
    if (field === 'description' || field === 'coachingPoint') {
      useEditorStore.getState().setVariantRoleTask(roleId, { [field]: value });
    }
  };

  const handleRenameRole = async (roleId: string, newName: string) => {
    setSaveState('saving');
    try {
      await trackMetadataWrite(updateRole.mutateAsync({ teamId, setPieceId, roleId, data: { name: newName } }));
      await refetch();
      setSaveState(dirtyRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      showActionError('rename the role', err);
    }
  };

  const handleExportPDF = async (mode: 'full' | 'roles') => {
    if (!setPiece || exportingPDF || pdfLocked()) return;
    if (setPiece.assignments?.length && !players) {
      toast({ title: 'Spielerliste noch nicht verfügbar', description: 'Bitte versuche es erneut.', variant: 'destructive' });
      return;
    }
    setExportingPDF(true);
    try {
      const [{ default: jsPDF }, { drawRoleAssignments }] = await Promise.all([
        import('jspdf'),
        import('@/utils/roleAssignmentsPdf'),
      ]);
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
      const title = setPiece.title || 'Standard';
      const playerLabel = (id?: string | null) => {
        const player = id ? players?.find(p => p.id === id) : undefined;
        if (!player) return 'Offen';
        const number = player.shirtNumber == null ? '' : `#${player.shirtNumber} `;
        return `${number}${player.firstName} ${player.lastName}`;
      };
      const rows = editorRoles.map(role => {
        const assignment = setPiece.assignments?.find(entry => entry.roleId === role.id);
        return { role: role.name, player: playerLabel(assignment?.playerId), backup: playerLabel(assignment?.backupPlayerId) };
      });

      if (mode === 'full') {
        const [{ renderSetPieceSteps }, { addPrintPhase }] = await Promise.all([
          import('@/utils/offscreenPitchRenderer'),
          import('@/utils/printPhase'),
        ]);

        const stepImages = renderSetPieceSteps({
          boardData: buildBoardDataPayload(),
          variantId: activeVariantId,
          roles: editorRoles,
          assignments: setPiece.assignments,
          players,
          category: setPiece.category,
        });

        // Landscape A4: 297mm x 210mm.
        const PW = 297;
        const PH = 210;
        const MARGIN = 14;
        const FOOTER_H = 12;

        const brandGreen: [number, number, number] = [16, 185, 129];
        const inkDark: [number, number, number] = [30, 30, 30];

        const addPageBg = () => {
          pdf.setFillColor(255, 255, 255);
          pdf.rect(0, 0, PW, PH, 'F');
        };

        // ─── HEADER BAND (first page) ──────────────────────────────────────
        addPageBg();

        pdf.setFillColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.rect(0, 0, PW, 3, 'F');

        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
        pdf.setFontSize(10);
        pdf.text('SETPIECE by PerformIQ', PW / 2, 16, { align: 'center' });

        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(inkDark[0], inkDark[1], inkDark[2]);
        pdf.setFontSize(26);
        pdf.text(title, PW / 2, 30, { align: 'center', maxWidth: PW - 2 * MARGIN });

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(11);
        pdf.setTextColor(120, 120, 120);
        pdf.text(activeVariant.name, PW / 2, 38, { align: 'center', maxWidth: PW - 2 * MARGIN });

        pdf.setDrawColor(220, 230, 220);
        pdf.setLineWidth(0.3);
        pdf.line(MARGIN, 44, PW - MARGIN, 44);

        // ─── DIAGRAM PAGES (one landscape page per step) ───────────────────
        // The first step shares the header page; subsequent steps get their own page.
        for (let i = 0; i < stepImages.length; i++) {
          const step = stepImages[i];
          let topPad: number;

          if (i === 0) {
            // Below the header band on the first page.
            topPad = 50;
          } else {
            pdf.addPage();
            addPageBg();
            topPad = 22;
          }

          // Step label above the diagram.
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(16);
          pdf.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
          pdf.text(step.stepLabel, PW / 2, topPad, { align: 'center' });

          const imgTop = topPad + 5;
          const availW = PW - MARGIN * 2;
          const availH = PH - imgTop - FOOTER_H - 4;
          const aspect = step.aspect || (800 / 560);
          let imgW = availW;
          let imgH = imgW / aspect;
          if (imgH > availH) {
            imgH = availH;
            imgW = imgH * aspect;
          }
          const imgX = (PW - imgW) / 2;
          addPrintPhase(pdf, step, imgX, imgTop, imgW, imgH);
        }

        pdf.addPage();
      }

      drawRoleAssignments(pdf, title, activeVariant.name, rows);
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const generatedStamp = new Date().toLocaleDateString('de-CH');
      for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
        pdf.setPage(page);
        pdf.setDrawColor(220, 230, 220);
        pdf.setLineWidth(0.3);
        pdf.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(95, 95, 95);
        pdf.text('SETPIECE by PerformIQ', 14, pageHeight - 5);
        pdf.text(generatedStamp, pageWidth - 14, pageHeight - 5, { align: 'right' });
      }

      pdf.save(mode === 'roles' ? `${title} – Rollenvergabe.pdf` : `${title}.pdf`);
      toast({ title: 'PDF heruntergeladen' });
    } catch (err) {
      console.error('PDF export error:', err);
      toast({ title: 'PDF konnte nicht erstellt werden', description: 'Bitte versuche es erneut.', variant: 'destructive' });
    } finally {
      setExportingPDF(false);
    }
  };

  const handleExportVideo = async () => {
    const stage = canvasHandleRef.current?.getStage();
    if (!stage || exportingVideo) return;
    setExportingVideo(true);
    try {
      const res = await recordBoardVideo(stage);
      const how = await shareOrDownloadVideo(res, setPiece?.title || 'Set Piece');
      toast({
        title: how === 'shared' ? t('Video shared') : t('Video downloaded'),
        description: how === 'downloaded'
          ? t('Attach it to your team chat (e.g. WhatsApp) to share the routine.')
          : undefined,
      });
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? t('Could not record the video.');
      toast({ title: t('Video export failed'), description: msg, variant: 'destructive' });
    } finally {
      setExportingVideo(false);
    }
  };

  const handleTitleSave = async () => {
    if (!titleDraft.trim() || titleDraft === setPiece?.title) {
      setEditingTitle(false);
      return;
    }
    setSaveState('saving');
    try {
      await trackMetadataWrite(updateSetPiece.mutateAsync({ teamId, setPieceId, data: { title: titleDraft.trim() } }));
      await refetch();
      setSaveState(dirtyRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      showActionError('rename the set piece', err);
    }
    setEditingTitle(false);
  };

  const handleRoleClick = useCallback((id: string) => {
    const state = useEditorStore.getState();
    const roleAlreadySelected = id === activeRoleId && !state.selectedAnnotationId && !state.selectedEntityId;
    const newId = roleAlreadySelected ? null : id;
    state.setSelectedAnnotationId(null);
    state.setSelectedEntityId(null);
    setActiveRoleId(newId);
  }, [activeRoleId]);

  if (isLoading || (setPiece && !boardReady)) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground text-sm">{t('Loading Tactical Board...')}</p>
        </div>
      </div>
    );
  }
  if (!setPiece) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
        <p className="text-muted-foreground">{t('Set piece not found.')}</p>
      </div>
    );
  }

  const inspectorPanel = (
    <InspectorPanel
      key={activeVariantId}
      teamId={teamId}
      setPieceId={setPieceId}
      roles={editorRoles}
      assignments={setPiece.assignments || []}
      players={players}
      activeRoleId={activeRoleId}
      onRoleClick={handleRoleClick}
      onAssignPlayer={assignPlayer}
      onAssignBackup={assignBackupPlayer}
      onDeleteRole={handleDeleteRole}
      onDuplicateRole={handleDuplicateRole}
      onRenameRole={handleRenameRole}
      onUpdateRoleField={handleUpdateRoleField}
      onAddRole={() => { setPendingPos(null); setNewRoleName(''); setRoleFormOpen(true); if (isMobile) setMobileInspectorOpen(false); }}
      forceVisible
    />
  );

  const cameraControls = isThrowIn && (
    <div role="group" aria-label="Spielfeldansicht" className="flex shrink-0 items-center gap-1 border-b border-border bg-card px-2">
      {(['zone', 'full'] as const).map(mode => (
        <button key={mode} type="button" aria-pressed={cameraMode === mode} disabled={cameraBusy || presentationMode}
          onClick={() => chooseCamera(mode)}
          className="min-h-11 whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-muted-foreground hover:bg-secondary aria-pressed:bg-primary/15 aria-pressed:text-primary disabled:opacity-50 sm:px-3">
          {mode === 'zone' ? 'Einwurfzone' : 'Ganzes Feld'}
        </button>
      ))}
      <div className="ml-auto flex shrink-0 items-center">
        {([
          { label: t('Zoom out'), Icon: ZoomOut, scale: editorView.scale / 1.25, atLimit: editorView.scale <= 1 },
          { label: t('Zoom in'), Icon: ZoomIn, scale: editorView.scale * 1.25, atLimit: editorView.scale >= 4 },
        ]).map(({ label, Icon, scale, atLimit }) => (
          <button key={label} type="button" aria-label={label} title={label}
            onClick={() => zoomTo(scale)} disabled={cameraBusy || presentationMode || atLimit}
            className="flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30">
            <Icon className="size-4" aria-hidden="true" />
          </button>
        ))}
      </div>
      {isDesktop && (
        <button type="button" onClick={() => setPresentationMode(true)}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-foreground hover:bg-secondary">
          <Presentation className="size-4" aria-hidden="true" /> Vorschau
        </button>
      )}
    </div>
  );

  return (
    <div className="bg-background text-foreground flex h-dvh min-h-0 flex-col overflow-hidden" onClickCapture={askBeforeLeaving}>
      {/* ─── HEADER ─── */}
      <header
        data-tutorial="header"
        className={cn(
          "border-b border-white/[0.06] bg-card/80 backdrop-blur-xl flex items-center justify-between shrink-0 z-10",
          isMobile ? "h-11 px-2" : "h-12 px-3 md:px-4"
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Link href={`/teams/${teamId}/templates`}>
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-white rounded-full h-8 w-8 shrink-0">
              <ArrowLeft className="h-4 w-4" /><span className="sr-only">Zurück zum Playbook</span>
            </Button>
          </Link>
          <div className="h-5 w-px bg-border shrink-0" />
          <div className="min-w-0 overflow-hidden">
            {editingTitle ? (
              <input
                autoFocus
                value={titleDraft}
                onChange={e => setTitleDraft(e.target.value)}
                onBlur={handleTitleSave}
                onKeyDown={e => { if (e.key === 'Enter') handleTitleSave(); if (e.key === 'Escape') setEditingTitle(false); }}
                className={cn(
                  "bg-transparent border-b border-primary text-white font-display font-bold outline-none px-0",
                  isMobile ? "text-xs max-w-[120px]" : "text-sm max-w-[200px]"
                )}
              />
            ) : (
              <h1
                className={cn(
                  "font-display font-bold leading-none text-white cursor-pointer hover:text-primary transition-colors truncate",
                  isMobile ? "text-xs max-w-[120px]" : "text-sm max-w-[200px]"
                )}
                tabIndex={0}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setTitleDraft(setPiece.title);
                    setEditingTitle(true);
                  }
                }}
                onClick={() => { setTitleDraft(setPiece.title); setEditingTitle(true); }}
                title="Standard umbenennen"
              >
                {setPiece.title}
              </h1>
            )}
            {!isMobile && (
              <p className="truncate text-[9px] text-muted-foreground uppercase tracking-wider font-semibold">{categoryLabel(setPiece.category)}</p>
            )}
          </div>
        </div>

        {inlineCamera && cameraControls}
        <div className="flex shrink-0 items-center gap-1">
          {/* Save state badge */}
          <div className={cn(
            "flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide transition-colors border",
            saveState === 'saved' && "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
            saveState === 'saving' && "bg-blue-500/10 text-blue-400 border-blue-500/20",
            saveState === 'error' && "bg-red-500/10 text-red-400 border-red-500/20",
          )}>
            {saveState === 'saved' && <Cloud className="h-3 w-3" />}
            {saveState === 'saving' && <Loader2 className="h-3 w-3 animate-spin" />}
            {saveState === 'unsaved' && <CloudOff className="h-3 w-3" />}
            {saveState === 'error' && <CloudOff className="h-3 w-3" />}
            {!isMobile && (
              <span>
                {saveState === 'saved' && t('Saved')}
                {saveState === 'saving' && t('Saving…')}
                {saveState === 'unsaved' && t('Unsaved')}
                {saveState === 'error' && t('Error')}
              </span>
            )}
          </div>

          {/* Desktop/Tablet: full header controls */}
          {!isMobile && (
            <>
              <div className="flex items-center bg-secondary/50 rounded-lg border border-border p-0.5 gap-0.5">
                {THEME_OPTIONS.map(opt => (
                  <button
                    key={opt.value}
                    onClick={() => setPitchTheme(opt.value)}
                    title={`Spielfeld ${opt.label.toLowerCase()}`} aria-pressed={pitchTheme === opt.value}
                    className={cn(
                      "w-7 h-6 rounded-md flex items-center justify-center transition-all",
                      pitchTheme === opt.value
                        ? "bg-primary/20 text-primary shadow-sm"
                        : "text-muted-foreground hover:text-white"
                    )}
                  >
                    <opt.icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>

              <div className="w-px h-5 bg-border" />

              <button
                onClick={() => setShowLegend(!showLegend)}
                title="Legende ein- oder ausblenden"
                aria-label="Legende ein- oder ausblenden"
                aria-pressed={showLegend}
                className={cn(
                  "w-7 h-7 rounded flex items-center justify-center transition-colors",
                  showLegend ? "text-primary" : "text-muted-foreground hover:text-white"
                )}
              >
                <Info className="w-3.5 h-3.5" />
              </button>

              <div className="relative">
                <button
                  onClick={() => setHelpOpen(!helpOpen)}
                  title="Hilfe und Tastaturkürzel (?)"
                  aria-label="Hilfe und Tastaturkürzel"
                  className="w-7 h-7 rounded flex items-center justify-center text-muted-foreground hover:text-white transition-colors"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
                {helpOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setHelpOpen(false)} />
                    <div className="absolute right-0 top-full mt-1 w-48 bg-card border border-border rounded-xl shadow-xl z-50 py-1.5">
                      <button
                        onClick={() => { setShortcutsOpen(true); setHelpOpen(false); }}
                        className="w-full text-left px-3 py-2.5 text-xs text-foreground hover:bg-secondary transition-colors"
                      >
                        Tastaturkürzel <kbd className="float-right">?</kbd>
                      </button>
                      <button
                        onClick={() => {
                          resetTutorial();
                          setShowTutorial(true);
                          setHelpOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors"
                      >
                        Einführung nochmals zeigen
                      </button>
                      <button
                        onClick={() => {
                          setShowTips(!showTips);
                          if (!showTips) resetAllTips();
                          setHelpOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors"
                      >
                        {showTips ? 'Bedienhinweise ausblenden' : 'Bedienhinweise anzeigen'}
                      </button>
                      <button
                        onClick={() => { setShowLegend(!showLegend); setHelpOpen(false); }}
                        className="w-full text-left px-3 py-2 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors"
                      >
                        {showLegend ? t('Hide Legend') : t('Show Legend')}
                      </button>
                      {supportsHaptics && (
                        <button type="button" onClick={toggleHaptics} aria-pressed={hapticsEnabled}
                          className="min-h-11 w-full px-3 text-left text-xs hover:bg-secondary aria-pressed:text-primary">
                          Haptik
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="w-px h-5 bg-border" />

              <StatusBadge status={setPiece.status} />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" className="text-[10px] h-6 border-border px-2" title="Drucken" disabled={exportingPDF}>
                    {exportingPDF ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <FileDown className="w-3 h-3 mr-1" />}
                    <span className="max-xl:sr-only">{exportingPDF ? 'PDF wird erstellt …' : 'Drucken'}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => void handleExportPDF('full')}>Standard · A4</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void handleExportPDF('roles')}>Rollenvergabe · A4</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {videoExportSupported() && (
                <Button size="sm" variant="outline" className="text-[10px] h-6 border-border px-2" onClick={handleExportVideo} disabled={exportingVideo} title="Animation als Video aufnehmen und teilen">
                  {exportingVideo ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Clapperboard className="w-3 h-3 mr-1" />}
                  <span className="max-xl:sr-only">{exportingVideo ? t('Recording…') : 'Video'}</span>
                </Button>
              )}

              {adminStatus?.isPlatformAdmin && (
                <Button size="sm" variant="outline" className="text-[10px] h-6 border-primary/40 text-primary px-2" onClick={() => setTemplateOpen(true)}>
                  <LayoutTemplate className="w-3 h-3 mr-1" /> Vorlage
                </Button>
              )}

              <Button size="sm" variant="outline" className="text-[10px] h-6 border-border px-2" title="Videoszenen" onClick={() => setClipsOpen(true)}>
                <Film className="w-3 h-3 mr-1" /><span className="max-xl:sr-only">{t('Video clips')}{setPiece.media?.length ? ` (${setPiece.media.length})` : ''}</span>
              </Button>

              <Link href={`/teams/${teamId}/ghost/${setPieceId}`}>
                <Button title="Ghost-Ansicht" size="sm" variant="outline" className="text-[10px] h-6 border-border px-2">
                  <Ghost className="w-3 h-3 mr-1" /><span className="max-xl:sr-only">Ghost-Ansicht</span>
                </Button>
              </Link>

              {setPiece.status !== 'archived' && (
                <Button size="sm" data-tutorial="publish" className="text-[10px] h-6 px-2" onClick={handlePublish} disabled={publishing}>
                  <ShieldCheck className="w-3 h-3 mr-1" /> {publishing ? 'Wird veröffentlicht …' : 'Für Spieler veröffentlichen'}
                </Button>
              )}
            </>
          )}

          {/* Mobile: overflow menu */}
          {isMobile && (
            <>
              <div className="relative">
                <button
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  data-tutorial="menu"
                  aria-label="Weitere Editoraktionen"
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-white active:scale-95 transition-all"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {mobileMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMobileMenuOpen(false)} />
                    <div className="absolute right-0 top-full z-50 mt-1 max-h-[calc(100dvh-4rem)] w-52 overflow-y-auto rounded-2xl border border-border bg-card py-1.5 shadow-xl">
                      <div className="px-3 py-2 border-b border-border/50">
                        <StatusBadge status={setPiece.status} />
                      </div>

                      <div className="px-3 py-2 border-b border-border/50">
                        <p className="text-[9px] text-muted-foreground uppercase tracking-wider mb-1.5">Spielfeldfarbe</p>
                        <div className="flex gap-1">
                          {THEME_OPTIONS.map(opt => (
                            <button
                              key={opt.value}
                              onClick={() => setPitchTheme(opt.value)}
                              className={cn(
                                "flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1 text-[10px] font-medium transition-all",
                                pitchTheme === opt.value ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"
                              )}
                            >
                              <opt.icon className="w-3 h-3" />
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <button
                        onClick={() => { setShortcutsOpen(true); setMobileMenuOpen(false); }}
                        className="w-full text-left px-3 py-2.5 text-xs text-foreground hover:bg-secondary transition-colors flex items-center gap-2"
                      >
                        <HelpCircle className="w-4 h-4" /> Tastaturkürzel und Bedienung
                      </button>

                      <button
                        onClick={() => { setShowLegend(!showLegend); setMobileMenuOpen(false); }}
                        className="w-full text-left px-3 py-2.5 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors flex items-center gap-2"
                      >
                        <Info className="w-3.5 h-3.5" />
                        {showLegend ? t('Hide Legend') : t('Show Legend')}
                      </button>

                      <button
                        onClick={() => { void handleExportPDF('full'); setMobileMenuOpen(false); }}
                        disabled={exportingPDF}
                        className="w-full text-left px-3 py-2.5 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                      >
                        {exportingPDF ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                        {exportingPDF ? 'PDF wird erstellt …' : 'Standard drucken · A4'}
                      </button>

                      <button
                        onClick={() => { void handleExportPDF('roles'); setMobileMenuOpen(false); }}
                        disabled={exportingPDF}
                        className="w-full text-left px-3 py-2.5 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                      >
                        <FileDown className="w-3.5 h-3.5" /> Rollenvergabe drucken · A4
                      </button>

                      {videoExportSupported() && (
                        <button
                          onClick={() => { setMobileMenuOpen(false); handleExportVideo(); }}
                          disabled={exportingVideo}
                          className="w-full text-left px-3 py-2.5 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                        >
                          {exportingVideo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clapperboard className="w-3.5 h-3.5" />}
                          {exportingVideo ? t('Recording…') : t('Share Video')}
                        </button>
                      )}

                      {adminStatus?.isPlatformAdmin && (
                        <button
                          onClick={() => { setMobileMenuOpen(false); setTemplateOpen(true); }}
                          className="w-full text-left px-3 py-2.5 text-[11px] text-primary hover:bg-secondary transition-colors flex items-center gap-2"
                        >
                          <LayoutTemplate className="w-3.5 h-3.5" /> Als Vorlage speichern
                        </button>
                      )}

                      <button
                        onClick={() => { setMobileMenuOpen(false); setClipsOpen(true); }}
                        className="w-full text-left px-3 py-2.5 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors flex items-center gap-2"
                      >
                        <Film className="w-3.5 h-3.5" /> {t('Video clips')}
                      </button>

                      <Link href={`/teams/${teamId}/ghost/${setPieceId}`}>
                        <button
                          onClick={() => setMobileMenuOpen(false)}
                          className="w-full text-left px-3 py-2.5 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors flex items-center gap-2"
                        >
                          <Ghost className="w-3.5 h-3.5" />
                          {t('Ghost View')}
                        </button>
                      </Link>

                      {setPiece.status !== 'archived' && (
                        <button
                          onClick={handlePublish}
                          data-tutorial="publish"
                          disabled={publishing}
                          className="w-full text-left px-3 py-2.5 text-[11px] text-primary hover:bg-primary/10 transition-colors flex items-center gap-2 disabled:opacity-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {publishing ? 'Wird veröffentlicht …' : 'Für Spieler veröffentlichen'}
                        </button>
                      )}

                      <div className="h-px bg-border my-1" />

                      <button
                        onClick={() => {
                          resetTutorial();
                          setShowTutorial(true);
                          setMobileMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-2.5 text-[11px] text-muted-foreground hover:text-white hover:bg-secondary transition-colors flex items-center gap-2"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        {t('Tutorial')}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      <div ref={variantPanelRef} className="max-h-[35dvh] shrink-0 overflow-y-auto" inert={publishing} data-tutorial="variants">
        <VariantPanel
          variants={variants}
          category={category}
          roles={editorRoles.map(({ id, startPosition }) => ({
            id, startPosition: { x: startPosition?.x ?? undefined, y: startPosition?.y ?? undefined },
          }))}
          activeVariant={activeVariant}
          defaultVariantId={defaultVariantId}
          requiredVariantIds={requiredVariantIds}
          importAction={aiDraftCategory && aiDraftStatus?.enabled && (aiDraftStatus.photoEnabled || aiDraftStatus.textEnabled) ? (
            <AiDraftImport key={setPieceId} teamId={teamId} status={aiDraftStatus}
              variant={{ setPieceId, roles: setPiece.roles, category: aiDraftCategory, beforeSave: prepareVariantImport }}
              onSaved={showImportedVariant} trigger={
                <Button type="button" size="sm" variant="outline" className="min-h-10 px-3 text-xs">
                  <ScanLine className="mr-1 size-3.5" /> Variante mit KI importieren
                </Button>
              } />
          ) : undefined}
          onSelect={(id) => {
            if (id === activeVariantId) return;
            if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
            useEditorStore.getState().switchVariant(id);
            setActiveRoleId(null);
          }}
          onDuplicate={() => {
            if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
            useEditorStore.getState().duplicateVariant();
            setActiveRoleId(null);
          }}
          onUpdate={useEditorStore.getState().updateActiveVariant}
          onSetDefault={useEditorStore.getState().setDefaultVariant}
          onSetRequired={useEditorStore.getState().setVariantRequired}
          onDelete={async (id) => {
            const remove = await confirm({
              title: 'Variante entfernen?',
              description: 'Die Variante wird aus dem Entwurf entfernt. Du kannst sie mit Rückgängig wiederherstellen.',
              confirmText: 'Entfernen',
              destructive: true,
            });
            if (remove) {
              useEditorStore.getState().deleteVariant(id);
              setActiveRoleId(null);
            }
          }}
        />
      </div>

      {/* ─── MAIN BODY ─── */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row" inert={publishing}>
        {/* ─── PITCH AREA ─── */}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {!inlineCamera && cameraControls}
          <div className="relative flex min-h-0 flex-1">
          {isDesktop && (
            <div className={cn(
              'z-20 overflow-y-auto scrollbar-none',
              isThrowIn
                ? 'flex w-[72px] shrink-0 justify-center border-r border-border bg-background py-3'
                : 'absolute inset-y-3 left-3',
            )}>
              <EditorToolbar
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={canUndo}
                canRedo={canRedo}
                onMirror={handleMirror}
                showPreview={!isThrowIn}
              />
            </div>
          )}
          <main data-tutorial="pitch" className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            <div
              ref={canvasRef}
              className={cn("absolute inset-0 flex items-center justify-center", !isMobile && !isThrowIn && 'p-1')}
              data-pitch-container
              data-editor-camera={isThrowIn ? cameraMode : undefined}
              onPointerDownCapture={event => {
                pitchPointers.current.add(event.pointerId);
                setPointerOnPitch(true);
              }}
            >
              {!presentationMode && (
                <ErrorBoundary>
                  <EditorCanvas
                    ref={canvasHandleRef}
                    width={canvasSize.width}
                    height={canvasSize.height}
                    roles={editorRoles}
                    assignments={setPiece.assignments || []}
                    players={players}
                    activeRoleId={activeRoleId}
                    category={setPiece.category}
                    readOnly={publishing}
                    onRoleClick={handleRoleClick}
                    onRoleDragEnd={handleRoleDragEnd}
                    onPitchClick={handlePitchClick}
                    onLabelPrompt={handleLabelPrompt}
                    compact={isMobile}
                    hapticsEnabled={supportsHaptics && hapticsEnabled}
                    onSnapTargetChange={setSnapTarget}
                  />
                </ErrorBoundary>
              )}
              {setPiece.roles.length === 0 && entities.length === 0 && annotations.length === 0 && (
                <div className="absolute inset-x-0 top-0 flex items-start justify-center pointer-events-none z-10 p-3">
                  <div className={cn(
                    "bg-card/80 backdrop-blur-sm border border-border/50 rounded-2xl text-center",
                    isMobile ? "px-3 py-2 max-w-[200px]" : "px-4 py-2.5 max-w-[320px]"
                  )}>
                    <p className="text-sm font-display font-bold text-white mb-1">{t('Empty Board')}</p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      {isMobile
                        ? 'Wähle Spieler, Lauf oder Pass.'
                        : t('Use the toolbar to place players and draw movements. Start with the Team Player tool to add your first role.')
                      }
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div role="status" aria-live="polite" aria-atomic="true" data-editor-snap-status className="pointer-events-none absolute bottom-3 left-3 z-20">
              {snapTarget && (
                <span className="inline-block rounded-lg border border-primary/40 bg-card px-2.5 py-1.5 text-xs font-semibold text-primary">
                  Mit {snapTarget.kind === 'ball' ? 'Ball' : snapTarget.label || 'Spieler'} verknüpft
                </span>
              )}
            </div>
            <QuickLegend />
            {!isMobile && <ContextualTip />}

            <ContextualMiniBar canvasRef={canvasRef} pointToScreen={point => canvasHandleRef.current?.pointToScreen(point) ?? null} />

            {/* Zoom controls */}
            {!presentationMode && !isThrowIn && (
              <div className="absolute bottom-3 right-3 z-20 flex flex-col gap-0.5 rounded-xl bg-card/80 backdrop-blur-sm border border-white/[0.08] p-1">
                <button
                  aria-label={t('Zoom in')}
                  title="Vergrössern (Mausrad oder zwei Finger)"
                  onClick={() => zoomTo(editorView.scale * 1.25)}
                  disabled={editorView.scale >= 4}
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-muted-foreground hover:text-white hover:bg-secondary disabled:opacity-30 transition-colors"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                {editorView.scale > 1 && (
                  <button
                    aria-label={t('Reset zoom')}
                    title="Zoom zurücksetzen"
                    onClick={() => zoomTo(1)}
                    className="w-10 h-10 rounded-lg flex flex-col items-center justify-center text-primary hover:bg-secondary transition-colors"
                  >
                    <Maximize className="w-3.5 h-3.5" />
                    <span className="text-[9px] font-bold leading-tight">{Math.round(editorView.scale * 100)}%</span>
                  </button>
                )}
                <button
                  aria-label={t('Zoom out')}
                  title="Verkleinern"
                  onClick={() => zoomTo(editorView.scale / 1.25)}
                  disabled={editorView.scale <= 1}
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-muted-foreground hover:text-white hover:bg-secondary disabled:opacity-30 transition-colors"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
              </div>
            )}

            {['run_path', 'curved_run', 'pass_line', 'curved_cross'].includes(activeTool) && drawingPoints.length >= 2 && canvasHandleRef.current && (() => {
              const screenPos = canvasHandleRef.current?.getLastDrawingPointScreen();
              if (!screenPos) return null;
              const containerRect = canvasRef.current?.getBoundingClientRect();
              if (!containerRect) return null;
              const relX = screenPos.x - containerRect.left + 16;
              const relY = screenPos.y - containerRect.top - 16;
              return (
                <button
                  onClick={() => canvasHandleRef.current?.finishDrawing()}
                  className="absolute z-30 w-10 h-10 rounded-full bg-emerald-500 text-white shadow-lg flex items-center justify-center hover:bg-emerald-400 active:scale-90 transition-all"
                  style={{ left: relX, top: relY }}
                  title="Zeichnung abschliessen (Enter)"
                >
                  <Check className="w-4 h-4" />
                </button>
              );
            })()}
          </main>
          </div>

          {/* ─── BOTTOM BAR (step nav + controls) ─── */}
          <div data-tutorial="bottombar" className={cn(
            "shrink-0 z-20",
            isMobile ? "px-0 pb-0" : "px-3 pb-2"
          )}>
            <BottomBar
              mobile={isMobile}
              onUndo={handleUndo}
              canUndo={canUndo}
              onOpenInspector={() => setMobileInspectorOpen(true)}
              toolDrawer={isMobile ? (
                <MobileToolDrawer
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  canUndo={canUndo}
                  canRedo={canRedo}
                  onMirror={handleMirror}
                  hapticsEnabled={hapticsEnabled}
                  onToggleHaptics={supportsHaptics ? toggleHaptics : undefined}
                />
              ) : undefined}
            />
          </div>
        </div>

        {/* ─── DESKTOP INSPECTOR SIDEBAR ─── */}
        {isDesktop && !inspectorCollapsed && (
          <aside className="w-80 xl:w-[340px] shrink-0 border-l border-white/[0.06] bg-card/95 backdrop-blur-xl overflow-y-auto scrollbar-none">
            {inspectorPanel}
          </aside>
        )}

      </div>

      {/* ─── MOBILE INSPECTOR: Bottom sheet ─── */}
      {isMobile && (
        <Drawer open={mobileInspectorOpen} onOpenChange={setMobileInspectorOpen}>
          <DrawerContent className="bg-card border-white/[0.08] h-[85vh]">
            <DrawerTitle className="sr-only">Rollen und Spieler</DrawerTitle>
            <div className="flex-1 overflow-y-auto overscroll-contain pb-8">
              {inspectorPanel}
            </div>
          </DrawerContent>
        </Drawer>
      )}

      <TutorialOverlay
        open={showTutorial}
        mobile={isMobile}
        onClose={() => setShowTutorial(false)}
      />

      {adminStatus?.isPlatformAdmin && (
        <SaveAsTemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} teamId={teamId} setPieceId={setPieceId}
          title={setPiece.title} beforeSave={flushBoardForTemplate} />
      )}

      <AlertDialog open={conflict}>
        <AlertDialogContent onEscapeKeyDown={event => event.preventDefault()}>
          <AlertDialogHeader>
            <AlertDialogTitle>An anderer Stelle geändert</AlertDialogTitle>
            <AlertDialogDescription>
              Dieser Standard wurde inzwischen gespeichert, zum Beispiel auf einem anderen Gerät oder von deinem Co-Trainer.
              Welche Version soll gelten? Die Änderungen der anderen gehen verloren.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:space-x-0">
            <Button variant="outline" disabled={resolvingConflict} onClick={() => void resolveConflict(false)}>Andere Version laden</Button>
            <Button disabled={resolvingConflict} onClick={() => void resolveConflict(true)}>Meine Version behalten</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={clipsOpen} onOpenChange={setClipsOpen}>
        <DialogContent className="bg-card border-border sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{t('Video clips')}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{t('Show the real scene next to the animation. Players see these clips through their link.')}</p>
          <VideoClipEditor
            clips={setPiece.media ?? []}
            onSave={async media => { await updateSetPiece.mutateAsync({ teamId, setPieceId, data: { media } }); await refetch(); }}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="bg-card border-border sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Tastaturkürzel</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Zeichne mit der Maus oder wähle dein Werkzeug mit der Tastatur. Kürzel bleiben beim Schreiben und in Dialogen aus.</p>
          <dl className="divide-y divide-border text-sm">
            {[
              ['V', 'Auswählen und verschieben'],
              ['R / L', 'Laufweg / Passlinie'],
              ['P / O / B / G', 'Spieler / Gegner / Ball / Torwart'],
              ['C / X', 'Gebogener Lauf / gebogener Pass'],
              ['Z / U / T / E', 'Kreiszone / Rechteckzone / Text / Radierer'],
              ['Enter / Rücktaste', 'Mehrpunktlinie abschliessen / letzten Punkt entfernen'],
              ['Esc', 'Zeichnen abbrechen und zur Auswahl wechseln'],
              ['Pfeile / Umschalt + Pfeile', 'Linien, Spieler, Gegner und Ball fein / gröber verschieben'],
              ['Strg/Cmd + D', 'Ausgewählte Zeichnung oder Objekt duplizieren'],
              ['Entf', 'Ausgewählte Zeichnung oder Objekt löschen'],
              ['Strg/Cmd + Z', 'Rückgängig'],
              ['Strg/Cmd + Umschalt + Z', 'Wiederholen (unter Windows auch Strg + Y)'],
              ['Leertaste', 'Animation abspielen oder anhalten'],
            ].map(([keys, action]) => <div key={keys} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-4 py-2.5"><dt className="font-medium text-foreground">{keys}</dt><dd className="text-muted-foreground">{action}</dd></div>)}
          </dl>
        </DialogContent>
      </Dialog>

      <Dialog open={roleFormOpen} onOpenChange={setRoleFormOpen}>
        <DialogContent className="bg-card border-white/[0.08] sm:max-w-sm rounded-2xl">
          <DialogHeader><DialogTitle className="text-sm">{t('New Role')}</DialogTitle></DialogHeader>
          <form onSubmit={handleCreateRole} className="space-y-3 pt-1">
            <input
              autoFocus
              required
              value={newRoleName}
              onChange={e => setNewRoleName(e.target.value)}
              placeholder={t('e.g. Near Post Flick')}
              className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm focus:border-primary/40 focus:ring-2 focus:ring-primary/20 outline-none transition-all"
            />
            <Button type="submit" className="w-full rounded-xl" disabled={createRole.isPending}>{t('Create Role')}</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={labelFormOpen} onOpenChange={setLabelFormOpen}>
        <DialogContent className="bg-card border-white/[0.08] sm:max-w-sm rounded-2xl">
          <DialogHeader><DialogTitle className="text-sm">{t('Add Label')}</DialogTitle></DialogHeader>
          <form onSubmit={handleCreateLabel} className="space-y-3 pt-1">
            <input
              autoFocus
              required
              value={labelText}
              onChange={e => setLabelText(e.target.value)}
              placeholder={t('Label text...')}
              className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm focus:border-primary/40 focus:ring-2 focus:ring-primary/20 outline-none transition-all"
            />
            <Button type="submit" className="w-full rounded-xl">Beschriftung hinzufügen</Button>
          </form>
        </DialogContent>
      </Dialog>

      <EditorContextMenu />

      <PresentationMode
        title={`${setPiece.title} · ${activeVariant.name}`}
        category={setPiece.category}
      >
        {(size) => (
          <div className="w-full h-full flex items-center justify-center">
            <EditorCanvas
              width={size.width}
              height={size.height}
              roles={editorRoles}
              assignments={setPiece.assignments || []}
              players={players}
              activeRoleId={null}
              category={setPiece.category}
              readOnly
              fitViewport
              onRoleClick={() => {}}
              onRoleDragEnd={() => {}}
              onPitchClick={() => {}}
              onLabelPrompt={() => {}}
            />
          </div>
        )}
      </PresentationMode>
    </div>
  );
}
