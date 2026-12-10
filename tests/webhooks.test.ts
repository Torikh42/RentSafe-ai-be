import { beforeEach, describe, expect, it, mock } from "bun:test";

type EscrowStatus =
  | "pending"
  | "held"
  | "disbursing"
  | "released"
  | "refunded"
  | "failed";

interface State {
  escrow: {
    id: string;
    contractId: string;
    amount: number;
    status: EscrowStatus;
    midtransOrderId: string;
  };
  contract: { id: string; status: string };
  payments: Array<Record<string, unknown>>;
}

let state: State;
let failActivateContract = false;

function resetState() {
  failActivateContract = false;
  state = {
    escrow: {
      id: "esc-1",
      contractId: "ctr-1",
      amount: 3_000_000,
      status: "pending",
      midtransOrderId: "ESC-1",
    },
    contract: { id: "ctr-1", status: "pending_payment" },
    payments: [],
  };
}

// In-memory repository. `transaction` snapshots state and restores on throw,
// so tests can prove all webhook writes are atomic.
mock.module("../src/modules/webhooks/webhooks.repository", () => ({
  findEscrowByOrderId: async (_db: unknown, orderId: string) =>
    orderId === state.escrow.midtransOrderId ? { ...state.escrow } : undefined,
  lockEscrowByOrderId: async (_db: unknown, orderId: string) =>
    orderId === state.escrow.midtransOrderId ? { ...state.escrow } : undefined,
  updateEscrowStatusById: async (
    _db: unknown,
    _id: string,
    status: EscrowStatus,
  ) => {
    state.escrow.status = status;
  },
  findExistingWebhookPayment: async (_db: unknown, _e: string, tx?: string) =>
    state.payments.find((p) => p.midtransTransactionId === tx) ?? null,
  updatePaymentRecord: async (
    _db: unknown,
    id: string,
    values: Record<string, unknown>,
  ) => {
    Object.assign(state.payments.find((p) => p.id === id) ?? {}, values);
  },
  insertPaymentRecord: async (
    _db: unknown,
    values: Record<string, unknown>,
  ) => {
    state.payments.push(values);
  },
  findContractById: async () => ({ ...state.contract }),
  activateContract: async () => {
    if (failActivateContract) throw new Error("db down");
    state.contract.status = "active";
  },
}));

const fakeDb = {
  transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const snapshot = structuredClone(state);
    try {
      return await fn(fakeDb);
    } catch (err) {
      state = snapshot;
      throw err;
    }
  },
};

const { processMidtransWebhook } =
  await import("../src/modules/webhooks/webhooks.service");

const config = { serverKey: "server-key", isProduction: false };

async function signed(
  fields: {
    order_id?: string;
    status_code?: string;
    gross_amount?: string;
  } & Record<string, string>,
) {
  const order_id = fields.order_id ?? "ESC-1";
  const status_code = fields.status_code ?? "200";
  const gross_amount = fields.gross_amount ?? "3000000.00";
  const data = new TextEncoder().encode(
    `${order_id}${status_code}${gross_amount}${config.serverKey}`,
  );
  const digest = await crypto.subtle.digest("SHA-512", data);
  const signature_key = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { order_id, status_code, gross_amount, signature_key, ...fields };
}

const run = (payload: Awaited<ReturnType<typeof signed>>) =>
  processMidtransWebhook(fakeDb as never, config, payload, "req-1");

describe("Midtrans webhook", () => {
  beforeEach(resetState);

  it("settlement holds escrow, records payment and activates contract", async () => {
    const res = await run(
      await signed({ transaction_status: "settlement", transaction_id: "t1" }),
    );
    expect(res.statusCode).toBe(200);
    expect(state.escrow.status).toBe("held");
    expect(state.contract.status).toBe("active");
    expect(state.payments).toHaveLength(1);
    expect(state.payments[0].status).toBe("success");
  });

  it("rejects an invalid signature without touching state", async () => {
    const payload = await signed({ transaction_status: "settlement" });
    const res = await run({ ...payload, signature_key: "bad" });
    expect(res.statusCode).toBe(400);
    expect(state.escrow.status).toBe("pending");
  });

  it("rejects gross_amount that does not match the escrow amount", async () => {
    const res = await run(
      await signed({
        gross_amount: "1000.00",
        transaction_status: "settlement",
        transaction_id: "t1",
      }),
    );
    expect(res.statusCode).toBe(400);
    expect(state.escrow.status).toBe("pending");
    expect(state.payments).toHaveLength(0);
    expect(state.contract.status).toBe("pending_payment");
  });

  it("does not regress a held escrow when a late pending webhook arrives", async () => {
    await run(
      await signed({ transaction_status: "settlement", transaction_id: "t1" }),
    );
    const res = await run(
      await signed({ transaction_status: "pending", transaction_id: "t1" }),
    );
    expect(res.statusCode).toBe(200);
    expect(state.escrow.status).toBe("held");
    expect(state.payments[0].status).toBe("success");
  });

  it("does not fail a held escrow on a late expire webhook", async () => {
    await run(
      await signed({ transaction_status: "settlement", transaction_id: "t1" }),
    );
    await run(
      await signed({ transaction_status: "expire", transaction_id: "t1" }),
    );
    expect(state.escrow.status).toBe("held");
    expect(state.contract.status).toBe("active");
  });

  it("is idempotent for duplicate settlement webhooks", async () => {
    const payload = await signed({
      transaction_status: "settlement",
      transaction_id: "t1",
    });
    await run(payload);
    const res = await run(payload);
    expect(res.statusCode).toBe(200);
    expect(state.payments).toHaveLength(1);
    expect(state.escrow.status).toBe("held");
  });

  it("rolls back every write when a later step fails", async () => {
    failActivateContract = true;
    await expect(
      run(
        await signed({
          transaction_status: "settlement",
          transaction_id: "t1",
        }),
      ),
    ).rejects.toThrow("db down");
    expect(state.escrow.status).toBe("pending");
    expect(state.payments).toHaveLength(0);
    expect(state.contract.status).toBe("pending_payment");
  });
});
