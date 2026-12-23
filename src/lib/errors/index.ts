import type { Context, ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError, z } from "zod";
import type { AppEnv } from "@/factory";
import { logger } from "@/lib/logger";
import { DomainError } from "./domain-error";

export {
  BadGatewayError,
  ConflictError,
  DomainError,
  ForbiddenError,
  ResourceNotFoundError,
  UnauthorizedError,
  ValidationError,
} from "./domain-error";
export type {
  DomainErrorOptions,
  HandledFailureUserImpact,
} from "./domain-error";

export interface ErrorResponse {
  success: false;
  code: string;
  message: string;
  errors?: unknown;
  requestId?: string;
}

export interface MappedHttpError {
  status: ContentfulStatusCode;
  body: ErrorResponse;
}

const UUID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const LONG_DIGITS_RE = /\b\d{6,}\b/g;

/**
 * Strips emails, UUIDs, and long numeric identifiers from client-visible strings
 * so internal record identifiers never leak in HTTP error payloads.
 */
export function redactIdentifiers(input: string): string {
  return input
    .replace(EMAIL_RE, "[redacted]")
    .replace(UUID_RE, "[redacted]")
    .replace(LONG_DIGITS_RE, "[redacted]");
}

const DriverErrorSchema = z.object({
  code: z.unknown().optional(),
  constraint: z.string().optional().catch(undefined),
  constraint_name: z.string().optional().catch(undefined),
  cause: z.unknown().optional(),
});

/**
 * Unwraps Postgres unique-violation (`23505`) errors through Drizzle's nested
 * `cause` chain without forwarding raw database `detail` values.
 */
export function asUniqueViolation(
  cause: unknown,
): { constraint?: string } | null {
  const parsed = DriverErrorSchema.safeParse(cause);
  if (!parsed.success) return null;
  const { code, constraint, constraint_name, cause: nested } = parsed.data;
  if (code !== "23505") {
    return nested && nested !== cause ? asUniqueViolation(nested) : null;
  }
  return { constraint: constraint ?? constraint_name };
}

function buildErrorBody(
  code: string,
  message: string,
  requestId?: string,
  errors?: unknown,
): ErrorResponse {
  const body: ErrorResponse = {
    success: false,
    code,
    message,
  };
  if (errors !== undefined) body.errors = errors;
  if (requestId) body.requestId = requestId;
  return body;
}

/**
 * Single convergence point mapping domain, validation, database constraint,
 * and unexpected errors into the unified HTTP error envelope.
 */
export function mapErrorToHttp(
  cause: unknown,
  requestId?: string,
): MappedHttpError {
  if (cause instanceof DomainError) {
    const rawMessage = cause.publicMessage ?? cause.message;
    return {
      status: cause.httpStatus,
      body: buildErrorBody(
        cause.code,
        redactIdentifiers(rawMessage),
        requestId,
      ),
    };
  }

  if (cause instanceof ZodError) {
    return {
      status: 400,
      body: buildErrorBody(
        "VALIDATION_ERROR",
        "Validation failed",
        requestId,
        cause.issues,
      ),
    };
  }

  const uniqueViolation = asUniqueViolation(cause);
  if (uniqueViolation) {
    return {
      status: 409,
      body: buildErrorBody("CONFLICT", "Resource already exists", requestId),
    };
  }

  if (cause instanceof HTTPException) {
    return {
      status: cause.status,
      body: buildErrorBody(
        "HTTP_EXCEPTION",
        redactIdentifiers(cause.message || "Request failed"),
        requestId,
      ),
    };
  }

  return {
    status: 500,
    body: buildErrorBody(
      "INTERNAL_SERVER_ERROR",
      "Internal Server Error",
      requestId,
    ),
  };
}

export function serverMisconfigurationResponse(
  c: Context,
  issues: ReadonlyArray<{ path: string; message: string }>,
): Response {
  const requestId: string | undefined = c.get("requestId");
  logger.error("env.invalid_configuration", {
    requestId,
    path: c.req.path,
    issues,
  });
  const body = buildErrorBody(
    "SERVER_MISCONFIGURATION",
    "Server misconfiguration",
    requestId,
  );
  return c.json(body, 500);
}

export function routeNotFoundResponse(c: Context): Response {
  const requestId: string | undefined = c.get("requestId");
  const body = buildErrorBody(
    "ROUTE_NOT_FOUND",
    "The requested resource does not exist.",
    requestId,
  );
  return c.json(body, 404);
}

export const globalErrorHandler: ErrorHandler<AppEnv> = (err, c) => {
  const requestId = c.get("requestId");
  const mapped = mapErrorToHttp(err, requestId);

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

  return c.json(mapped.body, mapped.status);
};
