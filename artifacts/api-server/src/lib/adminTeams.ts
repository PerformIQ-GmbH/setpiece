// Team-Übersicht für Plattform-Admins: wer ist aktiv, wer steckt fest, wer stösst an sein Tariflimit.
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { getTierLimits } from "./entitlements";
import { internalUser } from "./internalAccounts";
import { complimentarySoloEmails, effectivePilotTier, pilotEnabled } from "./pilot";
import { isMissingTable, resolveComplimentaryAccess } from "./teamAccess";

const DAY = 86_400_000;
export const INACTIVE_DAYS = 14;
export const NEAR_LIMIT = 0.8;
export const teamFilters = ["all", "inactive", "limit", "no_set_piece", "internal"] as const;
export type TeamFilter = (typeof teamFilters)[number];

export interface AdminTeam {
  id: string;
  name: string;
  ownerName: string | null;
  ownerEmail: string | null;
  billingTier: string;
  effectiveTier: string;
  createdAt: Date;
  lastActivityAt: Date;
  inactive: boolean;
  nearLimit: boolean;
  internal: boolean;
  usage: { players: Usage; setPieces: Usage; matchdays: Usage; shareLinks: Usage };
}
interface Usage { used: number; max: number }

type Grant = { tier: "solo_coach" | "team"; expiresAt: Date | null };

export function describeTeam(row: Record<string, unknown>, grant: Grant | undefined, now: Date): AdminTeam {
  const billingTier = String(row.tier);
  const ownerEmail = (row.owner_email as string | null) ?? null;
  const pilotExpiresAt = pilotEnabled() && row.pilot_expires_at ? new Date(row.pilot_expires_at as string) : null;
  const freeSolo = billingTier === "free" && ownerEmail !== null && row.owner_verified === true && complimentarySoloEmails().has(ownerEmail.toLowerCase());
  const baseTier = freeSolo ? "solo_coach" : effectivePilotTier(billingTier, pilotExpiresAt, now);
  const { effectiveTier } = resolveComplimentaryAccess(baseTier, grant, now);
  const limits = getTierLimits(effectiveTier);
  const usage = {
    players: { used: Number(row.players), max: limits.maxPlayers },
    setPieces: { used: Number(row.set_pieces), max: limits.maxSetPieces },
    matchdays: { used: Number(row.matchdays), max: limits.maxMatchdays },
    shareLinks: { used: Number(row.share_links), max: limits.maxShareLinks },
  };
  const lastActivityAt = new Date(row.last_activity_at as string);
  return {
    id: String(row.id), name: String(row.name),
    ownerName: (row.owner_name as string | null) || null, ownerEmail,
    billingTier, effectiveTier,
    createdAt: new Date(row.created_at as string), lastActivityAt,
    inactive: now.getTime() - lastActivityAt.getTime() >= INACTIVE_DAYS * DAY,
    nearLimit: Object.values(usage).some(({ used, max }) => used / max >= NEAR_LIMIT),
    internal: row.internal === true,
    usage,
  };
}

/** Interne Teams erscheinen nur im eigenen Filter. */
export function matchesFilter(team: AdminTeam, filter: TeamFilter): boolean {
  if (filter === "internal") return team.internal;
  if (team.internal) return false;
  if (filter === "inactive") return team.inactive;
  if (filter === "limit") return team.nearLimit;
  if (filter === "no_set_piece") return team.usage.setPieces.used === 0;
  return true;
}

export async function loadAdminTeams({ q, filter, offset, pageSize }: { q: string; filter: TeamFilter; offset: number; pageSize: number }, now = new Date()) {
  const [{ rows }, grants] = await Promise.all([
    db.execute(sql`
      SELECT t.id, t.name, t.tier, t.created_at, u.email AS owner_email, u.email_verified AS owner_verified,
        concat_ws(' ', u.first_name, u.last_name) AS owner_name,
        ${internalUser("u")} AS internal, pa.expires_at AS pilot_expires_at,
        COALESCE(p.total, 0) AS players, COALESCE(s.total, 0) AS set_pieces,
        COALESCE(m.total, 0) AS matchdays, COALESCE(l.total, 0) AS share_links,
        GREATEST(t.created_at, p.latest, s.latest, m.latest, l.latest, a.latest, q.latest) AS last_activity_at
      FROM teams t JOIN users u ON u.id = t.owner_id
        LEFT JOIN pilot_access pa ON pa.team_id = t.id
        LEFT JOIN (SELECT team_id, count(*)::int AS total, max(updated_at) AS latest FROM players GROUP BY team_id) p ON p.team_id = t.id
        LEFT JOIN (SELECT team_id, count(*)::int AS total, max(updated_at) AS latest FROM set_pieces GROUP BY team_id) s ON s.team_id = t.id
        LEFT JOIN (SELECT team_id, count(*)::int AS total, max(updated_at) AS latest FROM matchdays GROUP BY team_id) m ON m.team_id = t.id
        LEFT JOIN (SELECT team_id, count(*) FILTER (WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ${now}))::int AS total,
          max(created_at) AS latest FROM share_links GROUP BY team_id) l ON l.team_id = t.id
        LEFT JOIN (SELECT team_id, max(created_at) AS latest FROM audit_events GROUP BY team_id) a ON a.team_id = t.id
        LEFT JOIN (SELECT pl.team_id, max(qa.created_at) AS latest FROM quiz_attempts qa JOIN players pl ON pl.id = qa.player_id GROUP BY pl.team_id) q ON q.team_id = t.id
      ORDER BY last_activity_at DESC, t.id`),
    // Ohne die additive Migration gibt es keinen Gratiszugang; die Übersicht bleibt nutzbar.
    db.execute(sql`SELECT team_id, tier, expires_at FROM complimentary_access`).then((r) => r.rows).catch((error) => {
      if (isMissingTable(error)) return [] as Record<string, unknown>[];
      throw error;
    }),
  ]);
  const grantByTeam = new Map(grants.map((g) => [String(g.team_id), {
    tier: g.tier as Grant["tier"], expiresAt: g.expires_at ? new Date(g.expires_at as string) : null,
  }]));
  // Limits und Tarif entstehen im Code, deshalb wird hier und nicht in SQL gefiltert.
  const needle = q.toLocaleLowerCase("de-CH");
  const found = rows.map((row) => describeTeam(row, grantByTeam.get(String(row.id)), now))
    .filter((team) => !needle || [team.name, team.ownerName, team.ownerEmail].some((value) => value?.toLocaleLowerCase("de-CH").includes(needle)));
  const counts = Object.fromEntries(teamFilters.map((name) => [name, found.filter((team) => matchesFilter(team, name)).length])) as Record<TeamFilter, number>;
  const teams = found.filter((team) => matchesFilter(team, filter));
  return { teams: teams.slice(offset, offset + pageSize), total: teams.length, counts };
}
