import { localText } from '@/lib/frEditor';
/**
 * Animierte Anleitungen für den KI-Import und die Claude-Verbindung (MCP).
 * Nachgebaute Oberflächen mit fiktiven Daten, keine Videodatei.
 *
 * - guide="connect": Claude mit dem Team verbinden (5 Schritte).
 * - guide="import": «Mit KI importieren» im Playbook (3 Schritte).
 *
 * Läuft von selbst, solange sie sichtbar ist; Pause, Neustart und Sprungmarken
 * sind bedienbar. Bei «Bewegung reduzieren» startet nichts von selbst, jede
 * Szene zeigt dann ihren Endzustand.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, FileText, Pause, Play, RotateCcw, ScanLine, ShieldCheck, Sparkles } from 'lucide-react';

type Guide = 'connect' | 'import';

const STEPS: Record<Guide, { title: string; text: string }[]> = {
  connect: [
    { title: localText("Zugriff im Team aktivieren", "Activer l’accès pour l’équipe"), text: localText("Der Head Coach öffnet Einstellungen, wählt das Team und aktiviert «KI-Assistenten verbinden (MCP)». Danach erscheinen Adresse und Client-ID zum Kopieren.", "Dans les paramètres, l’entraîneur principal sélectionne l’équipe et active « Connecter des assistants IA (MCP) ». L’adresse et l’identifiant client à copier s’affichent alors.") },
    { title: localText("Connector in Claude anlegen", "Créer un connecteur dans Claude"), text: localText("In claude.ai unter Einstellungen, Connectors «Add custom connector» wählen. Name SETPIECE, Adresse einfügen. Unter «Advanced settings» die Client-ID aus den SETPIECE-Einstellungen eintragen.", "Dans les paramètres de claude.ai, ouvrez Connectors puis « Add custom connector ». Saisissez le nom SETPIECE et collez l’adresse. Dans « Advanced settings », entrez l’identifiant client affiché dans les paramètres de SETPIECE.") },
    { title: localText("Team wählen und zustimmen", "Choisir l’équipe et autoriser l’accès"), text: localText("Beim SETPIECE-Login wählst du das Team, mit dem der Assistent arbeiten darf, und bestätigst den Zugriff. Die Verbindung gilt für genau dieses Team.", "Lors de la connexion à SETPIECE, sélectionnez l’équipe et confirmez l’accès. L’autorisation se limite à cette équipe.") },
    { title: localText("Verbindung testen", "Tester la connexion"), text: localText("Frag Claude, welche SETPIECE-Werkzeuge es hat. Kommt eine Liste, steht die Verbindung.", "Demandez à Claude de lister ses outils SETPIECE. Si la liste apparaît, la connexion fonctionne.") },
    { title: localText("Entwurf erstellen lassen", "Créer un brouillon avec Claude"), text: localText("Claude legt einen privaten Entwurf an und gibt dir den Editor-Link. Du prüfst Rollen und Laufwege, bevor du etwas freigibst.", "Claude crée un brouillon privé et fournit le lien vers l’éditeur. Vérifiez les rôles et les courses avant de partager la combinaison.") },
  ],
  import: [
    { title: localText("Playbook öffnen", "Ouvrir le playbook"), text: localText("Im Playbook deines Teams auf «Mit KI importieren» tippen. Du siehst den Knopf nur, wenn dein Team im Team-Tarif ist und der KI-Import freigeschaltet wurde.", "Dans le playbook de votre équipe, sélectionnez « Importer avec l’IA ». Ce bouton apparaît si votre équipe dispose de l’offre Team et si l’import par IA est activé.") },
    { title: localText("Foto oder Text wählen", "Choisir une photo ou un texte"), text: localText("Lade ein Foto einer Skizze oder Taktiktafel hoch oder beschreibe die Ecke, den Freistoss oder den Einwurf mit Text. Wähle den Standardtyp und tippe auf «Vorschau erstellen».", "Ajoutez une photo du croquis ou du tableau tactique, ou décrivez le corner, le coup franc ou la touche. Choisissez le type de combinaison, puis « Créer l’aperçu ».") },
    { title: localText("Prüfen und speichern", "Vérifier et enregistrer"), text: localText("Du siehst Rollen, Gegner, Ball und bis zu drei Phasen als Vorschau. Korrigiere, was nicht stimmt, und speichere. Der Entwurf öffnet sich im Editor und bleibt privat.", "L’aperçu montre les rôles, les adversaires, le ballon et jusqu’à trois phases. Corrigez les détails et enregistrez. Le brouillon s’ouvre dans l’éditeur et reste privé.") },
  ],
};

/** Zeitpunkte (ms), zu denen die Phasen einer Szene beginnen, und ihre Gesamtdauer. */
const SCENES: Record<Guide, { at: number[]; end: number }[]> = {
  connect: [
    { at: [0, 1200, 2600, 3600], end: 6000 },
    { at: [0, 1000, 1800, 3000, 4400, 5600], end: 7400 },
    { at: [0, 1500, 3000], end: 5400 },
    { at: [0, 1800], end: 6200 },
    { at: [0, 1700, 3400], end: 6800 },
  ],
  import: [
    { at: [0, 1300], end: 4200 },
    { at: [0, 1400, 2800], end: 5600 },
    { at: [0, 1800, 3600], end: 6800 },
  ],
};

