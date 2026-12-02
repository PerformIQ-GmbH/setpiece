import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, inArray, lt, or } from "drizzle-orm";
import { db, mcpAuthorizationCodesTable as codes, mcpGrantsTable as grants, membershipsTable, teamMcpConnectionsTable as connections, teamsTable } from "@workspace/db";
import type { Request, Response } from "express";
import { AccessDeniedError, InvalidGrantError, InvalidRequestError, InvalidScopeError, InvalidTargetError, InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { AuthorizationParams, OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { z } from "zod/v4";
import { getSessionId } from "./auth";
import { AiDraftError, assertAiDraftAccess } from "./aiDraftService";
import { type McpConfig, mcpScopes } from "./mcpConfig";

const accessLifetime = 3600;
const refreshLifetime = 30 * 24 * accessLifetime * 1000;
const codeLifetime = 5 * 60 * 1000;
const secretFormat = /^[A-Za-z0-9_-]{43}$/;
const scopeSchema = z.enum(mcpScopes);
const consentSchema = z.object({
  clientId: z.string(), redirectUri: z.string(), codeChallenge: z.string().regex(secretFormat),
  state: z.string().max(1024).optional(), scopes: z.array(scopeSchema).min(1).max(mcpScopes.length),
  expiresAt: z.number(),
});
type Consent = z.infer<typeof consentSchema>;

function randomSecret() {
  return randomBytes(32).toString("base64url");
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function signMcpConsent(consent: Consent, session: string) {
  const payload = Buffer.from(JSON.stringify(consent)).toString("base64url");
  return `${payload}.${createHmac("sha256", session).update(`setpiece:mcp:consent:${payload}`).digest("base64url")}`;
}

export function readMcpConsent(value: string, session: string): Consent | null {
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra !== undefined || !secretFormat.test(signature) || value.length > 5000) return null;
  const expected = createHmac("sha256", session).update(`setpiece:mcp:consent:${payload}`).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "base64url"))) return null;
  try {
    const consent = consentSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    return consent.expiresAt > Date.now() ? consent : null;
  } catch {
    return null;
  }
}

function browserSession(req: Request) {
  return req.headers.authorization ? undefined : getSessionId(req);
}

function html(value: string) {
  return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!));
}

async function mayUseMcp(userId: string, teamId: string) {
  try {
    await assertAiDraftAccess(userId, teamId);
    return true;
  } catch (error) {
    if (error instanceof AiDraftError && [403, 404].includes(error.status)) return false;
    throw error;
  }
}

function redirectResult(res: Response, consent: Consent, params: Record<string, string>) {
  const redirect = new URL(consent.redirectUri);
  redirect.searchParams.delete("state");
  if (consent.state !== undefined) redirect.searchParams.set("state", consent.state);
  for (const [key, value] of Object.entries(params)) redirect.searchParams.set(key, value);
  res.redirect(303, redirect.href);
}

function tokenResponse(access: string, refresh: string, scopes: string[]): OAuthTokens {
  return { access_token: access, token_type: "Bearer", expires_in: accessLifetime, refresh_token: refresh, scope: scopes.join(" ") };
}

