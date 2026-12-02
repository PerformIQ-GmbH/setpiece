import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useListTemplates } from '@workspace/api-client-react';
import { Camera, FileText, Loader2, RotateCw } from 'lucide-react';
import { KiSteps } from '@/components/KiSteps';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { categoryLabel, sortTemplates } from '@/lib/templateFilters';
import { AiDraftRequestError, aiDraftCategories, analyzeAiDraft, prepareAiDraftImage, saveAiDraft } from '@/lib/aiDraft';
import type { AiDraft, AiDraftCategory, AiDraftCrop, AiDraftImage, AiDraftResult, AiDraftStatus } from '@/lib/aiDraft';
import { DraftReview } from './DraftReview';
import type { ExistingDraftRole } from './DraftReview';

const noCrop = { left: 0, right: 0, top: 0, bottom: 0 };
const cropLabels = { left: 'Links', right: 'Rechts', top: 'Oben', bottom: 'Unten' };
const selectClass = 'min-h-11 w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function jsonExample(category: AiDraftCategory) {
  const left = category.endsWith('_left');
  const ball = { x: left ? 0.02 : 0.98, y: 0.03 };
  const receiver = { x: left ? 0.16 : 0.84, y: 0.16 };
  const defensive = category.startsWith('defensive');
  const draft: AiDraft = {
    title: defensive ? 'Kurze Ecke verteidigen' : 'Ecke kurz spielen',
    category,
    description: defensive ? 'Die erste Verteidigerin sichert den kurzen Pass.' : 'Der Ball geht flach zur ersten Anspielstation.',
    roles: defensive ? [{ id: 'absicherung', name: 'Kurze Absicherung', position: { x: receiver.x, y: 0.23 }, task: 'Empfängerin beim ersten Kontakt stellen.' }] : [
      { id: 'ausfuehrung', name: 'Ausführung', position: ball, task: 'Flach zur ersten Anspielstation passen.' },
      { id: 'empfang', name: 'Erste Anspielstation', position: receiver, task: 'Zum Spielfeld aufdrehen.' },
    ],
    ball,
    opponents: defensive ? [{ id: 'gegner-1', position: receiver }] : [],
    steps: [{ label: 'Kurzer Pass', arrows: [{ id: 'pass-1', kind: 'pass', from: ball, to: receiver }] }],
    uncertainties: [],
    suggestions: [],
  };
  return JSON.stringify(draft, null, 2);
}

