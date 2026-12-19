import { cn } from '@/lib/utils';
import { useEditorStore } from './editorStore';
import type { EditorTool } from './types';
import {
  MousePointer2, UserRound, UserX, Shield, Circle,
  Minus, Spline, MoveRight, CornerDownRight,
  Square, Type, Eraser,
  Play, Pause, RotateCcw,
  ChevronDown, ChevronRight,
  Undo2, Redo2,
  Magnet, Grid3x3, FlipHorizontal2, Presentation, Layers,
  Ellipsis, PanelRight, PanelRightClose,
} from 'lucide-react';
import { BASIC_TOOLS } from './types';
import { LayerPanel } from './LayerPanel';
import { Drawer, DrawerContent, DrawerTrigger, DrawerTitle } from '@/components/ui/drawer';

export interface ToolDef {
  tool: EditorTool;
  icon: React.ElementType;
  label: string;
}

export const SELECT_TOOLS: ToolDef[] = [
  { tool: 'select', icon: MousePointer2, label: 'Auswählen / verschieben (V)' },
];

export const ENTITY_TOOLS: ToolDef[] = [
  { tool: 'team_player', icon: UserRound, label: 'Spieler (P)' },
  { tool: 'opponent', icon: UserX, label: 'Gegner (O)' },
  { tool: 'ball', icon: Circle, label: 'Ball (B)' },
];

export const ACTION_TOOLS: ToolDef[] = [
  { tool: 'run_path', icon: Minus, label: 'Lauf (R)' },
  { tool: 'pass_line', icon: MoveRight, label: 'Pass (L)' },
];

export const ADVANCED_ENTITY_TOOLS: ToolDef[] = [
  { tool: 'goalkeeper', icon: Shield, label: 'Torwart (G)' },
];

export const ADVANCED_ACTION_TOOLS: ToolDef[] = [
  { tool: 'curved_run', icon: Spline, label: 'Gebogener Lauf (C)' },
  { tool: 'curved_cross', icon: CornerDownRight, label: 'Gebogener Pass (X)' },
  { tool: 'zone_circle', icon: Circle, label: 'Kreiszone (Z)' },
  { tool: 'zone_rect', icon: Square, label: 'Rechteckzone (U)' },
  { tool: 'label', icon: Type, label: 'Text (T)' },
  { tool: 'erase', icon: Eraser, label: 'Radierer (E)' },
];

function ToolButton({ tool, icon: Icon, label, compact }: ToolDef & { compact?: boolean }) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const isActive = activeTool === tool;

  return (
    <button
      onClick={() => setActiveTool(tool)}
      title={label}
      aria-label={label}
      aria-pressed={isActive}
      className={cn(
        "w-10 h-10 rounded-lg flex items-center justify-center transition-all relative group",
        compact && "w-9 h-9",
        isActive
          ? "bg-primary text-primary-foreground shadow-md shadow-primary/30"
          : "text-muted-foreground hover:bg-secondary hover:text-white"
      )}
    >
      <Icon className={cn("w-4 h-4", compact && "w-3.5 h-3.5")} />
      <div className="absolute left-full ml-2.5 px-3 py-1.5 bg-card border border-white/[0.1] rounded-xl text-[11px] text-white whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity z-50 shadow-2xl">
        {label}
      </div>
    </button>
  );
}

function ToolGroupLabel({ text }: { text: string }) {
  return (
    <span className="text-[8px] text-muted-foreground/60 uppercase tracking-[0.12em] font-bold mb-0.5 select-none">
      {text}
    </span>
  );
}

function Divider() {
  return <div className="w-7 border-t border-white/[0.06] my-1" />;
}

import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@/lib/i18n';

interface EditorToolbarProps {
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onMirror?: () => void;
  onOpenInspectorSheet?: () => void;
  useSheetInspector?: boolean;
  showPreview?: boolean;
}

