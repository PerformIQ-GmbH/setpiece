import type { InsertSetPieceTemplate } from "@workspace/db";
import { buildBoard, type BoardSpec, type P } from "./library-board";

type Entry = InsertSetPieceTemplate & { slug: string };
type Role = [name: string, position: P, directTask: string, shortTask: string];
type Defence = {
  slug: string;
  title: string;
  category: "defensive_corner_left" | "defensive_corner_right";
  description: string;
  coachingNote: string;
  roles: Role[];
  direct: BoardSpec;
  short: BoardSpec;
  profile: NonNullable<Entry["profile"]>;
};

const left: P = [0.7, 0.9];
const right: P = [99.3, 0.9];
const run = (role: string, step: number, ...to: P[]) => ({ role, step, to, curved: to.length > 1 });
const ball = (step: number, end: P, label: string, bend?: P) => ({ step, to: bend ? [bend, end] : [end], label, curved: !!bend });

const defences: Defence[] = [
  {
    slug: "2611-def-atletico-mannorientiert",
    title: "Ecke defensiv · Atlético – Mannorientierung mit einem Raumspieler",
    category: "defensive_corner_left",
    description: "Referenzclip 06. Bei der direkten Ecke sieht man viele enge Paare, einen vorgelagerten ballnahen Spieler und einen Ball bis auf die lange Seite. Das Modell übernimmt die Mannorientierung mit genau einem freien Raumspieler vor dem Tor. Die Kurzlösung und die Zuordnungen A1 bis A9 sind Trainingsvorgaben.",
    coachingNote: "Direkt: Raumspieler greift den ersten Ball an, wenn der Torhüter «Weg» ruft. Alle Marker bleiben torseitig bei ihrem Mann. Bei Kreuzläufen erst nach «Hab ihn» übergeben. Kurz: Nr. 1 läuft A2 von innen an. Nr. 2 bleibt beim Ausführenden A1 und verfolgt dessen Unter- oder Hinterlaufen. Der Raumspieler bleibt vor dem Tor. Rückmeldung: War A1 beim Rückpass gedeckt und war die lange Seite bis zur Klärung besetzt?",
    roles: [
      ["Kurzverteidiger", [34, 23], "Übernimm A2 am Eckraum. Bei direkter Flanke bleib zwischen A2 und Tor und schliesse den kurzen Rückweg.", "Mit dem Kurzpass auf A2 von innen anlaufen. Den flachen Pass ins Zentrum schliessen. A1 bleibt bei Nr. 2."],
      ["Marker Ausführender", [28, 30], "Übernimm A1, sobald er nach der Ecke wieder anspielbar ist. Halte bis dahin den ballnahen Innenkorridor.", "Übernimm A1 beim Rückpass oder Hinterlaufen. Erst beim Pass auf A1 in den Zweikampf, sonst nach innen absichern."],
      ["Raumspieler", [45, 7], "Sichere den Korridor vor dem kurzen Pfosten bis zur Tormitte. Greife flache Bälle an und kläre hoch nach aussen.", "Bleib vor dem Tor und verteidige die anschliessende Hereingabe. Bei «Torwart» weiche aus dem Fangweg."],
      ["Marker erster Lauf", [40, 12], "Übernimm A3, den ersten Lauf zum nahen Pfosten. Bleib innen und torseitig.", "A3 bleibt bei dir, auch beim kurzen Pass. Schiebe erst mit dem Lauf von A3."],
      ["Marker vor dem Torwart", [47, 5], "Übernimm A4 vor dem Torhüter. Lass dem Torhüter den Fangweg frei.", "Bleib bei A4 und öffne nach «Torwart» den Fangweg."],
      ["Marker Kopfballziel", [51, 14], "Übernimm A5, das zentrale Kopfballziel. Laufe mit ihm, ohne zu halten oder zu schieben.", "Übernimm A5 weiterhin. Bei Kreuzung bleibt jeder beim Mann, bis der Wechsel bestätigt ist."],
      ["Marker zweiter Lauf", [57, 18], "Übernimm A6 beim versetzten Lauf aus der Mitte. Vorher Schulterblick zu Ball und Gegner.", "A6 mitnehmen, wenn er am ersten Marker vorbeiläuft. Bei zugerufenem Wechsel sofort den neuen Läufer aufnehmen."],
      ["Marker langer Pfosten", [57, 7], "Übernimm A7 bis zum zweiten Pfosten und bei Durchrutschen bis zur Grundlinie.", "Bleib torseitig bei A7. Bei Flanke von der Seite darf A7 nicht hinter dir auftauchen."],
      ["Marker Rückraum", [32, 37], "Halte Anschluss an A8 an der Boxkante. Wenn ein Klärungsball zu A8 geht, sofort unter Druck setzen.", "A8 und den Rückpassweg zum Strafraumrand sichern. Bei Ablage auf A8 aus dem Zentrum anlaufen."],
      ["Marker ballfern", [66, 26], "Übernimm den späten ballfernen Läufer A9. Beim ersten Kontakt ballfern und torseitig bleiben.", "Bleib bei A9 und schiebe bei Rückpass gemeinsam mit den anderen heraus."],
    ],
    direct: {
      ball: left, gk: [51, 2.5], cue: "A1 steht am Ball. Bei direkter Ausführung übernimmt jeder seinen Mann, Nr. 3 den ersten Ball in seiner Zone.", signal: "«Mann» – Torhüter ruft «Torwart» oder «Weg».",
      steps: ["Mannzuordnung und Raum vor dem Tor", "Direkte Ecke – Läufer aufnehmen", "Langen Pfosten und Grundlinie sichern", "Gemeinsam herausschieben"],
      opponents: [left, [28, 29], [42, 15], [50, 8], [54, 17], [59, 22], [61, 10], [29, 42], [70, 29]],
      opponentMoves: [{ opponent: 3, step: 1, to: [44, 9] }, { opponent: 5, step: 1, to: [53, 10] }, { opponent: 6, step: 1, to: [57, 13] }, { opponent: 7, step: 1, to: [61, 6] }],
      passes: [ball(1, [61, 6], "Direkte Ecke bis zur langen Seite", [32, 13]), ball(2, [72, 19], "Trainingsziel: seitlich aus der Gefahrenzone")],
      runs: [run("Raumspieler", 1, [44, 4]), run("Marker erster Lauf", 1, [42, 7]), run("Marker Kopfballziel", 1, [51, 9]), run("Marker zweiter Lauf", 1, [55, 11]),
        run("Marker langer Pfosten", 1, [59, 5]), run("Marker langer Pfosten", 2, [67, 12]), run("Marker ballfern", 2, [68, 20]), run("Marker Rückraum", 3, [35, 42]), run("Raumspieler", 3, [45, 14]), run("Marker vor dem Torwart", 3, [48, 12]),
        run("Marker Kopfballziel", 3, [52, 18]), run("Marker zweiter Lauf", 3, [57, 21]), run("Marker langer Pfosten", 3, [64, 22])],
    },
    short: {
      ball: left, gk: [51, 2.5], cue: "A2 bietet sich neben der Fahne an. Sobald der Pass gespielt ist, presst Nr. 1 A2. Nr. 2 bleibt für A1 zuständig.", signal: "«Kurz» – Nr. 1 an A2, Nr. 2 an A1.",
      start: { Kurzverteidiger: [16, 13], "Marker Ausführender": [22, 21] },
      steps: ["A2 zeigt sich kurz", "Nr. 1 presst A2 von innen", "A1 hinterläuft – Nr. 2 übernimmt", "Raum vor dem Tor und Rücklage sichern"],
      opponents: [left, [9, 12], [42, 15], [50, 8], [54, 17], [59, 22], [61, 10], [29, 42], [70, 29]],
      opponentMoves: [{ opponent: 1, step: 1, to: [11, 4] }, { opponent: 1, step: 2, to: [20, 8] }],
      passes: [ball(1, [9, 12], "Kurzpass zu A2"), ball(2, [20, 8], "A1 hinterläuft"), ball(3, [29, 42], "Rücklage zu A8")],
      runs: [run("Kurzverteidiger", 1, [13, 12]), run("Marker Ausführender", 1, [18, 15]), run("Marker Ausführender", 2, [22, 10]), run("Marker Rückraum", 3, [29, 39])],
    },
    profile: {
      level: "hard", against: [], juniors: false, needsHeader: true, effort: "2 × 20 Min.", basis: "ai",
      pros: ["Jeder Gegner in Tornähe hat einen klaren Gegenspieler.", "Der freie Raumspieler bleibt auch bei einer kurzen Ausführung vor dem Tor."],
      cons: ["Gekreuzte Läufe prüfen Kommunikation und torseitige Orientierung.", "Kommt der Ball bis ganz nach hinten durch, hängt viel am Marker des langen Läufers."],
      tip: "Vor der Ecke lautet der Check: Name des Gegners, Blick über die Schulter, torseitig stehen. Aufgabe erst nach bestätigter Übergabe wechseln.",
    },
  },
  {
    slug: "2611-def-psg-mischdeckung",
    title: "Ecke defensiv · PSG – Zonenstaffel und Mannzuordnungen",
    category: "defensive_corner_right",
    description: "Referenzclip 05. Bei der direkten Ecke von rechts sind mehrere tiefe PSG-Spieler und enge Zuordnungen davor zu sehen. Nach dem ersten Kontakt kommt Troyes an der Strafraumkante an den zweiten Ball und schliesst flach ab. Die kurzen Zuordnungen und die kontrollierte Klärung sind Trainingslösungen.",
    coachingNote: "Direkt: Drei Räume schützen den kurzen Korridor, die Mitte und die lange Zone. Die Mannspieler begleiten ihre Einläufer. Nr. 9 attackiert den Schützen im Rückraum, Nr. 10 sichert den Querpass. Kurz: Nr. 1 bremst A2, Nr. 2 schliesst den Innenweg und übernimmt A1 erst bei bestätigtem Doppelpass oder Hinterlaufen. Der Torhüter steuert Fangraum und Linie. Rückmeldung: War die Klärung seitlich und bekam der Rückraumschütze sofort Druck?",
    roles: [
      ["Kurzverteidiger", [70, 17], "Sichere den kurzen Kanal sowie den ersten Pass aus dem Strafraum zur Ecke.", "A2 von innen anlaufen. Bei Dribbling nach innen A2 begleiten. Nr. 2 bleibt zuständig für A1."],
      ["Innere Sicherung", [66, 25], "Stehe innen hinter Nr. 1 und schliesse den flachen Ball Richtung Elfmeterpunkt.", "Sichere hinter Nr. 1 den Innenweg. Wenn A1 den Rückpass erhält oder hinterläuft, A1 übernehmen und «Hab ihn» rufen."],
      ["Kurze Zone", [59, 7], "Erste Flugbahn zwischen nahem Pfosten und Torraumkante angreifen. Möglichst seitlich klären.", "Kurze Zone halten und bei einer Flanke den ersten Ball vor dem Pfosten angreifen."],
      ["Zentrale Zone", [51, 9], "Zentralen Fünfmeterraum halten und zur Hereingabe einen Schritt nach vorn machen.", "Vor dem Tor bleiben. Bei Rücklage ins Zentrum den Passweg decken und auf den Schuss reagieren."],
      ["Lange Zone", [43, 9], "Ballferne Torraumkante sichern. Flugbahn und langen Läufer im Blick behalten.", "Ballfern einrücken, bis die Hereingabe geklärt ist. Zweiten Pfosten nicht öffnen."],
      ["Marker kurzer Lauf", [54, 15], "A3 vom kurzen Startkorridor bis in die erste Zone begleiten.", "A3 bleibt dein Mann, auch wenn A2 kurz annimmt."],
      ["Marker Kopfballziel", [48, 18], "A4 zwischen Elfmeterpunkt und Torraum torseitig begleiten. Vor dem Sprung Ball und Mann sehen.", "Bleib zwischen A4 und Tor. Wechsel nur nach hörbarer Bestätigung."],
      ["Marker langer Lauf", [40, 15], "A5 auf der ballfernen Schulter begleiten und den Rückweg schliessen.", "A5 auf die lange Seite mitnehmen. Hinter dem Zonenverteidiger eine zweite Sicherung bilden."],
      ["Zweitball ballnah", [62, 36], "A6 an der Boxkante lesen. Kommt die Klärung zu ihm, sofort schräg von innen anlaufen.", "A6 und die direkte Rücklage an die Kante sichern. Mit Zuspiel auf A6 sofort Druck ausüben."],
      ["Zweitball ballfern", [47, 39], "A7 im Rückraum aufnehmen und den Querpass sichern, während Nr. 9 Druck auf A6 macht.", "A7 im Zentrum im Blick halten. Erst nach gesichertem Ball mit der Linie vorschieben."],
    ],
    direct: {
      ball: right, gk: [50, 4], cue: "Rechte Ecke mit mehreren Einläufern und freien Gegnern im Rückraum. Erstkontakt und zweite Aktion gemeinsam verteidigen.", signal: "«Weg» – anschliessend «Kante», sobald der Ball herausfällt.",
      steps: ["Drei Zonen, drei Marker und Rückraum", "Hereingabe – erste Zone angreifen", "Zweiter Ball – Nr. 9 an A6, Nr. 10 sichert", "Seitlich klären und gemeinsam heraus"],
      opponents: [right, [80, 31], [57, 18], [50, 21], [37, 19], [70, 44], [49, 47]],
      opponentMoves: [{ opponent: 3, step: 1, to: [57, 10] }, { opponent: 4, step: 1, to: [50, 13] }, { opponent: 5, step: 1, to: [40, 9] }],
      passes: [ball(1, [57, 8], "Direkte Ecke in die erste Zone", [78, 11]), ball(2, [70, 44], "Klärung fällt zu A6"), ball(3, [85, 44], "Training: Folgeaktion seitlich klären")],
      runs: [run("Kurze Zone", 1, [59, 4]), run("Marker kurzer Lauf", 1, [54, 10]), run("Marker Kopfballziel", 1, [49, 14]), run("Marker langer Lauf", 1, [41, 10]),
        run("Zweitball ballnah", 2, [68, 41]), run("Zweitball ballfern", 2, [49, 42]), run("Kurze Zone", 3, [62, 10]), run("Zentrale Zone", 3, [52, 15]), run("Lange Zone", 3, [44, 15]),
        run("Marker kurzer Lauf", 3, [57, 18]), run("Marker Kopfballziel", 3, [50, 22]), run("Marker langer Lauf", 3, [42, 22])],
    },
    short: {
      ball: right, gk: [50, 4], cue: "A2 nähert sich der rechten Eckfahne. A1 kann nach dem Kurzpass hinterlaufen. Der Innenkorridor hat Vorrang.", signal: "«Kurz» – Druck und innere Sicherung.",
      start: { Kurzverteidiger: [84, 13], "Innere Sicherung": [77, 22] },
      steps: ["Kurze Option erkennen", "Nr. 1 läuft A2 an, Nr. 2 sichert innen", "A1 hinterläuft – Nr. 2 übernimmt", "Nr. 9 verteidigt die Rücklage zu A6"],
      opponents: [right, [91, 12], [57, 18], [50, 21], [37, 19], [70, 44], [49, 47]],
      opponentMoves: [{ opponent: 1, step: 1, to: [89, 4] }, { opponent: 1, step: 2, to: [79, 9] }],
      passes: [ball(1, [91, 12], "Kurzpass zu A2"), ball(2, [79, 9], "A1 hinterläuft"), ball(3, [70, 44], "Rücklage zu A6")],
      runs: [run("Kurzverteidiger", 1, [87, 12]), run("Innere Sicherung", 1, [80, 17]), run("Innere Sicherung", 2, [77, 11]),
        run("Zweitball ballnah", 3, [68, 41]), run("Zweitball ballfern", 3, [49, 42])],
    },
    profile: {
      level: "hard", against: [], juniors: false, needsHeader: true, effort: "2 × 20 Min.", basis: "ai",
      pros: ["Die Zonen decken den ersten Ball und übernehmen den Laufweg zum Tor.", "Zwei getrennte Rückraumaufgaben decken Schuss und Querpass ab."],
      cons: ["Eine zentrale Klärung bringt den nächsten Ball in die gegnerische Schusszone.", "Rücken beide Sicherungen zur Fahne, öffnet sich die flache Rücklage."],
      tip: "Den ersten Kontakt und die folgende Klärung im gleichen Durchgang üben. Erst nach aussen klären, dann gemeinsam Höhe gewinnen.",
    },
  },
  {
    slug: "2611-def-paris-fc-mischdeckung",
    title: "Ecke defensiv · Paris FC – Mischdeckung mit zwei gestaffelten Flügelrollen",
    category: "defensive_corner_left",
    description: "Referenzclip 01 zeigt Paris FC gegen Rennes mit einer tiefen Staffel vor dem Tor und enger Begleitung im Pulk. Die ergänzenden Szenen zeigen links die direkte Ecke trotz kurzer Option und die kurze Ausführung mit gestaffeltem Anlaufen. Eine kurze Ecke von rechts dient als weiteres Anschauungsbeispiel; die verteidigende Mannschaft ist in dieser Aufnahme nicht eindeutig zu erkennen.",
    coachingNote: "Direkt: Drei Zonen bleiben an der Torraumkante und vier Marker übernehmen ihre Läufer. Nr. 1 sichert A2, Nr. 2 hält die Linie zum flachen Rückpass. Kurz: Nr. 1 setzt A2 nach dem Pass unter Druck. Nr. 2 übernimmt A1 beim Rückpass, Nr. 10 kontrolliert die dritte Option A7. Bei einem Rückpass nach aussen schiebt der Block auf Kommando zusammen nach. Gegen die andere Eckseite Aufgaben spiegeln. Rückmeldung: Wer ging zum Ball, wer deckte Rückpass und dritten Spieler, wer hielt die Mitte?",
    roles: [
      ["Kurzverteidiger", [22, 18], "Halte Anschluss an A2 an der Seite. Bei direkter Flanke bleib als erster Spieler für die kurze Anschlussaktion verfügbar.", "A2 mit Innenwinkel anlaufen und Richtung Seitenlinie lenken. Bei Rückpass zu A1 deckst du weiterhin A2."],
      ["Zweiter Flügelverteidiger", [28, 26], "Dahinter die flache Ablage auf den Strafraumrand schliessen. Bis zur Bewegung des Balls innen bleiben.", "Diagonal hinter Nr. 1 sichern. Erst bei Rückpass oder Hinterlaufen A1 angreifen und Nr. 1 die Übernahme ansagen."],
      ["Kurze Zone", [40, 8], "Verteidige die Flanke vor dem kurzen Pfosten. Rufe «Weg», wenn du den Ball nehmen kannst.", "In der kurzen Zone bleiben und eine Flanke vor der Torraumkante abfangen."],
      ["Zentrale Zone", [48, 10], "Die Mitte vor dem Tor und den Weg des Torhüters freihalten. Klärung zur Seite.", "Vor dem Tor bleiben und auf flache Ablage Richtung Elfmeterpunkt achten."],
      ["Lange Zone", [57, 9], "Zweiten Pfosten und durchrutschenden Ball sichern.", "Langen Pfosten bis zum Flankenentscheid decken. Erst auf «Raus» als Teil der Linie schieben."],
      ["Marker Torhüternähe", [49, 5], "A3 torseitig begleiten und Abstand zum Fangweg halten.", "A3 bis zur Klärung verfolgen. Beim Fangkommando seitlich vom Torhüter lösen."],
      ["Marker erster Lauf", [43, 17], "A4 vor dem Anlauf aufnehmen und bis in dessen Zielraum verfolgen.", "A4 bleibt bei dir, wenn A2 kurz annimmt oder A1 hinterläuft."],
      ["Marker zentrales Ziel", [54, 19], "A5 aus dem Pulk oder von der Strafraumkante torseitig begleiten.", "Mit A5 nachschieben. Bei Kreuzung erst nach einem bestätigten Wechsel übergeben."],
      ["Marker zweiter Pfosten", [61, 15], "A6 auf der langen Seite begleiten und im Luftduell den Torweg schützen.", "A6 im Rücken prüfen und am zweiten Pfosten bis zur Klärung sichern."],
      ["Dritter Pass und Rückraum", [32, 37], "A7 an der Strafraumkante aufnehmen. Den zweiten Ball auf dieser Seite blocken.", "A7 als dritte Anspielstation kontrollieren. Bei Pass zu A7 von innen anlaufen, während Nr. 1 und Nr. 2 ihre Gegenspieler halten."],
    ],
    direct: {
      ball: left, gk: [50, 3], cue: "A2 bietet sich kurz an, die Ecke kommt direkt. Die Flügelabsicherung bleibt verfügbar, Zonen und Marker verteidigen den ersten Ball.", signal: "«Direkt» – eigene Zone oder Mann halten.",
      steps: ["Zonen und Zuordnungen vor der Ausführung", "Direkte Ecke trotz kurzer Option", "Klären, Rückraum aufnehmen", "Auf «Raus» gemeinsam vorschieben"],
      opponents: [left, [14, 25], [52, 6], [44, 21], [55, 24], [64, 18], [28, 42]],
      opponentMoves: [{ opponent: 4, step: 1, to: [43, 11] }, { opponent: 5, step: 1, to: [52, 13] }, { opponent: 6, step: 1, to: [60, 7] }],
      passes: [ball(1, [42, 10], "Direkte Hereingabe", [25, 13]), ball(2, [23, 34], "Seitliche Klärung")],
      runs: [run("Kurze Zone", 1, [41, 6]), run("Marker erster Lauf", 1, [40, 10]), run("Marker zentrales Ziel", 1, [51, 12]), run("Marker zweiter Pfosten", 1, [60, 6]),
        run("Dritter Pass und Rückraum", 2, [27, 38]), run("Kurze Zone", 3, [40, 16]), run("Zentrale Zone", 3, [48, 19]), run("Lange Zone", 3, [57, 18]),
        run("Marker Torhüternähe", 3, [51, 16]), run("Marker erster Lauf", 3, [42, 20]), run("Marker zentrales Ziel", 3, [53, 25]), run("Marker zweiter Pfosten", 3, [61, 22])],
    },
    short: {
      ball: left, gk: [50, 3], cue: "A2 steht kurz, A7 ist die dritte Option. Druck an der Linie und Sicherung im Innenkorridor zeitlich staffeln.", signal: "«Kurz» – Nr. 1 presst, Nr. 2 sichert, Nr. 10 hält A7.",
      start: { Kurzverteidiger: [17, 14], "Zweiter Flügelverteidiger": [23, 23] },
      steps: ["Kurze Option und dritten Spieler erkennen", "Kurz zu A2 – Nr. 1 setzt Druck", "Rückpass zu A1 – Nr. 2 übernimmt", "Dritter Ball zu A7 – Nr. 10 rückt heraus", "Block auf Kommando nachschieben"],
      opponents: [left, [8, 13], [52, 6], [44, 21], [55, 24], [64, 18], [15, 39]],
      opponentMoves: [{ opponent: 1, step: 1, to: [12, 4] }, { opponent: 1, step: 2, to: [20, 8] }],
      passes: [ball(1, [8, 13], "Kurzpass zu A2"), ball(2, [20, 8], "Ablage im Lauf zu A1"), ball(3, [15, 39], "Rückspiel zu A7")],
      runs: [run("Kurzverteidiger", 1, [12, 13]), run("Zweiter Flügelverteidiger", 1, [19, 18]), run("Zweiter Flügelverteidiger", 2, [21, 13]),
        run("Dritter Pass und Rückraum", 3, [21, 38]), run("Kurze Zone", 4, [39, 14]), run("Zentrale Zone", 4, [47, 16]), run("Lange Zone", 4, [56, 15]),
        run("Marker Torhüternähe", 4, [50, 13]), run("Marker erster Lauf", 4, [43, 22]), run("Marker zentrales Ziel", 4, [54, 25]), run("Marker zweiter Pfosten", 4, [61, 20])],
    },
    profile: {
      level: "medium", against: [], juniors: false, needsHeader: true, effort: "2 × 15 Min.", basis: "ai",
      pros: ["Die Flügelspieler können gestaffelt Druck geben, während drei Räume tief besetzt bleiben.", "Die dritte kurze Anspielstation hat bereits einen zuständigen Verteidiger."],
      cons: ["Bei gleichzeitigem Herausrücken ist die Rücklage ins Zentrum offen.", "Ein unkoordiniertes Vorschieben kann den langen Pfosten für eine zweite Flanke öffnen."],
      tip: "Zuerst A2 nach aussen lenken. Wenn A1 hinterläuft oder A7 den Rückpass erhält, greift der zuständige zweite Spieler an und der Block hält seine Staffelung.",
    },
  },
];

