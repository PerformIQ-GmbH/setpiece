import { localText } from '../lib/frEditor.ts';
import { useEffect, useRef, useState } from 'react';
import { Link, useRoute } from 'wouter';
import { ArrowRight, CheckCircle2, Crosshair, HelpCircle } from 'lucide-react';
import { DemoBanner } from '@/components/DemoBanner';
import { PlayerBoardViewer } from '@/components/PlayerBoardViewer';
import { Button } from '@/components/ui/button';
import { useDemoPlayers, useDemoSetPiece } from '@/hooks/useDemoData';
import { demoQuestions, demoStartRole } from '@/lib/demo-fixture';
import { useDemoStore } from '@/lib/demoStore';
import { cn } from '@/lib/utils';

/** Fixed, but not always the first position, so the right answer is not given away. */
const optionOrder = (roleId: string) => [[0, 2, 1], [1, 0, 2], [2, 1, 0]][[...roleId].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 3];

export default function DemoPlayerView() {
  const [, params] = useRoute('/demo/teams/:teamId/set-pieces/:setPieceId/player');
  const teamId = params?.teamId ?? '';
  const { data: setPiece, isLoading } = useDemoSetPiece(teamId, params?.setPieceId ?? '');
  const { data: players } = useDemoPlayers(teamId);
  const changedBoard = useDemoStore(state => setPiece ? state.boards[setPiece.id] : undefined);
  const open = useDemoStore(state => state.open);
  const answer = useDemoStore(state => state.answer);
  const [chosenRole, setChosenRole] = useState<string>();
  const [choice, setChoice] = useState<number | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const playerList = useRef<HTMLDivElement>(null);

  const role = setPiece?.roles.find(item => item.id === (chosenRole ?? demoStartRole[setPiece.id])) ?? setPiece?.roles[0];
  const playerFor = (roleId?: string) => players?.find(item => item.id === setPiece?.assignments.find(assignment => assignment.roleId === roleId)?.playerId);
  const player = playerFor(role?.id);

  // Opening the task already counts for the coach, as it does in the app.
  useEffect(() => { if (setPiece && player) open(setPiece.id, player.id); }, [setPiece, player, open]);
  // On a phone the chosen player may sit outside the visible part of the row.
  useEffect(() => {
    const list = playerList.current;
    const active = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (list && active) list.scrollLeft += active.getBoundingClientRect().left - list.getBoundingClientRect().left - 24;
  }, [role?.id]);
  useEffect(() => { if (choice !== null) feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [choice]);

  if (isLoading || !setPiece || !role || !player) return <div className="min-h-screen bg-background text-foreground">
    <DemoBanner />
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-5 text-center">
      <p role="status">{isLoading ? localText('Spieleraufgabe wird geladen …', "Chargement de la mission…") : localText('Diese Aufgabe gibt es in der Demo nicht mehr.', "Cette mission n’est plus disponible dans la démo.")}</p>
      {!isLoading && <Button asChild variant="outline"><Link href="/demo">{localText("Zur Demo", "Retour à la démo")}</Link></Button>}
    </div>
  </div>;

  const question = demoQuestions[role.id];
  const correct = choice === 0;

  return <div className="min-h-dvh bg-background text-foreground">
    <div className="sticky top-0 z-50"><DemoBanner setPieceId={setPiece.id} /></div>
    <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-8 px-4 py-6 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-14 lg:py-10">
      <div>
        <h1 className="text-2xl font-semibold leading-tight">{localText("So sieht es dein Spieler", "Ce que voit ton joueur")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{localText("Spieler öffnen ihre Aufgabe per QR-Code oder Link auf dem Handy. Wähle, wen du spielen willst.", "Les joueurs accèdent à leur mission sur leur téléphone via un code QR ou un lien. Choisis le joueur que tu veux incarner.")}</p>
        <div ref={playerList} role="group" aria-label={localText("Spieler wählen", "Choisir un joueur")} className="mt-4 flex gap-2 overflow-x-auto pb-2 lg:grid lg:overflow-visible lg:pb-0">
          {setPiece.roles.map(item => {
            const itemPlayer = playerFor(item.id);
            const active = item.id === role.id;
            return <button key={item.id} type="button" aria-pressed={active} onClick={() => { setChosenRole(item.id); setChoice(null); }}
              className={cn('flex min-h-12 shrink-0 items-center gap-3 rounded-lg border px-3 py-2 text-left', active ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/40')}>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-primary">{itemPlayer?.shirtNumber}</span>
              <span><span className="block whitespace-nowrap text-sm font-semibold">{itemPlayer?.firstName} {itemPlayer?.lastName}</span><span className="block whitespace-nowrap text-xs text-muted-foreground">{item.name}</span></span>
            </button>;
          })}
        </div>
      </div>

      <main className="mx-auto w-full max-w-md overflow-hidden rounded-[1.75rem] border border-border bg-[var(--surface-1)] lg:border-4">
        <div className="space-y-6 px-4 pb-6 pt-5 sm:px-6">
          <div>
            <h2 className="text-2xl font-semibold leading-tight">{setPiece.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{player.firstName} {player.lastName}{localText(", Nummer", ", numéro")} {player.shirtNumber}</p>
          </div>
          <section className="rounded-xl border border-primary/25 bg-primary/[0.07] p-4">
            <h3 className="flex items-center gap-2 text-sm text-primary"><Crosshair className="size-4 shrink-0" aria-hidden="true" /> {localText("Deine Rolle", "Ton rôle")}</h3>
            <p className="mt-1 text-xl font-semibold">{role.name}</p>
            <p className="mt-2 leading-relaxed">{role.description}</p>
          </section>
          <section aria-labelledby="demo-board">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 id="demo-board" className="text-lg font-semibold">{localText("Ablauf auf dem Spielfeld", "Déroulement sur le terrain")}</h3>
              <p className="text-xs font-medium text-cyan-300">{localText("Türkis markiert dich", "Tu es en turquoise")}</p>
            </div>
            {changedBoard && <p className="mb-2 text-xs text-muted-foreground">{localText("Mit deiner Änderung von der Taktiktafel.", "Avec ta modification sur le tableau tactique.")}</p>}
            <PlayerBoardViewer key={setPiece.id} roles={setPiece.roles} assignments={setPiece.assignments} players={players} category={setPiece.category}
              boardData={changedBoard ?? setPiece.boardData} activeRoleId={role.id} focus={setPiece.focus} compact />
          </section>
          <section>
            <h3 className="text-lg font-semibold">{localText("Trainerhinweis für dich", "Consigne de ton entraîneur")}</h3>
            <p className="mt-1 leading-relaxed text-muted-foreground">{role.coachingPoint}</p>
          </section>
          <section aria-labelledby="demo-question" className="border-t border-border pt-5">
            <p className="text-sm text-primary">{localText("Quizfrage", "Question du quiz")}</p>
            <h3 id="demo-question" className="mt-1 text-xl font-semibold leading-snug">{question.question}</h3>
            <div className="mt-4 grid gap-2">
              {optionOrder(role.id).map(index => {
                const selected = choice === index;
                return <button key={index} type="button" aria-pressed={selected} onClick={() => { setChoice(index); answer(setPiece.id, player.id, index === 0); }}
                  className={cn('min-h-12 rounded-lg border px-4 py-3 text-left text-sm font-medium', selected ? index === 0 ? 'border-primary bg-primary/15' : 'border-amber-400 bg-amber-400/10' : 'border-border hover:border-primary/50')}>
                  {question.options[index]}
                </button>;
              })}
            </div>
            <div ref={feedback} aria-live="polite" className="mt-4 scroll-mb-6">
              {choice !== null && <>
                <p className={cn('flex gap-2 text-sm leading-relaxed', correct ? 'text-primary' : 'text-amber-300')}>
                  {correct ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <HelpCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
                  {correct ? question.right : question.retry}
                </p>
                <Button asChild className="mt-4 min-h-12 w-full"><Link href={`/demo/teams/${teamId}/readiness`}>{localText("Rückmeldung als Trainer sehen", "Voir le bilan de l’entraîneur")} <ArrowRight className="size-4" aria-hidden="true" /></Link></Button>
              </>}
            </div>
          </section>
        </div>
      </main>
    </div>
  </div>;
}
