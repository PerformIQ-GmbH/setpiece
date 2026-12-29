import { useRef, useState } from 'react';
import { DraftPitch } from './DraftPitch';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { localText } from '@/lib/frEditor';
import type { AiDraft } from '@/lib/aiDraft';

export type ExistingDraftRole = { id: string; name: string };

const triggerClass = 'min-h-11 w-full min-w-0 rounded-lg bg-background px-3.5 text-left text-sm';

export function DraftReview({ draft, onDraftChange, sourceImage, existingRoles, roleMap, onRoleMapChange, selectedSuggestions, onSuggestionsChange, busy }: {
  draft: AiDraft;
  onDraftChange: (draft: AiDraft) => void;
  sourceImage?: string;
  existingRoles?: ExistingDraftRole[];
  roleMap: Record<string, string>;
  onRoleMapChange: (map: Record<string, string>) => void;
  selectedSuggestions: string[];
  onSuggestionsChange: (ids: string[]) => void;
  busy: boolean;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const step = draft.steps[stepIndex];
  const issues = draft.uncertainties.filter(item => item.stepIndex === stepIndex);
  const markedArrows = [...new Set(issues.flatMap(item => item.arrowId && step.arrows.some(arrow => arrow.id === item.arrowId) ? [item.arrowId] : []))];

  function resolveArrow(arrowId: string, choice: 'pass' | 'run' | 'omit') {
    onDraftChange({
      ...draft,
      steps: draft.steps.map((phase, index) => index !== stepIndex ? phase : {
        ...phase,
        arrows: phase.arrows.flatMap(arrow => arrow.id !== arrowId ? [arrow] : choice === 'omit' ? [] : [{ ...arrow, kind: choice }]),
      }),
      uncertainties: draft.uncertainties.filter(item => item.stepIndex !== stepIndex || item.arrowId !== arrowId),
    });
    requestAnimationFrame(() => previewHeading.current?.focus());
  }

  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        <div className="space-y-1.5">
          <h3 ref={previewHeading} tabIndex={-1} className="text-sm font-semibold focus:outline-none">{localText('Vorschau', 'Aperçu')}</h3>
          {draft.steps.length > 1 && <div role="group" aria-label={localText('Phase wählen', 'Choisir une phase')} className="flex flex-wrap gap-1.5">
            {draft.steps.map((phase, index) => <button key={index} type="button" aria-pressed={index === stepIndex}
              onClick={() => setStepIndex(index)}
              className={`min-h-10 max-w-full break-words rounded-md border px-2.5 py-1 text-left text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${index === stepIndex ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}>
              {index + 1}. {phase.label}
            </button>)}
          </div>}
        </div>
        <DraftPitch draft={draft} stepIndex={stepIndex} markedArrows={markedArrows} />

        {issues.length > 0 && <div className="space-y-2 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] p-3">
          <h4 className="text-sm font-semibold text-amber-200">{localText('Offene Punkte in dieser Phase', 'Points à vérifier dans cette phase')}</h4>
          {issues.map(issue => {
            const arrowId = issue.arrowId;
            const number = arrowId ? markedArrows.indexOf(arrowId) + 1 : 0;
            return number && arrowId ? <label key={issue.id} className="block space-y-1 text-sm">
              <span className="block break-words"><span className="mr-1.5 font-semibold text-amber-200">{number}.</span>{issue.message}</span>
              <Select value="" onValueChange={choice => {
                if (choice === 'pass' || choice === 'run' || choice === 'omit') resolveArrow(arrowId, choice);
              }}>
                <SelectTrigger className={triggerClass}><SelectValue placeholder={localText('Pfeil prüfen', 'Vérifier la flèche')} /></SelectTrigger>
                <SelectContent className="z-[70] rounded-xl">
                  <SelectItem value="pass" className="min-h-10 rounded-md text-sm">{localText('Als Pass zeichnen', 'Tracer comme passe')}</SelectItem>
                  <SelectItem value="run" className="min-h-10 rounded-md text-sm">{localText('Als Laufweg zeichnen', 'Tracer comme course')}</SelectItem>
                  <SelectItem value="omit" className="min-h-10 rounded-md text-sm">{localText('Pfeil weglassen', 'Supprimer la flèche')}</SelectItem>
                </SelectContent>
              </Select>
            </label> : <p key={issue.id} className="break-words text-sm">{issue.message}</p>;
          })}
        </div>}

        {sourceImage && <details className="rounded-lg border border-border px-3">
          <summary className="min-h-10 cursor-pointer py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{localText('Skizze als Referenz anzeigen', 'Afficher le croquis d’origine')}</summary>
          <img className="mb-3 max-h-64 w-full rounded object-contain" src={sourceImage} alt={localText('Deine zugeschnittene Skizze', 'Votre croquis recadré')} />
        </details>}
      </div>

      <div className="min-w-0 space-y-4">
        <div className="space-y-3">
          <label className="block space-y-1 text-sm font-medium">
            <span>{existingRoles ? localText('Name der Variante', 'Nom de la variante') : localText('Name des Standards', 'Nom de la combinaison')}</span>
            <Input value={draft.title} maxLength={existingRoles ? 80 : 120} required
              onChange={event => onDraftChange({ ...draft, title: event.target.value })} />
          </label>
          {!existingRoles && <label className="block space-y-1 text-sm font-medium">
            <span>{localText('Ablauf', 'Déroulement')}</span>
            <Textarea value={draft.description} maxLength={1200} rows={2}
              onChange={event => onDraftChange({ ...draft, description: event.target.value })} />
          </label>}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{existingRoles ? localText('Rollen zuordnen', 'Associer les rôles') : localText('Rollen prüfen', 'Vérifier les rôles')}</h3>
          {existingRoles && <p className="text-sm text-muted-foreground">{localText('Ordne jede erkannte Rolle einer bestehenden Rolle zu. Jede Zuordnung gilt einmal.', 'Associez chaque rôle reconnu à un rôle existant. Chaque rôle ne sert qu’une fois.')}</p>}
          {draft.roles.map((role, index) => (
            <details key={role.id} open={existingRoles ? true : undefined} className="min-w-0 rounded-lg border border-border px-3">
              <summary className="min-h-10 cursor-pointer break-words py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{index + 1}. {role.name || localText('Rolle ohne Namen', 'Rôle sans nom')}</summary>
              <div className="space-y-2 pb-3">
                {existingRoles ? <label className="block space-y-1 text-sm">
                  <span>{localText('Bestehende Rolle für', 'Rôle existant pour')} «{role.name}»</span>
                  <Select required value={roleMap[role.id] || undefined} onValueChange={value => onRoleMapChange({ ...roleMap, [role.id]: value })}>
                    <SelectTrigger className={triggerClass}><SelectValue placeholder={localText('Rolle wählen', 'Choisir un rôle')} /></SelectTrigger>
                    <SelectContent className="z-[70] rounded-xl">
                      {existingRoles.map(existing => <SelectItem key={existing.id} value={existing.id} className="min-h-10 rounded-md text-sm"
                        disabled={roleMap[role.id] !== existing.id && Object.values(roleMap).includes(existing.id)}>{existing.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </label> : <label className="block space-y-1 text-sm">
                  <span>{localText('Name der Rolle', 'Nom du rôle')} {index + 1}</span>
                  <Input value={role.name} required maxLength={80} onChange={event => onDraftChange({ ...draft, roles: draft.roles.map(item => item.id === role.id ? { ...item, name: event.target.value } : item) })} />
                </label>}
                <label className="block space-y-1 text-sm">
                  <span>{localText('Aufgabe für Rolle', 'Tâche du rôle')} {index + 1}</span>
                  <Textarea value={role.task} rows={2} maxLength={500} placeholder={localText('Aufgabe offen', 'Tâche à définir')}
                    onChange={event => onDraftChange({ ...draft, roles: draft.roles.map(item => item.id === role.id ? { ...item, task: event.target.value } : item) })} />
                </label>
              </div>
            </details>
          ))}
          {draft.roles.length === 0 && <p className="text-sm text-muted-foreground">{localText('Die Skizze enthält keine zugeordneten Rollen. Du kannst sie im Editor ergänzen.', 'Le croquis ne contient aucun rôle. Vous pouvez les ajouter dans l’éditeur.')}</p>}
          {existingRoles && draft.roles.length > existingRoles.length && <p className="text-sm text-amber-200">{localText('Der Standard hat zu wenige Rollen. Ergänze Rollen im Editor oder erstelle einen eigenen Entwurf im Playbook.', 'La combinaison n’a pas assez de rôles. Ajoutez-en dans l’éditeur ou créez un brouillon distinct dans le playbook.')}</p>}
        </div>

        {draft.suggestions.length > 0 && <div className="space-y-2">
          <h3 className="text-sm font-semibold">{localText('Optionale KI-Vorschläge', 'Suggestions facultatives de l’IA')}</h3>
          {draft.suggestions.map(suggestion => <label key={suggestion.id} className="flex items-start gap-2.5 rounded-lg border border-border bg-background/50 p-2.5 text-sm">
            <input type="checkbox" checked={selectedSuggestions.includes(suggestion.id)} className="mt-0.5 size-5 shrink-0 accent-primary"
              onChange={event => onSuggestionsChange(event.target.checked ? [...selectedSuggestions, suggestion.id] : selectedSuggestions.filter(id => id !== suggestion.id))} />
            <span className="min-w-0 break-words"><strong className="block">{suggestion.title}</strong><span className="text-muted-foreground">{suggestion.detail}</span></span>
          </label>)}
        </div>}
      </div>
    </fieldset>
  );
}
