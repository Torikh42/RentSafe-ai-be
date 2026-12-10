import { and, eq } from "drizzle-orm";
import { ulid } from "ulid";
import type { DbClient } from "@/db";
import { contracts, escrows, payments } from "@/db/schema";
import { DomainError } from "@/lib/errors";
import type { PayoutReceipt, PayoutService } from "./payout.service";

export type SettlementErrorCode =
  | "INVALID_AMOUNT"
  | "NOT_FOUND"
  | "ALREADY_SETTLED"
  | "INVALID_STATE";

export class SettlementError extends DomainError {
  readonly httpStatus: 400 | 404 | 409;

  constructor(
    public readonly code: SettlementErrorCode,
    public readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message, { publicMessage: message });
    this.httpStatus = status;
  }
}

export interface SettlementResult {
  escrow: {
    id: string;
    contractId: string;
    status: "released" | "refunded";
    settlementStatus: "settled";
    settledDeductionAmount: number;
    settledRefundAmount: number;
    releasedAt: string;
    updatedAt: string;
  };
  payout: PayoutReceipt;
}

/**
 * Atomically settles a held Escrow deposit between Tenant refund and Landlord deduction,
 * records Payment ledger entries, and transitions the Contract to completed.
 */
export async function executeEscrowSettlement(
  db: DbClient,
  payoutService: PayoutService,
  params: { escrowId: string; deductionAmount: number },
): Promise<SettlementResult> {
  const { deductionAmount } = params;

  if (!Number.isInteger(deductionAmount) || deductionAmount < 0) {
    throw new SettlementError(
      "INVALID_AMOUNT",
      400,
      "Deduction amount must be a non-negative integer",
    );
  }

  // Any throw inside rolls back the escrow, ledger and contract writes together.
  return db.transaction((tx) => settleInTransaction(tx, payoutService, params));
}

async function settleInTransaction(
  db: DbClient,
  payoutService: PayoutService,
  params: { escrowId: string; deductionAmount: number },
): Promise<SettlementResult> {
  const { escrowId, deductionAmount } = params;

  const [row] = await db
    .select({ escrow: escrows, contract: contracts })
    .from(escrows)
    .innerJoin(contracts, eq(escrows.contractId, contracts.id))
    .where(eq(escrows.id, escrowId))
    .limit(1);

  if (!row) {
    throw new SettlementError("NOT_FOUND", 404, "Escrow not found");
  }

  const { escrow, contract } = row;
  if (escrow.status !== "held") {
    throw new SettlementError(
      "ALREADY_SETTLED",
      409,
      `Escrow cannot be settled from status '${escrow.status}'`,
    );
  }

  if (deductionAmount > contract.depositAmount) {
    throw new SettlementError(
      "INVALID_AMOUNT",
      400,
      `Deduction amount (${deductionAmount}) exceeds contract deposit (${contract.depositAmount})`,
    );
  }

  const refundAmount = contract.depositAmount - deductionAmount;
  const nextStatus: "released" | "refunded" =
    deductionAmount === 0 ? "refunded" : "released";
  const now = new Date();

  const updated = await db
    .update(escrows)
    .set({
      status: nextStatus,
      settlementStatus: "settled",
      settledDeductionAmount: deductionAmount,
      settledRefundAmount: refundAmount,
      releasedAt: now,
      updatedAt: now,
    })
    .where(and(eq(escrows.id, escrowId), eq(escrows.status, "held")))
    .returning({ id: escrows.id });

  if (updated.length === 0) {
    throw new SettlementError(
      "ALREADY_SETTLED",
      409,
      "Escrow has already been settled",
    );
  }

  const payout = await payoutService.disburse({
    escrowId,
    contractId: contract.id,
    tenantId: contract.tenantId,
    landlordId: contract.landlordId,
    deductionAmount,
    refundAmount,
  });

  const paymentRows: Array<typeof payments.$inferInsert> = [];
  if (deductionAmount > 0) {
    paymentRows.push({
      id: ulid(),
      escrowId,
      type: "deduction",
      amount: deductionAmount,
      status: "success",
      paymentMethod: `ledger_${payout.mode}`,
      midtransTransactionId: payout.referenceId,
      paidAt: now,
    });
  }
  if (refundAmount > 0) {
    paymentRows.push({
      id: ulid(),
      escrowId,
      type: "refund",
      amount: refundAmount,
      status: "success",
      paymentMethod: `ledger_${payout.mode}`,
      midtransTransactionId: payout.referenceId,
      paidAt: now,
    });
  }
  if (paymentRows.length > 0) {
    await db.insert(payments).values(paymentRows);
  }

  await db
    .update(contracts)
    .set({ status: "completed", updatedAt: now })
    .where(eq(contracts.id, contract.id));

  return {
    escrow: {
      id: escrowId,
      contractId: contract.id,
      status: nextStatus,
      settlementStatus: "settled",
      settledDeductionAmount: deductionAmount,
      settledRefundAmount: refundAmount,
      releasedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    payout,
  };
}
