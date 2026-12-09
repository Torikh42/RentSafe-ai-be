import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { bookings } from "./bookings";
import { properties } from "./properties";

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
  (table) => ({
    propertyIdIdx: index("contracts_property_id_idx").on(table.propertyId),
    tenantIdIdx: index("contracts_tenant_id_idx").on(table.tenantId),
    landlordIdIdx: index("contracts_landlord_id_idx").on(table.landlordId),
    bookingIdIdx: index("contracts_booking_id_idx").on(table.bookingId),
  }),
);
