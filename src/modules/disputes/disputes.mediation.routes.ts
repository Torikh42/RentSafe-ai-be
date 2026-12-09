import { createRoute, z } from "@hono/zod-openapi";
import {
  AdminResolveBodySchema,
  DisputeActionResponseSchema,
  DisputeErrorSchema,
  DisputeParamSchema,
  DisputeVerdictSchema,
} from "./disputes.schema";

const errResponses = {
  400: {
    description: "Bad Request",
    content: { "application/json": { schema: DisputeErrorSchema } },
  },
  401: {
    description: "Unauthorized",
    content: { "application/json": { schema: DisputeErrorSchema } },
  },
  403: {
    description: "Forbidden",
    content: { "application/json": { schema: DisputeErrorSchema } },
  },
  404: {
    description: "Not Found",
    content: { "application/json": { schema: DisputeErrorSchema } },
  },
  409: {
    description: "Conflict",
    content: { "application/json": { schema: DisputeErrorSchema } },
  },
  500: {
    description: "Internal Server Error",
    content: { "application/json": { schema: DisputeErrorSchema } },
  },
};

export const mediateDisputeRoute = createRoute({
  method: "post",
  path: "/{id}/mediate",
  tags: ["Disputes"],
  summary: "Trigger bounded AI mediation verdict (max 2 rounds)",
  request: { params: DisputeParamSchema },
  responses: {
    200: {
      description: "AI verdict generated",
      content: {
        "application/json": {
          schema: z.object({ message: z.string(), data: DisputeVerdictSchema }),
        },
      },
    },
    ...errResponses,
  },
});

export const acceptVerdictRoute = createRoute({
  method: "post",
  path: "/{id}/accept",
  tags: ["Disputes"],
  summary: "Accept current AI verdict (mutual acceptance settles escrow)",
  request: { params: DisputeParamSchema },
  responses: {
    200: {
      description: "Verdict accepted",
      content: { "application/json": { schema: DisputeActionResponseSchema } },
    },
    ...errResponses,
  },
});

export const rejectVerdictRoute = createRoute({
  method: "post",
  path: "/{id}/reject",
  tags: ["Disputes"],
  summary: "Reject current AI verdict (Round 1 -> appeal, Round 2 -> escalate)",
  request: { params: DisputeParamSchema },
  responses: {
    200: {
      description: "Verdict rejected",
      content: { "application/json": { schema: DisputeActionResponseSchema } },
    },
    ...errResponses,
  },
});

export const adminResolveDisputeRoute = createRoute({
  method: "post",
  path: "/{id}/admin-resolve",
  tags: ["Disputes"],
  summary: "Admin issues binding final verdict on an escalated dispute",
  request: {
    params: DisputeParamSchema,
    body: {
      content: { "application/json": { schema: AdminResolveBodySchema } },
    },
  },
  responses: {
    200: {
      description: "Dispute resolved and escrow settled by admin",
      content: { "application/json": { schema: DisputeActionResponseSchema } },
    },
    ...errResponses,
  },
});
