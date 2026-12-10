import { beforeEach, describe, expect, it, mock } from "bun:test";
import { contracts, escrows, payments } from "../src/db/schema";

let activeUser: {
  id: string;
  name: string;
  email: string;
  role: string;
} | null = null;
let state: {
  contract: {
    id: string;
    propertyId: string;
    tenantId: string;
    landlordId: string;
    depositAmount: number;
    monthlyRent: number;
    status: string;
  };
  escrow: {
    id: string;
    contractId: string;
    amount: number;
    fee: number;
    status: string;
    settlementStatus: string;
    proposedDeductionAmount: number | null;
    proposedRefundAmount: number | null;
    proposedReason: string | null;
    proposedInspectionId: string | null;
    proposedAt: Date | null;
    settledDeductionAmount: number | null;
    settledRefundAmount: number | null;
    releasedAt: Date | null;
    updatedAt: Date;
  };
  paymentRows: Array<Record<string, unknown>>;
};

let failPaymentInsert = false;

function resetState() {
  failPaymentInsert = false;
  state = {
    contract: {
      id: "ctr-1",
      propertyId: "prop-1",
      tenantId: "tenant-1",
      landlordId: "landlord-1",
      depositAmount: 1_500_000,
      monthlyRent: 1_500_000,
      status: "active",
    },
    escrow: {
      id: "esc-1",
      contractId: "ctr-1",
      amount: 3_000_000,
      fee: 0,
      status: "held",
      settlementStatus: "none",
      proposedDeductionAmount: null,
      proposedRefundAmount: null,
      proposedReason: null,
      proposedInspectionId: null,
      proposedAt: null,
      settledDeductionAmount: null,
      settledRefundAmount: null,
      releasedAt: null,
      updatedAt: new Date(),
    },
    paymentRows: [],
  };
}

const fakeDb = {
  // Snapshot + restore on throw so tests can prove writes are atomic.
  transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const snapshot = structuredClone(state);
    try {
      return await fn(fakeDb);
    } catch (err) {
      state = snapshot;
      throw err;
    }
  },
  query: {
    inspections: {
      findFirst: async () => ({ id: "insp-1", propertyId: "prop-1" }),
    },
  },
  select: () => ({
    from: (table: unknown) => {
      const result = () => {
        if (table === escrows)
          return [{ escrow: state.escrow, contract: state.contract }];
        return [];
      };
      return {
        innerJoin: () => ({
          where: () => ({ limit: async () => result() }),
        }),
        where: () => ({ limit: async () => result() }),
      };
    },
  }),
  update: (table: unknown) => ({
    set: (values: Record<string, unknown>) => ({
      where: () => {
        const apply = () => {
          if (table === escrows) {
            if (
              values.settlementStatus === "settled" &&
              state.escrow.status !== "held"
            ) {
              return [];
            }
            Object.assign(state.escrow, values);
            return [{ id: state.escrow.id }];
          }
          if (table === contracts) {
            Object.assign(state.contract, values);
            return [{ id: state.contract.id }];
          }
          return [];
        };
        let executed: unknown[] | null = null;
        const run = () => (executed ??= apply());
        return {
          returning: async () => run(),
          then: (
            onFulfilled?: (v: unknown[]) => unknown,
            onRejected?: (e: unknown) => unknown,
          ) => Promise.resolve(run()).then(onFulfilled, onRejected),
        };
      },
    }),
  }),
  insert: (table: unknown) => ({
    values: async (
      vals: Record<string, unknown> | Array<Record<string, unknown>>,
    ) => {
      if (table === payments) {
        if (failPaymentInsert) throw new Error("ledger insert failed");
        const rows = Array.isArray(vals) ? vals : [vals];
        state.paymentRows.push(...rows);
      }
    },
  }),
};

mock.module("../src/db", () => ({ getDb: () => fakeDb }));
mock.module("../src/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async () =>
        activeUser
          ? {
              user: activeUser,
              session: {
                id: "s1",
                userId: activeUser.id,
                expiresAt: new Date(),
              },
            }
          : null,
      generateOpenAPISchema: async () => ({ paths: {}, components: {} }),
    },
  }),
}));

const { app } = await import("../src/app");

