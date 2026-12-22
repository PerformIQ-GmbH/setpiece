import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { getTierLimits } from "../lib/entitlements";

const router: IRouter = Router();
const free = getTierLimits("free");
const solo = getTierLimits("solo_coach");
const team = getTierLimits("team");

router.get("/pricing", async (_req, res): Promise<void> => {
  let soloPriceId: string | null = null;
  let teamPriceId: string | null = null;

  if (process.env.SETPIECE_PILOT_ENABLED !== "true") try {
    const result = await db.execute(sql`
      SELECT pr.id as price_id, p.metadata
      FROM stripe.prices pr
      JOIN stripe.products p ON pr.product = p.id
      WHERE p.active = true AND pr.active = true
      AND pr.recurring IS NOT NULL
      ORDER BY pr.unit_amount ASC
    `);

    for (const row of result.rows) {
      if (typeof row.price_id !== 'string') continue;
      const metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata;
      if (metadata && typeof metadata === 'object' && 'tierId' in metadata) {
        if (metadata.tierId === 'solo_coach') soloPriceId = row.price_id;
        if (metadata.tierId === 'team') teamPriceId = row.price_id;
      }
    }
  } catch {
    // Stripe tables may not exist yet
  }

  res.json({
    tiers: [
      {
        id: "free",
        name: "Free",
        price: 0,
        currency: "CHF",
        interval: "month",
        stripePriceId: null,
        features: [
          "1 team",
          `Up to ${free.maxPlayers} players`,
          `${free.maxSetPieces} set pieces`,
          `${free.maxMatchdays} matchdays`,
          "Basic templates",
          `QR sharing (${free.maxShareLinks} links)`,
          "Quiz for 1 set piece",
          "Readiness dashboard",
        ],
        limits: free,
        highlighted: false,
        cta: "Get Started",
      },
      {
        id: "solo_coach",
        name: "Solo Coach",
        price: 8,
        currency: "CHF",
        interval: "month",
        stripePriceId: soloPriceId,
        features: [
          "1 team",
          `Up to ${solo.maxPlayers} players`,
          `${solo.maxSetPieces} set pieces`,
          `${solo.maxMatchdays} matchdays`,
          "All templates",
          `QR sharing (${solo.maxShareLinks} links)`,
          "Quiz for all set pieces",
          "Readiness dashboard",
          "Ghost mode",
          "PDF export",
          "Matchday management",
          "Priority support",
        ],
        limits: solo,
        highlighted: true,
        cta: "Upgrade",
      },
      {
        id: "team",
        name: "Team",
        price: 19,
        currency: "CHF",
        interval: "month",
        stripePriceId: teamPriceId,
        features: [
          "Multiple teams",
          `Up to ${team.maxPlayers} players`,
          `${team.maxSetPieces} set pieces`,
          `${team.maxMatchdays} matchdays`,
          "All templates",
          `QR sharing (${team.maxShareLinks} links)`,
          "Quiz for all set pieces",
          "Readiness dashboard",
          "Ghost mode",
          "PDF export",
          "Matchday management",
          "Assistant coach access",
          "Team branding",
          "Priority support",
          "Audit trail",
        ],
        limits: team,
        highlighted: false,
        cta: "Upgrade",
      },
    ],
  });
});

export default router;
