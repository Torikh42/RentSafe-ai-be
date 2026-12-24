import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Env } from "@/env";
import * as schema from "./schema";
import { registerScopedDbClient } from "./scope";

/**
 * Creates a fresh DB connection per-request.
 * Cloudflare Workers is stateless — module-level singletons are unreliable
 * across invocations. HYPERDRIVE is used in production; DATABASE_URL for local dev.
 */
export const getDb = (env: Env) => {
  const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "No database connection string available. Check HYPERDRIVE or DATABASE_URL.",
    );
  }

  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
  });
  registerScopedDbClient(client);
  // pg queues queries until the handshake completes; a failed connect rejects queries instead.
  client.connect().catch(() => {});
  return drizzle(client, { schema });
};

export type Database = ReturnType<typeof getDb>;
export type DbTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];
export type DbClient = Database | DbTransaction;