const mockEnv = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "sec",
  BETTER_AUTH_SECRET: "test-secret-minimum-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:8787",
  FRONTEND_URLS: "http://localhost:3000",
  NODE_ENV: "development",
  CLOUDINARY_CLOUD_NAME: "c",
  CLOUDINARY_API_KEY: "k",
  CLOUDINARY_API_SECRET: "s",
  GOOGLE_GENERATIVE_AI_API_KEY: "g",
  MIDTRANS_SERVER_KEY: "m",
  MIDTRANS_IS_PRODUCTION: "false",
};

const req = (path: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    }),
    mockEnv,
  );

describe("Escrow Settlement Seam", () => {
  beforeEach(() => {
    resetState();
    activeUser = {
      id: "landlord-1",
      name: "Landlord",
      email: "l@test.com",
      role: "landlord",
    };
  });

  it("enforces BOLA: rejects tenant proposing settlement and rejects over-deposit deduction", async () => {
    activeUser = {
      id: "tenant-1",
      name: "Tenant",
      email: "t@test.com",
      role: "tenant",
    };
    const r403 = await req("/api/escrows/esc-1/propose-settlement", {
      deductionAmount: 0,
      reason: "Full refund",
    });
    expect(r403.status).toBe(403);

    activeUser = {
      id: "landlord-1",
      name: "Landlord",
      email: "l@test.com",
      role: "landlord",
    };
    const r400 = await req("/api/escrows/esc-1/propose-settlement", {
      deductionAmount: 2_000_000,
      reason: "Too high",
    });
    expect(r400.status).toBe(400);
  });

  it("executes two-party partial settlement, creates deduction + refund payments, and completes contract", async () => {
    const pRes = await req("/api/escrows/esc-1/propose-settlement", {
      deductionAmount: 300_000,
      reason: "Broken door lock",
      inspectionId: "insp-1",
    });
    expect(pRes.status).toBe(200);
    expect(state.escrow.settlementStatus).toBe("proposed");

    // Landlord cannot accept own settlement
    const r403 = await req("/api/escrows/esc-1/accept-settlement");
    expect(r403.status).toBe(403);

    activeUser = {
      id: "tenant-1",
      name: "Tenant",
      email: "t@test.com",
      role: "tenant",
    };
    const aRes = await req("/api/escrows/esc-1/accept-settlement");
    expect(aRes.status).toBe(200);
    expect(state.escrow.status).toBe("released");
    expect(state.escrow.settledDeductionAmount).toBe(300_000);
    expect(state.escrow.settledRefundAmount).toBe(1_200_000);
    expect(state.contract.status).toBe("completed");
    expect(state.paymentRows).toHaveLength(2);

    // Double-accept must not double-settle
    const dupRes = await req("/api/escrows/esc-1/accept-settlement");
    expect(dupRes.status).toBe(400);
    expect(state.paymentRows).toHaveLength(2);
  });

  it("rolls back escrow and contract when the payment ledger insert fails", async () => {
    await req("/api/escrows/esc-1/propose-settlement", {
      deductionAmount: 300_000,
      reason: "Broken door lock",
    });
    activeUser = {
      id: "tenant-1",
      name: "Tenant",
      email: "t@test.com",
      role: "tenant",
    };
    failPaymentInsert = true;
    const res = await req("/api/escrows/esc-1/accept-settlement");
    expect(res.status).toBe(500);
    expect(state.escrow.status).toBe("held");
    expect(state.escrow.settlementStatus).toBe("proposed");
    expect(state.contract.status).toBe("active");
    expect(state.paymentRows).toHaveLength(0);
  });

  it("sets escrow status to refunded when deductionAmount is 0", async () => {
    await req("/api/escrows/esc-1/propose-settlement", {
      deductionAmount: 0,
      reason: "Clean check-out",
    });
    activeUser = {
      id: "tenant-1",
      name: "Tenant",
      email: "t@test.com",
      role: "tenant",
    };
    const res = await req("/api/escrows/esc-1/accept-settlement");
    expect(res.status).toBe(200);
    expect(state.escrow.status).toBe("refunded");
    expect(state.paymentRows).toHaveLength(1);
    expect(state.paymentRows[0].type).toBe("refund");
  });
});
