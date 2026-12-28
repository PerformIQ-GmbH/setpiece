import { localText } from '@/lib/frEditor';
import { useEffect } from 'react';
import { Link } from 'wouter';
import { PublicLayout } from '@/components/PublicLayout';
import { KiSteps } from '@/components/KiSteps';
import { Button } from '@/components/ui/button';

const SAFETY = [
  localText("Entwürfe aus Foto, Text oder Claude sind privat. Spieler sehen nichts, bis du den Standard freigibst.", "Les brouillons créés à partir d’une photo, d’un texte ou avec Claude restent privés tant que vous ne les partagez pas avec les joueurs."),
  localText("Der Assistent arbeitet nur im Team, das du beim Login wählst. Die Bibliothek ist kuratiert, fremde Teams bleiben unsichtbar.", "L’assistant travaille uniquement dans l’équipe choisie lors de la connexion. Il peut consulter la sélection de modèles, mais ne voit pas les autres équipes."),
  localText("Der Head Coach kann den Zugang jederzeit widerrufen. Das trennt alle KI-Verbindungen dieses Teams sofort.", "L’entraîneur principal peut révoquer l’accès à tout moment. Toutes les connexions IA de cette équipe sont alors coupées immédiatement."),
  localText("Verwende für Fotos und Texte keine Gesundheits-, Verletzungs- oder privaten Kontaktdaten.", "N’incluez aucune donnée de santé, information sur les blessures ou coordonnée privée dans les photos ou les textes."),
];

export default function KiVerbinden() {
  useEffect(() => {
    document.title = localText("KI-Import und Claude verbinden · SETPIECE", "Import par IA et connexion à Claude · SETPIECE");
    window.scrollTo(0, 0);
  }, []);

  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="mb-4 inline-block rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium uppercase tracking-widest text-primary">{localText("Team-Tarif · Pilot", "Offre Team · Pilote")}</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-5xl">{localText("Standards per KI importieren und Claude verbinden", "Importer des combinaisons avec l’IA et connecter Claude")}</h1>
        <p className="mt-5 max-w-[65ch] text-lg leading-relaxed text-muted-foreground">
          {localText("Mach aus einer Handskizze, einem Tafelbild oder einem Text einen Entwurf im Editor. Oder verbinde Claude mit deinem Team, damit der Assistent die Bibliothek durchsucht und private Entwürfe anlegt. Du prüfst immer, bevor etwas die Spieler erreicht.", "Transformez un croquis, une photo du tableau tactique ou un texte en brouillon dans l’éditeur. Vous pouvez aussi connecter Claude à votre équipe pour rechercher des modèles et créer des brouillons privés. Vous vérifiez le résultat avant de le partager avec vos joueurs.")}
        </p>

        <section className="mt-14" aria-labelledby="import-title">
          <h2 id="import-title" className="font-display text-2xl font-semibold sm:text-3xl">{localText("Mit KI importieren", "Importer avec l’IA")}</h2>
          <p className="mb-6 mt-3 text-muted-foreground">{localText("Im Playbook deines Teams, in drei Schritten.", "Trois étapes dans le playbook de votre équipe.")}</p>
          <KiSteps guide="import" />
        </section>

        <section className="mt-16" aria-labelledby="connect-title">
          <h2 id="connect-title" className="font-display text-2xl font-semibold sm:text-3xl">{localText("Claude mit deinem Team verbinden", "Connecter Claude à votre équipe")}</h2>
          <p className="mb-6 mt-3 text-muted-foreground">{localText("Der Head Coach schaltet den Zugang einmal pro Team ein. Danach verbindest du Claude in fünf Schritten.", "L’entraîneur principal active l’accès une fois par équipe. Vous pouvez ensuite connecter Claude en cinq étapes.")}</p>
          <KiSteps guide="connect" />
          <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
            {localText("Voraussetzungen: Team-Tarif, freigeschalteter KI-Import und MCP-Zugang für dein Team sowie die Client-ID für deine Claude-Verbindung. Während des Pilots erhältst du sie von uns. Der Zugang funktioniert auch mit anderen Assistenten, die MCP-Connectors mit Anmeldung unterstützen, mit derselben Adresse.", "Il vous faut l’offre Team, l’import par IA et l’accès MCP activés pour votre équipe, ainsi qu’un identifiant client pour Claude. Nous vous le fournissons pendant la phase pilote. La même adresse fonctionne avec d’autres assistants qui prennent en charge les connecteurs MCP avec authentification.")}
          </p>
        </section>

        <section className="mt-16" aria-labelledby="safety-title">
          <h2 id="safety-title" className="font-display text-2xl font-semibold sm:text-3xl">{localText("Sicherheit", "Sécurité")}</h2>
          <ul className="mt-5 list-disc space-y-3 pl-6 leading-relaxed text-muted-foreground marker:text-primary">
            {SAFETY.map(x => <li key={x}>{x}</li>)}
          </ul>
        </section>

        <div className="mt-16 border-t border-border pt-10 text-center">
          <p className="font-display text-xl font-semibold sm:text-2xl">{localText("Fragen zur Freischaltung?", "Une question sur l’activation ?")}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/kontakt"><Button size="lg" className="min-h-11">{localText("Kontakt aufnehmen", "Nous contacter")}</Button></Link>
            <Link href="/demo"><Button size="lg" variant="outline" className="min-h-11">{localText("Demoteam ansehen", "Voir l’équipe de démo")}</Button></Link>
          </div>
        </div>
      </article>
    </PublicLayout>
  );
}
