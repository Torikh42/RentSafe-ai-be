import type { ExecutionContext } from "@cloudflare/workers-types";
import * as Sentry from "@sentry/cloudflare";
import { withSentry } from "@sentry/cloudflare";
import { app } from "./app";
import { runWithDbScope } from "./db/scope";
import type { Env } from "./env";
import {
  createRequestLogger,
  emitRequestEventWhenSent,
  ensureLoggerInitialized,
  getSentryOptions,
  recordUnhandledError,
  runWithRequestLog,
  type RequestTelemetryState,
} from "./lib/observability";
import { resolveRequestId } from "./middleware/request-id";

function withBoundaryHeaders(
  response: Response,
  requestId: string,
  release: string | undefined,
): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Request-Id", requestId);
  if (release) headers.set("X-RentSafe-Release", release);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function buildUnhandled500Response(requestId: string): Response {
  return new Response(
    JSON.stringify({
      success: false,
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal Server Error",
      requestId,
    }),
    {
      status: 500,
      headers: { "Content-Type": "application/json" },
    },
  );
}

/**
 * Workers fetch handler wrapping Hono `app` with evlog wide events,
 * request correlation, Sentry tags, and release headers.
 */
export const workerHandler = {
  async fetch(
    incomingRequest: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    ensureLoggerInitialized(env);

    const requestId =
      resolveRequestId(incomingRequest.headers.get("X-Request-Id")) ??
      resolveRequestId(incomingRequest.headers.get("cf-ray")) ??
      crypto.randomUUID();
    const cfRay = resolveRequestId(incomingRequest.headers.get("cf-ray"));

    const requestHeaders = new Headers(incomingRequest.headers);
    requestHeaders.set("X-Request-Id", requestId);
    const request = new Request(incomingRequest, { headers: requestHeaders });

    const log = createRequestLogger(request, ctx, requestId);
    Sentry.setTag("requestId", requestId);
    if (cfRay) Sentry.setTag("cfRay", cfRay);

    const startedAt = Date.now();
    const telemetryState: RequestTelemetryState = {};
    let response: Response;
    try {
      response = await runWithRequestLog(
        log,
        () =>
          runWithDbScope(
            () => app.fetch(request, env, ctx),
            (closing) => ctx.waitUntil(closing),
          ),
        telemetryState,
      );
    } catch (error) {
      recordUnhandledError(log, telemetryState, error);
      response = buildUnhandled500Response(requestId);
    }

    const tracked = emitRequestEventWhenSent(
      log,
      response,
      telemetryState,
      startedAt,
      ctx,
    );
    return withBoundaryHeaders(tracked, requestId, env.SENTRY_RELEASE);
  },
};

export default withSentry((env: Env) => getSentryOptions(env), workerHandler);
