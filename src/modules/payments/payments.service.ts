import type { DbClient } from "@/db";
import { findPaymentsByUser } from "./payments.repository";

export async function getUserPayments(db: DbClient, userId: string) {
  const results = await findPaymentsByUser(db, userId);

  return results.map((row) => ({
    ...row.payment,
    escrow: row.escrow
      ? {
          ...row.escrow,
          contract: row.contract
            ? {
                propertyId: row.contract.propertyId,
                tenantId: row.contract.tenantId,
                landlordId: row.contract.landlordId,
              }
            : undefined,
        }
      : undefined,
  }));
}
