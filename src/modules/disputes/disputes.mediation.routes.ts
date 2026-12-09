import { createRoute, z } from "@hono/zod-openapi";
import { standardErrorResponses } from "@/lib/common-schemas";
import {
  AdminResolveBodySchema,
  DisputeActionResponseSchema,
  DisputeParamSchema,
  DisputeVerdictSchema,
} from "./disputes.schema";

export const mediateDisputeRoute = createRoute({
  operationId: "mediateDispute",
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
    ...standardErrorResponses,
  },
});

export const acceptVerdictRoute = createRoute({
  operationId: "acceptDisputeVerdict",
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
    ...standardErrorResponses,
  },
});

export const rejectVerdictRoute = createRoute({
  operationId: "rejectDisputeVerdict",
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
    ...standardErrorResponses,
  },
});

export const adminResolveDisputeRoute = createRoute({
  operationId: "adminResolveDispute",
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
    ...standardErrorResponses,
  },
});
