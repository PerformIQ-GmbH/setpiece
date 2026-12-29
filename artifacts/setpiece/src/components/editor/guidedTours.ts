import { localText } from '../../lib/frEditor.ts';
import { useCallback, useEffect, useState } from 'react';
import {
  Sparkles, PenLine, MousePointerClick, Users, Film, Eye, Send, Printer, PartyPopper,
  ListOrdered, Target, QrCode, UserPlus, Pencil, Trophy, CheckCircle2, ClipboardList, Wand2,
} from 'lucide-react';

export interface TourStep {
  title: string;
  icon: React.ElementType;
  /** Warum lohnt sich das? Eine Zeile, die den Nutzen nennt. */
  benefit: string;
  /** Was tue ich hier? Kurz und konkret. */
  body: string[];
  /** Abweichender Text für Handys. */
  mobileBody?: string[];
  /** Erster sichtbare Treffer gewinnt; ohne Treffer zentrierte Karte ohne Spotlight. */
  desktop?: string[];
  mobile?: string[];
  side?: 'right' | 'left' | 'bottom' | 'top';
  /** Abschlussschritt: Checkliste statt Text. */
  checklist?: Array<{ icon: React.ElementType; text: string }>;
  celebrate?: boolean;
}

export interface Tour {
  /** localStorage-Schlüssel; «true» = abgeschlossen oder übersprungen. */
  key: string;
  steps: TourStep[];
  restartHint?: string;
}

