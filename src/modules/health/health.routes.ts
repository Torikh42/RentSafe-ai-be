import { createRoute } from "@hono/zod-openapi";
import { errorJsonContent } from "@/lib/common-schemas";
import { healthResponseSchema, readinessResponseSchema } from "./health.schema";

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

export const getHealthReadyRoute = createRoute({
  operationId: "getHealthReady",
  method: "get",
  path: "/ready",
  tags: ["System"],
  summary: "Readiness check",
  description:
    "Verifies PostgreSQL connectivity within a 2-second timeout without exposing internal error details.",
  responses: {
    200: {
      description: "Service and database are ready",
      content: { "application/json": { schema: readinessResponseSchema } },
    },
    503: {
      description: "Database check failed or timed out",
      content: { "application/json": { schema: readinessResponseSchema } },
    },
    500: {
      description: "Server misconfiguration",
      content: errorJsonContent,
    },
  },
});
