import { getRequestLog } from "@/lib/observability/evlog";
import type { WideEventLogEntry } from "@/lib/observability/evlog-policy";

export type LogLevel = "info" | "warn" | "error";

export interface LogMetadata {
  requestId?: string;
  [key: string]: unknown;
}

const MAX_REQUEST_LOG_ENTRIES = 20;
const requestLogEntries = new WeakMap<object, WideEventLogEntry[]>();

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
    };
  }
  return { message: String(error) };
}

function serializeMeta(
  meta?: LogMetadata,
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const serialized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (key === "error" && value !== undefined) {
      serialized.error = serializeError(value);
    } else if (value !== undefined) {
      serialized[key] = value;
    }
  }
  return Object.keys(serialized).length > 0 ? serialized : undefined;
}

function emit(level: LogLevel, event: string, meta?: LogMetadata): void {
  const serializedMeta = serializeMeta(meta);
  const requestLog = getRequestLog();
  if (requestLog) {
    // Route into the active request wide event to avoid duplicate Workers Logs.
    let entries = requestLogEntries.get(requestLog);
    if (!entries) {
      entries = [];
      requestLogEntries.set(requestLog, entries);
    }
    if (entries.length < MAX_REQUEST_LOG_ENTRIES) {
      entries.push({
        event,
        level,
        ...(serializedMeta ? { meta: serializedMeta } : {}),
      });
      requestLog.set({ events: entries });
    }
    if (level === "error" || level === "warn") {
      requestLog.setLevel(level);
    }
    return;
  }

  const entry: Record<string, unknown> = {
    level,
    event,
    timestamp: new Date().toISOString(),
    ...serializedMeta,
  };

  const serialized = JSON.stringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.info(serialized);
  }
}

export const logger = {
  info: (event: string, meta?: LogMetadata): void => emit("info", event, meta),
  warn: (event: string, meta?: LogMetadata): void => emit("warn", event, meta),
  error: (event: string, meta?: LogMetadata): void =>
    emit("error", event, meta),
};
