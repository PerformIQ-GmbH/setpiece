import { useQuery } from '@tanstack/react-query';
import { localText } from '@/lib/frEditor';
import { LANG } from '@/lib/i18n';

export const aiDraftCategories = [
  'offensive_corner_left', 'offensive_corner_right',
  'defensive_corner_left', 'defensive_corner_right',
  'direct_free_kick_left', 'direct_free_kick_central', 'direct_free_kick_right',
  'indirect_free_kick_left', 'indirect_free_kick_wide', 'indirect_free_kick_right',
  'attacking_throw_in', 'defensive_throw_in',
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
    throw new Error(localText('Verbindung unterbrochen. Bitte versuche es erneut.', 'Connexion interrompue. Veuillez réessayer.'));
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null) as { code?: unknown } | null;
    const code = typeof error?.code === 'string' ? error.code : undefined;
    const analysisMessages: Record<string, string> = {
      analysis_invalid: localText('Die KI konnte die Vorlage nicht sicher lesen. Prüfe Standardtyp und Richtung. Bei einem Foto helfen ein schärferes Bild und sichtbare Linien, bei Text genauere Angaben.', 'L’IA n’a pas pu lire le contenu avec certitude. Vérifiez le type et l’orientation. Pour une photo, une image plus nette et des lignes visibles aident ; pour un texte, des indications plus précises.'),
      analysis_pending: localText('Die ursprüngliche Analyse läuft noch. Warte kurz und versuche es erneut.', 'La première analyse est encore en cours. Patientez un instant avant de réessayer.'),
      analysis_retry: localText('Die Analyse wurde beendet. Du kannst sie erneut starten.', 'L’analyse est terminée. Vous pouvez la relancer.'),
    };
    const messages: Record<number, string> = {
      400: localText('Die Vorlage ist ungültig. Prüfe den Standardtyp und das Format.', 'Le contenu n’est pas valide. Vérifiez le type de combinaison et le format.'),
      401: localText('Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.', 'Votre session a expiré. Veuillez vous reconnecter.'),
      403: localText('Deine Team-Berechtigung oder das Tariflimit erlaubt diesen Import derzeit nicht.', 'Vos droits dans l’équipe ou la limite de votre offre ne permettent pas cet import.'),
      404: localText('Der Standard oder der KI-Import ist derzeit nicht verfügbar.', 'La combinaison ou l’import par IA n’est pas disponible pour le moment.'),
      409: localText('Der Import oder Standard wurde zwischenzeitlich geändert. Bitte lade die Seite neu und prüfe den Standard.', 'L’import ou la combinaison a été modifié entre-temps. Rechargez la page et vérifiez la combinaison.'),
      413: localText('Die Vorlage ist zu gross. Lade ein kleineres Bild hoch oder kürze den Text.', 'Le contenu est trop volumineux. Choisissez une image plus petite ou raccourcissez le texte.'),
      422: localText('Die Vorlage konnte nicht übernommen werden. Prüfe die Rollen, Phasen und Pfeile.', 'Le contenu n’a pas pu être importé. Vérifiez les rôles, les phases et les flèches.'),
      429: localText('Die KI-Analysen sind vorübergehend ausgeschöpft.', 'Le quota d’analyses par IA est épuisé pour le moment.'),
      499: localText('Die Analyse wurde abgebrochen. Du kannst sie erneut starten.', 'L’analyse a été interrompue. Vous pouvez la relancer.'),
      503: localText('Der KI-Dienst ist gerade nicht verfügbar. Bitte versuche es erneut.', 'Le service d’IA est indisponible pour le moment. Veuillez réessayer.'),
    };
    throw new AiDraftRequestError(response.status, (code && analysisMessages[code]) || messages[response.status] || localText('Der Import konnte nicht abgeschlossen werden. Bitte versuche es erneut.', 'L’import n’a pas pu être terminé. Veuillez réessayer.'), code);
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
  const result = await request<{ draft: AiDraft }>(teamId, '/analyze', signal, LANG === 'fr' ? { ...data, language: 'fr' } : data);
  return result.draft;
}

export function saveAiDraft(teamId: string, data: DraftRequest, variant?: { setPieceId: string; roleMap: Record<string, string>; expectedVersion?: number }) {
  return request<AiDraftResult>(teamId, variant ? '/variants' : '', undefined, { ...data, ...variant });
}

export async function prepareAiDraftImage(file: File, crop: AiDraftCrop, rotation: number): Promise<AiDraftImage> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error(localText('Bitte wähle ein JPG-, PNG- oder WebP-Bild.', 'Choisissez une image JPG, PNG ou WebP.'));
  }
  if (file.size > 20 * 1024 * 1024) throw new Error(localText('Das ausgewählte Bild ist grösser als 20 MB.', 'L’image choisie dépasse 20 Mo.'));

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(localText('Das Bild konnte nicht geöffnet werden. Bitte wähle eine andere Datei.', 'Impossible d’ouvrir l’image. Choisissez un autre fichier.'));
  });
  try {
    if (bitmap.width * bitmap.height > 40_000_000) throw new Error(localText('Die Auflösung ist zu hoch. Bitte wähle ein kleineres Bild.', 'La résolution est trop élevée. Choisissez une image plus petite.'));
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
    if (!context) throw new Error(localText('Dein Browser kann das Bild nicht vorbereiten.', 'Votre navigateur ne peut pas préparer l’image.'));
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(bitmap, bitmap.width * sourceCrop.left / 100, bitmap.height * sourceCrop.top / 100,
      sourceWidth, sourceHeight, -width / 2, -height / 2, width, height);
    const data = canvas.toDataURL('image/jpeg', 0.84).split(',')[1];
    if (!data || data.length > 1_500_000) throw new Error(localText('Bitte beschneide das Bild oder wähle eine kleinere Datei.', 'Recadrez l’image ou choisissez un fichier plus petit.'));
    return { mimeType: 'image/jpeg', data };
  } finally {
    bitmap.close();
  }
}
