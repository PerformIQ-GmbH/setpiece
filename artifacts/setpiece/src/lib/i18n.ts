import { fr } from './fr.ts';

// Campaign links choose a language for this tab. Explicit preferences persist across visits.
export type AppLang = 'en' | 'de' | 'fr';
export type LangSetting = AppLang | 'auto';
const STORAGE_KEY = 'setpiece-lang';
const TAB_KEY = 'setpiece-visit-lang';
const isLang = (value: unknown): value is AppLang => value === 'fr' || value === 'de' || value === 'en';

export function getLangSetting(): LangSetting {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (isLang(value)) return value;
  } catch { /* Storage may be disabled. */ }
  return 'auto';
}

function resolveLang(): AppLang {
  if (typeof window === 'undefined') return 'en';
  const requested = new URLSearchParams(window.location.search).get('lang');
  try {
    if (isLang(requested)) sessionStorage.setItem(TAB_KEY, requested);
    const visit = sessionStorage.getItem(TAB_KEY);
    if (isLang(visit)) return visit;
  } catch { if (isLang(requested)) return requested; }
  const setting = getLangSetting();
  if (setting !== 'auto') return setting;
  const primary = window.navigator.language?.toLowerCase().split('-')[0];
  return isLang(primary) ? primary : 'en';
}

export const LANG: AppLang = resolveLang();

export function setLangSetting(lang: LangSetting): void {
  const url = new URL(window.location.href);
  url.searchParams.delete('lang');
  try {
    sessionStorage.removeItem(TAB_KEY);
    if (lang === 'auto') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    if (lang !== 'auto') url.searchParams.set('lang', lang);
  }
  if (url.href === window.location.href) window.location.reload();
  else window.location.replace(url.href);
}

