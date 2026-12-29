import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useListTemplates } from '@workspace/api-client-react';
import { Braces, Camera, ChevronDown, FileText, Loader2, Play, RotateCw } from 'lucide-react';
import { KiSteps } from '@/components/KiSteps';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { localText } from '@/lib/frEditor';
import { categoryLabel, kindOf, localTemplate, sortTemplates } from '@/lib/templateLabels';
import { AiDraftRequestError, aiDraftCategories, analyzeAiDraft, prepareAiDraftImage, saveAiDraft } from '@/lib/aiDraft';
import type { AiDraft, AiDraftCategory, AiDraftCrop, AiDraftImage, AiDraftResult, AiDraftStatus } from '@/lib/aiDraft';
import { DraftReview } from './DraftReview';
import type { ExistingDraftRole } from './DraftReview';

const noCrop = { left: 0, right: 0, top: 0, bottom: 0 };
const cropLabels = { left: localText('Links', 'Gauche'), right: localText('Rechts', 'Droite'), top: localText('Oben', 'Haut'), bottom: localText('Unten', 'Bas') };

function jsonExample(category: AiDraftCategory) {
  const kind = kindOf(category);
  const defensive = category.startsWith('defensive');
  const mirrored = category.endsWith('_right');
  const [ball, receiver] = (kind === 'corner' ? [{ x: 0.02, y: 0.03 }, { x: 0.16, y: 0.16 }]
    : kind === 'throw_in' ? [{ x: 0, y: defensive ? 0.7 : 0.3 }, { x: 0.12, y: defensive ? 0.64 : 0.24 }]
    : [{ x: category.endsWith('_central') ? 0.5 : 0.2, y: 0.5 }, { x: 0.36, y: 0.32 }])
    .map(({ x, y }) => ({ x: mirrored ? Number((1 - x).toFixed(2)) : x, y }));
  const defendsCorner = kind === 'corner' && defensive;
  const draft: AiDraft = {
    title: defendsCorner ? localText('Kurze Ecke verteidigen', 'Défendre un corner court')
      : kind === 'corner' ? localText('Ecke kurz spielen', 'Jouer le corner court')
      : kind === 'throw_in' ? localText('Kurzer Einwurf', 'Touche courte') : localText('Freistoss kurz spielen', 'Jouer le coup franc court'),
    category,
    description: defendsCorner ? localText('Die erste Verteidigerin sichert den kurzen Pass.', 'La première défenseure couvre la passe courte.')
      : localText('Der Ball geht zur ersten Anspielstation.', 'Le ballon va vers le premier relais.'),
    roles: defendsCorner ? [{ id: 'absicherung', name: localText('Kurze Absicherung', 'Couverture courte'), position: { x: receiver.x, y: 0.23 }, task: localText('Empfängerin beim ersten Kontakt stellen.', 'Presser la receveuse dès le premier contact.') }] : [
      { id: 'ausfuehrung', name: localText('Ausführung', 'Exécution'), position: ball, task: localText('Zur ersten Anspielstation spielen.', 'Jouer vers le premier relais.') },
      { id: 'empfang', name: localText('Erste Anspielstation', 'Premier relais'), position: receiver, task: localText('Zum Spielfeld aufdrehen.', 'Se retourner vers le jeu.') },
    ],
    ball,
    opponents: defendsCorner ? [{ id: 'gegner-1', position: receiver }] : [],
    steps: [{ label: localText('Kurzer Pass', 'Passe courte'), arrows: [{ id: 'pass-1', kind: 'pass', from: ball, to: receiver }] }],
    uncertainties: [],
    suggestions: [],
  };
  return JSON.stringify(draft, null, 2);
}

