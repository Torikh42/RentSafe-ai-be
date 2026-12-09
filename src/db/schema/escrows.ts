import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { contracts } from "./contracts";
import { inspections } from "./inspections";

export const escrows = pgTable(
  "escrows",
  {
    id: text("id").primaryKey(),
    contractId: text("contract_id")
      .references(() => contracts.id)
      .notNull(),
    amount: integer("amount").notNull(),
    fee: integer("fee").default(0).notNull(),
    status: text("status", {
      enum: ["pending", "held", "disbursing", "released", "refunded", "failed"],
    })
      .default("pending")
      .notNull(),
    settlementStatus: text("settlement_status", {
      enum: ["none", "proposed", "disputed", "settled"],
    })
      .default("none")
      .notNull(),
    proposedDeductionAmount: integer("proposed_deduction_amount"),
    proposedRefundAmount: integer("proposed_refund_amount"),
    proposedReason: text("proposed_reason"),
    proposedInspectionId: text("proposed_inspection_id").references(
      () => inspections.id,
    ),
    proposedAt: timestamp("proposed_at"),
    settledDeductionAmount: integer("settled_deduction_amount"),
    settledRefundAmount: integer("settled_refund_amount"),
    midtransOrderId: text("midtrans_order_id"),
    paymentUrl: text("payment_url"),
    snapToken: text("snap_token"),
    releasedAt: timestamp("released_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    contractIdIdx: index("escrows_contract_id_idx").on(table.contractId),
    midtransOrderIdIdx: index("escrows_midtrans_order_id_idx").on(
      table.midtransOrderId,
    ),
  }),
);
