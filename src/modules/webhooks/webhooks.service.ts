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

  const txStatus = payload.transaction_status;
  const fraudStatus = payload.fraud_status;

  let newStatus: typeof escrow.status = escrow.status;
  let paymentStatus: "pending" | "success" | "failed" = "pending";

  if (txStatus === "capture") {
    newStatus = fraudStatus === "accept" ? "held" : "pending";
    paymentStatus = fraudStatus === "accept" ? "success" : "pending";
  } else if (txStatus === "settlement") {
    newStatus = "held";
    paymentStatus = "success";
  } else if (
    txStatus === "cancel" ||
    txStatus === "deny" ||
    txStatus === "expire"
  ) {
    newStatus = "failed";
    paymentStatus = "failed";
  } else if (txStatus === "pending") {
    newStatus = "pending";
    paymentStatus = "pending";
  }

  await updateEscrowStatusById(db, escrow.id, newStatus);

  const transactionId = payload.transaction_id;
  const existing = await findExistingWebhookPayment(
    db,
    escrow.id,
    transactionId,
  );

  if (existing) {
    await updatePaymentRecord(db, existing.id, {
      status: paymentStatus,
      midtransTransactionId: transactionId ?? existing.midtransTransactionId,
      paymentMethod: payload.payment_type ?? existing.paymentMethod,
      paidAt: paymentStatus === "success" ? new Date() : existing.paidAt,
    });
  } else {
    await insertPaymentRecord(db, {
      id: ulid(),
      escrowId: escrow.id,
      type: "deposit",
      amount: escrow.amount,
      status: paymentStatus,
      midtransTransactionId: transactionId ?? null,
      paymentMethod: payload.payment_type ?? null,
      paidAt: paymentStatus === "success" ? new Date() : null,
    });
  }

  if (paymentStatus === "success") {
    const contract = await findContractById(db, escrow.contractId);
    logger.info("webhook.midtrans.contract_checked", {
      requestId,
      contractId: escrow.contractId,
      status: contract?.status,
    });

    if (contract && contract.status === "pending_payment") {
      await activateContract(db, contract.id);
      logger.info("webhook.midtrans.contract_activated", {
        requestId,
        contractId: contract.id,
      });
    } else if (contract) {
      logger.warn("webhook.midtrans.unexpected_contract_status", {
        requestId,
        contractId: contract.id,
        status: contract.status,
      });
    }
  }

  return { statusCode: 200, status: "success", message: "Webhook processed" };
}