const URL_TEXT = 'https://setpiece.performiq.ch/mcp';

/** Tippt `text` nach dem Einblenden in rund `ms` Millisekunden ein. */
function Typed({ text, ms = 900, instant }: { text: string; ms?: number; instant?: boolean }) {
  const [n, setN] = useState(instant ? text.length : 0);
  useEffect(() => {
    if (instant) {
      setN(text.length);
      return;
    }
    setN(0);
    const step = Math.max(16, Math.floor(ms / Math.max(1, text.length)));
    const id = window.setInterval(() => setN(v => (v >= text.length ? v : v + 1)), step);
    return () => window.clearInterval(id);
  }, [text, ms, instant]);
  return <>{text.slice(0, n)}</>;
}

function Reveal({ show, children, className = '' }: { show: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div
      aria-hidden={!show}
      className={`transition-all duration-500 ease-out motion-reduce:transition-none ${show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'} ${className}`}
    >
      {children}
    </div>
  );
}

/** Hebt ein Element mit einem pulsierenden Ring hervor. */
const hl = (on: boolean) => (on ? 'ring-2 ring-primary ring-offset-2 ring-offset-card motion-safe:animate-pulse' : '');

function Chrome({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xl">
      <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-3 py-2">
        <span className="flex gap-1.5" aria-hidden="true">
          <i className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
          <i className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
          <i className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
        </span>
        <span className="mx-auto truncate text-[11px] font-medium text-muted-foreground sm:text-xs">{title}</span>
        <span className="w-9" aria-hidden="true" />
      </div>
      <div className="relative min-h-0 flex-1 p-3 text-xs sm:p-5 sm:text-sm">{children}</div>
    </div>
  );
}