export function makeMcpOAuth(config: McpConfig) {
  const { clients, resource } = config;
  const invalidGrant = () => new InvalidGrantError("The grant is invalid, expired or revoked");

  function checkResource(requested?: URL) {
    if (requested && requested.href !== resource.href) throw new InvalidTargetError("Unknown SETPIECE resource");
  }

  function setConsentHeaders(res: Response) {
    res.set({
      "Cache-Control": "no-store", "Referrer-Policy": "same-origin",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; form-action ${[...config.allowedOrigins].join(" ")}; frame-ancestors 'none'; base-uri 'none'`,
    });
  }

  async function authorize(clientId: string, params: AuthorizationParams, res: Response) {
    setConsentHeaders(res);
    checkResource(params.resource);
    const requestedScopes = [...new Set(params.scopes?.filter(Boolean))];
    const parsedScopes = z.array(scopeSchema).safeParse(requestedScopes);
    if (!parsedScopes.success) throw new InvalidScopeError("Unknown SETPIECE permission");
    const parsed = consentSchema.safeParse({
      clientId, redirectUri: params.redirectUri, codeChallenge: params.codeChallenge, state: params.state,
      scopes: parsedScopes.data.length ? parsedScopes.data : [...mcpScopes], expiresAt: Date.now() + codeLifetime,
    });
    if (!parsed.success) throw new InvalidRequestError("Invalid PKCE challenge or authorization parameters");
    const consent = parsed.data;
    const req = res.req;
    const session = browserSession(req);
    if (!session || !req.user) {
      const resume = new URLSearchParams({ client_id: clientId, redirect_uri: consent.redirectUri, response_type: "code",
        code_challenge: consent.codeChallenge, code_challenge_method: "S256", scope: consent.scopes.join(" "), resource: resource.href });
      if (consent.state !== undefined) resume.set("state", consent.state);
      res.redirect(303, `/login?${new URLSearchParams({ returnTo: `/authorize?${resume}` })}`);
      return;
    }
    const candidates = await db.select({ id: teamsTable.id, name: teamsTable.name }).from(connections)
      .innerJoin(teamsTable, eq(connections.teamId, teamsTable.id))
      .innerJoin(membershipsTable, eq(membershipsTable.teamId, teamsTable.id))
      .where(and(eq(membershipsTable.userId, req.user.id), inArray(membershipsTable.role, ["head_coach", "assistant_coach"])))
      .orderBy(teamsTable.name);
    const eligible = await Promise.all(candidates.map(async team => ({ ...team, allowed: await mayUseMcp(req.user!.id, team.id) })));
    const options = eligible.filter(team => team.allowed).map(team => `<option value="${html(team.id)}">${html(team.name)}</option>`).join("");
    const description = [
      consent.scopes.includes("templates:read") ? "Vorlagen aus der SETPIECE-Bibliothek suchen" : "",
      consent.scopes.includes("drafts:write") ? "Private Entwürfe im gewählten Team erstellen" : "",
    ].filter(Boolean).map(line => `<li>${line}</li>`).join("");
    const clientName = html(clients.get(clientId)!.client_name ?? clientId);
    res.type("html").send(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SETPIECE verbinden</title><style>body{background:#0d1412;color:#f4faf6;font:1rem system-ui;margin:0}main{max-width:34rem;margin:8vh auto;padding:1.5rem}select,button{box-sizing:border-box;min-height:44px;padding:.5rem .8rem;margin:.5rem .5rem .5rem 0;font:inherit;border:1px solid #5d7569;border-radius:.5rem}select{display:block;max-width:100%}button[value=allow]{background:#86efac;color:#0d1412}a{color:#86efac}</style></head><body><main><h1>${clientName} mit SETPIECE verbinden</h1><p>Diese Berechtigungen gelten für das ausgewählte Team.</p><ul>${description}</ul><form action="/mcp/consent" method="post"><input type="hidden" name="consent" value="${signMcpConsent(consent, session)}">${options ? `<label for="team">Team</label><select id="team" name="teamId" required><option value="" selected>Team auswählen</option>${options}</select><button name="action" value="allow">Zugriff erlauben</button>` : `<p>Für deine Teams ist derzeit keine Verbindung aktiviert. Der Head Coach kann sie in den SETPIECE-Einstellungen freigeben.</p>`}<button name="action" value="deny" formnovalidate>Abbrechen</button></form></main></body></html>`);
  }

  async function finishConsent(req: Request, res: Response) {
    setConsentHeaders(res);
    const session = browserSession(req);
    if (!session || !req.user || req.get("Origin") !== config.issuer.origin) {
      res.status(403).send("Bitte öffne SETPIECE erneut aus deiner KI-App.");
      return;
    }
    const parsed = z.object({ consent: z.string().max(5000), action: z.enum(["allow", "deny"]), teamId: z.string().max(100).optional() }).safeParse(req.body);
    const consent = parsed.success ? readMcpConsent(parsed.data.consent, session) : null;
    if (!parsed.success || !consent || !clients.get(consent.clientId)?.redirect_uris.includes(consent.redirectUri)) {
      res.status(400).send("Die Verbindungsanfrage ist abgelaufen oder ungültig.");
      return;
    }
    const { action, teamId } = parsed.data;
    const [connection] = teamId && action === "allow"
      ? await db.select().from(connections).where(eq(connections.teamId, teamId)) : [];
    if (!connection || !(await mayUseMcp(req.user.id, connection.teamId))) {
      redirectResult(res, consent, { error: "access_denied" });
      return;
    }
    const code = randomSecret();
    await db.transaction(async tx => {
      await tx.delete(codes).where(and(eq(codes.connectionId, connection.id), lt(codes.expiresAt, new Date())));
      await tx.delete(grants).where(and(eq(grants.connectionId, connection.id), lt(grants.refreshExpiresAt, new Date())));
      await tx.insert(codes).values({
        hash: hash(code), connectionId: connection.id, userId: req.user!.id, resource: resource.href,
        clientId: consent.clientId, scopes: consent.scopes, redirectUri: consent.redirectUri,
        challenge: consent.codeChallenge, expiresAt: new Date(Date.now() + codeLifetime),
      });
    });
    redirectResult(res, consent, { code });
  }

  const provider: OAuthServerProvider = {
    clientsStore: { getClient: async clientId => clients.get(clientId) },
    authorize: (client, params, res) => authorize(client.client_id, params, res),
    async challengeForAuthorizationCode(client, code) {
      if (!secretFormat.test(code)) throw invalidGrant();
      const [row] = await db.select({ challenge: codes.challenge }).from(codes)
        .where(and(eq(codes.hash, hash(code)), eq(codes.clientId, client.client_id), gt(codes.expiresAt, new Date())));
      if (!row) throw invalidGrant();
      return row.challenge;
    },
    async exchangeAuthorizationCode(client, code, _verifier, redirectUri, requestedResource) {
      checkResource(requestedResource);
      if (!redirectUri || !client.redirect_uris.includes(redirectUri)) throw invalidGrant();
      const condition = and(eq(codes.hash, hash(code)), eq(codes.clientId, client.client_id), eq(codes.redirectUri, redirectUri),
        eq(codes.resource, resource.href), gt(codes.expiresAt, new Date()));
      const [match] = await db.select({ teamId: connections.teamId, userId: codes.userId }).from(codes)
        .innerJoin(connections, eq(codes.connectionId, connections.id)).where(condition);
      if (!match || !(await mayUseMcp(match.userId, match.teamId))) throw invalidGrant();
      const access = randomSecret();
      const refresh = randomSecret();
      return await db.transaction(async tx => {
        const [row] = await tx.delete(codes).where(condition).returning();
        if (!row) throw invalidGrant();
        await tx.insert(grants).values({ accessHash: hash(access), refreshHash: hash(refresh), connectionId: row.connectionId,
          userId: row.userId, clientId: row.clientId, resource: row.resource, scopes: row.scopes,
          accessExpiresAt: new Date(Date.now() + accessLifetime * 1000), refreshExpiresAt: new Date(Date.now() + refreshLifetime) });
        return tokenResponse(access, refresh, row.scopes);
      });
    },
    async exchangeRefreshToken(client, refresh, requestedScopes, requestedResource) {
      checkResource(requestedResource);
      if (!secretFormat.test(refresh)) throw invalidGrant();
      const condition = and(eq(grants.refreshHash, hash(refresh)), eq(grants.clientId, client.client_id),
        eq(grants.resource, resource.href), gt(grants.refreshExpiresAt, new Date()));
      const [match] = await db.select({ teamId: connections.teamId, userId: grants.userId, scopes: grants.scopes }).from(grants)
        .innerJoin(connections, eq(grants.connectionId, connections.id)).where(condition);
      if (!match || !(await mayUseMcp(match.userId, match.teamId))) throw invalidGrant();
      const scopes = requestedScopes ? [...new Set(requestedScopes)] : match.scopes;
      if (!scopes.length || scopes.some(scope => !match.scopes.includes(scope))) throw new InvalidScopeError("Scope exceeds the grant");
      const access = randomSecret();
      const newRefresh = randomSecret();
      const [updated] = await db.update(grants).set({ accessHash: hash(access), refreshHash: hash(newRefresh),
        scopes, accessExpiresAt: new Date(Date.now() + accessLifetime * 1000) }).where(condition).returning({ scopes: grants.scopes });
      if (!updated) throw invalidGrant();
      return tokenResponse(access, newRefresh, updated.scopes);
    },
    async verifyAccessToken(token) {
      const invalid = () => new InvalidTokenError("The SETPIECE connection is invalid, expired or revoked");
      if (!secretFormat.test(token)) throw invalid();
      const [match] = await db.select({ teamId: connections.teamId, userId: grants.userId, clientId: grants.clientId,
        scopes: grants.scopes, expiresAt: grants.accessExpiresAt }).from(grants)
        .innerJoin(connections, eq(grants.connectionId, connections.id))
        .where(and(eq(grants.accessHash, hash(token)), eq(grants.resource, resource.href), gt(grants.accessExpiresAt, new Date())));
      if (!match || !clients.has(match.clientId) || !(await mayUseMcp(match.userId, match.teamId))) throw invalid();
      return { token, clientId: match.clientId, scopes: match.scopes, resource, expiresAt: Math.floor(match.expiresAt.getTime() / 1000),
        extra: { userId: match.userId, teamId: match.teamId } };
    },
    async revokeToken(client, request) {
      if (!secretFormat.test(request.token)) return;
      const digest = hash(request.token);
      await db.delete(grants).where(and(eq(grants.clientId, client.client_id), or(eq(grants.accessHash, digest), eq(grants.refreshHash, digest))));
    },
  };

  return { provider, finishConsent };
}
