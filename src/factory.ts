/**
 * Factory Pattern for Hono
 *
 * Single source of truth untuk Hono app creation.
 * Semua module HARUS menggunakan `createRouter()` dari file ini,
 * bukan `new Hono()` atau `new OpenAPIHono()` langsung.
 */

import { OpenAPIHono } from "@hono/zod-openapi";
import { createFactory } from "hono/factory";
import type { Context } from "hono";
import type { Env } from "@/env";
import { globalErrorHandler } from "@/lib/errors";

/**
 * Request-scoped context variables — di-set oleh middleware, dibaca oleh handler.
 * Akses via `c.get('user')` atau `c.var.user`.
 */
export type AppVariables = {
  /** User yang sedang login — di-set oleh auth middleware */
  user?: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    role: string;
  };
  /** Session aktif — di-set oleh auth middleware */
  session?: {
    id: string;
    userId: string;
    expiresAt: Date;
  };
  /** Unique request ID untuk tracing */
  requestId?: string;
};

/**
 * Full application environment type (Bindings + Variables).
 * Dipakai di semua Hono instance di seluruh aplikasi.
 */
export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};

export const factory = createFactory<AppEnv>();

/**
 * Buat Hono router baru dengan tipe AppEnv, shared validation hook,
 * dan global DomainError mapper.
 */
export const createRouter = (): OpenAPIHono<AppEnv> => {
  const router = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const requestId = c.get("requestId");
        return c.json(
          {
            success: false as const,
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            errors: result.error.issues,
            ...(requestId ? { requestId } : {}),
          },
          400,
        );
      }
    },
  });

  router.onError(globalErrorHandler);
  return router;
};

export type AppContext = Context<AppEnv>;
