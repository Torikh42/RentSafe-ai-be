import { factory } from "@/factory";

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9_.:-]{1,128}$/;

export function resolveRequestId(
  headerValue: string | undefined | null,
): string | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  return SAFE_REQUEST_ID_RE.test(trimmed) ? trimmed : null;
}

/**
 * Assigns a per-request correlation ID from incoming `X-Request-Id` or `cf-ray`
 * headers (falling back to a generated UUID) and echoes it on the response.
 */
export const requestIdMiddleware = factory.createMiddleware(async (c, next) => {
  const requestId =
    resolveRequestId(c.req.header("X-Request-Id")) ??
    resolveRequestId(c.req.header("cf-ray")) ??
    crypto.randomUUID();

  c.set("requestId", requestId);
  await next();
  c.header("X-Request-Id", requestId);
});
