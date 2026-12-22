import { and, eq, inArray } from "drizzle-orm";
import { db, setPiecesTable, teamsTable } from "@workspace/db";
import { teamAccess } from "./teamAccess";

/**
 * Gratistarif: Quiz für einen Standard. Weitere Quiz, Wechselvorschau und PDF-Export gehören zu Solo Coach.
 * Teams von vor dem Stichtag behalten bis zum Ende des Übergangs alle Funktionen.
 */
export const FREE_TRANSITION = {
  teamsCreatedBefore: new Date("2027-01-01T00:00:00+01:00"),
  endsAt: new Date("2027-02-01T00:00:00+01:00"),
};

export function planFeatures(effectiveTier: string, teamCreatedAt: Date, now = new Date()) {
  const paid = effectiveTier === "solo_coach" || effectiveTier === "team";
  const inTransition = !paid && teamCreatedAt < FREE_TRANSITION.teamsCreatedBefore && now < FREE_TRANSITION.endsAt;
  return { allFeatures: paid || inTransition, transitionEndsAt: inTransition ? FREE_TRANSITION.endsAt : null };
}

/** Der älteste freigegebene Standard. So steht ohne Auswahl des Trainers immer fest, welches Quiz gratis ist. */
export function freeQuizSetPieceId(pieces: Array<{ id: string; createdAt: Date }>): string | null {
  const [oldest] = [...pieces].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  return oldest?.id ?? null;
}

type TeamRow = Pick<typeof teamsTable.$inferSelect, "id" | "tier" | "createdAt">;

/** Tarif, Gratiszugang und freigeschaltete Funktionen eines Teams, wie sie die Oberfläche braucht. */
export async function teamPlan(team: TeamRow) {
  const access = await teamAccess(team.id, team.tier);
  const features = planFeatures(access.effectiveTier, team.createdAt);
  if (features.allFeatures && !features.transitionEndsAt) return { ...access, planFeatures: { ...features, freeQuizSetPieceId: null } };
  const released = await db.select({ id: setPiecesTable.id, createdAt: setPiecesTable.createdAt }).from(setPiecesTable)
    .where(and(eq(setPiecesTable.teamId, team.id), inArray(setPiecesTable.status, ["ready", "active_matchday"])));
  return { ...access, planFeatures: { ...features, freeQuizSetPieceId: freeQuizSetPieceId(released) } };
}

export async function getPlanFeatures(teamId: string) {
  const [team] = await db.select().from(teamsTable).where(eq(teamsTable.id, teamId));
  return team ? (await teamPlan(team)).planFeatures : { allFeatures: false, transitionEndsAt: null, freeQuizSetPieceId: null };
}

export function quizIncluded(features: { allFeatures: boolean; freeQuizSetPieceId: string | null }, setPieceId: string) {
  return features.allFeatures || features.freeQuizSetPieceId === setPieceId;
}
