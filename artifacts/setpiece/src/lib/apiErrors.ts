import { localText } from './frEditor.ts';

type ApiFailure = { status?: number; data?: { error?: string; limit?: number; entityType?: string } | null } | null | undefined;

/** Server meldet erreichte Plangrenzen mit 403 und {error: 'Plan limit reached', limit, current, entityType}. */
export function planLimitOf(err: unknown): { limit?: number; entityType?: string } | null {
  const e = err as ApiFailure;
  return e?.status === 403 && e.data?.error === 'Plan limit reached'
    ? { limit: e.data.limit, entityType: e.data.entityType }
    : null;
}

const LIMIT_NOUN: Record<string, string> = {
  players: localText('Spieler', 'joueurs'), set_pieces: localText('Standards (archivierte zählen mit)', 'combinaisons (archives comprises)'),
  share_links: localText('Spielerlinks', 'liens joueurs'), matchdays: localText('Spieltage', 'matchs'),
};

/** Server messages are English; coaches get what to do next. */
export function describeError(err: unknown, fallback: string, nextStep = localText('Du kannst später aufräumen oder auf einen grösseren Plan wechseln.', 'Tu peux faire de la place plus tard ou choisir une offre plus grande.')): string {
  const limit = planLimitOf(err);
  if (limit?.entityType === 'teams') return localText('Im Gratistarif ist ein Team dabei. Für ein weiteres wechsle unter «Preise» mit deinem bestehenden Team auf einen bezahlten Tarif.', 'L’offre gratuite comprend une équipe. Pour en ajouter une autre, choisis une offre payante pour ton équipe actuelle dans les tarifs.');
  if (limit) {
    const noun = LIMIT_NOUN[limit.entityType ?? ''];
    return `${noun && limit.limit != null ? localText(`Dein Plan erlaubt höchstens ${limit.limit} ${noun}.`, `Ton offre permet au maximum ${limit.limit} ${noun}.`) : localText('Das Limit deines Plans ist erreicht.', 'La limite de ton offre est atteinte.')} ${nextStep}`;
  }
  if ((err as ApiFailure)?.status === 403 && (err as ApiFailure)?.data?.error === 'Plan feature required') return localText('Diese Funktion gehört zu Solo Coach. Unter «Preise» kannst du wechseln.', 'Cette fonction fait partie de Solo Coach. Tu peux changer d’offre dans les tarifs.');
  if ((err as ApiFailure)?.status === 401) return localText('Du bist abgemeldet. Bitte melde dich neu an.', 'Tu es déconnecté. Reconnecte-toi.');
  return fallback;
}
