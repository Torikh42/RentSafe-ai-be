import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { DbClient } from "@/db";
import { properties, users } from "@/db/schema";

export interface InsertPropertyInput {
  id: string;
  landlordId: string;
  name: string;
  address: string;
  price: number;
  description?: string;
  image?: string;
  type: "kos" | "apartemen";
  rooms: number;
  facilities: string[];
  images: string[];
  available: boolean;
}

export interface PropertySearchFilters {
  minPrice?: number;
  maxPrice?: number;
  available?: boolean;
}

export const insertProperty = async (
  db: DbClient,
  input: InsertPropertyInput,
) => {
  const [property] = await db.insert(properties).values(input).returning();
  return property;
};

export const findPropertiesByLandlord = async (
  db: DbClient,
  landlordId: string,
) => {
  return db
    .select()
    .from(properties)
    .where(eq(properties.landlordId, landlordId))
    .orderBy(desc(properties.createdAt));
};

export const findPublicPropertiesPage = async (
  db: DbClient,
  limit: number,
  cursorDate?: Date,
) => {
  let query = db
    .select()
    .from(properties)
    .orderBy(desc(properties.createdAt))
    .limit(limit + 1)
    .$dynamic();

  if (cursorDate) {
    query = query.where(lt(properties.createdAt, cursorDate));
  }

  return query;
};

export const findPropertyByIdWithLandlord = async (
  db: DbClient,
  id: string,
) => {
  const [result] = await db
    .select({
      property: properties,
      landlord: {
        id: users.id,
        name: users.name,
        image: users.image,
      },
    })
    .from(properties)
    .leftJoin(users, eq(properties.landlordId, users.id))
    .where(eq(properties.id, id));

  if (!result) return null;
  return {
    ...result.property,
    landlord: result.landlord || null,
  };
};

export const searchPropertiesPage = async (
  db: DbClient,
  query: string,
  filters: PropertySearchFilters | undefined,
  limit: number,
  cursorDate?: Date,
) => {
  let baseQuery = db.select().from(properties).$dynamic();
  const whereClauses = [];

  if (query) {
    whereClauses.push(
      sql`to_tsvector('simple', ${properties.name} || ' ' || ${properties.address}) @@ websearch_to_tsquery('simple', ${query})`,
    );
  }
  if (filters?.available !== undefined) {
    whereClauses.push(eq(properties.available, filters.available));
  }
  if (filters?.minPrice !== undefined) {
    whereClauses.push(sql`${properties.price} >= ${filters.minPrice}`);
  }
  if (filters?.maxPrice !== undefined) {
    whereClauses.push(sql`${properties.price} <= ${filters.maxPrice}`);
  }
  if (cursorDate) {
    whereClauses.push(lt(properties.createdAt, cursorDate));
  }

  if (whereClauses.length > 0) {
    baseQuery = baseQuery.where(and(...whereClauses));
  }

  return baseQuery.orderBy(desc(properties.createdAt)).limit(limit + 1);
};

export const findPropertyLandlordId = async (
  db: DbClient,
  propertyId: string,
) => {
  const [row] = await db
    .select({ landlordId: properties.landlordId })
    .from(properties)
    .where(eq(properties.id, propertyId))
    .limit(1);
  return row?.landlordId ?? null;
};

export const updatePropertyByOwner = async (
  db: DbClient,
  propertyId: string,
  landlordId: string,
  data: Partial<typeof properties.$inferInsert>,
) => {
  const [property] = await db
    .update(properties)
    .set({ ...data, updatedAt: new Date() })
    .where(
      and(eq(properties.id, propertyId), eq(properties.landlordId, landlordId)),
    )
    .returning();
  return property;
};

export const deletePropertyByOwner = async (
  db: DbClient,
  propertyId: string,
  landlordId: string,
) => {
  await db
    .delete(properties)
    .where(
      and(eq(properties.id, propertyId), eq(properties.landlordId, landlordId)),
    );
  return true;
};
