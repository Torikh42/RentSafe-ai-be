import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { escrows } from "./escrows";

export const payments = pgTable(
  "payments",
  {
    id: text("id").primaryKey(),
    escrowId: text("escrow_id")
      .references(() => escrows.id)
      .notNull(),
    type: text("type", {
      enum: ["deposit", "rent", "refund", "deduction"],
    }).notNull(),
    amount: integer("amount").notNull(),
    status: text("status", { enum: ["pending", "success", "failed"] })
      .default("pending")
      .notNull(),
    midtransTransactionId: text("midtrans_transaction_id"),
    paymentMethod: text("payment_method"),
    paidAt: timestamp("paid_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    escrowIdIdx: index("payments_escrow_id_idx").on(table.escrowId),
  }),
);
