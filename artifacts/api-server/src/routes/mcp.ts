import express, { Router, type ErrorRequestHandler, type IRouter, type Request } from "express";
import cors from "cors";
import { and, asc, eq, ilike, isNotNull, or } from "drizzle-orm";
import { db, setPieceCategoryEnum, setPieceTemplatesTable, teamMcpConnectionsTable } from "@workspace/db";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { z } from "zod/v4";
import { AiDraftError, assertAiDraftAccess, createAiDraftFromText, saveAiDraft } from "../lib/aiDraftService";
import { aiDraftSchema, draftCategorySchema, fullPitchGuide, halfPitchGuide } from "../lib/aiDraftModel";
import { claudeClientId, mcpScopes, readMcpConfig } from "../lib/mcpConfig";
import { makeMcpOAuth } from "../lib/mcpOAuth";
import { clientIp } from "../lib/auth";
import { requireHeadCoachAccess, requireTeamMembership } from "../lib/authorization";
import { authMiddleware } from "../middlewares/authMiddleware";

const config = readMcpConfig();
const connections = teamMcpConnectionsTable;
export const mcpSettingsRouter: IRouter = Router();

mcpSettingsRouter.get("/teams/:teamId/mcp", async (req, res) => {
  const membership = await requireTeamMembership(req, res, ["head_coach", "assistant_coach"]);
  if (!membership) return;
  const { teamId, role } = membership;
  if (!config) {
    res.json({ available: false, enabled: false, canManage: false, endpoint: null, clientId: null });
    return;
  }
  const [connection] = await db.select({ id: connections.id }).from(connections).where(eq(connections.teamId, teamId));
  let available = true;
  try {
    await assertAiDraftAccess(req.user!.id, teamId);
  } catch (error) {
    if (!(error instanceof AiDraftError) || ![403, 404].includes(error.status)) throw error;
    available = false;
  }
  res.json({ available, enabled: Boolean(connection), canManage: role === "head_coach",
    endpoint: available && connection ? config.resource.href : null,
    clientId: available && connection ? claudeClientId(config) : null });
});

mcpSettingsRouter.put("/teams/:teamId/mcp", async (req, res) => {
  if (!config) { res.sendStatus(404); return; }
  if (req.get("Origin") !== config.issuer.origin) { res.sendStatus(403); return; }
  const teamId = await requireHeadCoachAccess(req, res);
  if (!teamId) return;
  const body = z.object({ enabled: z.boolean() }).strict().safeParse(req.body);
  if (!body.success) { res.sendStatus(400); return; }
  if (!body.data.enabled) {
    await db.delete(connections).where(eq(connections.teamId, teamId));
    res.json({ enabled: false });
    return;
  }
  try {
    await assertAiDraftAccess(req.user!.id, teamId);
  } catch (error) {
    if (!(error instanceof AiDraftError)) throw error;
    res.status(error.status).json({ error: error.code });
    return;
  }
  await db.insert(connections).values({ teamId }).onConflictDoNothing();
  res.json({ enabled: true });
});

const handleRouteError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) { next(error); return; }
  if (error?.status === 413 || error?.status === 400) {
    res.status(error.status).json({ error: "Invalid request body" });
    return;
  }
  req.log?.error("SETPIECE MCP request could not be completed");
  res.status(500).json({ error: "SETPIECE MCP request could not be completed" });
};
mcpSettingsRouter.use(handleRouteError);

const inputSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("structured"), requestId: z.uuid(), draft: aiDraftSchema }).strict(),
  z.object({ source: z.literal("text"), requestId: z.uuid(), category: draftCategorySchema,
    direction: z.enum(["up", "down"]), language: z.enum(["de", "fr"]).optional(), text: z.string().trim().min(1).max(6000), notes: z.string().trim().max(1000).optional() }).strict(),
]);

function toolResult(data: Record<string, unknown>) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
}

