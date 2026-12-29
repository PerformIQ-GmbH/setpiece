import { localText } from '@/lib/frEditor';
import { Fragment, useState, useEffect, useMemo, useRef } from 'react';
import { useRoute, Link } from 'wouter';
import { useGetPlayerView, useGetPlayerSpecificView, useMarkPlayerReady, getGetPlayerSpecificViewQueryKey } from '@workspace/api-client-react';
import type { PlayerViewDataPlayersItem, PlayerSpecificViewDataSetPiecesItem, PlayerVariantTask } from '@workspace/api-client-react';
import { Loader2, ShieldAlert, ChevronRight, CheckCircle2, Search, ArrowLeft, Eye, HelpCircle, Crosshair } from 'lucide-react';
import { PlayerBoardViewer } from '@/components/PlayerBoardViewer';
import { VideoClipList } from '@/components/VideoClips';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { TutorialOverlay, resetTutorial } from '@/components/editor/TutorialOverlay';
import { PLAYER_LIST_TOUR, PLAYER_TASK_TOUR, PLAYER_TASK_TOUR_NO_QUIZ, useGuidedTour } from '@/components/editor/guidedTours';
import { categoryLabel } from '@/lib/templateLabels';

type Screen = 'identify' | 'overview' | 'detail';
type PlayerTask = PlayerVariantTask;
const getTasks = (piece: PlayerSpecificViewDataSetPiecesItem) => piece.tasks;
const statusLabel = (status: string | undefined, quizWasSubmitted: boolean) => {
  if (status === 'passed') return localText("Quiz bestanden", "Quiz réussi");
  if (status === 'opened') return localText("Angesehen", "Consulté");
  if (status === 'needs_review') return quizWasSubmitted ? localText("Quiz noch nicht bestanden", "Quiz à refaire") : localText("Rückfrage gemeldet", "Question signalée");
  return localText("Offen", "À faire");
};

/** Nur 403 und 404 heissen, dass Link oder Profil nicht mehr gelten. Alles andere ist eine Störung. */
const isGone = (error: unknown) => [403, 404].includes((error as { status?: number }).status ?? 0);

export default function PlayerPWA() {
  const [, params] = useRoute('/p/:shareToken');
  const shareToken = params?.shareToken || '';
  return <PlayerView key={shareToken} shareToken={shareToken} />;
}