export const DEFENSIVE_CORNERS_2611: Entry[] = defences.map(({ slug, title, category, description, coachingNote, roles, direct, short, profile }) => {
  const defaultRoles = roles.map(([name, [x, y], directTask, shortTask], index) => ({
    id: `r${index + 1}`, name, startPosition: { x, y }, description: directTask, coachingPoint: shortTask,
  }));
  const makeVariant = (spec: BoardSpec, id: string, name: string) => {
    const variantRoles = defaultRoles.map((role, index) => {
      const start = spec.start?.[role.name];
      return {
        ...role, startPosition: start ? { x: start[0], y: start[1] } : role.startPosition,
        description: roles[index][id === "kurz" ? 3 : 2], coachingPoint: undefined,
      };
    });
    const [variant] = buildBoard(spec, variantRoles).variants;
    return {
      ...variant, id, name,
      entities: variant.entities.map(entity => entity.type === "opponent"
        ? { ...entity, label: `A${entity.id.slice(4)}` }
        : entity.type === "goalkeeper" ? { ...entity, label: "TW" } : entity),
    };
  };
  return {
    slug, title, category, description, coachingNote, defaultRoles, profile,
    boardData: {
      schemaVersion: 2, defaultVariantId: "v1", activeVariantId: "v1", requiredVariantIds: ["v1", "kurz"],
      variants: [makeVariant(direct, "v1", "Direkte Ecke"), makeVariant(short, "kurz", "Kurze Ecke")],
    },
  };
});

