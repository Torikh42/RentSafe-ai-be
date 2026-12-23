import pg from "pg";
import type { Env } from "@/env";

/**
 * Runs a lightweight `SELECT 1` ping against Postgres with a fresh per-request
 * client and closes it before returning. Kept separate from `src/db/index.ts`
 * so existing `mock.module("../src/db", ...)` test mocks stay intact.
 */
export async function pingDatabase(env: Env, timeoutMs = 2_000): Promise<void> {
  const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("No database connection string available.");
  }

  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: timeoutMs,
  });

  try {
    await client.connect();
    await client.query("SELECT 1");
  } finally {
    await client.end().catch(() => {});
  }
}
