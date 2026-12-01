import type { InsertSetPieceTemplate, TemplateProfile } from "@workspace/db";
import { buildBoard, type BoardSpec, type P } from "./library-board";

type Entry = InsertSetPieceTemplate & { slug: string };
type Role = [name: string, position: P, assignment: string, coachingPoint: string];
type Scene = {
  number: string;
  clipHash: string;
  slug: string;
  title: string;
  category: Entry["category"];
  observation: string;
  cue: string;
  signal: string;
  fallback: string;
  feedback: string;
  roles: Role[];
  board: Pick<BoardSpec, "steps" | "passes" | "runs" | "opponents" | "opponentMoves" | "gk">;
  against: TemplateProfile["against"];
  level: TemplateProfile["level"];
  header: boolean;
  benefit: [string, string];
  limit: [string, string];
  tip: string;
};

const left: P = [0.7, 0.9];
const right: P = [99.3, 0.9];
const edge: Role = ["Rückraum", [52, 39], "Die erste kurze Klärung vor der Box aufnehmen.", "Seitlich offen stehen und bei Druck nach aussen sichern."];
const cover: Role = ["Absicherung", [52, 65], "Den zentralen Konterweg hinter dem Ball schliessen.", "Erst nachrücken, wenn der zweite Ball kontrolliert ist."];
const taker = (at: P, assignment: string, coachingPoint: string): Role => ["Ausführung", at, assignment, coachingPoint];
const pass = (step: number, to: P, label: string, bend?: P) => ({ step, to: bend ? [bend, to] : [to], label, curved: !!bend });
const run = (role: string, step: number, ...to: P[]) => ({ role, step, to, curved: to.length > 1 });

