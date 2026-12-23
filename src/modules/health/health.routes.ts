import { createRoute } from "@hono/zod-openapi";
import { errorJsonContent } from "@/lib/common-schemas";
import { healthResponseSchema } from "./health.schema";

export const getHealthRoute = createRoute({
  operationId: "getHealth",
  method: "get",
  path: "/",
  tags: ["System"],
  summary: "Liveness check",
  description:
    "Returns 200 when the Worker is running and environment bindings are valid.",
  responses: {
    200: {
      description: "Service is running",
      content: { "application/json": { schema: healthResponseSchema } },
    },
    500: {
      description: "Server misconfiguration",
      content: errorJsonContent,
    },
  },
});
