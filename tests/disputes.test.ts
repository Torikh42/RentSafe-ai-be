import { beforeEach, describe, expect, it, mock } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import {
  contracts,
  disputeEvidence,
  disputeMessages,
  disputeVerdicts,
  disputes,
  escrows,
  inspections,
  payments,
} from "../src/db/schema";

let aiRawDeduction = 250_000;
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
    contractText: string | null;
    status: string;
  };
  escrow: {
    id: string;
    contractId: string;
    amount: number;
    fee: number;
    status: string;
    settlementStatus: string;
    settledDeductionAmount: number | null;
    settledRefundAmount: number | null;
    releasedAt: Date | null;
    updatedAt: Date;
  };
  dispute: Record<string, unknown> | null;
  messages: Array<Record<string, unknown>>;
  evidence: Array<Record<string, unknown>>;
  verdicts: Array<Record<string, unknown>>;
  paymentRows: Array<Record<string, unknown>>;
};

function resetState() {
  aiRawDeduction = 250_000;
  state = {
    contract: {
      id: "ctr-1",
      propertyId: "prop-1",
      tenantId: "tenant-1",
      landlordId: "landlord-1",
      depositAmount: 1_000_000,
      monthlyRent: 1_500_000,
      contractText: "Standard contract",
      status: "active",
    },
    escrow: {
      id: "esc-1",
      contractId: "ctr-1",
      amount: 2_500_000,
      fee: 0,
      status: "held",
      settlementStatus: "none",
      settledDeductionAmount: null,
      settledRefundAmount: null,
      releasedAt: null,
      updatedAt: new Date(),
    },
    dispute: null,
    messages: [],
    evidence: [],
    verdicts: [],
    paymentRows: [],
  };
}

