export {
  annotateActiveSpanWithDomainError,
  captureDomainErrorIfActionable,
  captureUnknownException,
  getDomainErrorOutcome,
  isActionableDomainError,
  type DomainErrorCaptureContext,
  type DomainErrorOutcome,
} from "./domain-error";
export {
  createRequestLogger,
  emitRequestEventWhenSent,
  ensureLoggerInitialized,
  flushTelemetry,
  getRequestLog,
  recordUnhandledError,
  runWithRequestLog,
  setRequestOperationOutcome,
  type RequestLog,
} from "./evlog";
export {
  EVLOG_REDACT_CONFIG,
  isCriticalDrainRoute,
  shouldDrainEventToSentry,
  type RentSafeWideEvent,
  type RequestTelemetryState,
  type WideEventLogEntry,
} from "./evlog-policy";
export { observeHttpError, type HttpErrorSummary } from "./http-error-bridge";
export {
  getSentryOptions,
  isCriticalTraceRoute,
  resolveBaselineTraceRate,
  scrubSentryEvent,
  type SentryRuntimeEnv,
} from "./sentry";
