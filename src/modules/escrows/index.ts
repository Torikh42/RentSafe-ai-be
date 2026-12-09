import { createRouter } from "@/factory";
import {
  getMyEscrowsRoute,
  initiatePaymentRoute,
  getEscrowByIdRoute,
  proposeSettlementRoute,
  acceptSettlementRoute,
} from "./escrows.routes";
import {
  getMyEscrowsHandler,
  initiatePaymentHandler,
  getEscrowByIdHandler,
} from "./escrows.handlers";
import {
  proposeSettlementHandler,
  acceptSettlementHandler,
} from "./escrows.settlement.handlers";

const escrowsRouter = createRouter();

escrowsRouter.openapi(initiatePaymentRoute, initiatePaymentHandler);

escrowsRouter.openapi(getMyEscrowsRoute, getMyEscrowsHandler);

escrowsRouter.openapi(getEscrowByIdRoute, getEscrowByIdHandler);

escrowsRouter.openapi(proposeSettlementRoute, proposeSettlementHandler);

escrowsRouter.openapi(acceptSettlementRoute, acceptSettlementHandler);

export default escrowsRouter;
