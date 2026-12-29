import { quizOptionLabel, quizPrompt } from '@/lib/quizText';
import { localText } from '@/lib/frEditor';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useRoute } from 'wouter';
import { getGetPlayerSpecificViewQueryKey, getGetPlayerViewQueryKey, getGetQuizQuestionsQueryKey, useGetPlayerView, useGetQuizQuestions, useSubmitQuiz } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, CheckCircle2, XCircle, ChevronRight, ArrowLeft, Trophy, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'wouter';
import { useToast } from '@/hooks/use-toast';
import { clientToSvgPoint, PitchLines, SVG_PITCH_HEIGHT, SVG_PITCH_WIDTH } from '@/components/Pitch';
import { buildPitchGeometry, pitchOrientationForCategory } from '@/utils/pitchGeometry';

const ARROW_STEPS: Record<string, [number, number]> = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] };

export default function PlayerQuiz() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, params] = useRoute('/p/:shareToken/quiz');
  const shareToken = params?.shareToken || '';

  const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const setPieceId = urlParams.get('setPieceId') || '';
  const playerId = urlParams.get('playerId') || '';
  const roleId = urlParams.get('roleId') || '';
  const variantId = urlParams.get('variantId') || '';
  const contentVersion = urlParams.get('contentVersion') || '';

  const quizParams = { setPieceId, playerId: playerId || undefined, roleId: roleId || undefined, variantId: variantId || undefined };
  // gcTime 0: Jedes Öffnen holt die Fragen zur aktuellen Freigabe, nicht die vom letzten Mal.
  const { data: quizData, isLoading, error } = useGetQuizQuestions(shareToken, quizParams, { query: { queryKey: getGetQuizQuestionsQueryKey(shareToken, quizParams), gcTime: 0 } });
  // Ein eben erst freigegebener Standard fehlt in der gespeicherten Teamansicht. Nur dann lädt sie neu.
  const { data: sharedData, isFetching: sharedFetching, error: sharedError } = useGetPlayerView(shareToken, { query: { queryKey: getGetPlayerViewQueryKey(shareToken),
    staleTime: query => query.state.data?.setPieces.some(piece => piece.id === setPieceId) ? Infinity : 0 } });
  const submitQuiz = useSubmitQuiz();

  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [result, setResult] = useState<{ passed: boolean; score: number; correct?: number; total: number } | null>(null);

  // Neue Frage und Ergebnis beginnen oben, auch wenn der Knopf unten angetippt wurde.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [currentIdx, result]);

  const setPiece = sharedData?.setPieces.find(piece => piece.id === setPieceId);
  const taskChanged = Boolean(quizData && (variantId || quizData.variantId) && (!variantId || quizData.variantId !== variantId || !contentVersion || quizData.contentVersion !== contentVersion));
  // Die gespeicherte Aufgabenliste ist dann überholt. Verwerfen statt nur veralten lassen, sonst steht beim Zurückgehen wieder die alte da.
  const forgetTasks = () => queryClient.removeQueries({ queryKey: getGetPlayerSpecificViewQueryKey(shareToken, playerId) });
  useEffect(() => { if (taskChanged || error) forgetTasks(); }, [taskChanged, error]);

  if (isLoading || (!setPiece && sharedFetching)) {
    return (
      <div className="min-h-screen bg-[var(--surface-0)] flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-primary/15 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
        </div>
        <p className="text-sm text-muted-foreground">{localText("Quiz wird geladen …", "Chargement du quiz…")}</p>
      </div>
    );
  }

  if (error || sharedError || !setPiece || !quizData || !quizData.questions?.length) {
    return (
      <div className="min-h-screen bg-[var(--surface-0)] text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 rounded-full bg-destructive/10 flex items-center justify-center mb-6">
          <XCircle className="w-10 h-10 text-destructive" />
        </div>
        <h1 className="text-2xl font-display font-bold mb-3">{localText("Quiz nicht verfügbar", "Quiz indisponible")}</h1>
        <p className="text-muted-foreground mb-8 text-sm max-w-xs">{(error as { data?: { error?: string } } | null)?.data?.error === 'Quiz not included in plan'
          ? localText("Zu diesem Standard gibt es kein Quiz. Öffne die Aufgabe und bestätige sie mit «Angesehen».", "Cette combinaison n’a pas de quiz. Ouvre la mission et confirme-la.")
          : localText("Öffne die Aufgabe erneut. Falls das Quiz weiter fehlt, melde dich bei deinem Trainer.", "Rouvre la mission. Si le quiz manque toujours, préviens ton entraîneur.")}</p>
        <Button asChild variant="outline">
          <Link href={`/p/${shareToken}`}><ArrowLeft aria-hidden="true" /> {localText("Zurück zu den Aufgaben", "Retour aux missions")}</Link>
        </Button>
      </div>
    );
  }

  if (taskChanged) {
    return <div className="min-h-screen bg-[var(--surface-0)] text-white flex flex-col items-center justify-center p-6 text-center gap-4">
      <h1 className="text-xl font-bold">{localText("Aufgabe wurde geändert", "Mission modifiée")}</h1>
      <p>{localText("Bitte öffne die aktuelle Aufgabe erneut, bevor du das Quiz startest.", "Rouvre la mission actuelle avant de commencer le quiz.")}</p>
      <Button asChild variant="outline"><Link href={`/p/${shareToken}`}>{localText("Zurück zu den Aufgaben", "Retour aux missions")}</Link></Button>
    </div>;
  }

  const questions = quizData.questions;
  const currentQ = questions[currentIdx];
  const isLast = currentIdx === questions.length - 1;
  const hasAnswered = currentQ?.id in answers;
  const geometry = buildPitchGeometry({
    width: SVG_PITCH_WIDTH,
    height: SVG_PITCH_HEIGHT,
    pad: 3,
    orientation: pitchOrientationForCategory(setPiece.category),
  });
  const currentAnswer = answers[currentQ.id];
  const answerPoint = currentAnswer && typeof currentAnswer === 'object'
    ? geometry.percentToPixel(currentAnswer as { x: number; y: number })
    : null;

  const handleAnswer = (answer: unknown) => {
    setAnswers(prev => ({ ...prev, [currentQ.id]: answer }));
  };

  const placeAnswer = (point: { x: number; y: number } | null) => {
    // Clamped to the pitch: the corner taker stands on the line, a tap just outside counts too.
    if (point) handleAnswer(geometry.pixelToPercent(point));
  };

  const handleNext = () => {
    if (isLast) {
      handleSubmit();
    } else {
      setCurrentIdx(prev => prev + 1);
    }
  };

  const handleSubmit = async () => {
    const formattedAnswers = Object.entries(answers).map(([questionId, answer]) => {
      let normalised = answer;
      if (answer === 'yes') normalised = true;
      if (answer === 'no') normalised = false;
      return { questionId, answer: normalised };
    });
    try {
      const res = await submitQuiz.mutateAsync({
        shareToken,
        data: {
          playerId,
          setPieceId,
          roleId: roleId || undefined,
          variantId: variantId || undefined,
          contentVersion: contentVersion || undefined,
          answers: formattedAnswers,
        },
      });
      await queryClient.invalidateQueries({ queryKey: getGetPlayerSpecificViewQueryKey(shareToken, playerId) });
      setResult(res);
    } catch (e) {
      console.error(e);
      forgetTasks();
      toast({
        title: localText("Quiz konnte nicht gespeichert werden. Bitte öffne die Aufgabe erneut und versuche es nochmals.", "Impossible d’enregistrer le quiz. Rouvre la mission et réessaie."),
        variant: 'destructive',
      });
    }
  };

  if (result) {
    const correctCount = result.correct ?? Math.round((result.score / 100) * result.total);
    const isPassed = result.passed;
    // TODO: needs per-question result in quiz API
    // The quiz API only returns the aggregate { passed, score, correct, total }
    // and strips correctAnswer / per-question correctness, so we cannot render a
    // per-question review list here without inventing data.

    return (
      <div className="min-h-screen bg-[var(--surface-0)] text-white">
        <div className="max-w-md mx-auto min-h-screen bg-[var(--surface-1)] flex flex-col items-center justify-center p-8 text-center">
          <motion.div
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', bounce: 0.4 }}
            className="mb-8"
          >
            <div className={`w-28 h-28 rounded-full flex items-center justify-center mx-auto ${isPassed ? 'bg-primary/15' : 'bg-destructive/10'}`}>
              {isPassed ? (
                <Trophy className="w-14 h-14 text-primary" />
              ) : (
                <XCircle className="w-14 h-14 text-destructive" />
              )}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <h1 className="text-3xl font-display font-bold mb-3">
              {isPassed ? localText("Quiz bestanden", "Quiz réussi") : localText("Quiz noch nicht bestanden", "Quiz à refaire")}
            </h1>

            <div className="flex items-center justify-center gap-6 mb-4">
              <div className="text-center">
                <p className="text-4xl font-display font-bold text-primary">{result.score}%</p>
                <p className="text-xs text-muted-foreground mt-1">{localText("Ergebnis", "Résultat")}</p>
              </div>
              <div className="w-px h-10 bg-white/10" />
              <div className="text-center">
                <p className="text-4xl font-display font-bold text-white">{correctCount}<span className="text-muted-foreground text-lg">/{result.total}</span></p>
                <p className="text-xs text-muted-foreground mt-1">{localText("Richtig", "Correct")}</p>
              </div>
            </div>

            <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold mb-8 ${isPassed ? 'bg-primary/10 text-primary border border-primary/20' : 'bg-destructive/10 text-destructive border border-destructive/20'}`}>
              {isPassed ? (
                <><CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {localText("Dein Trainer sieht das Ergebnis", "Ton entraîneur voit le résultat")}</>
              ) : (
                <><RotateCcw className="w-4 h-4" aria-hidden="true" /> {localText("Schau dir den Ablauf nochmals an", "Revois le déroulement")}</>
              )}
            </div>
          </motion.div>

          <div className="w-full space-y-3">
            <Button asChild className="w-full min-h-12 text-base">
              <Link href={`/p/${shareToken}`}>{localText("Zurück zu den Aufgaben", "Retour aux missions")}</Link>
            </Button>
            {!isPassed && (
              <Button
                variant="outline"
                className="w-full py-5 rounded-2xl"
                onClick={() => {
                  setResult(null);
                  setCurrentIdx(0);
                  setAnswers({});
                }}
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" /> {localText("Quiz wiederholen", "Refaire le quiz")}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const progressPct = ((currentIdx + 1) / questions.length) * 100;

  return (
    <div className="min-h-screen bg-[var(--surface-0)] text-white">
      <div className="max-w-md mx-auto min-h-screen bg-[var(--surface-1)] flex flex-col">
        <header className="p-4 border-b border-white/[0.06] bg-[var(--surface-2)] flex items-center gap-4 sticky top-0 z-10 backdrop-blur-xl">
          <Button asChild variant="ghost" size="icon" className="size-11 shrink-0">
            <Link href={`/p/${shareToken}`} aria-label={localText("Zurück zu den Aufgaben", "Retour aux missions")}><ArrowLeft aria-hidden="true" /></Link>
          </Button>
          <div className="flex-1">
            <h1 className="font-display font-bold text-lg">Quiz</h1>
            <p className="text-xs text-muted-foreground">{localText("Frage", "Question")} {currentIdx + 1} {localText("von", "sur")} {questions.length}</p>
          </div>
        </header>

        <div className="w-full h-1 bg-white/[0.04]">
          <motion.div
            className="h-1 bg-gradient-to-r from-primary to-emerald-400 rounded-r-full"
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          />
        </div>

        <main className="flex-1 p-6 flex flex-col">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentQ.id}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -40 }}
              transition={{ duration: 0.25 }}
              className="flex-1 flex flex-col"
            >
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20 text-primary text-xs font-bold uppercase tracking-wider mb-6 self-start">
                {{ tap_zone: localText("Position antippen", "Touche la position"), yes_no: localText("Ja oder Nein", "Oui ou non"), choice: localText("Eine Antwort wählen", "Choisis une réponse") }[currentQ.type]}
              </div>

              <h2 className="text-xl font-display font-bold mb-8 leading-snug">{quizPrompt(currentQ, setPiece.title)}</h2>

              {currentQ.type === 'yes_no' && (
                <div className="grid grid-cols-2 gap-4">
                  {['yes', 'no'].map(val => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={answers[currentQ.id] === val}
                      onClick={() => handleAnswer(val)}
                      className={`p-6 rounded-2xl border-2 text-lg font-bold capitalize transition-all active:scale-[0.97] ${
                        answers[currentQ.id] === val
                          ? 'bg-primary/15 border-primary text-white shadow-lg shadow-primary/10'
                          : 'bg-white/[0.03] border-white/[0.08] hover:border-white/20 text-white/80'
                      }`}
                    >
                      {val === 'yes' ? localText("Ja", "Oui") : localText("Nein", "Non")}
                    </button>
                  ))}
                </div>
              )}

              {currentQ.type === 'choice' && (
                <div className="space-y-3">
                  {currentQ.options?.map(option => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={currentAnswer === option.id}
                      onClick={() => handleAnswer(option.id)}
                      className={`w-full min-h-14 px-4 py-3 rounded-2xl border-2 text-left text-base font-semibold break-words transition-all active:scale-[0.98] ${
                        currentAnswer === option.id
                          ? 'bg-primary/15 border-primary text-white'
                          : 'bg-white/[0.03] border-white/[0.08] hover:border-white/20 text-white/80'
                      }`}
                    >
                      {quizOptionLabel(option)}
                    </button>
                  ))}
                </div>
              )}

              {currentQ.type === 'tap_zone' && (
                <div className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-5">
                  <p id="tap-hint" className="text-sm text-muted-foreground mb-4">{localText("Tippe auf den passenden Bereich im Spielfeld.", "Touche la bonne zone sur le terrain.")}<span className="pointer-coarse:hidden"> {localText("Mit den Pfeiltasten verschiebst du den Punkt.", "Déplace le point avec les flèches du clavier.")}</span></p>
                  <div className="relative aspect-[2/3] bg-emerald-900/80 rounded-xl overflow-hidden border border-white/15">
                    <svg
                      viewBox={`0 0 ${SVG_PITCH_WIDTH} ${SVG_PITCH_HEIGHT}`}
                      preserveAspectRatio="xMidYMid meet"
                      role="application"
                      tabIndex={0}
                      aria-label={localText("Spielfeld", "Terrain")}
                      aria-describedby="tap-hint"
                      className="w-full h-full cursor-crosshair focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                      onClick={(e) => placeAnswer(clientToSvgPoint(e.currentTarget, e.clientX, e.clientY))}
                      onKeyDown={(e) => {
                        const step = ARROW_STEPS[e.key];
                        if (!step) return;
                        e.preventDefault();
                        const from = answerPoint ?? { x: SVG_PITCH_WIDTH / 2, y: SVG_PITCH_HEIGHT / 2 };
                        placeAnswer({ x: from.x + step[0], y: from.y + step[1] });
                      }}
                    >
                      <PitchLines geometry={geometry} />
                      {answerPoint ? (
                        <>
                          <circle
                            cx={answerPoint.x}
                            cy={answerPoint.y}
                            r="6"
                            fill="var(--color-primary)"
                            fillOpacity="0.2"
                            stroke="var(--color-primary)"
                            strokeWidth="0.5"
                          />
                          <circle
                            cx={answerPoint.x}
                            cy={answerPoint.y}
                            r="3"
                            fill="var(--color-primary)"
                            stroke="white"
                            strokeWidth="1"
                          />
                        </>
                      ) : null}
                    </svg>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <div className="p-5 pb-8" style={{ background: 'linear-gradient(to top, var(--surface-0) 50%, transparent)' }}>
          <Button
            onClick={handleNext}
            disabled={!hasAnswered || submitQuiz.isPending}
            className="w-full py-5 text-base rounded-2xl premium-glow"
          >
            {submitQuiz.isPending ? (
              <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {localText("Wird gespeichert …", "Enregistrement…")}</>
            ) : isLast ? (
              localText("Antworten abschicken", "Envoyer les réponses")
            ) : (
              <>{localText("Nächste Frage", "Question suivante")} <ChevronRight aria-hidden="true" /></>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
