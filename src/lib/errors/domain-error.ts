import type { ContentfulStatusCode } from "hono/utils/http-status";

export const handledFailureUserImpacts = [
  "expected",
  "user_correctable",
  "degraded",
  "operator_actionable",
  "security_signal",
] as const;

export type HandledFailureUserImpact =
  (typeof handledFailureUserImpacts)[number];

export type DomainErrorOptions = {
  /** Machine-readable, non-PII reason for structured logs. */
  auditReason?: string;
  /** Severity classification for operational telemetry. */
  userImpact?: HandledFailureUserImpact;
  /** Client-safe copy returned in HTTP responses. */
  publicMessage?: string;
};

/**
 * Base class for domain-level failures with explicit HTTP status,
 * machine-readable code, and client-safe public message.
 */
export abstract class DomainError extends Error {
  abstract readonly code: string;
  abstract readonly httpStatus: ContentfulStatusCode;
  readonly userImpact?: HandledFailureUserImpact;
  readonly auditReason?: string;
  readonly publicMessage?: string;

  constructor(message: string, options: DomainErrorOptions = {}) {
    super(message);
    this.name = this.constructor.name;
    this.userImpact = options.userImpact;
    this.auditReason = options.auditReason;
    this.publicMessage = options.publicMessage;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends DomainError {
  readonly code = "VALIDATION_ERROR";
  readonly httpStatus = 400 as const;

  constructor(message: string, options: DomainErrorOptions = {}) {
    super(message, options);
  }
}

export class UnauthorizedError extends DomainError {
  readonly code = "UNAUTHORIZED";
  readonly httpStatus = 401 as const;

  constructor(
    message = "Authentication required",
    options: DomainErrorOptions = {},
  ) {
    super(message, {
      publicMessage: options.publicMessage ?? message,
      userImpact: options.userImpact ?? "expected",
      auditReason: options.auditReason,
    });
  }
}

export class ForbiddenError extends DomainError {
  readonly code = "FORBIDDEN";
  readonly httpStatus = 403 as const;

  constructor(
    message = "You do not have permission to perform this action",
    options: DomainErrorOptions = {},
  ) {
    super(message, {
      publicMessage: options.publicMessage ?? message,
      userImpact: options.userImpact ?? "security_signal",
      auditReason: options.auditReason,
    });
  }
}

export class ResourceNotFoundError extends DomainError {
  readonly code: string;
  readonly httpStatus = 404 as const;

  constructor(code: string, message: string, options: DomainErrorOptions = {}) {
    super(message, options);
    this.code = code;
  }
}

export class ConflictError extends DomainError {
  readonly code = "CONFLICT";
  readonly httpStatus = 409 as const;

  constructor(message: string, options: DomainErrorOptions = {}) {
    super(message, options);
  }
}

export class BadGatewayError extends DomainError {
  readonly code = "BAD_GATEWAY";
  readonly httpStatus = 502 as const;

  constructor(message: string, options: DomainErrorOptions = {}) {
    super(message, {
      ...options,
      userImpact: options.userImpact ?? "operator_actionable",
    });
  }
}
