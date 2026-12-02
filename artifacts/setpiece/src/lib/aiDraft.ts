import { useQuery } from '@tanstack/react-query';

export const aiDraftCategories = [
  'offensive_corner_left', 'offensive_corner_right',
  'defensive_corner_left', 'defensive_corner_right',
] as const;

export type AiDraftCategory = typeof aiDraftCategories[number];
type Direction = 'up' | 'down';
export type AiDraftPoint = { x: number; y: number };
export type AiDraftArrow = {
  id: string; kind: 'pass' | 'run'; from: AiDraftPoint; to: AiDraftPoint; roleId?: string;
};

export interface AiDraft {
  title: string;
  category: AiDraftCategory;
  description: string;
  roles: { id: string; name: string; position: AiDraftPoint; task: string }[];
  ball: AiDraftPoint;
  opponents: { id: string; position: AiDraftPoint }[];
  steps: { label: string; arrows: AiDraftArrow[]; positions?: Record<string, AiDraftPoint> }[];
  uncertainties: { id: string; message: string; stepIndex: number; arrowId?: string }[];
  suggestions: { id: string; title: string; detail: string }[];
}

export interface AiDraftStatus {
  enabled: boolean;
  photoEnabled: boolean;
  textEnabled: boolean;
  freeTextEnabled?: boolean;
  remaining: number;
  limit: number;
}

export type AiDraftImage = { mimeType: 'image/jpeg'; data: string };
type DraftRequest = { requestId: string; draft: AiDraft; acceptedSuggestionIds: string[] };
export type AiDraftResult = { id: string; editorPath: string; variantId?: string };
export type AiDraftCrop = { left: number; right: number; top: number; bottom: number };

export class AiDraftRequestError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
  }
}

async function request<T>(teamId: string, path: string, signal?: AbortSignal, data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.BASE_URL}api/teams/${encodeURIComponent(teamId)}/ai-drafts${path}`, {
      signal,
      cache: 'no-store',
      ...(data ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      } : {}),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('Verbindung unterbrochen. Bitte versuche es erneut.');
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null) as { code?: unknown } | null;
    const code = typeof error?.code === 'string' ? error.code : undefined;
    const analysisMessages: Record<string, string> = {
      analysis_pending: 'Die ursprüngliche Analyse läuft noch. Warte kurz und versuche es erneut.',
      analysis_retry: 'Die Analyse wurde beendet. Du kannst sie erneut starten.',
    };
    const messages: Record<number, string> = {
      400: 'Die Vorlage ist ungültig. Prüfe den Standardtyp und das Format.',
      401: 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.',
      403: 'Deine Team-Berechtigung oder das Tariflimit erlaubt diesen Import derzeit nicht.',
      404: 'Der Standard oder der KI-Import ist derzeit nicht verfügbar.',
      409: 'Der Import oder Standard wurde zwischenzeitlich geändert. Bitte lade die Seite neu und prüfe den Standard.',
      413: 'Die Vorlage ist zu gross. Lade ein kleineres Bild hoch oder kürze den Text.',
      422: 'Die Vorlage konnte nicht übernommen werden. Prüfe die Rollen, Phasen und Pfeile.',
      429: 'Die KI-Analysen sind vorübergehend ausgeschöpft.',
      499: 'Die Analyse wurde abgebrochen. Du kannst sie erneut starten.',
      503: 'Der KI-Dienst ist gerade nicht verfügbar. Bitte versuche es erneut.',
    };
    throw new AiDraftRequestError(response.status, (code && analysisMessages[code]) || messages[response.status] || 'Der Import konnte nicht abgeschlossen werden. Bitte versuche es erneut.', code);
  }
  return await response.json() as T;
}

export function useAiDraftStatus(teamId: string) {
  return useQuery({
    queryKey: ['ai-draft-status', teamId],
    queryFn: ({ signal }) => request<AiDraftStatus>(teamId, '/status', signal),
    enabled: Boolean(teamId),
    retry: false,
    staleTime: 30_000,
  });
}

export async function analyzeAiDraft(teamId: string, data: {
  requestId: string;
  category: AiDraftCategory;
  direction: Direction;
  notes?: string;
  image?: AiDraftImage;
  text?: string;
}, signal: AbortSignal): Promise<AiDraft> {
  const result = await request<{ draft: AiDraft }>(teamId, '/analyze', signal, data);
  return result.draft;
}

export function saveAiDraft(teamId: string, data: DraftRequest, variant?: { setPieceId: string; roleMap: Record<string, string>; expectedVersion?: number }) {
  return request<AiDraftResult>(teamId, variant ? '/variants' : '', undefined, { ...data, ...variant });
}

export async function prepareAiDraftImage(file: File, crop: AiDraftCrop, rotation: number): Promise<AiDraftImage> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Bitte wähle ein JPG-, PNG- oder WebP-Bild.');
  }
  if (file.size > 20 * 1024 * 1024) throw new Error('Das ausgewählte Bild ist grösser als 20 MB.');

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Das Bild konnte nicht geöffnet werden. Bitte wähle eine andere Datei.');
  });
  try {
    if (bitmap.width * bitmap.height > 40_000_000) throw new Error('Die Auflösung ist zu hoch. Bitte wähle ein kleineres Bild.');
    // The controls describe the visible edges, so map them back to the source bitmap.
    const sourceCrop = [crop,
      { left: crop.top, right: crop.bottom, top: crop.right, bottom: crop.left },
      { left: crop.right, right: crop.left, top: crop.bottom, bottom: crop.top },
      { left: crop.bottom, right: crop.top, top: crop.left, bottom: crop.right },
    ][rotation / 90];
    const sourceWidth = bitmap.width * (100 - sourceCrop.left - sourceCrop.right) / 100;
    const sourceHeight = bitmap.height * (100 - sourceCrop.top - sourceCrop.bottom) / 100;
    const scale = Math.min(1, 1536 / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const swapped = rotation % 180 !== 0;
    const canvas = document.createElement('canvas');
    canvas.width = swapped ? height : width;
    canvas.height = swapped ? width : height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Dein Browser kann das Bild nicht vorbereiten.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(bitmap, bitmap.width * sourceCrop.left / 100, bitmap.height * sourceCrop.top / 100,
      sourceWidth, sourceHeight, -width / 2, -height / 2, width, height);
    const data = canvas.toDataURL('image/jpeg', 0.84).split(',')[1];
    if (!data || data.length > 1_500_000) throw new Error('Bitte beschneide das Bild oder wähle eine kleinere Datei.');
    return { mimeType: 'image/jpeg', data };
  } finally {
    bitmap.close();
  }
}