const scenes: Scene[] = [
  {
    number: "01", clipHash: "ccfb40b2ec", slug: "freistoss-rechts-aus-dem-pulk", title: "Freistoss rechts · Diagonal aus dem Pulk", category: "direct_free_kick_right",
    observation: "Ein seitlicher Freistoss von rechts fliegt vor den Fünfmeterraum. Aus einer engen Gruppe starten mehrere Angreifer diagonal zum Tor. Der Abschluss ist als Kopfball erfasst. Die genaue Zuordnung im Pulk bleibt verdeckt. Die Laufwege sind eine Annäherung für das Training.",
    cue: "Die Abwehr steht beim seitlichen Freistoss in zwei engen Gruppen. Zwischen den Gruppen ist ein diagonaler Laufweg zur Torraumkante offen.",
    signal: "Los mit dem Schlag", fallback: "Wenn der diagonale Korridor zugeschoben ist, über die erste Gruppe auf das lange Ziel flanken.",
    feedback: "War das Ziel beim Ballkontakt auf Höhe der Linie? Kam die Flanke in seinen Lauf? Wer deckte den zentralen zweiten Ball?",
    roles: [taker([83, 38], "Mit Zug über die erste Abwehrgruppe an den Fünfmeterraum flanken.", "Die Flugbahn früh senken lassen."),
      ["Kurzer Lauf", [63, 22], "Den ersten Zielraum anlaufen und dort anspielbar bleiben.", "Halbe Körperbreite Vorsprung schaffen und keinesfalls halten."],
      ["Kopfballziel", [55, 27], "Hinter dem ersten Lauf diagonal in die Mitte stossen und köpfen.", "Mit Ballkontakt starten und den Kopfball seitlich vom Torhüter platzieren."],
      ["Langes Ziel", [39, 24], "Den zweiten Pfosten für einen durchgehenden Ball besetzen.", "Hinter dem Kopfballziel bleiben."], edge, cover],
    board: { steps: ["Aufstellung und Linie prüfen", "Flanke und gestaffelte Tiefenläufe", "Kopfball und zweiter Ball"],
      opponents: [[61, 19], [57, 22], [52, 23], [46, 20], [40, 17], [70, 29], [57, 9]], gk: [51, 3],
      runs: [run("Kurzer Lauf", 1, [58, 9]), run("Kopfballziel", 1, [55, 21], [50, 10]), run("Langes Ziel", 1, [43, 7]), run("Rückraum", 2, [52, 32])],
      passes: [pass(1, [50, 10], "Flanke in den Lauf", [71, 13]), pass(2, [46, 0.5], "Kopfball diagonal")] },
    against: ["hybrid", "man"], level: "medium", header: true,
    benefit: ["Der diagonale Läufer kommt mit Tempo in die Naht zwischen den Deckungsgruppen.", "Kurzes und langes Ziel bleiben zusätzlich zur diagonalen Hauptspur besetzt."],
    limit: ["Eine zu hohe Flanke lässt den Torhüter herauskommen und gibt der Abwehr Zeit zum Drehen.", "Kreuzen sich die Läufe zu spät, kommen zwei eigene Spieler im selben Raum an."], tip: "Vom Ausführenden aus muss die Naht beim Schlag noch zu sehen sein.",
  },
  {
    number: "02", clipHash: "c3ab322574", slug: "ecke-torraum-naher-kopfball", title: "Ecke links · Kopfball aus kurzer Distanz", category: "offensive_corner_left",
    observation: "Die linke Ecke wird direkt in einen dicht besetzten Torraum geschlagen. Mehrere Spieler springen vor der Linie. Der Kopfballabschluss ist im Pulk teilweise verdeckt.",
    cue: "Die Deckung konzentriert sich dicht um den Torhüter. Der vordere Rand des Pulks lässt sich von der Seite mit einem Schritt Vorsprung anlaufen.",
    signal: "Mit dem Anlauf", fallback: "Ist der kurze Korridor geschlossen, tiefer auf das lange Ziel servieren und den Rückraum sichern.",
    feedback: "Kam der Zielspieler vor dem ersten Verteidiger an den Ball? Blieb der Torhüter frei beweglich?",
    roles: [taker(left, "Scharf auf den vorderen Rand des Pulks schlagen.", "Auf eine erreichbare Kopfhöhe und einen kurzen Flug achten."),
      ["Kurzes Kopfballziel", [51, 13], "Einen Schritt vom Gegner lösen und zum Ball vor dem kurzen Pfosten starten.", "Den Ball früh treffen und Richtung freie Torseite lenken."],
      ["Mitte", [55, 8], "Zentral eine eigene Anspielstation anbieten.", "Den Torhüter weder festhalten noch seinen Weg absichtlich sperren."],
      ["Langer Pfosten", [60, 12], "Einen durchgehenden Ball sichern und vor der Linie nachsetzen.", "Erst starten, wenn die Flanke unterwegs ist."], edge, cover],
    board: { steps: ["Dichte Torraumbesetzung", "Direkte Ecke und kurzer Zielweg", "Kopfball und Abpraller"],
      opponents: [[43, 7], [48, 10], [53, 14], [57, 7], [60, 5], [63, 13], [48, 19]], gk: [50, 2.5],
      runs: [run("Kurzes Kopfballziel", 1, [46, 8]), run("Mitte", 1, [52, 8]), run("Langer Pfosten", 1, [56, 5])],
      passes: [pass(1, [46, 8], "Scharf an den Pulk", [28, 12]), pass(2, [52, 0.5], "Kopfball aus kurzer Distanz")] },
    against: ["hybrid", "man"], level: "medium", header: true,
    benefit: ["Ein kurzer Zielweg reicht aus, um vor dem Gegenspieler an den Ball zu kommen.", "Die mittlere und die lange Rolle können auch einen durchrutschenden Ball verwerten."],
    limit: ["Bei einer zu torhüternahen Flugbahn oder zu vielen eigenen Spielern im Zielraum geht der Vorteil verloren.", "Bei Überzahl der Abwehr im Torraum braucht es eine saubere lange Alternative."],
    tip: "Kurzes Ziel, Mitte und langen Pfosten als getrennte Bahnen markieren.",
  },
  {
    number: "03", clipHash: "4bc381d9f5", slug: "ecke-linke-flanke-im-nebel", title: "Ecke links · Direkt auf die Torraumkante", category: "offensive_corner_left",
    observation: "Die Ecke von links und der Angriff auf die Torraumkante sind erkennbar. Rauch verdeckt einen Teil der Flugbahn und die Zuordnungen. Der Datenexport führt das Tor als Kopfball. Zielpunkt und Läufe sind deshalb eine vereinfachte Trainingszeichnung.",
    cue: "Der Gegner verteidigt tief. Ein Zielspieler kann von ausserhalb des Pulks die Mitte der Torraumkante anlaufen.",
    signal: "Arm oben", fallback: "Ist der Raum vor dem Tor besetzt, den Ball zum Strafraumrand zurücklegen und das Spiel neu öffnen.",
    feedback: "Kam der Zielspieler in Bewegung an? Waren kurzer und langer Pfosten getrennt besetzt? Blieb die Strafraumkante abgedeckt?",
    roles: [taker(left, "Hoch zwischen kurzen Pfosten und zentrale Torraumkante flanken.", "Die Flanke so setzen, dass sie vor dem Torhüter zu erreichen ist."),
      ["Kurzer Pfosten", [41, 15], "Die kurze Zone attackieren.", "Früh vor den ersten Gegner kommen."],
      ["Kopfballziel", [54, 22], "Aus der zweiten Reihe zur Mitte der Torraumkante beschleunigen.", "Erst mit der Hereingabe in die Zielzone kommen."],
      ["Langer Pfosten", [63, 16], "Den langen Raum und Abpraller abdecken.", "Ballfern bleiben, bis der erste Kontakt entschieden ist."], edge, cover],
    board: { steps: ["Tiefe Abwehr lesen", "Flanke und drei Zielzonen", "Kopfball und Absicherung"],
      opponents: [[42, 10], [47, 12], [53, 9], [58, 12], [55, 18], [61, 20]], gk: [50, 3],
      runs: [run("Kurzer Pfosten", 1, [43, 7]), run("Kopfballziel", 1, [50, 11]), run("Langer Pfosten", 1, [58, 6])],
      passes: [pass(1, [50, 11], "Hohe Ecke", [28, 12]), pass(2, [55, 0.5], "Kopfball in die freie Torseite")] },
    against: ["deep"], level: "medium", header: true,
    benefit: ["Eine einfache Dreiteilung der Zielzonen macht die Läufe gut trainierbar.", "Kurzer und langer Pfosten sichern eine leicht abweichende Flugbahn."],
    limit: ["Die Sicht im Clip erlaubt keine sichere Zuordnung der einzelnen Gegner oder Ballkontakte.", "Eine flache Hereingabe kann am ersten Verteidiger hängen bleiben."],
    tip: "Im Training drei Laufbahnen markieren und den Kopfballkontakt einzeln auswerten.",
  },
  {
    number: "04", clipHash: "59a82e3a3a", slug: "ecke-flach-an-die-kante", title: "Ecke links · Flach an die Kante, Flanke hinter die Linie", category: "offensive_corner_left",
    observation: "Der Eckball geht flach und diagonal zum linken Strafraumeck. Der Empfänger korrigiert seinen Winkel und flankt hoch in die Mitte bis zur ballfernen Seite. Der Kopfball fällt aus kurzer Distanz. Die erhöhte Wiederholung zeigt die Staffelung beim Hinausrücken.",
    cue: "Die Abwehr steht tief vor dem Tor, ein Flankengeber am seitlichen Strafraumrand ist für den ersten flachen Pass erreichbar.",
    signal: "Kante frei", fallback: "Ist der flache Passweg geschlossen, kurz am Flügel sichern oder direkt auf die ballferne Zone flanken.",
    feedback: "Erreichte der flache Pass den Flankengeber ohne Gegnerkontakt? Flankte er vor dem Herausrücken des zweiten Gegners? Startete das Ziel erst mit der Flanke?",
    roles: [taker(left, "Flach diagonal an den linken Strafraumrand spielen.", "Den Ball kräftig genug am ersten Gegner vorbeischieben."),
      ["Flankengeber", [21, 34], "Den Pass aufnehmen und aus dem offenen Winkel hoch flanken.", "Den ersten Kontakt vorwärts vom Druck weg setzen."],
      ["Nahes Ziel", [42, 14], "Die erste Zone besetzen und auf eine kurze Flanke reagieren.", "Erst mit dem Auslösen der Flanke in den Torraum laufen."],
      ["Kopfballziel", [59, 19], "Die ballferne Seite der Kette angreifen und köpfen.", "Auf Höhe bleiben und aus Bewegung an den Ball kommen."],
      ["Kurze Option", [10, 8], "Als Anspielstation an der Seite bleiben.", "Wenn der Pass zur Kante geht, die Tiefe für den Rückpass halten."], edge, cover],
    board: { steps: ["Kante und kurze Option besetzen", "Flach an den Strafraumrand", "Ball in den neuen Flankenwinkel mitnehmen", "Hoch hinter die Linie flanken", "Kopfball hinter der Linie"],
      opponents: [[15, 17], [31, 27], [43, 8], [49, 11], [53, 17], [57, 10], [62, 16]], gk: [50, 2.5],
      opponentMoves: [{ opponent: 1, step: 1, to: [19, 25] }, { opponent: 2, step: 1, to: [28, 29] }],
      runs: [run("Flankengeber", 2, [22, 28]), run("Nahes Ziel", 3, [45, 8]), run("Kopfballziel", 3, [58, 10])],
      passes: [pass(1, [21, 34], "Flacher Eckball an die Kante"), pass(2, [22, 28], "Erster Kontakt in den Flankenwinkel"),
        pass(3, [58, 10], "Hohe Flanke", [42, 16]), pass(4, [52, 0.5], "Kopfball")] },
    against: ["zone", "deep"], level: "hard", header: true,
    benefit: ["Der flache Ball verlagert den Ausgangspunkt weg von der Fahne und lässt die Abwehr zum Ball herausschieben.", "Die kurze Option hält den Verteidiger an der Seitenlinie gebunden."],
    limit: ["Der erste Pass ist lang und kann abgefangen werden. Ohne klare Absicherung entsteht ein freier Konterweg.", "Eine geschlossene Körperstellung am Strafraumrand verzögert die Flanke."],
    tip: "Das Ziel wartet mit seinem Tiefenlauf auf den offenen Körper des Flankengebers.",
  },
  {
    number: "05", clipHash: "62182c7626", slug: "freistoss-links-zwei-am-ball", title: "Freistoss links · Zwei am Ball, Kopfball im Zentrum", category: "direct_free_kick_left",
    observation: "Zwei Angreifer stehen am ruhenden Ball links. Vor dem Strafraum steht eine kleine Mauer, im Zentrum eine enge Linie. Der Ball wird hoch über die Mauer in den Lauf geschlagen. Im Zentrum folgt der Kopfball. Die Wiederholung zeigt den Start, endet aber vor dem Tor.",
    cue: "Zwei Spieler am Ball können denselben Anlauf vorbereiten. Die gegnerische Linie steht deutlich vor dem Zielraum.",
    signal: "Lauf mit dem Flankenschlag", fallback: "Schiebt die Linie tief, den Ball auf die freie Seite der Box schlagen und von dort neu flanken.",
    feedback: "Hat nur der Flankengeber den Ball gespielt? War das Kopfballziel beim Kontakt auf Höhe? Traf es den Ball mit Anlauf?",
    roles: [taker([16, 47], "Hoch über die Mauer an die zentrale Torraumkante flanken.", "Mit dem Ballkontakt gleichzeitig den Start auslösen."),
      ["Zweiter am Ball", [13, 45], "Einen Anlauf andeuten oder als kurze Rückoption stehen bleiben.", "Den Ball bei der Standardvariante liegen lassen."],
      ["Kurzer Läufer", [43, 25], "Die vordere Zone besetzen.", "Vor dem Kopfballziel starten, bis zur Ausführung aber auf Höhe bleiben."],
      ["Kopfballziel", [52, 26], "Von der Linie diagonal in die zentrale Abschlusszone kommen.", "Nicht stehen und springen, sondern in den Ball hineinlaufen."],
      ["Ballferner Läufer", [63, 26], "Den langen Raum sichern und nachsetzen.", "Seitlich versetzt anlaufen."], edge, cover],
    board: { steps: ["Zwei beim Ball und Abwehrlinie", "Anlauf andeuten", "Hohe Flanke und Tiefenläufe", "Kopfball aus dem Lauf"],
      opponents: [[27, 35], [30, 36], [43, 22], [48, 23], [55, 24], [59, 22], [64, 22]], gk: [50, 3],
      runs: [run("Zweiter am Ball", 1, [15, 43]), run("Kurzer Läufer", 2, [44, 9]), run("Kopfballziel", 2, [52, 18], [51, 10]), run("Ballferner Läufer", 2, [59, 7])],
      passes: [pass(2, [51, 10], "Flanke über die Mauer", [37, 21]), pass(3, [54, 0.5], "Kopfball")] },
    against: ["wall", "high"], level: "medium", header: true,
    benefit: ["Eine gemeinsame Startreferenz bringt drei Läufer im gleichen Moment gegen eine stehende Linie.", "Der zweite Spieler am Ball bleibt auch als Rückpassoption verfügbar."],
    limit: ["Ein Start vor dem Ballkontakt macht die Angreifer abseitsgefährdet.", "Eine unpräzise Hereingabe landet in der Mauer oder in den Händen des Torhüters."],
    tip: "Bei jeder Wiederholung einen Helfer auf Höhe der Abwehrlinie zur Timingkontrolle einsetzen.",
  },
  {
    number: "06", clipHash: "81a99b1aad", slug: "ecke-kurz-rueckwaerts-zur-flanke", title: "Ecke links · Kurz und zurück zum Flankengeber", category: "offensive_corner_left",
    observation: "Die Wiederholung zeigt das kurze Zuspiel neben der Fahne und die flache Weitergabe zum tiefer stehenden Flankengeber. Die Hauptperspektive setzt beim Zuspiel nach hinten ein und zeigt seine Mitnahme, die Flanke und den Kopfball im besetzten Torraum.",
    cue: "Ein Gegner rückt nach der kurzen Ecke zur Fahne, der tiefere dritte Spieler erhält einen freien ersten Kontakt.",
    signal: "Kurz, dann zurück", fallback: "Rückt ein zweiter Gegner bis zum Flankengeber, an der Linie sichern und den Ball über den Rückraum neu aufbauen.",
    feedback: "Ging der zweite Pass am ersten Presser vorbei? Hatte der Flankengeber den Kopf vor der Flanke oben? Besetzten die Läufer verschiedene Räume?",
    roles: [taker(left, "Flach auf den kurzen Partner spielen und dahinter Rückpass anbieten.", "Pass in den vom Gegner entfernten Fuss."),
      ["Kurzer Partner", [9, 7], "Diagonal nach hinten zum tiefen Flankengeber ablegen.", "Offen stehen, damit der zweite Pass sofort möglich bleibt."],
      ["Flankengeber", [14, 32], "Den Rückpass mitnehmen, einen Winkel öffnen und zum zentralen Ziel flanken.", "Den letzten Kontakt vom anlaufenden Gegner weg setzen."],
      ["Nahes Ziel", [44, 18], "Vor den ersten Verteidiger laufen.", "Den vorderen Korridor nur einmal kreuzen."],
      ["Kopfballziel", [55, 18], "Später durch die Mitte an die Torraumkante laufen.", "Den Kopfball vor der Abwehr und mit Blick aufs Tor nehmen."],
      ["Langer Pfosten", [62, 20], "Den durchfliegenden Ball oder Abpraller sichern.", "Hinter dem zentralen Kopfballziel bleiben."], edge, cover],
    board: { steps: ["Dreieck am linken Flügel", "Kurze Ecke", "Zurück auf den dritten Spieler", "Mitnahme aus dem Druck", "Flanke vor das Tor", "Kopfball"],
      opponents: [[15, 13], [26, 27], [42, 10], [47, 13], [52, 11], [57, 14], [60, 8]], gk: [50, 2.5],
      opponentMoves: [{ opponent: 1, step: 1, to: [12, 10] }, { opponent: 2, step: 2, to: [23, 29] }],
      runs: [run("Flankengeber", 3, [18, 29]), run("Nahes Ziel", 4, [44, 8]), run("Kopfballziel", 4, [52, 10]), run("Langer Pfosten", 4, [58, 7])],
      passes: [pass(1, [9, 7], "Kurz in den Fuss"), pass(2, [14, 32], "Diagonal zurück"),
        pass(3, [18, 29], "Mitnahme in den offenen Winkel"), pass(4, [52, 10], "Flanke vor das Tor", [35, 15]), pass(5, [48, 0.5], "Kopfball")] },
    against: ["hybrid", "deep"], level: "medium", header: true,
    benefit: ["Der dritte Spieler erhält den Ball ausserhalb des unmittelbaren Drucks an der Fahne.", "Das Dreieck bietet dem kurzen Partner nach aussen und nach hinten Anschluss."],
    limit: ["Braucht der kurze Partner zu viele Kontakte, kann die Abwehr gestaffelt bis zum Flankengeber durchschieben.", "Der Rückpass ist anfällig, wenn der dritte Spieler zu nah bei der kurzen Option steht."],
    tip: "Den tiefen Flankengeber früh offen positionieren. Die Boxläufe starten erst, wenn er flanken kann.",
  },
  {
    number: "07", clipHash: "653d4075c7", slug: "ecke-kurz-neuer-winkel-zweiter-pfosten", title: "Ecke links · Über den Dritten ins lange Eck", category: "offensive_corner_left",
    observation: "Der Ausführende hebt die Hand und spielt links kurz. Der entgegenkommende Partner legt flach nach hinten und innen auf den dritten Spieler. Dieser zieht mit rechts durch die tiefe Staffelung zur ballfernen Torecke ab. Eine weitere Berührung ist im Bild nicht erkennbar.",
    cue: "Ein Verteidiger geht zum kurzen Partner und ein zweiter schiebt nach. Der linke Schusskorridor zum langen Eck öffnet sich am Strafraumeck.",
    signal: "Hand hoch und diagonal zurück", fallback: "Schliesst der zweite Gegner die Schusslinie, an der Seite sichern oder das freie Ziel hinter der Linie anflanken.",
    feedback: "Kam die Ablage vor den offenen rechten Fuss? Blieb das ballferne Eck beim Schuss sichtbar? War der zweite Pfosten für einen Abpraller besetzt?",
    roles: [taker(left, "Kurz in den Lauf des Partners spielen.", "Nach dem Zuspiel an der Fahne als Rückpassoption bleiben."),
      ["Kurzer Partner", [13, 18], "Zum Ball kommen und diagonal zum Schützen zurücklegen.", "Mit dem ersten Kontakt hinter den herausschiebenden Gegner spielen."],
      ["Rechtsschütze", [25, 37], "Die Ablage im linken Halb- oder Flügelraum offen entgegennehmen und diagonal abschliessen.", "Ball so vorlegen, dass die Schusslinie durch die Staffelung frei ist."],
      ["Zentraler Läufer", [49, 18], "Die Mitte besetzen und dem Schusskorridor ausweichen.", "Die Sicht des Torhüters weder aus einer Abseitsposition verdecken noch aktiv stören."],
      ["Langer Pfosten", [62, 19], "Auf einen Abpraller am zweiten Pfosten reagieren.", "Bei gegnerischem Ballgewinn sofort mit dem Rückraum gegenpressen."], edge, cover],
    board: { steps: ["Kurzes Dreieck aufbauen", "Kurz zum entgegenkommenden Spieler", "Diagonal zurück und aufdrehen", "Rechtsfussabschluss ins lange Eck"],
      opponents: [[15, 15], [26, 24], [43, 10], [47, 16], [52, 12], [57, 11], [61, 17]], gk: [49, 3],
      opponentMoves: [{ opponent: 1, step: 1, to: [11, 11] }, { opponent: 2, step: 2, to: [23, 30] }],
      runs: [run("Kurzer Partner", 1, [8, 10]), run("Rechtsschütze", 2, [24, 32]), run("Zentraler Läufer", 2, [53, 14]), run("Langer Pfosten", 3, [58, 7])],
      passes: [pass(1, [8, 10], "Kurze Ecke"), pass(2, [24, 32], "Flache diagonale Ablage"), pass(3, [55, 0.5], "Rechtsfuss ins lange Eck")] },
    against: ["deep", "zone"], level: "medium", header: false,
    benefit: ["Zwei flache Pässe verschieben den Druck vom Schützen weg und schaffen einen neuen Schusswinkel.", "Der lange Läufer kann einen Abpraller auf der ballfernen Seite direkt verwerten."],
    limit: ["Ein Schuss durch mehrere Verteidiger braucht eine tatsächlich offene Linie. Ein verdeckter Block begünstigt einen Konter.", "Bei einem zu schwachen ersten Pass kann der flügelnahe Gegner den Ball direkt abfangen."],
    tip: "Den dritten Spieler hinter dem Passweg und mit Blick aufs lange Eck anbieten lassen.",
  },
  {
    number: "08", clipHash: "77aab260e2", slug: "freistoss-rechts-kopfball-torraum", title: "Freistoss rechts · Kopfball vor dem Torhüter", category: "direct_free_kick_right",
    observation: "Zwei Spieler stehen rechts am Ball, einer zeigt den Arm. Zwei Gegner sichern den Winkel, weitere stehen als Linie vor der Box. Die hohe Hereingabe erreicht die zentrale Torraumzone. Der Kopfball ist in der engen Gruppe teilweise verdeckt.",
    cue: "Die kleine Mauer steht aussen und die Abwehrlinie lässt hinter sich einen zentralen Korridor vor dem Torhüter.",
    signal: "Arm hoch, Tiefenlauf mit dem Schlag", fallback: "Kommt der Torhüter früh heraus, den Ball kürzer zum Elfmeterpunkt servieren und direkt abschliessen lassen.",
    feedback: "Wurde die Linie mit dem Flankenkontakt gebrochen? Kam das Kopfballziel vor dem Torhüter an den Ball? War die lange Zone besetzt?",
    roles: [taker([84, 44], "Über die Mauer in den Raum vor dem Torhüter flanken.", "Hart genug, dass der Ball die Linie überspielt."),
      ["Zweiter am Ball", [88, 42], "Neben dem Ball als Signal- und Rückpassoption stehen.", "Erst nach dem Schlag hinter dem Ball absichern."],
      ["Zentraler Kopfball", [54, 25], "Zwischen zwei Verteidigern aus der Linie in den Torraum kommen.", "Mit dem Schlag starten und den Torhüter seitlich überwinden."],
      ["Ballnaher Läufer", [62, 23], "Die kurze Spur vor der Linie anlaufen.", "Als eigenes Ziel sichtbar bleiben."],
      ["Langes Ziel", [43, 23], "Zum langen Pfosten durchlaufen.", "Auf Abpraller reagieren, wenn der Ball durchrutscht."], edge, cover],
    board: { steps: ["Handzeichen und Höhe halten", "Flanke zwischen Linie und Torhüter", "Kopfball und langer Abpraller"],
      opponents: [[73, 31], [75, 30], [60, 20], [55, 21], [52, 21], [48, 20], [43, 19]], gk: [51, 3.5],
      runs: [run("Zentraler Kopfball", 1, [52, 8]), run("Ballnaher Läufer", 1, [58, 9]), run("Langes Ziel", 1, [43, 6])],
      passes: [pass(1, [52, 8], "Hohe Flanke vor den Torhüter", [67, 16]), pass(2, [46, 0.5], "Kopfball")] },
    against: ["wall", "high"], level: "medium", header: true,
    benefit: ["Die Hereingabe überspielt die Linie und kann von drei getrennten Laufwegen angegriffen werden.", "Das lange Ziel hält einen zweiten Abschlussweg offen, falls der erste Ball durchgeht."],
    limit: ["Wird die Flanke zum Tor gezogen, kann sie der Torhüter vor dem Zielspieler abfangen.", "Die zwei Spieler am Ball müssen bei der Ausführung eindeutig wissen, wer schlägt."],
    tip: "Das Kopfballziel und den kurzen Läufer mit mindestens einer Laufspur Abstand starten lassen.",
  },
  {
    number: "09", clipHash: "29c18cf82d", slug: "freistoss-links-nachsetzen", title: "Freistoss links · Tiefe Flanke und Rechtsfuss im Pulk", category: "direct_free_kick_left",
    observation: "Die Abwehr staffelt sich eng an der Strafraumkante. Beim seitlichen Freistoss von links starten die Angreifer hinter die Linie. Der Ball kommt hoch in den Pulk vor dem Tor. Der Export nennt einen Rechtsfussabschluss. Der erste Kontakt und der genaue Weg zum Abschluss bleiben verdeckt.",
    cue: "Eine hohe Abwehrlinie steht dicht. Der ballferne Nachsetzer kann seitlich versetzt in die Abschlusszone kommen.",
    signal: "Erster Lauf mit dem Schlag, zweiter Lauf versetzt", fallback: "Bei einer tiefen Linie kürzer auf den Elfmeterpunkt spielen. Nach geklärtem Ball seitlich sichern und neu flanken.",
    feedback: "Starteten die Läufe auf Höhe der Linie? Kam der Nachsetzer im Sichtfeld des ersten Ziels an? War der zentrale Rückraum gesichert?",
    roles: [taker([12, 55], "Hoch über den ersten Gegner und hinter die Linie servieren.", "Den Ball mit Zug auf Höhe des Torraums sinken lassen."),
      ["Erstes Ziel", [45, 36], "Aus der Linie in den zentralen Landekorridor laufen.", "Kannst du nicht direkt abschliessen, zum ballfernen Mitspieler ablegen."],
      ["Nachsetzer rechts", [59, 34], "Versetzt nachlaufen und bei freiem Ball mit rechts abschliessen.", "Mit offenem Körper dem ersten Kontakt folgen."],
      ["Ballnaher Tiefenlauf", [39, 35], "Die nahe Zone als zweites Flankenziel attackieren.", "Bis zur Ausführung auf Höhe bleiben."], edge, cover],
    board: { steps: ["Hohe, enge Linie lesen", "Flanke und Tiefenläufe", "Ablage als Trainingsoption", "Rechtsfussabschluss"],
      opponents: [[23, 40], [38, 31], [43, 31], [48, 30], [53, 31], [57, 30], [62, 31]], gk: [50, 3],
      runs: [run("Erstes Ziel", 1, [48, 10]), run("Nachsetzer rechts", 1, [58, 16]), run("Nachsetzer rechts", 2, [54, 11]), run("Ballnaher Tiefenlauf", 1, [42, 9])],
      passes: [pass(1, [48, 10], "Flanke hinter die Linie", [33, 25]), pass(2, [54, 11], "Ablage im Training"), pass(3, [52, 0.5], "Rechtsfuss")] },
    against: ["high", "hybrid"], level: "hard", header: false,
    benefit: ["Ein eigener Nachsetzer hält beim ersten Duell eine zweite Anschlussaktion offen.", "Die versetzten Wege geben dem ersten Ziel Platz für den Luftzweikampf."],
    limit: ["Der Zwischenkontakt ist im Spielclip verdeckt. Die eingezeichnete Ablage ist eine trainierbare Lösung.", "Eine unkontrollierte Ablage kann im dichten Zentrum direkt beim Gegner landen."],
    tip: "Das erste Ziel und den Nachsetzer mit klarer zeitlicher Staffelung wiederholen.",
  },
  {
    number: "10", clipHash: "8dbeefc902", slug: "ecke-gegenlaeufe-torferner-pfosten", title: "Ecke links · Gegenläufe und spätes Ziel am langen Pfosten", category: "offensive_corner_left",
    observation: "Nach dem Handzeichen fliegt die linke Ecke direkt in die Box. Zwei Läufer lösen sich in die nähere Zone. Ein ballferner Läufer kommt aussen um die Gruppe zum langen Pfosten. Vorher ist ein Luftduell zu sehen, eine Kopfballverlängerung bleibt offen. Die Aufnahme zeigt erst später die Torbestätigung.",
    cue: "Mehrere Gegner konzentrieren sich auf den kurzen Korridor und verfolgen den Pulk eng. Der ballferne Läufer kann aussen herum beschleunigen.",
    signal: "Arm oben, lang startet später", fallback: "Ist die lange Zone doppelt besetzt, das erste Ziel direkt anspielen oder zur Strafraumkante sichern.",
    feedback: "Startete das lange Ziel nach der kurzen Gruppe? Kam es ballfern vor seinem Gegenspieler an? War ein Spieler für die kurze Klärung positioniert?",
    roles: [taker(left, "Mit Höhe über die erste Zone in den langen Korridor flanken.", "Genug Zug geben, damit der Ball vor dem Torhüter fällt."),
      ["Kurzer Läufer", [49, 22], "Vom Pulk aus nach vorn zum kurzen Pfosten starten.", "Den eigenen Weg freilaufen und den Gegenspieler nie festhalten."],
      ["Zentraler Läufer", [54, 25], "Nach der ersten Bewegung die Mitte anlaufen.", "Als erreichbares Ziel bleiben und die lange Laufspur frei halten."],
      ["Spätes Kopfballziel", [65, 29], "Aussen um die zentrale Gruppe zum zweiten Pfosten laufen.", "Das Tempo erst aufnehmen, wenn die kurze Gruppe startet."], edge, cover],
    board: { steps: ["Startgruppe auf Höhe des Elfmeterpunkts", "Nah und zentral anlaufen", "Hohe Ecke und verzögerter langer Lauf", "Kopfball am zweiten Pfosten"],
      opponents: [[43, 8], [48, 11], [52, 8], [55, 18], [49, 18], [58, 24], [60, 10]], gk: [50, 2.5],
      runs: [run("Kurzer Läufer", 1, [46, 13]), run("Kurzer Läufer", 2, [43, 8]), run("Zentraler Läufer", 1, [52, 19]),
        run("Zentraler Läufer", 2, [51, 11]), run("Spätes Kopfballziel", 2, [64, 15], [57, 6])],
      passes: [pass(2, [57, 6], "Über den kurzen Korridor", [35, 11]), pass(3, [51, 0.5], "Kopfball am langen Pfosten")] },
    against: ["hybrid", "man"], level: "hard", header: true,
    benefit: ["Die Gegenläufe und der Bogenlauf trennen die Zielzonen zeitlich und räumlich.", "Das kurze Ziel bleibt anspielbar, wenn der Torhüter den langen Raum schliesst."],
    limit: ["Der lange Lauf verliert seinen Vorteil, wenn er zu früh in den Pulk führt.", "Ein zu hoher langer Ball nimmt dem Läufer sein Tempo und gibt der Abwehr Zeit zum Drehen."],
    tip: "Den langen Lauf auf der Aussenschulter des letzten Gegners beginnen lassen.",
  },
  {
    number: "11", clipHash: "dbd852b338", slug: "ecke-kurz-rueckpass-ins-zentrum", title: "Ecke links · Grundlinie, Rückpass und Linksabschluss", category: "offensive_corner_left",
    observation: "Die linke Ecke wird kurz ausgespielt. An der Strafraumseite folgt unter Druck ein flacher Ball nach innen und zurück. Der Schütze verarbeitet das Zuspiel, löst sich im Duell und trifft mit links. Die Wiederholung macht den Rückpass und die Öffnung des Schusswinkels sichtbar.",
    cue: "Das kurze Anspiel zieht einen Verteidiger an die Seite. Vor der kompakten Torraumbesetzung steht ein Mitspieler als flaches Rückpassziel frei.",
    signal: "Kurz an der Fahne, dann flach zurück", fallback: "Ist der Rückpassweg zu, den Ball über den kurzen Partner sichern und den Flügel neu bespielen.",
    feedback: "Kam der Rückpass hinter die erste Abwehrwelle? Öffnete der Schütze mit der Mitnahme Platz für links? Stand der Rückraumspieler für die erste Klärung bereit?",
    roles: [taker(left, "Kurz spielen und an der linken Strafraumseite den Rückpass vorbereiten.", "Nach dem Abspiel am Gegner vorbeilaufen und den Ball am Boden halten."),
      ["Kurzer Partner", [11, 7], "Zur Ecke entgegenkommen und den Ausführenden an der Seite wieder einsetzen.", "Klatschen, sobald der Verteidiger herausrückt."],
      ["Linksschütze", [44, 29], "Hinter der ersten Laufgruppe in den Rückpass kommen und mit links abschliessen.", "Den Ball in den offenen Schusswinkel mitnehmen."],
      ["Erster Torraumlauf", [45, 16], "Die erste Zone besetzen und dort als Passoption bleiben.", "Den Rückpasskorridor freilassen."],
      ["Ballferne Option", [59, 17], "Den langen Pfosten besetzen und auf den Abpraller reagieren.", "Zur Box laufen, sobald das Grundlinienfenster offen ist."], edge, cover],
    board: { steps: ["Kurze Option und linkes Rückpassziel", "Kurze Ecke", "Rückspiel an die Strafraumseite", "Flacher Rückpass in die Mitte", "Mitnahme in den freien Schusswinkel", "Linksfussabschluss"],
      opponents: [[14, 13], [22, 19], [42, 8], [47, 10], [53, 13], [56, 9], [60, 16]], gk: [50, 3],
      opponentMoves: [{ opponent: 1, step: 1, to: [11, 11] }, { opponent: 2, step: 2, to: [22, 13] }],
      runs: [run("Ausführung", 2, [21, 8]), run("Erster Torraumlauf", 3, [44, 8]), run("Ballferne Option", 3, [57, 7]),
        run("Linksschütze", 3, [42, 25]), run("Linksschütze", 4, [45, 21])],
      passes: [pass(1, [11, 7], "Kurz"), pass(2, [21, 8], "Rückspiel an die linke Strafraumseite"),
        pass(3, [42, 25], "Flacher Rückpass"), pass(4, [45, 21], "Gegner mit erstem Kontakt lösen"), pass(5, [54, 0.5], "Linksfuss")] },
    against: ["deep", "hybrid"], level: "hard", header: false,
    benefit: ["Der Rückpass nutzt den Raum vor den zum Tor orientierten Verteidigern.", "Die flache Hereingabe ermöglicht einen Fussabschluss aus der zweiten Reihe."],
    limit: ["Der Abschluss erfordert eine saubere Annahme unter Druck und einen freien Schussweg.", "Fehlt die kurze Option im Anschluss, kann ein zweiter Verteidiger den Flügel einschliessen."],
    tip: "Der Schütze wartet hinter dem Pulk und startet erst, wenn der Ballführer die Seitenzone erreicht.",
  },
  {
    number: "12", clipHash: "7a3ff58db3", slug: "ecke-hoch-rechtsfuss-erster-pfosten", title: "Ecke rechts · Hoher Ball, flacher Abschluss am ersten Pfosten", category: "offensive_corner_right",
    observation: "Die rechte Ecke geht hoch in den dicht besetzten ballnahen bis zentralen Torraumkorridor. Die seitliche Wiederholung zeigt einen raschen niedrigen Rechtsfussabschluss Richtung erster Pfosten. Wer den Ball vorher berührt, bleibt in der Gruppe verdeckt.",
    cue: "Der Gegner steht kompakt und verfolgt einzelne Läufer eng. Vor der Torraumkante ist ein kurzes Fenster für einen tiefen Abschluss offen.",
    signal: "Erster Pfosten und flach", fallback: "Bei verschlossenem ersten Pfosten zur Strafraumkante sichern oder einen freien Läufer am langen Pfosten bedienen.",
    feedback: "Kam das Ziel vor dem Verteidiger an den fallenden Ball? Blieb der Schuss niedrig? Wer nahm den ersten Klärungsball ausserhalb der Gruppe auf?",
    roles: [taker(right, "Den Ball hoch zur ballnahen Torraumkante schlagen.", "Die Flanke so dosieren, dass sie in die Gruppe fällt."),
      ["Rechtsfussziel", [54, 18], "Mit einem kurzen Diagonallauf in den fallenden Ball gehen und flach abschliessen.", "Mit dem ersten freien Kontakt den kurzen Pfosten treffen."],
      ["Erste Bewegung", [61, 16], "Kurz anlaufen und als eigene Option am vorderen Rand des Pulks bleiben.", "Den Weg des Rechtsfussziels freihalten."],
      ["Langer Pfosten", [46, 16], "Den durchgehenden Ball oder Abpraller am zweiten Pfosten aufnehmen.", "Bis zur Hereingabe ballfern bleiben."], edge, cover],
    board: { steps: ["Kompakte Deckung und Rückraum", "Direkte Ecke in den Torraumkorridor", "Rechtsfuss flach zum ersten Pfosten"],
      opponents: [[59, 11], [55, 13], [51, 11], [48, 14], [45, 7], [61, 20], [55, 25]], gk: [51, 2.5],
      runs: [run("Rechtsfussziel", 1, [54, 10]), run("Erste Bewegung", 1, [60, 6]), run("Langer Pfosten", 1, [45, 6]), run("Rückraum", 2, [53, 32])],
      passes: [pass(1, [54, 10], "Hohe Ecke in den Korridor", [74, 13]), pass(2, [55, 0.5], "Rechtsfuss flach")] },
    against: ["hybrid", "man"], level: "medium", header: false,
    benefit: ["Der tiefe Abschluss kommt aus kurzer Distanz, während sich die Abwehr noch zum hohen Ball dreht.", "Der Rückraumspieler kann eine kurze Klärung für eine zweite Hereingabe sichern."],
    limit: ["Im dichten Korridor kann der Ball verdeckt abspringen. Die Rollen müssen auf eine Klärung vorbereitet sein.", "Der niedrige Abschluss ist bei zwei Verteidigern auf derselben Schusslinie leicht zu blocken."],
    tip: "Bei der Übung verschiedene kontrollierte Zuspielhöhen spielen und den ersten freien Kontakt abschliessen lassen.",
  },
  {
    number: "13", clipHash: "05a06660a9", slug: "ecke-kopfball-im-kompakten-torraum", title: "Ecke rechts · Kopfball vor dem langen Pfosten", category: "offensive_corner_right",
    observation: "Die rechte Ecke geht direkt in den eng besetzten Fünfmeterraum. In der seitlichen Wiederholung ist das Einlaufen entlang der Torraumkante zu sehen. Der Kopfball kommt aus kurzer Distanz auf der ballfernen Seite des Pulks. Die Bewegung des Torhüters und sein kurzer Reaktionsweg sind gut sichtbar.",
    cue: "Die Abwehr steht eng zwischen den Pfosten. Ein Angreifer kann am ballfernen Rand der Gruppe mit Abstand zum Torhüter durchlaufen.",
    signal: "Lang hinter die Gruppe", fallback: "Hat der Torhüter Zugang zum langen Ball, kürzer in den vorderen Korridor flanken oder die kurze Option nutzen.",
    feedback: "Blieb das lange Ziel bis zum Schlag ausserhalb der Gruppe? Kam die Hereingabe ausserhalb der Reichweite des Torhüters an?",
    roles: [taker(right, "Direkt über die erste Gruppe zum langen Korridor flanken.", "Den Ball vor die Linie und ausserhalb der unmittelbaren Reichweite des Torhüters bringen."),
      ["Kurzer Pfosten", [59, 15], "Den kurzen Raum mit einem klaren Zielweg attackieren.", "Anspielbar bleiben und dem Torhüter Platz lassen."],
      ["Zentrales Ziel", [54, 12], "Die Mitte zwischen den Verteidigern besetzen.", "Für kürzere Bälle reagieren."],
      ["Langes Kopfballziel", [44, 17], "Aus der ballfernen Schulter vor den langen Pfosten laufen und aus kurzer Distanz köpfen.", "Mit einem kurzen Anlauf zum ersten Ball springen."], edge, cover],
    board: { steps: ["Torraum staffeln", "Direkte Ecke und ballferner Lauf", "Kopfball und Klärungsraum"],
      opponents: [[58, 8], [53, 9], [49, 8], [46, 10], [50, 15], [57, 18], [65, 16]], gk: [50, 2],
      runs: [run("Kurzer Pfosten", 1, [58, 6]), run("Zentrales Ziel", 1, [53, 6]), run("Langes Kopfballziel", 1, [46, 6]), run("Rückraum", 2, [52, 33])],
      passes: [pass(1, [46, 6], "Hohe Ecke über die erste Gruppe", [70, 10]), pass(2, [47, 0.5], "Kopfball vor dem langen Pfosten")] },
    against: ["hybrid", "zone"], level: "medium", header: true,
    benefit: ["Der Kopfball erfolgt mit wenig Abstand zum Tor aus der ballfernen Seite der Deckungsgruppe.", "Der kurze Lauf und das zentrale Ziel bleiben bei kürzerer Flugbahn anspielbar."],
    limit: ["Eine zu flache Ecke erreicht den langen Läufer nicht. Eine zu torhüternahe Ecke erleichtert das Abfangen.", "Schiebt die Abwehr geschlossen ballfern, verliert der Zielspieler den freien Anlauf."],
    tip: "Die ersten beiden Läufer besetzen eigene Zonen, damit das lange Ziel Platz zum Absprung behält.",
  },
];

