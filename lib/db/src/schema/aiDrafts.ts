import { index, jsonb, pgTable, primaryKey, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { usersTable } from "./auth";
import { setPiecesTable } from "./setPieces";
import { teamsTable } from "./teams";

export const aiDraftRequestsTable = pgTable("ai_draft_requests", {
  teamId: varchar("team_id").notNull().references(() => teamsTable.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  requestId: uuid("request_id").notNull(),
  action: varchar("action", { length: 10 }).$type<"analyze" | "save" | "variant">().notNull(),
  fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
  status: varchar("status", { length: 10 }).$type<"pending" | "completed" | "failed">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  setPieceId: varchar("set_piece_id").references(() => setPiecesTable.id, { onDelete: "set null" }),
  result: jsonb("result").$type<{ id: string; editorPath: string; variantId?: string }>(),
}, (table) => [
  primaryKey({ name: "ai_draft_requests_pkey", columns: [table.teamId, table.userId, table.requestId, table.action] }),
  index("ai_draft_requests_team_quota_idx").on(table.teamId, table.action, table.createdAt),
]);
