import { localText } from '@/lib/frEditor';
import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, Lightbulb, Loader2 } from 'lucide-react';
import type { SetPieceTemplate } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SetPieceThumbnail } from '@/components/SetPieceThumbnail';
import type { BoardData, BoardVariant } from '@/components/editor/types';
import { VideoClipList } from '@/components/VideoClips';
import { AGAINST_LABELS, categoryLabel } from '@/lib/templateLabels';
import { LevelBadge, Pill } from './TemplateCard';

function stepLabels(variant: BoardVariant | undefined): string[] {
  const steps = Array.isArray(variant?.steps) ? variant.steps.filter(Boolean) : [];
  return steps.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((s, i) => s.label || `Schritt ${i + 1}`);
}

const segment = (active: boolean) =>
  `min-h-10 flex-1 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-white'}`;

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-white/[0.03] p-3">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm text-white">{children}</dd>
    </div>
  );
}

/** Everything a coach needs to decide: the real scene, the drawing step by step, pros and cons, who it suits. */
export function TemplateDetail({ template, onClose, onUse, busy, useLabel = localText("Für mein Team übernehmen", "Utiliser pour mon équipe") }: {
  template: SetPieceTemplate | null;
  onClose: () => void;
  onUse: (t: SetPieceTemplate) => void;
  busy?: boolean;
  useLabel?: string;
}) {
  const hasClip = !!template?.media?.length;
  const [view, setView] = useState<'video' | 'board'>('video');
  const [variantId, setVariantId] = useState<string | null>(null);
  const [step, setStep] = useState<number | null>(null);
  useEffect(() => {
    setView(template?.media?.length ? 'video' : 'board');
    setVariantId(null);
    setStep(null);
  }, [template?.id]);

  const boardData = template?.boardData as Partial<BoardData> | null | undefined;
  const variants = Array.isArray(boardData?.variants) ? boardData.variants.filter(Boolean) : [];
  const variant = variants.find(item => item.id === (variantId ?? boardData?.defaultVariantId)) ?? variants[0];
  const hasVariants = variants.length > 1;
  const showAssignments = hasVariants && Array.isArray(variant?.entities) && variant.entities.some(entity => entity?.type === 'opponent' && entity.label);
  const steps = stepLabels(variant);
  const p = template?.profile;
  return (
    <Dialog open={!!template} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-2xl gap-0 overflow-y-auto p-0 sm:p-0">
        {template && (
          <>
            <DialogHeader className="space-y-1 p-5 pr-14 text-left">
              <DialogTitle className="text-xl font-bold leading-snug">{template.title}</DialogTitle>
              <DialogDescription>{categoryLabel(template.category)} · {template.defaultRoles?.length ?? 0} {localText("Spieler", "joueurs")}</DialogDescription>
            </DialogHeader>

            <div className="space-y-5 px-5 pb-5">
              {hasClip && (
                <div role="tablist" aria-label={localText("Ansicht", "Vue")} className="flex gap-1 rounded-xl bg-white/[0.05] p-1">
                  <button type="button" role="tab" aria-selected={view === 'video'} className={segment(view === 'video')} onClick={() => setView('video')}>{localText("Echte Szene", "Vidéo du match")}</button>
                  <button type="button" role="tab" aria-selected={view === 'board'} className={segment(view === 'board')} onClick={() => setView('board')}>{localText("Zeichnung", "Schéma")}</button>
                </div>
              )}

              {view === 'video' && hasClip
                ? <VideoClipList clips={template.media!} />
                : (
                  <div className="space-y-2">
                    {hasVariants && (
                      <div className="flex flex-wrap gap-1 rounded-xl bg-white/[0.05] p-1" role="group" aria-label={localText("Variante der Zeichnung", "Variante")}>
                        {variants.map((item, index) => (
                          <button key={item.id} type="button" aria-pressed={variant?.id === item.id} className={segment(variant?.id === item.id)}
                            onClick={() => {
                              if (item.id === variant?.id) return;
                              setVariantId(item.id);
                              setStep(null);
                            }}>
                            {item.name || `Variante ${index + 1}`}
                          </button>
                        ))}
                      </div>
                    )}
                    {hasVariants && (variant?.recognitionCue || variant?.teamSignal) && (
                      <dl className="space-y-2 rounded-xl border border-white/[0.06] p-3 text-sm">
                        {variant.recognitionCue && <div><dt className="font-semibold text-white">{localText("Erkennung", "Indice")}</dt><dd className="text-muted-foreground">{variant.recognitionCue}</dd></div>}
                        {variant.teamSignal && <div><dt className="font-semibold text-white">{localText("Teamsignal", "Signal")}</dt><dd className="text-muted-foreground">{variant.teamSignal}</dd></div>}
                      </dl>
                    )}
                    <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-[#102e28]">
                      <SetPieceThumbnail
                        boardData={boardData} category={template.category} roles={template.defaultRoles} imageUrl={template.previewImageUrl}
                        variantId={variant?.id} showAssignments={showAssignments}
                        stepIndex={step} className="block aspect-[4/3] w-full"
                        label={`Zeichnung: ${template.title}${hasVariants && variant?.name ? `, ${variant.name}` : ''}${step !== null && steps[step] ? `, ${steps[step]}` : ''}`}
                      />
                    </div>
                    {steps.length > 1 && (
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label={localText("Schritt der Zeichnung", "Étape du schéma")}>
                        <button type="button" aria-pressed={step === null} onClick={() => setStep(null)} className={`min-h-9 rounded-lg border px-3 text-xs font-semibold ${step === null ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground'}`}>{localText("Überblick", "Vue d’ensemble")}</button>
                        {steps.map((label, i) => (
                          <button key={i} type="button" aria-pressed={step === i} onClick={() => setStep(i)} className={`min-h-9 rounded-lg border px-3 text-xs font-semibold ${step === i ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground'}`}>
                            {i + 1}. {label}
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {showAssignments ? localText("Grüne Nummern entsprechen der Rollenliste. Rot mit A markiert die Angreifer, TW den Torwart. Gestrichelt sind Läufe, weiss ist der Ballweg.", "Les numéros verts correspondent aux rôles. En rouge, A indique les attaquants et TW le gardien. Les pointillés indiquent les courses et le blanc le trajet du ballon.") : localText("Grün: Läufe. Weiss: Weg des Balls. Rot: Gegner. Die Zeichnung ist eine Vorlage, du passt sie im Editor an dein Team an.", "Les courses sont en vert, le trajet du ballon en blanc et les adversaires en rouge. Adaptez le schéma à votre équipe dans l’éditeur.")}
                    </p>
                  </div>
                )}

              {p && (
                <>
                  <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <Fact label="Niveau"><LevelBadge level={p.level} /></Fact>
                    <Fact label={localText("Aufwand", "Préparation")}>{p.effort}</Fact>
                    <Fact label="Junioren">{p.juniors ? localText("Gut geeignet", "Adapté") : localText("Eher für Erwachsene", "Plutôt pour adultes")}</Fact>
                    <Fact label={localText("Kopfball", "Jeu de tête")}>{p.needsHeader ? localText("Wird gebraucht", "Nécessaire") : localText("Nicht nötig", "Facultatif")}</Fact>
                    <Fact label={localText("Passt gegen", "Efficace contre")}>{p.against.length ? <span className="flex flex-wrap gap-1">{p.against.map(a => <Pill key={a}>{AGAINST_LABELS[a]}</Pill>)}</span> : localText("Kein bestimmter Gegner", "Pas d’adversaire particulier")}</Fact>
                    <Fact label={localText("Spieler", "joueurs")}>{template.defaultRoles?.length ?? 0} {localText("Rollen", "rôles")}</Fact>
                  </dl>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <section aria-labelledby="tpl-pros" className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4">
                      <h3 id="tpl-pros" className="mb-2 text-sm font-bold text-emerald-300">{localText("Vorteile", "Avantages")}</h3>
                      <ul className="space-y-2 text-sm text-foreground">
                        {p.pros.map((line, i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-400" aria-hidden="true" />{line}</li>)}
                      </ul>
                    </section>
                    <section aria-labelledby="tpl-cons" className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-4">
                      <h3 id="tpl-cons" className="mb-2 text-sm font-bold text-amber-300">{localText("Nachteile und Voraussetzungen", "Limites et conditions")}</h3>
                      <ul className="space-y-2 text-sm text-foreground">
                        {p.cons.map((line, i) => <li key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" aria-hidden="true" />{line}</li>)}
                      </ul>
                    </section>
                  </div>

                  <p className="flex gap-2 rounded-xl border border-primary/25 bg-primary/[0.07] p-4 text-sm text-foreground">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span><strong className="text-primary">{localText("Wichtigster Hinweis:", "Point clé")} </strong>{p.tip}</span>
                  </p>
                </>
              )}

              {template.description && (
                <section aria-labelledby="tpl-how">
                  <h3 id="tpl-how" className="mb-1 text-sm font-bold text-white">{localText("So funktioniert es", "Déroulement")}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{template.description}</p>
                </section>
              )}

              {template.coachingNote && (
                <section aria-labelledby="tpl-coach">
                  <h3 id="tpl-coach" className="mb-1 text-sm font-bold text-white">{localText("Coaching-Hinweis", "Conseil de l’entraîneur")}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{template.coachingNote}</p>
                </section>
              )}

              {!!template.defaultRoles?.length && (
                <details className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
                  <summary className="min-h-11 cursor-pointer list-none px-4 py-3 text-sm font-bold text-white">{localText("Rollen (", "Rôles (")}{template.defaultRoles.length})</summary>
                  <ul className="space-y-2 px-4 pb-4 text-sm">
                    {template.defaultRoles.map((r, i) => {
                      const task = hasVariants && r.id ? variant?.roleTasks?.[r.id] : undefined;
                      const description = task?.description ?? r.description;
                      const coachingPoint = task?.coachingPoint ?? r.coachingPoint;
                      return (
                        <li key={r.id ?? i}>
                          <span className="font-semibold text-white">{showAssignments && <span className="text-primary">{i + 1}. </span>}{r.name}</span>
                          {description && <span className="text-muted-foreground">: {description}</span>}
                          {coachingPoint && <span className="block text-xs text-muted-foreground">{localText("Tipp:", "Conseil")} {coachingPoint}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}

              {p && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {p.basis === 'research'
                    ? localText("Teile dieser Einschätzung stützen sich auf die Quellen unten, der Rest ist Einordnung von SETPIECE (KI-gestützt). Profiliga-Beispiele sind keine Erfolgsgarantie für dein Team.", "Cette analyse repose en partie sur les sources ci-dessous et sur l’interprétation de SETPIECE avec l’aide de l’IA. Les exemples professionnels ne garantissent aucun résultat pour votre équipe.")
                    : localText("Einschätzung von SETPIECE, KI-gestützt aus der Videoszene und der Trainingslehre. Sie ersetzt keine Trainerentscheidung und verspricht keine Tore.", "Analyse de SETPIECE assistée par IA à partir de la vidéo et des principes d’entraînement. Elle ne remplace pas votre jugement et ne garantit pas de but.")}
                  {!!p.sources?.length && (
                    <span className="mt-1 block">{localText("Quellen:", "Sources")} {p.sources.map((s, i) => (
                      <span key={s.url}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-white">{s.label}</a></span>
                    ))}</span>
                  )}
                </p>
              )}
            </div>

            <div className="sticky bottom-0 border-t border-white/[0.08] bg-card/95 p-4 backdrop-blur">
              <Button type="button" className="min-h-12 w-full text-base" onClick={() => onUse(template)} disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <>{useLabel} <ArrowRight className="ml-2 size-4" /></>}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
