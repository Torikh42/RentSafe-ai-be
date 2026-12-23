import type * as Sentry from "@sentry/cloudflare";
import type { CloudflareOptions } from "@sentry/cloudflare";

/**
 * Optional runtime bindings read by Sentry options and evlog initialization.
 * Kept outside `EnvSchema` so local dev, tests, and CI run without credentials.
 */
export interface SentryRuntimeEnv {
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  SENTRY_RELEASE?: string;
  SENTRY_TRACES_SAMPLE_RATE?: string;
  NODE_ENV?: string;
}

const DEFAULT_TRACE_SAMPLE_RATE = 0.05;
const MAX_REDACT_DEPTH = 6;

const SENSITIVE_HEADERS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "x-better-auth-secret",
  "x-api-key",
]);

const SECRET_KEYS = new Set([
  "password",
  "token",
  "secret",
  "apikey",
  "api_key",
  "refreshtoken",
  "refresh_token",
  "sessiontoken",
  "session_token",
  "creditcard",
  "cardnumber",
  "cvv",
]);

const BEARER_RE = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;

/** Routes sampled at 100% for distributed tracing (financial and arbitration flows). */
export function isCriticalTraceRoute(pathname: string): boolean {
  return (
    pathname === "/api/escrows" ||
    pathname.startsWith("/api/escrows/") ||
    pathname === "/api/webhooks/midtrans" ||
    pathname === "/api/disputes" ||
    pathname.startsWith("/api/disputes/")
  );
}

/** Parses baseline trace rate and clamps valid finite numbers to `[0, 1]`. */
export function resolveBaselineTraceRate(raw?: string): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_TRACE_SAMPLE_RATE;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_TRACE_SAMPLE_RATE;
  return Math.min(1, Math.max(0, parsed));
}

function redactStringTokens(value: string): string {
  return value
    .replace(BEARER_RE, "Bearer [redacted]")
    .replace(JWT_RE, "[redacted]");
}

function redactUnknown(value: unknown, depth: number): unknown {
  if (depth >= MAX_REDACT_DEPTH || value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") return redactStringTokens(value);
  if (Array.isArray(value)) {
    return value.map((item) => redactUnknown(item, depth + 1));
  }
  if (typeof value !== "object") return value;

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    out[key] = SECRET_KEYS.has(key.toLowerCase())
      ? "[redacted]"
      : redactUnknown(entry, depth + 1);
  }
  return out;
}

/**
 * Scrubs credentials and secrets while keeping `event.user` intact for triage
 * per ADR-0005 (`sendDefaultPii: true`).
 */
export function scrubSentryEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  if (event.request?.headers) {
    for (const key of Object.keys(event.request.headers)) {
      if (SENSITIVE_HEADERS.has(key.toLowerCase())) {
        delete event.request.headers[key];
      }
    }
  }
  if (event.request?.data !== undefined) {
    event.request.data = redactUnknown(event.request.data, 0);
  }
  if (event.extra) {
    event.extra = redactUnknown(event.extra, 0) as Record<string, unknown>;
  }
  if (event.contexts) {
    event.contexts = redactUnknown(
      event.contexts,
      0,
    ) as Sentry.ErrorEvent["contexts"];
  }
  return event;
}

/**
 * Builds `@sentry/cloudflare` options. Returns `undefined` when `SENTRY_DSN`
 * is missing so `withSentry` stays a safe no-op in dev, tests, and CI.
 */
export function getSentryOptions(
  env: SentryRuntimeEnv,
): CloudflareOptions | undefined {
  const dsn = env.SENTRY_DSN?.trim();
  if (!dsn) return undefined;

  const baselineRate = resolveBaselineTraceRate(env.SENTRY_TRACES_SAMPLE_RATE);

  return {
    dsn,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV ?? "production",
    release: env.SENTRY_RELEASE,
    // Sentry v11 replaced `sendDefaultPii` with `dataCollection`.
    // Keep User info for triage while blocking cookies and credential headers.
    dataCollection: {
      userInfo: true,
      cookies: false,
      httpHeaders: {
        request: { deny: Array.from(SENSITIVE_HEADERS) },
        response: { deny: ["set-cookie"] },
      },
    },
    tracesSampler: (context) => {
      const requestUrl = context.normalizedRequest?.url;
      if (requestUrl !== undefined) {
        try {
          const pathname = new URL(requestUrl).pathname;
          if (isCriticalTraceRoute(pathname)) {
            return context.inheritOrSampleWith(1);
          }
        } catch {
          // Malformed URL falls back to baseline sample rate.
        }
      }
      return context.inheritOrSampleWith(baselineRate);
    },
    beforeSend: scrubSentryEvent,
  };
}
