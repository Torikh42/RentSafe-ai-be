import { z } from "@hono/zod-openapi";

export const healthResponseSchema = z.object({
  status: z.literal("ok").openapi({ example: "ok" }),
  timestamp: z.string().datetime().openapi({
    example: "2026-12-23T02:18:00.000Z",
  }),
});

export const readinessResponseSchema = z.object({
  status: z.enum(["ok", "unavailable"]).openapi({ example: "ok" }),
  checks: z.object({
    database: z.enum(["ok", "unavailable"]).openapi({ example: "ok" }),
  }),
  durationMs: z.number().int().nonnegative().openapi({ example: 12 }),
  timestamp: z.string().datetime().openapi({
    example: "2026-12-23T02:18:00.000Z",
  }),
});
