import { eq, inArray } from "drizzle-orm";
import type { DbClient } from "@/db";
import { bookings, contracts, properties, users } from "@/db/schema";

export const findPropertiesByLandlord = async (
  db: DbClient,
  landlordId: string,
) => {
  return db
    .select()
    .from(properties)
    .where(eq(properties.landlordId, landlordId));
};

export const findBookingsByPropertyIds = async (
  db: DbClient,
  propertyIds: string[],
) => {
  if (propertyIds.length === 0) return [];
  return db
    .select({
      booking: bookings,
      property: properties,
      tenant: { id: users.id, name: users.name, email: users.email },
    })
    .from(bookings)
    .innerJoin(properties, eq(bookings.propertyId, properties.id))
    .innerJoin(users, eq(bookings.userId, users.id))
    .where(inArray(bookings.propertyId, propertyIds));
};

export const findContractsByPropertyIds = async (
  db: DbClient,
  propertyIds: string[],
) => {
  if (propertyIds.length === 0) return [];
  return db
    .select({
      contract: contracts,
      property: properties,
      tenant: { id: users.id, name: users.name, email: users.email },
    })
    .from(contracts)
    .innerJoin(properties, eq(contracts.propertyId, properties.id))
    .innerJoin(users, eq(contracts.tenantId, users.id))
    .where(inArray(contracts.propertyId, propertyIds));
};

export const findTenantBookingsWithLandlord = async (
  db: DbClient,
  userId: string,
) => {
  return db
    .select({
      booking: bookings,
      property: properties,
      landlord: { id: users.id, name: users.name, email: users.email },
    })
    .from(bookings)
    .innerJoin(properties, eq(bookings.propertyId, properties.id))
    .innerJoin(users, eq(properties.landlordId, users.id))
    .where(eq(bookings.userId, userId));
};

export const findTenantContractsWithLandlord = async (
  db: DbClient,
  userId: string,
) => {
  return db
    .select({
      contract: contracts,
      property: properties,
      landlord: { id: users.id, name: users.name, email: users.email },
    })
    .from(contracts)
    .innerJoin(properties, eq(contracts.propertyId, properties.id))
    .innerJoin(users, eq(contracts.landlordId, users.id))
    .where(eq(contracts.tenantId, userId));
};
