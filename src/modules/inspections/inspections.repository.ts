import { and, eq, inArray } from "drizzle-orm";
import type { DbClient } from "@/db";
import { bookings, contracts, inspections, properties } from "@/db/schema";

export const findPropertyById = async (db: DbClient, propertyId: string) => {
  return db.query.properties.findFirst({
    where: eq(properties.id, propertyId),
  });
};

export const findContractById = async (db: DbClient, contractId: string) => {
  return db.query.contracts.findFirst({
    where: eq(contracts.id, contractId),
  });
};

export const findActiveTenantContract = async (
  db: DbClient,
  propertyId: string,
  userId: string,
) => {
  return db.query.contracts.findFirst({
    where: and(
      eq(contracts.propertyId, propertyId),
      eq(contracts.tenantId, userId),
      inArray(contracts.status, [
        "active",
        "pending_signature",
        "pending_payment",
      ]),
    ),
  });
};

export const findApprovedTenantBooking = async (
  db: DbClient,
  propertyId: string,
  userId: string,
) => {
  return db.query.bookings.findFirst({
    where: and(
      eq(bookings.propertyId, propertyId),
      eq(bookings.userId, userId),
      eq(bookings.status, "approved"),
    ),
  });
};

export const findInspectionById = async (
  db: DbClient,
  inspectionId: string,
) => {
  return db.query.inspections.findFirst({
    where: eq(inspections.id, inspectionId),
  });
};