// v2: neue Tour; wer die alte Version schon weggeklickt hat, sieht diese einmal.
export const EDITOR_TOUR: Tour = {
  key: 'setpiece-tour-v2',
  restartHint: localText('Die Tour startest du jederzeit neu über das Menü.', "Tu peux relancer la visite à tout moment depuis le menu."),
  steps: [
    {
      title: localText('Willkommen im Standards-Editor', "Bienvenue dans l’éditeur de coups de pied arrêtés"), icon: Sparkles,
      benefit: localText('In 2 Minuten zum ersten Standard, den dein ganzes Team versteht.', "En deux minutes, prépare une combinaison que toute ton équipe comprendra."),
      body: [localText('Zeichne Laufwege statt lange zu erklären.', "Trace les courses pour éviter les longues explications."), localText('Jeder Spieler sieht seine Rolle auf dem Handy.', "Chaque joueur retrouve son rôle sur son téléphone."), localText('Gegner erkennen, Signal geben, richtig reagieren.', "Lis le dispositif adverse, donne le signal et adapte le jeu.")],
    },
    {
      title: localText('Das Spielfeld', "Le terrain"), icon: MousePointerClick,
      benefit: localText('Hier entsteht dein Standard. Was du siehst, sehen später die Spieler.', "Dessine ici la combinaison que les joueurs verront ensuite."),
      body: [localText('Klicke aufs Feld, um Spieler zu setzen und Wege zu zeichnen.', "Clique sur le terrain pour placer les joueurs et tracer leurs courses."), localText('Doppelklick oder Enter beendet einen Weg.', "Double-clique ou appuie sur Entrée pour terminer le tracé.")],
      mobileBody: [localText('Tippe aufs Feld, um Spieler zu setzen und Wege zu zeichnen.', "Touche le terrain pour placer les joueurs et tracer leurs courses."), localText('Zwei Finger zoomen, ein Finger verschiebt.', "Zoome avec deux doigts et déplace la vue avec un doigt.")],
      desktop: ['[data-tutorial="pitch"]'], mobile: ['[data-tutorial="pitch"]'], side: 'bottom',
    },
    {
      title: localText('Werkzeuge', "Outils"), icon: PenLine,
      benefit: localText('Gestrichelt = Laufweg, durchgezogen = Pass. So liest jeder es sofort.', "Les pointillés indiquent une course, le trait plein une passe."),
      body: [localText('Wähle Spieler, Gegner, Ball, Laufweg oder Pass.', "Choisis un joueur, un adversaire, le ballon, une course ou une passe."), localText('Tipp: V, R, L, P wählen Werkzeuge per Tastatur.', "Les touches V, R, L et P sélectionnent les outils.")],
      mobileBody: [localText('Öffne die Werkzeuge unten links.', "Ouvre les outils en bas à gauche."), localText('Wähle Spieler, Gegner, Ball, Laufweg oder Pass.', "Choisis un joueur, un adversaire, le ballon, une course ou une passe.")],
      desktop: ['[data-tutorial="toolbar"]'], mobile: ['[data-tutorial="mobile-tools"]'], side: 'right',
    },
    {
      title: localText('Rollen und Spieler', "Rôles et joueurs"), icon: Users,
      benefit: localText('Die App schlägt vor, wer am besten passt, nach Grösse, Kopfball und Tempo.', "L’application suggère les profils les plus adaptés selon la taille, le jeu de tête et la vitesse."),
      body: [localText('Jede Rolle wird ein Marker auf dem Feld.', "Chaque rôle apparaît sur le terrain."), localText('Weise Spieler zu und lege eine Ersatzperson fest.', "Attribue les rôles aux joueurs et prévois un remplaçant.")],
      mobileBody: [localText('Tippe auf das Spieler-Symbol unten rechts.', "Touche l’icône du joueur en bas à droite."), localText('Dort legst du Rollen an und weist Spieler zu.', "Tu peux y créer des rôles et les attribuer.")],
      desktop: ['[data-tutorial="inspector"]'], mobile: ['[data-tutorial="mobile-roles"]'], side: 'left',
    },
    {
      title: localText('Phasen und Ablauf', "Étapes et déroulement"), icon: Film,
      benefit: localText('Zeige den Ablauf in Schritten: wenn das, dann das.', "Décompose la combinaison pour montrer chaque enchaînement."),
      body: [localText('Mit + fügst du eine Phase hinzu.', "Ajoute une étape avec le bouton +."), localText('Play spielt den Ablauf ab, ideal zum Durchsprechen in der Garderobe.', "Lance la lecture pour revoir la combinaison au vestiaire.")],
      desktop: ['[data-tutorial="bottombar"]'], mobile: ['[data-tutorial="bottombar"]'], side: 'top',
    },
    {
      title: localText('Varianten: Gegner erkennen', "Variantes selon le dispositif adverse"), icon: Eye,
      benefit: localText('Gegen Raumdeckung anders als gegen Manndeckung, ohne neuen Standard.', "Adapte la combinaison au marquage individuel ou en zone, sans en créer une autre."),
      body: [localText('Pro Variante notierst du, woran man den Gegner erkennt.', "Indique les indices à repérer dans la défense adverse pour chaque variante."), localText('Und welches Teamsignal gilt, zum Beispiel «Arm hoch».', "Précise le signal convenu, par exemple un bras levé.")],
      desktop: ['[data-tutorial="variants"]'], mobile: ['[data-tutorial="variants"]'], side: 'bottom',
    },
    {
      title: localText('An Spieler senden', "Envoyer aux joueurs"), icon: Send,
      benefit: localText('Danach sieht jeder Spieler seine Rolle, mit Quiz und Rückmeldung an dich.', "Chaque joueur voit ensuite son rôle et peut répondre au quiz. Tu reçois ses résultats."),
      body: [localText('Der Knopf veröffentlicht den Standard und gibt dir den Link für den Teamchat.', "Le bouton publie la combinaison et te donne le lien pour le groupe de l’équipe."), localText('Änderungen bleiben Entwurf, bis du erneut sendest.', "Les modifications restent en brouillon jusqu’au prochain envoi.")],
      desktop: ['[data-tutorial="publish"]', '[data-tutorial="header"]'], mobile: ['[data-tutorial="publish"]', '[data-tutorial="header"]'], side: 'bottom',
    },
    {
      title: localText('Du bist bereit', "Tout est prêt"), icon: PartyPopper, benefit: localText('So geht es weiter:', "Prochaines étapes :"), body: [], celebrate: true,
      checklist: [
        { icon: PenLine, text: localText('Standard zeichnen und Rollen zuweisen', "Dessiner la combinaison et attribuer les rôles") },
        { icon: Eye, text: localText('Variante mit Gegnererkennung und Signal anlegen', "Créer une variante avec les indices à repérer et le signal") },
        { icon: Send, text: localText('An Spieler senden', "Envoyer aux joueurs") },
        { icon: Printer, text: localText('Am Spieltag «Drucken → Garderobe» für den Aushang', "Le jour du match, choisir « Imprimer → Vestiaire » pour l’affichage") },
      ],
    },
  ],
};

