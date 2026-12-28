import { localText } from '../../lib/frEditor.ts';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, Copy } from 'lucide-react';
import { SetPieceThumbnail } from '@/components/SetPieceThumbnail';
import type { BoardVariant, Point } from './types';

type VariantPatch = { name?: string; recognitionCue?: string; teamSignal?: string };

export interface VariantPanelProps {
  variants: BoardVariant[];
  category: string;
  roles: { id: string; startPosition?: Partial<Point> | null }[];
  activeVariant: { id: string; name: string; recognitionCue: string; teamSignal: string; coachingNotes?: unknown };
  defaultVariantId: string;
  onSelect: (id: string) => void;
  onDuplicate: () => void;
  importAction?: ReactNode;
  onUpdate: (patch: VariantPatch) => void;
  onSetDefault: (id: string) => void;
  onDelete?: (id: string) => void;
  requiredVariantIds?: string[];
  onSetRequired?: (id: string, required: boolean) => void;
}

const inputClass = 'w-full min-w-0 rounded-lg border border-white/25 bg-background px-2.5 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const buttonClass = 'min-h-10 rounded-lg border border-white/25 px-3 text-xs font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** Keep each edit local until the field is left or Enter is pressed. */
function VariantField({ label, value, placeholder, maxLength, required, onCommit }: {
  label: string;
  value: string;
  placeholder?: string;
  maxLength: number;
  required?: boolean;
  onCommit: (value: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [committed, setCommitted] = useState(value);

  // Reflect undo or external changes when this field has no uncommitted edit.
  if (value !== committed && draft === committed) {
    setDraft(value);
    setCommitted(value);
  }

  const commit = () => {
    const next = draft.trim() || (required ? value : '');
    setDraft(next);
    if (next !== committed) {
      setCommitted(next);
      onCommit(next);
    }
  };

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-foreground">{label}</label>
      <input
        id={id}
        className={inputClass}
        value={draft}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
    </div>
  );
}

export function VariantPanel({ variants, category, roles, activeVariant, defaultVariantId, onSelect, onDuplicate, importAction, onUpdate, onSetDefault, onDelete, requiredVariantIds = variants.map((variant) => variant.id), onSetRequired }: VariantPanelProps) {
  const isDefault = activeVariant.id === defaultVariantId;
  const isRequired = requiredVariantIds.includes(activeVariant.id);
  const isLastRequired = isRequired && requiredVariantIds.length === 1;

  return (
    <section aria-label={localText("Varianten", "Variantes")} className="editor-variants shrink-0 border-b border-white/15 bg-card px-3 py-2 text-foreground">
      <div className="hide-scrollbar flex items-center gap-2 overflow-x-auto p-1">
        {variants.map(variant => (
          <button key={variant.id} type="button" onClick={() => onSelect(variant.id)}
            aria-pressed={variant.id === activeVariant.id} data-variant-id={variant.id}
            className={`flex min-h-12 w-36 shrink-0 items-center gap-2 rounded-xl border p-1.5 text-left text-xs hover:bg-secondary ${variant.id === activeVariant.id ? 'border-primary bg-primary/10' : 'border-border'}`}>
            <span className="flex h-9 w-12 shrink-0 overflow-hidden rounded bg-emerald-950">
              <SetPieceThumbnail boardData={variant} category={category} roles={roles} className="size-full" focusThrowIn />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold" title={variant.name}>{variant.name}</span>
              {variant.id === defaultVariantId && <span className="block text-[10px] text-muted-foreground">{localText("Spielerstart", "Variante initiale")}</span>}
            </span>
          </button>
        ))}
      </div>
      <details className="group">
        <summary className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg text-xs font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          {localText("Variante bearbeiten", "Modifier la variante")}
        </summary>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <button type="button" onClick={onDuplicate} className={`${buttonClass} inline-flex items-center gap-1.5`}>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" /> {localText("Alternative kopieren", "Copier la variante")}
          </button>
          {importAction}
        </div>
        <div key={activeVariant.id} className="grid gap-2 pb-1 pt-1 sm:grid-cols-3">
          <VariantField label={localText("Name der Variante", "Nom de la variante")} value={activeVariant.name} maxLength={80} required onCommit={(name) => onUpdate({ name })} />
          <VariantField label={localText("Gegner erkennen", "Lire le dispositif adverse")} value={activeVariant.recognitionCue} placeholder={localText("Z. B. der erste Pfosten ist frei", "P. ex. le premier poteau est libre")} maxLength={240} onCommit={(recognitionCue) => onUpdate({ recognitionCue })} />
          <VariantField label={localText("Teamsignal", "Signal de l’équipe")} value={activeVariant.teamSignal} placeholder={localText("Z. B. eine Hand heben", "P. ex. lever une main")} maxLength={240} onCommit={(teamSignal) => onUpdate({ teamSignal })} />
        </div>
        {typeof activeVariant.coachingNotes === 'string' && activeVariant.coachingNotes.trim() && (
          <div className="my-2 rounded-lg border border-border bg-background p-2 text-sm">
            <h3 className="mb-1 text-xs font-semibold">{localText("Coachinghinweise für diese Variante", "Consignes pour cette variante")}</h3>
            <p className="whitespace-pre-line break-words text-muted-foreground">{activeVariant.coachingNotes}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2">
          {onSetRequired && (
            <label className="inline-flex min-h-10 items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={isRequired}
                disabled={isLastRequired}
                onChange={(event) => onSetRequired(activeVariant.id, event.target.checked)}
                className="h-4 w-4 accent-primary focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
              />
              {localText("Für Spieler erforderlich", "Obligatoire pour les joueurs")}
            </label>
          )}
          {!isDefault && (
            <button type="button" onClick={() => onSetDefault(activeVariant.id)} className={buttonClass}>
              {localText("Als Spielerstart festlegen", "Définir comme variante initiale")}
            </button>
          )}
          {variants.length > 1 && onDelete && (
            <button type="button" onClick={() => onDelete(activeVariant.id)} className="min-h-10 rounded-lg px-2 text-xs font-semibold text-destructive hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-destructive">
              {localText("Variante entfernen", "Retirer la variante")}
            </button>
          )}
        </div>
      </details>
    </section>
  );
}
