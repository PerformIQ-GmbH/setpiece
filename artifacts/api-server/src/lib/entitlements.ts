import { and, count, eq, gt, isNull, or } from "drizzle-orm";
import { db, teamsTable, playersTable, setPiecesTable, matchdaysTable, shareLinksTable } from "@workspace/db";
import type { Response } from "express";
import { teamAccess } from "./teamAccess";

export interface TierLimits {
  maxPlayers: number;
  maxSetPieces: number;
  maxMatchdays: number;
  maxShareLinks: number;
}

// Einzige Quelle für die Limits: Die Preisseite bezieht ihre Zahlen von hier (routes/pricing).
// Geprüft wird nur beim Anlegen. Teams über dem Limit behalten alles, was sie schon haben.
const TIER_LIMITS: Record<string, TierLimits> = {
  free: {
    maxPlayers: 15,
    maxSetPieces: 3,
    maxMatchdays: 2,
    maxShareLinks: 3,
  },
  solo_coach: {
    maxPlayers: 30,
    maxSetPieces: 20,
    maxMatchdays: 20,
    maxShareLinks: 20,
  },
  team: {
    maxPlayers: 100,
    maxSetPieces: 100,
    maxMatchdays: 100,
    maxShareLinks: 100,
  },
};

export function getTierLimits(tier: string): TierLimits {
  return TIER_LIMITS[tier] || TIER_LIMITS.free;
}

type EntityType = "players" | "set_pieces" | "matchdays" | "share_links";
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function getEntityCount(tx: Transaction, entityType: EntityType, teamId: string): Promise<number> {
  const table = {
    players: playersTable,
    set_pieces: setPiecesTable,
    matchdays: matchdaysTable,
    share_links: shareLinksTable,
  }[entityType];

  const inTeam = eq((table as typeof playersTable).teamId, teamId);
  // Widerrufene und abgelaufene Links öffnen nichts mehr und belegen keinen Platz.
  const [result] = await tx
    .select({ value: count() })
    .from(table)
    .where(entityType === "share_links"
      ? and(inTeam, isNull(shareLinksTable.revokedAt), or(isNull(shareLinksTable.expiresAt), gt(shareLinksTable.expiresAt, new Date())))
      : inTeam);

  return result?.value ?? 0;
}

function getLimitForEntity(limits: TierLimits, entityType: EntityType): number {
  const map: Record<EntityType, keyof TierLimits> = {
    players: "maxPlayers",
    set_pieces: "maxSetPieces",
    matchdays: "maxMatchdays",
    share_links: "maxShareLinks",
  };
  return limits[map[entityType]];
}

/**
 * Creates an entry while the plan has room, otherwise answers the request itself and returns null.
 * The team row stays locked from counting to saving, so simultaneous requests cannot pass the limit together.
 * `create` may only use `tx`, never the shared pool.
 */
export async function createWithinPlan<T>(
  teamId: string,
  entityType: EntityType,
  res: Response,
  create: (tx: Transaction) => Promise<T>,
): Promise<T | null> {
  // The plan is read through the shared pool, so resolve it before reserving a transaction connection.
  const [team] = await db
    .select({ tier: teamsTable.tier })
    .from(teamsTable)
    .where(eq(teamsTable.id, teamId));

  if (!team) {
    res.status(404).json({ error: "Team not found" });
    return null;
  }

  const { effectiveTier } = await teamAccess(teamId, team.tier);
  const limit = getLimitForEntity(getTierLimits(effectiveTier), entityType);
  const result = await db.transaction(async (tx) => {
    await tx.select({ id: teamsTable.id }).from(teamsTable).where(eq(teamsTable.id, teamId)).for("no key update");
    const current = await getEntityCount(tx, entityType, teamId);
    return current >= limit ? { current } : { entry: await create(tx) };
  });
  if (result.current !== undefined) {
    res.status(403).json({ error: "Plan limit reached", limit, current: result.current, tier: effectiveTier, entityType });
    return null;
  }
  return result.entry;
}
