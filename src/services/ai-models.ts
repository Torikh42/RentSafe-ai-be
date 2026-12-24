import { logger } from "@/lib/logger";

/**
 * Ordered Gemini model fallback waterfall shared across AI services.
 */
export const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite-preview",
] as const;

export const AI_TEXT_TIMEOUT_MS = 12_000;
export const AI_VISION_TIMEOUT_MS = 20_000;
export const AI_TOTAL_BUDGET_MS = 30_000;

const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403]);
const MAX_CAUSE_DEPTH = 5;

export interface GeminiFallbackOptions {
  eventName: string;
  perAttemptTimeoutMs?: number;
  totalBudgetMs?: number;
  models?: readonly string[];
  now?: () => number;
}

export interface GeminiAttemptContext {
  modelId: string;
  abortSignal: AbortSignal;
  maxRetries: 0;
}

function readHttpStatus(error: object): number | undefined {
  const record = error as { statusCode?: unknown; status?: unknown };
  if (typeof record.statusCode === "number") return record.statusCode;
  if (typeof record.status === "number") return record.status;
  return undefined;
}

/**
 * Identifies HTTP 400/401/403 AI failures (including nested `cause` chains)
 * so bad credentials or malformed requests fail fast without cascading across
 * fallback models.
 */
export function isNonRetryableAiError(error: unknown, depth = 0): boolean {
  if (depth >= MAX_CAUSE_DEPTH || !error || typeof error !== "object") {
    return false;
  }
  const status = readHttpStatus(error);
  if (status !== undefined && NON_RETRYABLE_STATUS_CODES.has(status)) {
    return true;
  }
  const cause = (error as { cause?: unknown }).cause;
  return cause !== undefined && cause !== error
    ? isNonRetryableAiError(cause, depth + 1)
    : false;
}

/**
 * Runs a Gemini operation across the ordered fallback waterfall with a bounded
 * per-attempt timeout, total wall-clock budget, `maxRetries: 0` (to avoid
 * multiplying SDK retries by model count), and non-retryable fast-fail.
 */
export async function runWithGeminiFallback<T>(
  options: GeminiFallbackOptions,
  execute: (ctx: GeminiAttemptContext) => Promise<T>,
  fallbackErrorMessage: string,
): Promise<T> {
  const models = options.models ?? GEMINI_MODELS;
  const perAttemptTimeoutMs = options.perAttemptTimeoutMs ?? AI_TEXT_TIMEOUT_MS;
  const totalBudgetMs = options.totalBudgetMs ?? AI_TOTAL_BUDGET_MS;
  const now = options.now ?? Date.now;
  const deadline = now() + totalBudgetMs;

  let lastError: unknown = null;

  for (const modelId of models) {
    const remainingMs = deadline - now();
    if (remainingMs <= 0) break;

    const attemptMs = Math.max(1, Math.min(perAttemptTimeoutMs, remainingMs));
    const abortSignal = AbortSignal.timeout(attemptMs);

    try {
      return await execute({ modelId, abortSignal, maxRetries: 0 });
    } catch (error) {
      const isTimeout =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      const nonRetryable = isNonRetryableAiError(error);
      logger.warn(options.eventName, {
        modelId,
        isTimeout,
        nonRetryable,
        remainingMs: Math.max(0, deadline - now()),
        error,
      });
      lastError = error;
      if (nonRetryable) break;
    }
  }

  throw lastError ?? new Error(fallbackErrorMessage);
}