const Btn = ({ children, on, primary }: { children: React.ReactNode; on?: boolean; primary?: boolean }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium sm:text-xs ${
      primary ? 'border-transparent bg-primary text-primary-foreground' : 'border-border bg-background'
    } ${hl(!!on)}`}
  >
    {children}
  </span>
);

const Field = ({ label, on, children, mono }: { label: string; on?: boolean; children: React.ReactNode; mono?: boolean }) => (
  <div>
    <p className="mb-0.5 text-[11px] text-muted-foreground">{label}</p>
    <div className={`break-all rounded-md border border-border bg-background px-2.5 py-1.5 ${mono ? 'font-mono text-[10px] sm:text-xs' : ''} ${hl(!!on)}`}>{children}</div>
  </div>
);

const Bubble = ({ children }: { children: React.ReactNode }) => (
  <div className="flex justify-end">
    <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-muted px-3 py-2">{children}</div>
  </div>
);

/** Kleines Spielfeld mit Rollen; `phase` 1 bis 3 verschiebt die Punkte wie in den Phasen des Imports. */
function MiniPitch({ phase }: { phase: number }) {
  const mates: [number, number][][] = [
    [[22, 18], [36, 38], [58, 30]],
    [[24, 22], [44, 34], [62, 26]],
    [[28, 26], [54, 30], [70, 22]],
  ];
  const foes: [number, number][] = [[48, 20], [56, 38], [66, 34]];
  const p = Math.min(Math.max(phase, 1), 3) - 1;
  return (
    <svg viewBox="0 0 100 56" className="h-full w-full" role="img" aria-label={localText("Vorschau einer Ecke mit drei Phasen", "Aperçu d’un corner en trois phases")}>
      <rect x="1" y="1" width="98" height="54" rx="3" className="fill-muted/40 stroke-border" />
      <rect x="62" y="1" width="37" height="54" className="fill-none stroke-border" />
      {foes.map(([x, y], i) => (
        <circle key={`f${i}`} cx={x} cy={y} r="2.6" className="fill-destructive/70" />
      ))}
      {mates[p].map(([x, y], i) => (
        <circle key={`m${i}`} cx={x} cy={y} r="2.8" className="fill-primary" />
      ))}
      <path d={`M ${mates[p][0][0]} ${mates[p][0][1]} Q 50 ${10 + p * 6} ${mates[p][2][0]} ${mates[p][2][1]}`} className="fill-none stroke-primary stroke-[0.8]" strokeDasharray="2 1.6" />
      <circle cx="5" cy="5" r="1.8" className="fill-foreground" />
    </svg>
  );
}

function ConnectScene({ i, p, still }: { i: number; p: number; still: boolean }) {
  if (i === 0) {
    return (
      <Chrome title={localText("SETPIECE · Einstellungen", "SETPIECE · Paramètres")}>
        <div className="rounded-lg border border-border p-3 sm:p-4">
          <p className="flex items-center gap-1.5 font-semibold">{localText("KI-Assistenten verbinden (MCP)", "Connecter des assistants IA (MCP)")}</p>
          <p className="mt-1.5 text-[11px] text-muted-foreground">{localText("Team", "Équipe")}</p>
          <div className="mt-1 w-fit rounded-md border border-border bg-background px-2.5 py-1.5">U17</div>
          <p className="mt-2 text-[11px] text-muted-foreground">{p >= 1 ? localText("Zugriff aktiv", "Accès activé") : localText("Zugriff deaktiviert", "Accès désactivé")}</p>
          <div className="mt-2">
            {p >= 1 ? (
              <Btn>{localText("Zugriff für dieses Team widerrufen", "Révoquer l’accès pour cette équipe")}</Btn>
            ) : (
              <Btn primary on={p === 0}>
                {localText("Zugriff für dieses Team aktivieren", "Activer l’accès pour cette équipe")}
              </Btn>
            )}
          </div>
          <Reveal show={p >= 2} className="mt-3">
            <p className="mb-1 text-[11px] text-muted-foreground">{localText("MCP-Server-Adresse", "Adresse du serveur MCP")}</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-md border border-border bg-background px-2.5 py-2 font-mono text-[10px] sm:text-xs">{URL_TEXT}</code>
              <span className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] ${hl(p === 2)}`}>
                {p >= 3 && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
                {p >= 3 ? localText("Kopiert", "Copié") : localText("Kopieren", "Copier")}
              </span>
            </div>
          </Reveal>
        </div>
      </Chrome>
    );
  }

  if (i === 1) {
    return (
      <Chrome title="claude.ai · Connectors">
        <div className="flex items-center justify-between">
          <p className="font-semibold">Connectors</p>
          <Btn on={p === 0}>+ Add custom connector</Btn>
        </div>
        <Reveal show={p >= 1} className="absolute inset-x-3 top-10 rounded-lg border border-border bg-card p-3 shadow-2xl sm:inset-x-10">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="font-semibold">Add custom connector</p>
            <Btn primary on={p === 5}>
              Add
            </Btn>
          </div>
          <div className="space-y-1.5">
            <Field label="Name" on={p === 2}>
              {p >= 2 ? <Typed text="SETPIECE" ms={500} instant={still} /> : ' '}
            </Field>
            <Field label="Remote MCP server URL" on={p === 3} mono>
              {p >= 3 ? <Typed text={URL_TEXT} ms={1100} instant={still} /> : ' '}
            </Field>
            <Reveal show={p >= 4}>
              <Field label="Advanced settings · OAuth Client ID" on={p === 4} mono>
                {p >= 4 ? <Typed text={localText("deine-client-id", "votre-identifiant")} ms={600} instant={still} /> : ' '}
              </Field>
            </Reveal>
          </div>
        </Reveal>
      </Chrome>
    );
  }

  if (i === 2) {
    return (
      <Chrome title={localText("SETPIECE · Anmeldung", "SETPIECE · Connexion")}>
        <div className="mx-auto max-w-sm rounded-lg border border-border p-4 text-center">
          <ShieldCheck className="mx-auto mb-2 h-7 w-7 text-primary" aria-hidden="true" />
          <p className="font-semibold">{localText("Claude möchte auf SETPIECE zugreifen", "Claude souhaite accéder à SETPIECE")}</p>
          <p className="mt-1 text-[11px] text-muted-foreground sm:text-xs">{localText("Vorlagen suchen und private Entwürfe anlegen. Nur für das gewählte Team.", "Rechercher des modèles et créer des brouillons privés pour cette équipe uniquement.")}</p>
          <div className={`mx-auto mt-3 w-fit rounded-md border border-border bg-background px-3 py-1.5 ${hl(p === 0)}`}>Team: U17</div>
          <div className="mt-3 flex justify-center">
            {p >= 2 ? (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary">
                <Check className="h-4 w-4" aria-hidden="true" />
                {localText("Verbunden", "Connecté")}
              </span>
            ) : (
              <Btn primary on={p === 1}>
                {localText("Zustimmen", "Autoriser")}
              </Btn>
            )}
          </div>
        </div>
      </Chrome>
    );
  }

  if (i === 3) {
    const tools = [localText("Vorlagenbibliothek durchsuchen", "Rechercher des modèles"), localText("Private Entwürfe im Team anlegen", "Créer des brouillons privés"), localText("Editor-Link zum Prüfen", "Fournir un lien vers l’éditeur")];
    return (
      <Chrome title="claude.ai">
        <Bubble>
          <Typed text={localText("Welche SETPIECE-Werkzeuge hast du?", "Quels sont tes outils SETPIECE ?")} ms={1100} instant={still} />
        </Bubble>
        <Reveal show={p >= 1} className="mt-3 max-w-[92%]">
          <p className="mb-1.5 flex items-center gap-1.5 font-medium">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {localText("Ich kann mit SETPIECE:", "Avec SETPIECE, je peux")}
          </p>
          <ul className="space-y-1">
            {tools.map((a, k) => (
              <li
                key={a}
                className="flex items-center gap-2 text-muted-foreground transition-all duration-500 motion-reduce:transition-none"
                style={{ transitionDelay: p >= 1 && !still ? `${300 + k * 350}ms` : '0ms', opacity: p >= 1 ? 1 : 0 }}
              >
                <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                {a}
              </li>
            ))}
          </ul>
        </Reveal>
      </Chrome>
    );
  }

  return (
    <Chrome title="claude.ai">
      <Bubble>{localText("Erstelle eine kurze Ecke links als Entwurf für die U17.", "Prépare un corner court à gauche pour les U17.")}</Bubble>
      <Reveal show={p >= 1} className="mt-3 rounded-lg border border-border p-2.5 sm:p-3">
        <p className="font-medium">{localText("Entwurf «Kurze Ecke links» gespeichert", "Brouillon « Corner court à gauche » enregistré")}</p>
        <p className="mt-0.5 text-muted-foreground">{localText("Privat im Team U17 · 3 Phasen · 10 Rollen", "Privé · U17 · 3 phases · 10 rôles")}</p>
        <div className="mt-2">
          <Btn on={p === 2}>{localText("Im Editor öffnen", "Ouvrir dans l’éditeur")}</Btn>
        </div>
      </Reveal>
      <Reveal show={p >= 2} className="mt-2.5">
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {localText("Die Spieler sehen nichts, bis du den Standard freigibst.", "Les joueurs ne voient rien avant le partage.")}
        </p>
      </Reveal>
    </Chrome>
  );
}

