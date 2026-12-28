import { localText } from './frEditor.ts';
// Deliberately fictional and read-only. Public demos never depend on a customer's
// team or on database seeding, and never submit player responses to the API.
import { FIFA_PITCH } from '../utils/pitchGeometry.ts';

// Half pitch, goal at the top. Positions are given as in the reel (cover-b8.js): [metres in front of the
// goal line, metres sideways from the goal centre, + towards the corner flag] and become stored 0-100 positions.
const pos = (depth: number, side: number) => ({
  x: Math.min(100, Math.max(0, Math.round(((FIFA_PITCH.fieldWidth / 2 + side) / FIFA_PITCH.fieldWidth) * 1000) / 10)),
  y: Math.min(100, Math.max(0, Math.round((depth / (FIFA_PITCH.fieldLength / 2)) * 1000) / 10)),
});

export const demoTeam = { id: 'demo-team', name: localText('FC Beispiel · U19', "FC Exemple · M19"), clubName: localText('Fiktives Demoteam', "Équipe fictive"), tier: 'solo_coach' };
export const demoPlayers = [
  { id: 'demo-7', firstName: 'Nico', lastName: 'Berger', shirtNumber: 7, notes: localText('Flügel', "Ailier"), tags: [localText('Standards', "Coups de pied arrêtés")] },
  { id: 'demo-10', firstName: 'Milo', lastName: 'Huber', shirtNumber: 10, notes: localText('Offensives Mittelfeld', "Milieu offensif"), tags: [localText('Erster Kontakt', "Première touche")] },
  { id: 'demo-8', firstName: 'Luca', lastName: 'Weber', shirtNumber: 8, notes: localText('Zentrales Mittelfeld', "Milieu central"), tags: [localText('Flanken', "Centres"), localText('Distanzschuss', "Frappe de loin")] },
  { id: 'demo-9', firstName: 'Noah', lastName: 'Keller', shirtNumber: 9, notes: localText('Sturm', "Attaquant"), tags: [localText('Kopfball', "Jeu de tête")] },
  { id: 'demo-11', firstName: 'David', lastName: 'Kunz', shirtNumber: 11, notes: localText('Flügel', "Ailier"), tags: [localText('Laufwege', "Appels")] },
  { id: 'demo-6', firstName: 'Elias', lastName: 'Moser', shirtNumber: 6, notes: localText('Defensives Mittelfeld', "Milieu défensif"), tags: [localText('Absicherung', "Couverture")] },
  { id: 'demo-3', firstName: 'Jonas', lastName: 'Frei', shirtNumber: 3, notes: localText('Aussenverteidigung', "Latéral"), tags: [localText('Zweikampf', "Duel")] },
  { id: 'demo-4', firstName: 'Levin', lastName: 'Graf', shirtNumber: 4, notes: localText('Innenverteidigung', "Défenseur central"), tags: [localText('Kopfball', "Jeu de tête")] },
  { id: 'demo-5', firstName: 'Timo', lastName: 'Roth', shirtNumber: 5, notes: localText('Innenverteidigung', "Défenseur central"), tags: [localText('Kopfball', "Jeu de tête")] },
];

const line = (id: string, type: 'run_path' | 'pass_line' | 'curved_cross', stepId: string, points: { x: number; y: number }[], extra: object = {}) => ({
  id, type, stepId, points, color: type === 'run_path' ? '#37d89a' : '#f4f7f6', strokeWidth: type === 'run_path' ? 3 : 2,
  dashed: type === 'run_path', arrowhead: true, layerOrder: 1, ...extra,
});
const run = (id: string, stepId: string, roleId: string, from: { x: number; y: number }, to: { x: number; y: number }) =>
  line(id, 'run_path', stepId, [from, to], { linkedRoleId: roleId, snappedStartRef: roleId });
const pass = (id: string, stepId: string, points: { x: number; y: number }[], type: 'pass_line' | 'curved_cross' = 'pass_line') =>
  line(id, type, stepId, points, { snappedStartRef: 'ball-1' });

