import { Link } from 'wouter';
import { ArrowRight } from 'lucide-react';
import { SetPieceStage } from '@/components/SetPieceStage';
import { demoPlayers, type demoSetPieces, demoTeam } from '@/lib/demo-fixture';
import { categoryLabel } from '@/lib/templateFilters';

export function DemoSetPieceCard({ piece }: { piece: (typeof demoSetPieces)[number] }) {
  return <Link href={`/demo/teams/${demoTeam.id}/set-pieces/${piece.id}/editor`} className="group block overflow-hidden rounded-xl border border-border bg-card hover:border-primary/50">
    <SetPieceStage piece={piece} players={demoPlayers} className="block aspect-[10/7] w-full" />
    <span className="block p-4">
      <span className="block text-xs text-muted-foreground">{categoryLabel(piece.category)}</span>
      <span className="mt-1 flex items-center justify-between gap-3 font-semibold group-hover:text-primary">{piece.title}<ArrowRight className="size-4 shrink-0" aria-hidden="true" /></span>
      <span className="mt-2 block text-sm leading-relaxed text-muted-foreground">{piece.description}</span>
    </span>
  </Link>;
}
