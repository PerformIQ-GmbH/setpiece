// Deliberately fictional and read-only. Public demos never depend on a customer's
// team or on database seeding, and never submit player responses to the API.
import { FIFA_PITCH } from '../utils/pitchGeometry.ts';

// Half pitch, goal at the top. Positions are given as in the reel (cover-b8.js): [metres in front of the
// goal line, metres sideways from the goal centre, + towards the corner flag] and become stored 0-100 positions.
const pos = (depth: number, side: number) => ({
  x: Math.min(100, Math.max(0, Math.round(((FIFA_PITCH.fieldWidth / 2 + side) / FIFA_PITCH.fieldWidth) * 1000) / 10)),
  y: Math.min(100, Math.max(0, Math.round((depth / (FIFA_PITCH.fieldLength / 2)) * 1000) / 10)),
});

export const demoTeam = { id: 'demo-team', name: 'FC Beispiel · U19', clubName: 'Fiktives Demoteam', tier: 'solo_coach' };
export const demoPlayers = [
  { id: 'demo-7', firstName: 'Nico', lastName: 'Berger', shirtNumber: 7, notes: 'Flügel', tags: ['Standards'] },
  { id: 'demo-10', firstName: 'Milo', lastName: 'Huber', shirtNumber: 10, notes: 'Offensives Mittelfeld', tags: ['Erster Kontakt'] },
  { id: 'demo-8', firstName: 'Luca', lastName: 'Weber', shirtNumber: 8, notes: 'Zentrales Mittelfeld', tags: ['Flanken', 'Distanzschuss'] },
  { id: 'demo-9', firstName: 'Noah', lastName: 'Keller', shirtNumber: 9, notes: 'Sturm', tags: ['Kopfball'] },
  { id: 'demo-11', firstName: 'David', lastName: 'Kunz', shirtNumber: 11, notes: 'Flügel', tags: ['Laufwege'] },
  { id: 'demo-6', firstName: 'Elias', lastName: 'Moser', shirtNumber: 6, notes: 'Defensives Mittelfeld', tags: ['Absicherung'] },
  { id: 'demo-3', firstName: 'Jonas', lastName: 'Frei', shirtNumber: 3, notes: 'Aussenverteidigung', tags: ['Zweikampf'] },
  { id: 'demo-4', firstName: 'Levin', lastName: 'Graf', shirtNumber: 4, notes: 'Innenverteidigung', tags: ['Kopfball'] },
  { id: 'demo-5', firstName: 'Timo', lastName: 'Roth', shirtNumber: 5, notes: 'Innenverteidigung', tags: ['Kopfball'] },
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
  id: 'demo-corner-edge', teamId: demoTeam.id, title: 'Kurze Ecke · Flanke von der Kante', category: 'offensive_corner_right', status: 'ready',
  description: 'Kurz spielen, an die Strafraumkante ablegen und in den Lauf flanken. Der neue Winkel zieht die Abwehr auseinander.', previewImageUrl: null,
  coachingNotes: 'Signal: eine Hand hoch. Der Ball läuft ohne Pause bis zur Flanke. Ist der Weg zur 8 zu, geht der Ball zurück zur 7, und die flankt direkt.',
  /** Visible part of the half pitch in stored 0-100 coordinates. */
  focus: { x0: pos(0, -14).x, y0: 0, x1: 100, y1: pos(31, 0).y },
  roles: [
    { id: 'edge-role-7', name: 'Ecke ausführen', description: 'Spiel kurz und flach auf die 10. Danach löst du dich und bleibst als Ausweichlösung anspielbar.', coachingPoint: 'Scharf in den Fuss. Nach dem Pass sofort weg von der Fahne.', startPosition: edge.taker },
    { id: 'edge-role-10', name: 'Kurz anbieten', description: 'Biete dich kurz an und leg den Ball mit dem ersten Kontakt auf die 8 ab.', coachingPoint: 'Vor dem Anspiel über die Schulter schauen: Ist der Weg zur 8 frei?', startPosition: edge.short },
    { id: 'edge-role-8', name: 'Flanke von der Kante', description: 'Komm dem Ball an die Strafraumkante entgegen und flanke ohne zweiten Anlauf in den Lauf der 9.', coachingPoint: 'Der erste Kontakt ist die Flanke. Ziel ist der Raum vor dem Tor, nicht der Spieler.', startPosition: edge.edgeStart },
    { id: 'edge-role-9', name: 'Zielspieler', description: 'Bleib hinter der Abwehrreihe und starte erst, wenn die 8 zur Flanke ansetzt. Dann Kopfball im Lauf.', coachingPoint: 'Spät und mit vollem Tempo. Wer zu früh startet, steht beim Ball.', startPosition: edge.target },
    { id: 'edge-role-11', name: 'Langer Pfosten', description: 'Lauf mit der Flanke an den langen Pfosten und hol dir zu lange Bälle und Abpraller.', coachingPoint: 'Vor deinem Gegenspieler ankommen und die Hüfte zum Tor drehen.', startPosition: edge.far },
    { id: 'edge-role-6', name: 'Absicherung', description: 'Bleib vor dem Strafraum und sichere gegen den Konter ab.', coachingPoint: 'Zweite Bälle früh lesen. Du gehst nicht mit in den Strafraum.', startPosition: edge.cover },
  ],
  assignments: [7, 10, 8, 9, 11, 6].map(number => ({ roleId: `edge-role-${number}`, playerId: `demo-${number}` })),
  boardData: {
    steps: [
      { id: 'edge-1', label: 'Kurz auf die 10', sortOrder: 0 },
      { id: 'edge-2', label: 'Ablage an die Kante', sortOrder: 1 },
      { id: 'edge-3', label: 'Flanke in den Lauf', sortOrder: 2 },
      { id: 'edge-4', label: 'Kopfball', sortOrder: 3 },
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
  { id: 'short-role-7', name: 'Ecke kurz ausführen', description: 'Kurz und flach auf die 10 spielen.', coachingPoint: 'Flach und scharf spielen, damit die 10 den Ball mit dem ersten Kontakt weiterleiten kann.', startPosition: edge.taker },
  { id: 'short-role-10', name: 'Ablage', description: 'Vor der Strafraumecke anbieten und den Ball mit dem ersten Kontakt quer zurücklegen.', coachingPoint: 'Körper zum Ball öffnen und direkt ablegen, ohne den Ball mitzunehmen.', startPosition: pos(18, 22) },
  { id: 'short-role-8', name: 'Abschluss aus dem Rückraum', description: 'Aus dem Rückraum starten, sobald die 10 den Ball annimmt, und flach an der Strafraumkante abschliessen.', coachingPoint: 'Nicht zu früh starten: Erst wenn die 10 den Ball annimmt. Flach abschliessen.', startPosition: pos(24, 6) },
  { id: 'short-role-11', name: 'Köder', description: 'Richtung Eckfahne laufen und den Bewacher mitziehen.', coachingPoint: 'Mit Tempo starten, damit der Gegenspieler wirklich folgt.', startPosition: pos(8, 18) },
  ...[[4, 4.6, 0.5], [5, 4.6, 3.6], [9, 2.0, 2.1], [3, 2.0, 5.2]].map(([n, x, y]) => ({
    id: `short-role-${n}`, name: 'Sichtschutz', description: 'Im Fünfer stehen und dem Torhüter die Sicht auf den Schützen nehmen.',
    coachingPoint: 'Ruhig stehen bleiben und die Sichtlinie versperren, nicht auf den Ball laufen.', startPosition: pos(x, y),
  })),
];
const shortSteps = [
  { id: 'short-1', label: 'Kurz auf die 10', sortOrder: 0 },
  { id: 'short-2', label: 'Ablage auf die 8', sortOrder: 1 },
  { id: 'short-3', label: 'Abschluss', sortOrder: 2 },
];
export const demoSetPieceShort = {
  id: 'demo-corner-short', teamId: demoTeam.id, title: 'Ecke · Kurz in den Rückraum', category: 'offensive_corner_right', status: 'ready',
  description: 'Kurz auf die 10, Ablage auf die 8 und flacher Abschluss an der Strafraumkante. Vier Spieler nehmen dem Torhüter die Sicht.', previewImageUrl: null,
  coachingNotes: 'Die 8 startet erst, wenn die 10 den Ball annimmt. Die 11 zieht ihren Bewacher Richtung Fahne. Abseits beachten: Die Sichtblocker bleiben auf Höhe des Pfostenverteidigers oder davor. Steht kein Gegner am Pfosten, rücken sie beim Pass der 10 auf Höhe des zweitletzten Gegners heraus. Wer dem Torhüter die Sicht nimmt und im Abseits steht, greift ins Spiel ein.',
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
  question: 'Was machst du, wenn die 8 zum Abschluss kommt?',
  options: ['Stehen bleiben und dem Torhüter die Sicht nehmen', 'Zum Ball laufen', 'Aus dem Strafraum herauslaufen'],
  right: 'Richtig. Du bleibst stehen und versperrst die Sichtlinie.',
  retry: 'Schau dir deine Rolle nochmals an: Du bleibst im Fünfer stehen und nimmst dem Torhüter die Sicht.',
};
export const demoQuestions: Record<string, DemoQuestion> = {
  'edge-role-9': {
    question: 'Wann startest du in Richtung Tor?',
    options: ['Wenn die 8 zur Flanke ansetzt', 'Sobald die 7 die Ecke ausführt', 'Wenn die 10 den Ball bekommt'],
    right: 'Richtig. Du startest spät und triffst den Ball im vollen Lauf.',
    retry: 'Schau dir den Ablauf nochmals an: Du startest erst, wenn die 8 zur Flanke ansetzt.',
  },
  'edge-role-8': {
    question: 'Was machst du mit dem ersten Kontakt?',
    options: ['Direkt in den Lauf der 9 flanken', 'Den Ball stoppen und schauen', 'Selbst aufs Tor schiessen'],
    right: 'Richtig. Die Flanke kommt ohne zweiten Anlauf.',
    retry: 'Schau dir deine Rolle nochmals an: Der erste Kontakt ist die Flanke.',
  },
  'edge-role-10': {
    question: 'Wohin spielst du den Ball?',
    options: ['Mit dem ersten Kontakt auf die 8', 'Selbst zur Grundlinie dribbeln', 'Hoch an den langen Pfosten'],
    right: 'Richtig. Du legst direkt an die Strafraumkante ab.',
    retry: 'Schau dir den Ablauf nochmals an: Der Ball geht direkt auf die 8.',
  },
  'edge-role-7': {
    question: 'Was machst du nach dem kurzen Pass?',
    options: ['Von der Fahne lösen und anspielbar bleiben', 'An der Eckfahne stehen bleiben', 'In den Fünfer sprinten'],
    right: 'Richtig. Ist der Weg zur 8 zu, bist du die Ausweichlösung.',
    retry: 'Schau dir deine Rolle nochmals an: Nach dem Pass löst du dich und bleibst anspielbar.',
  },
  'edge-role-11': {
    question: 'Wohin läufst du bei der Flanke?',
    options: ['An den langen Pfosten', 'An den kurzen Pfosten', 'Zurück an die Mittellinie'],
    right: 'Richtig. Dort holst du zu lange Bälle und Abpraller.',
    retry: 'Schau dir den Ablauf nochmals an: Dein Ziel ist der lange Pfosten.',
  },
  'edge-role-6': {
    question: 'Wo stehst du, während die anderen angreifen?',
    options: ['Vor dem Strafraum', 'Im Fünfer', 'An der Eckfahne'],
    right: 'Richtig. Du sicherst gegen den Konter ab.',
    retry: 'Schau dir deine Rolle nochmals an: Du bleibst vor dem Strafraum.',
  },
  'short-role-8': {
    question: 'Wann startest du aus dem Rückraum?',
    options: ['Wenn die 10 den Ball annimmt', 'Sobald die 7 an den Ball geht', 'Nach dem Abschluss'],
    right: 'Richtig. Du startest, wenn die 10 den Ball annimmt, und schliesst flach an der Strafraumkante ab.',
    retry: 'Schau dir deine Rolle nochmals an: Du startest erst, wenn die 10 den Ball annimmt.',
  },
  'short-role-10': {
    question: 'Was machst du mit dem Anspiel?',
    options: ['Direkt quer auf die 8 ablegen', 'Aufdrehen und dribbeln', 'Zurück zur 7 spielen'],
    right: 'Richtig. Der erste Kontakt ist die Ablage.',
    retry: 'Schau dir den Ablauf nochmals an: Du legst direkt auf die 8 ab.',
  },
  'short-role-7': {
    question: 'Wie spielst du die Ecke?',
    options: ['Kurz und flach auf die 10', 'Hoch an den ersten Pfosten', 'Hoch an den langen Pfosten'],
    right: 'Richtig. Flach und scharf, damit die 10 direkt ablegen kann.',
    retry: 'Schau dir deine Rolle nochmals an: Der Ball geht kurz auf die 10.',
  },
  'short-role-11': {
    question: 'Warum läufst du Richtung Eckfahne?',
    options: ['Um den Gegenspieler mitzuziehen', 'Um die Ecke auszuführen', 'Um den Konter abzusichern'],
    right: 'Richtig. Dein Lauf öffnet den Raum für die Ablage.',
    retry: 'Schau dir deine Rolle nochmals an: Du ziehst deinen Gegenspieler mit.',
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
  id: 'demo-matchday', title: 'Heimspiel am Samstag', opponent: 'FC Gast (fiktiv)', date: demoMatchDate(),
  notes: 'Dieses Spiel ist frei erfunden und dient nur der Demonstration.', setPieces: demoSetPieces,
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
