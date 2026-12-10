import { ulid } from "ulid";
import type { DbClient } from "@/db";
import { logger } from "@/lib/logger";
import { verifySignature } from "@/services/midtrans.service";
import {
  activateContract,
  findContractById,
  findEscrowByOrderId,
  findExistingWebhookPayment,
  insertPaymentRecord,
  lockEscrowByOrderId,
  updateEscrowStatusById,
  updatePaymentRecord,
} from "./webhooks.repository";
import { type PaymentStatus, resolveMidtransStatuses } from "./webhooks.status";

export interface MidtransWebhookPayload {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
  transaction_id?: string;
  payment_type?: string;
}

type EscrowRow = NonNullable<Awaited<ReturnType<typeof findEscrowByOrderId>>>;

async function syncWebhookPaymentRecord(
  db: DbClient,
  escrow: EscrowRow,
  paymentStatus: PaymentStatus,
  payload: MidtransWebhookPayload,
) {
  const transactionId = payload.transaction_id;
  const existing = await findExistingWebhookPayment(
    db,
    escrow.id,
    transactionId,
  );
  const paidAt = paymentStatus === "success" ? new Date() : null;

  if (existing) {
    await updatePaymentRecord(db, existing.id, {
      status: paymentStatus,
      midtransTransactionId: transactionId ?? existing.midtransTransactionId,
      paymentMethod: payload.payment_type ?? existing.paymentMethod,
      paidAt: paidAt ?? existing.paidAt,
    });
    return;
  }

  await insertPaymentRecord(db, {
    id: ulid(),
    escrowId: escrow.id,
    type: "deposit",
    amount: escrow.amount,
    status: paymentStatus,
    midtransTransactionId: transactionId ?? null,
    paymentMethod: payload.payment_type ?? null,
    paidAt,
  });
}

async function activateContractOnPaymentSuccess(
  db: DbClient,
  contractId: string,
  requestId?: string,
) {
  const contract = await findContractById(db, contractId);
  logger.info("webhook.midtrans.contract_checked", {
    requestId,
    contractId,
    status: contract?.status,
  });

  if (!contract) return;
  if (contract.status === "pending_payment") {
    await activateContract(db, contract.id);
    logger.info("webhook.midtrans.contract_activated", {
      requestId,
      contractId: contract.id,
    });
    return;
  }

  logger.warn("webhook.midtrans.unexpected_contract_status", {
    requestId,
    contractId: contract.id,
    status: contract.status,
  });
}

export async function processMidtransWebhook(
  db: DbClient,
  midtransConfig: { serverKey: string; isProduction: boolean },
  payload: MidtransWebhookPayload,
  requestId?: string,
): Promise<{
  statusCode: 200 | 400 | 404;
  status: "success" | "error";
  message: string;
}> {
  const {
    order_id: orderId,
    status_code: statusCode,
    gross_amount: grossAmount,
    signature_key: signatureKey,
  } = payload;

  if (!orderId || !statusCode || !grossAmount || !signatureKey) {
    return {
      statusCode: 400,
      status: "error",
      message: "Invalid payload fields",
    };
  }

  const isValid = await verifySignature(
    midtransConfig,
    orderId,
    statusCode,
    grossAmount,
    signatureKey,
  );
  if (!isValid) {
    logger.warn("webhook.midtrans.invalid_signature", { requestId, orderId });
    return {
      statusCode: 400,
      status: "error",
      message: "Signature verification failed",
    };
  }

  const escrow = await findEscrowByOrderId(db, orderId);
  if (!escrow) {
    logger.error("webhook.midtrans.escrow_not_found", { requestId, orderId });
    return { statusCode: 404, status: "error", message: "Escrow not found" };
  }

  // The signature covers gross_amount, but it must also match what we billed.
  if (Number(grossAmount) !== escrow.amount) {
    logger.error("webhook.midtrans.amount_mismatch", {
      requestId,
      orderId,
      expected: escrow.amount,
      received: grossAmount,
    });
    return {
      statusCode: 400,
      status: "error",
      message: "Gross amount mismatch",
    };
  }

  // Escrow row update, payment ledger and contract activation commit together
  // or not at all; the row lock serialises concurrent/duplicate notifications.
  return db.transaction(async (tx) => {
    const locked = await lockEscrowByOrderId(tx, orderId);
    if (!locked) {
      return {
        statusCode: 404 as const,
        status: "error" as const,
        message: "Escrow not found",
      };
    }

    // Only a pending escrow may be driven by Midtrans. Held/released/refunded/
    // failed are terminal for this webhook, so late or duplicate notifications
    // (e.g. a stale `pending` or `expire`) must not regress them.
    if (locked.status !== "pending") {
      logger.info("webhook.midtrans.ignored_non_pending", {
        requestId,
        orderId,
        escrowStatus: locked.status,
        transactionStatus: payload.transaction_status,
      });
      return {
        statusCode: 200 as const,
        status: "success" as const,
        message: "Webhook ignored",
      };
    }

    const { escrowStatus, paymentStatus } = resolveMidtransStatuses(
      locked.status,
      payload.transaction_status,
      payload.fraud_status,
    );

    await updateEscrowStatusById(tx, locked.id, escrowStatus);
    await syncWebhookPaymentRecord(tx, locked, paymentStatus, payload);

    if (paymentStatus === "success") {
      await activateContractOnPaymentSuccess(tx, locked.contractId, requestId);
    }

    return {
      statusCode: 200 as const,
      status: "success" as const,
      message: "Webhook processed",
    };
  });
}
