import { LANG } from '@/lib/i18n';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { HeroBoard } from '@/components/HeroBoard';

export default function Landing() {
  return <PublicLayout>
    <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 pb-16 pt-8 sm:px-8 sm:pt-12 lg:grid-cols-[1fr_0.95fr] lg:gap-16 lg:pb-24">
      <div>
        <h1 className="font-display text-[clamp(2.4rem,5vw,4.9rem)] font-bold leading-[1.04] tracking-[-0.03em]">{LANG === 'fr' ? 'Prépare tes coups de pied arrêtés.' : 'Standards planen.'}<br /><span className="text-primary">{LANG === 'fr' ? 'À chacun son rôle.' : 'Rollen verstehen.'}</span></h1>
        <p className="mt-7 max-w-lg text-lg leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Dessine tes combinaisons, partage les consignes par code QR et vérifie avant le match qui a compris son rôle.' : 'Bereite eure Standards vor, teile die Aufgaben per QR-Code und sieh vor dem Spiel, wer seine Rolle verstanden hat.'}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/register"><Button size="lg" className="min-h-12 rounded-lg px-6 text-base">{LANG === 'fr' ? 'Essayer gratuitement' : 'Kostenlos starten'} <ArrowRight className="ml-2 h-4 w-4" /></Button></Link>
          <Link href="/demo"><Button size="lg" variant="outline" className="min-h-12 rounded-lg px-6 text-base">{LANG === 'fr' ? 'Essayer la démo' : 'Demo ausprobieren'}</Button></Link>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Pour les entraîneurs amateurs et les entraîneurs de jeunes de haut niveau.' : 'Für Amateurtrainer und Junioren-Spitzenfussball.'}<br />{LANG === 'fr' ? 'Commence gratuitement avec 15 joueurs et 3 combinaisons au maximum.' : 'Kostenlos mit bis zu 15 Spielern und 3 Standards starten.'}</p>
        <div className="mt-10 hidden border-t border-border pt-6 text-sm leading-relaxed lg:block">
          <p className="font-semibold">{LANG === 'fr' ? 'Sur le terrain, tout le monde doit avoir le même plan en tête.' : 'Auf dem Platz zählt eine gemeinsame Idee.'}</p>
          <p className="mt-2 max-w-md text-muted-foreground">{LANG === 'fr' ? 'SETPIECE réunit le tableau tactique, les consignes individuelles et les réponses des joueurs. Chacun ouvre son lien dans son navigateur, sans application à installer.' : 'SETPIECE verbindet Taktiktafel, Spieleraufgaben und Rückmeldung. Spieler öffnen ihren Link im Browser, ohne eine App installieren zu müssen.'}</p>
        </div>
      </div>
      <HeroBoard />
    </section>
    <section className="border-y border-border bg-card/50">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-24">
        <div><h2 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">{LANG === 'fr' ? 'Trois étapes avant le match.' : 'Ein Ablauf bis zum Spieltag.'}</h2><p className="mt-5 max-w-md leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Chez les amateurs comme chez les jeunes de haut niveau, chaque joueur doit savoir où se placer et comment enchaîner.' : 'Amateurteam oder Junioren-Spitzenfussball: Alle sollen wissen, wo sie stehen und was als Nächstes passiert.'}</p></div>
        <ol className="space-y-7">
          <li><h3 className="text-lg font-semibold">{LANG === 'fr' ? '1. Prépare ta combinaison' : '1. Variante vorbereiten'}</h3><p className="mt-2 leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Pars d’un modèle. Ajuste les positions et les courses, puis attribue un rôle à chaque joueur.' : 'Starte mit einer Vorlage. Passe Positionen und Laufwege an und ordne jedem Spieler seine Rolle zu.'}</p></li>
          <li><h3 className="text-lg font-semibold">{LANG === 'fr' ? '2. Partage-la avec tes joueurs' : '2. Mit den Spielern teilen'}</h3><p className="mt-2 leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Envoie le lien ou partage le code QR. Tes joueurs retrouvent la combinaison et leurs consignes sur leur téléphone.' : 'Teile den QR-Code oder Link. Die Spieler sehen die Variante und ihre Aufgaben auf dem Smartphone.'}</p></li>
          <li><h3 className="text-lg font-semibold">{LANG === 'fr' ? '3. Vérifie que tout est clair' : '3. Verständnis prüfen'}</h3><p className="mt-2 leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Appuie-toi sur les réponses au quiz pour lancer la discussion. Avant l’entraînement ou le match, reprenez ensemble les consignes qui restent à clarifier.' : 'Nutze die Quizantworten als Gesprächsgrundlage. Geh offene Aufgaben vor dem Training oder Spiel nochmals gemeinsam durch.'}</p></li>
        </ol>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-6"><div><h2 className="font-display text-3xl font-semibold sm:text-4xl">{LANG === 'fr' ? 'Commence par une combinaison. Implique toute l’équipe.' : 'Klein anfangen. Im Team nutzen.'}</h2><p className="mt-4 max-w-xl leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'L’offre gratuite inclut un quiz pour une combinaison. Avec Solo Coach, crée des quiz pour toutes tes combinaisons dès 8 CHF par mois. L’offre Team est disponible dès 19 CHF par mois.' : 'Der kostenlose Einstieg enthält das Quiz für einen Standard. Solo Coach mit Quiz für alle Standards ab CHF 8 pro Monat, Team ab CHF 19 pro Monat.'}</p></div><Link href="/pricing"><Button variant="outline">{LANG === 'fr' ? 'Voir les offres et les tarifs' : 'Alle Leistungen und Preise'}</Button></Link></div>
      <div className="mt-12 grid gap-8 md:grid-cols-2">
        <div><h3 className="text-lg font-semibold">{LANG === 'fr' ? 'Les joueurs ont-ils besoin d’un compte ?' : 'Brauchen Spieler ein eigenes Konto?'}</h3><p className="mt-3 leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Non. Les joueurs ouvrent le lien ou scannent le code QR partagé par l’entraîneur. Tout se passe dans le navigateur, sans installation.' : 'Spieler öffnen den vom Trainer geteilten Zugang per Link oder QR-Code im Browser. Eine Installation ist dafür nicht nötig.'}</p></div>
        <div><h3 className="text-lg font-semibold">{LANG === 'fr' ? 'Puis-je essayer sans saisir les données de mon équipe ?' : 'Kann ich es ohne Teamdaten ausprobieren?'}</h3><p className="mt-3 leading-relaxed text-muted-foreground">{LANG === 'fr' ? 'Oui. Dans la démo, déplace les joueurs sur le tableau tactique, réponds à une question en tant que joueur, puis découvre ce que voit l’entraîneur. L’équipe est fictive et aucune inscription n’est nécessaire.' : 'Ja. In der Demo verschiebst du Spieler auf der Taktiktafel, löst eine Spieleraufgabe und siehst die Rückmeldung als Trainer. Ohne Registrierung und mit einem erfundenen Team.'}</p><Link href="/demo" className="mt-3 inline-block text-primary underline underline-offset-4">{LANG === 'fr' ? 'Essayer la démo' : 'Demo ausprobieren'}</Link></div>
      </div>
    </section>
  </PublicLayout>;
}
