import { ulid } from "ulid";

export interface PayoutRequest {
  escrowId: string;
  contractId: string;
  tenantId: string;
  landlordId: string;
  deductionAmount: number;
  refundAmount: number;
}

export interface PayoutReceipt {
  referenceId: string;
  mode: "ledger" | "midtrans_iris";
  executedAt: Date;
}

/**
 * Abstraction for escrow deposit disbursement (ledger today, Midtrans Iris later).
 */
export interface PayoutService {
  disburse(request: PayoutRequest): Promise<PayoutReceipt>;
}

/**
 * Ledger-backed settlement disbursement adapter (ADR-0001).
 */
export class LedgerPayoutService implements PayoutService {
  async disburse(_request: PayoutRequest): Promise<PayoutReceipt> {
    return {
      referenceId: `LEDGER-${ulid()}`,
      mode: "ledger",
      executedAt: new Date(),
    };
  }
}
