import { createRouter } from "@/factory";
import { authMiddleware } from "@/middleware/auth";
import { updateRoleHandler } from "./users.handlers";
import { updateRoleRoute } from "./users.routes";

export const usersRouter = createRouter();

usersRouter.use("*", authMiddleware);
usersRouter.openapi(updateRoleRoute, updateRoleHandler);
