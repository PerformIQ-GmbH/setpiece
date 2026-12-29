import { localText } from './frEditor.ts';
import type { SetPiece, ShareLink } from '@workspace/api-client-react';
import { describeError, planLimitOf } from './apiErrors.ts';

/** Am Spieltag steht ein freigegebener Standard auf `active_matchday`. Beides ist für Spieler sichtbar. */
export function isReleased(status: string | null | undefined): boolean {
  return status === 'ready' || status === 'active_matchday';
}

/**
 * Was Spieler von einem Standard sehen, wie `playerContent` auf dem Server: nur der
 * freigegebene Stand, ohne Freigabe `null`. Gedrucktes zeigt dasselbe.
 */
export function releasedContent<R extends { id: string }>(piece: Pick<SetPiece, 'title' | 'status' | 'description' | 'coachingNotes' | 'boardData'>, roles: R[]) {
  const board = (piece.boardData ?? {}) as Record<string, unknown>;
  const published = board.publishedContent as Pick<SetPiece, 'title' | 'description' | 'coachingNotes'> & { boardData: Record<string, unknown>; roles: R[] } | undefined;
  if (!isReleased(piece.status) || (!published && board.schemaVersion === 2)) return null;
  const { title, description, coachingNotes } = published ?? piece;
  return {
    title, description, coachingNotes,
    boardData: published?.boardData ?? board,
    // Gelöschte Rollen kommen aus der Freigabe nicht zurück.
    roles: published ? published.roles.filter(role => roles.some(current => current.id === role.id)) : roles,
  };
}

type LinkState = Pick<ShareLink, 'token' | 'matchdayScope' | 'playerScope' | 'allowedSetPieceIds' | 'expiresAt' | 'revokedAt'>;

export function isLinkValid(link: Pick<LinkState, 'expiresAt' | 'revokedAt'>, now = new Date()): boolean {
  return !link.revokedAt && (!link.expiresAt || new Date(link.expiresAt) > now);
}

export type PrintLink = { token: string; expiresAt: string | null };

/**
 * Link für den gedruckten QR-Code. Ein unbefristeter Teamlink dieses Spieltags
 * wird wiederverwendet, sonst entsteht einer. Gelingt das nicht (Planlimit,
 * Assistenztrainer), dient der am längsten gültige befristete Teamlink.
 */
export async function resolvePrintLink(links: LinkState[], matchdayId: string, create: () => Promise<{ token: string }>, now = new Date()): Promise<PrintLink> {
  const usable = links.filter(l => l.matchdayScope === matchdayId && isLinkValid(l, now) && !l.playerScope?.length && !l.allowedSetPieceIds?.length);
  const permanent = usable.find(l => !l.expiresAt);
  if (permanent) return { token: permanent.token, expiresAt: null };
  try {
    return { token: (await create()).token, expiresAt: null };
  } catch (err) {
    const [longest] = usable.sort((a, b) => new Date(b.expiresAt!).getTime() - new Date(a.expiresAt!).getTime());
    if (longest) return { token: longest.token, expiresAt: longest.expiresAt! };
    throw err;
  }
}

/** Unbefristeter Link dieses Spieltags (`null`: Teamlink für alle Standards) mit denselben Empfängern. Ihn nochmals zeigen spart einen vom Planlimit. */
export function findSameLink<T extends LinkState>(links: T[], matchdayId: string | null, playerScope: string[] = []): T | undefined {
  const key = (ids?: string[] | null) => [...(ids ?? [])].sort().join();
  return links.find(l => (l.matchdayScope || null) === matchdayId && isLinkValid(l) && !l.expiresAt && !l.allowedSetPieceIds?.length && key(l.playerScope) === key(playerScope));
}

/** Links erstellen darf nur der Cheftrainer; der Server entscheidet, wir übersetzen die Antwort. */
export function describeShareError(err: unknown, matchday = true): string {
  if (!planLimitOf(err) && (err as { status?: number } | null)?.status === 403) {
    if (!matchday) return localText('Spielerlinks erstellen darf nur der Cheftrainer.', 'Seul l’entraîneur principal peut créer des liens joueurs.');
    return localText('Spielerlinks erstellen darf nur der Cheftrainer. Lass den Spieltag dort einmal unbefristet für das ganze Team teilen, danach funktioniert der QR-Code auch bei dir.', 'Seul l’entraîneur principal peut créer des liens joueurs. Demande-lui de partager une fois ce match sans limite de durée avec toute l’équipe ; le code QR fonctionnera ensuite aussi chez toi.');
  }
  return describeError(err, localText('Der Spielerlink konnte nicht erstellt werden. Prüfe die Verbindung und versuche es nochmals.', 'Impossible de créer le lien joueur. Vérifie ta connexion et réessaie.'), localText(`Widerrufe ${matchday ? 'beim Teilen' : 'unter «Spieltage»'} einen Link, den du nicht mehr brauchst, oder wechsle unter «Preise» auf einen grösseren Plan.`, `Révoque ${matchday ? 'dans la fenêtre de partage' : 'sous « Matchs »'} un lien dont tu n’as plus besoin ou choisis une offre plus grande dans les tarifs.`));
}
