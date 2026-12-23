import * as Sentry from "@sentry/cloudflare";
import type { DomainError } from "@/lib/errors/domain-error";

export type DomainErrorOutcome = "actionable" | "expected";

export interface DomainErrorCaptureContext {
  method: string;
  path: string;
  routePath: string;
  requestId?: string;
  user?: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
}

/**
 * Actionable domain faults are reported to Sentry Issues; expected and
 * user-correctable 4xx stay in request logs to preserve Free-tier quota.
 */
export function isActionableDomainError(err: DomainError): boolean {
  return (
    err.userImpact === "operator_actionable" ||
    err.userImpact === "degraded" ||
    err.httpStatus >= 500
  );
}

export function getDomainErrorOutcome(err: DomainError): DomainErrorOutcome {
  return isActionableDomainError(err) ? "actionable" : "expected";
}

/** Attaches domain-error metadata to the active Sentry trace span. */
export function annotateActiveSpanWithDomainError(err: DomainError): void {
  const span = Sentry.getActiveSpan();
  if (!span) return;

  const attributes: Record<string, string | number> = {
    "rentsafe.domain_error.name": err.name,
    "rentsafe.domain_error.code": err.code,
    "rentsafe.domain_error.outcome": getDomainErrorOutcome(err),
    "rentsafe.domain_error.status_code": err.httpStatus,
    "rentsafe.domain_error.user_impact": err.userImpact ?? "expected",
  };
  if (err.auditReason) {
    attributes["rentsafe.domain_error.audit_reason"] = err.auditReason;
  }
  span.setAttributes(attributes);
}

function applyScopeContext(
  scope: Sentry.Scope,
  ctx: Partial<DomainErrorCaptureContext>,
): void {
  if (ctx.requestId) scope.setTag("requestId", ctx.requestId);
  if (ctx.method) scope.setTag("method", ctx.method);
  if (ctx.routePath) scope.setTag("routePath", ctx.routePath);
  if (ctx.user) {
    scope.setUser({
      id: ctx.user.id,
      email: ctx.user.email,
      username: ctx.user.name,
    });
    scope.setTag("user.role", ctx.user.role);
  }
}

/**
 * Captures actionable `DomainError` instances to Sentry with stable
 * fingerprinting and user context. Returns `true` when captured.
 */
export function captureDomainErrorIfActionable(
  err: DomainError,
  ctx: DomainErrorCaptureContext,
): boolean {
  if (!isActionableDomainError(err)) return false;

  const traceId = Sentry.getActiveSpan()?.spanContext().traceId;
  const userImpact = err.userImpact ?? "operator_actionable";

  Sentry.withScope((scope) => {
    scope.setLevel(err.httpStatus >= 500 ? "error" : "warning");
    scope.setFingerprint([
      "handled-failure",
      err.code,
      ctx.method,
      ctx.routePath,
    ]);
    applyScopeContext(scope, ctx);
    scope.setTag("status", String(err.httpStatus));
    scope.setTag("domain_error.name", err.name);
    scope.setTag("domain_error.code", err.code);
    scope.setTag("domain_error.outcome", "actionable");
    scope.setTag("user_impact", userImpact);
    if (traceId) scope.setTag("traceId", traceId);

    scope.setContext("domain_error", {
      name: err.name,
      code: err.code,
      status: err.httpStatus,
      outcome: "actionable",
      userImpact,
      ...(err.auditReason ? { auditReason: err.auditReason } : {}),
    });

    Sentry.captureException(err);
  });

  return true;
}

/** Captures unexpected (non-DomainError) 5xx exceptions to Sentry. */
export function captureUnknownException(
  cause: unknown,
  ctx: Partial<DomainErrorCaptureContext> = {},
): void {
  Sentry.withScope((scope) => {
    scope.setLevel("error");
    scope.setTag("error.kind", "unhandled");
    applyScopeContext(scope, ctx);
    Sentry.captureException(cause);
  });
}
