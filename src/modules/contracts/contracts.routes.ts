import { createRoute, z } from "@hono/zod-openapi";
import {
  contractResponseSchema,
  generateContractBodySchema,
  fairnessResponseSchema,
} from "./contracts.schema";
import { errorResponseSchema } from "../../lib/common-schemas";

const paramIdSchema = z.object({
  id: z.string().openapi({ param: { name: "id", in: "path" } }),
});

export const generateContractRoute = createRoute({
  operationId: "generateContract",
  method: "post",
  path: "/generate",
  tags: ["Contracts"],
  request: {
    body: {
      content: { "application/json": { schema: generateContractBodySchema } },
    },
  },
  responses: {
    201: {
      description: "Contract generated",
      content: { "application/json": { schema: contractResponseSchema } },
    },
    400: {
      description: "Bad Request",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    403: {
      description: "Forbidden",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    404: {
      description: "Not Found",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    500: {
      description: "Internal Server Error",
      content: { "application/json": { schema: errorResponseSchema } },
    },
  },
});

export const getMyContractsRoute = createRoute({
  operationId: "listMyContracts",
  method: "get",
  path: "/my",
  tags: ["Contracts"],
  responses: {
    200: {
      description: "List of user contracts (enriched with property & tenant)",
      content: {
        "application/json": {
          schema: z.object({
            message: z.string(),
            data: z.array(z.record(z.string(), z.unknown())),
          }),
        },
      },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    500: {
      description: "Internal Server Error",
      content: { "application/json": { schema: errorResponseSchema } },
    },
  },
});

export const getContractRoute = createRoute({
  operationId: "getContractDetail",
  method: "get",
  path: "/{id}",
  tags: ["Contracts"],
  request: { params: paramIdSchema },
  responses: {
    200: {
      description: "Get contract detail",
      content: { "application/json": { schema: contractResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    403: {
      description: "Forbidden",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    404: {
      description: "Not Found",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    500: {
      description: "Internal Server Error",
      content: { "application/json": { schema: errorResponseSchema } },
    },
  },
});

export const signContractRoute = createRoute({
  operationId: "signContract",
  method: "post",
  path: "/{id}/sign",
  tags: ["Contracts"],
  request: { params: paramIdSchema },
  responses: {
    200: {
      description: "Contract signed",
      content: { "application/json": { schema: contractResponseSchema } },
    },
    400: {
      description: "Bad Request",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    403: {
      description: "Forbidden",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    404: {
      description: "Not Found",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    500: {
      description: "Internal Server Error",
      content: { "application/json": { schema: errorResponseSchema } },
    },
  },
});

export const getFairnessRoute = createRoute({
  operationId: "getContractFairness",
  method: "get",
  path: "/{id}/fairness",
  tags: ["Contracts"],
  request: { params: paramIdSchema },
  responses: {
    200: {
      description: "Get fairness score",
      content: { "application/json": { schema: fairnessResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    403: {
      description: "Forbidden",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    404: {
      description: "Not Found",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    500: {
      description: "Internal Server Error",
      content: { "application/json": { schema: errorResponseSchema } },
    },
  },
});