function LibraryExamples({ teamId, category }: { teamId: string; category: AiDraftCategory }) {
  const { data: templates } = useListTemplates();
  const examples = sortTemplates((templates ?? []).filter(template => template.category === category)).slice(0, 3).map(localTemplate);
  if (examples.length === 0) return null;
  return (
    <section className="space-y-1 rounded-lg border border-border px-3 py-2" aria-label={localText('Passende SETPIECE-Vorlagen', 'Modèles SETPIECE similaires')}>
      <h3 className="text-sm font-semibold">{localText('Passende SETPIECE-Vorlagen', 'Modèles SETPIECE similaires')}</h3>
      <ul className="space-y-1">
        {examples.map(template => <li key={template.id} className="text-sm">
          <a href={`${import.meta.env.BASE_URL}teams/${encodeURIComponent(teamId)}/templates?vorlage=${encodeURIComponent(template.id)}`}
            target="_blank" rel="noopener noreferrer" aria-label={`${template.title} (${localText('neuer Tab', 'nouvel onglet')})`}
            className="inline-flex min-h-10 items-center break-words text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {template.title}
          </a>
        </li>)}
      </ul>
    </section>
  );
}

type ImportTarget = { setPieceId: string; category: AiDraftCategory; roles: ExistingDraftRole[]; beforeSave: () => Promise<number> };
type ImportProps = {
  teamId: string;
  status: AiDraftStatus;
  trigger: ReactElement;
  variant?: ImportTarget;
  onSaved: (result: AiDraftResult) => void | Promise<void>;
};

