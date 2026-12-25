import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
// If nobody listens, Node stops the whole server as soon as the database closes a connection, for example
// during maintenance. The running query still fails; the next one gets a new connection.
pool.on("connect", (client) => {
  client.on("error", (error: Error & { code?: string }) => console.error("Database connection closed:", error.code ?? error.message));
});
pool.on("error", () => {}); // Idle connections report here a second time.
export const db = drizzle(pool, { schema });

export * from "./schema";
