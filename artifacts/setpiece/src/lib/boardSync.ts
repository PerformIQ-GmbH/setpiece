import type { BoardData } from '@/components/editor/types';

type StoredBoard = Partial<BoardData> | null | undefined;

/** Speicherstand eines Standards. Er überlebt den Weg aus dem Editor und zurück, nicht aber das Abmelden (session-cleanup). */
export interface BoardSync {
  /** Serverstand, auf dem die Zeichnung aufbaut. Unbekannt, solange ein Speichern läuft. */
  version?: number;
  /** Zeichnungen, die dort stehen können: der letzte bekannte Stand und alles, worauf keine Antwort kam. */
  known: StoredBoard[];
  /** Speichern läuft der Reihe nach, auch wenn der Editor dazwischen neu geöffnet wird. */
  pending: Promise<boolean>;
  /** Zeichnung, die der Server noch nicht bestätigt hat. */
  unsaved?: BoardData;
  /** Im offenen Editor gibt es Striche, die noch in keinem Speichern stecken. */
  changed?: boolean;
  /** Das letzte Speichern ist gescheitert, mit 401 am fehlenden oder falschen Konto. */
  failed?: number | boolean;
}

const boards = new Map<string, BoardSync>();
let owner: string | undefined;

export function boardSync(setPieceId: string): BoardSync {
  let board = boards.get(setPieceId);
  if (!board) boards.set(setPieceId, board = { known: [], pending: Promise.resolve(true) });
  return board;
}

// Gehört nicht zur Zeichnung: die gerade offene Variante, die Resultate der Teamseite und die veröffentlichte Fassung vom Server.
const NOT_DRAWN = ['activeVariantId', 'outcomes', 'publishedContent'];
// Mit Varianten steht hier nur eine Kopie der offenen.
const COPIED = ['annotations', 'entities', 'steps', 'stepPositions', 'entityStepPositions'];

/** Dieselbe Zeichnung? Die Datenbank ordnet Schlüssel um, darum zählt ihre Reihenfolge nicht. */
export function isSameBoard(a: StoredBoard, b: StoredBoard): boolean {
  const text = (board: StoredBoard) => JSON.stringify(
    Object.fromEntries(Object.entries(board ?? {}).filter(([key]) => !NOT_DRAWN.includes(key) && !(board?.variants?.length && COPIED.includes(key)))),
    (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1))) : value,
  );
  return text(a) === text(b);
}

/** Dann darf die App nicht von sich aus neu laden: Die Zeichnung liegt nur im Speicher der Seite. */
export const hasUnsavedBoard = () => [...boards.values()].some(board => board.unsaved || board.changed);

/** Meldet sich in einem anderen Tab jemand anders an, gehen ungespeicherte Zeichnungen nicht auf dieses Konto über. */
export function ownsBoards(userId: string): boolean {
  if (!owner || !hasUnsavedBoard()) owner = userId;
  return owner === userId;
}

const askBeforeClosing = (event: BeforeUnloadEvent) => event.preventDefault();

export function setUnsavedBoard(board: BoardSync, boardData: BoardData | undefined): void {
  board.unsaved = boardData;
  if (boardData) board.changed = false;
  if ([...boards.values()].some(item => item.unsaved)) window.addEventListener('beforeunload', askBeforeClosing);
  else window.removeEventListener('beforeunload', askBeforeClosing);
}

export function clearBoardSync(): void {
  boards.clear();
  owner = undefined;
  globalThis.removeEventListener?.('beforeunload', askBeforeClosing);
}