// Lead example on the landing page and in the demo. Based on the library template «Ecke: Kurz und Flanke von der
// Strafraumkante» (corner-short-edge-cross), rebuilt in metres. The ball always lies next to a player, never under them.
const edge = {
  taker: pos(2.4, 33.8), takerOut: pos(9.5, 31), short: pos(4.5, 27.5), edgeStart: pos(23.5, 26), edge: pos(19, 21.5),
  target: pos(12.5, 5), header: pos(7, 2), far: pos(12.5, -6), farPost: pos(6.5, -5.5), cover: pos(28, 3),
  ballCorner: pos(0.6, 33.3), ballShort: pos(5.6, 26.2), ballEdge: pos(17.6, 20.2), ballHeader: pos(6, 1), ballGoal: pos(0, 2.4),
};
export const demoSetPiece = {
  id: 'demo-corner-edge', teamId: demoTeam.id, title: localText('Kurze Ecke · Flanke von der Kante', "Corner à deux · Centre depuis l’entrée de la surface"), category: 'offensive_corner_right', status: 'ready',
  description: localText('Kurz spielen, an die Strafraumkante ablegen und in den Lauf flanken. Der neue Winkel zieht die Abwehr auseinander.', "Joue court, remets à l’entrée de la surface et centre dans la course. Le changement d’angle désorganise la défense."), previewImageUrl: null,
  coachingNotes: localText('Signal: eine Hand hoch. Der Ball läuft ohne Pause bis zur Flanke. Ist der Weg zur 8 zu, geht der Ball zurück zur 7, und die flankt direkt.', "Signal : une main levée. Le ballon circule sans temps mort jusqu’au centre. Si la passe vers le 8 est bloquée, remets au 7 qui centre en première intention."),
  /** Visible part of the half pitch in stored 0-100 coordinates. */
  focus: { x0: pos(0, -14).x, y0: 0, x1: 100, y1: pos(31, 0).y },
  roles: [
    { id: 'edge-role-7', name: localText('Ecke ausführen', "Tirer le corner"), description: localText('Spiel kurz und flach auf die 10. Danach löst du dich und bleibst als Ausweichlösung anspielbar.', "Joue court et au sol sur le 10. Démarque-toi pour offrir une solution de repli."), coachingPoint: localText('Scharf in den Fuss. Nach dem Pass sofort weg von der Fahne.', "Passe appuyée dans les pieds. Éloigne-toi du poteau de corner dès la passe."), startPosition: edge.taker },
    { id: 'edge-role-10', name: localText('Kurz anbieten', "Proposer court"), description: localText('Biete dich kurz an und leg den Ball mit dem ersten Kontakt auf die 8 ab.', "Propose une solution courte et remets en une touche au 8."), coachingPoint: localText('Vor dem Anspiel über die Schulter schauen: Ist der Weg zur 8 frei?', "Regarde par-dessus ton épaule avant la passe. Le 8 est-il libre ?"), startPosition: edge.short },
    { id: 'edge-role-8', name: localText('Flanke von der Kante', "Centre depuis l’entrée de la surface"), description: localText('Komm dem Ball an die Strafraumkante entgegen und flanke ohne zweiten Anlauf in den Lauf der 9.', "Viens vers le ballon à l’entrée de la surface et centre directement dans la course du 9."), coachingPoint: localText('Der erste Kontakt ist die Flanke. Ziel ist der Raum vor dem Tor, nicht der Spieler.', "Centre en une touche. Vise l’espace devant le but, pas le joueur."), startPosition: edge.edgeStart },
    { id: 'edge-role-9', name: localText('Zielspieler', "Joueur cible"), description: localText('Bleib hinter der Abwehrreihe und starte erst, wenn die 8 zur Flanke ansetzt. Dann Kopfball im Lauf.', "Reste derrière la ligne défensive et démarre quand le 8 arme son centre. Reprends de la tête en pleine course."), coachingPoint: localText('Spät und mit vollem Tempo. Wer zu früh startet, steht beim Ball.', "Pars tard et à pleine vitesse. Si tu pars trop tôt, tu devras attendre le ballon."), startPosition: edge.target },
    { id: 'edge-role-11', name: localText('Langer Pfosten', "Deuxième poteau"), description: localText('Lauf mit der Flanke an den langen Pfosten und hol dir zu lange Bälle und Abpraller.', "Au départ du centre, attaque le deuxième poteau pour reprendre les ballons trop longs et les rebonds."), coachingPoint: localText('Vor deinem Gegenspieler ankommen und die Hüfte zum Tor drehen.', "Devance ton adversaire et oriente tes hanches vers le but."), startPosition: edge.far },
    { id: 'edge-role-6', name: localText('Absicherung', "Couverture"), description: localText('Bleib vor dem Strafraum und sichere gegen den Konter ab.', "Reste à l’entrée de la surface pour couvrir la contre-attaque."), coachingPoint: localText('Zweite Bälle früh lesen. Du gehst nicht mit in den Strafraum.', "Anticipe les deuxièmes ballons. N’entre pas dans la surface."), startPosition: edge.cover },
  ],
  assignments: [7, 10, 8, 9, 11, 6].map(number => ({ roleId: `edge-role-${number}`, playerId: `demo-${number}` })),
  boardData: {
    steps: [
      { id: 'edge-1', label: localText('Kurz auf die 10', "Passe courte au 10"), sortOrder: 0 },
      { id: 'edge-2', label: localText('Ablage an die Kante', "Remise à l’entrée de la surface"), sortOrder: 1 },
      { id: 'edge-3', label: localText('Flanke in den Lauf', "Centre dans la course"), sortOrder: 2 },
      { id: 'edge-4', label: localText('Kopfball', "Jeu de tête"), sortOrder: 3 },
    ],
    annotations: [
      pass('edge-pass-1', 'edge-1', [edge.ballCorner, edge.ballShort]),
      run('edge-run-7', 'edge-2', 'edge-role-7', edge.taker, edge.takerOut),
      run('edge-run-8', 'edge-2', 'edge-role-8', edge.edgeStart, edge.edge),
      pass('edge-pass-2', 'edge-2', [edge.ballShort, edge.ballEdge]),
      run('edge-run-9', 'edge-3', 'edge-role-9', edge.target, edge.header),
      run('edge-run-11', 'edge-3', 'edge-role-11', edge.far, edge.farPost),
      pass('edge-cross', 'edge-3', [edge.ballEdge, pos(13.6, 11.5), edge.ballHeader], 'curved_cross'),
      pass('edge-header', 'edge-4', [edge.ballHeader, edge.ballGoal]),
    ],
    entities: [
      { id: 'ball-1', type: 'ball' as const, position: edge.ballCorner },
      { id: 'gk-1', type: 'goalkeeper' as const, position: pos(0.9, 0.6) },
      { id: 'opp-1', type: 'opponent' as const, position: pos(4.2, -1.4) },
      { id: 'opp-2', type: 'opponent' as const, position: pos(4.4, 5.6) },
      { id: 'opp-3', type: 'opponent' as const, position: pos(4.6, -8.2) },
      { id: 'opp-4', type: 'opponent' as const, position: pos(9.4, 8.2) },
      { id: 'opp-5', type: 'opponent' as const, position: pos(10.6, -1) },
      { id: 'opp-6', type: 'opponent' as const, position: pos(8, 19.5) },
    ],
    // The defence reacts: one player steps out to the short corner, the next one moves towards the edge.
    entityStepPositions: {
      'edge-1': {},
      'edge-2': { 'ball-1': edge.ballShort, 'opp-6': pos(6.8, 22.8) },
      'edge-3': { 'ball-1': edge.ballEdge, 'opp-6': pos(9.5, 23), 'opp-4': pos(12, 13), 'gk-1': pos(0.9, 1.4) },
      'edge-4': { 'ball-1': edge.ballHeader, 'opp-6': pos(9.5, 23), 'opp-4': pos(12, 13), 'opp-5': pos(9.4, -1.6), 'gk-1': pos(0.7, 0.2) },
    },
  },
};
// Reel variant: short corner from the right, lay-off, flat shot from the edge of the box.
const shortRoles = [
  { id: 'short-role-7', name: localText('Ecke kurz ausführen', "Jouer le corner court"), description: localText('Kurz und flach auf die 10 spielen.', "Joue court et au sol sur le 10."), coachingPoint: localText('Flach und scharf spielen, damit die 10 den Ball mit dem ersten Kontakt weiterleiten kann.', "Passe appuyée au sol pour permettre au 10 de remettre en une touche."), startPosition: edge.taker },
  { id: 'short-role-10', name: localText('Ablage', "Remise"), description: localText('Vor der Strafraumecke anbieten und den Ball mit dem ersten Kontakt quer zurücklegen.', "Propose-toi près de l’angle de la surface et remets en retrait en une touche."), coachingPoint: localText('Körper zum Ball öffnen und direkt ablegen, ohne den Ball mitzunehmen.', "Ouvre ton corps vers le ballon et remets sans contrôle."), startPosition: pos(18, 22) },
  { id: 'short-role-8', name: localText('Abschluss aus dem Rückraum', "Frappe en retrait"), description: localText('Aus dem Rückraum starten, sobald die 10 den Ball annimmt, und flach an der Strafraumkante abschliessen.', "Pars de la deuxième ligne dès que le 10 reçoit le ballon et frappe à ras de terre à l’entrée de la surface."), coachingPoint: localText('Nicht zu früh starten: Erst wenn die 10 den Ball annimmt. Flach abschliessen.', "Attends que le 10 reçoive le ballon. Frappe à ras de terre."), startPosition: pos(24, 6) },
  { id: 'short-role-11', name: localText('Köder', "Appel de diversion"), description: localText('Richtung Eckfahne laufen und den Bewacher mitziehen.', "Cours vers le poteau de corner pour entraîner ton défenseur."), coachingPoint: localText('Mit Tempo starten, damit der Gegenspieler wirklich folgt.', "Démarre à pleine vitesse pour obliger le défenseur à te suivre."), startPosition: pos(8, 18) },
  ...[[4, 4.6, 0.5], [5, 4.6, 3.6], [9, 2.0, 2.1], [3, 2.0, 5.2]].map(([n, x, y]) => ({
    id: `short-role-${n}`, name: localText('Sichtschutz', "Écran"), description: localText('Im Fünfer stehen und dem Torhüter die Sicht auf den Schützen nehmen.', "Place-toi dans les six mètres pour masquer le tireur au gardien."),
    coachingPoint: localText('Ruhig stehen bleiben und die Sichtlinie versperren, nicht auf den Ball laufen.', "Reste en place dans le champ de vision du gardien. Ne va pas vers le ballon."), startPosition: pos(x, y),
  })),
];
const shortSteps = [
  { id: 'short-1', label: localText('Kurz auf die 10', "Passe courte au 10"), sortOrder: 0 },
  { id: 'short-2', label: localText('Ablage auf die 8', "Remise au 8"), sortOrder: 1 },
  { id: 'short-3', label: localText('Abschluss', "Finition"), sortOrder: 2 },
];
export const demoSetPieceShort = {
  id: 'demo-corner-short', teamId: demoTeam.id, title: localText('Ecke · Kurz in den Rückraum', "Corner · Passe courte et remise en retrait"), category: 'offensive_corner_right', status: 'ready',
  description: localText('Kurz auf die 10, Ablage auf die 8 und flacher Abschluss an der Strafraumkante. Vier Spieler nehmen dem Torhüter die Sicht.', "Passe courte au 10, remise au 8 et frappe à ras de terre à l’entrée de la surface. Quatre joueurs masquent la frappe au gardien."), previewImageUrl: null,
  coachingNotes: localText('Die 8 startet erst, wenn die 10 den Ball annimmt. Die 11 zieht ihren Bewacher Richtung Fahne. Abseits beachten: Die Sichtblocker bleiben auf Höhe des Pfostenverteidigers oder davor. Steht kein Gegner am Pfosten, rücken sie beim Pass der 10 auf Höhe des zweitletzten Gegners heraus. Wer dem Torhüter die Sicht nimmt und im Abseits steht, greift ins Spiel ein.', "Le 8 démarre quand le 10 reçoit le ballon. Le 11 entraîne son défenseur vers le poteau de corner. Attention au hors-jeu : les joueurs qui font écran restent à hauteur du défenseur au poteau ou en retrait. Si aucun adversaire ne couvre le poteau, ils ressortent au niveau de l’avant-dernier adversaire à la passe du 10. Masquer la vue du gardien en position de hors-jeu constitue une intervention dans le jeu."),
  focus: { x0: pos(0, -14).x, y0: 0, x1: 100, y1: pos(31, 0).y },
  roles: shortRoles,
  assignments: [
    { roleId: 'short-role-7', playerId: 'demo-7' }, { roleId: 'short-role-10', playerId: 'demo-10' }, { roleId: 'short-role-8', playerId: 'demo-8' },
    { roleId: 'short-role-11', playerId: 'demo-11' }, { roleId: 'short-role-9', playerId: 'demo-9' }, { roleId: 'short-role-3', playerId: 'demo-3' },
    { roleId: 'short-role-4', playerId: 'demo-4' }, { roleId: 'short-role-5', playerId: 'demo-5' },
  ],
  boardData: {
    steps: shortSteps,
    annotations: [
      line('short-pass-7', 'pass_line', 'short-1', [pos(0.5, 33.5), pos(18, 22)], { snappedStartRef: 'ball-1' }),
      line('short-run-11', 'run_path', 'short-1', [pos(8, 18), pos(3, 28)], { linkedRoleId: 'short-role-11' }),
      line('short-run-8', 'run_path', 'short-2', [pos(24, 6), pos(17, 2)], { linkedRoleId: 'short-role-8' }),
      line('short-pass-10', 'pass_line', 'short-2', [pos(18, 22), pos(17, 2)], { snappedStartRef: 'ball-1' }),
      line('short-shot-8', 'pass_line', 'short-3', [pos(17, 2), pos(-0.2, -3)], { snappedStartRef: 'ball-1', strokeWidth: 3 }),
    ],
    entities: [
      { id: 'ball-1', type: 'ball' as const, position: pos(0.5, 33.5) },
      { id: 'gk-1', type: 'goalkeeper' as const, position: pos(0.7, -0.3) },
      { id: 'opp-1', type: 'opponent' as const, position: pos(6.2, 16) },
      { id: 'opp-2', type: 'opponent' as const, position: pos(0.6, 3.2) },
      { id: 'opp-3', type: 'opponent' as const, position: pos(5.8, 7.6) },
      { id: 'opp-4', type: 'opponent' as const, position: pos(11.2, 10.5) },
    ],
    entityStepPositions: {
      'short-1': { 'ball-1': pos(0.5, 33.5), 'opp-1': pos(6.2, 16) },
      'short-2': { 'ball-1': pos(18, 22), 'opp-1': pos(3.1, 23.6) },
      'short-3': { 'ball-1': pos(17, 2), 'opp-1': pos(3.1, 23.6) },
    },
  },
};
export const demoSetPieces = [demoSetPiece, demoSetPieceShort];

