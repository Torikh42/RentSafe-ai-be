import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { users } from "./auth";
import { properties } from "./properties";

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
  (table) => ({
    propertyIdIdx: index("bookings_property_id_idx").on(table.propertyId),
    userIdIdx: index("bookings_user_id_idx").on(table.userId),
    statusIdx: index("bookings_status_idx").on(table.status),
  }),
);
