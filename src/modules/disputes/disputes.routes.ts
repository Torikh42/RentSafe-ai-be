import { createRoute, z } from "@hono/zod-openapi";
import {
  DisputeActionResponseSchema,
  DisputeDetailResponseSchema,
  DisputeErrorSchema,
  DisputeEvidenceSchema,
  DisputeItemSchema,
  DisputeMessageSchema,
  DisputeParamSchema,
  ListDisputesQuerySchema,
  OpenDisputeBodySchema,
  PostDisputeMessageBodySchema,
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

export const openDisputeRoute = createRoute({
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
    ...errResponses,
  },
});

export const listMyDisputesRoute = createRoute({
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
    ...errResponses,
  },
});

export const getDisputeDetailRoute = createRoute({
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
    ...errResponses,
  },
});

export const postDisputeMessageRoute = createRoute({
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
    ...errResponses,
  },
});

export const uploadDisputeEvidenceRoute = createRoute({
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
    ...errResponses,
  },
});
