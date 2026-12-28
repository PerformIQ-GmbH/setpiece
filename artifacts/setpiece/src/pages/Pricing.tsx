import { LANG } from '@/lib/i18n';
import { useState } from 'react';
import { Link, useSearch } from 'wouter';
import { CoachLayout } from '@/components/Layout';
import { PublicLayout } from '@/components/PublicLayout';
import { useGetPricingData, useGetCurrentAuthUser, useListTeams } from '@workspace/api-client-react';
import type { PricingDataTiersItem } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Check, Loader2 } from 'lucide-react';
import { PilotAccessPanel } from '@/components/PilotAccessPanel';

const features: Record<string, string> = {
  '1 team': (LANG === 'fr' ? '1 équipe' : '1 Team'),
  'Up to 15 players': (LANG === 'fr' ? 'Jusqu’à 15 joueurs' : 'Bis zu 15 Spieler'), 'Up to 30 players': (LANG === 'fr' ? 'Jusqu’à 30 joueurs' : 'Bis zu 30 Spieler'), 'Up to 100 players': (LANG === 'fr' ? 'Jusqu’à 100 joueurs' : 'Bis zu 100 Spieler'),
  '3 set pieces': (LANG === 'fr' ? '3 combinaisons' : '3 Standards'), '20 set pieces': (LANG === 'fr' ? '20 combinaisons' : '20 Standards'), '100 set pieces': (LANG === 'fr' ? '100 combinaisons' : '100 Standards'),
  '2 matchdays': (LANG === 'fr' ? '2 journées de match' : '2 Spieltage'), '20 matchdays': (LANG === 'fr' ? '20 journées de match' : '20 Spieltage'), '100 matchdays': (LANG === 'fr' ? '100 journées de match' : '100 Spieltage'),
  'Basic templates': (LANG === 'fr' ? 'Modèles de base' : 'Basisvorlagen'), 'All templates': (LANG === 'fr' ? 'Tous les modèles' : 'Alle Vorlagen'),
  'QR sharing (3 links)': (LANG === 'fr' ? '3 liens par code QR' : '3 QR-Links'), 'QR sharing (20 links)': (LANG === 'fr' ? '20 liens par code QR' : '20 QR-Links'), 'QR sharing (100 links)': (LANG === 'fr' ? '100 liens par code QR' : '100 QR-Links'),
  'Quiz for 1 set piece': (LANG === 'fr' ? 'Quiz joueurs pour une combinaison' : 'Spielerquiz für 1 Standard'), 'Quiz for all set pieces': (LANG === 'fr' ? 'Quiz joueurs pour toutes les combinaisons' : 'Spielerquiz für alle Standards'), 'Readiness dashboard': (LANG === 'fr' ? 'Suivi de la compréhension des consignes' : 'Rückmeldung zum Aufgabenverständnis'), 'Ghost mode': (LANG === 'fr' ? 'Aperçu des remplacements' : 'Wechselvorschau'),
  'PDF export': (LANG === 'fr' ? 'Export PDF' : 'PDF-Export'), 'Matchday management': (LANG === 'fr' ? 'Gestion des journées de match' : 'Spieltagverwaltung'),
  'Team branding': (LANG === 'fr' ? 'Personnalisation de l’équipe' : 'Teamgestaltung'), 'Priority support': (LANG === 'fr' ? 'Assistance prioritaire' : 'Priorisierter Support'),
};

