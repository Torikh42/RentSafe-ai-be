import { createRouter } from "@/factory";
import { authMiddleware, requireRole } from "@/middleware/auth";
import {
  createPropertyHandler,
  deletePropertyHandler,
  getMyPropertiesHandler,
  updatePropertyHandler,
} from "./handlers/landlord.handlers";
import {
  getPropertyDetailHandler,
  listPropertiesHandler,
  searchPropertiesHandler,
} from "./handlers/public.handlers";
import {
  createPropertyRoute,
  deletePropertyRoute,
  getMyPropertiesRoute,
  updatePropertyRoute,
} from "./routes/landlord.routes";
import {
  getPropertyDetailRoute,
  listPropertiesRoute,
  searchPropertiesRoute,
} from "./routes/public.routes";

const propertiesRouter = createRouter();

// Public routes
propertiesRouter.openapi(listPropertiesRoute, listPropertiesHandler);
propertiesRouter.openapi(searchPropertiesRoute, searchPropertiesHandler);

// Protected landlord routes
propertiesRouter.post("/", authMiddleware, requireRole("landlord"));
propertiesRouter.get("/me", authMiddleware, requireRole("landlord"));
propertiesRouter.patch("/:id", authMiddleware, requireRole("landlord"));
propertiesRouter.delete("/:id", authMiddleware, requireRole("landlord"));

propertiesRouter.openapi(createPropertyRoute, createPropertyHandler);
propertiesRouter.openapi(getMyPropertiesRoute, getMyPropertiesHandler);
propertiesRouter.openapi(updatePropertyRoute, updatePropertyHandler);
propertiesRouter.openapi(deletePropertyRoute, deletePropertyHandler);

// Public detail route registered after /me so "me" is never matched as :id
propertiesRouter.openapi(getPropertyDetailRoute, getPropertyDetailHandler);

export default propertiesRouter;
