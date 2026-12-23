import type { RouteHandler } from "@hono/zod-openapi";
import type { AppEnv } from "@/factory";
import type { getHealthRoute } from "./health.routes";

export const getHealthHandler: RouteHandler<typeof getHealthRoute, AppEnv> = (
  c,
) => {
  return c.json(
    {
      status: "ok" as const,
      timestamp: new Date().toISOString(),
    },
    200,
  );
};