export function AiDraftImport({ trigger, ...props }: ImportProps) {
  const [open, setOpen] = useState(false);
  const saving = useRef(false);

  return (
    <Dialog open={open} onOpenChange={nextOpen => { if (!saving.current) setOpen(nextOpen); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent closeLabel={localText('Schliessen', 'Fermer')} className="max-h-[95dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-x-hidden overflow-y-auto rounded-xl p-4 sm:p-6 lg:max-w-4xl">
        <DialogHeader className="pr-9 text-left">
          <DialogTitle>{props.variant ? localText('Variante mit KI importieren', 'Importer une variante avec l’IA') : localText('Standard mit KI importieren', 'Importer une combinaison avec l’IA')}</DialogTitle>
          <DialogDescription>{props.variant ? localText('Übertrage eine Skizze und ordne die erkannten Rollen zu.', 'Importez un croquis et associez les rôles reconnus.') : localText('Übertrage eine Ecke, einen Freistoss oder einen Einwurf als privaten Entwurf in den Editor.', 'Importez un corner, un coup franc ou une touche dans l’éditeur en brouillon privé.')}</DialogDescription>
        </DialogHeader>
        <details className="group rounded-xl border border-border bg-muted/20">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-xl px-3.5 text-sm font-medium transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span className="flex size-6 items-center justify-center rounded-full bg-primary/15 text-primary"><Play className="size-3" aria-hidden="true" /></span>
            {localText('So funktioniert der Import', 'Comment fonctionne l’import')}
            <span className="text-xs font-normal text-muted-foreground">{localText('Kurze Animation', 'Courte animation')}</span>
            <ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="border-t border-border p-3 sm:p-4"><KiSteps guide="import" /></div>
        </details>
        {open && <ImportForm {...props} close={() => setOpen(false)} setSaving={busy => { saving.current = busy; }} />}
      </DialogContent>
    </Dialog>
  );
}

function ImportForm({ teamId, status, variant, onSaved, close, setSaving }: Omit<ImportProps, 'trigger'> & {
  close: () => void;
  setSaving: (busy: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [source, setSource] = useState<'photo' | 'text'>(status.photoEnabled ? 'photo' : 'text');
  const [category, setCategory] = useState<AiDraftCategory>(variant?.category ?? aiDraftCategories[0]);
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const [text, setText] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File>();
  const [crop, setCrop] = useState<AiDraftCrop>(noCrop);
  const [rotation, setRotation] = useState(0);
  const [image, setImage] = useState<AiDraftImage>();
  const [imageError, setImageError] = useState('');
  const [draft, setDraft] = useState<AiDraft>();
  const [roleMap, setRoleMap] = useState<Record<string, string>>({});
  const [selectedSuggestions, setSelectedSuggestions] = useState<string[]>([]);
  const [busy, setBusy] = useState<'analyzing' | 'saving'>();
  const [error, setError] = useState('');
  const analysis = useRef<AbortController | null>(null);
  const saveInProgress = useRef(false);
  const lastAnalyze = useRef<{ key: string; id: string } | undefined>(undefined);
  const saveId = useRef('');
  const expectedVersion = useRef<number | undefined>(undefined);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewing = !!draft;
  const analyzeButton = useRef<HTMLButtonElement>(null);
  const inputText = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1').trim();
  const textIsJson = inputText.startsWith('{');
  const canUseFreeText = status.freeTextEnabled ?? status.photoEnabled;
  const throwIn = kindOf(category) === 'throw_in';
  const sourceImage = image && `data:${image.mimeType};base64,${image.data}`;

  useEffect(() => () => analysis.current?.abort(), []);

  // Im Effekt statt im nächsten Bild: Auf einem langsamen Gerät steht der Entwurf dann noch nicht da.
  useEffect(() => {
    if (!reviewing) return;
    reviewHeading.current?.closest('[role="dialog"]')?.scrollTo({ top: 0 });
    reviewHeading.current?.focus({ preventScroll: true });
  }, [reviewing]);

  useEffect(() => {
    if (!file) return;
    let disposed = false;
    const timer = window.setTimeout(() => {
      void prepareAiDraftImage(file, crop, rotation).then(prepared => {
        if (!disposed) setImage(prepared);
      }, problem => {
        if (!disposed) setImageError(problem instanceof Error ? problem.message : localText('Das Bild konnte nicht vorbereitet werden.', 'L’image n’a pas pu être préparée.'));
      });
    }, 120);
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [file, crop, rotation]);

  const analysisInput = {
    category,
    direction,
    ...(notes.trim() ? { notes: notes.trim() } : {}),
    ...(source === 'photo' ? { image } : { text: inputText }),
  };
  // Same source and options reuse the request ID after a timeout or abort.
  const analysisKey = JSON.stringify(analysisInput);
  const canAnalyze = (source === 'photo' ? !!image : Boolean(inputText) && (canUseFreeText || textIsJson))
    && (status.remaining > 0 || lastAnalyze.current?.key === analysisKey);
  const canSave = !!draft?.title.trim() && draft.roles.every(role => role.name.trim())
    && (!variant || draft.roles.every(role => !!roleMap[role.id]));

  function changeSource(nextSource: typeof source) {
    setSource(nextSource);
    setError('');
  }

  function cancelAnalysis() {
    analysis.current?.abort();
    analysis.current = null;
    setBusy(undefined);
    setError('');
    requestAnimationFrame(() => analyzeButton.current?.focus());
  }

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (!canAnalyze || analysis.current) return;
    if (lastAnalyze.current?.key !== analysisKey) lastAnalyze.current = { key: analysisKey, id: crypto.randomUUID() };
    const abort = new AbortController();
    analysis.current = abort;
    setError('');
    setBusy('analyzing');
    try {
      const result = await analyzeAiDraft(teamId, { ...analysisInput, requestId: lastAnalyze.current.id }, abort.signal);
      if (abort.signal.aborted) return;
      setDraft(variant ? { ...result, title: result.title.slice(0, 80) } : result);
      setRoleMap({});
      setSelectedSuggestions([]);
      saveId.current = crypto.randomUUID();
      expectedVersion.current = undefined;
    } catch (problem) {
      if (!abort.signal.aborted) {
        if (problem instanceof AiDraftRequestError && ([422, 499, 503].includes(problem.status) || problem.code === 'analysis_retry')) lastAnalyze.current = undefined;
        setError(problem instanceof Error ? problem.message : localText('Die Analyse ist fehlgeschlagen.', 'L’analyse a échoué.'));
      }
    } finally {
      if (analysis.current === abort) {
        analysis.current = null;
        setBusy(undefined);
      }
      void queryClient.invalidateQueries({ queryKey: ['ai-draft-status', teamId] });
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || !canSave || saveInProgress.current) return;
    saveInProgress.current = true;
    setSaving(true);
    setBusy('saving');
    setError('');
    try {
      if (variant && expectedVersion.current === undefined) expectedVersion.current = await variant.beforeSave();
      const result = await saveAiDraft(teamId, {
        draft, requestId: saveId.current, acceptedSuggestionIds: selectedSuggestions,
      }, variant ? { setPieceId: variant.setPieceId, roleMap, expectedVersion: expectedVersion.current } : undefined);
      await onSaved(result);
      close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : localText('Der Entwurf konnte nicht gespeichert werden.', 'Le brouillon n’a pas pu être enregistré.'));
    } finally {
      setBusy(undefined);
      setSaving(false);
      saveInProgress.current = false;
    }
  }

  const resetImage = () => { setImage(undefined); setImageError(''); };

  return draft ? (
    <form onSubmit={event => void save(event)} className="min-w-0 space-y-4">
      <h2 ref={reviewHeading} tabIndex={-1} className="sr-only">{localText('Entwurf prüfen', 'Vérifier le brouillon')}</h2>
      <DraftReview draft={draft} onDraftChange={setDraft} sourceImage={source === 'photo' ? sourceImage : undefined}
        existingRoles={variant?.roles} roleMap={roleMap} onRoleMapChange={setRoleMap} selectedSuggestions={selectedSuggestions}
        onSuggestionsChange={setSelectedSuggestions} busy={busy === 'saving'} />
      {!busy && <LibraryExamples teamId={teamId} category={draft.category} />}
      {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
      <div className="sticky bottom-0 z-10 -mb-4 flex flex-wrap justify-end gap-2 border-t border-border bg-card pb-4 pt-3 sm:static sm:mb-0 sm:pb-0">
        <Button variant="outline" type="button" className="min-h-11 flex-1 sm:flex-none" disabled={!!busy} onClick={() => {
          setDraft(undefined);
          setError('');
          requestAnimationFrame(() => analyzeButton.current?.focus());
        }}>{localText('Zur Quelle', 'Retour à la source')}</Button>
        <Button type="submit" className="min-h-11 flex-1 sm:flex-none" disabled={!canSave || !!busy}>
          {busy === 'saving' && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
          {busy === 'saving' ? localText('Wird gespeichert …', 'Enregistrement…') : variant ? localText('Variante übernehmen', 'Importer la variante') : localText('Als Entwurf übernehmen', 'Enregistrer comme brouillon')}
        </Button>
      </div>
    </form>
  ) : (
    <form onSubmit={event => void analyze(event)} className="min-w-0 space-y-4">
      <fieldset disabled={!!busy} className="min-w-0 space-y-4">
        {status.photoEnabled && status.textEnabled && <div role="group" aria-label={localText('Quelle', 'Source')} className="flex flex-wrap gap-2">
          <Button type="button" variant={source === 'photo' ? 'default' : 'outline'} aria-pressed={source === 'photo'} className="min-h-11 flex-1 sm:flex-none" onClick={() => changeSource('photo')}><Camera className="mr-2 size-4" /> {localText('Foto', 'Photo')}</Button>
          <Button type="button" variant={source === 'text' ? 'default' : 'outline'} aria-pressed={source === 'text'} className="min-h-11 flex-1 sm:flex-none" onClick={() => changeSource('text')}><FileText className="mr-2 size-4" /> {localText('Text', 'Texte')}</Button>
        </div>}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <p id="ai-category-label" className="text-sm font-semibold">{localText('Standardtyp', 'Type de combinaison')}</p>
            <Select value={category} disabled={!!variant} onValueChange={value => {
              const next = aiDraftCategories.find(item => item === value);
              if (next) setCategory(next);
            }}>
              <SelectTrigger aria-labelledby="ai-category-label" className="min-h-11 w-full rounded-lg bg-background px-3.5 text-left text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="z-[70] rounded-xl">
                {aiDraftCategories.map(item => <SelectItem key={item} value={item} className="min-h-10 rounded-md text-sm">{categoryLabel(item)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <p id="ai-direction-label" className="text-sm font-semibold">{throwIn ? localText('Angriffsrichtung in der Quelle', 'Sens de l’attaque dans la source') : localText('Tor in der Quelle', 'But dans la source')}</p>
            <Select value={direction} onValueChange={value => setDirection(value === 'down' ? 'down' : 'up')}>
              <SelectTrigger aria-labelledby="ai-direction-label" className="min-h-11 w-full rounded-lg bg-background px-3.5 text-left text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="z-[70] rounded-xl">
                <SelectItem value="up" className="min-h-10 rounded-md text-sm">{localText('Oben im Bild', 'Vers le haut')}</SelectItem>
                <SelectItem value="down" className="min-h-10 rounded-md text-sm">{localText('Unten im Bild', 'Vers le bas')}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{throwIn ? localText('In welche Richtung greift dein Team in der Skizze an?', 'Dans quel sens votre équipe attaque-t-elle sur le croquis ?') : localText('Auf welcher Seite der Skizze liegt das Tor?', 'De quel côté du croquis se trouve le but ?')}</p>
          </div>
        </div>

        {source === 'photo' ? <div className="space-y-3">
          <label className="block space-y-1 text-sm font-semibold">
            <span>{localText('Foto aufnehmen oder auswählen', 'Prendre ou choisir une photo')}</span>
            <Input type="file" accept="image/jpeg,image/png,image/webp" className="h-auto min-h-11" onChange={event => {
              resetImage();
              setFile(event.target.files?.[0]);
              setCrop(noCrop);
              setRotation(0);
              setError('');
            }} />
            <span className="block text-xs font-normal text-muted-foreground">{localText('JPG, PNG oder WebP · der Strafraum muss ganz zu sehen sein', 'JPG, PNG ou WebP · la surface de réparation doit être entièrement visible')}</span>
          </label>
          {file && <div className="space-y-2 rounded-lg border border-border bg-background/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{localText('Spielfeldausschnitt', 'Cadrage du terrain')}</h3>
              <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => {
                resetImage();
                setRotation(angle => (angle + 90) % 360);
                setCrop(current => ({ left: current.bottom, right: current.top, top: current.left, bottom: current.right }));
              }}><RotateCw className="mr-1.5 size-4" /> {localText('Drehen', 'Pivoter')}</Button>
            </div>
            {sourceImage ? <img className="max-h-56 w-full rounded object-contain" src={sourceImage} alt={localText('Ausschnitt der Skizze für die Analyse', 'Partie du croquis à analyser')} /> :
              imageError ? <p role="alert" className="text-sm text-destructive">{imageError}</p> :
              <p role="status" className="text-sm text-muted-foreground">{localText('Bild wird vorbereitet …', 'Préparation de l’image…')}</p>}
            <details>
              <summary className="min-h-10 cursor-pointer py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{localText('Ränder zuschneiden', 'Rogner les bords')}</summary>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {(Object.entries(cropLabels) as [keyof AiDraftCrop, string][]).map(([side, label]) => (
                  <label key={side} className="min-w-0 text-xs text-muted-foreground">
                    <span>{label} <span className="tabular-nums">{crop[side]} %</span></span>
                    <input type="range" min="0" max="40" step="2" value={crop[side]} className="block min-h-8 w-full accent-primary"
                      onChange={event => { resetImage(); setCrop({ ...crop, [side]: Number(event.target.value) }); }} />
                  </label>
                ))}
              </div>
            </details>
          </div>}
          <label className="block space-y-1 text-sm font-semibold">
            <span>{localText('Hinweis für die Analyse', 'Indication pour l’analyse')} <span className="font-normal text-muted-foreground">{localText('(optional)', '(facultatif)')}</span></span>
            <Textarea value={notes} maxLength={1000} rows={2} placeholder={localText('Z. B. Gestrichelte Pfeile sind Laufwege.', 'P. ex. : les flèches en pointillé sont des courses.')} onChange={event => setNotes(event.target.value)} />
          </label>
        </div> : <div className="space-y-3">
          {!canUseFreeText && <div className="flex gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary"><Braces className="size-4" aria-hidden="true" /></span>
            <div className="min-w-0 text-sm">
              <p className="font-semibold">{localText('Fertigen Entwurf einfügen', 'Coller un brouillon existant')}</p>
              <p className="mt-0.5 text-muted-foreground">{localText('Füge hier einen Entwurf im JSON-Format ein, zum Beispiel aus Claude. Der Foto-Import ist für dein Team noch nicht aktiviert.', 'Collez ici un brouillon au format JSON, par exemple depuis Claude. L’import de photos n’est pas encore activé pour votre équipe.')}</p>
            </div>
          </div>}
          <div className="space-y-1.5">
            <label htmlFor="ai-draft-text" className="block text-sm font-semibold">{canUseFreeText ? localText('Ablauf beschreiben oder Entwurf einfügen', 'Décrire le déroulement ou coller un brouillon') : localText('Entwurf', 'Brouillon')}</label>
            <Textarea id="ai-draft-text" value={text} required maxLength={24000} rows={7} onChange={event => setText(event.target.value)}
              className={`rounded-xl bg-background px-3.5 py-3 text-sm ${canUseFreeText ? '' : 'font-mono text-xs leading-relaxed'}`}
              placeholder={canUseFreeText ? localText('Z. B. Ecke links: Kurzer Pass zur ersten Anspielstation, während der zweite Spieler zum Pfosten läuft.', 'P. ex. corner à gauche : passe courte vers le premier relais pendant que le deuxième joueur court au poteau.') : '{ "title": "Kurze Ecke", … }'} />
            {canUseFreeText && <p className="text-xs text-muted-foreground">{localText('Beschreibe Ausgangspositionen, Pässe und Laufwege für bis zu drei Phasen.', 'Décrivez les positions de départ, les passes et les courses, en trois phases au maximum.')}</p>}
            {!text.trim() && <Button type="button" variant="outline" size="sm" className="min-h-10 rounded-lg" onClick={() => setText(jsonExample(category))}><Braces className="mr-1.5 size-4" aria-hidden="true" />{localText('Beispiel einfügen', 'Insérer un exemple')}</Button>}
          </div>
        </div>}
      </fieldset>

      {status.limit > 0 && <p className="inline-flex w-fit items-center gap-2 rounded-full bg-muted/50 px-3 py-1 text-xs text-muted-foreground"><span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />{status.remaining} {localText('von', 'sur')} {status.limit} {localText('Analysen diesen Monat', 'analyses ce mois-ci')}</p>}
      {busy === 'analyzing' && <p role="status" className="text-sm text-muted-foreground">{source === 'photo' ? localText('Die Skizze wird gelesen …', 'Lecture du croquis…') : localText('Der Entwurf wird vorbereitet …', 'Préparation du brouillon…')}</p>}
      {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
        {busy === 'analyzing' && <Button type="button" variant="outline" onClick={cancelAnalysis} className="min-h-11">{localText('Analyse abbrechen', 'Annuler l’analyse')}</Button>}
        <Button ref={analyzeButton} type="submit" className="min-h-11" disabled={!canAnalyze || !!busy}>
          {busy === 'analyzing' && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
          {busy === 'analyzing' ? localText('Bitte warten …', 'Veuillez patienter…') : error ? localText('Erneut versuchen', 'Réessayer') : localText('Vorschau erstellen', 'Créer l’aperçu')}
        </Button>
      </div>
    </form>
  );
}
