import { localText } from '../lib/frEditor.ts';
import { Link } from 'wouter';
import { CheckCircle2, CircleDashed, Eye, RotateCcw } from 'lucide-react';
import { DemoLayout } from '@/components/DemoLayout';
import { Button } from '@/components/ui/button';
import { useDemoReadiness } from '@/hooks/useDemoData';
import { demoSetPiece, demoSetPieces, demoTeam, type DemoStatus } from '@/lib/demo-fixture';
import { cn } from '@/lib/utils';

export const demoStatusInfo: Record<DemoStatus, { label: string; icon: typeof Eye; color: string }> = {
  passed: { label: localText('Verstanden', "Compris"), icon: CheckCircle2, color: 'text-primary' },
  needs_review: { label: localText('Wiederholen', "À revoir"), icon: RotateCcw, color: 'text-amber-300' },
  opened: { label: localText('Geöffnet', "Ouvert"), icon: Eye, color: 'text-sky-300' },
  not_opened: { label: localText('Nicht geöffnet', "Non ouvert"), icon: CircleDashed, color: 'text-muted-foreground' },
};

export default function DemoReadiness() {
  const { details } = useDemoReadiness();
  const own = details.filter(item => item.own && (item.status === 'passed' || item.status === 'needs_review'));
  const rank: DemoStatus[] = ['needs_review', 'not_opened', 'opened', 'passed'];

  return <DemoLayout teamName={demoTeam.name}>
    <h1 className="text-3xl font-semibold">{localText("Aufgabenverständnis", "Compréhension des consignes")}</h1>
    <p className="mt-2 max-w-2xl leading-relaxed text-muted-foreground">{localText("Als Trainer siehst du vor dem Spiel, mit wem du die Rolle nochmals durchgehen solltest. Ein bestandenes Quiz ersetzt die Ausführung im Training nicht.", "Avant le match, repère les joueurs avec qui revoir les consignes. Réussir le quiz ne remplace pas la mise en pratique à l’entraînement.")}</p>

    {own.length > 0 ? <p role="status" className="mt-6 rounded-xl border border-primary/40 bg-primary/10 p-4 text-sm leading-relaxed">
      {localText("Deine Antwort ist angekommen:", "Réponse reçue :")} <strong>{own.at(-1)!.player.firstName} {own.at(-1)!.player.lastName}</strong> {localText("steht jetzt auf «", "a maintenant le statut «")}{demoStatusInfo[own.at(-1)!.status].label}».
    </p> : <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
      <p className="text-sm leading-relaxed">{localText("Löse eine Spieleraufgabe und sieh, wie sich diese Liste ändert.", "Réponds à une question en tant que joueur pour voir le bilan évoluer.")}</p>
      <Button asChild variant="outline" className="min-h-11"><Link href={`/demo/teams/${demoTeam.id}/set-pieces/${demoSetPiece.id}/player`}>{localText("Spieleraufgabe lösen", "Essayer une mission")}</Link></Button>
    </div>}

    {demoSetPieces.map(piece => {
      const rows = details.filter(item => item.setPieceId === piece.id).sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status));
      return <section key={piece.id} className="mt-8" aria-labelledby={`readiness-${piece.id}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id={`readiness-${piece.id}`} className="text-lg font-semibold">{piece.title}</h2>
          <p className="text-sm text-muted-foreground">{rows.filter(item => item.status === 'passed').length} {localText("von", "sur")} {rows.length} {localText("haben ihre Aufgabe verstanden", "ont compris leur mission")}</p>
        </div>
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {rows.map(item => {
            const info = demoStatusInfo[item.status];
            return <li key={item.playerId} className={cn('flex items-center gap-3 px-4 py-3 sm:gap-4', item.own && 'bg-primary/5')}>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-primary">{item.player.shirtNumber}</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{item.player.firstName} {item.player.lastName}{item.own && <span className="ml-2 whitespace-nowrap text-xs font-medium text-primary">{localText("von dir", "ta réponse")}</span>}</span>
                <span className="block text-xs text-muted-foreground">{item.roleName}</span></span>
              <span className={cn('flex shrink-0 items-center gap-1.5 text-sm font-medium', info.color)}><info.icon className="size-4 shrink-0" aria-hidden="true" />{info.label}</span>
            </li>;
          })}
        </ul>
      </section>;
    })}

    <section className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
      <div><h2 className="text-lg font-semibold">{localText("Mit deinem eigenen Team starten", "Commencer avec ta propre équipe")}</h2><p className="mt-1 text-sm text-muted-foreground">{localText("Kostenlos mit bis zu 15 Spielern und 3 Standards.", "Gratuit jusqu’à 15 joueurs et 3 coups de pied arrêtés.")}</p></div>
      <Button asChild className="min-h-12 px-6"><Link href="/register">{localText("Kostenlos starten", "Commencer gratuitement")}</Link></Button>
    </section>
  </DemoLayout>;
}
