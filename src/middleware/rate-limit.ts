import { createMiddleware } from "hono/factory";
import type { AppEnv } from "@/factory";

export interface RateLimitRule {
  name: string;
  prefixes: string[];
  methods?: string[];
  windowMs: number;
  max: number;
}

export interface RateLimiterOptions {
  rules: RateLimitRule[];
  skipPrefixes?: string[];
  maxEntries?: number;
  now?: () => number;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_SKIP_PREFIXES = [
  "/health",
  "/api/auth/",
  "/doc",
  "/reference",
  "/api/openapi.json",
];

const DEFAULT_MAX_ENTRIES = 5_000;

export const DEFAULT_RATE_LIMIT_RULES: RateLimitRule[] = [
  {
    name: "expensive_mutations",
    methods: ["POST", "PATCH", "PUT"],
    prefixes: ["/api/contracts", "/api/inspections", "/api/disputes"],
    windowMs: 60_000,
    max: 20,
  },
  {
    name: "webhooks",
    prefixes: ["/api/webhooks"],
    windowMs: 60_000,
    max: 120,
  },
  {
    name: "payments_and_escrows",
    methods: ["POST", "PATCH", "PUT"],
    prefixes: ["/api/escrows", "/api/payments"],
    windowMs: 60_000,
    max: 30,
  },
  {
    name: "api_default",
    prefixes: ["/api/"],
    windowMs: 60_000,
    max: 100,
  },
];

function resolveClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  if (forwarded) return forwarded;
  return "unknown";
}

function shouldSkip(
  method: string,
  pathname: string,
  skipPrefixes: string[],
): boolean {
  if (method === "OPTIONS") return true;
  return skipPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix),
  );
}

function matchRule(
  method: string,
  pathname: string,
  rules: RateLimitRule[],
): RateLimitRule | undefined {
  return rules.find((rule) => {
    if (rule.methods && !rule.methods.includes(method)) return false;
    return rule.prefixes.some((prefix) => pathname.startsWith(prefix));
  });
}

function pruneExpired(
  buckets: Map<string, BucketEntry>,
  nowMs: number,
  maxEntries: number,
): void {
  if (buckets.size < maxEntries) return;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= nowMs) buckets.delete(key);
  }
  if (buckets.size >= maxEntries) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey !== undefined) buckets.delete(oldestKey);
  }
}

/**
 * Best-effort per-isolate fixed-window rate limiter for Cloudflare Workers.
 * Bounds memory via expiry pruning and `maxEntries`. For global cross-PoP
 * enforcement, add a Cloudflare Rate Limiting binding or Durable Object.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, BucketEntry>();
  const skipPrefixes = options.skipPrefixes ?? DEFAULT_SKIP_PREFIXES;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const now = options.now ?? Date.now;

  return createMiddleware<AppEnv>(async (c, next) => {
    const method = c.req.method;
    const pathname = new URL(c.req.url).pathname;

    if (shouldSkip(method, pathname, skipPrefixes)) {
      await next();
      return;
    }

    const rule = matchRule(method, pathname, options.rules);
    if (!rule) {
      await next();
      return;
    }

    const nowMs = now();
    const key = `${rule.name}:${resolveClientIp(c.req.raw)}`;
    const existing = buckets.get(key);
    let entry: BucketEntry;

    if (!existing || existing.resetAt <= nowMs) {
      pruneExpired(buckets, nowMs, maxEntries);
      entry = { count: 1, resetAt: nowMs + rule.windowMs };
      buckets.set(key, entry);
    } else {
      entry = existing;
      entry.count += 1;
    }

    const remaining = Math.max(0, rule.max - entry.count);
    const resetSeconds = Math.ceil(entry.resetAt / 1000);
    c.header("X-RateLimit-Limit", String(rule.max));
    c.header("X-RateLimit-Remaining", String(remaining));
    c.header("X-RateLimit-Reset", String(resetSeconds));

    if (entry.count > rule.max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000));
      c.header("Retry-After", String(retryAfter));
      const requestId = c.get("requestId");
      return c.json(
        {
          success: false,
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many requests. Please try again later.",
          ...(requestId ? { requestId } : {}),
        },
        429,
      );
    }

    await next();
  });
}

export const rateLimitMiddleware = createRateLimiter({
  rules: DEFAULT_RATE_LIMIT_RULES,
});
