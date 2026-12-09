import { createRouter } from "@/factory";
import { authMiddleware } from "@/middleware/auth";
import {
  getDisputeDetailHandler,
  listMyDisputesHandler,
  openDisputeHandler,
  postDisputeMessageHandler,
  uploadDisputeEvidenceHandler,
} from "./disputes.handlers";
import {
  acceptVerdictHandler,
  adminResolveDisputeHandler,
  mediateDisputeHandler,
  rejectVerdictHandler,
} from "./disputes.mediation.handlers";
import {
  acceptVerdictRoute,
  adminResolveDisputeRoute,
  mediateDisputeRoute,
  rejectVerdictRoute,
} from "./disputes.mediation.routes";
import {
  getDisputeDetailRoute,
  listMyDisputesRoute,
  openDisputeRoute,
  postDisputeMessageRoute,
  uploadDisputeEvidenceRoute,
} from "./disputes.routes";

const disputesRouter = createRouter();

disputesRouter.use("*", authMiddleware);

disputesRouter.openapi(openDisputeRoute, openDisputeHandler);
disputesRouter.openapi(listMyDisputesRoute, listMyDisputesHandler);
disputesRouter.openapi(getDisputeDetailRoute, getDisputeDetailHandler);
disputesRouter.openapi(postDisputeMessageRoute, postDisputeMessageHandler);
disputesRouter.openapi(
  uploadDisputeEvidenceRoute,
  uploadDisputeEvidenceHandler,
);
disputesRouter.openapi(mediateDisputeRoute, mediateDisputeHandler);
disputesRouter.openapi(acceptVerdictRoute, acceptVerdictHandler);
disputesRouter.openapi(rejectVerdictRoute, rejectVerdictHandler);
disputesRouter.openapi(adminResolveDisputeRoute, adminResolveDisputeHandler);

export default disputesRouter;
