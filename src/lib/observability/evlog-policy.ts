import type { RedactConfig, WideEvent } from "evlog";

const INFO_DRAIN_SAMPLE_RATE = 0.01;

export interface WideEventLogEntry {
  event: string;
  level: "info" | "warn" | "error";
  meta?: Record<string, unknown>;
}

export interface RentSafeWideEvent {
  eventName?: string;
  requestId?: string;
  cfRay?: string;
  traceId?: string;
  traceSpanId?: string;
  method?: string;
  routePath?: string;
  status?: number;
  durationMs?: number;
  httpOutcome?: "succeeded" | "failed";
  operationOutcome?: "succeeded" | "failed" | "unknown";
  userId?: string;
  userRole?: string;
  userEmail?: string;
  userName?: string;
  errorCode?: string;
  userImpact?: string;
  auditReason?: string;
  error?: {
    code?: string;
    name?: string;
    outcome?: string;
    userImpact?: string;
  };
  events?: WideEventLogEntry[];
}

export interface RequestTelemetryState {
  operationOutcome?: "succeeded" | "failed" | "unknown";
}

/**
 * Redacts credentials and tokens while keeping User email/name intact per
 * ADR-0005.
 */
export const EVLOG_REDACT_CONFIG: RedactConfig = {
  builtins: ["creditCard", "jwt", "bearer", "iban"],
  paths: [
    "authorization",
    "cookie",
    "set-cookie",
    "password",
    "token",
    "secret",
    "apiKey",
    "refreshToken",
    "sessionToken",
    "headers.authorization",
    "headers.cookie",
    "headers.x-better-auth-secret",
  ],
};

export function isCriticalDrainRoute(routePath?: string): boolean {
  if (!routePath) return false;
  return (
    routePath.startsWith("/api/escrows") ||
    routePath.startsWith("/api/webhooks") ||
    routePath.startsWith("/api/disputes") ||
    routePath.startsWith("/api/auth")
  );
}

/**
 * Drains 100% of errors, warnings, and critical financial/dispute/auth routes
 * to Sentry Logs, and 1% of remaining info requests.
 */
export function shouldDrainEventToSentry(
  event: WideEvent,
  random: () => number = Math.random,
): boolean {
  if (event.level === "error" || event.level === "warn") return true;
  const route =
    typeof event.routePath === "string" ? event.routePath : undefined;
  if (isCriticalDrainRoute(route)) return true;
  return random() < INFO_DRAIN_SAMPLE_RATE;
}