/** One fictional question per role; the answers stay in the browser. The correct option comes first. */
export interface DemoQuestion { question: string; options: [string, string, string]; right: string; retry: string }
const shieldQuestion: DemoQuestion = {
  question: localText('Was machst du, wenn die 8 zum Abschluss kommt?', "Que fais-tu quand le 8 frappe ?"),
  options: [localText('Stehen bleiben und dem Torhüter die Sicht nehmen', "Je reste en place pour masquer la frappe au gardien"), localText('Zum Ball laufen', "Je cours vers le ballon"), localText('Aus dem Strafraum herauslaufen', "Je sors de la surface")],
  right: localText('Richtig. Du bleibst stehen und versperrst die Sichtlinie.', "Exact. Tu restes en place dans le champ de vision du gardien."),
  retry: localText('Schau dir deine Rolle nochmals an: Du bleibst im Fünfer stehen und nimmst dem Torhüter die Sicht.', "Revois ton rôle. Tu restes dans les six mètres pour masquer la frappe au gardien."),
};
export const demoQuestions: Record<string, DemoQuestion> = {
  'edge-role-9': {
    question: localText('Wann startest du in Richtung Tor?', "Quand démarres-tu vers le but ?"),
    options: [localText('Wenn die 8 zur Flanke ansetzt', "Quand le 8 arme son centre"), localText('Sobald die 7 die Ecke ausführt', "Dès que le 7 tire le corner"), localText('Wenn die 10 den Ball bekommt', "Quand le 10 reçoit le ballon")],
    right: localText('Richtig. Du startest spät und triffst den Ball im vollen Lauf.', "Exact. Tu démarres tard et reprends le ballon en pleine course."),
    retry: localText('Schau dir den Ablauf nochmals an: Du startest erst, wenn die 8 zur Flanke ansetzt.', "Revois l’action. Tu attends que le 8 arme son centre avant de partir."),
  },
  'edge-role-8': {
    question: localText('Was machst du mit dem ersten Kontakt?', "Que fais-tu en première intention ?"),
    options: [localText('Direkt in den Lauf der 9 flanken', "Je centre directement dans la course du 9"), localText('Den Ball stoppen und schauen', "Je contrôle et je regarde"), localText('Selbst aufs Tor schiessen', "Je frappe au but")],
    right: localText('Richtig. Die Flanke kommt ohne zweiten Anlauf.', "Exact. Tu centres sans reprendre d’élan."),
    retry: localText('Schau dir deine Rolle nochmals an: Der erste Kontakt ist die Flanke.', "Revois ton rôle. Tu centres en une touche."),
  },
  'edge-role-10': {
    question: localText('Wohin spielst du den Ball?', "Où joues-tu le ballon ?"),
    options: [localText('Mit dem ersten Kontakt auf die 8', "En une touche sur le 8"), localText('Selbst zur Grundlinie dribbeln', "Je dribble jusqu’à la ligne de but"), localText('Hoch an den langen Pfosten', "En hauteur au deuxième poteau")],
    right: localText('Richtig. Du legst direkt an die Strafraumkante ab.', "Exact. Tu remets directement à l’entrée de la surface."),
    retry: localText('Schau dir den Ablauf nochmals an: Der Ball geht direkt auf die 8.', "Revois l’action. Le ballon va directement au 8."),
  },
  'edge-role-7': {
    question: localText('Was machst du nach dem kurzen Pass?', "Que fais-tu après la passe courte ?"),
    options: [localText('Von der Fahne lösen und anspielbar bleiben', "Je m’éloigne du poteau de corner et reste disponible"), localText('An der Eckfahne stehen bleiben', "Je reste au poteau de corner"), localText('In den Fünfer sprinten', "Je sprinte dans les six mètres")],
    right: localText('Richtig. Ist der Weg zur 8 zu, bist du die Ausweichlösung.', "Exact. Si la passe vers le 8 est bloquée, tu offres une autre solution."),
    retry: localText('Schau dir deine Rolle nochmals an: Nach dem Pass löst du dich und bleibst anspielbar.', "Revois ton rôle. Après la passe, démarque-toi et reste disponible."),
  },
  'edge-role-11': {
    question: localText('Wohin läufst du bei der Flanke?', "Où vas-tu au départ du centre ?"),
    options: [localText('An den langen Pfosten', "Au deuxième poteau"), localText('An den kurzen Pfosten', "Au premier poteau"), localText('Zurück an die Mittellinie', "Vers la ligne médiane")],
    right: localText('Richtig. Dort holst du zu lange Bälle und Abpraller.', "Exact. Tu y récupères les ballons trop longs et les rebonds."),
    retry: localText('Schau dir den Ablauf nochmals an: Dein Ziel ist der lange Pfosten.', "Revois l’action. Ta cible est le deuxième poteau."),
  },
  'edge-role-6': {
    question: localText('Wo stehst du, während die anderen angreifen?', "Où te places-tu quand les autres attaquent ?"),
    options: [localText('Vor dem Strafraum', "À l’entrée de la surface"), localText('Im Fünfer', "Dans les six mètres"), localText('An der Eckfahne', "Au poteau de corner")],
    right: localText('Richtig. Du sicherst gegen den Konter ab.', "Exact. Tu couvres la contre-attaque."),
    retry: localText('Schau dir deine Rolle nochmals an: Du bleibst vor dem Strafraum.', "Revois ton rôle. Reste à l’entrée de la surface."),
  },
  'short-role-8': {
    question: localText('Wann startest du aus dem Rückraum?', "Quand démarres-tu depuis la deuxième ligne ?"),
    options: [localText('Wenn die 10 den Ball annimmt', "Quand le 10 reçoit le ballon"), localText('Sobald die 7 an den Ball geht', "Dès que le 7 s’approche du ballon"), localText('Nach dem Abschluss', "Après la frappe")],
    right: localText('Richtig. Du startest, wenn die 10 den Ball annimmt, und schliesst flach an der Strafraumkante ab.', "Exact. Tu pars quand le 10 reçoit le ballon et tu frappes à ras de terre à l’entrée de la surface."),
    retry: localText('Schau dir deine Rolle nochmals an: Du startest erst, wenn die 10 den Ball annimmt.', "Revois ton rôle. Tu attends que le 10 reçoive le ballon avant de partir."),
  },
  'short-role-10': {
    question: localText('Was machst du mit dem Anspiel?', "Que fais-tu à la réception du ballon ?"),
    options: [localText('Direkt quer auf die 8 ablegen', "Je remets directement au 8"), localText('Aufdrehen und dribbeln', "Je me retourne et je dribble"), localText('Zurück zur 7 spielen', "Je remets au 7")],
    right: localText('Richtig. Der erste Kontakt ist die Ablage.', "Exact. Tu remets en une touche."),
    retry: localText('Schau dir den Ablauf nochmals an: Du legst direkt auf die 8 ab.', "Revois l’action. Tu remets directement au 8."),
  },
  'short-role-7': {
    question: localText('Wie spielst du die Ecke?', "Comment tires-tu le corner ?"),
    options: [localText('Kurz und flach auf die 10', "Court et au sol sur le 10"), localText('Hoch an den ersten Pfosten', "En hauteur au premier poteau"), localText('Hoch an den langen Pfosten', "En hauteur au deuxième poteau")],
    right: localText('Richtig. Flach und scharf, damit die 10 direkt ablegen kann.', "Exact. Joue fort au sol pour permettre au 10 de remettre directement."),
    retry: localText('Schau dir deine Rolle nochmals an: Der Ball geht kurz auf die 10.', "Revois ton rôle. Joue court sur le 10."),
  },
  'short-role-11': {
    question: localText('Warum läufst du Richtung Eckfahne?', "Pourquoi pars-tu vers le poteau de corner ?"),
    options: [localText('Um den Gegenspieler mitzuziehen', "Pour attirer mon défenseur"), localText('Um die Ecke auszuführen', "Pour tirer le corner"), localText('Um den Konter abzusichern', "Pour couvrir la contre-attaque")],
    right: localText('Richtig. Dein Lauf öffnet den Raum für die Ablage.', "Exact. Ton appel libère l’espace pour la remise."),
    retry: localText('Schau dir deine Rolle nochmals an: Du ziehst deinen Gegenspieler mit.', "Revois ton rôle. Tu emmènes ton défenseur avec toi."),
  },
  'short-role-3': shieldQuestion, 'short-role-4': shieldQuestion, 'short-role-5': shieldQuestion, 'short-role-9': shieldQuestion,
};
/** The role a visitor starts with in the player view. */
export const demoStartRole: Record<string, string> = { [demoSetPiece.id]: 'edge-role-9', [demoSetPieceShort.id]: 'short-role-8' };

