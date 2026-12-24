import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { DbClient } from "@/db";
import {
  EscrowContractNotFoundError,
  EscrowForbiddenError,
  EscrowNotFoundError,
  EscrowValidationError,
} from "@/modules/escrows/escrows.errors";

let contractRow: {
  contract: {
    id: string;
    tenantId: string;
    landlordId: string;
    status: string;
    depositAmount: number;
    monthlyRent: number;
  };
  tenant: { id: string; name: string | null; email: string };
} | null = null;
let pendingEscrow: {
  snapToken: string | null;
  paymentUrl: string | null;
} | null = null;
let insertedEscrow: Record<string, unknown> | null = null;
let userContractIds: string[] = [];
let escrowsListCalls = 0;
let escrowDetailRow: {
  escrow: { id: string; amount: number } | null;
  contract: { id: string; tenantId: string; landlordId: string } | null;
} | null = null;
let midtransCalls = 0;
let lastMidtransGross = 0;

mock.module("../src/modules/escrows/escrows.repository", () => ({
  findContractWithTenantForPayment: async () => contractRow,
  findPendingEscrowByContract: async () => pendingEscrow,
  insertPendingEscrow: async (
    _db: unknown,
    payload: Record<string, unknown>,
  ) => {
    insertedEscrow = payload;
  },
  findContractIdsForUser: async () => userContractIds,
  findEscrowsByContractIds: async () => {
    escrowsListCalls += 1;
    return [{ id: "esc-1" }];
  },
  findEscrowDetailWithContract: async () => escrowDetailRow,
}));

mock.module("../src/services/midtrans.service", () => ({
  createSnapTransaction: async (
    _cfg: unknown,
    params: { grossAmount: number },
  ) => {
    midtransCalls += 1;
    lastMidtransGross = params.grossAmount;
    return { token: "snap-new", redirectUrl: "https://pay.test/new" };
  },
}));

const { initiateEscrowPayment, getUserEscrows, getEscrowDetail } =
  await import("../src/modules/escrows/escrows.service");

const fakeDb = {} as DbClient;
const midtransCfg = { serverKey: "k", isProduction: false };

describe("Escrows non-settlement service seam", () => {
  beforeEach(() => {
    contractRow = {
      contract: {
        id: "ctr-1",
        tenantId: "tenant-1",
        landlordId: "landlord-1",
        status: "pending_payment",
        depositAmount: 1_500_000,
        monthlyRent: 2_000_000,
      },
      tenant: { id: "tenant-1", name: "Budi", email: "budi@example.com" },
    };
    pendingEscrow = null;
    insertedEscrow = null;
    userContractIds = [];
    escrowsListCalls = 0;
    escrowDetailRow = {
      escrow: { id: "esc-1", amount: 3_500_000 },
      contract: { id: "ctr-1", tenantId: "tenant-1", landlordId: "landlord-1" },
    };
    midtransCalls = 0;
    lastMidtransGross = 0;
  });

  it("rejects missing, unauthorized, and non-ready contracts", async () => {
    contractRow = null;
    await expect(
      initiateEscrowPayment(fakeDb, midtransCfg, "tenant-1", "ctr-1"),
    ).rejects.toBeInstanceOf(EscrowContractNotFoundError);

    contractRow = {
      contract: {
        id: "ctr-1",
        tenantId: "tenant-1",
        landlordId: "landlord-1",
        status: "draft",
        depositAmount: 1_000_000,
        monthlyRent: 1_000_000,
      },
      tenant: { id: "tenant-1", name: "Budi", email: "budi@example.com" },
    };
    await expect(
      initiateEscrowPayment(fakeDb, midtransCfg, "other", "ctr-1"),
    ).rejects.toBeInstanceOf(EscrowForbiddenError);
    await expect(
      initiateEscrowPayment(fakeDb, midtransCfg, "tenant-1", "ctr-1"),
    ).rejects.toBeInstanceOf(EscrowValidationError);
  });

  it("reuses existing pending escrow idempotently without calling Midtrans", async () => {
    pendingEscrow = {
      snapToken: "snap-old",
      paymentUrl: "https://pay.test/old",
    };
    const result = await initiateEscrowPayment(
      fakeDb,
      midtransCfg,
      "tenant-1",
      "ctr-1",
    );
    expect(result).toEqual({
      token: "snap-old",
      paymentUrl: "https://pay.test/old",
    });
    expect(midtransCalls).toBe(0);
    expect(insertedEscrow).toBeNull();
  });

  it("creates Snap transaction for deposit plus first-month rent and persists pending escrow", async () => {
    const result = await initiateEscrowPayment(
      fakeDb,
      midtransCfg,
      "tenant-1",
      "ctr-1",
    );
    expect(result).toEqual({
      token: "snap-new",
      paymentUrl: "https://pay.test/new",
    });
    expect(midtransCalls).toBe(1);
    expect(lastMidtransGross).toBe(3_500_000);
    expect(insertedEscrow?.amount).toBe(3_500_000);
    expect(insertedEscrow?.snapToken).toBe("snap-new");
  });

  it("short-circuits getUserEscrows when user has no contracts", async () => {
    expect(await getUserEscrows(fakeDb, "tenant-1")).toEqual([]);
    expect(escrowsListCalls).toBe(0);

    userContractIds = ["ctr-1"];
    expect(await getUserEscrows(fakeDb, "tenant-1")).toMatchObject([
      { id: "esc-1" },
    ]);
    expect(escrowsListCalls).toBe(1);
  });

  it("enforces party or admin access on getEscrowDetail", async () => {
    await expect(
      getEscrowDetail(fakeDb, "esc-1", "stranger", "tenant"),
    ).rejects.toBeInstanceOf(EscrowForbiddenError);
    expect(
      await getEscrowDetail(fakeDb, "esc-1", "tenant-1", "tenant"),
    ).toMatchObject({
      id: "esc-1",
    });
    expect(
      await getEscrowDetail(fakeDb, "esc-1", "landlord-1", "landlord"),
    ).toMatchObject({
      id: "esc-1",
    });
    expect(
      await getEscrowDetail(fakeDb, "esc-1", "admin-1", "admin"),
    ).toMatchObject({
      id: "esc-1",
    });

    escrowDetailRow = null;
    await expect(
      getEscrowDetail(fakeDb, "missing", "admin-1", "admin"),
    ).rejects.toBeInstanceOf(EscrowNotFoundError);
  });
});
