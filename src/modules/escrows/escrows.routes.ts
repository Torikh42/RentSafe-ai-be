import { createRoute, z } from "@hono/zod-openapi";
import {
  PaymentInitiationResponseSchema,
  contractIdParamSchema,
  escrowIdParamSchema,
  selectEscrowSchema,
  EscrowDetailResponseSchema,
  ProposeSettlementBodySchema,
  ProposeSettlementResponseSchema,
  AcceptSettlementResponseSchema,
} from "./escrows.schema";

export const initiatePaymentRoute = createRoute({
  method: "post",
  path: "/{contractId}/pay",
  summary: "Initiate payment for a contract",
  description: "Creates an escrow and generates a Midtrans Snap Token",
  tags: ["Escrows"],
  request: {
    params: contractIdParamSchema,
  },
  responses: {
    200: {
      description: "Payment initiated",
      content: {
        "application/json": {
          schema: PaymentInitiationResponseSchema,
        },
      },
    },
    400: { description: "Bad Request" },
    401: { description: "Unauthorized" },
    403: { description: "Forbidden" },
    404: { description: "Not Found" },
    500: { description: "Internal Server Error" },
  },
});

export const getMyEscrowsRoute = createRoute({
  method: "get",
  path: "/my",
  summary: "Get my escrows",
  description: "Get all escrows related to the authenticated user",
  tags: ["Escrows"],
  responses: {
    200: {
      description: "List of escrows",
      content: {
        "application/json": {
          schema: z.array(selectEscrowSchema),
        },
      },
    },
    401: { description: "Unauthorized" },
    500: { description: "Internal Server Error" },
  },
});

export const getEscrowByIdRoute = createRoute({
  method: "get",
  path: "/{escrowId}",
  summary: "Get escrow detail",
  description:
    "Get detailed information about a specific escrow, including contract details.",
  tags: ["Escrows"],
  request: {
    params: z.object({
      escrowId: z.string(),
    }),
  },
  responses: {
    200: {
      description: "Escrow details",
      content: {
        "application/json": {
          schema: EscrowDetailResponseSchema,
        },
      },
    },
    401: { description: "Unauthorized" },
    403: { description: "Forbidden" },
    404: { description: "Not Found" },
    500: { description: "Internal Server Error" },
  },
});

export const proposeSettlementRoute = createRoute({
  method: "post",
  path: "/{escrowId}/propose-settlement",
  summary: "Propose end-of-lease deposit settlement",
  description:
    "Landlord proposes either a full Deposit refund (deductionAmount=0) or damage deduction backed by reason and optional Check-out Inspection.",
  tags: ["Escrows"],
  request: {
    params: escrowIdParamSchema,
    body: {
      content: {
        "application/json": {
          schema: ProposeSettlementBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Settlement proposed",
      content: {
        "application/json": { schema: ProposeSettlementResponseSchema },
      },
    },
    400: { description: "Bad Request" },
    401: { description: "Unauthorized" },
    403: { description: "Forbidden" },
    404: { description: "Not Found" },
    409: { description: "Conflict" },
    500: { description: "Internal Server Error" },
  },
});

export const acceptSettlementRoute = createRoute({
  method: "post",
  path: "/{escrowId}/accept-settlement",
  summary: "Accept proposed deposit settlement",
  description:
    "Tenant accepts the Landlord's proposed Settlement, atomically settling the Escrow and marking the Contract completed.",
  tags: ["Escrows"],
  request: {
    params: escrowIdParamSchema,
  },
  responses: {
    200: {
      description: "Settlement accepted and executed",
      content: {
        "application/json": { schema: AcceptSettlementResponseSchema },
      },
    },
    400: { description: "Bad Request" },
    401: { description: "Unauthorized" },
    403: { description: "Forbidden" },
    404: { description: "Not Found" },
    409: { description: "Conflict" },
    500: { description: "Internal Server Error" },
  },
});