export function makeMcpRouter(): IRouter {
  const router: IRouter = Router();
  if (!config) return router;
  const { issuer, resource, allowedOrigins } = config;
  const { provider, finishConsent } = makeMcpOAuth(config);
  const mustUseBearer = requireBearerAuth({ verifier: provider, expectedResource: resource,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource) });

  router.use("/authorize", authMiddleware);
  router.post("/mcp/consent", express.urlencoded({ extended: false, limit: "10kb" }), authMiddleware, finishConsent);
  const proxyRateLimit = { keyGenerator: (req: Request) => clientIp(req) ?? "unknown" };
  router.use(mcpAuthRouter({ provider, issuerUrl: issuer, resourceServerUrl: resource, scopesSupported: [...mcpScopes],
    resourceName: "SETPIECE Team", authorizationOptions: { rateLimit: proxyRateLimit }, tokenOptions: { rateLimit: proxyRateLimit },
    revocationOptions: { rateLimit: proxyRateLimit } }));

  router.use("/mcp", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("Origin");
    if (origin && !allowedOrigins.has(origin)) { res.sendStatus(403); return; }
    next();
  }, cors({ exposedHeaders: ["WWW-Authenticate"] }));

  router.post("/mcp", mustUseBearer, express.json({ limit: "96kb" }), async (req, res) => {
    const auth = req.auth!;
    const server = new McpServer({ name: "SETPIECE Team", version: "1.0.0" }, {
      instructions: "Find curated football set-piece templates and create private editable drafts of corners, free kicks and throw-ins in the connected SETPIECE team. For a retry use the same requestId. Open editorUrl in SETPIECE to review the draft.",
    });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });

    async function assertPermission(scope: typeof mcpScopes[number]) {
      let fresh;
      try { fresh = await provider.verifyAccessToken(auth.token); }
      catch { throw new AiDraftError(401, "mcp_connection_unavailable", "The SETPIECE connection is no longer available."); }
      if (!fresh.scopes.includes(scope)) throw new AiDraftError(403, "mcp_scope_required", "This connection lacks the required permission.");
      return fresh.extra as { userId: string; teamId: string };
    }

    function toolError(error: unknown) {
      if (error instanceof AiDraftError) return { isError: true, ...toolResult({ error: error.code, message: error.message }) };
      req.log?.error("SETPIECE MCP tool failed");
      return { isError: true, ...toolResult({ error: "mcp_tool_failed", message: "SETPIECE could not complete this request. Retry using the same requestId." }) };
    }

    server.registerTool("list_templates", {
      title: "Find SETPIECE templates",
      description: "Search the curated set-piece library by title, description or category.",
      inputSchema: { query: z.string().trim().max(120).optional(), category: z.enum(setPieceCategoryEnum.enumValues).optional(),
        limit: z.number().int().min(1).max(20).optional() },
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { securitySchemes: [{ type: "oauth2", scopes: ["templates:read"] }] },
    }, async ({ query, category, limit }) => {
      try {
        await assertPermission("templates:read");
        const textQuery = query ? `%${query.replace(/[\\%_]/g, "\\$&")}%` : undefined;
        const templates = await db.select({ slug: setPieceTemplatesTable.slug, title: setPieceTemplatesTable.title,
          category: setPieceTemplatesTable.category, description: setPieceTemplatesTable.description,
          coachingNote: setPieceTemplatesTable.coachingNote, roles: setPieceTemplatesTable.defaultRoles }).from(setPieceTemplatesTable)
          .where(and(isNotNull(setPieceTemplatesTable.slug), category ? eq(setPieceTemplatesTable.category, category) : undefined,
            textQuery ? or(ilike(setPieceTemplatesTable.title, textQuery), ilike(setPieceTemplatesTable.description, textQuery)) : undefined))
          .orderBy(asc(setPieceTemplatesTable.title), asc(setPieceTemplatesTable.slug)).limit(limit ?? 10);
        return toolResult({ templates });
      } catch (error) { return toolError(error); }
    });

    server.registerTool("create_set_piece_draft", {
      title: "Create private SETPIECE draft",
      description: `Create a private editable corner, free kick or throw-in. Send structured coordinates from 0 to 1 with a top-left origin, or a textual description. If the coach shares a sketch, place every item relative to the drawn pitch lines, not the paper. Corners and free kicks, relevant goal at the top: ${halfPitchGuide} Throw-ins, the coach's team attacks towards the top: ${fullPitchGuide} Reuse the same UUID requestId when retrying. Returns an editor link.`,
      inputSchema: { input: inputSchema },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { securitySchemes: [{ type: "oauth2", scopes: ["drafts:write"] }] },
    }, async ({ input }, extra) => {
      try {
        const { userId, teamId } = await assertPermission("drafts:write");
        const { source, ...data } = input;
        const result = source === "structured"
          ? await saveAiDraft(userId, teamId, data)
          : await createAiDraftFromText(userId, teamId, data, extra.signal, async () => { await assertPermission("drafts:write"); });
        return toolResult({ id: result.id, editorUrl: new URL(result.editorPath, issuer).href });
      } catch (error) { return toolError(error); }
    });

    res.on("close", () => { void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  router.all("/mcp", mustUseBearer, (_req, res) => {
    res.set("Allow", "POST").status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
  });
  router.use(handleRouteError);
  return router;
}
