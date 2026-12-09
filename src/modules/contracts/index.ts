import { createRouter } from "@/factory";
import { authMiddleware, requireRole } from "@/middleware/auth";
import {
  generateContractHandler,
  getContractHandler,
  getFairnessHandler,
  getMyContractsHandler,
  signContractHandler,
} from "./contracts.handlers";
import {
  generateContractRoute,
  getContractRoute,
  getFairnessRoute,
  getMyContractsRoute,
  signContractRoute,
} from "./contracts.routes";

const contractsRouter = createRouter();

contractsRouter.use("*", authMiddleware);
contractsRouter.post("/generate", requireRole("landlord"));

contractsRouter
  .openapi(generateContractRoute, generateContractHandler)
  .openapi(getMyContractsRoute, getMyContractsHandler)
  .openapi(getContractRoute, getContractHandler)
  .openapi(signContractRoute, signContractHandler)
  .openapi(getFairnessRoute, getFairnessHandler);

export default contractsRouter;
