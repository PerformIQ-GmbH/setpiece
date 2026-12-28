import { LANG } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { SetPieceStage } from '@/components/SetPieceStage';
import { REDUCED_MOTION } from '@/components/editor/pathUtils';
import { demoPlayers, demoSetPiece } from '@/lib/demo-fixture';

const steps = demoSetPiece.boardData.steps;
const PHASE_MS = 1900;
/** Hold each phase briefly so the next pass is readable, and the finish a little longer. */
const HOLD_MS = 450;
const END_MS = 2200;
const total = steps.length * (PHASE_MS + HOLD_MS) + END_MS;

/** The lead set piece plays by itself. Visitors who prefer less motion see the whole routine as a still drawing. */
export function HeroBoard() {
  const card = useRef<HTMLElement>(null);
  const [playing, setPlaying] = useState(!REDUCED_MOTION);
  const [started, setStarted] = useState(!REDUCED_MOTION);
  const [visible, setVisible] = useState(true);
  const [time, setTime] = useState(0);

  useEffect(() => {
    if (!card.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(card.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // The first frame can carry a timestamp from just before `last`.
      const passed = Math.max(0, Math.min(now - last, 100));
      last = now;
      setTime(value => (value + passed) % total);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, visible]);

  const index = Math.min(steps.length - 1, Math.floor(time / (PHASE_MS + HOLD_MS)));
  const progress = Math.max(0, Math.min(1, (time - index * (PHASE_MS + HOLD_MS) - HOLD_MS / 2) / PHASE_MS));

  return <section ref={card} aria-label={LANG === 'fr' ? 'Exemple de combinaison sur corner' : 'Beispiel einer Eckenvariante'} className="overflow-hidden rounded-xl border border-border bg-card">
    <SetPieceStage piece={demoSetPiece} players={demoPlayers} stepIndex={started ? index : undefined} progress={progress} className="block aspect-[10/7] w-full"
      label={LANG === 'fr' ? 'Tableau tactique : le 7 joue le corner à deux avec le 10, qui remet en retrait au 8 à l’entrée de la surface. Le 8 centre dans la course du 9, qui reprend de la tête vers le but.' : 'Taktiktafel: Die 7 spielt die Ecke kurz auf die 10, die 10 legt an die Strafraumkante auf die 8 ab, die 8 flankt in den Lauf der 9, die 9 köpft aufs Tor.'} />
    <div className="flex items-center gap-3 border-t border-border px-4 py-3 sm:px-5">
      <button type="button" onClick={() => { setStarted(true); setPlaying(value => !value); }} aria-label={playing ? (LANG === 'fr' ? 'Mettre l’animation en pause' : 'Animation pausieren') : (LANG === 'fr' ? 'Lire l’animation' : 'Animation abspielen')}
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border text-foreground hover:bg-secondary">
        {playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="ml-0.5 size-4" aria-hidden="true" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{started ? `${index + 1}. ${steps[index].label}` : demoSetPiece.title}</p>
        <div aria-hidden="true" className="mt-2 flex gap-1">
          {steps.map((step, position) => <span key={step.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(!started || position > index ? 0 : position < index ? 1 : progress) * 100}%` }} />
          </span>)}
        </div>
      </div>
    </div>
    <Link href="/demo" className="flex min-h-12 items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm font-semibold text-primary hover:bg-primary/5 sm:px-5">
      {LANG === 'fr' ? 'Tester ce corner' : 'Diese Ecke selbst ausprobieren'} <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
    </Link>
  </section>;
}
