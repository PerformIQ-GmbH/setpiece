import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";
import { usersTable } from "./auth";
import { teamsTable } from "./teams";

export const teamMcpConnectionsTable = pgTable("team_mcp_connections", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  teamId: varchar("team_id").notNull().unique().references(() => teamsTable.id, { onDelete: "cascade" }),
});

export const mcpAuthorizationCodesTable = pgTable("mcp_authorization_codes", {
  hash: varchar("hash", { length: 64 }).primaryKey(),
  connectionId: varchar("connection_id").notNull().references(() => teamMcpConnectionsTable.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  clientId: text("client_id").notNull(),
  resource: text("resource").notNull(),
  scopes: text("scopes").array().notNull(),
  redirectUri: text("redirect_uri").notNull(),
  challenge: varchar("challenge", { length: 43 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [index("mcp_authorization_codes_connection_idx").on(table.connectionId)]);

export const mcpGrantsTable = pgTable("mcp_grants", {
  accessHash: varchar("access_hash", { length: 64 }).primaryKey(),
  refreshHash: varchar("refresh_hash", { length: 64 }).notNull().unique(),
  connectionId: varchar("connection_id").notNull().references(() => teamMcpConnectionsTable.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  clientId: text("client_id").notNull(),
  resource: text("resource").notNull(),
  scopes: text("scopes").array().notNull(),
  accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }).notNull(),
  refreshExpiresAt: timestamp("refresh_expires_at", { withTimezone: true }).notNull(),
}, (table) => [index("mcp_grants_connection_idx").on(table.connectionId)]);
