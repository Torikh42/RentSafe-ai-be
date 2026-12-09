export type LogLevel = "info" | "warn" | "error";

export interface LogMetadata {
  requestId?: string;
  [key: string]: unknown;
}

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
    };
  }
  return { message: String(error) };
}

function emit(level: LogLevel, event: string, meta?: LogMetadata): void {
  const entry: Record<string, unknown> = {
    level,
    event,
    timestamp: new Date().toISOString(),
  };

  if (meta) {
    for (const [key, value] of Object.entries(meta)) {
      if (key === "error" && value !== undefined) {
        entry.error = serializeError(value);
      } else if (value !== undefined) {
        entry[key] = value;
      }
    }
  }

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
