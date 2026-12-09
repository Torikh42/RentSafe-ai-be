import type { DbClient } from "@/db";
import { LedgerPayoutService } from "@/services/payout.service";
import { executeEscrowSettlement } from "@/services/settlement.service";
import {
  EscrowConflictError,
  EscrowForbiddenError,
  EscrowInspectionNotFoundError,
  EscrowNotFoundError,
  EscrowValidationError,
} from "./escrows.errors";
import {
  findEscrowWithContractStrict,
  findInspectionById,
  saveEscrowSettlementProposal,
} from "./escrows.repository";

export async function proposeEscrowSettlement(
  db: DbClient,
  input: {
    escrowId: string;
    userId: string;
    deductionAmount: number;
    reason: string;
    inspectionId?: string;
  },
) {
  const row = await findEscrowWithContractStrict(db, input.escrowId);
  if (!row) throw new EscrowNotFoundError();

  const { escrow, contract } = row;
  if (contract.landlordId !== input.userId) {
    throw new EscrowForbiddenError(
      "Forbidden: only the landlord can propose settlement",
    );
  }
  if (escrow.status !== "held") {
    throw new EscrowConflictError(
      `Escrow must be held (current: ${escrow.status})`,
    );
  }
  if (
    escrow.settlementStatus === "disputed" ||
    escrow.settlementStatus === "settled"
  ) {
    throw new EscrowConflictError(
      `Cannot propose settlement when status is '${escrow.settlementStatus}'`,
    );
  }
  if (
    input.deductionAmount < 0 ||
    input.deductionAmount > contract.depositAmount
  ) {
    throw new EscrowValidationError(
      `Deduction amount must be between 0 and ${contract.depositAmount}`,
    );
  }

  if (input.inspectionId) {
    const inspection = await findInspectionById(db, input.inspectionId);
    if (!inspection) throw new EscrowInspectionNotFoundError();
    if (inspection.propertyId !== contract.propertyId) {
      throw new EscrowValidationError(
        "Inspection does not belong to this contract property",
      );
    }
  }

  const refundAmount = contract.depositAmount - input.deductionAmount;
  const now = new Date();
  const trimmedReason = input.reason.trim();

  await saveEscrowSettlementProposal(db, input.escrowId, {
    proposedDeductionAmount: input.deductionAmount,
    proposedRefundAmount: refundAmount,
    proposedReason: trimmedReason,
    proposedInspectionId: input.inspectionId ?? null,
    now,
  });

  return {
    escrowId: input.escrowId,
    settlementStatus: "proposed" as const,
    proposedDeductionAmount: input.deductionAmount,
    proposedRefundAmount: refundAmount,
    proposedReason: trimmedReason,
    proposedInspectionId: input.inspectionId ?? null,
    proposedAt: now.toISOString(),
  };
}

export async function acceptEscrowSettlement(
  db: DbClient,
  input: { escrowId: string; userId: string },
) {
  const row = await findEscrowWithContractStrict(db, input.escrowId);
  if (!row) throw new EscrowNotFoundError();

  const { escrow, contract } = row;
  if (contract.tenantId !== input.userId) {
    throw new EscrowForbiddenError(
      "Forbidden: only the tenant can accept settlement",
    );
  }
  if (escrow.settlementStatus !== "proposed") {
    throw new EscrowValidationError(
      `Settlement is not awaiting acceptance (current: ${escrow.settlementStatus})`,
    );
  }

  const result = await executeEscrowSettlement(db, new LedgerPayoutService(), {
    escrowId: input.escrowId,
    deductionAmount: escrow.proposedDeductionAmount ?? 0,
  });

  return {
    escrowId: result.escrow.id,
    contractId: result.escrow.contractId,
    status: result.escrow.status,
    settlementStatus: result.escrow.settlementStatus,
    settledDeductionAmount: result.escrow.settledDeductionAmount,
    settledRefundAmount: result.escrow.settledRefundAmount,
    releasedAt: result.escrow.releasedAt,
  };
}
