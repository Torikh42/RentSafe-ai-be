import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import type { getStatisticsRoute } from "./statistics.routes";
import { getUserStatistics } from "./statistics.service";

export const getStatisticsHandler: RouteHandler<
  typeof getStatisticsRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const result = await getUserStatistics(getDb(c.env), user.id, user.role);
  return c.json(result, 200);
};
