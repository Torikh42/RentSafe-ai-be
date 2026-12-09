import { z } from "@hono/zod-openapi";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { escrows, payments } from "@/db/schema";

export const selectEscrowSchema = createSelectSchema(escrows);
export const insertEscrowSchema = createInsertSchema(escrows);

export const selectPaymentSchema = createSelectSchema(payments);
export const insertPaymentSchema = createInsertSchema(payments);

// Response schemas
export const PaymentInitiationResponseSchema = z
  .object({
    token: z.string().openapi({ description: "Midtrans Snap Token" }),
    paymentUrl: z.string().openapi({ description: "Midtrans Redirect URL" }),
  })
  .openapi("PaymentInitiationResponse");

export const EscrowDetailResponseSchema = selectEscrowSchema
  .extend({
    contract: z.object({
      propertyId: z.string(),
      tenantId: z.string(),
      landlordId: z.string(),
      depositAmount: z.number(),
      monthlyRent: z.number(),
      status: z.string(),
    }),
  })
  .openapi("EscrowDetailResponse");

// Request parameters
export const contractIdParamSchema = z.object({
  contractId: z.string().openapi({ description: "ID of the contract" }),
});

export const escrowIdParamSchema = z.object({
  escrowId: z.string().openapi({ description: "ID of the escrow" }),
});

export const ProposeSettlementBodySchema = z
  .object({
    deductionAmount: z.number().int().min(0),
    reason: z.string().min(3).max(2000),
    inspectionId: z.string().min(1).optional(),
  })
  .openapi("ProposeSettlementBody");

export const ProposeSettlementResponseSchema = z
  .object({
    message: z.string(),
    data: z.object({
      escrowId: z.string(),
      settlementStatus: z.literal("proposed"),
      proposedDeductionAmount: z.number().int(),
      proposedRefundAmount: z.number().int(),
      proposedReason: z.string(),
      proposedInspectionId: z.string().nullable(),
      proposedAt: z.string().datetime(),
    }),
  })
  .openapi("ProposeSettlementResponse");

export const AcceptSettlementResponseSchema = z
  .object({
    message: z.string(),
    data: z.object({
      escrowId: z.string(),
      contractId: z.string(),
      status: z.enum(["released", "refunded"]),
      settlementStatus: z.literal("settled"),
      settledDeductionAmount: z.number().int(),
      settledRefundAmount: z.number().int(),
      releasedAt: z.string().datetime(),
    }),
  })
  .openapi("AcceptSettlementResponse");
