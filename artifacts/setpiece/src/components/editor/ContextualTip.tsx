import { localText } from '../../lib/frEditor.ts';
import { useState, useEffect } from 'react';
import { X, Lightbulb } from 'lucide-react';
import { useEditorStore } from './editorStore';
import { cn } from '@/lib/utils';

const TOOL_TIPS: Record<string, { text: string; accent?: string }> = {
  select: { text: localText('Click to select markers and annotations. Drag to reposition.', "Clique pour sélectionner les repères et les dessins. Fais-les glisser pour les déplacer.") },
  team_player: { text: localText('Click on the pitch to place a team player role.', "Clique sur le terrain pour placer un joueur de ton équipe."), accent: 'text-emerald-400' },
  opponent: { text: localText('Click on the pitch to place an opponent marker.', "Clique sur le terrain pour placer un adversaire."), accent: 'text-red-400' },
  goalkeeper: { text: localText('Click on the pitch to place a goalkeeper.', "Clique sur le terrain pour placer un gardien."), accent: 'text-amber-400' },
  ball: { text: localText('Click on the pitch to place the ball.', "Clique sur le terrain pour placer le ballon.") },
  run_path: { text: localText('Click to draw a player run path (dashed line). Double-click or Enter to finish.', "Clique pour tracer une course en pointillés. Double-clique ou appuie sur Entrée pour terminer.") },
  curved_run: { text: localText('Click points to create a curved run. Double-click or Enter to finish.', "Place des points pour tracer une course en courbe. Double-clique ou appuie sur Entrée pour terminer.") },
  pass_line: { text: localText('Click to draw a pass line (solid). Double-click or Enter to finish.', "Clique pour tracer une passe en trait plein. Double-clique ou appuie sur Entrée pour terminer.") },
  curved_cross: { text: localText('Click points to create a curved cross/delivery. Double-click or Enter to finish.', "Place des points pour tracer un centre enroulé. Double-clique ou appuie sur Entrée pour terminer.") },
  zone_circle: { text: localText('Click on the pitch to place a tactical zone circle.', "Clique sur le terrain pour placer une zone circulaire.") },
  zone_rect: { text: localText('Click two points to create a rectangular zone.', "Clique sur deux points pour créer une zone rectangulaire.") },
  label: { text: localText('Click on the pitch to place a text label.', "Clique sur le terrain pour ajouter un texte.") },
  erase: { text: localText('Click on any marker or annotation to delete it.', "Clique sur un repère ou un dessin pour le supprimer.") },
};

const STORAGE_KEY = 'setpiece-dismissed-tips';

function getDismissedTips(): Set<string> {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v ? new Set(JSON.parse(v)) : new Set();
  } catch {
    return new Set();
  }
}

function dismissTip(tool: string) {
  const tips = getDismissedTips();
  tips.add(tool);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...tips])); } catch {}
}

export function resetAllTips() {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
}

export function ContextualTip() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const showTips = useEditorStore((s) => s.showTips);
  const [dismissed, setDismissed] = useState<Set<string>>(getDismissedTips);

  useEffect(() => {
    setDismissed(getDismissedTips());
  }, [showTips]);

  if (!showTips) return null;

  const tip = TOOL_TIPS[activeTool];
  if (!tip || dismissed.has(activeTool)) return null;

  return (
    <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex items-center gap-2.5 px-4 py-2.5 bg-card/95 backdrop-blur-md border border-border rounded-xl shadow-xl max-w-sm">
        <Lightbulb className={cn("w-3.5 h-3.5 shrink-0", tip.accent || "text-primary")} />
        <span className="text-[11px] text-muted-foreground leading-snug">{tip.text}</span>
        <button
          onClick={() => {
            dismissTip(activeTool);
            setDismissed(new Set(dismissed).add(activeTool));
          }}
          aria-label={localText("Hinweis schliessen", "Fermer l’astuce")}
          className="w-5 h-5 rounded-full flex items-center justify-center text-muted-foreground/50 hover:text-white hover:bg-secondary transition-colors shrink-0"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