function ImportScene({ i, p }: { i: number; p: number }) {
  if (i === 0) {
    return (
      <Chrome title="SETPIECE · Playbook">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-base font-bold">Playbook</p>
            <p className="text-[11px] text-muted-foreground">{localText("Deine Standards und die Vorlagenbibliothek", "Vos combinaisons et la bibliothèque de modèles")}</p>
          </div>
          <div className="flex gap-2">
            <Btn on={p === 0}>
              <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
              {localText("Mit KI importieren", "Importer avec l’IA")}
            </Btn>
            <Btn primary>{localText("+ Leeren Standard anlegen", "+ Créer une combinaison")}</Btn>
          </div>
        </div>
        <Reveal show={p >= 1} className="absolute inset-x-3 bottom-3 top-20 rounded-lg border border-border bg-card p-3 shadow-2xl sm:inset-x-10 sm:p-4">
          <p className="font-semibold">{localText("Standard mit KI importieren", "Importer avec l’IA")}</p>
          <p className="text-[11px] text-muted-foreground">{localText("Übertrage eine Ecke, einen Freistoss oder einen Einwurf als privaten Entwurf in den Editor.", "Importez un corner, un coup franc ou une touche dans l’éditeur en brouillon privé.")}</p>
        </Reveal>
      </Chrome>
    );
  }

  if (i === 1) {
    return (
      <Chrome title={localText("Standard mit KI importieren", "Importer avec l’IA")}>
        <div className="flex gap-2">
          <Btn primary>
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            {localText("Foto", "Photo")}
          </Btn>
          <Btn>
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {localText("Text", "Texte")}
          </Btn>
        </div>
        <div className={`mt-3 flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-3 ${hl(p === 0)}`}>
          <Camera className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {p >= 1 ? <span className="font-medium">{localText("Ecke_Skizze.jpg", "croquis_corner.jpg")}</span> : <span className="text-muted-foreground">{localText("Foto der Skizze wählen", "Choisir une photo du croquis")}</span>}
          {p >= 1 && <Check className="ml-auto h-4 w-4 text-primary" aria-hidden="true" />}
        </div>
        <Reveal show={p >= 1} className="mt-2.5">
          <p className="text-[11px] text-muted-foreground">{localText("Bildausschnitt und Hinweis: Gestrichelte Pfeile sind Laufwege.", "Recadrez et précisez que les flèches en pointillé indiquent les courses.")}</p>
        </Reveal>
        <div className="mt-3">
          <Btn primary on={p === 2}>
            {localText("Vorschau erstellen", "Créer l’aperçu")}
          </Btn>
        </div>
      </Chrome>
    );
  }

  return (
    <Chrome title={localText("Vorschau des Entwurfs", "Aperçu du brouillon")}>
      <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr]">
        <div className="aspect-[100/56] overflow-hidden rounded-md border border-border">
          <MiniPitch phase={p === 0 ? 1 : p === 1 ? 2 : 3} />
        </div>
        <div>
          <p className="font-medium">{localText("Entwurf: Kurze Ecke links", "Brouillon · Corner court à gauche")}</p>
          <ul className="mt-1.5 space-y-1 text-muted-foreground">
            <li className={p === 0 ? 'text-foreground' : ''}>{localText("Phase 1 · Kurz auf die 10", "Phase 1 · Passe courte au 10")}</li>
            <li className={p === 1 ? 'text-foreground' : ''}>{localText("Phase 2 · Rückpass auf die 8", "Phase 2 · Remise au 8")}</li>
            <li className={p >= 2 ? 'text-foreground' : ''}>{localText("Phase 3 · Flacher Abschluss", "Phase 3 · Frappe à ras de terre")}</li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn on={p === 1}>{localText("Rollen prüfen", "Vérifier les rôles")}</Btn>
            <Btn primary on={p === 2}>
              {p >= 2 ? localText("Im Editor öffnen", "Ouvrir dans l’éditeur") : localText("Speichern", "Enregistrer")}
            </Btn>
          </div>
        </div>
      </div>
    </Chrome>
  );
}

