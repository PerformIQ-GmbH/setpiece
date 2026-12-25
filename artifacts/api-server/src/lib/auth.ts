import crypto from "crypto";
import { isIP } from "node:net";
import { type Request, type Response } from "express";
import { db, sessionsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { createRateLimiter } from "./rateLimit";

export interface AuthUser {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  profileImageUrl: string | null;
}

export const SESSION_COOKIE = "sid";
export const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;
const SESSION_RENEW_AFTER = 24 * 60 * 60 * 1000;

export interface SessionData {
  user: AuthUser;
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
}

export async function createSession(
  data: SessionData,
  database: Pick<typeof db, "insert"> = db,
): Promise<string> {
  const sid = crypto.randomBytes(32).toString("hex");
  await database.insert(sessionsTable).values({
    sid,
    sess: data as unknown as Record<string, unknown>,
    expire: new Date(Date.now() + SESSION_TTL),
  });
  return sid;
}

export function setSessionCookie(res: Response, sid: string) {
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL,
  });
}

// Using the app keeps a login alive, with at most one write a day. `res` is only
// passed for browser sessions, so a bearer token never becomes a cookie.
export async function getSession(sid: string, res?: Response): Promise<SessionData | null> {
  const [row] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.sid, sid));

  if (!row || row.expire < new Date()) {
    if (row) await deleteSession(sid);
    return null;
  }

  const session = row.sess as unknown as SessionData;
  if (row.expire.getTime() - Date.now() < SESSION_TTL - SESSION_RENEW_AFTER) {
    await updateSession(sid, session);
    if (res) setSessionCookie(res, sid);
  }
  return session;
}

export async function updateSession(
  sid: string,
  data: SessionData,
): Promise<void> {
  await db
    .update(sessionsTable)
    .set({
      sess: data as unknown as Record<string, unknown>,
      expire: new Date(Date.now() + SESSION_TTL),
    })
    .where(eq(sessionsTable.sid, sid));
}

export async function deleteSession(sid: string): Promise<void> {
  await db.delete(sessionsTable).where(eq(sessionsTable.sid, sid));
}

export async function revokeUserSessions(
  userId: string,
  database: Pick<typeof db, "delete"> = db,
): Promise<void> {
  await database.delete(sessionsTable).where(sql`${sessionsTable.sess}->'user'->>'id' = ${userId}`);
}

type AuthAction = "login" | "register" | "forgot_password" | "reset_password" | "resend_verification";
const limitAttempts = createRateLimiter("Too many attempts. Please try again later.");
const AUTH_LIMITS: Record<AuthAction, { ip: number; identity: number }> = {
  login: { ip: 50, identity: 10 },
  register: { ip: 20, identity: 3 },
  forgot_password: { ip: 20, identity: 3 },
  reset_password: { ip: 30, identity: 10 },
  resend_verification: { ip: 20, identity: 3 },
};

export function limitAuthAttempts(req: Request, res: Response, action: AuthAction): boolean {
  const limits = AUTH_LIMITS[action];
  const rawIdentity = action === "reset_password" ? req.body?.token : req.body?.email;
  const identity = typeof rawIdentity === "string" ? rawIdentity.trim().toLowerCase().slice(0, 1024) : "";
  let clientIp = req.ip || req.socket?.remoteAddress || "unknown";
  if (process.env.SETPIECE_GOOGLE_EDGE === "true") {
    const edgeIp = req.headers["x-setpiece-client-ip"];
    if (typeof edgeIp !== "string" || !isIP(edgeIp)) {
      res.status(503).json({ error: "Login temporarily unavailable" });
      return false;
    }
    clientIp = edgeIp;
  }
  const keys = [{ key: `${action}:ip:${clientIp}`, limit: limits.ip }];
  if (identity) {
    keys.push({ key: `${action}:identity:${crypto.createHash("sha256").update(identity).digest("hex")}`, limit: limits.identity });
  }
  return limitAttempts(res, keys);
}

export async function clearSession(
  res: Response,
  sid?: string,
): Promise<void> {
  if (sid) await deleteSession(sid);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

export function getSessionId(req: Request): string | undefined {
  const authHeader = req.headers["authorization"];
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  return req.cookies?.[SESSION_COOKIE];
}
