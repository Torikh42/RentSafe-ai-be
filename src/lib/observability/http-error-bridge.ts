import type { Context } from "hono";
import { routePath } from "hono/route";
import type { AppEnv } from "@/factory";
import { DomainError } from "@/lib/errors/domain-error";
import { logger } from "@/lib/logger";
import {
  annotateActiveSpanWithDomainError,
  captureDomainErrorIfActionable,
  captureUnknownException,
  getDomainErrorOutcome,
} from "./domain-error";
import { getRequestLog, setRequestOperationOutcome } from "./evlog";

export interface HttpErrorSummary {
  status: number;
  body: { code: string; message: string };
}

/**
 * Single bridge from `globalErrorHandler` into evlog wide events, Sentry
 * spans, Sentry Issues, and fallback structured logging.
 */
export function observeHttpError(
  err: unknown,
  mapped: HttpErrorSummary,
  c: Context<AppEnv>,
): void {
  const requestId = c.get("requestId");
  const matchedRoute = routePath(c);
  const user = c.get("user");
  const captureCtx = {
    method: c.req.method,
    path: c.req.path,
    routePath: matchedRoute,
    requestId,
    user,
  };

  setRequestOperationOutcome("failed");

  const log = getRequestLog();
  if (err instanceof DomainError) {
    const outcome = getDomainErrorOutcome(err);
    log?.set({
      routePath: matchedRoute,
      errorCode: mapped.body.code,
      userImpact: err.userImpact,
      auditReason: err.auditReason,
      error: {
        code: mapped.body.code,
        name: err.name,
        outcome,
        userImpact: err.userImpact,
      },
    });
    annotateActiveSpanWithDomainError(err);
    captureDomainErrorIfActionable(err, captureCtx);
  } else {
    log?.set({
      routePath: matchedRoute,
      errorCode: mapped.body.code,
      error: {
        code: mapped.body.code,
        name: err instanceof Error ? err.name : "UnknownError",
        outcome: mapped.status >= 500 ? "actionable" : "expected",
      },
    });
    if (mapped.status >= 500) {
      captureUnknownException(err, captureCtx);
    }
  }

  if (mapped.status >= 500) {
    logger.error("http.unhandled_error", {
      requestId,
      status: mapped.status,
      code: mapped.body.code,
      path: c.req.path,
      error: err,
    });
  } else if (err instanceof DomainError && err.auditReason) {
    logger.warn("http.domain_error", {
      requestId,
      status: mapped.status,
      code: mapped.body.code,
      auditReason: err.auditReason,
      userImpact: err.userImpact,
    });
  }
}