const fakeDb = {
  transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> =>
    fn(fakeDb),
  query: {
    contracts: { findFirst: async () => state.contract },
    escrows: {
      findFirst: async () =>
        state.escrow.status === "held" ? state.escrow : null,
    },
    disputes: {
      findFirst: async () =>
        state.dispute && state.dispute.status !== "closed"
          ? state.dispute
          : null,
    },
    inspections: { findFirst: async () => null },
  },
  select: () => ({
    from: (table: unknown) => {
      const list = () => {
        if (table === disputes)
          return state.dispute ? [{ dispute: state.dispute }] : [];
        if (table === disputeMessages) return state.messages;
        if (table === disputeEvidence) return state.evidence;
        if (table === disputeVerdicts) return [...state.verdicts].reverse();
        if (table === inspections) return [];
        if (table === escrows)
          return [{ escrow: state.escrow, contract: state.contract }];
        return [];
      };
      const joined = () =>
        table === disputes && state.dispute
          ? [
              {
                dispute: state.dispute,
                contract: state.contract,
                escrow: state.escrow,
              },
            ]
          : table === escrows
            ? [{ escrow: state.escrow, contract: state.contract }]
            : [];
      const chain = {
        innerJoin: () => chain,
        where: () => ({
          limit: async () =>
            table === disputes || table === escrows
              ? joined()
              : list().slice(0, 1),
          orderBy: () => {
            const ordered = Promise.resolve(list()) as Promise<unknown[]> & {
              limit: (n: number) => Promise<unknown[]>;
            };
            ordered.limit = async (n: number) => list().slice(0, n);
            return ordered;
          },
        }),
        orderBy: async () => list(),
      };
      return chain;
    },
  }),
  insert: (table: unknown) => ({
    values: (
      vals: Record<string, unknown> | Array<Record<string, unknown>>,
    ) => {
      const rows = Array.isArray(vals) ? vals : [vals];
      if (table === disputes) state.dispute = { ...rows[0] };
      else if (table === disputeMessages) state.messages.push(...rows);
      else if (table === disputeEvidence) state.evidence.push(...rows);
      else if (table === disputeVerdicts) state.verdicts.push(...rows);
      else if (table === payments) state.paymentRows.push(...rows);
      const p = Promise.resolve(rows) as Promise<unknown[]> & {
        returning: () => Promise<unknown[]>;
      };
      p.returning = async () => rows;
      return p;
    },
  }),
  update: (table: unknown) => ({
    set: (vals: Record<string, unknown>) => ({
      where: () => {
        const apply = () => {
          if (table === escrows) {
            if (
              vals.settlementStatus === "settled" &&
              state.escrow.status !== "held"
            )
              return [];
            Object.assign(state.escrow, vals);
            return [state.escrow];
          }
          if (table === disputes && state.dispute) {
            Object.assign(state.dispute, vals);
            return [state.dispute];
          }
          if (table === contracts) {
            Object.assign(state.contract, vals);
            return [state.contract];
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
mock.module("@ai-sdk/google", () => ({
  createGoogle: () => (modelId: string) =>
    new MockLanguageModelV4({
      modelId,
      doGenerate: async () => ({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              deductionAmount: aiRawDeduction,
              reasoning: "Verified evidence.",
              confidenceScore: 85,
            }),
          },
        ],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: {
            total: 10,
            noCache: 10,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: { total: 20, text: 20, reasoning: undefined },
        },
        warnings: [],
      }),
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
const post = (path: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    }),
    mockEnv,
  );

describe("Bounded AI Dispute Resolution Seam", () => {
  beforeEach(() => {
    resetState();
    activeUser = {
      id: "tenant-1",
      name: "Tenant",
      email: "t@test.com",
      role: "tenant",
    };
  });

  it("clamps AI deduction to depositAmount and settles escrow when both parties accept Round 1", async () => {
    const oRes = await post("/api/disputes", {
      contractId: "ctr-1",
      reason: "Disagree on AC repair deduction",
    });
    expect(oRes.status).toBe(201);
    const id = ((await oRes.json()) as { data: { id: string } }).data.id;
    expect(state.escrow.settlementStatus).toBe("disputed");

    const mRes = await post(`/api/disputes/${id}/messages`, {
      message: "AC was already noisy at check-in",
    });
    expect(mRes.status).toBe(201);

    aiRawDeduction = 9_999_999; // Exceeds 1,000,000 deposit
    const medRes = await post(`/api/disputes/${id}/mediate`);
    expect(medRes.status).toBe(200);
    const medBody = (await medRes.json()) as {
      data: { deductionAmount: number; refundAmount: number };
    };
    expect(medBody.data.deductionAmount).toBe(1_000_000);
    expect(medBody.data.refundAmount).toBe(0);

    expect((await post(`/api/disputes/${id}/accept`)).status).toBe(200);
    expect(state.dispute?.status).toBe("verdict_given");

    activeUser = {
      id: "landlord-1",
      name: "Landlord",
      email: "l@test.com",
      role: "landlord",
    };
    const finalAccept = await post(`/api/disputes/${id}/accept`);
    expect(finalAccept.status).toBe(200);
    expect(state.dispute?.status).toBe("closed");
    expect(state.escrow.status).toBe("released");
    expect(state.contract.status).toBe("completed");
  });

  it("escalates after Round 2 rejection and allows only admin to issue binding resolution", async () => {
    const oRes = await post("/api/disputes", {
      contractId: "ctr-1",
      reason: "Deposit withheld",
    });
    const id = ((await oRes.json()) as { data: { id: string } }).data.id;

    expect((await post(`/api/disputes/${id}/mediate`)).status).toBe(200); // Round 1
    expect((await post(`/api/disputes/${id}/reject`)).status).toBe(200);
    expect(state.dispute?.status).toBe("mediating");

    expect((await post(`/api/disputes/${id}/mediate`)).status).toBe(200); // Round 2
    expect((await post(`/api/disputes/${id}/mediate`)).status).toBe(400); // Blocked: max 2 rounds
    expect((await post(`/api/disputes/${id}/reject`)).status).toBe(200);
    expect(state.dispute?.status).toBe("escalated");

    expect(
      (
        await post(`/api/disputes/${id}/admin-resolve`, {
          deductionAmount: 200_000,
          reasoning: "Non-admin",
        })
      ).status,
    ).toBe(403);

    activeUser = {
      id: "admin-1",
      name: "Admin",
      email: "a@test.com",
      role: "admin",
    };
    const admRes = await post(`/api/disputes/${id}/admin-resolve`, {
      deductionAmount: 200_000,
      reasoning: "Final admin ruling",
    });
    expect(admRes.status).toBe(200);
    expect(state.dispute?.status).toBe("closed");
    expect(state.escrow.settledDeductionAmount).toBe(200_000);
    expect(state.escrow.settledRefundAmount).toBe(800_000);
    expect(state.paymentRows).toHaveLength(2);
  });
});
