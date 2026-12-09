import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { contracts } from "./contracts";
import { escrows } from "./escrows";
import { inspections } from "./inspections";

export const disputes = pgTable(
  "disputes",
  {
    id: text("id").primaryKey(),
    contractId: text("contract_id")
      .references(() => contracts.id)
      .notNull(),
    escrowId: text("escrow_id")
      .references(() => escrows.id)
      .notNull(),
    inspectionId: text("inspection_id").references(() => inspections.id),
    initiatedBy: text("initiated_by")
      .references(() => users.id)
      .notNull(),
    reason: text("reason").notNull(),
    status: text("status", {
      enum: [
        "open",
        "mediating",
        "verdict_given",
        "accepted",
        "escalated",
        "closed",
      ],
    })
      .default("open")
      .notNull(),
    mediationRound: integer("mediation_round").default(0).notNull(),
    acceptedByTenant: boolean("accepted_by_tenant").default(false).notNull(),
    acceptedByLandlord: boolean("accepted_by_landlord")
      .default(false)
      .notNull(),
    escalatedAt: timestamp("escalated_at"),
    resolvedAt: timestamp("resolved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    contractIdIdx: index("disputes_contract_id_idx").on(table.contractId),
    escrowIdIdx: index("disputes_escrow_id_idx").on(table.escrowId),
    statusIdx: index("disputes_status_idx").on(table.status),
  }),
);

export const disputeMessages = pgTable(
  "dispute_messages",
  {
    id: text("id").primaryKey(),
    disputeId: text("dispute_id")
      .references(() => disputes.id)
      .notNull(),
    userId: text("user_id")
      .references(() => users.id)
      .notNull(),
    round: integer("round").notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    disputeIdIdx: index("dispute_messages_dispute_id_idx").on(table.disputeId),
  }),
);

export const disputeEvidence = pgTable(
  "dispute_evidence",
  {
    id: text("id").primaryKey(),
    disputeId: text("dispute_id")
      .references(() => disputes.id)
      .notNull(),
    submittedBy: text("submitted_by")
      .references(() => users.id)
      .notNull(),
    round: integer("round").notNull(),
    evidenceType: text("evidence_type", {
      enum: ["photo", "document"],
    }).notNull(),
    url: text("url").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    disputeIdIdx: index("dispute_evidence_dispute_id_idx").on(table.disputeId),
  }),
);

export const disputeVerdicts = pgTable(
  "dispute_verdicts",
  {
    id: text("id").primaryKey(),
    disputeId: text("dispute_id")
      .references(() => disputes.id)
      .notNull(),
    round: integer("round").notNull(),
    issuedBy: text("issued_by", { enum: ["ai", "admin"] }).notNull(),
    issuedByUserId: text("issued_by_user_id").references(() => users.id),
    deductionAmount: integer("deduction_amount").notNull(),
    refundAmount: integer("refund_amount").notNull(),
    reasoning: text("reasoning").notNull(),
    confidenceScore: integer("confidence_score").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    disputeIdIdx: index("dispute_verdicts_dispute_id_idx").on(table.disputeId),
  }),
);
