import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { DbClient } from "@/db";
import {
  ContractBookingNotFoundError,
  ContractForbiddenError,
  ContractNotFoundError,
} from "@/modules/contracts/contracts.errors";

interface MockBundle {
  booking: {
    id: string;
    propertyId: string;
    userId: string;
    startDate: Date;
    endDate: Date;
  };
  property: {
    id: string;
    name: string;
    address: string;
    price: number;
    landlordId: string;
  };
  tenant: { id: string; name: string };
  landlord: { id: string; name: string };
  contract: { id: string } | null;
}

interface MockContract {
  id: string;
  tenantId: string;
  landlordId: string;
  status: string;
  signedByTenant: boolean;
  signedByLandlord: boolean;
  endDate: Date;
}

let bundleResult: MockBundle | null = null;
let contractResult: MockContract | null = null;
let insertedPayload: Record<string, unknown> | null = null;
let updatedArgs: { id: string; text: string; score: number } | null = null;
let signedUpdate: { id: string; payload: Record<string, unknown> } | null =
  null;
let queriedRole: "landlord" | "tenant" | null = null;

mock.module("../src/modules/contracts/contracts.repository", () => ({
  findBookingBundleForContract: async () => bundleResult,
  findContractById: async () => contractResult,
  findContractsForLandlord: async () => {
    queriedRole = "landlord";
    return [{ id: "c-landlord" }];
  },
  findContractsForTenant: async () => {
    queriedRole = "tenant";
    return [{ id: "c-tenant" }];
  },
  insertGeneratedContract: async (
    _db: unknown,
    payload: Record<string, unknown>,
  ) => {
    insertedPayload = payload;
    return payload;
  },
  updateGeneratedContract: async (
    _db: unknown,
    id: string,
    text: string,
    score: number,
  ) => {
    updatedArgs = { id, text, score };
    return { id, contractText: text, fairnessScore: score };
  },
  updateContractSignature: async (
    _db: unknown,
    id: string,
    payload: Record<string, unknown>,
  ) => {
    signedUpdate = { id, payload };
    return { ...contractResult, ...payload };
  },
}));

mock.module("../src/services/ai.service", () => ({
  AIService: class {
    async generateContract() {
      return "Generated KUHPerdata Contract";
    }
    async analyzeFairness() {
      return { score: 87, summary: "Balanced terms" };
    }
  },
}));

const { ContractsService } =
  await import("../src/modules/contracts/contracts.service");
const fakeDb = {} as DbClient;

describe("ContractsService seam", () => {
  beforeEach(() => {
    bundleResult = null;
    contractResult = null;
    insertedPayload = null;
    updatedArgs = null;
    signedUpdate = null;
    queriedRole = null;
  });

  it("throws when booking bundle is missing", async () => {
    const service = new ContractsService(fakeDb);
    await expect(
      service.generateContract("missing", "key"),
    ).rejects.toBeInstanceOf(ContractBookingNotFoundError);
  });

  it("inserts a new contract with fairness score and updates when regenerating", async () => {
    const baseBundle: MockBundle = {
      booking: {
        id: "book-1",
        propertyId: "prop-1",
        userId: "tenant-1",
        startDate: new Date("2026-01-01"),
        endDate: new Date("2026-12-31"),
      },
      property: {
        id: "prop-1",
        name: "Kos Melati",
        address: "Jl. Margonda",
        price: 1_500_000,
        landlordId: "landlord-1",
      },
      tenant: { id: "tenant-1", name: "Budi" },
      landlord: { id: "landlord-1", name: "Andi" },
      contract: null,
    };

    const service = new ContractsService(fakeDb);
    bundleResult = baseBundle;
    await service.generateContract("book-1", "key");
    expect(insertedPayload?.fairnessScore).toBe(87);
    expect(insertedPayload?.depositAmount).toBe(1_500_000);

    bundleResult = { ...baseBundle, contract: { id: "ctr-existing" } };
    await service.generateContract("book-1", "key");
    expect(updatedArgs).toEqual({
      id: "ctr-existing",
      text: "Generated KUHPerdata Contract",
      score: 87,
    });
  });

  it("routes getMyContracts by role and enforces detail ownership", async () => {
    const service = new ContractsService(fakeDb);
    await service.getMyContracts("u1", "landlord");
    expect(queriedRole).toBe("landlord");
    await service.getMyContracts("u2", "tenant");
    expect(queriedRole).toBe("tenant");

    await expect(
      service.getContractDetailForUser("missing", "u1"),
    ).rejects.toBeInstanceOf(ContractNotFoundError);

    contractResult = {
      id: "ctr-1",
      tenantId: "tenant-1",
      landlordId: "landlord-1",
      status: "pending_signature",
      signedByTenant: false,
      signedByLandlord: false,
      endDate: new Date("2026-12-31"),
    };
    await expect(
      service.getContractDetailForUser("ctr-1", "intruder"),
    ).rejects.toBeInstanceOf(ContractForbiddenError);
    expect(
      await service.getContractDetailForUser("ctr-1", "tenant-1"),
    ).toMatchObject(contractResult);
  });

  it("transitions to pending_payment only when both parties sign and blocks unauthorized signers", async () => {
    const service = new ContractsService(fakeDb);
    contractResult = {
      id: "ctr-1",
      tenantId: "tenant-1",
      landlordId: "landlord-1",
      status: "pending_signature",
      signedByTenant: false,
      signedByLandlord: false,
      endDate: new Date("2026-12-31"),
    };

    await service.signContract("ctr-1", "tenant-1", "tenant");
    expect(signedUpdate?.payload.signedByTenant).toBe(true);
    expect(signedUpdate?.payload.status).toBeUndefined();

    contractResult.signedByTenant = true;
    await service.signContract("ctr-1", "landlord-1", "landlord");
    expect(signedUpdate?.payload.signedByLandlord).toBe(true);
    expect(signedUpdate?.payload.status).toBe("pending_payment");
    expect(signedUpdate?.payload.signedAt).toBeInstanceOf(Date);
    expect(signedUpdate?.payload.expiresAt).toEqual(contractResult.endDate);

    await expect(
      service.signContract("ctr-1", "intruder", "tenant"),
    ).rejects.toBeInstanceOf(ContractForbiddenError);
  });
});