export const MATCHDAY_TOUR: Tour = {
  key: 'setpiece-tour-matchday-v1',
  restartHint: localText('Die Tour startest du jederzeit neu mit «Tour» oben rechts.', "Relance la visite à tout moment en haut à droite."),
  steps: [
    {
      title: localText('Dein Spieltag in 4 Schritten', "Ton match en 4 étapes"), icon: Sparkles,
      benefit: localText('Vom Kader zum fertigen Blatt für die Garderobe, ohne Papierkram.', "Prépare la fiche du vestiaire à partir de ton effectif, sans paperasse."),
      body: [localText('Aufstellung festlegen.', "Définis la composition."), localText('Rollen vorschlagen lassen.', "Demande des suggestions de rôles."), localText('Schützen bestimmen.', "Désigne les tireurs."), localText('Ausdrucken und aufhängen.', "Imprime et affiche la fiche.")],
    },
    {
      title: localText('Aufstellung und Bank', "Titulaires et remplaçants"), icon: ListOrdered,
      benefit: localText('Einmal wählen, alle Werkzeuge nutzen sie automatisch.', "Ta sélection s’applique à tous les outils."),
      body: [localText('Wähle Startelf und Bank. Jeder Spieler steht nur auf einer Liste.', "Choisis les titulaires et les remplaçants. Chaque joueur figure sur une seule liste."), localText('Mit «Aufgebot speichern» speicherst du die Auswahl.', "Enregistre ta sélection.")],
      desktop: ['[data-tutorial="squad"]'], mobile: ['[data-tutorial="squad"]'], side: 'bottom',
    },
    {
      title: localText('Elfmeter und Freistoss', "Penalty et coup franc"), icon: Target,
      benefit: localText('Die Schützen stehen gross auf dem Aushang. Niemand muss fragen.', "Les tireurs sont bien visibles sur l’affiche du vestiaire."),
      body: [localText('Wähle bis zu 3 Schützen in Reihenfolge.', "Choisis jusqu’à trois tireurs par ordre de priorité."), localText('Speichern nicht vergessen.', "Pense à enregistrer.")],
      desktop: ['[data-tutorial="takers"]', '[data-tutorial="squad"]'], mobile: ['[data-tutorial="takers"]', '[data-tutorial="squad"]'], side: 'top',
    },
    {
      title: localText('Assistent: Rollen vorschlagen', "Assistant de répartition des rôles"), icon: Wand2,
      benefit: localText('Die App schlägt für jeden Standard die passenden Spieler vor, mit Ersatz.', "L’application suggère des joueurs et leurs remplaçants pour chaque combinaison."),
      body: [localText('Der Vorschlag nutzt Grösse, Kopfball, Tempo und die Rollen der Spieler.', "Les suggestions tiennent compte de la taille, du jeu de tête, de la vitesse et des rôles."), localText('Du siehst Begründungen und übernimmst mit einem Klick.', "Consulte les explications et applique les suggestions en un clic.")],
      desktop: ['[data-tutorial="assistant"]'], mobile: ['[data-tutorial="assistant"]'], side: 'bottom',
    },
    {
      title: localText('Ausdrucken für Garderobe und Bank', "Imprimer pour le vestiaire et le banc"), icon: Printer,
      benefit: localText('Ein Blatt A4 oder A3: Gegner erkennen, Signal, Bild. Doppelt gedruckt dient es als Bankkarte.', "Une fiche A4 ou A3 réunit les indices, le signal et le schéma. Prévois un deuxième exemplaire pour le banc."),
      body: [localText('Wähle «Drucken», dann Garderobe A4 oder A3.', "Choisis « Imprimer », puis le format A4 ou A3 pour le vestiaire."), localText('Auf der Bank trägst du Wechsel direkt auf dem Blatt ein.', "Sur le banc, note les changements directement sur la fiche.")],
      desktop: ['[data-tutorial="print"]'], mobile: ['[data-tutorial="print"]'], side: 'bottom',
    },
    {
      title: localText('Spieler informieren', "Informer les joueurs"), icon: QrCode,
      benefit: localText('Jeder Spieler öffnet seine Rolle per QR-Code oder Link im Handy.', "Chaque joueur accède à son rôle sur son téléphone via un code QR ou un lien."),
      body: [localText('«Teilen» erzeugt den Link für diesen Spieltag.', "Le bouton de partage crée le lien de ce match."), localText('Du siehst, wer seine Aufgaben gelesen oder das Quiz bestanden hat.', "Tu vois qui a lu les consignes ou réussi le quiz.")],
      desktop: ['[data-tutorial="share"]'], mobile: ['[data-tutorial="share"]'], side: 'bottom',
    },
    {
      title: localText('Bereit für den Spieltag', "Tout est prêt pour le match"), icon: PartyPopper, benefit: localText('Kurz zusammengefasst:', "En résumé :"), body: [], celebrate: true,
      checklist: [
        { icon: ListOrdered, text: localText('Aufstellung und Schützen speichern', "Enregistrer la composition et les tireurs") },
        { icon: Wand2, text: localText('Assistent Rollen vorschlagen lassen', "Demander des suggestions de rôles à l’assistant") },
        { icon: Printer, text: localText('Drucken → Garderobe, doppelt für die Bank', "Imprimer la fiche du vestiaire en double pour le banc") },
        { icon: QrCode, text: localText('Link an die Spieler schicken', "Envoyer le lien aux joueurs") },
      ],
    },
  ],
};