export const STANDARDTORE_2611: Entry[] = scenes.map(scene => {
  const roles = scene.roles.map(([name, [x, y], description, coachingPoint], index) => ({
    id: `r${index + 1}`, name, startPosition: { x, y }, description, coachingPoint,
  }));
  const profile: TemplateProfile = {
    level: scene.level, against: scene.against, juniors: false, needsHeader: scene.header,
    effort: scene.level === "hard" ? "2 × 20 Min." : "2 × 15 Min.",
    pros: scene.benefit, cons: scene.limit, tip: scene.tip, basis: "ai",
  };
  return {
    slug: `2611-${scene.slug}`, title: scene.title, category: scene.category,
    description: `Referenzszene ${scene.number}. ${scene.observation}`,
    coachingNote: `Auslöser im Training: ${scene.cue} Signal: ${scene.signal}. Ausweichlösung: ${scene.fallback} Rückmeldung: ${scene.feedback}`,
    defaultRoles: roles, profile,
    boardData: buildBoard({ ...scene.board, ball: scene.roles[0][1], cue: scene.cue, signal: scene.signal }, roles),
  };
});

export function standardtore2611Media(slug: string, publishedBase?: URL): Entry["media"] | undefined {
  if (!publishedBase) return undefined;
  const scene = scenes.find(item => slug === `2611-${item.slug}`);
  if (!scene) return undefined;
  const videoId = `clips/2611/${scene.number}-${scene.slug}-${scene.clipHash}.mp4`;
  return [{
    url: new URL(videoId, publishedBase).href,
    provider: "file", videoId, startSec: 0, endSec: null, title: `Spielszene ${scene.number}`,
  }];
}
