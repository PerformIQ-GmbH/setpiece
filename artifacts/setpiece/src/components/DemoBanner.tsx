import { localText } from '../lib/frEditor.ts';
import { Link, useLocation } from 'wouter';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { demoSetPiece, demoTeam } from '@/lib/demo-fixture';
import { useDemoStore } from '@/lib/demoStore';

/** The three parts of the demo. Every step is open at any time; the ticks only show what was already tried. */
export function DemoBanner({ setPieceId = demoSetPiece.id }: { setPieceId?: string }) {
  const [location] = useLocation();
  const boards = useDemoStore(state => state.boards);
  const status = useDemoStore(state => state.status);
  const base = `/demo/teams/${demoTeam.id}`;
  const answered = Object.values(status).some(value => value === 'passed' || value === 'needs_review');
  const steps = [
    { label: localText('Tafel', "Tableau"), hint: localText('Variante anpassen', "Adapter la variante"), href: `${base}/set-pieces/${setPieceId}/editor`, active: location.endsWith('/editor'), done: Object.keys(boards).length > 0 },
    { label: localText('Spieler', "Joueur"), hint: localText('Aufgabe lösen', "Réaliser la mission"), href: `${base}/set-pieces/${setPieceId}/player`, active: location.endsWith('/player'), done: answered },
    { label: localText('Trainer', "Entraîneur"), hint: localText('Rückmeldung sehen', "Voir le bilan"), href: `${base}/readiness`, active: location.endsWith('/readiness'), done: false },
  ];
  return <div className="z-50 flex shrink-0 items-center gap-2 border-b border-border bg-card px-2 sm:gap-4 sm:px-4">
    <p className="hidden shrink-0 text-xs text-muted-foreground lg:block">{localText("Demo mit erfundenem Team.", "Démo avec une équipe fictive.")}<br />{localText("Nichts wird gespeichert.", "Rien n’est enregistré.")}</p>
    <nav aria-label={localText("Demo-Schritte", "Étapes de la démo")} className="flex min-w-0 flex-1 justify-start gap-1 lg:justify-center">
      {steps.map((step, index) => <Link key={step.label} href={step.href} aria-current={step.active ? 'step' : undefined}
        className={cn('flex min-h-12 items-center gap-2 border-b-2 px-1 text-xs sm:px-3 sm:text-sm', step.active ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
        <span aria-hidden="true" className={cn('hidden size-5 items-center justify-center rounded-full text-[11px] font-bold min-[360px]:flex', step.active || step.done ? 'bg-primary text-primary-foreground' : 'bg-secondary')}>
          {step.done && !step.active ? <Check className="size-3" /> : index + 1}
        </span>
        {step.label}<span className="hidden font-normal text-muted-foreground md:inline">{step.hint}</span>
      </Link>)}
    </nav>
    <Button asChild size="sm" className="h-9 shrink-0 px-3 text-xs"><Link href="/register"><span className="sm:hidden">{localText("Starten", "Démarrer")}</span><span className="hidden sm:inline">{localText("Kostenlos starten", "Commencer gratuitement")}</span></Link></Button>
  </div>;
}
