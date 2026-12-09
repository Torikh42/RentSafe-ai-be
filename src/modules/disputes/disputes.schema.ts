import { z } from "@hono/zod-openapi";

export const DisputeStatusSchema = z.enum([
  "open",
  "mediating",
  "verdict_given",
  "accepted",
  "escalated",
  "closed",
]);

export const DisputeParamSchema = z.object({
  id: z.string().openapi({ param: { name: "id", in: "path" } }),
});

export const OpenDisputeBodySchema = z.object({
  contractId: z.string().min(1),
  reason: z.string().min(5).max(2000),
  inspectionId: z.string().min(1).optional(),
});

export const ListDisputesQuerySchema = z.object({
  status: DisputeStatusSchema.optional(),
});

export const PostDisputeMessageBodySchema = z.object({
  message: z.string().min(1).max(3000),
});

export const AdminResolveBodySchema = z.object({
  deductionAmount: z.number().int().min(0),
  reasoning: z.string().min(5).max(3000),
});

export const DisputeItemSchema = z.object({
  id: z.string(),
  contractId: z.string(),
  escrowId: z.string(),
  inspectionId: z.string().nullable(),
  initiatedBy: z.string(),
  reason: z.string(),
  status: DisputeStatusSchema,
  mediationRound: z.number().int(),
  acceptedByTenant: z.boolean(),
  acceptedByLandlord: z.boolean(),
  escalatedAt: z.string().datetime().nullable(),
  resolvedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const DisputeMessageSchema = z.object({
  id: z.string(),
  disputeId: z.string(),
  userId: z.string(),
  round: z.number().int(),
  message: z.string(),
  createdAt: z.string().datetime(),
});

export const DisputeEvidenceSchema = z.object({
  id: z.string(),
  disputeId: z.string(),
  submittedBy: z.string(),
  round: z.number().int(),
  evidenceType: z.enum(["photo", "document"]),
  url: z.string(),
  description: z.string().nullable(),
  createdAt: z.string().datetime(),
});

export const DisputeVerdictSchema = z.object({
  id: z.string(),
  disputeId: z.string(),
  round: z.number().int(),
  issuedBy: z.enum(["ai", "admin"]),
  issuedByUserId: z.string().nullable(),
  deductionAmount: z.number().int(),
  refundAmount: z.number().int(),
  reasoning: z.string(),
  confidenceScore: z.number().int(),
  createdAt: z.string().datetime(),
});

export const DisputeDetailResponseSchema = z.object({
  message: z.string(),
  data: DisputeItemSchema.extend({
    contract: z.object({
      id: z.string(),
      propertyId: z.string(),
      tenantId: z.string(),
      landlordId: z.string(),
      depositAmount: z.number().int(),
      monthlyRent: z.number().int(),
      status: z.string(),
    }),
    escrow: z.object({
      id: z.string(),
      status: z.string(),
      settlementStatus: z.string(),
      settledDeductionAmount: z.number().int().nullable(),
      settledRefundAmount: z.number().int().nullable(),
    }),
    messages: z.array(DisputeMessageSchema),
    evidence: z.array(DisputeEvidenceSchema),
    verdicts: z.array(DisputeVerdictSchema),
  }),
});

export const DisputeActionResponseSchema = z.object({
  message: z.string(),
  data: DisputeItemSchema,
});

export const DisputeErrorSchema = z.object({
  message: z.string(),
});