export const ROSTER_TOUR: Tour = {
  key: 'setpiece-tour-roster-v1',
  restartHint: localText('Die Tour startest du jederzeit neu mit «Tour» oben rechts.', "Relance la visite à tout moment en haut à droite."),
  steps: [
    {
      title: localText('Dein Kader in 1 Minute', "Ton effectif en une minute"), icon: Sparkles,
      benefit: localText('Spieler tragen ihre Daten selbst ein, du sparst dir das Abtippen.', "Les joueurs saisissent eux-mêmes leurs données. Tu évites de tout recopier."),
      body: [localText('Per QR-Code oder Link beitreten lassen.', "Invite-les par code QR ou par lien."), localText('Fehlende Werte schnell nachtragen.', "Complète les données manquantes.")],
    },
    {
      title: localText('Spieler einladen', "Inviter des joueurs"), icon: QrCode,
      benefit: localText('Ein Link oder QR-Code genügt. Kein Konto, kein Passwort für Spieler.', "Un lien ou un code QR suffit. Aucun compte ni mot de passe requis pour les joueurs."),
      body: [localText('Der Spieler gibt Name, Nummer, Grösse, Fuss, Kopfball, Tempo und seine Standard-Rollen an.', "Chaque joueur renseigne son nom, son numéro, sa taille, son pied fort, son jeu de tête, sa vitesse et ses rôles sur coups de pied arrêtés."), localText('Du kannst den Link jederzeit ersetzen oder sperren.', "Tu peux remplacer ou désactiver le lien à tout moment.")],
      desktop: ['[data-tutorial="invite"]'], mobile: ['[data-tutorial="invite"]'], side: 'bottom',
    },
    {
      title: localText('Schnell nachtragen', "Compléter les données"), icon: Pencil,
      benefit: localText('Die Rollenvorschläge werden so gut wie die Daten. Hier ergänzt du sie in Sekunden.', "Des données précises améliorent les suggestions de rôles. Quelques secondes suffisent pour les compléter."),
      body: [localText('Fuss, Grösse, Kopfball und Tempo änderst du direkt in der Zeile.', "Modifie directement le pied fort, la taille, le jeu de tête et la vitesse dans la ligne."), localText('Gelbe «Selbstangabe» heisst: vom Spieler eingetragen. Speichern bestätigt sie.', "Le jaune indique les données saisies par le joueur. Enregistre pour les confirmer.")],
      mobileBody: [localText('Tippe auf einen Spieler. Gelb steht, was noch fehlt.', "Touche un joueur. Les données manquantes sont en jaune."), localText('Gelbe «Selbstangabe» heisst: vom Spieler eingetragen. Speichern bestätigt sie.', "Le jaune indique aussi les données saisies par le joueur. Enregistre pour les confirmer.")],
      desktop: ['[data-tutorial="roster-table"]'], mobile: ['[data-tutorial="roster-cards"]'], side: 'top',
    },
    {
      title: localText('Spieler von Hand anlegen', "Ajouter un joueur manuellement"), icon: UserPlus,
      benefit: localText('Für Spieler ohne Handy: du trägst alles selbst ein.', "Pour les joueurs sans téléphone, saisis les données toi-même."),
      body: [localText('Dort kannst du auch Merkmale wie Schütze, Läufer oder Kopfballspieler setzen.', "Tu peux aussi préciser les profils : tireur, joueur rapide ou bon de la tête.")],
      desktop: ['[data-tutorial="add-player"]'], mobile: ['[data-tutorial="add-player"]'], side: 'bottom',
    },
    {
      title: localText('Fertig', "Terminé"), icon: PartyPopper, benefit: localText('So geht es weiter:', "Prochaines étapes :"), body: [], celebrate: true,
      checklist: [
        { icon: QrCode, text: localText('Link oder QR-Code ans Team schicken', "Envoyer le lien ou le code QR à l’équipe") },
        { icon: Pencil, text: localText('Fehlende Werte in der Liste ergänzen', "Compléter les données manquantes") },
        { icon: Wand2, text: localText('Danach schlägt der Assistent die Rollen vor', "Consulter les suggestions de rôles de l’assistant") },
      ],
    },
  ],
};

