import { desc, eq, or } from "drizzle-orm";
import type { DbClient } from "@/db";
import { contracts, escrows, payments } from "@/db/schema";

export const findPaymentsByUser = async (db: DbClient, userId: string) => {
  return db
    .select({
      payment: payments,
      escrow: escrows,
      contract: contracts,
    })
    .from(payments)
    .leftJoin(escrows, eq(payments.escrowId, escrows.id))
    .leftJoin(contracts, eq(escrows.contractId, contracts.id))
    .where(or(eq(contracts.tenantId, userId), eq(contracts.landlordId, userId)))
    .orderBy(desc(payments.createdAt));
};
