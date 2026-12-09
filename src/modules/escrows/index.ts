import { createRouter } from "@/factory";
import { authMiddleware } from "@/middleware/auth";
import {
  getEscrowByIdHandler,
  getMyEscrowsHandler,
  initiatePaymentHandler,
} from "./escrows.handlers";
import {
  acceptSettlementRoute,
  getEscrowByIdRoute,
  getMyEscrowsRoute,
  initiatePaymentRoute,
  proposeSettlementRoute,
} from "./escrows.routes";
import {
  acceptSettlementHandler,
  proposeSettlementHandler,
} from "./escrows.settlement.handlers";

const escrowsRouter = createRouter();

escrowsRouter.use("*", authMiddleware);

escrowsRouter.openapi(initiatePaymentRoute, initiatePaymentHandler);
escrowsRouter.openapi(getMyEscrowsRoute, getMyEscrowsHandler);
escrowsRouter.openapi(getEscrowByIdRoute, getEscrowByIdHandler);
escrowsRouter.openapi(proposeSettlementRoute, proposeSettlementHandler);
escrowsRouter.openapi(acceptSettlementRoute, acceptSettlementHandler);

export default escrowsRouter;
