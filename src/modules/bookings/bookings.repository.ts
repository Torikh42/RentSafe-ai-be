import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { ulid } from "ulid";
import type { DbClient } from "@/db";
import { bookings, contracts, properties, users } from "@/db/schema";

export const findPropertyById = async (db: DbClient, propertyId: string) => {
  const [property] = await db
    .select()
    .from(properties)
    .where(eq(properties.id, propertyId));
  return property ?? null;
};

export const findTenantBookingOverlap = async (
  db: DbClient,
  userId: string,
  start: Date,
  end: Date,
) => {
  return db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.userId, userId),
        inArray(bookings.status, ["pending", "approved"]),
        lte(bookings.startDate, end),
        gte(bookings.endDate, start),
      ),
    );
};

export const findPropertyBookingOverlap = async (
  db: DbClient,
  propertyId: string,
  start: Date,
  end: Date,
) => {
  return db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.propertyId, propertyId),
        eq(bookings.status, "approved"),
        lte(bookings.startDate, end),
        gte(bookings.endDate, start),
      ),
    );
};

export const insertBooking = async (
  db: DbClient,
  input: {
    id: string;
    propertyId: string;
    userId: string;
    startDate: Date;
    endDate: Date;
  },
) => {
  const [created] = await db
    .insert(bookings)
    .values({ ...input, status: "pending" })
    .returning();
  return created;
};

export const findBookingsForLandlord = async (
  db: DbClient,
  landlordId: string,
) => {
  const rows = await db
    .select({
      booking: bookings,
      property: properties,
      tenant: { id: users.id, name: users.name, email: users.email },
    })
    .from(bookings)
    .innerJoin(properties, eq(bookings.propertyId, properties.id))
    .innerJoin(users, eq(bookings.userId, users.id))
    .where(eq(properties.landlordId, landlordId));

  return rows.map(({ booking, property, tenant }) => ({
    ...booking,
    property,
    tenant,
  }));
};

export const findBookingsForTenant = async (db: DbClient, userId: string) => {
  const rows = await db
    .select({
      booking: bookings,
      property: properties,
      tenant: { id: users.id, name: users.name, email: users.email },
    })
    .from(bookings)
    .innerJoin(properties, eq(bookings.propertyId, properties.id))
    .innerJoin(users, eq(bookings.userId, users.id))
    .where(eq(bookings.userId, userId));

  return rows.map(({ booking, property, tenant }) => ({
    ...booking,
    property,
    tenant,
  }));
};

export const findBookingById = async (db: DbClient, bookingId: string) => {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId));
  return booking ?? null;
};

export const updateBookingOnly = async (
  db: DbClient,
  bookingId: string,
  status: "pending" | "approved" | "rejected" | "cancelled" | "completed",
) => {
  const [updated] = await db
    .update(bookings)
    .set({ status, updatedAt: new Date() })
    .where(eq(bookings.id, bookingId))
    .returning();
  return updated;
};

export const updateBookingAndMaybeDraftContract = async (
  db: DbClient,
  input: {
    bookingId: string;
    propertyId: string;
    tenantId: string;
    landlordId: string;
    startDate: Date;
    endDate: Date;
    monthlyRent: number;
    status: "approved" | "rejected";
    createDraftContract: boolean;
  },
) => {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(bookings)
      .set({ status: input.status, updatedAt: new Date() })
      .where(eq(bookings.id, input.bookingId))
      .returning();

    if (input.createDraftContract) {
      await tx.insert(contracts).values({
        id: `contract_${ulid()}`,
        propertyId: input.propertyId,
        tenantId: input.tenantId,
        landlordId: input.landlordId,
        bookingId: input.bookingId,
        startDate: input.startDate,
        endDate: input.endDate,
        depositAmount: input.monthlyRent,
        monthlyRent: input.monthlyRent,
        status: "draft",
      });
    }

    return updated;
  });
};
