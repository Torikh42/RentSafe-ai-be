import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import type { updateRoleRoute } from "./users.routes";
import { UsersService } from "./users.service";

export const updateRoleHandler: RouteHandler<
  typeof updateRoleRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { role } = c.req.valid("json");
  const db = getDb(c.env);
  const usersService = new UsersService(db);

  await usersService.updateRole(user.id, role);

  return c.json({ message: "Role updated successfully", role }, 200);
};
