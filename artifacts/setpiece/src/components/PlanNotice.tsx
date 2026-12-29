import { localText } from '@/lib/frEditor';
import type { Team } from '@workspace/api-client-react';
import { Link, useLocation } from 'wouter';
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/hooks/use-toast';
import { LANG } from '@/lib/i18n';
import { lastFullDay } from '@/lib/team-plan';

/** Sagt Trainern im Gratistarif, was offen ist und bis wann. Spieler sehen keine Tarifhinweise. */
export function PlanNotice({ team, setPieces }: { team?: Team; setPieces?: Array<{ id: string; title: string }> }) {
  const plan = team?.planFeatures;
  if (!plan || (plan.allFeatures && !plan.transitionEndsAt)) return null;
  const free = setPieces?.find(piece => piece.id === plan.freeQuizSetPieceId);
  const quiz = free ? localText(`das Quiz für «${free.title}»`, `le quiz de « ${free.title} »`) : localText('das Quiz für deinen ersten freigegebenen Standard', 'le quiz de ta première combinaison publiée');
  return <aside aria-label={localText('Dein Tarif', 'Ton offre')} className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-primary/25 bg-primary/[0.06] p-4 text-sm leading-relaxed">
    <p className="min-w-0 max-w-3xl flex-1 basis-64 break-words">
      {LANG === 'fr' ? (plan.transitionEndsAt
        ? <><strong>Jusqu’au {lastFullDay(plan.transitionEndsAt)}, toutes les fonctions sont gratuites.</strong> Ensuite, {quiz} reste gratuit. Les autres quiz, l’aperçu des remplacements et l’export PDF feront partie de Solo Coach.</>
        : <><strong>L’offre gratuite comprend {quiz}.</strong> Les autres quiz, l’aperçu des remplacements et l’export PDF font partie de Solo Coach.</>)
        : plan.transitionEndsAt
        ? <><strong>Bis {lastFullDay(plan.transitionEndsAt)} nutzt du alle Funktionen gratis.</strong> Danach bleibt {quiz} gratis. Weitere Quiz, Wechselvorschau und PDF-Export gehören dann zu Solo Coach.</>
        : <><strong>Im Gratistarif ist {quiz} dabei.</strong> Weitere Quiz, Wechselvorschau und PDF-Export gehören zu Solo Coach.</>}
    </p>
    <Link href="/pricing" className="inline-flex min-h-11 items-center font-semibold text-primary underline">{localText('Tarife ansehen', 'Voir les tarifs')}</Link>
  </aside>;
}

/** Liefert true und zeigt den Weg zum Tarif, wenn der PDF-Export nicht enthalten ist. */
export function usePdfGate(team?: Team): () => boolean {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  return () => {
    if (team?.planFeatures?.allFeatures !== false) return false;
    toast({
      title: localText('PDF-Export gehört zu Solo Coach', 'L’export PDF fait partie de Solo Coach'),
      description: localText('Den Link für deine Spieler kannst du weiterhin gratis teilen.', 'Tu peux toujours partager gratuitement le lien avec tes joueurs.'),
      action: <ToastAction altText={localText('Tarife ansehen', 'Voir les tarifs')} onClick={() => navigate('/pricing')}>{localText('Tarife ansehen', 'Voir les tarifs')}</ToastAction>,
    });
    return true;
  };
}
