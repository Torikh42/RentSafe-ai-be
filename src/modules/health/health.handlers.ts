import type { RouteHandler } from "@hono/zod-openapi";
import { pingDatabase } from "@/db/ping";
import type { AppEnv } from "@/factory";
import type { getHealthReadyRoute, getHealthRoute } from "./health.routes";
import { checkReadiness } from "./health.service";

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

export const getHealthReadyHandler: RouteHandler<
  typeof getHealthReadyRoute,
  AppEnv
> = async (c) => {
  const result = await checkReadiness(() => pingDatabase(c.env));
  return c.json(result.body, result.ok ? 200 : 503);
};
