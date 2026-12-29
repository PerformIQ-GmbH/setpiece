import type { OAuthClientInformationFull } from "@modelcontextprotocol/sdk/shared/auth.js";
import { z } from "zod/v4";

export const mcpScopes = ["templates:read", "drafts:write"] as const;

const clientSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9._-]{1,120}$/),
  name: z.string().trim().min(1).max(80),
  redirectUris: z.array(z.string().max(500).url()).min(1).max(8),
  secret: z.string().min(32).max(300).optional(),
}).strict();

export type McpConfig = {
  issuer: URL;
  resource: URL;
  clients: Map<string, OAuthClientInformationFull>;
  allowedOrigins: Set<string>;
};

const claudeCallback = "https://claude.ai/api/mcp/auth_callback";

/** Coaches enter this ID in Claude. Only a client without a secret works, because a secret is never shown. */
export function claudeClientId({ clients }: McpConfig): string | null {
  const client = [...clients.values()].find(({ client_secret, redirect_uris }) => !client_secret && redirect_uris.includes(claudeCallback));
  return client?.client_id ?? null;
}

export function readMcpConfig(env: NodeJS.ProcessEnv = process.env): McpConfig | null {
  if (env.SETPIECE_AI_DRAFTS_ENABLED !== "true" || env.SETPIECE_MCP_ENABLED !== "true") return null;
  try {
    const issuer = new URL(env.SETPIECE_MCP_ORIGIN || `https://${env.APP_DOMAIN || ""}`);
    if (issuer.protocol !== "https:" || issuer.username || issuer.password || issuer.pathname !== "/" || issuer.search || issuer.hash) return null;
    const configured = z.array(clientSchema).min(1).max(12).parse(JSON.parse(env.SETPIECE_MCP_CLIENTS ?? "[]"));
    const clients = new Map<string, OAuthClientInformationFull>();
    const allowedOrigins = new Set([issuer.origin]);
    for (const client of configured) {
      if (clients.has(client.id)) return null;
      for (const uri of client.redirectUris) {
        const redirect = new URL(uri);
        if (redirect.protocol !== "https:" || redirect.username || redirect.password || redirect.hash) return null;
        allowedOrigins.add(redirect.origin);
      }
      clients.set(client.id, {
        client_id: client.id,
        client_name: client.name,
        client_secret: client.secret,
        redirect_uris: client.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: client.secret ? "client_secret_post" : "none",
      });
    }
    return { issuer, resource: new URL("/mcp", issuer), clients, allowedOrigins };
  } catch {
    return null;
  }
}