/** The next Saturday at 14:00, so the example match never lies in the past. */
export function demoMatchDate(now = new Date()): string {
  const date = new Date(now);
  date.setDate(date.getDate() + ((6 - date.getDay() + 7) % 7 || 7));
  date.setHours(14, 0, 0, 0);
  return date.toISOString();
}
export const demoMatchday = {
  id: 'demo-matchday', title: localText('Heimspiel am Samstag', "Match à domicile samedi"), opponent: localText('FC Gast (fiktiv)', "FC Visiteur (fictif)"), date: demoMatchDate(),
  notes: localText('Dieses Spiel ist frei erfunden und dient nur der Demonstration.', "Ce match fictif sert uniquement à la démonstration."), setPieces: demoSetPieces,
};

export type DemoStatus = 'not_opened' | 'opened' | 'passed' | 'needs_review';
export const demoStatusKey = (setPieceId: string, playerId: string) => `${setPieceId}:${playerId}`;
// Everyone not listed here has not opened their task yet.
const initialStatus: Record<string, DemoStatus> = {
  'demo-corner-edge:demo-7': 'passed', 'demo-corner-edge:demo-10': 'passed', 'demo-corner-edge:demo-8': 'needs_review',
  'demo-corner-edge:demo-6': 'opened', 'demo-corner-short:demo-7': 'passed', 'demo-corner-short:demo-10': 'opened',
};

/** Coach feedback for all assigned players, including what the visitor did in this browser tab. */
export function demoReadinessFor(own: Record<string, DemoStatus> = {}) {
  const details = demoSetPieces.flatMap(piece => piece.assignments.map(({ roleId, playerId }) => {
    const key = demoStatusKey(piece.id, playerId);
    return {
      playerId, setPieceId: piece.id, setPieceTitle: piece.title, player: demoPlayers.find(player => player.id === playerId)!,
      roleName: piece.roles.find(role => role.id === roleId)!.name, status: own[key] ?? initialStatus[key] ?? 'not_opened', own: key in own,
    };
  }));
  const count = (status: DemoStatus) => details.filter(item => item.status === status).length;
  return { summary: { notOpened: count('not_opened'), opened: count('opened'), passed: count('passed'), needsReview: count('needs_review') }, details };
}
