export const platformAdminEndpoint = `${import.meta.env.BASE_URL}api/platform-admin`;

type Tiers = { free: number; solo_coach: number; team: number };

export type FunnelPeriod = 'days30' | 'days90' | 'all';
export type FunnelCounts = { registered: number; verified: number; team: number; setPiece: number; link: number; quiz: number };

/** Antwort von GET /api/platform-admin/stats. Bereiche, die der Server nicht berechnen konnte, sind null. */
export interface AdminStats {
  generatedAt: string;
  unavailable: string[];
  users: { total: number; verified: number; new7: number; new30: number } | null;
  /** Ausgeblendete eigene Konten und Testkonten. */
  internalUsers: number | null;
  funnel: Record<FunnelPeriod, FunnelCounts> | null;
  signupsPerWeek: { week: string; count: number }[] | null;
  teams: {
    total: number;
    byBillingTier: Tiers;
    byEffectiveTier: Tiers;
    withActivePilot: number;
    withActiveComplimentary: number;
    withActiveSubscription: number;
    active30: number | null;
  } | null;
  players: number | null;
  setPieces: { total: number; published: number; draft: number; archived: number } | null;
  matchdays: { total: number; new30: number } | null;
  quiz: { completedTotal: number; completed30: number; passed30: number; players30: number } | null;
  pilot: { total: number; redeemed: number; open: number } | null;
  openInvites: number | null;
}

export type TeamFilter = 'all' | 'inactive' | 'limit' | 'no_set_piece' | 'internal';
type Usage = { used: number; max: number };
export interface AdminTeam {
  id: string;
  name: string;
  ownerName: string | null;
  ownerEmail: string | null;
  billingTier: string;
  effectiveTier: string;
  createdAt: string;
  lastActivityAt: string;
  inactive: boolean;
  nearLimit: boolean;
  internal: boolean;
  usage: { players: Usage; setPieces: Usage; matchdays: Usage; shareLinks: Usage };
}
export interface AdminTeams { teams: AdminTeam[]; total: number; counts: Record<TeamFilter, number> }

export interface AccessEvent {
  id: string;
  action: 'grant' | 'revoke';
  tier: string;
  expiresAt: string | null;
  reason: string;
  createdAt: string;
  teamName: string | null;
  adminEmail: string | null;
}

async function get<T>(path: string, failure: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${platformAdminEndpoint}${path}`, { signal, cache: 'no-store' });
  if (response.status === 401 || response.status === 403) throw new Error('Dieser Bereich ist Plattform-Admins vorbehalten.');
  if (!response.ok) throw new Error(failure);
  return await response.json() as T;
}

export const fetchAdminStats = (signal?: AbortSignal) =>
  get<AdminStats>('/stats', 'Die Kennzahlen konnten nicht geladen werden.', signal);

export const fetchAdminTeams = (query: { q: string; filter: TeamFilter; offset: number }, signal?: AbortSignal) =>
  get<AdminTeams>(`/teams?${new URLSearchParams({ q: query.q, filter: query.filter, offset: String(query.offset) })}`, 'Die Teams konnten nicht geladen werden.', signal);

export const fetchAccessEvents = (offset: number, signal?: AbortSignal) =>
  get<{ events: AccessEvent[]; hasMore: boolean }>(`/access-events?offset=${offset}`, 'Das Protokoll konnte nicht geladen werden.', signal);