const defensiveClips: Record<string, [file: string, title: string][]> = {
  "2611-def-paris-fc-mischdeckung": [
    ["01-paris-fc-direkt-rennes-d45abaab25.mp4", "Direkt · Paris FC gegen Rennes"],
    ["02-marseille-kurze-ecke-links-d993d351ae.mp4", "Kurz links · Marseille greift an"],
    ["03-marseille-direkte-ecke-links-8cd1f24ad4.mp4", "Direkt links mit kurzer Option · Marseille greift an"],
    ["04-nice-kurze-ecke-rechts-36a392a9e2.mp4", "Zusatzbeispiel · Kurze Ecke von rechts"],
  ],
  "2611-def-psg-mischdeckung": [
    ["05-psg-direkt-zweiter-ball-b57edf3cda.mp4", "Direkt und zweiter Ball · PSG gegen Troyes"],
  ],
  "2611-def-atletico-mannorientiert": [
    ["06-atletico-direkt-mannorientiert-e2bb42df85.mp4", "Direkt · Atlético gegen Marseille"],
  ],
};

export function defensiveCorners2611Media(slug: string, publishedBase?: URL): Entry["media"] | undefined {
  if (!publishedBase || !Object.hasOwn(defensiveClips, slug)) return undefined;
  return defensiveClips[slug].map(([file, title]) => {
    const videoId = `clips/2611-def/${file}`;
    return { url: new URL(videoId, publishedBase).href, provider: "file", videoId, startSec: 0, endSec: null, title };
  });
}
