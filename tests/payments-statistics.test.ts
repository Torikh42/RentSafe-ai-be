import { describe, expect, it, mock } from "bun:test";
import type { DbClient } from "@/db";

mock.module("../src/modules/payments/payments.repository", () => ({
  findPaymentsByUser: async () => [
    {
      payment: { id: "pay-1", amount: 1_500_000, type: "deposit" },
      escrow: { id: "esc-1", status: "held" },
      contract: {
        propertyId: "prop-1",
        tenantId: "tenant-1",
        landlordId: "landlord-1",
      },
    },
    {
      payment: { id: "pay-2", amount: 500_000, type: "refund" },
      escrow: null,
      contract: null,
    },
  ],
}));

mock.module("../src/modules/statistics/statistics.repository", () => ({
  findPropertiesByLandlord: async () => [
    { id: "p1", available: false, price: 2_000_000 },
    { id: "p2", available: true, price: 1_500_000 },
    { id: "p3", available: false, price: 3_000_000 },
  ],
  findBookingsByPropertyIds: async () => [
    {
      booking: { id: "b1", status: "pending" },
      property: { id: "p2", price: 1_500_000 },
      tenant: { id: "t1", name: "Budi" },
    },
    {
      booking: { id: "b2", status: "approved" },
      property: { id: "p1", price: 2_000_000 },
      tenant: { id: "t2", name: "Siti" },
    },
  ],
  findContractsByPropertyIds: async () => [
    {
      contract: { id: "c1", status: "active", signedByTenant: true },
      property: { id: "p1", price: 2_000_000 },
      tenant: { id: "t2", name: "Siti" },
    },
  ],
  findTenantBookingsWithLandlord: async () => [
    {
      booking: { id: "b1", status: "approved" },
      property: { id: "p1", price: 1_800_000 },
      landlord: { id: "l1", name: "Pak Andi" },
    },
    {
      booking: { id: "b2", status: "pending" },
      property: { id: "p2", price: 1_200_000 },
      landlord: { id: "l2", name: "Bu Ani" },
    },
  ],
  findTenantContractsWithLandlord: async () => [
    {
      contract: {
        id: "c1",
        status: "pending_signature",
        signedByTenant: false,
      },
      property: { id: "p1", price: 1_800_000 },
      landlord: { id: "l1", name: "Pak Andi" },
    },
    {
      contract: { id: "c2", status: "pending_signature", signedByTenant: true },
      property: { id: "p2", price: 1_200_000 },
      landlord: { id: "l2", name: "Bu Ani" },
    },
  ],
}));

const { getUserPayments } =
  await import("../src/modules/payments/payments.service");
const { getUserStatistics } =
  await import("../src/modules/statistics/statistics.service");
const fakeDb = {} as DbClient;

describe("Payments and statistics services seam", () => {
  it("maps user payments with optional escrow and contract summaries", async () => {
    const payments = await getUserPayments(fakeDb, "tenant-1");
    expect(payments).toHaveLength(2);
    expect(payments[0].escrow).toMatchObject({
      id: "esc-1",
      status: "held",
      contract: {
        propertyId: "prop-1",
        tenantId: "tenant-1",
        landlordId: "landlord-1",
      },
    });
    expect(payments[1].escrow).toBeUndefined();
  });

  it("computes landlord statistics accurately", async () => {
    const result = await getUserStatistics(fakeDb, "landlord-1", "landlord");
    expect(result.data).toMatchObject({
      role: "landlord",
      totalProperties: 3,
      activeLeases: 2,
      pendingBookings: 1,
      monthlyRevenue: 5_000_000,
    });
  });

  it("computes tenant statistics accurately", async () => {
    const result = await getUserStatistics(fakeDb, "tenant-1", "tenant");
    expect(result.data).toMatchObject({
      role: "tenant",
      activeRentals: 1,
      pendingBookings: 1,
      pendingSignatures: 1,
      monthlySpent: 1_800_000,
    });
  });
});
