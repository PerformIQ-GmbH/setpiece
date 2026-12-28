import { LANG } from './i18n.ts';
import * as core from './templateFilters.ts';
export * from './templateFilters.ts';

const french = LANG === 'fr';
export const KIND_LABELS = french ? { corner: 'Corner', free_kick: 'Coup franc', throw_in: 'Touche', kickoff: 'Coup d’envoi' } : core.KIND_LABELS;
export const SIDE_LABELS = french ? { attack: 'Attaque', defense: 'Défense' } : core.SIDE_LABELS;
export const LEVEL_LABELS = french ? { easy: 'Facile', medium: 'Intermédiaire', hard: 'Difficile' } : core.LEVEL_LABELS;
export const AGAINST_LABELS = french ? {
  zone: 'Défense de zone', man: 'Marquage individuel', hybrid: 'Marquage mixte', deep: 'Bloc bas',
  high: 'Défense haute', wall: 'Mur', unset: 'Défense désorganisée',
} : core.AGAINST_LABELS;

export function categoryLabel(category: string): string {
  if (!french) return core.categoryLabel(category);
  const kind = core.kindOf(category);
  if (kind === 'kickoff') return KIND_LABELS.kickoff;
  const where = category.endsWith('_left') ? ' à gauche' : category.endsWith('_right') ? ' à droite' : category.endsWith('_central') ? ' dans l’axe' : category.endsWith('_wide') ? ' excentré' : '';
  if (kind === 'free_kick') return (category.startsWith('direct') ? 'Coup franc direct' : 'Coup franc indirect') + where;
  return KIND_LABELS[kind] + where + ' · ' + SIDE_LABELS[core.sideOf(category)];
}

// Only the curated library entry is localised. Leave IDs, paths and team copies intact.
const corner: Record<string,string> = {
  'Kurze Ecke mit Doppelpass': 'Le corner en une-deux',
  'Aston Villa gegen Bournemouth · 09.04.2016': 'Aston Villa – Bournemouth · 09.04.2016',
  'Eckschütze': 'Tireur', 'Wandspieler': 'Appui', 'Abschluss': 'Finisseur',
  'Langer Pfosten': 'Deuxième poteau', 'Nachrücker': 'Soutien', 'Rückraum': 'Couverture',
  'Spielt kurz, hinterläuft und bringt den Ball flach vor das Tor': 'Joue court, dédouble et centre à ras de terre.',
  'Kommt aus dem Strafraum entgegen und legt in den Lauf zurück': 'Sort de la surface et remet dans la course du tireur.',
  'Startet aus dem Zentrum spät zum kurzen Pfosten': 'Attend dans l’axe puis jaillit au premier poteau.',
  'Löst sich vom zweiten Pfosten': 'Décroche du deuxième poteau.',
  'Rückt für Abpraller nach': 'Suit pour reprendre un éventuel renvoi.',
  'Sichert am Strafraumrand': 'Assure la couverture à l’entrée de la surface.',
  'Zwei Verteidiger rücken zum Wandspieler heraus.': 'Deux défenseurs sortent sur le joueur en appui.',
  'Kurz und durch': 'Court et dans la course',
  'Aufstellung': 'Placement', 'Kurz entgegenkommen': 'Venir en appui',
  'Mitnehmen und hinterlaufen': 'Contrôle et dédoublement', 'Zurück in den Lauf': 'Remise dans la course',
  'Flach vors Tor': 'Centre à ras de terre', 'Hacke am kurzen Pfosten': 'Talonnade au premier poteau', 'Tor': 'But',
};

export function localTemplate<T extends { title: string }>(template: T): T {
  if (!french || template.title !== 'Kurze Ecke mit Doppelpass') return template;
  const copy = JSON.parse(JSON.stringify(template), (_, value) =>
    typeof value === 'string' && Object.hasOwn(corner, value) ? corner[value] : value);
  copy.description = 'Le tireur joue court puis dédouble le long de la ligne de but. Il reçoit la remise dans sa course et centre fort à ras de terre. Steve Cook surgit au premier poteau et marque d’une talonnade. Aston Villa – AFC Bournemouth, le 9 avril 2016.';
  copy.coachingNote = 'L’appui attire deux adversaires. Le tireur part dès sa passe. Si le passage est fermé, rejouez en retrait. Travaillez d’abord la reprise directe. Tentez la talonnade si la position du corps le permet.';
  return copy;
}
