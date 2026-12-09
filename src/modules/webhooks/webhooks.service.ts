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
  updateEscrowStatusById,
  updatePaymentRecord,
} from "./webhooks.repository";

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
type PaymentStatus = "pending" | "success" | "failed";

function resolveMidtransStatuses(
  currentEscrowStatus: EscrowRow["status"],
  txStatus?: string,
  fraudStatus?: string,
): { escrowStatus: EscrowRow["status"]; paymentStatus: PaymentStatus } {
  if (txStatus === "capture") {
    return fraudStatus === "accept"
      ? { escrowStatus: "held", paymentStatus: "success" }
      : { escrowStatus: "pending", paymentStatus: "pending" };
  }
  if (txStatus === "settlement") {
    return { escrowStatus: "held", paymentStatus: "success" };
  }
  if (txStatus === "cancel" || txStatus === "deny" || txStatus === "expire") {
    return { escrowStatus: "failed", paymentStatus: "failed" };
  }
  if (txStatus === "pending") {
    return { escrowStatus: "pending", paymentStatus: "pending" };
  }
  return { escrowStatus: currentEscrowStatus, paymentStatus: "pending" };
}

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

  const { escrowStatus, paymentStatus } = resolveMidtransStatuses(
    escrow.status,
    payload.transaction_status,
    payload.fraud_status,
  );

  await updateEscrowStatusById(db, escrow.id, escrowStatus);
  await syncWebhookPaymentRecord(db, escrow, paymentStatus, payload);

  if (paymentStatus === "success") {
    await activateContractOnPaymentSuccess(db, escrow.contractId, requestId);
  }

  return { statusCode: 200, status: "success", message: "Webhook processed" };
}
