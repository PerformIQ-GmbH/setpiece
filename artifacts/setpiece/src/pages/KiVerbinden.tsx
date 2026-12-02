import { useEffect } from 'react';
import { Link } from 'wouter';
import { PublicLayout } from '@/components/PublicLayout';
import { KiSteps } from '@/components/KiSteps';
import { Button } from '@/components/ui/button';

const SAFETY = [
  'Entwürfe aus Foto, Text oder Claude sind privat. Spieler sehen nichts, bis du den Standard freigibst.',
  'Der Assistent arbeitet nur im Team, das du beim Login wählst. Die Bibliothek ist kuratiert, fremde Teams bleiben unsichtbar.',
  'Der Head Coach kann den Zugang jederzeit widerrufen. Das trennt alle KI-Verbindungen dieses Teams sofort.',
  'Verwende für Fotos und Texte keine Gesundheits-, Verletzungs- oder privaten Kontaktdaten.',
];

export default function KiVerbinden() {
  useEffect(() => {
    document.title = 'KI-Import und Claude verbinden · SETPIECE';
    window.scrollTo(0, 0);
  }, []);

  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="mb-4 inline-block rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium uppercase tracking-widest text-primary">Team-Tarif · Pilot</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-5xl">Standards per KI importieren und Claude verbinden</h1>
        <p className="mt-5 max-w-[65ch] text-lg leading-relaxed text-muted-foreground">
          Mach aus einer Handskizze, einem Tafelbild oder einem Text einen Entwurf im Editor. Oder verbinde Claude mit deinem Team, damit der Assistent die Bibliothek durchsucht und private Entwürfe anlegt. Du prüfst immer, bevor etwas die Spieler erreicht.
        </p>

        <section className="mt-14" aria-labelledby="import-title">
          <h2 id="import-title" className="font-display text-2xl font-semibold sm:text-3xl">Mit KI importieren</h2>
          <p className="mb-6 mt-3 text-muted-foreground">Im Playbook deines Teams, in drei Schritten.</p>
          <KiSteps guide="import" />
        </section>

        <section className="mt-16" aria-labelledby="connect-title">
          <h2 id="connect-title" className="font-display text-2xl font-semibold sm:text-3xl">Claude mit deinem Team verbinden</h2>
          <p className="mb-6 mt-3 text-muted-foreground">Der Head Coach schaltet den Zugang einmal pro Team ein. Danach verbindest du Claude in fünf Schritten.</p>
          <KiSteps guide="connect" />
          <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
            Voraussetzungen: Team-Tarif, freigeschalteter KI-Import und MCP-Zugang für dein Team sowie die Client-ID für deine Claude-Verbindung. Während des Pilots erhältst du sie von uns. Der Zugang funktioniert auch mit anderen Assistenten, die MCP-Connectors mit Anmeldung unterstützen, mit derselben Adresse.
          </p>
        </section>

        <section className="mt-16" aria-labelledby="safety-title">
          <h2 id="safety-title" className="font-display text-2xl font-semibold sm:text-3xl">Sicherheit</h2>
          <ul className="mt-5 list-disc space-y-3 pl-6 leading-relaxed text-muted-foreground marker:text-primary">
            {SAFETY.map(x => <li key={x}>{x}</li>)}
          </ul>
        </section>

        <div className="mt-16 border-t border-border pt-10 text-center">
          <p className="font-display text-xl font-semibold sm:text-2xl">Fragen zur Freischaltung?</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/kontakt"><Button size="lg" className="min-h-11">Kontakt aufnehmen</Button></Link>
            <Link href="/demo"><Button size="lg" variant="outline" className="min-h-11">Demoteam ansehen</Button></Link>
          </div>
        </div>
      </article>
    </PublicLayout>
  );
}
