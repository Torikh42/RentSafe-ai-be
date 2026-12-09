import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { users } from "./auth";
import { contracts } from "./contracts";
import { properties } from "./properties";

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
  (table) => ({
    propertyIdIdx: index("inspections_property_id_idx").on(table.propertyId),
    contractIdIdx: index("inspections_contract_id_idx").on(table.contractId),
    landlordIdIdx: index("inspections_landlord_id_idx").on(table.landlordId),
  }),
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
  (table) => ({
    inspectionIdIdx: index("inspection_images_inspection_id_idx").on(
      table.inspectionId,
    ),
  }),
);
