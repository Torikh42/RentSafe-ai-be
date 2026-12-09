import { aliasedTable, eq } from "drizzle-orm";
import type { DbClient } from "@/db";
import { bookings, contracts, properties, users } from "@/db/schema";

export const findBookingBundleForContract = async (
  db: DbClient,
  bookingId: string,
) => {
  const tenantUsers = aliasedTable(users, "tenant_users");
  const landlordUsers = aliasedTable(users, "landlord_users");

  const [bundle] = await db
    .select({
      booking: bookings,
      property: properties,
      tenant: tenantUsers,
      landlord: landlordUsers,
      contract: contracts,
    })
    .from(bookings)
    .innerJoin(properties, eq(bookings.propertyId, properties.id))
    .innerJoin(tenantUsers, eq(bookings.userId, tenantUsers.id))
    .innerJoin(landlordUsers, eq(properties.landlordId, landlordUsers.id))
    .leftJoin(contracts, eq(contracts.bookingId, bookings.id))
    .where(eq(bookings.id, bookingId));

  return bundle ?? null;
};

export const updateGeneratedContract = async (
  db: DbClient,
  contractId: string,
  contractText: string,
  fairnessScore: number,
) => {
  const [updated] = await db
    .update(contracts)
    .set({
      contractText,
      fairnessScore,
      status: "pending_signature",
      updatedAt: new Date(),
    })
    .where(eq(contracts.id, contractId))
    .returning();
  return updated;
};

export const insertGeneratedContract = async (
  db: DbClient,
  input: {
    id: string;
    propertyId: string;
    tenantId: string;
    landlordId: string;
    bookingId: string;
    startDate: Date;
    endDate: Date;
    depositAmount: number;
    monthlyRent: number;
    contractText: string;
    fairnessScore: number;
  },
) => {
  const [inserted] = await db
    .insert(contracts)
    .values({ ...input, status: "pending_signature" })
    .returning();
  return inserted;
};

export const findContractsForLandlord = async (
  db: DbClient,
  landlordId: string,
) => {
  const rows = await db
    .select({
      contract: contracts,
      property: properties,
      tenant: { id: users.id, name: users.name, email: users.email },
    })
    .from(contracts)
    .innerJoin(properties, eq(contracts.propertyId, properties.id))
    .innerJoin(users, eq(contracts.tenantId, users.id))
    .where(eq(properties.landlordId, landlordId));

  return rows.map(({ contract, property, tenant }) => ({
    ...contract,
    property,
    tenant,
  }));
};

export const findContractsForTenant = async (
  db: DbClient,
  tenantId: string,
) => {
  const rows = await db
    .select({
      contract: contracts,
      property: properties,
      landlord: { id: users.id, name: users.name, email: users.email },
    })
    .from(contracts)
    .innerJoin(properties, eq(contracts.propertyId, properties.id))
    .innerJoin(users, eq(contracts.landlordId, users.id))
    .where(eq(contracts.tenantId, tenantId));

  return rows.map(({ contract, property, landlord }) => ({
    ...contract,
    property,
    landlord,
  }));
};

export const findContractById = async (db: DbClient, id: string) => {
  const [contract] = await db
    .select()
    .from(contracts)
    .where(eq(contracts.id, id));
  return contract ?? null;
};

export const updateContractSignature = async (
  db: DbClient,
  id: string,
  payload: Partial<typeof contracts.$inferInsert>,
) => {
  const [updated] = await db
    .update(contracts)
    .set(payload)
    .where(eq(contracts.id, id))
    .returning();
  return updated;
};