const de: Record<string, string> = {
  // Navigation & layout
  'Dashboard': 'Übersicht',
  'Pricing': 'Preise',
  'Settings': 'Einstellungen',
  'Overview': 'Team-Übersicht',
  'Players': 'Spieler',
  'Set Pieces': 'Standards',
  'Matchdays': 'Spieltage',
  'Readiness': 'Aufgabenverständnis',
  'All Teams': 'Alle Teams',
  'Team': 'Team',
  'Logout': 'Abmelden',
  'Sign Out': 'Abmelden',

  // Team dashboard
  'New Set Piece': 'Neuer Standard',
  'Ready': 'Bereit',
  'Readiness Overview': 'Rückmeldung zum Aufgabenverständnis',
  'View All': 'Alle anzeigen',
  'Not Opened': 'Nicht geöffnet',
  'Opened': 'Geöffnet',
  'Passed': 'Bestanden',
  'Needs Review': 'Wiederholen',
  'Active Set Pieces': 'Aktive Standards',
  'No active set pieces yet. Create one from the template library.': 'Noch keine aktiven Standards. Erstelle einen aus der Vorlagen-Bibliothek.',
  'Browse Templates': 'Vorlagen ansehen',

  // Scoreboard
  'Set-Piece Scoreboard': 'Standards-Bilanz',
  'Log results on matchday with one tap': 'Ergebnisse am Spieltag mit einem Tap erfassen',
  'Goals': 'Tore',
  'Chances': 'Chancen',
  'Executed': 'Ausgeführt',
  'Goal': 'Tor',
  'Chance': 'Chance',
  'No effect': 'Ohne Wirkung',
  'No results yet': 'Noch keine Ergebnisse',
  'goal': 'Tor',
  'goals': 'Tore',
  'chance': 'Chance',
  'chances': 'Chancen',
  'All set pieces': 'Alle Standards',
  'Undo': 'Rückgängig',
  'logged': 'erfasst',
  'Could not save the result': 'Ergebnis konnte nicht gespeichert werden',
  'Please try again.': 'Bitte erneut versuchen.',

  // Editor chrome
  'Export PDF': 'PDF exportieren',
  'Exporting…': 'Exportiere…',
  'Recording…': 'Nehme auf…',
  'Share Video': 'Video teilen',
  'Video shared': 'Video geteilt',
  'Video downloaded': 'Video heruntergeladen',
  'Attach it to your team chat (e.g. WhatsApp) to share the routine.': 'Häng es an den Team-Chat (z. B. WhatsApp), um die Variante zu teilen.',
  'Video export failed': 'Video-Export fehlgeschlagen',
  'Could not record the video.': 'Das Video konnte nicht aufgenommen werden.',
  'Ghost View': 'Ghost-Ansicht',
  'Mark Ready': 'Für Spieltag freigeben',
  'Tutorial': 'Tutorial',
  'Show Legend': 'Legende anzeigen',
  'Hide Legend': 'Legende ausblenden',
  'New Role': 'Neue Rolle',
  'Create Role': 'Rolle erstellen',
  'Add Label': 'Beschriftung hinzufügen',
  'Label text...': 'Text der Beschriftung…',
  'e.g. Near Post Flick': 'z. B. Verlängerung erster Pfosten',
  'Empty Board': 'Leeres Board',
  'Tap the tool button to place players and draw movements.': 'Tippe auf das Werkzeug-Symbol, um Spieler zu platzieren und Laufwege zu zeichnen.',
  'Use the toolbar to place players and draw movements. Start with the Team Player tool to add your first role.': 'Platziere Spieler und zeichne Laufwege über die Werkzeugleiste. Starte mit dem Spieler-Werkzeug für deine erste Rolle.',
  'Legend': 'Legende',
  'Lines': 'Linien',
  'Markers': 'Markierungen',
  'Pass / Delivery': 'Pass / Flanke',
  'Curved Path': 'Bogenlinie',
  'Delete this role?': 'Diese Rolle löschen?',
  'This will remove the role and its assignment from this set piece.': 'Die Rolle und ihre Zuordnung werden aus diesem Standard entfernt.',
  'Delete': 'Löschen',
  'Loading Tactical Board...': 'Taktikboard wird geladen…',
  'Set piece not found.': 'Standard nicht gefunden.',
  'Zoom in': 'Hineinzoomen',
  'Zoom out': 'Herauszoomen',
  'Reset zoom': 'Zoom zurücksetzen',

  // Editor toolbar / bottom bar
  'Select': 'Auswählen',
  'Select & Move': 'Auswählen & Verschieben',
  'Run Path (dashed)': 'Laufweg (gestrichelt)',
  'Pass Line (solid)': 'Passlinie (durchgezogen)',
  'Curved Cross': 'Flanke (Bogen)',
  'Circle Zone': 'Kreiszone',
  'Rectangle Zone': 'Rechteckzone',
  'Text Label': 'Textbeschriftung',
  'Delete Selected': 'Radierer',
  'Switch to Basic': 'Zu Basis wechseln',
  'Show Advanced Tools': 'Erweiterte Werkzeuge anzeigen',
  'Tools': 'Werkzeuge',
  'Draw': 'Zeichnen',
  'Play': 'Abspielen',
  'History': 'Verlauf',
  'Basic': 'Basis',
  'Advanced': 'Erweitert',
  'Team Player': 'Spieler',
  'Opponent': 'Gegner',
  'Goalkeeper': 'Torwart',
  'Ball': 'Ball',
  'Player Run': 'Laufweg',
  'Curved Run': 'Bogenlauf',
  'Pass': 'Pass',
  'Cross / Delivery': 'Flanke / Hereingabe',
  'Zone': 'Zone',
  'Zone Box': 'Zonen-Rechteck',
  'Label': 'Beschriftung',
  'Erase': 'Radierer',
  'Play Animation': 'Animation abspielen',
  'Pause Animation': 'Animation pausieren',
  'Reset Animation': 'Animation zurücksetzen',
  'Presentation Mode': 'Präsentationsmodus',
  'Undo (Ctrl+Z)': 'Rückgängig (Strg+Z)',
  'Redo (Ctrl+Y)': 'Wiederholen (Strg+Y)',
  'Mirror Board (flip horizontal)': 'Board spiegeln (horizontal)',
  'Enable Snap': 'Einrasten aktivieren',
  'Disable Snap': 'Einrasten deaktivieren',
  'Show Grid': 'Raster anzeigen',
  'Hide Grid': 'Raster ausblenden',
  'Layer Controls': 'Ebenen-Steuerung',
  'Add Step': 'Schritt hinzufügen',
  'Step': 'Schritt',

  // Presentation mode
  'Fullscreen': 'Vollbild',
  'Exit Presentation (Esc)': 'Präsentation beenden (Esc)',
  'Toggle Legend': 'Legende umschalten',
  'Previous step': 'Vorherige Phase',
  'Next step': 'Nächste Phase',
  'Animation progress': 'Position in der Animation',

  // Settings
  'Language': 'Sprache',
  'Automatic (browser)': 'Automatisch (Browser)',
  'German': 'Deutsch',
  'English': 'Englisch',
  'Choose the app language.': 'Wähle die Sprache der App.',

  // Pricing / common
  'Current Plan': 'Aktueller Tarif',
  'Upgrade': 'Upgraden',
  'per month': 'pro Monat',
  'Free': 'Kostenlos',

  // Generic
  'Save': 'Speichern',
  'Cancel': 'Abbrechen',
  'Close': 'Schliessen',
  'Saved': 'Gespeichert',
  'Saving…': 'Speichere…',
  'Unsaved': 'Ungespeichert',
  'Error': 'Fehler',
  // Video clips
  'Video clip': 'Videoszene',
  'Video clips': 'Videoszenen',
  'Replay': 'Nochmal',
  'Remove clip': 'Szene entfernen',
  'Video link (library, YouTube or Vimeo)': 'Video-Link (Mediathek, YouTube oder Vimeo)',
  'Title (optional)': 'Titel (optional)',
  'e.g. Reference, our training': 'z. B. Referenz, unser Training',
  'Start': 'Start',
  'End': 'Ende',
  'Add clip': 'Szene hinzufügen',
  'Could not save the clip.': 'Die Szene konnte nicht gespeichert werden.',
  'Enter times as 1:05 or 65.': 'Zeiten als 1:05 oder 65 eingeben.',
  'Only media library, YouTube or Vimeo links are supported': 'Nur Links aus der SETPIECE-Mediathek, von YouTube oder Vimeo sind möglich.',
  'Clip end must be after start': 'Das Ende muss nach dem Start liegen.',
  'At most 5 clips': 'Höchstens 5 Szenen pro Standard.',
  'Show the real scene next to the animation. Players see these clips through their link.': 'Zeig die echte Szene neben der Animation. Spieler sehen die Szenen über ihren Link.',
  'Watch scene': 'Szene ansehen',
};

export function t(key: string): string {
  if (LANG === 'fr') return fr[key] ?? key;
  if (LANG === 'de') return de[key] ?? key;
  return key;
}

/** German regardless of the app language, for surfaces that are German-only (public demo). */
export function tDe(key: string): string {
  return de[key] ?? key;
}
