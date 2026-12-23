import { createRouter } from "@/factory";
import { getHealthHandler } from "./health.handlers";
import { getHealthRoute } from "./health.routes";

export const healthRouter = createRouter();

healthRouter.openapi(getHealthRoute, getHealthHandler);