function LibraryExamples({ teamId, category }: { teamId: string; category: AiDraftCategory }) {
  const { data: templates } = useListTemplates();
  const examples = sortTemplates((templates ?? []).filter(template => template.category === category)).slice(0, 3);
  if (examples.length === 0) return null;
  return (
    <section className="space-y-1 rounded-lg border border-border px-3 py-2" aria-label="Passende SETPIECE-Vorlagen">
      <h3 className="text-sm font-semibold">Passende SETPIECE-Vorlagen</h3>
      <ul className="space-y-1">
        {examples.map(template => <li key={template.id} className="text-sm">
          <a href={`${import.meta.env.BASE_URL}teams/${encodeURIComponent(teamId)}/templates?vorlage=${encodeURIComponent(template.id)}`}
            target="_blank" rel="noopener noreferrer" aria-label={`${template.title} (neuer Tab)`}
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
      <DialogContent closeLabel="Schliessen" className="max-h-[95dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-x-hidden overflow-y-auto rounded-xl p-4 sm:p-6 lg:max-w-4xl">
        <DialogHeader className="pr-9 text-left">
          <DialogTitle>{props.variant ? 'Variante mit KI importieren' : 'Standard mit KI importieren'}</DialogTitle>
          <DialogDescription>{props.variant ? 'Übertrage eine Ecke und ordne die erkannten Rollen zu.' : 'Übertrage eine Ecke als privaten Entwurf in den Editor.'}</DialogDescription>
        </DialogHeader>
        <details className="rounded-lg border border-border">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">So funktioniert der Import (Animation)</summary>
          <div className="border-t border-border p-3"><KiSteps guide="import" /></div>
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
  const analyzeButton = useRef<HTMLButtonElement>(null);
  const inputText = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1').trim();
  const textIsJson = inputText.startsWith('{');
  const canUseFreeText = status.freeTextEnabled ?? status.photoEnabled;
  const sourceImage = image && `data:${image.mimeType};base64,${image.data}`;

  useEffect(() => () => analysis.current?.abort(), []);

  useEffect(() => {
    if (!file) return;
    let disposed = false;
    const timer = window.setTimeout(() => {
      void prepareAiDraftImage(file, crop, rotation).then(prepared => {
        if (!disposed) setImage(prepared);
      }, problem => {
        if (!disposed) setImageError(problem instanceof Error ? problem.message : 'Das Bild konnte nicht vorbereitet werden.');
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
      requestAnimationFrame(() => {
        const heading = reviewHeading.current;
        heading?.closest('[role="dialog"]')?.scrollTo({ top: 0 });
        heading?.focus({ preventScroll: true });
      });
    } catch (problem) {
      if (!abort.signal.aborted) {
        if (problem instanceof AiDraftRequestError && ([422, 499, 503].includes(problem.status) || problem.code === 'analysis_retry')) lastAnalyze.current = undefined;
        setError(problem instanceof Error ? problem.message : 'Die Analyse ist fehlgeschlagen.');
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
      setError(problem instanceof Error ? problem.message : 'Der Entwurf konnte nicht gespeichert werden.');
    } finally {
      setBusy(undefined);
      setSaving(false);
      saveInProgress.current = false;
    }
  }

  const resetImage = () => { setImage(undefined); setImageError(''); };

  return draft ? (
    <form onSubmit={event => void save(event)} className="min-w-0 space-y-4">
      <h2 ref={reviewHeading} tabIndex={-1} className="sr-only">Entwurf prüfen</h2>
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
        }}>Zur Quelle</Button>
        <Button type="submit" className="min-h-11 flex-1 sm:flex-none" disabled={!canSave || !!busy}>
          {busy === 'saving' && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
          {busy === 'saving' ? 'Wird gespeichert …' : variant ? 'Variante übernehmen' : 'Als Entwurf übernehmen'}
        </Button>
      </div>
    </form>
  ) : (
    <form onSubmit={event => void analyze(event)} className="min-w-0 space-y-4">
      <fieldset disabled={!!busy} className="min-w-0 space-y-4">
        {status.photoEnabled && status.textEnabled && <div role="group" aria-label="Quelle" className="flex flex-wrap gap-2">
          <Button type="button" variant={source === 'photo' ? 'default' : 'outline'} aria-pressed={source === 'photo'} className="min-h-11 flex-1 sm:flex-none" onClick={() => changeSource('photo')}><Camera className="mr-2 size-4" /> Foto</Button>
          <Button type="button" variant={source === 'text' ? 'default' : 'outline'} aria-pressed={source === 'text'} className="min-h-11 flex-1 sm:flex-none" onClick={() => changeSource('text')}><FileText className="mr-2 size-4" /> Text</Button>
        </div>}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0 space-y-1 text-sm font-semibold">
            <span>Standardtyp</span>
            <select value={category} disabled={!!variant} onChange={event => {
              const next = aiDraftCategories.find(item => item === event.target.value);
              if (next) setCategory(next);
            }} className={selectClass}>
              {aiDraftCategories.map(item => <option key={item} value={item}>{categoryLabel(item)}</option>)}
            </select>
          </label>
          <label className="min-w-0 space-y-1 text-sm font-semibold">
            <span>Tor in der Quelle</span>
            <select value={direction} onChange={event => setDirection(event.target.value === 'down' ? 'down' : 'up')} className={selectClass}>
              <option value="up">Oben</option>
              <option value="down">Unten</option>
            </select>
          </label>
        </div>

        {source === 'photo' ? <div className="space-y-3">
          <label className="block space-y-1 text-sm font-semibold">
            <span>Foto aufnehmen oder auswählen</span>
            <Input type="file" accept="image/jpeg,image/png,image/webp" className="h-auto min-h-11" onChange={event => {
              resetImage();
              setFile(event.target.files?.[0]);
              setCrop(noCrop);
              setRotation(0);
              setError('');
            }} />
            <span className="block text-xs font-normal text-muted-foreground">JPG, PNG oder WebP · ein Bild mit sichtbarem Spielfeld</span>
          </label>
          {file && <div className="space-y-2 rounded-lg border border-border bg-background/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Spielfeldausschnitt</h3>
              <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => {
                resetImage();
                setRotation(angle => (angle + 90) % 360);
                setCrop(current => ({ left: current.bottom, right: current.top, top: current.left, bottom: current.right }));
              }}><RotateCw className="mr-1.5 size-4" /> Drehen</Button>
            </div>
            {sourceImage ? <img className="max-h-56 w-full rounded object-contain" src={sourceImage} alt="Ausschnitt der Skizze für die Analyse" /> :
              imageError ? <p role="alert" className="text-sm text-destructive">{imageError}</p> :
              <p role="status" className="text-sm text-muted-foreground">Bild wird vorbereitet …</p>}
            <details>
              <summary className="min-h-10 cursor-pointer py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Ränder zuschneiden</summary>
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
            <span>Hinweis für die Analyse <span className="font-normal text-muted-foreground">(optional)</span></span>
            <Textarea value={notes} maxLength={1000} rows={2} placeholder="Z. B. Gestrichelte Pfeile sind Laufwege." onChange={event => setNotes(event.target.value)} />
          </label>
        </div> : <div>
          <label className="block space-y-1 text-sm font-semibold">
            <span>{canUseFreeText ? 'Ablauf beschreiben oder Entwurf einfügen' : 'Entwurf als JSON einfügen'}</span>
            <Textarea value={text} required maxLength={24000} rows={6} onChange={event => setText(event.target.value)}
              placeholder={canUseFreeText ? 'Z. B. Ecke links: Kurzer Pass zur ersten Anspielstation, während der zweite Spieler zum Pfosten läuft.' : '{ "title": "Kurze Ecke", … }'} />
            {canUseFreeText && <span className="block text-xs font-normal text-muted-foreground">Beschreibe Ausgangspositionen, Pässe und Laufwege für bis zu drei Phasen.</span>}
          </label>
          {!text.trim() && <Button type="button" variant="ghost" size="sm" className="mt-1 min-h-10" onClick={() => setText(jsonExample(category))}>JSON-Beispiel einfügen</Button>}
        </div>}
      </fieldset>

      {status.limit > 0 && <p className="text-xs text-muted-foreground">{status.remaining} von {status.limit} Analysen verfügbar</p>}
      {busy === 'analyzing' && <p role="status" className="text-sm text-muted-foreground">{source === 'photo' ? 'Die Skizze wird gelesen …' : 'Der Entwurf wird vorbereitet …'}</p>}
      {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
        {busy === 'analyzing' && <Button type="button" variant="outline" onClick={cancelAnalysis} className="min-h-11">Analyse abbrechen</Button>}
        <Button ref={analyzeButton} type="submit" className="min-h-11" disabled={!canAnalyze || !!busy}>
          {busy === 'analyzing' && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
          {busy === 'analyzing' ? 'Bitte warten …' : error ? 'Erneut versuchen' : 'Vorschau erstellen'}
        </Button>
      </div>
    </form>
  );
}
