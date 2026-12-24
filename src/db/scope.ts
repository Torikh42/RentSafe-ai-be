import { AsyncLocalStorage } from "node:async_hooks";

export interface ClosableDbClient {
  end: () => Promise<void>;
}

const dbClientScope = new AsyncLocalStorage<ClosableDbClient[]>();

/**
 * Registers a request-scoped DB client so `runWithDbScope` closes it once the
 * request completes. No-op when called outside a scope (e.g. CLI scripts).
 */
export function registerScopedDbClient(client: ClosableDbClient): void {
  dbClientScope.getStore()?.push(client);
}

async function closeClients(clients: ClosableDbClient[]): Promise<void> {
  if (clients.length === 0) return;
  await Promise.allSettled(clients.map((client) => client.end()));
}

/**
 * Runs a request handler inside a DB client scope and closes every client
 * created via `getDb(env)` after completion (via `onClose` / `ctx.waitUntil`
 * when supplied, or awaited directly otherwise).
 */
export async function runWithDbScope<T>(
  fn: () => T | Promise<T>,
  onClose?: (closePromise: Promise<void>) => void,
): Promise<T> {
  const clients: ClosableDbClient[] = [];
  try {
    return await dbClientScope.run(clients, fn);
  } finally {
    const closing = closeClients(clients);
    if (onClose) {
      onClose(closing);
    } else {
      await closing;
    }
  }
}