export const PLAYER_LIST_TOUR: Tour = {
  key: 'setpiece-tour-player-list-v1',
  steps: [
    {
      title: localText('Willkommen im Team', "Bienvenue dans l’équipe"), icon: Sparkles,
      benefit: localText('Hier siehst du deine Aufgaben bei Standards. Das dauert pro Standard eine Minute.', "Découvre tes missions sur coups de pied arrêtés. Compte une minute par combinaison."),
      body: [localText('Lies deine Rolle.', "Lis ton rôle."), localText('Erkenne das Signal.', "Repère le signal."), localText('Melde deinem Trainer, dass du bereit bist.', "Dis à ton entraîneur que tu es prêt.")],
    },
    {
      title: localText('Dein Fortschritt', "Ta progression"), icon: Trophy,
      benefit: localText('So siehst du auf einen Blick, was noch offen ist.', "Repère en un coup d’œil les missions restantes."),
      body: [localText('Der Balken zählt alle erforderlichen Aufgaben, die du angesehen hast.', "La barre indique combien de missions obligatoires tu as consultées.")],
      desktop: ['[data-tutorial="player-progress"]'], mobile: ['[data-tutorial="player-progress"]'], side: 'bottom',
    },
    {
      title: localText('Deine Aufgaben', "Tes missions"), icon: ClipboardList,
      benefit: localText('Erforderliche zuerst, Optionales danach.', "Les missions obligatoires en premier, puis les facultatives."),
      body: [localText('Tippe eine Aufgabe an, um deine Rolle zu sehen.', "Touche une mission pour voir ton rôle."), localText('Ein grüner Haken heisst: erledigt.', "Une coche verte signale une mission terminée.")],
      desktop: ['[data-tutorial="player-tasks"]'], mobile: ['[data-tutorial="player-tasks"]'], side: 'top',
    },
    {
      title: localText('Los geht’s', "C’est parti"), icon: PartyPopper, benefit: localText('Dein Ablauf:', "Les étapes :"), body: [], celebrate: true,
      checklist: [
        { icon: ClipboardList, text: localText('Aufgabe antippen und deine Rolle lesen', "Choisir une mission et lire ton rôle") },
        { icon: Eye, text: localText('Gegner erkennen und Teamsignal merken', "Observer la défense et retenir le signal de l’équipe") },
        { icon: Trophy, text: localText('Quiz machen oder bestätigen, damit dein Trainer es weiss', "Répondre au quiz ou confirmer la lecture pour informer ton entraîneur") },
      ],
    },
  ],
};

