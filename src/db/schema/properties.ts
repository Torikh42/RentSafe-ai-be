import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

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
  (table) => ({
    landlordIdIdx: index("properties_landlord_id_idx").on(table.landlordId),
    searchIdx: index("properties_search_idx").using(
      "gin",
      sql`to_tsvector('simple', ${table.name} || ' ' || ${table.address})`,
    ),
  }),
);