export function EditorToolbar({ onUndo, onRedo, canUndo, canRedo, onMirror, onOpenInspectorSheet, useSheetInspector, showPreview = true }: EditorToolbarProps) {
  const editorMode = useEditorStore((s) => s.editorMode);
  const setEditorMode = useEditorStore((s) => s.setEditorMode);
  const animation = useEditorStore((s) => s.animation);
  const setPlaying = useEditorStore((s) => s.setAnimationPlaying);
  const setProgress = useEditorStore((s) => s.setAnimationProgress);
  const isAdvanced = editorMode === 'advanced';

  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const setSnapEnabled = useEditorStore((s) => s.setSnapEnabled);
  const showGrid = useEditorStore((s) => s.showGrid);
  const setShowGrid = useEditorStore((s) => s.setShowGrid);
  const setPresentationMode = useEditorStore((s) => s.setPresentationMode);

  const inspectorCollapsed = useEditorStore((s) => s.inspectorCollapsed);
  const setInspectorCollapsed = useEditorStore((s) => s.setInspectorCollapsed);

  const [showLayerPanel, setShowLayerPanel] = useState(false);
  const layerBtnRef = useRef<HTMLButtonElement>(null);
  const [layerPanelPos, setLayerPanelPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (showLayerPanel && layerBtnRef.current) {
      const rect = layerBtnRef.current.getBoundingClientRect();
      setLayerPanelPos({ top: Math.max(8, Math.min(rect.top, window.innerHeight - 300)), left: rect.right + 8 });
    }
  }, [showLayerPanel]);

  return (
    <div data-tutorial="toolbar" className="w-14 bg-card/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/[0.08] flex h-max flex-col items-center pb-3 gap-1 relative">
      <div className="sticky top-0 z-10 flex w-full flex-col items-center gap-0.5 rounded-t-2xl border-b border-border bg-card py-1">
        <button
          onClick={onUndo}
          disabled={!canUndo}
          title={t('Undo (Ctrl+Z)')}
          className="w-10 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-white disabled:opacity-25 transition-all"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          onClick={onRedo}
          disabled={!canRedo}
          title={t('Redo (Ctrl+Y)')}
          className="w-10 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-white disabled:opacity-25 transition-all"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-col items-center gap-0.5">
        <ToolGroupLabel text="Auswahl" />
        {SELECT_TOOLS.map((t) => <ToolButton key={t.tool} {...t} />)}
      </div>

      <Divider />

      <div className="flex flex-col items-center gap-0.5">
        <ToolGroupLabel text="Figuren" />
        {ENTITY_TOOLS.map((t) => <ToolButton key={t.tool} {...t} />)}
        {isAdvanced && ADVANCED_ENTITY_TOOLS.map((t) => <ToolButton key={t.tool} {...t} compact />)}
      </div>

      <Divider />

      <div className="flex flex-col items-center gap-0.5">
        <ToolGroupLabel text="Zeichnen" />
        {ACTION_TOOLS.map((t) => <ToolButton key={t.tool} {...t} />)}
        {isAdvanced && ADVANCED_ACTION_TOOLS.map((t) => <ToolButton key={t.tool} {...t} compact />)}
      </div>

      <Divider />

      <button
        onClick={() => setEditorMode(isAdvanced ? 'basic' : 'advanced')}
        title={isAdvanced ? t('Switch to Basic') : t('Show Advanced Tools')}
        className={cn(
          "w-12 h-8 rounded-md flex items-center justify-center gap-0.5 text-[8px] font-bold uppercase tracking-wide transition-all",
          isAdvanced
            ? "bg-primary/15 text-primary border border-primary/30"
            : "text-muted-foreground/70 hover:bg-secondary hover:text-white border border-transparent"
        )}
      >
        {isAdvanced ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        <span>{isAdvanced ? 'Weniger' : 'Mehr'}</span>
      </button>

      <Divider />

      <div className="flex flex-col items-center gap-0.5">
        <ToolGroupLabel text="Hilfen" />
        <button
          onClick={() => setSnapEnabled(!snapEnabled)}
          title={snapEnabled ? t('Disable Snap') : t('Enable Snap')}
          className={cn(
            "w-9 h-9 rounded-lg flex items-center justify-center transition-all",
            snapEnabled ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-white"
          )}
        >
          <Magnet className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setShowGrid(!showGrid)}
          title={showGrid ? t('Hide Grid') : t('Show Grid')}
          className={cn(
            "w-9 h-9 rounded-lg flex items-center justify-center transition-all",
            showGrid ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-white"
          )}
        >
          <Grid3x3 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onMirror}
          title={t('Mirror Board (flip horizontal)')}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-white transition-all"
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
        </button>
        <div className="relative">
          <button
            ref={layerBtnRef}
            onClick={() => setShowLayerPanel(!showLayerPanel)}
            title={t('Layer Controls')}
            className={cn(
              "w-9 h-9 rounded-lg flex items-center justify-center transition-all",
              showLayerPanel ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-white"
            )}
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
          {showLayerPanel && createPortal(
            <>
              <div className="fixed inset-0 z-[9998]" onClick={() => setShowLayerPanel(false)} />
              <div
                className="fixed w-52 max-h-[calc(100dvh-16px)] overflow-y-auto bg-card border border-border rounded-xl shadow-2xl z-[9999] p-2"
                style={layerPanelPos ? { top: layerPanelPos.top, left: layerPanelPos.left } : undefined}
              >
                <div className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider px-2 py-1 mb-1">Ebenen</div>
                <LayerPanel />
              </div>
            </>,
            document.body
          )}
        </div>
      </div>

      <div className="flex-1" />

      {showPreview && (
        <button
          onClick={() => setPresentationMode(true)}
          title="Vorschau"
          aria-label="Vorschau"
          className="w-10 h-10 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-white transition-all"
        >
          <Presentation className="w-4 h-4" />
        </button>
      )}

      <Divider />

      <div className="flex flex-col items-center gap-0.5">
        <ToolGroupLabel text="Ablauf" />
        <button
          onClick={() => setPlaying(!animation.playing)}
          title={animation.playing ? t('Pause Animation') : t('Play Animation')}
          className={cn(
            "w-10 h-10 rounded-lg flex items-center justify-center transition-all",
            animation.playing
              ? "bg-amber-500/20 text-amber-400 shadow-sm shadow-amber-500/20"
              : "text-muted-foreground hover:bg-secondary hover:text-white"
          )}
        >
          {animation.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <button
          onClick={() => { setPlaying(false); setProgress(0); }}
          title={t('Reset Animation')}
          className="w-10 h-10 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-white transition-all"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      <Divider />

      <button
        onClick={() => {
          if (useSheetInspector && onOpenInspectorSheet) {
            onOpenInspectorSheet();
          } else {
            setInspectorCollapsed(!inspectorCollapsed);
          }
        }}
        title={useSheetInspector ? 'Details öffnen' : (inspectorCollapsed ? 'Details anzeigen' : 'Details ausblenden')}
        className={cn(
          "w-10 h-9 rounded-lg flex items-center justify-center transition-all",
          !useSheetInspector && !inspectorCollapsed ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-white"
        )}
      >
        {inspectorCollapsed || useSheetInspector ? <PanelRight className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
      </button>
    </div>
  );
}

