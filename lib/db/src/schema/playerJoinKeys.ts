import { pgTable, varchar } from "drizzle-orm/pg-core";
import { playersTable } from "./players";

export const playerJoinKeysTable = pgTable("player_join_keys", {
  playerId: varchar("player_id").primaryKey().references(() => playersTable.id, { onDelete: "cascade" }),
  keyHash: varchar("key_hash", { length: 64 }).notNull().unique(),
});
