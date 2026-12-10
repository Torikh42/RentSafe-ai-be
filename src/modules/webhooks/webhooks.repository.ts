import { desc, eq } from "drizzle-orm";
import type { DbClient } from "@/db";
import { contracts, escrows, payments } from "@/db/schema";

export const findEscrowByOrderId = async (db: DbClient, orderId: string) => {
  return db.query.escrows.findFirst({
    where: eq(escrows.midtransOrderId, orderId),
  });
};

/**
 * Re-reads the escrow with a row lock (`FOR UPDATE`). Must be called inside a
 * transaction so concurrent webhooks for the same order are serialised.
 */
export const lockEscrowByOrderId = async (db: DbClient, orderId: string) => {
  const [row] = await db
    .select()
    .from(escrows)
    .where(eq(escrows.midtransOrderId, orderId))
    .for("update")
    .limit(1);
  return row;
};

export const updateEscrowStatusById = async (
  db: DbClient,
  escrowId: string,
  status:
    | "pending"
    | "held"
    | "disbursing"
    | "released"
    | "refunded"
    | "failed",
) => {
  await db
    .update(escrows)
    .set({ status, updatedAt: new Date() })
    .where(eq(escrows.id, escrowId));
};

export const findExistingWebhookPayment = async (
  db: DbClient,
  escrowId: string,
  transactionId?: string,
) => {
  const [row] = transactionId
    ? await db
        .select()
        .from(payments)
        .where(eq(payments.midtransTransactionId, transactionId))
        .limit(1)
    : await db
        .select()
        .from(payments)
        .where(eq(payments.escrowId, escrowId))
        .orderBy(desc(payments.createdAt))
        .limit(1);
  return row ?? null;
};

export const updatePaymentRecord = async (
  db: DbClient,
  paymentId: string,
  values: {
    status: "pending" | "success" | "failed";
    midtransTransactionId: string | null;
    paymentMethod: string | null;
    paidAt: Date | null;
  },
) => {
  await db.update(payments).set(values).where(eq(payments.id, paymentId));
};

export const insertPaymentRecord = async (
  db: DbClient,
  values: {
    id: string;
    escrowId: string;
    type: "deposit" | "rent" | "refund" | "deduction";
    amount: number;
    status: "pending" | "success" | "failed";
    midtransTransactionId: string | null;
    paymentMethod: string | null;
    paidAt: Date | null;
  },
) => {
  await db.insert(payments).values(values);
};

export const findContractById = async (db: DbClient, contractId: string) => {
  return db.query.contracts.findFirst({
    where: eq(contracts.id, contractId),
  });
};

export const activateContract = async (db: DbClient, contractId: string) => {
  await db
    .update(contracts)
    .set({ status: "active", updatedAt: new Date() })
    .where(eq(contracts.id, contractId));
};
