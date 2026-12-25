type ApiFailure = { status?: number; data?: { error?: string; limit?: number; entityType?: string } | null } | null | undefined;

/** Server meldet erreichte Plangrenzen mit 403 und {error: 'Plan limit reached', limit, current, entityType}. */
export function planLimitOf(err: unknown): { limit?: number; entityType?: string } | null {
  const e = err as ApiFailure;
  return e?.status === 403 && e.data?.error === 'Plan limit reached'
    ? { limit: e.data.limit, entityType: e.data.entityType }
    : null;
}

const LIMIT_NOUN: Record<string, string> = { players: 'Spieler', set_pieces: 'Standards (archivierte zählen mit)', share_links: 'Spielerlinks', matchdays: 'Spieltage' };

/** Server messages are English; coaches get what to do next. */
export function describeError(err: unknown, fallback: string, nextStep = 'Du kannst später aufräumen oder auf einen grösseren Plan wechseln.'): string {
  const limit = planLimitOf(err);
  if (limit?.entityType === 'teams') return 'Im Gratistarif ist ein Team dabei. Für ein weiteres wechsle unter «Preise» mit deinem bestehenden Team auf einen bezahlten Tarif.';
  if (limit) {
    const noun = LIMIT_NOUN[limit.entityType ?? ''];
    return `${noun && limit.limit != null ? `Dein Plan erlaubt höchstens ${limit.limit} ${noun}.` : 'Das Limit deines Plans ist erreicht.'} ${nextStep}`;
  }
  if ((err as ApiFailure)?.status === 403 && (err as ApiFailure)?.data?.error === 'Plan feature required') return 'Diese Funktion gehört zu Solo Coach. Unter «Preise» kannst du wechseln.';
  if ((err as ApiFailure)?.status === 401) return 'Du bist abgemeldet. Bitte melde dich neu an.';
  return fallback;
}
