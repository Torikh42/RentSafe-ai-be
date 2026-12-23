import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { CloudinaryService } from "../src/services/cloudinary.service";
import {
  createSnapTransaction,
  MidtransError,
} from "../src/services/midtrans.service";

const sampleMidtransParams = {
  orderId: "ESC-TEST-001",
  grossAmount: 1_500_000,
  customerDetails: { firstName: "Tenant", email: "tenant@example.com" },
  itemDetails: [
    { id: "DEPOSIT", price: 1_500_000, quantity: 1, name: "Deposit" },
  ],
};

function makeFetchMock(
  handler: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>,
): typeof fetch {
  return Object.assign(handler, {
    preconnect: () => {},
  }) as typeof fetch;
}

describe("Outbound fetch timeouts", () => {
  let fetchSpy:
    | ReturnType<typeof spyOn<typeof globalThis, "fetch">>
    | undefined;

  afterEach(() => {
    fetchSpy?.mockRestore();
    fetchSpy = undefined;
  });

  it("passes an AbortSignal on Cloudinary upload, getFile, and deleteFile", async () => {
    const signals: Array<AbortSignal | null | undefined> = [];
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
      makeFetchMock(async (input, init) => {
        signals.push(init?.signal);
        const url = String(input);
        if (url.includes("/image/upload")) {
          return new Response(
            JSON.stringify({
              secure_url: "https://res.cloudinary.com/x/y.png",
            }),
            { status: 200 },
          );
        }
        if (url.includes("/resources/image/upload/")) {
          return new Response(JSON.stringify({ public_id: "y" }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ result: "ok" }), { status: 200 });
      }),
    );

    const svc = new CloudinaryService("cloud", "key", "secret");
    await svc.upload(new ArrayBuffer(8), "inspections", "photo-1");
    await svc.getFile("photo-1");
    await svc.deleteFile("photo-1");

    expect(signals).toHaveLength(3);
    for (const signal of signals) {
      expect(signal).toBeInstanceOf(AbortSignal);
      expect(signal?.aborted).toBe(false);
    }
  });

  it("passes an AbortSignal on Midtrans createSnapTransaction and wraps TimeoutError", async () => {
    let capturedSignal: AbortSignal | null | undefined;
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
      makeFetchMock(async (_input, init) => {
        capturedSignal = init?.signal;
        const err = new Error("The operation timed out.");
        err.name = "TimeoutError";
        throw err;
      }),
    );

    await expect(
      createSnapTransaction(
        { serverKey: "test-key", isProduction: false },
        sampleMidtransParams,
      ),
    ).rejects.toThrow(MidtransError);

    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    await expect(
      createSnapTransaction(
        { serverKey: "test-key", isProduction: false },
        sampleMidtransParams,
      ),
    ).rejects.toThrow("timeout");
  });
});
