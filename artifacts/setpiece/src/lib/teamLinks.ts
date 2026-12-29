import { createInvite, createShareLink, listInvites, listShareLinks } from '@workspace/api-client-react';
import { findSameLink, isLinkValid } from './matchdayPack.ts';

const appUrl = (path: string) => `${window.location.origin}${import.meta.env.BASE_URL}${path}`;

/** Der feste Teamlink für alle freigegebenen Standards. Ein bestehender zählt nicht nochmals zum Planlimit. */
export async function ensureTeamLinkUrl(teamId: string): Promise<string> {
  const link = findSameLink(await listShareLinks(teamId), null) ?? await createShareLink(teamId, {});
  return appUrl(`p/${link.token}`);
}

/** Einladungen haben kein Limit: Ist die Liste nicht abrufbar, schadet eine weitere nicht. */
export async function ensureInviteUrl(teamId: string): Promise<string> {
  const invites = await listInvites(teamId).catch(() => []);
  const usable = invites.find(invite => isLinkValid(invite) && !invite.expiresAt && !invite.maxUses);
  return appUrl(`join/${(usable ?? await createInvite(teamId, {})).token}`);
}
