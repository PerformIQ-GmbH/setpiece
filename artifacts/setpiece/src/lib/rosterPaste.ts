import type { Player } from '@workspace/api-client-react';

export type Foot = 'left' | 'right' | 'both';
/** One pasted player, still editable. The number stays text so a wrong one can be shown and fixed. */
export type RosterRow = { firstName: string; lastName: string; number: string; foot: Foot | null };
export type RosterState =
  | { kind: 'new' }
  | { kind: 'known' }
  | { kind: 'number'; player: Player }
  | { kind: 'twice' }
  | { kind: 'incomplete' };

const FEET: Array<[Foot, RegExp]> = [
  ['left', /^(links|linksfuss|linksfüsser|linker|gauche|gaucher|left)$/],
  ['right', /^(rechts|rechtsfuss|rechtsfüsser|rechter|droit|droite|droitier|right)$/],
  ['both', /^(beidfüssig|beidfuss|beide|beides|beidbeinig|ambidextre|les deux|both)$/],
];
const footOf = (text: string): Foot | null => FEET.find(([, words]) => words.test(text.toLowerCase().replace(/ß/g, 'ss')))?.[0] ?? null;

const HEADERS: Array<[keyof RosterRow | 'full', RegExp]> = [
  ['number', /^(nr|no|n°|nº|#|nummer|numéro|trikot|trikotnummer|trikot-?nr|rückennummer|rücken-?nr|maillot)\.?$/i],
  ['firstName', /^(vorname|prénom|prenom|first ?name)$/i],
  ['lastName', /^(nachname|familienname|nom|last ?name)$/i],
  ['foot', /^(fuss|fuß|starker fuss|starker fuß|pied|pied fort|foot)$/i],
  ['full', /^(name|spieler|spielerin|joueur|joueuse|player)$/i],
];
/** Other roster columns, so a position never ends up as a last name. */
const OTHER = /^(tw|torwart|torhüter(in)?|goalie|gk|gardien(ne)?|verteidiger(in)?|verteidigung|abwehr|défenseur(e)?|innenverteidiger|aussenverteidiger|mittelfeld|mittelfeldspieler(in)?|milieu|stürmer(in)?|sturm|angriff|angreifer(in)?|attaquant(e)?|flügel|captain|kapitän|aktiv|verletzt|gesperrt|ja|nein|x|.*@.*|[\d./:+\s-]+)$/i;

const NUMBER = '(?:nr\\.?|no\\.?|n°|#)?\\s*(\\d{1,2})';
const FRONT = new RegExp(`^\\(?${NUMBER}\\)?(?:\\s*[.):–-]\\s*|\\s+)(?=\\D)`, 'i');
const BACK = new RegExp(`(?<=\\D)[\\s,–-]+\\(?${NUMBER}\\)?$`, 'i');
const ONLY = new RegExp(`^\\(?${NUMBER}[.)]*$`, 'i');

function splitName(text: string): [string, string] {
  const words = text.split(' ').filter(Boolean);
  // «MUSTER Robin»: what is in capitals is the last name.
  const loud = words.filter(word => word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase());
  if (loud.length > 0 && loud.length < words.length && words[0] === loud[0]) return [words.filter(word => !loud.includes(word)).join(' '), loud.join(' ')];
  return [words[0] ?? '', words.slice(1).join(' ')];
}

function parseLine(line: string, columns: Array<keyof RosterRow | 'full' | undefined> | null): RosterRow {
  const row: RosterRow = { firstName: '', lastName: '', number: '', foot: null };
  const table = /[\t;]/.test(line);
  // «Muster, Robin» is last name first, «Robin,Muster,7» is a table.
  const lastFirst = !table && /,\s/.test(line);
  const cells = line.split(table ? /[\t;]/ : ',').map(cell => cell.replace(/^"|"$/g, '').trim());

  if (columns) {
    cells.forEach((cell, i) => {
      const column = columns[i];
      if (column === 'number') row.number = cell.match(ONLY)?.[1] ?? cell;
      else if (column === 'foot') row.foot = footOf(cell);
      else if (column === 'full') [row.firstName, row.lastName] = cell.includes(', ') ? cell.split(', ').reverse() as [string, string] : splitName(cell);
      else if (column) row[column] = cell;
    });
    return row;
  }

  const names: string[] = [];
  for (let cell of cells) {
    cell = cell.replace(/^[-•*–]\s+/, '').replace(/\s*\((c|k|tw|gk)\)/i, '').trim();
    if (!cell) continue;
    const only = cell.match(ONLY);
    if (only) { row.number ||= only[1]; continue; }
    const foot = footOf(cell);
    if (foot) { row.foot = foot; continue; }
    // A number behind the name wins: the one in front may just count the lines.
    const back = cell.match(BACK);
    if (back) cell = cell.slice(0, back.index);
    const front = cell.match(FRONT);
    if (front) cell = cell.slice(front[0].length);
    const number = back?.[1] ?? front?.[1];
    if (number) row.number = number;
    const words = cell.trim().split(/\s+/);
    const lastFoot = words.length > 2 ? footOf(words[words.length - 1].replace(/[()]/g, '')) : null;
    if (lastFoot) { row.foot = lastFoot; words.pop(); }
    if (!OTHER.test(words.join(' '))) names.push(words.join(' '));
  }
  if (names.length >= 2) [row.firstName, row.lastName] = lastFirst ? [names[1], names[0]] : [names[0], names[1]];
  else [row.firstName, row.lastName] = splitName(names[0] ?? '');
  return row;
}

/** One player per line, as copied from a message, a document or Excel. */
export function parseRoster(text: string): RosterRow[] {
  const lines = text.replace(/[\u00a0\ufeff]/g, ' ').split(/\r?\n/).filter(line => line.trim());
  const heads = (lines[0] ?? '').split(/[\t;,]/).map(cell => HEADERS.find(([, words]) => words.test(cell.trim()))?.[0]);
  // «Nr, Name, Vorname»: next to a first name, «Name» is the last name.
  const columns = heads.includes('firstName') ? heads.map(head => head === 'full' ? 'lastName' as const : head) : heads;
  const isHeader = columns.some(column => column === 'full' || column === 'lastName');
  return (isHeader ? lines.slice(1) : lines)
    .map(line => parseLine(line, isHeader && columns.length > 1 ? columns : null))
    .filter(row => row.firstName || row.lastName || row.number);
}

const nameKey = (first: string, last: string) => `${first} ${last}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim();

/** What saving a row would do. The same name is never added twice. */
export function rosterStates(rows: RosterRow[], players: Player[]): RosterState[] {
  const keysOf = (row: RosterRow) => [nameKey(row.firstName, row.lastName), nameKey(row.lastName, row.firstName)];
  const seen = new Set<string>();
  return rows.map(row => {
    const number = row.number.trim();
    if (!row.firstName.trim() || !row.lastName.trim() || (number && !(/^\d{1,2}$/.test(number) && Number(number) >= 1))) return { kind: 'incomplete' };
    const keys = keysOf(row);
    if (seen.has(keys[0])) return { kind: 'twice' };
    keys.forEach(key => seen.add(key));
    const known = players.filter(p => keys.includes(nameKey(p.firstName, p.lastName)));
    if (known.length === 0) return { kind: 'new' };
    // With two players of that name nobody can tell which one is meant.
    return known.length === 1 && number && known[0].shirtNumber !== Number(number) ? { kind: 'number', player: known[0] } : { kind: 'known' };
  });
}
