import { localText } from '../lib/frEditor.ts';
import { DemoLayout } from '@/components/DemoLayout';
import { DemoSetPieceCard } from '@/components/DemoSetPieceCard';
import { demoSetPieces, demoTeam } from '@/lib/demo-fixture';

export default function DemoSetPieces() {
  return <DemoLayout teamName={demoTeam.name}>
    <h1 className="text-3xl font-semibold">{localText("Standards", "Coups de pied arrêtés")}</h1>
    <p className="mt-1 text-muted-foreground">{demoSetPieces.length} {localText("vorbereitete Varianten", "variantes préparées")}</p>
    <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{demoSetPieces.map(piece => <DemoSetPieceCard key={piece.id} piece={piece} />)}</div>
  </DemoLayout>;
}