function PlayerView({ shareToken }: { shareToken: string }) {
  const { toast } = useToast();
  const storageKey = `sp_player_${shareToken}`;
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(storageKey) || null;
  });
  const [screen, setScreen] = useState<Screen>(() => selectedPlayerId ? 'overview' : 'identify');
  const [activeSetPieceId, setActiveSetPieceId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeTaskKey, setActiveTaskKey] = useState<string | null>(null);
  const screenHeading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);

  const { data: teamData, isLoading: teamLoading, error: teamError, refetch: refetchTeam } = useGetPlayerView(shareToken);

  const { data: playerData, isLoading: playerLoading, error: playerError, refetch: refetchPlayer } = useGetPlayerSpecificView(
    shareToken,
    selectedPlayerId || '',
    { query: { queryKey: getGetPlayerSpecificViewQueryKey(shareToken, selectedPlayerId || ''), enabled: !!selectedPlayerId } },
  );

  const markReady = useMarkPlayerReady();
  const listTour = useGuidedTour(PLAYER_LIST_TOUR, screen === 'overview' && !!playerData);
  const taskTour = useGuidedTour(PLAYER_TASK_TOUR, screen === 'detail' && !!playerData);

  useEffect(() => {
    if (selectedPlayerId) {
      localStorage.setItem(storageKey, selectedPlayerId);
    }
  }, [selectedPlayerId, storageKey]);

  useEffect(() => {
    if (!focusHeading.current || !screenHeading.current) return;
    focusHeading.current = false;
    window.scrollTo(0, 0);
    screenHeading.current.focus({ preventScroll: true });
  }, [screen, playerData, playerError]);

  const handleSelectPlayer = (playerId: string) => {
    focusHeading.current = true;
    setSelectedPlayerId(playerId);
    setScreen('overview');
  };

  const handleSwitchPlayer = () => {
    focusHeading.current = true;
    localStorage.removeItem(storageKey);
    setSelectedPlayerId(null);
    setSearch('');
    setScreen('identify');
  };

  const showOverview = () => {
    focusHeading.current = true;
    setScreen('overview');
    setActiveSetPieceId(null);
    setActiveTaskKey(null);
  };

  const filteredPlayers = useMemo(() => {
    const players = teamData?.players || [];
    if (!search.trim()) return players;
    const q = search.toLowerCase();
    return players.filter((p: PlayerViewDataPlayersItem) => {
      const name = `${p.firstName} ${p.lastName}`.toLowerCase();
      const num = String(p.shirtNumber ?? '');
      return name.includes(q) || num.includes(q);
    });
  }, [teamData?.players, search]);

  if (teamLoading) {
    return <LoadingScreen />;
  }

  if (teamError && isGone(teamError)) {
    return <Problem title={localText("Link nicht verfügbar", "Lien indisponible")} text={localText("Bitte deinen Trainer um einen aktuellen Link zu den Aufgaben.", "Demande un nouveau lien à ton entraîneur pour accéder à tes missions.")} />;
  }
  if (!teamData) {
    return <LoadFailed onRetry={() => void refetchTeam()} />;
  }

  if (screen === 'identify') {
    return (
      <div className="min-h-screen bg-[var(--surface-0)] text-white font-sans">
        <div className="max-w-md mx-auto min-h-screen bg-[var(--surface-1)] flex flex-col">
          <header className="px-6 pt-safe-top pb-6 shrink-0" style={{ paddingTop: 'max(env(safe-area-inset-top), 3rem)' }}>
            <div className="flex items-center gap-4 mb-8">
              <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center overflow-hidden shadow-lg shadow-primary/10">
                {teamData.team.logoUrl ? (
                  <img src={teamData.team.logoUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="font-bold text-primary text-sm">{teamData.team.name.substring(0, 2).toUpperCase()}</span>
                )}
              </div>
              <div>
                <p className="text-xl font-display font-bold leading-tight">{teamData.team.name}</p>
              </div>
            </div>
            <h1 ref={screenHeading} tabIndex={-1} className="text-2xl font-display mb-2">{localText("Wer bist du?", "Qui es-tu ?")}</h1>
            <p className="text-sm text-muted-foreground">{localText("Wähle deinen Namen, um deine Aufgaben zu öffnen.", "Sélectionne ton nom pour ouvrir tes missions.")}</p>
          </header>

          <div className="px-5 pb-3">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                type="search"
                aria-label={localText("Name oder Trikotnummer suchen", "Rechercher par nom ou numéro de maillot")}
                placeholder={localText("Name oder Trikotnummer", "Nom ou numéro de maillot")}
                className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl pl-11 pr-4 py-3.5 text-base text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/20 transition-colors"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-8">
            <div className="space-y-2">
              {filteredPlayers.map((player: PlayerViewDataPlayersItem) => (
                <button type="button"
                  key={player.id}
                  onClick={() => handleSelectPlayer(player.id)}
                  className="w-full flex items-center gap-4 p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:border-primary/25 active:scale-[0.98] transition-all text-left group"
                >
                  <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 group-hover:bg-primary/15 transition-colors">
                    {player.shirtNumber ? (
                      <span className="font-bold text-primary text-base">{player.shirtNumber}</span>
                    ) : (
                      <span className="font-bold text-primary text-xs">{player.firstName[0]}{player.lastName[0]}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-white truncate text-[15px]">{player.firstName} {player.lastName}</p>
                    {player.shirtNumber && <p className="text-xs text-muted-foreground mt-0.5">#{player.shirtNumber}</p>}
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground/50 group-hover:text-primary/60 shrink-0 transition-colors" />
                </button>
              ))}
              {filteredPlayers.length === 0 && (
                <p className="text-center text-muted-foreground text-sm py-12">{localText("Keine Spieler gefunden.", "Aucun joueur trouvé.")}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (playerError) {
    const switchPlayer = <Button variant="outline" onClick={handleSwitchPlayer}><ArrowLeft aria-hidden="true" /> {localText("Zur Spielerauswahl", "Choisir un autre joueur")}</Button>;
    return isGone(playerError)
      ? <Problem headingRef={screenHeading} title={localText("Profil konnte nicht geladen werden", "Impossible de charger le profil")} text={localText("Wähle deinen Namen erneut, um deine Aufgaben zu öffnen.", "Sélectionne à nouveau ton nom pour ouvrir tes missions.")}>{switchPlayer}</Problem>
      : <LoadFailed headingRef={screenHeading} onRetry={() => void refetchPlayer()}>{switchPlayer}</LoadFailed>;
  }

  if (playerLoading || !playerData) {
    return <LoadingScreen />;
  }

  const activeSetPiece = playerData.setPieces.find((sp: PlayerSpecificViewDataSetPiecesItem) => sp.id === activeSetPieceId);

  const activeTask = activeSetPiece && getTasks(activeSetPiece)?.find(task => taskKey(task) === activeTaskKey);
  const activeRole = activeTask?.playerRole ?? activeSetPiece?.playerRole;
  const recognitionCue = activeTask?.boardData.recognitionCue;
  const teamSignal = activeTask?.boardData.teamSignal;
  const scope = activeTask ? { variantId: activeTask.variantId, contentVersion: activeTask.contentVersion } : {};

  const handleMarkReady = async (spId: string, roleId: string | undefined) => {
    if (!roleId || !selectedPlayerId) return;
    try {
      await markReady.mutateAsync({
        shareToken,
        data: { setPieceId: spId, roleId, playerId: selectedPlayerId, status: 'ready', ...scope },
      });
      refetchPlayer();
    } catch (e) {
      console.error(e);
      toast({ title: localText("Aufgabe konnte nicht gespeichert werden. Bitte öffne die aktuelle Aufgabenliste erneut.", "Impossible d’enregistrer la mission. Rouvre la mission actuelle."), variant: 'destructive' });
      void refetchPlayer();
    }
  };

  const handleMarkUnsure = async (spId: string, roleId: string | undefined) => {
    if (!roleId || !selectedPlayerId) return;
    try {
      await markReady.mutateAsync({
        shareToken,
        data: { setPieceId: spId, roleId, playerId: selectedPlayerId, status: 'needs_review', ...scope },
      });
      refetchPlayer();
    } catch (e) {
      console.error(e);
      toast({ title: localText("Aufgabe konnte nicht gespeichert werden. Bitte öffne die aktuelle Aufgabenliste erneut.", "Impossible d’enregistrer la mission. Rouvre la mission actuelle."), variant: 'destructive' });
      void refetchPlayer();
    }
  };

  const entries = playerData.setPieces.flatMap<{ piece: PlayerSpecificViewDataSetPiecesItem; task: PlayerTask | undefined }>((piece: PlayerSpecificViewDataSetPiecesItem) => {
    const tasks = getTasks(piece);
    return tasks ? tasks.map(task => ({ piece, task })) : [{ piece, task: undefined }];
  });
  const requiredEntries = entries.filter(entry => !entry.task || entry.task.required);
  const optionalEntries = entries.filter(entry => entry.task && !entry.task.required);
  const orderedEntries = [...requiredEntries, ...optionalEntries];
  const readyCount = requiredEntries.filter(({ piece, task }) => {
    const status = task?.status ?? piece.readiness?.status;
    return status === 'opened' || status === 'passed';
  }).length;
  const totalCount = requiredEntries.length;
  const progressPct = totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 0;

  if (screen === 'detail' && (!activeSetPiece || (activeTaskKey && !activeTask))) {
    return <div className="min-h-screen bg-[var(--surface-0)] text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
      <p>{localText("Diese Aufgabe ist nicht mehr verfügbar. Bitte öffne die aktuelle Aufgabenliste.", "Cette mission n’est plus disponible. Rouvre la mission actuelle.")}</p>
      <Button onClick={showOverview}>{localText("Zurück zu den Aufgaben", "Retour aux missions")}</Button>
    </div>;
  }

  if (screen === 'detail' && activeSetPiece) {
    const readinessStatus = activeTask?.status ?? activeSetPiece.readiness?.status;
    const isReady = readinessStatus === 'opened' || readinessStatus === 'passed';
    const isUnsure = readinessStatus === 'needs_review';
    const hasQuiz = activeSetPiece.quizAvailable !== false;
    const quizWasSubmitted = Boolean(activeTask ? activeTask.quizCompletedAt : activeSetPiece.readiness?.quizCompletedAt);
    const myAssignment = activeSetPiece.assignments?.find(
      assignment => assignment.roleId === activeRole?.id && assignment.playerId === selectedPlayerId,
    );
    const quizParams = new URLSearchParams({
      setPieceId: activeSetPiece.id,
      playerId: selectedPlayerId ?? '',
      roleId: activeRole?.id ?? '',
      variantId: activeTask?.variantId ?? '',
      contentVersion: activeTask?.contentVersion ?? '',
    });

    return (
      <div className="min-h-dvh bg-[var(--surface-0)] text-white">
        <div className="mx-auto flex min-h-dvh max-w-lg flex-col bg-[var(--surface-1)]">
          <TutorialOverlay open={taskTour.open} onClose={taskTour.close} tour={hasQuiz ? PLAYER_TASK_TOUR : PLAYER_TASK_TOUR_NO_QUIZ} mobile />
          <header className="border-b border-white/10 px-4 pt-[env(safe-area-inset-top)] sm:px-6">
            <Button variant="ghost" className="min-h-12 px-2 text-muted-foreground" onClick={showOverview}>
              <ArrowLeft aria-hidden="true" /> {localText("Deine Aufgaben", "Tes missions")}
            </Button>
          </header>

          <main className="flex-1 space-y-7 px-4 pb-6 pt-5 sm:px-6">
            <div>
              <h1 ref={screenHeading} tabIndex={-1} className="break-words text-3xl leading-tight">{activeSetPiece.title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {activeTask
                  ? `${activeTask.variantName} · ${activeTask.required ? localText("Erforderlich", "Obligatoire") : localText("Optional", "Facultatif")}`
                  : categoryLabel(activeSetPiece.category)}
              </p>
            </div>

            {activeRole && (
              <section data-tutorial="player-role" className="rounded-xl border border-primary/25 bg-primary/[0.07] p-4">
                <h2 className="flex items-center gap-2 text-sm text-primary">
                  <Crosshair className="size-4 shrink-0" aria-hidden="true" /> {localText("Deine Rolle", "Ton rôle")}
                </h2>
                <p className="mt-1 break-words font-display text-xl">{activeRole.name}</p>
                {activeRole.description && <p className="mt-2 whitespace-pre-line text-base leading-relaxed text-foreground">{activeRole.description}</p>}
                {activeSetPiece.marking && (
                  <div className="mt-3 border-t border-primary/20 pt-3">
                    <h3 className="text-sm text-primary">{localText("Du deckst", "Tu marques")}</h3>
                    <p className="mt-1 break-words font-display text-xl">{localText("Nr.", "Nº")} {activeSetPiece.marking.number}</p>
                    {activeSetPiece.marking.hint && <p className="mt-1 break-words text-sm leading-relaxed text-foreground">{activeSetPiece.marking.hint}</p>}
                  </div>
                )}
                {myAssignment?.notes && (
                  <div className="mt-3 border-t border-primary/20 pt-3">
                    <h3 className="text-sm text-primary">{localText("Hinweis für dich", "Conseil pour toi")}</h3>
                    <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-foreground">{myAssignment.notes}</p>
                  </div>
                )}
              </section>
            )}

            <section aria-labelledby="player-board-heading">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="player-board-heading" className="text-lg">{localText("Ablauf auf dem Spielfeld", "Déroulement sur le terrain")}</h2>
                {activeRole && <p className="text-xs font-medium text-cyan-300">{localText("Türkis markiert dich", "Tu es en turquoise")}</p>}
              </div>
              <PlayerBoardViewer
                roles={activeSetPiece.roles || []}
                assignments={activeSetPiece.assignments || []}
                boardData={activeTask?.boardData ?? activeSetPiece.boardData ?? undefined}
                category={activeSetPiece.category}
                activePlayerId={selectedPlayerId || undefined}
                activeRoleId={activeRole?.id}
                players={teamData.players}
                compact
              />
            </section>

            {((typeof recognitionCue === 'string' && recognitionCue.trim()) || (typeof teamSignal === 'string' && teamSignal.trim())) && (
              <section data-tutorial="player-cues">
                <h2 className="mb-2 text-lg">{localText("Worauf du achtest", "Points à surveiller")}</h2>
                <dl className="divide-y divide-white/10 border-y border-white/10">
                  {typeof recognitionCue === 'string' && recognitionCue.trim() && (
                    <div className="py-3">
                      <dt className="text-sm font-semibold text-primary">{localText("Gegner erkennen", "Reconnaître la défense")}</dt>
                      <dd className="mt-1 whitespace-pre-line text-base leading-relaxed text-foreground">{recognitionCue}</dd>
                    </div>
                  )}
                  {typeof teamSignal === 'string' && teamSignal.trim() && (
                    <div className="py-3">
                      <dt className="text-sm font-semibold text-primary">{localText("Teamsignal", "Signal de l’équipe")}</dt>
                      <dd className="mt-1 whitespace-pre-line text-base leading-relaxed text-foreground">{teamSignal}</dd>
                    </div>
                  )}
                </dl>
              </section>
            )}

            {(activeRole?.coachingPoint || activeSetPiece.coachingNotes) && (
              <section>
                <h2 className="mb-2 text-lg">{localText("Trainerhinweise", "Consignes du coach")}</h2>
                <dl className="space-y-3 border-t border-white/10 pt-3">
                  {activeRole?.coachingPoint && (
                    <div>
                      <dt className="text-sm font-semibold text-muted-foreground">{localText("Für deine Rolle", "Pour ton rôle")}</dt>
                      <dd className="mt-1 whitespace-pre-line text-sm leading-relaxed text-foreground">{activeRole.coachingPoint}</dd>
                    </div>
                  )}
                  {activeSetPiece.coachingNotes && (
                    <div>
                      <dt className="text-sm font-semibold text-muted-foreground">{localText("Für das Team", "Pour l’équipe")}</dt>
                      <dd className="mt-1 whitespace-pre-line text-sm leading-relaxed text-foreground">{activeSetPiece.coachingNotes}</dd>
                    </div>
                  )}
                </dl>
              </section>
            )}

            {activeSetPiece.media && activeSetPiece.media.length > 0 && (
              <section>
                <h2 className="mb-2 text-lg">{localText("Videoszene", "Vidéo du match")}</h2>
                <VideoClipList clips={activeSetPiece.media} />
              </section>
            )}
          </main>

          <footer className="sticky bottom-0 z-20 border-t border-white/10 bg-[var(--surface-2)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
            {isReady || isUnsure ? (
              <p role="status" className={`mb-2 flex items-center gap-2 text-sm ${isUnsure ? 'text-amber-300' : 'text-primary'}`}>
                {isUnsure ? <HelpCircle className="size-4" aria-hidden="true" /> : <CheckCircle2 className="size-4" aria-hidden="true" />}
                {statusLabel(readinessStatus, quizWasSubmitted)}
              </p>
            ) : null}
            {hasQuiz ? <div data-tutorial="player-quiz">
              <Button asChild size="lg" className="w-full justify-between shadow-none">
                <Link href={`/p/${shareToken}/quiz?${quizParams}`}>
                  {readinessStatus === 'passed' || quizWasSubmitted ? localText("Quiz wiederholen", "Refaire le quiz") : localText("Quiz starten", "Commencer le quiz")}
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            </div> : !isReady && activeRole && (
              <div data-tutorial="player-quiz">
                <Button size="lg" className="w-full shadow-none" onClick={() => handleMarkReady(activeSetPiece.id, activeRole.id)} disabled={markReady.isPending}>
                  <Eye aria-hidden="true" /> {localText("Angesehen", "Consulté")}
                </Button>
                {!isUnsure && <Button variant="ghost" className="mt-1 min-h-11 w-full text-muted-foreground" onClick={() => handleMarkUnsure(activeSetPiece.id, activeRole.id)} disabled={markReady.isPending}>
                  <HelpCircle aria-hidden="true" /> {localText("Ich bin unsicher", "J’ai un doute")}
                </Button>}
              </div>
            )}
            {hasQuiz && !isReady && activeRole && (
              <div className="mt-1 grid grid-cols-2 gap-2">
                <Button variant="ghost" className="min-h-11 px-1 text-muted-foreground" onClick={() => handleMarkReady(activeSetPiece.id, activeRole.id)} disabled={markReady.isPending}>
                  <Eye aria-hidden="true" /> {localText("Angesehen", "Consulté")}
                </Button>
                <Button variant="ghost" className="min-h-11 px-1 text-muted-foreground" onClick={() => handleMarkUnsure(activeSetPiece.id, activeRole.id)} disabled={markReady.isPending || (isUnsure && !quizWasSubmitted)}>
                  <HelpCircle aria-hidden="true" /> {localText("Ich bin unsicher", "J’ai un doute")}
                </Button>
              </div>
            )}
          </footer>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--surface-0)] text-white selection:bg-primary selection:text-black">
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col bg-[var(--surface-1)]">
        <header className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 border-b border-white/10 px-4 pt-[env(safe-area-inset-top)] sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 py-2">
            {teamData.team.logoUrl ? (
              <img src={teamData.team.logoUrl} alt="" className="size-8 shrink-0 rounded-lg object-cover" />
            ) : (
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-bold text-primary">
                {teamData.team.name.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="break-words text-sm font-semibold">{teamData.team.name}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button variant="ghost" className="min-h-11 px-2 text-xs text-muted-foreground" onClick={() => { resetTutorial(PLAYER_TASK_TOUR.key); listTour.start(); }}>
              {localText("Hilfe", "Aide")}
            </Button>
            <Button variant="ghost" className="min-h-11 px-2 text-xs text-muted-foreground" onClick={handleSwitchPlayer}>
              {localText("Spieler wechseln", "Changer de joueur")}
            </Button>
          </div>
        </header>
        <TutorialOverlay open={listTour.open} onClose={listTour.close} tour={PLAYER_LIST_TOUR} mobile />

        <main className="flex-1 px-4 pb-12 pt-6 sm:px-6">
          <div className="mb-5">
            <h1 ref={screenHeading} tabIndex={-1} className="text-3xl leading-tight">{localText("Deine Aufgaben", "Tes missions")}</h1>
            <p className="mt-1 break-words text-sm text-muted-foreground">
              {playerData.player.firstName} {playerData.player.lastName}
              {playerData.player.shirtNumber != null && <span className="ml-2 font-semibold text-primary">#{playerData.player.shirtNumber}</span>}
            </p>
          </div>

          <div data-tutorial="player-progress" className="mb-7 border-y border-white/10 py-3.5">
            <p className="text-sm font-medium text-foreground">
              {totalCount > 0 ? `${readyCount} von ${totalCount} erforderlichen Aufgaben angesehen` : localText("Keine erforderlichen Aufgaben", "Aucune mission obligatoire")}
            </p>
            {totalCount > 0 && <Progress aria-label={localText("Fortschritt für erforderliche Aufgaben", "Progression des missions obligatoires")} value={progressPct} className="mt-2 h-1.5" />}
          </div>

          <div data-tutorial="player-tasks" className="space-y-2.5">
            {entries.length === 0 && <p className="text-base text-muted-foreground">{localText("Dir sind in diesem Paket noch keine Aufgaben zugewiesen.", "Tu n’as pas encore de mission dans ce dossier.")}</p>}
            {orderedEntries.map(({ piece: sp, task }, idx) => {
              const readinessStatus = task?.status ?? sp.readiness?.status;
              const isReady = readinessStatus === 'opened' || readinessStatus === 'passed';
              const quizWasSubmitted = Boolean(task ? task.quizCompletedAt : sp.readiness?.quizCompletedAt);
              const roleName = task?.playerRole.name ?? sp.playerRole?.name;
              const statusColor = isReady ? 'text-primary' : readinessStatus === 'needs_review' ? 'text-amber-300' : 'text-muted-foreground';

              return (
                <Fragment key={`${sp.id}:${task ? taskKey(task) : 'legacy'}`}>
                  {(idx === 0 || idx === requiredEntries.length) && (
                    <h2 className="pb-1 pt-2 text-base text-foreground">{idx < requiredEntries.length ? localText("Erforderlich", "Obligatoire") : localText("Optional", "Facultatif")}</h2>
                  )}
                  <button type="button"
                    onClick={() => {
                      focusHeading.current = true;
                      setActiveSetPieceId(sp.id);
                      setActiveTaskKey(task ? taskKey(task) : null);
                      setScreen('detail');
                    }}
                    className="cursor-pointer group relative flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left transition-colors hover:border-primary/30 active:bg-white/10"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                        <span className="text-muted-foreground">{categoryLabel(sp.category)}</span>
                        <span className={`inline-flex items-center gap-1 font-semibold ${statusColor}`}>
                          {isReady && <CheckCircle2 className="size-3.5" aria-hidden="true" />}
                          {statusLabel(readinessStatus, quizWasSubmitted)}
                        </span>
                      </span>
                      <span className="mt-0.5 block break-words font-display text-lg group-hover:text-primary">{sp.title}</span>
                      {task?.variantName && <span className="block break-words text-xs text-muted-foreground">{task.variantName}</span>}
                      <span className="mt-1.5 block break-words text-sm font-semibold text-primary">{roleName ? `Deine Rolle · ${roleName}` : localText("Teamübersicht", "Vue d’ensemble de l’équipe")}</span>
                      {sp.marking && <span className="block text-sm text-foreground">{localText("Du deckst", "Tu marques")}: {localText("Nr.", "Nº")} {sp.marking.number}</span>}
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
                  </button>
                </Fragment>
              );
            })}
          </div>
        </main>
      </div>
    </div>
  );
}

function Problem({ title, text, headingRef, children }: { title: string; text: string; headingRef?: React.Ref<HTMLHeadingElement>; children?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--surface-0)] text-white flex flex-col items-center justify-center p-6 text-center">
      <div className="w-20 h-20 rounded-full bg-destructive/10 flex items-center justify-center mb-6">
        <ShieldAlert className="w-10 h-10 text-destructive" />
      </div>
      <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-display font-bold mb-3">{title}</h1>
      <p className="text-muted-foreground mb-8 text-sm max-w-xs">{text}</p>
      <div className="flex flex-col items-center gap-3">{children}</div>
    </div>
  );
}

function LoadFailed({ onRetry, headingRef, children }: { onRetry: () => void; headingRef?: React.Ref<HTMLHeadingElement>; children?: React.ReactNode }) {
  return (
    <Problem headingRef={headingRef} title={localText("Aufgaben nicht geladen", "Missions indisponibles")} text={localText("Prüfe deine Internetverbindung und versuche es nochmals. Dein Link bleibt gültig.", "Vérifie ta connexion et réessaie. Ton lien reste valable.")}>
      <Button onClick={onRetry}>{localText("Erneut versuchen", "Réessayer")}</Button>
      {children}
    </Problem>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-[var(--surface-0)] flex flex-col items-center justify-center gap-4">
      <div className="w-12 h-12 rounded-2xl bg-primary/15 flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
      <p className="text-sm text-muted-foreground">{localText("Deine Aufgaben werden geladen …", "Chargement de tes missions…")}</p>
    </div>
  );
}

function taskKey(task: PlayerTask) { return JSON.stringify([task.roleId, task.variantId]); }