function PlanGrid({ onSelect, currentTier, loadingTier, member = false }: {
  onSelect?: (tier: PricingDataTiersItem) => void; currentTier?: string; loadingTier?: string | null; member?: boolean;
}) {
  const { data, isLoading, isError, refetch } = useGetPricingData();
  if (isLoading) return <p role="status" className="py-10 text-muted-foreground">{LANG === 'fr' ? 'Chargement des tarifs…' : 'Preise werden geladen …'}</p>;
  if (isError || !data?.tiers?.length) return <div role="alert" className="py-10"><p>{LANG === 'fr' ? 'Impossible de charger les tarifs.' : 'Die Preise konnten nicht geladen werden.'}</p><Button variant="outline" className="mt-4" onClick={() => refetch()}>{LANG === 'fr' ? 'Réessayer' : 'Erneut versuchen'}</Button></div>;
  return <div className="grid gap-6 md:grid-cols-3">
    {data.tiers.map(tier => <article key={tier.id} className={`flex flex-col rounded-xl border p-6 ${tier.highlighted ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}>
      <h2 className="font-display text-2xl font-semibold">{tier.name === 'Free' ? (LANG === 'fr' ? 'Gratuit' : 'Kostenlos') : tier.name}</h2>
      <p className="mt-2 min-h-10 text-sm text-muted-foreground">{tier.id === 'free' ? (LANG === 'fr' ? 'Pour découvrir SETPIECE' : 'Zum Kennenlernen') : tier.id === 'solo_coach' ? (LANG === 'fr' ? 'Pour un entraîneur et son équipe' : 'Für einen Trainer mit einem Team') : (LANG === 'fr' ? 'Pour les grands effectifs et les nombreuses combinaisons' : 'Für grosse Kader und viele Standards')}</p>
      <p className="my-6 flex flex-wrap items-baseline gap-2"><span className="font-display text-4xl font-semibold">CHF {tier.price}</span><span className="text-sm text-muted-foreground">{LANG === 'fr' ? '/ mois' : '/ Monat'}</span></p>
      <ul className="mb-8 flex-1 space-y-3 text-sm leading-relaxed">{tier.features?.map(feature => <li key={feature} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{features[feature] || feature}</span></li>)}</ul>
      {!member ? <Link href="/register"><Button className="w-full" variant={tier.highlighted ? 'default' : 'outline'}>{LANG === 'fr' ? 'Créer un compte gratuit' : 'Kostenloses Konto erstellen'}</Button></Link> : currentTier === tier.id ? <Button disabled variant="outline">{LANG === 'fr' ? 'Offre actuelle' : 'Aktueller Tarif'}</Button> : tier.id === 'free' ? <Link href="/settings"><Button variant="outline" className="w-full">{LANG === 'fr' ? 'Gérer l’abonnement' : 'Abo verwalten'}</Button></Link> : <Button onClick={() => onSelect?.(tier)} disabled={loadingTier != null || !tier.stripePriceId} variant={tier.highlighted ? 'default' : 'outline'}>{loadingTier === tier.id ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{LANG === 'fr' ? 'Ouverture du paiement…' : 'Checkout wird geöffnet …'}</> : !tier.stripePriceId ? (LANG === 'fr' ? 'Indisponible pour le moment' : 'Derzeit nicht buchbar') : (LANG === 'fr' ? 'Choisir cette offre' : 'Tarif wählen')}</Button>}
    </article>)}
  </div>;
}

function MemberPricing() {
  const { data: teams, refetch } = useListTeams();
  const team = teams?.[0];
  const [loadingTier, setLoadingTier] = useState<string | null>(null);
  const [error, setError] = useState('');
  const search = useSearch();
  const params = new URLSearchParams(search);
  const handleUpgrade = async (tier: PricingDataTiersItem) => {
    if (!team || tier.id === 'free' || !tier.stripePriceId) return;
    setError('');
    setLoadingTier(tier.id!);
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/billing/checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ priceId: tier.stripePriceId, tierId: tier.id, teamId: team.id }) });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(response.status === 409 ? (LANG === 'fr' ? 'Cette équipe a déjà un abonnement. Tu peux le gérer dans les paramètres.' : 'Es gibt bereits ein Abo für dieses Team. Verwalte es in den Einstellungen.') : (LANG === 'fr' ? 'Impossible d’ouvrir la page de paiement. Réessaie ou contacte-nous.' : 'Der Checkout konnte nicht geöffnet werden. Versuche es erneut oder kontaktiere uns.'));
      }
      if (typeof result.url !== 'string' || !result.url.startsWith('https://checkout.stripe.com/')) throw new Error((LANG === 'fr' ? 'Le lien de paiement est indisponible. Réessaie.' : 'Der Zahlungslink ist nicht verfügbar. Bitte versuche es erneut.'));
      window.location.assign(result.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : (LANG === 'fr' ? 'Échec de la connexion. Réessaie.' : 'Verbindung fehlgeschlagen. Bitte versuche es erneut.'));
      setLoadingTier(null);
    }
  };
  return <CoachLayout><div className="mx-auto max-w-6xl">
    <h1 className="font-display text-3xl font-semibold">{LANG === 'fr' ? 'Ton offre' : 'Dein Tarif'}</h1>
    <p className="mb-8 mt-3 text-muted-foreground">{team?.pilotAvailable ? (LANG === 'fr' ? 'Essai accompagné de 30 jours : active ton code d’invitation personnel. Tu ne peux pas souscrire d’abonnement payant pendant l’essai.' : 'Betreuter 30-Tage-Pilot: Aktiviere deinen persönlichen Einladungscode. Während des Pilots ist kein kostenpflichtiger Abschluss möglich.') : team ? (LANG === 'fr' ? `Abonnement pour : ${team.name}` : `Abo für: ${team.name}`) : (LANG === 'fr' ? 'Crée d’abord une équipe pour choisir une offre.' : 'Erstelle zuerst ein Team, um einen Tarif zu wählen.')}</p>
    {params.get('success') === 'true' && <p role="status" className="mb-6 rounded-lg bg-primary/10 p-4 text-sm">{LANG === 'fr' ? 'Tu as quitté la page de paiement. Ton offre sera mise à jour dès confirmation du paiement.' : 'Du bist vom Checkout zurück. Dein Tarif wird nach Bestätigung der Zahlung aktualisiert.'} <Link href="/settings" className="underline">{LANG === 'fr' ? 'Voir l’abonnement' : 'Abo ansehen'}</Link></p>}
    {params.get('canceled') === 'true' && <p role="status" className="mb-6 rounded-lg bg-secondary p-4 text-sm">{LANG === 'fr' ? 'Paiement annulé. Tu pourras choisir une offre plus tard.' : 'Der Checkout wurde abgebrochen. Du kannst später einen Tarif wählen.'}</p>}
    {error && <p role="alert" className="mb-6 rounded-lg border border-destructive p-4 text-sm">{error} <Link href="/settings" className="underline">{LANG === 'fr' ? 'Ouvrir les paramètres' : 'Einstellungen öffnen'}</Link></p>}
    {team && <PilotAccessPanel team={team} onRedeemed={() => { void refetch(); }} />}
    <PlanGrid member currentTier={team?.tier} onSelect={handleUpgrade} loadingTier={loadingTier ?? (!team ? 'team-loading' : null)} />
    <p className="mt-6 text-sm leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Les offres payantes sont facturées chaque mois. Les indications figurant sur la page de paiement font foi. Tu peux gérer ton abonnement dans les paramètres.' : 'Kostenpflichtige Tarife werden monatlich abgerechnet. Massgeblich sind die Angaben im Checkout. Dein bestehendes Abo verwaltest du in den Einstellungen.'}</p>
    <p className="mt-4 text-sm"><Link href="/agb" className="text-primary underline">{LANG === 'fr' ? 'Consulter les conditions générales' : 'AGB einsehen'}</Link></p>
    <p className="mt-4 text-sm"><Link href="/kontakt" className="text-primary underline">{LANG === 'fr' ? 'Des questions sur les tarifs ?' : 'Fragen zum Tarif?'}</Link></p>
  </div></CoachLayout>;
}

export default function Pricing() {
  const { data: auth } = useGetCurrentAuthUser();
  if (auth?.user) return <MemberPricing />;
  return <PublicLayout><section className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
    <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">{LANG === 'fr' ? 'L’offre adaptée à ton équipe.' : 'Der passende Plan für dein Team.'}</h1>
    <p className="mb-10 mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Commence gratuitement avec 3 combinaisons et un quiz pour l’une d’elles. Après ton inscription, choisis ton offre pour accéder à davantage de quiz, à l’aperçu des remplacements et à l’export PDF.' : 'Starte kostenlos mit 3 Standards und dem Spielerquiz für einen davon. Für weitere Quiz, Wechselvorschau und PDF-Export wählst du nach der Registrierung den passenden Tarif.'}</p>
    <PlanGrid />
    <p className="mt-6 text-sm leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Les offres payantes sont facturées chaque mois. L’inscription n’entraîne aucun paiement. Les modalités de paiement définitives s’affichent avant la confirmation de ta commande.' : 'Kostenpflichtige Tarife werden monatlich abgerechnet. Die Registrierung selbst löst keine Zahlung aus. Die endgültigen Zahlungsangaben siehst du vor dem Abschluss im Checkout.'}</p>
    <p className="mt-4 text-sm"><Link href="/demo" className="text-primary underline underline-offset-4">{LANG === 'fr' ? 'Découvrir d’abord l’équipe fictive de la démo' : 'Zuerst das fiktive Demoteam ansehen'}</Link></p>
  </section></PublicLayout>;
}
