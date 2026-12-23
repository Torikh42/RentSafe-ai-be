import { AsyncLocalStorage } from "node:async_hooks";
import * as Sentry from "@sentry/cloudflare";
import type { DrainContext } from "evlog";
import { createDrainPipeline, type PipelineDrainFn } from "evlog/pipeline";
import { sendBatchToSentry, type SentryConfig } from "evlog/sentry";
import {
  bindStreamingResponseLifecycle,
  shouldDeferEmitForResponse,
} from "evlog/toolkit";
import {
  createWorkersLogger,
  initWorkersLogger,
  type WorkerExecutionContext,
} from "evlog/workers";
import { captureUnknownException } from "./domain-error";
import {
  EVLOG_REDACT_CONFIG,
  shouldDrainEventToSentry,
  type RentSafeWideEvent,
  type RequestTelemetryState,
} from "./evlog-policy";
import type { SentryRuntimeEnv } from "./sentry";

const SERVICE = "rentsafe-ai-be";
const LOG_HEADER_ALLOWLIST = ["content-type", "cf-ray", "user-agent"];

export type RequestLog = ReturnType<typeof createRequestLogger>;

const requestLogScope = new AsyncLocalStorage<{
  log: RequestLog;
  state: RequestTelemetryState;
}>();

let drainPipeline: PipelineDrainFn<DrainContext> | null = null;
let initialized = false;

export function runWithRequestLog<T>(
  log: RequestLog | null,
  fn: () => T,
  state: RequestTelemetryState = {},
): T {
  if (!log) return fn();
  return requestLogScope.run({ log, state }, fn);
}

export function getRequestLog(): RequestLog | undefined {
  return requestLogScope.getStore()?.log;
}

export function setRequestOperationOutcome(
  outcome: NonNullable<RequestTelemetryState["operationOutcome"]>,
): void {
  const scope = requestLogScope.getStore();
  if (!scope) return;
  scope.state.operationOutcome = outcome;
  scope.log.set({ operationOutcome: outcome });
}

function buildSentryDrain(config: SentryConfig): PipelineDrainFn<DrainContext> {
  const pipeline = createDrainPipeline<DrainContext>({
    batch: { size: 50, intervalMs: 5000 },
    retry: { maxAttempts: 3 },
    onDropped: (events, error) => {
      try {
        Sentry.captureException(error ?? new Error("evlog dropped events"), {
          extra: { droppedEvents: events.length },
          tags: { service: "evlog" },
        });
      } catch {
        // Drain reporting must never disrupt request handling.
      }
    },
  });

  return pipeline(async (batch) => {
    await sendBatchToSentry(
      batch.map((ctx) => ctx.event),
      config,
    );
  });
}

export function ensureLoggerInitialized(
  env: SentryRuntimeEnv,
  options: { silent?: boolean; forceReinit?: boolean } = {},
): void {
  if (initialized && !options.forceReinit) return;
  initialized = true;

  const dsn = env.SENTRY_DSN?.trim();
  const environment = env.SENTRY_ENVIRONMENT ?? env.NODE_ENV ?? "development";
  drainPipeline =
    dsn && !options.silent
      ? buildSentryDrain({ dsn, environment, release: env.SENTRY_RELEASE })
      : null;

  const activeDrain = drainPipeline;
  initWorkersLogger({
    env: { service: SERVICE, environment, version: env.SENTRY_RELEASE },
    redact: EVLOG_REDACT_CONFIG,
    stringify: false,
    silent: options.silent ?? false,
    drain: activeDrain
      ? (ctx: DrainContext) => {
          if (shouldDrainEventToSentry(ctx.event)) activeDrain(ctx);
        }
      : undefined,
  });
}

export function createRequestLogger(
  request: Request,
  ctx: WorkerExecutionContext,
  requestId: string,
) {
  return createWorkersLogger<RentSafeWideEvent>(request, {
    requestId,
    executionCtx: ctx,
    headers: LOG_HEADER_ALLOWLIST,
  });
}

export async function flushTelemetry(): Promise<void> {
  if (!drainPipeline) return;
  try {
    await drainPipeline.flush();
  } catch {
    // Flush failures must never affect the HTTP response.
  }
}

export function recordUnhandledError(
  log: RequestLog,
  state: RequestTelemetryState,
  cause: unknown,
): void {
  captureUnknownException(cause);
  log.setLevel("error");
  log.set({ error: { code: "INTERNAL_SERVER_ERROR", outcome: "actionable" } });
  state.operationOutcome = "failed";
}

/** Emits one `request.completed` wide event when the response completes. */
export function emitRequestEventWhenSent(
  log: RequestLog,
  response: Response,
  state: RequestTelemetryState,
  startedAt: number,
  ctx: WorkerExecutionContext,
): Response {
  let endBody!: (error: Error | undefined) => void;
  const bodyEnded = new Promise<Error | undefined>((resolve) => {
    endBody = resolve;
  });

  ctx.waitUntil(
    bodyEnded.then(async (bodyError) => {
      if (bodyError) recordUnhandledError(log, state, bodyError);
      const level =
        response.status >= 500
          ? "error"
          : response.status >= 400
            ? "warn"
            : undefined;
      if (level) log.setLevel(level);
      const trace = Sentry.getActiveSpan()?.spanContext();
      log.set({
        eventName: "request.completed",
        durationMs: Math.max(0, Date.now() - startedAt),
        httpOutcome: response.status >= 400 ? "failed" : "succeeded",
        operationOutcome:
          state.operationOutcome ??
          (response.status >= 400 ? "failed" : "succeeded"),
        ...(trace?.traceId ? { traceId: trace.traceId } : {}),
        ...(trace?.spanId ? { traceSpanId: trace.spanId } : {}),
      });
      log.emit({ status: response.status });
      await flushTelemetry();
    }),
  );
  if (!shouldDeferEmitForResponse(response)) {
    endBody(undefined);
    return response;
  }
  return bindStreamingResponseLifecycle(response, ({ error }) =>
    endBody(error),
  );
}
