import { localText } from '../lib/frEditor.ts';
import { Link } from 'wouter';
import { ArrowRight, Calendar, RotateCcw } from 'lucide-react';
import { DemoLayout } from '@/components/DemoLayout';
import { DemoSetPieceCard } from '@/components/DemoSetPieceCard';
import { Button } from '@/components/ui/button';
import { useDemoReadiness } from '@/hooks/useDemoData';
import { demoMatchday, demoPlayers, demoSetPieces, demoTeam, type DemoStatus } from '@/lib/demo-fixture';
import { useDemoStore } from '@/lib/demoStore';
import { demoStatusInfo } from '@/pages/DemoReadiness';

export default function DemoTeamDashboard() {
  const { summary, details } = useDemoReadiness();
  const reset = useDemoStore(state => state.reset);
  const changed = useDemoStore(state => Object.keys(state.boards).length + Object.keys(state.status).length > 0);
  const base = `/demo/teams/${demoTeam.id}`;
  const counts: [DemoStatus, number][] = [['passed', summary.passed], ['needs_review', summary.needsReview], ['opened', summary.opened], ['not_opened', summary.notOpened]];

  return <DemoLayout teamName={demoTeam.name}>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-3xl font-semibold">{demoTeam.name}</h1><p className="mt-1 text-muted-foreground">{demoPlayers.length} {localText("Spieler,", "joueurs,")} {demoSetPieces.length} {localText("Standards. Alle Personen und Daten sind erfunden.", "coups de pied arrêtés. Toutes les personnes et données sont fictives.")}</p></div>
      {changed && <Button type="button" variant="outline" className="min-h-11" onClick={reset}><RotateCcw className="size-4" aria-hidden="true" /> {localText("Demo zurücksetzen", "Réinitialiser la démo")}</Button>}
    </div>

    <div className="mt-8 grid gap-4 lg:grid-cols-2">
      <Link href={`${base}/matchdays/${demoMatchday.id}`} className="group flex items-center gap-4 rounded-xl border border-border bg-card p-5 hover:border-primary/50">
        <Calendar className="size-6 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1"><span className="block font-semibold group-hover:text-primary">{demoMatchday.title}</span>
          <span className="mt-1 block text-sm text-muted-foreground">{new Date(demoMatchday.date).toLocaleDateString(localText('de-CH', "fr-CH"), { weekday: 'long', day: 'numeric', month: 'long' })}{localText(", gegen", ", contre")} {demoMatchday.opponent}</span></span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
      <Link href={`${base}/readiness`} className="group rounded-xl border border-border bg-card p-5 hover:border-primary/50">
        <span className="flex items-center justify-between gap-3 font-semibold group-hover:text-primary">{summary.passed} {localText("von", "sur")} {details.length} {localText("Aufgaben verstanden", "missions comprises")}<ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></span>
        <span className="mt-3 flex flex-wrap gap-x-5 gap-y-2">{counts.filter(([, count]) => count > 0).map(([status, count]) => {
          const info = demoStatusInfo[status];
          return <span key={status} className={`flex items-center gap-1.5 text-sm ${info.color}`}><info.icon className="size-4" aria-hidden="true" />{info.label}: {count}</span>;
        })}</span>
      </Link>
    </div>

    <h2 className="mt-10 text-xl font-semibold">{localText("Vorbereitete Standards", "Coups de pied arrêtés préparés")}</h2>
    <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{demoSetPieces.map(piece => <DemoSetPieceCard key={piece.id} piece={piece} />)}</div>
  </DemoLayout>;
}