interface MobileToolDrawerProps {
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onMirror?: () => void;
  hapticsEnabled?: boolean;
  onToggleHaptics?: () => void;
}

const QUICK_TOOLS: ToolDef[] = [
  { tool: 'select', icon: MousePointer2, label: 'Auswahl' },
  { tool: 'team_player', icon: UserRound, label: 'Spieler' },
  { tool: 'run_path', icon: Minus, label: 'Lauf' },
  { tool: 'pass_line', icon: MoveRight, label: 'Pass' },
];
const touchToolClass = 'flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-[11px] font-semibold leading-none focus-visible:ring-2 focus-visible:ring-primary';

export function MobileToolDrawer({ onUndo, onRedo, canUndo, canRedo, onMirror, hapticsEnabled, onToggleHaptics }: MobileToolDrawerProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const editorMode = useEditorStore((s) => s.editorMode);
  const setEditorMode = useEditorStore((s) => s.setEditorMode);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const setSnapEnabled = useEditorStore((s) => s.setSnapEnabled);
  const showGrid = useEditorStore((s) => s.showGrid);
  const setShowGrid = useEditorStore((s) => s.setShowGrid);
  const isAdvanced = editorMode === 'advanced';
  const [open, setOpen] = useState(false);
  const [showLayers, setShowLayers] = useState(false);

  const extraToolActive = !QUICK_TOOLS.some(tool => tool.tool === activeTool);

  const MobileToolBtn = ({ tool, icon: Icon, label }: ToolDef) => {
    const isActive = activeTool === tool;
    return (
      <button
        onClick={() => { setActiveTool(tool); setOpen(false); }}
        className={cn(
          "flex items-center min-h-11 gap-3 px-3 py-2.5 rounded-xl transition-all w-full text-left",
          isActive
            ? "bg-primary text-primary-foreground font-semibold"
            : "text-muted-foreground hover:bg-secondary hover:text-white"
        )}
      >
        <Icon className="w-5 h-5 shrink-0" />
        <span className="text-sm">{label}</span>
      </button>
    );
  };

  return (
    <>
      {QUICK_TOOLS.map(({ tool, icon: Icon, label }) => (
        <button key={tool} type="button" onClick={() => setActiveTool(tool)}
          aria-pressed={activeTool === tool}
          className={cn(touchToolClass, activeTool === tool ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary')}>
          <Icon className="size-4" aria-hidden="true" /> {label}
        </button>
      ))}
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>
          <button
            type="button"
            className={cn(
              touchToolClass,
              extraToolActive ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-secondary'
            )}
          >
            <Ellipsis className="size-4" aria-hidden="true" /> Mehr
          </button>
        </DrawerTrigger>
        <DrawerContent className="bg-card border-border max-h-[70vh]">
          <DrawerTitle className="sr-only">Werkzeuge</DrawerTitle>
          <div className="p-4 pb-6 overflow-y-auto">
            <div className="grid grid-cols-1 gap-1">
              <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider px-3 mb-1">Auswahl</p>
              {SELECT_TOOLS.map(t => <MobileToolBtn key={t.tool} {...t} />)}

              <div className="h-px bg-border my-2" />
              <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider px-3 mb-1">Platzieren</p>
              {ENTITY_TOOLS.map(t => <MobileToolBtn key={t.tool} {...t} />)}
              {isAdvanced && ADVANCED_ENTITY_TOOLS.map(t => <MobileToolBtn key={t.tool} {...t} />)}

              <div className="h-px bg-border my-2" />
              <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider px-3 mb-1">Zeichnen</p>
              {ACTION_TOOLS.map(t => <MobileToolBtn key={t.tool} {...t} />)}
              {isAdvanced && ADVANCED_ACTION_TOOLS.map(t => <MobileToolBtn key={t.tool} {...t} />)}

              <div className="h-px bg-border my-2" />

              <div className="flex flex-wrap gap-2 px-1">
                <button
                  onClick={() => setEditorMode(isAdvanced ? 'basic' : 'advanced')}
                  className={cn(
                    "flex-1 min-w-[100px] py-2 rounded-xl text-xs font-semibold transition-all border",
                    isAdvanced
                      ? "bg-primary/15 text-primary border-primary/30"
                      : "border-border text-muted-foreground hover:bg-secondary"
                  )}
                >
                  {isAdvanced ? 'Grundwerkzeuge' : 'Erweiterte Werkzeuge'}
                </button>
                <button
                  onClick={() => setSnapEnabled(!snapEnabled)}
                  aria-pressed={snapEnabled}
                  className={cn(
                    "min-h-11 px-4 rounded-xl text-xs font-semibold transition-all border flex items-center gap-2",
                    snapEnabled ? "bg-primary/15 text-primary border-primary/30" : "border-border text-muted-foreground"
                  )}
                >
                  <Magnet className="w-4 h-4" /> Magnet
                </button>
                {onToggleHaptics && (
                  <button type="button" aria-pressed={hapticsEnabled} onClick={onToggleHaptics}
                    className={cn('min-h-11 rounded-xl border border-border px-4 text-xs font-semibold', hapticsEnabled && 'bg-primary/15 text-primary')}>
                    Haptik
                  </button>
                )}
                <button
                  onClick={() => setShowGrid(!showGrid)}
                  aria-pressed={showGrid}
                  className={cn(
                    "min-h-11 px-4 rounded-xl text-xs font-semibold transition-all border flex items-center gap-2",
                    showGrid ? "bg-primary/15 text-primary border-primary/30" : "border-border text-muted-foreground"
                  )}
                >
                  <Grid3x3 className="w-4 h-4" /> Raster
                </button>
                <button
                  onClick={() => { onMirror?.(); setOpen(false); }}
                  className="min-h-11 px-4 rounded-xl text-xs font-semibold transition-all border border-border text-muted-foreground flex items-center gap-2"
                >
                  <FlipHorizontal2 className="w-4 h-4" /> Spiegeln
                </button>
                <button
                  onClick={() => { setShowLayers(!showLayers); }}
                  className={cn(
                    "min-h-11 px-4 rounded-xl text-xs font-semibold transition-all border flex items-center gap-2",
                    showLayers ? "bg-primary/15 text-primary border-primary/30" : "border-border text-muted-foreground"
                  )}
                >
                  <Layers className="w-4 h-4" /> Ebenen
                </button>
              </div>

              {showLayers && (
                <div className="mt-2 p-3 bg-background rounded-xl border border-border">
                  <LayerPanel />
                </div>
              )}

              <div className="h-px bg-border my-2" />

              <div className="flex gap-2 px-1">
                <button
                  onClick={onUndo}
                  disabled={!canUndo}
                  className="flex-1 py-2.5 rounded-xl text-xs font-semibold border border-border text-muted-foreground disabled:opacity-25 flex items-center justify-center gap-2"
                >
                  <Undo2 className="w-4 h-4" /> Rückgängig
                </button>
                <button
                  onClick={onRedo}
                  disabled={!canRedo}
                  className="flex-1 py-2.5 rounded-xl text-xs font-semibold border border-border text-muted-foreground disabled:opacity-25 flex items-center justify-center gap-2"
                >
                  <Redo2 className="w-4 h-4" /> Wiederholen
                </button>
              </div>
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
