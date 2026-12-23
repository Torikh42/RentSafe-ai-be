export const READINESS_TIMEOUT_MS = 2_000;

export interface ReadinessResult {
  ok: boolean;
  body: {
    status: "ok" | "unavailable";
    checks: { database: "ok" | "unavailable" };
    durationMs: number;
    timestamp: string;
  };
}

/**
 * Checks database readiness within a strict timeout budget without exposing
 * internal hostnames, database names, or raw driver error messages.
 */
export async function checkReadiness(
  pingFn: () => Promise<void>,
  timeoutMs = READINESS_TIMEOUT_MS,
): Promise<ReadinessResult> {
  const startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const check = pingFn().then(
    () => true,
    () => false,
  );

  let ok = false;
  try {
    ok = await Promise.race([check, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  const state = ok ? "ok" : "unavailable";
  return {
    ok,
    body: {
      status: state,
      checks: { database: state },
      durationMs: Math.max(0, Date.now() - startedAt),
      timestamp: new Date().toISOString(),
    },
  };
}
