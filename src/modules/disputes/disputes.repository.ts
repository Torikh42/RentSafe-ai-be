import { and, asc, desc, eq, ne, or } from "drizzle-orm";
import type { DbClient } from "@/db";
import {
  contracts,
  disputeEvidence,
  disputeMessages,
  disputeVerdicts,
  disputes,
  escrows,
  inspections,
} from "@/db/schema";

export type DisputeStatusFilter =
  | "open"
  | "mediating"
  | "verdict_given"
  | "accepted"
  | "escalated"
  | "closed";

export const findContractById = async (db: DbClient, contractId: string) => {
  return db.query.contracts.findFirst({ where: eq(contracts.id, contractId) });
};

export const findHeldEscrowByContract = async (
  db: DbClient,
  contractId: string,
) => {
  return db.query.escrows.findFirst({
    where: and(eq(escrows.contractId, contractId), eq(escrows.status, "held")),
  });
};

export const findActiveDisputeByEscrow = async (
  db: DbClient,
  escrowId: string,
) => {
  return db.query.disputes.findFirst({
    where: and(eq(disputes.escrowId, escrowId), ne(disputes.status, "closed")),
  });
};

export const findInspectionById = async (
  db: DbClient,
  inspectionId: string,
) => {
  return db.query.inspections.findFirst({
    where: eq(inspections.id, inspectionId),
  });
};

export const createDisputeRecord = async (
  db: DbClient,
  values: {
    id: string;
    contractId: string;
    escrowId: string;
    inspectionId: string | null;
    initiatedBy: string;
    reason: string;
    now: Date;
  },
) => {
  const [created] = await db
    .insert(disputes)
    .values({
      id: values.id,
      contractId: values.contractId,
      escrowId: values.escrowId,
      inspectionId: values.inspectionId,
      initiatedBy: values.initiatedBy,
      reason: values.reason,
      status: "open",
      mediationRound: 0,
      createdAt: values.now,
      updatedAt: values.now,
    })
    .returning();

  await db
    .update(escrows)
    .set({ settlementStatus: "disputed", updatedAt: values.now })
    .where(eq(escrows.id, values.escrowId));

  return created;
};

export const findDisputesByRole = async (
  db: DbClient,
  userId: string,
  role: string,
  status?: DisputeStatusFilter,
) => {
  if (role === "admin") {
    return db
      .select({ dispute: disputes })
      .from(disputes)
      .where(status ? eq(disputes.status, status) : undefined)
      .orderBy(desc(disputes.updatedAt));
  }

  return db
    .select({ dispute: disputes })
    .from(disputes)
    .innerJoin(contracts, eq(disputes.contractId, contracts.id))
    .where(
      and(
        or(eq(contracts.tenantId, userId), eq(contracts.landlordId, userId)),
        status ? eq(disputes.status, status) : undefined,
      ),
    )
    .orderBy(desc(disputes.updatedAt));
};

export const loadDisputeBundle = async (db: DbClient, disputeId: string) => {
  const [row] = await db
    .select({ dispute: disputes, contract: contracts, escrow: escrows })
    .from(disputes)
    .innerJoin(contracts, eq(disputes.contractId, contracts.id))
    .innerJoin(escrows, eq(disputes.escrowId, escrows.id))
    .where(eq(disputes.id, disputeId))
    .limit(1);
  return row ?? null;
};

export const findDisputeThreadData = async (
  db: DbClient,
  disputeId: string,
) => {
  const [messages, evidence, verdicts] = await Promise.all([
    db
      .select()
      .from(disputeMessages)
      .where(eq(disputeMessages.disputeId, disputeId))
      .orderBy(asc(disputeMessages.createdAt)),
    db
      .select()
      .from(disputeEvidence)
      .where(eq(disputeEvidence.disputeId, disputeId))
      .orderBy(asc(disputeEvidence.createdAt)),
    db
      .select()
      .from(disputeVerdicts)
      .where(eq(disputeVerdicts.disputeId, disputeId))
      .orderBy(asc(disputeVerdicts.round)),
  ]);
  return { messages, evidence, verdicts };
};

export const findPropertyInspections = async (
  db: DbClient,
  propertyId: string,
) => {
  return db
    .select()
    .from(inspections)
    .where(eq(inspections.propertyId, propertyId))
    .orderBy(desc(inspections.createdAt));
};

export const insertMessage = async (
  db: DbClient,
  values: typeof disputeMessages.$inferInsert,
) => {
  const [created] = await db.insert(disputeMessages).values(values).returning();
  return created;
};

export const insertEvidence = async (
  db: DbClient,
  values: typeof disputeEvidence.$inferInsert,
) => {
  const [created] = await db.insert(disputeEvidence).values(values).returning();
  return created;
};

export const insertVerdict = async (
  db: DbClient,
  values: typeof disputeVerdicts.$inferInsert,
) => {
  const [created] = await db.insert(disputeVerdicts).values(values).returning();
  return created;
};

export const findLatestVerdict = async (db: DbClient, disputeId: string) => {
  const [latest] = await db
    .select()
    .from(disputeVerdicts)
    .where(eq(disputeVerdicts.disputeId, disputeId))
    .orderBy(desc(disputeVerdicts.round))
    .limit(1);
  return latest ?? null;
};

export const updateDisputeState = async (
  db: DbClient,
  disputeId: string,
  values: Partial<typeof disputes.$inferInsert>,
) => {
  const [updated] = await db
    .update(disputes)
    .set(values)
    .where(eq(disputes.id, disputeId))
    .returning();
  return updated;
};
