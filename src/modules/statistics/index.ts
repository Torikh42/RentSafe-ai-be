import { createRouter } from "@/factory";
import { authMiddleware } from "@/middleware/auth";
import { getStatisticsHandler } from "./statistics.handlers";
import { getStatisticsRoute } from "./statistics.routes";

const statisticsRouter = createRouter();

statisticsRouter.use("*", authMiddleware);
statisticsRouter.openapi(getStatisticsRoute, getStatisticsHandler);

export default statisticsRouter;
