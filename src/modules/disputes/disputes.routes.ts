import { createRoute, z } from "@hono/zod-openapi";
import { standardErrorResponses } from "@/lib/common-schemas";
import {
  DisputeActionResponseSchema,
  DisputeDetailResponseSchema,
  DisputeEvidenceSchema,
  DisputeItemSchema,
  DisputeMessageSchema,
  DisputeParamSchema,
  ListDisputesQuerySchema,
  OpenDisputeBodySchema,
  PostDisputeMessageBodySchema,
} from "./disputes.schema";

export const openDisputeRoute = createRoute({
  operationId: "openDispute",
  method: "post",
  path: "/",
  tags: ["Disputes"],
  summary: "Open a new deposit dispute",
  request: {
    body: {
      content: { "application/json": { schema: OpenDisputeBodySchema } },
    },
  },
  responses: {
    201: {
      description: "Dispute opened",
      content: { "application/json": { schema: DisputeActionResponseSchema } },
    },
    ...standardErrorResponses,
  },
});

export const listMyDisputesRoute = createRoute({
  operationId: "listMyDisputes",
  method: "get",
  path: "/my",
  tags: ["Disputes"],
  summary: "List disputes for current user (or all for admin)",
  request: { query: ListDisputesQuerySchema },
  responses: {
    200: {
      description: "List of disputes",
      content: {
        "application/json": {
          schema: z.object({
            message: z.string(),
            data: z.array(DisputeItemSchema),
          }),
        },
      },
    },
    ...standardErrorResponses,
  },
});

export const getDisputeDetailRoute = createRoute({
  operationId: "getDisputeDetail",
  method: "get",
  path: "/{id}",
  tags: ["Disputes"],
  summary: "Get dispute details with messages, evidence, and verdicts",
  request: { params: DisputeParamSchema },
  responses: {
    200: {
      description: "Dispute details",
      content: { "application/json": { schema: DisputeDetailResponseSchema } },
    },
    ...standardErrorResponses,
  },
});

export const postDisputeMessageRoute = createRoute({
  operationId: "postDisputeMessage",
  method: "post",
  path: "/{id}/messages",
  tags: ["Disputes"],
  summary: "Post a mediation message in an active dispute",
  request: {
    params: DisputeParamSchema,
    body: {
      content: { "application/json": { schema: PostDisputeMessageBodySchema } },
    },
  },
  responses: {
    201: {
      description: "Message posted",
      content: {
        "application/json": {
          schema: z.object({ message: z.string(), data: DisputeMessageSchema }),
        },
      },
    },
    ...standardErrorResponses,
  },
});

export const uploadDisputeEvidenceRoute = createRoute({
  operationId: "uploadDisputeEvidence",
  method: "post",
  path: "/{id}/evidence",
  tags: ["Disputes"],
  summary: "Upload evidence file for an active dispute",
  request: {
    params: DisputeParamSchema,
    body: {
      content: {
        "multipart/form-data": {
          schema: z.object({
            file: z
              .custom<File>((v) => v instanceof File)
              .openapi({ type: "string", format: "binary" }),
            evidenceType: z.enum(["photo", "document"]),
            description: z.string().max(500).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Evidence uploaded",
      content: {
        "application/json": {
          schema: z.object({
            message: z.string(),
            data: DisputeEvidenceSchema,
          }),
        },
      },
    },
    ...standardErrorResponses,
  },
});
