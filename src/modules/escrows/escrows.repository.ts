import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { DbClient } from "@/db";
import { contracts, escrows, inspections, users } from "@/db/schema";

export const findContractWithTenantForPayment = async (
  db: DbClient,
  contractId: string,
) => {
  const [row] = await db
    .select({ contract: contracts, tenant: users })
    .from(contracts)
    .innerJoin(users, eq(contracts.tenantId, users.id))
    .where(eq(contracts.id, contractId))
    .limit(1);
  return row ?? null;
};

export const findPendingEscrowByContract = async (
  db: DbClient,
  contractId: string,
) => {
  return db.query.escrows.findFirst({
    where: and(
      eq(escrows.contractId, contractId),
      eq(escrows.status, "pending"),
    ),
  });
};

export const insertPendingEscrow = async (
  db: DbClient,
  values: {
    id: string;
    contractId: string;
    amount: number;
    fee: number;
    midtransOrderId: string;
    paymentUrl: string;
    snapToken: string;
  },
) => {
  await db.insert(escrows).values({ ...values, status: "pending" });
};

export const findContractIdsForUser = async (db: DbClient, userId: string) => {
  const rows = await db.query.contracts.findMany({
    where: (table) =>
      or(eq(table.tenantId, userId), eq(table.landlordId, userId)),
    columns: { id: true },
  });
  return rows.map((r) => r.id);
};

export const findEscrowsByContractIds = async (
  db: DbClient,
  contractIds: string[],
) => {
  return db.query.escrows.findMany({
    where: (table) => inArray(table.contractId, contractIds),
    orderBy: (table) => [desc(table.createdAt)],
  });
};

export const findEscrowDetailWithContract = async (
  db: DbClient,
  escrowId: string,
) => {
  const [row] = await db
    .select({ escrow: escrows, contract: contracts })
    .from(escrows)
    .leftJoin(contracts, eq(escrows.contractId, contracts.id))
    .where(eq(escrows.id, escrowId));
  return row ?? null;
};

export const findEscrowWithContractStrict = async (
  db: DbClient,
  escrowId: string,
) => {
  const [row] = await db
    .select({ escrow: escrows, contract: contracts })
    .from(escrows)
    .innerJoin(contracts, eq(escrows.contractId, contracts.id))
    .where(eq(escrows.id, escrowId))
    .limit(1);
  return row ?? null;
};

export const findInspectionById = async (
  db: DbClient,
  inspectionId: string,
) => {
  return db.query.inspections.findFirst({
    where: eq(inspections.id, inspectionId),
  });
};

export const saveEscrowSettlementProposal = async (
  db: DbClient,
  escrowId: string,
  values: {
    proposedDeductionAmount: number;
    proposedRefundAmount: number;
    proposedReason: string;
    proposedInspectionId: string | null;
    now: Date;
  },
) => {
  await db
    .update(escrows)
    .set({
      settlementStatus: "proposed",
      proposedDeductionAmount: values.proposedDeductionAmount,
      proposedRefundAmount: values.proposedRefundAmount,
      proposedReason: values.proposedReason,
      proposedInspectionId: values.proposedInspectionId,
      proposedAt: values.now,
      updatedAt: values.now,
    })
    .where(eq(escrows.id, escrowId));
};