export function KiSteps({ guide }: { guide: Guide }) {
  const steps = STEPS[guide];
  const scenes = SCENES[guide];
  const total = steps.length;
  const reduced = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const last = (k: number) => scenes[k].at.length - 1;
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState(reduced ? last(0) : 0);
  const [playing, setPlaying] = useState(!reduced);
  const [visible, setVisible] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const running = playing && visible && !reduced;
  const label = guide === 'connect' ? localText("Animierte Anleitung: SETPIECE mit Claude verbinden", "Guide animé pour connecter SETPIECE à Claude") : localText("Animierte Anleitung: Standard mit KI importieren", "Guide animé pour importer une combinaison par IA");

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!running) {
      setPhase(last(step));
      return;
    }
    setPhase(0);
    const s = scenes[step];
    const ids = s.at.map((t, k) => window.setTimeout(() => setPhase(k), t));
    ids.push(window.setTimeout(() => setStep(v => (v + 1) % total), s.end));
    return () => ids.forEach(id => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, running, total, guide]);

  const go = (k: number) => {
    setStep(k);
    setPhase(reduced ? last(k) : 0);
  };
  const still = !running;

  return (
    <div ref={root} role="group" aria-roledescription={localText("Karussell", "Carrousel")} aria-label={label} className="w-full">
      <div className="relative h-[19rem] sm:h-[21rem]">
        {guide === 'connect' ? <ConnectScene key={step} i={step} p={phase} still={still} /> : <ImportScene key={step} i={step} p={phase} />}
      </div>

      <div className="mt-4 flex items-center gap-1.5" role="tablist" aria-label={label}>
        {steps.map((s, k) => (
          <button
            key={s.title}
            type="button"
            role="tab"
            aria-selected={k === step}
            aria-label={localText(`Schritt ${k + 1} von ${total}: ${s.title}`, `Étape ${k + 1} sur ${total} : ${s.title}`)}
            onClick={() => go(k)}
            className="flex min-h-11 flex-1 items-center"
          >
            <span className="relative block h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <span
                key={`${k}-${k === step ? `${step}-${running}` : 'x'}`}
                className={`absolute inset-y-0 left-0 rounded-full bg-primary ${k < step ? 'w-full' : k === step ? '' : 'w-0'}`}
                style={k === step ? (running ? { width: '100%', transition: `width ${scenes[k].end}ms linear` } : { width: '100%' }) : undefined}
              />
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPlaying(v => !v)}
          disabled={reduced}
          className="ml-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted disabled:opacity-40"
          aria-label={playing && !reduced ? localText("Animation anhalten", "Mettre en pause") : localText("Animation abspielen", "Lire l’animation")}
        >
          {playing && !reduced ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
        </button>
        <button
          type="button"
          onClick={() => {
            setPlaying(true);
            go(0);
          }}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted"
          aria-label={localText("Von vorn beginnen", "Recommencer")}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 min-h-[5.5rem]" aria-live="polite">
        <p className="text-xs font-medium text-primary">{localText("Schritt", "Étape")} {step + 1} {localText("von", "sur")} {total}</p>
        <p className="mt-0.5 text-lg font-semibold leading-snug">{steps[step].title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{steps[step].text}</p>
      </div>
    </div>
  );
}
