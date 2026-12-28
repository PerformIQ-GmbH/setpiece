import { localText } from '../lib/frEditor.ts';
import { useRoute, Link } from 'wouter';
import { DemoLayout } from '@/components/DemoLayout';
import { useDemoMode } from '@/contexts/DemoContext';
import { useDemoMatchday } from '@/hooks/useDemoData';
import { DemoSetPieceCard } from '@/components/DemoSetPieceCard';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function DemoMatchdayDetail() {
  const [, params] = useRoute('/demo/teams/:teamId/matchdays/:matchdayId');
  const teamId = params?.teamId || '';
  const matchdayId = params?.matchdayId || '';
  const { demoTeam } = useDemoMode();

  const { data: matchday, isLoading } = useDemoMatchday(teamId, matchdayId);

  if (isLoading) {
    return (
      <DemoLayout teamName={demoTeam?.name}>
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </DemoLayout>
    );
  }

  if (!matchday) {
    return (
      <DemoLayout teamName={demoTeam?.name}>
        <p className="text-muted-foreground">{localText("Dieser Demospieltag wurde nicht gefunden.", "Ce match de démonstration est introuvable.")}</p>
      </DemoLayout>
    );
  }

  return (
    <DemoLayout teamName={demoTeam?.name}>
      <div className="mb-6">
        <Link href={`/demo/teams/${teamId}/matchdays`}>
          <Button variant="ghost" size="sm" className="text-muted-foreground mb-3">
            <ArrowLeft className="h-4 w-4 mr-1" /> {localText("Alle Spieltage", "Tous les matchs")}
          </Button>
        </Link>
        <h1 className="text-3xl font-display font-bold text-white">{matchday.title}</h1>
        <p className="text-muted-foreground mt-1">
          {matchday.date ? new Date(matchday.date).toLocaleDateString(localText('de-CH', "fr-CH"), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : localText('Datum noch offen', "Date à confirmer")}
          {matchday.opponent && localText(` · gegen ${matchday.opponent}`, ` · contre ${matchday.opponent}`)}
        </p>
        {matchday.notes && <p className="text-sm text-muted-foreground mt-2">{matchday.notes}</p>}
      </div>

      <h2 className="font-display font-bold text-lg text-white mb-4">{localText("Vorbereitete Standards", "Coups de pied arrêtés préparés")}</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{matchday.setPieces.map(piece => <DemoSetPieceCard key={piece.id} piece={piece} />)}</div>
    </DemoLayout>
  );
}