export const PLAYER_TASK_TOUR: Tour = {
  key: 'setpiece-tour-player-task-v1',
  steps: [
    {
      title: localText('Deine Rolle', "Ton rôle"), icon: Trophy,
      benefit: localText('Das ist deine Aufgabe bei diesem Standard, in einem Satz.', "Ta mission sur cette combinaison en une phrase."),
      body: [localText('Schau auch aufs Spielfeld: dort ist deine Position markiert.', "Regarde aussi le terrain pour repérer ta position.")],
      desktop: ['[data-tutorial="player-role"]'], mobile: ['[data-tutorial="player-role"]'], side: 'bottom',
    },
    {
      title: localText('Gegner erkennen, Signal', "Dispositif adverse et signal"), icon: Eye,
      benefit: localText('Daran siehst du, welche Variante gespielt wird.', "Ces indices permettent de reconnaître la variante à jouer."),
      body: [localText('«Gegner erkennen» sagt dir, worauf du achtest.', "La lecture de la défense indique ce que tu dois observer."), localText('«Teamsignal» ist das Zeichen deines Teams.', "Le signal est le geste convenu avec ton équipe.")],
      desktop: ['[data-tutorial="player-cues"]', '[data-tutorial="player-role"]'], mobile: ['[data-tutorial="player-cues"]', '[data-tutorial="player-role"]'], side: 'bottom',
    },
    {
      title: localText('Verstanden? Quiz', "Tu as compris ? Fais le quiz"), icon: CheckCircle2,
      benefit: localText('Mit dem Quiz zeigst du deinem Trainer, dass du bereit bist.', "Le quiz indique à ton entraîneur si tu as compris ta mission."),
      body: [localText('«Angesehen» meldet, dass du die Aufgabe gelesen hast.', "« Vu » signale que tu as lu la mission."), localText('Mit «Ich bin unsicher» meldest du deinem Trainer eine Rückfrage.', "« J’ai un doute » indique à ton entraîneur que tu as une question.")],
      desktop: ['[data-tutorial="player-quiz"]'], mobile: ['[data-tutorial="player-quiz"]'], side: 'top',
    },
  ],
};

/** Gleiche Tour für Aufgaben ohne Quiz. */
export const PLAYER_TASK_TOUR_NO_QUIZ: Tour = {
  ...PLAYER_TASK_TOUR,
  steps: [...PLAYER_TASK_TOUR.steps.slice(0, -1), {
    ...PLAYER_TASK_TOUR.steps[PLAYER_TASK_TOUR.steps.length - 1],
    title: localText('Verstanden? Bestätigen', "Tu as compris ? Confirme"),
    benefit: localText('So weiss dein Trainer, dass du bereit bist.', "Ton entraîneur saura que tu es prêt."),
  }],
};

/**
 * Startet eine Tour einmal automatisch, sobald die Seite bereit ist, und
 * erlaubt jederzeit den Neustart (z. B. über einen «Tour»-Knopf).
 */
export function useGuidedTour(tour: Tour, ready: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let seen = false;
    try { seen = localStorage.getItem(tour.key) === 'true'; } catch { seen = true; }
    if (seen) return;
    const timer = window.setTimeout(() => setOpen(true), 900);
    return () => window.clearTimeout(timer);
  }, [ready, tour.key]);
  const start = useCallback(() => {
    try { localStorage.removeItem(tour.key); } catch { /* private mode */ }
    setOpen(true);
  }, [tour.key]);
  const close = useCallback(() => setOpen(false), []);
  return { open, start, close };
}
