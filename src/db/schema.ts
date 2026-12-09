import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull(),
  image: text("image"),
  password: text("password"), // nullable for OAuth users
  role: text("role", { enum: ["tenant", "landlord", "admin"] })
    .default("tenant")
    .notNull(),
  createdAt: timestamp("createdAt").notNull(),
  updatedAt: timestamp("updatedAt").notNull(),
});

export const properties = pgTable(
  "properties",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    address: text("address").notNull(),
    price: integer("price").notNull(),
    description: text("description"),
    image: text("image"), // keep for backward compatibility
    type: text("type", { enum: ["kos", "apartemen"] })
      .default("kos")
      .notNull(),
    rooms: integer("rooms").default(1).notNull(),
    facilities: text("facilities").array(),
    images: text("images").array(),

    available: boolean("available").default(true).notNull(),
    landlordId: text("landlord_id")
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => {
    return {
      landlordIdIdx: index("properties_landlord_id_idx").on(table.landlordId),
      searchIdx: index("properties_search_idx").using(
        "gin",
        sql`to_tsvector('simple', ${table.name} || ' ' || ${table.address})`,
      ),
    };
  },
);

export const bookings = pgTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id")
      .references(() => properties.id)
      .notNull(),
    userId: text("user_id")
      .references(() => users.id)
      .notNull(),
    startDate: timestamp("start_date").notNull(),
    endDate: timestamp("end_date").notNull(),
    status: text("status", {
      enum: ["pending", "approved", "rejected", "cancelled", "completed"],
    })
      .default("pending")
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => {
    return {
      propertyIdIdx: index("bookings_property_id_idx").on(table.propertyId),
      userIdIdx: index("bookings_user_id_idx").on(table.userId),
      statusIdx: index("bookings_status_idx").on(table.status),
    };
  },
);

// Better Auth tables
export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expiresAt").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("createdAt").notNull(),
    updatedAt: timestamp("updatedAt").notNull(),
    ipAddress: text("ipAddress"),
    userAgent: text("userAgent"),
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => {
    return {
      userIdIdx: index("session_user_id_idx").on(table.userId),
    };
  },
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("accountId").notNull(),
    providerId: text("providerId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => users.id),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
    refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("createdAt").notNull(),
    updatedAt: timestamp("updatedAt").notNull(),
  },
  (table) => {
    return {
      userIdIdx: index("account_user_id_idx").on(table.userId),
    };
  },
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull(),
});

export const contracts = pgTable(
  "contracts",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id")
      .references(() => properties.id)
      .notNull(),
    tenantId: text("tenant_id")
      .references(() => users.id)
      .notNull(),
    landlordId: text("landlord_id")
      .references(() => users.id)
      .notNull(),
    bookingId: text("booking_id")
      .references(() => bookings.id)
      .notNull(),
    startDate: timestamp("start_date").notNull(),
    endDate: timestamp("end_date").notNull(),
    depositAmount: integer("deposit_amount").notNull(),
    monthlyRent: integer("monthly_rent").notNull(),
    contractText: text("contract_text"),
    fairnessScore: integer("fairness_score"),
    status: text("status", {
      enum: [
        "draft",
        "pending_signature",
        "pending_payment",
        "active",
        "completed",
        "expired",
        "terminated",
      ],
    })
      .default("draft")
      .notNull(),
    signedByTenant: boolean("signed_by_tenant").default(false).notNull(),
    signedByLandlord: boolean("signed_by_landlord").default(false).notNull(),
    signedAt: timestamp("signed_at"),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => {
    return {
      propertyIdIdx: index("contracts_property_id_idx").on(table.propertyId),
      tenantIdIdx: index("contracts_tenant_id_idx").on(table.tenantId),
      landlordIdIdx: index("contracts_landlord_id_idx").on(table.landlordId),
      bookingIdIdx: index("contracts_booking_id_idx").on(table.bookingId),
    };
  },
);

export const inspections = pgTable(
  "inspections",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id")
      .references(() => properties.id)
      .notNull(),
    contractId: text("contract_id").references(() => contracts.id),
    landlordId: text("landlord_id")
      .references(() => users.id)
      .notNull(),
    type: text("type", { enum: ["pre", "post"] }).notNull(),
    referenceInspectionId: text("reference_inspection_id"),
    comparisonReport: text("comparison_report"),
    summary: text("summary"),
    status: text("status", { enum: ["pending", "completed", "failed"] })
      .default("pending")
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => {
    return {
      propertyIdIdx: index("inspections_property_id_idx").on(table.propertyId),
      contractIdIdx: index("inspections_contract_id_idx").on(table.contractId),
      landlordIdIdx: index("inspections_landlord_id_idx").on(table.landlordId),
    };
  },
);

export const inspectionImages = pgTable(
  "inspection_images",
  {
    id: text("id").primaryKey(),
    inspectionId: text("inspection_id")
      .references(() => inspections.id)
      .notNull(),
    url: text("url").notNull(),
    aiAnalysis: text("ai_analysis"),
  },
  (table) => {
    return {
      inspectionIdIdx: index("inspection_images_inspection_id_idx").on(
        table.inspectionId,
      ),
    };
  },
);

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
  (table) => {
    return {
      contractIdIdx: index("escrows_contract_id_idx").on(table.contractId),
      midtransOrderIdIdx: index("escrows_midtrans_order_id_idx").on(
        table.midtransOrderId,
      ),
    };
  },
);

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
  (table) => {
    return {
      escrowIdIdx: index("payments_escrow_id_idx").on(table.escrowId),
    };
  },
);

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
  (table) => {
    return {
      contractIdIdx: index("disputes_contract_id_idx").on(table.contractId),
      escrowIdIdx: index("disputes_escrow_id_idx").on(table.escrowId),
      statusIdx: index("disputes_status_idx").on(table.status),
    };
  },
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
  (table) => {
    return {
      disputeIdIdx: index("dispute_messages_dispute_id_idx").on(
        table.disputeId,
      ),
    };
  },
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
  (table) => {
    return {
      disputeIdIdx: index("dispute_evidence_dispute_id_idx").on(
        table.disputeId,
      ),
    };
  },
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
  (table) => {
    return {
      disputeIdIdx: index("dispute_verdicts_dispute_id_idx").on(
        table.disputeId,
      ),
    };
  },
);
