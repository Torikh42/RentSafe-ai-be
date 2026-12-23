import { createRouter } from "@/factory";
import { getHealthHandler, getHealthReadyHandler } from "./health.handlers";
import { getHealthReadyRoute, getHealthRoute } from "./health.routes";

export const healthRouter = createRouter();

healthRouter.openapi(getHealthRoute, getHealthHandler);
healthRouter.openapi(getHealthReadyRoute, getHealthReadyHandler);
