import { buildScene, cover, edge, left, right, pass, run, taker, type Entry, type Scene } from "./library-scene";

const scenes: Scene[] = [
  {
    number: "01", clipHash: "6f3bdcd600", slug: "ecke-vordere-kante", title: "Ecke links · Vor die Gruppe springen", category: "offensive_corner_left",
    observation: "Die erste Ecke kommt von links in den dicht besetzten Torraum. Ein Angreifer steigt vor der Gruppe hoch. Der letzte Kontakt im Gedränge ist verdeckt.",
    cue: "Die Verteidiger stehen tief vor dem Torwart und lassen die Vorderkante frei.",
    signal: "Vorne hoch", fallback: "Bei besetzter Vorderkante über die Gruppe auf den zweiten Pfosten spielen.",
    feedback: "Erreicht der erste Läufer die Flanke im Sprung? Wer reagiert auf einen abgefälschten Ball?",
    roles: [taker(left, "Mit Zug vor den Torraum flanken.", "Auf den Anlauf des ersten Läufers achten."),
      ["Kopfball", [49, 17], "Vor die erste Reihe ziehen und quer zum Tor köpfen.", "Erst im letzten Schritt abspringen."],
      ["Nachsetzen", [54, 13], "Die Mitte für einen Abpraller besetzen.", "Den Torwart frei bewegen lassen."],
      ["Langer Pfosten", [61, 16], "Hinter der Gruppe einlaufen.", "Auf eine Verlängerung reagieren."], edge, cover],
    board: { steps: ["Vorderkante erkennen", "Vor die Gruppe laufen", "Kopfball und Nachsetzen", "Endposition"],
      opponents: [[42, 8], [47, 7], [52, 8], [56, 9], [46, 16], [57, 17]], gk: [50, 2],
      opponentMoves: [{opponent: 5, step: 1, to: [47, 12]}],
      runs: [run("Kopfball", 1, [45, 10]), run("Langer Pfosten", 1, [56, 5]), run("Nachsetzen", 2, [51, 6])],
      passes: [pass(1, [45, 10], "Vor die erste Reihe", [24, 11]), pass(2, [54, 0.5], "Kopfball quer zum Tor")] },
    against: ["zone", "hybrid"], level: "medium", header: true,
    benefit: ["Kurzer Weg zum ersten Kontakt.", "Zwei Spieler können auf Abpraller reagieren."],
    limit: ["Eine flache Flanke bleibt am ersten Gegner hängen.", "Zu frühes Einlaufen nimmt den Schwung."],
    tip: "Die Hereingabe zuerst mit nur einem Läufer auf den Absprung abstimmen.",
  },
  {
    number: "02", clipHash: "25f4d23b90", slug: "ecke-klaerung-rueckraum", title: "Ecke links · Nach der Klärung aus der zweiten Reihe", category: "offensive_corner_left",
    observation: "Die Abwehr bekommt die linke Ecke aus dem Torraum. Der zweite Ball fällt vor die Box. Der Schütze rückt nach und schliesst durch die herauslaufende Abwehr ab.",
    cue: "Die Abwehr zieht sich in den Torraum zurück und lässt Raum vor dem Strafraum.",
    signal: "Kante halten", fallback: "Bei geschlossenem Schussweg den Ball nach aussen sichern und neu flanken.",
    feedback: "Wartet der Schütze die Richtung der Klärung ab? Bleibt der Schussweg frei?",
    roles: [taker(left, "Den vorderen Torraum anspielen.", "Nach dem Schlag aussen anspielbar bleiben."),
      ["Erstes Ziel", [50, 18], "Die Flanke attackieren.", "Nach der Klärung seitlich lösen."],
      ["Zweites Ziel", [59, 15], "Am langen Pfosten durchlaufen.", "Beim Schuss die Sichtlinie freihalten."],
      ["Schuss", [40, 41], "Die Klärung lesen und zum zweiten Ball nachrücken.", "Über dem Ball bleiben und die freie Ecke suchen."],
      ["Seitliche Sicherung", [64, 38], "Den seitlich geklärten Ball sichern.", "Bei zentraler Klärung hinter dem Schützen bleiben."], cover],
    board: { steps: ["Rückraum aufteilen", "Ecke in den Torraum", "Klärung lesen", "Schuss von der Kante", "Endposition"],
      opponents: [[46, 10], [50, 7], [55, 8], [53, 16], [42, 17], [61, 13]], gk: [49, 3],
      opponentMoves: [{opponent: 5, step: 2, to: [42, 26]}, {opponent: 4, step: 2, to: [54, 23]}],
      runs: [run("Erstes Ziel", 1, [47, 12]), run("Zweites Ziel", 1, [56, 5]), run("Schuss", 2, [46, 34]), run("Erstes Ziel", 2, [39, 14])],
      passes: [pass(1, [46, 10], "Flanke", [25, 12]), pass(2, [46, 34], "Gegner klärt vor die Box"), pass(3, [54, 0.5], "Schuss durch die Lücke")] },
    against: ["deep", "zone"], level: "hard", header: false,
    benefit: ["Der Schütze kann nach vorne zum Ball gehen.", "Die zweite Sicherung deckt seitliche Klärungen."],
    limit: ["Die Richtung der Klärung bleibt offen.", "Ein geblockter Schuss kann einen Konter auslösen."],
    tip: "Die Abwehr frei klären lassen. Der Schütze entscheidet zwischen Abschluss und Ballbesitz.",
  },
  {
    number: "03", clipHash: "cb8e72b48b", slug: "ecke-rechts-anlauf", title: "Ecke rechts · Mit Anlauf über die erste Reihe", category: "offensive_corner_right",
    observation: "Die rechte Ecke überfliegt die vordere Gruppe. Der Kopfballspieler löst sich aus der Tiefe und steigt zentral zum Abschluss hoch.",
    cue: "Die erste Reihe verteidigt den kurzen Pfosten. Hinter ihr öffnet sich der Absprungraum.",
    signal: "Zweite Reihe", fallback: "Rückt die Mitte heraus, den kurzen Lauf direkt bedienen.",
    feedback: "Trifft der Läufer den Ball am höchsten Punkt oder wartet er schon unter der Flanke?",
    roles: [taker(right, "Über die kurze Gruppe zur Mitte flanken.", "Den Ball hinter der ersten Reihe senken lassen."),
      ["Kurzer Lauf", [58, 20], "Früh zum kurzen Pfosten ziehen.", "Die Mitte für den zweiten Lauf öffnen."],
      ["Kopfball", [43, 24], "Diagonal in die Lücke starten.", "Mit Tempo abspringen und nach unten köpfen."],
      ["Ballfern", [38, 16], "Den langen Pfosten besetzen.", "Hinter dem Kopfballspieler bleiben."], edge, cover],
    board: { steps: ["Anlauf freihalten", "Kurzer Lauf", "Bogen in die Mitte", "Kopfball", "Endposition"],
      opponents: [[60, 9], [55, 8], [49, 7], [44, 9], [54, 18], [46, 21]], gk: [51, 3],
      opponentMoves: [{opponent: 5, step: 1, to: [57, 13]}, {opponent: 6, step: 2, to: [47, 15]}],
      runs: [run("Kurzer Lauf", 1, [59, 6]), run("Kopfball", 2, [44, 17], [50, 11]), run("Ballfern", 2, [44, 5]), run("Rückraum", 3, [52, 33])],
      passes: [pass(2, [50, 11], "Über die erste Reihe", [73, 13]), pass(3, [46, 0.5], "Kopfball nach unten")] },
    against: ["hybrid", "man"], level: "medium", header: true,
    benefit: ["Der Anlauf bleibt bis zum Absprung frei.", "Der erste Läufer bietet ein kurzes Ziel."],
    limit: ["Ein zu langer Ball überspielt den zentralen Läufer.", "Bei engem Verfolger fehlt der Raum zum Absprung."],
    tip: "Erst wenn der kurze Läufer die Mitte räumt, diagonal beschleunigen.",
  },
  {
    number: "04", clipHash: "9764d6c9e2", slug: "freistoss-rechts-linie", title: "Freistoss rechts · Aus der Linie vor das Tor", category: "direct_free_kick_right",
    observation: "Aus dem rechten Halbraum kommt der Ball hinter die herausrückende Linie. Der Abschluss aus kurzer Distanz geht flach am Torwart vorbei. Die genaue Kontaktfolge ist im Pulk schwer zu sehen.",
    cue: "Die letzte Linie steht hoch und schaut zum Ball. Zwischen ihr und dem Torwart ist Platz.",
    signal: "Mit dem Schlag", fallback: "Sinkt die Linie früh ab, den Rückraum flach anspielen.",
    feedback: "Starten alle drei Läufer beim Schlag auf gleicher Höhe mit oder hinter der Abwehr?",
    roles: [taker([79, 51], "Die Hereingabe hinter die Linie spielen.", "Den Raum vor dem Torwart anvisieren."),
      ["Ballnah", [62, 30], "Den ersten Korridor attackieren.", "Bis zum Schlag auf der eigenen Seite der Linie bleiben."],
      ["Abschluss", [53, 31], "Zwischen den Verteidigern zum Tor starten.", "Den Ball mit kurzem Kontakt flach umlenken."],
      ["Ballfern", [40, 30], "Am langen Pfosten einlaufen.", "Auf einen durchlaufenden Ball warten."], edge, cover],
    board: { steps: ["Abseitslinie lesen", "Mit dem Schlag starten", "Flach umlenken", "Endposition"],
      opponents: [[38, 26], [45, 26], [50, 26], [56, 26], [60, 26], [65, 26], [71, 35]], gk: [50, 4],
      opponentMoves: [{opponent: 3, step: 1, to: [48, 15]}, {opponent: 4, step: 1, to: [55, 14]}, {opponent: 5, step: 1, to: [61, 16]}],
      runs: [run("Ballnah", 1, [59, 13]), run("Abschluss", 1, [52, 10]), run("Ballfern", 1, [44, 9])],
      passes: [pass(1, [52, 10], "Hinter die Linie", [69, 24]), pass(2, [54, 0.5], "Flach ins Eck")] },
    against: ["high"], level: "hard", header: false,
    benefit: ["Der Abschluss braucht nur einen Kontakt.", "Drei getrennte Laufwege decken die Breite des Tores ab."],
    limit: ["Ein früher Start bringt die Läufer ins Abseits.", "Zu viel Länge bringt den Torwart ins Spiel."],
    tip: "Den Ablauf beim Schlag anhalten und die Position aller Läufer kontrollieren.",
  },
];

const publishedBase = new URL("https://storage.googleapis.com/setpiece-mediathek/");
export const STANDARDTORE_1412 = scenes.map(scene => {
  const entry = buildScene(scene, "1412");
  return { ...entry, media: standardtore1412Media(entry.slug, publishedBase) };
});

export function standardtore1412Media(slug: string, base?: URL): Entry["media"] | undefined {
  const scene = scenes.find(item => slug === `1412-${item.slug}`);
  if (!base || !scene) return undefined;
  const videoId = `clips/1412/${scene.number}-${scene.clipHash}.mp4`;
  return [{ provider: "file", videoId, url: new URL(videoId, base).href, startSec: 0, endSec: null, title: scene.title }];
}
