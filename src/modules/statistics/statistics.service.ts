import type { DbClient } from "@/db";
import {
  findBookingsByPropertyIds,
  findContractsByPropertyIds,
  findPropertiesByLandlord,
  findTenantBookingsWithLandlord,
  findTenantContractsWithLandlord,
} from "./statistics.repository";

export async function getUserStatistics(
  db: DbClient,
  userId: string,
  role: string,
) {
  if (role === "landlord") {
    const landlordProperties = await findPropertiesByLandlord(db, userId);
    const propertyIds = landlordProperties.map((p) => p.id);

    const [landlordBookings, landlordContracts] = await Promise.all([
      findBookingsByPropertyIds(db, propertyIds),
      findContractsByPropertyIds(db, propertyIds),
    ]);

    const totalProperties = landlordProperties.length;
    const activeLeases = landlordProperties.filter((p) => !p.available).length;
    const pendingBookings = landlordBookings.filter(
      (b) => b.booking.status === "pending",
    ).length;
    const monthlyRevenue = landlordProperties
      .filter((p) => !p.available)
      .reduce((sum, p) => sum + p.price, 0);

    return {
      message: "Landlord statistics",
      data: {
        role: "landlord" as const,
        totalProperties,
        activeLeases,
        pendingBookings,
        monthlyRevenue,
        properties: landlordProperties,
        bookings: landlordBookings.map((b) => ({
          ...b.booking,
          property: b.property,
          tenant: b.tenant,
        })),
        contracts: landlordContracts.map((co) => ({
          ...co.contract,
          property: co.property,
          tenant: co.tenant,
        })),
      },
    };
  }

  const [tenantBookings, tenantContracts] = await Promise.all([
    findTenantBookingsWithLandlord(db, userId),
    findTenantContractsWithLandlord(db, userId),
  ]);

  const activeRentals = tenantBookings.filter(
    (b) => b.booking.status === "approved",
  ).length;
  const pendingBookings = tenantBookings.filter(
    (b) => b.booking.status === "pending",
  ).length;
  const pendingSignatures = tenantContracts.filter(
    (c) =>
      c.contract.status === "pending_signature" && !c.contract.signedByTenant,
  ).length;
  const monthlySpent = tenantBookings
    .filter((b) => b.booking.status === "approved")
    .reduce((sum, b) => sum + b.property.price, 0);

  return {
    message: "Tenant statistics",
    data: {
      role: "tenant" as const,
      activeRentals,
      pendingBookings,
      pendingSignatures,
      monthlySpent,
      bookings: tenantBookings.map((b) => ({
        ...b.booking,
        property: b.property,
        landlord: b.landlord,
      })),
      contracts: tenantContracts.map((co) => ({
        ...co.contract,
        property: co.property,
        landlord: co.landlord,
      })),
    },
  };
}
