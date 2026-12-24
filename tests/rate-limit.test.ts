import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../src/factory";
import { createRateLimiter } from "../src/middleware/rate-limit";

function buildTestApp(now: () => number) {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("requestId", "req-test-1");
    await next();
  });
  app.use(
    "*",
    createRateLimiter({
      now,
      maxEntries: 50,
      rules: [
        {
          name: "expensive",
          methods: ["POST"],
          prefixes: ["/api/contracts", "/api/inspections", "/api/disputes"],
          windowMs: 60_000,
          max: 2,
        },
        {
          name: "webhooks",
          prefixes: ["/api/webhooks"],
          windowMs: 60_000,
          max: 5,
        },
        {
          name: "default",
          prefixes: ["/api/"],
          windowMs: 60_000,
          max: 3,
        },
      ],
    }),
  );
  app.get("/health", (c) => c.json({ status: "ok" }));
  app.get("/api/auth/get-session", (c) => c.json({ ok: true }));
  app.get("/api/properties", (c) => c.json({ items: [] }));
  app.post("/api/contracts", (c) => c.json({ created: true }, 201));
  app.post("/api/webhooks/midtrans", (c) => c.json({ received: true }));
  app.options("/api/properties", (c) => c.body(null, 204));
  return app;
}

describe("Rate limiting middleware", () => {
  it("enforces per-IP limits with headers and 429 ErrorResponse envelope", async () => {
    let clock = 1_000;
    const app = buildTestApp(() => clock);
    const headers = { "cf-connecting-ip": "203.0.113.10" };

    const r1 = await app.request("/api/properties", { headers });
    expect(r1.status).toBe(200);
    expect(r1.headers.get("X-RateLimit-Limit")).toBe("3");
    expect(r1.headers.get("X-RateLimit-Remaining")).toBe("2");

    await app.request("/api/properties", { headers });
    await app.request("/api/properties", { headers });

    const r4 = await app.request("/api/properties", { headers });
    expect(r4.status).toBe(429);
    expect(r4.headers.get("Retry-After")).toBe("60");
    expect(r4.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(await r4.json()).toEqual({
      success: false,
      code: "RATE_LIMIT_EXCEEDED",
      message: "Too many requests. Please try again later.",
      requestId: "req-test-1",
    });

    // Different IP is isolated
    const otherIp = await app.request("/api/properties", {
      headers: { "cf-connecting-ip": "203.0.113.20" },
    });
    expect(otherIp.status).toBe(200);

    // Resets once the window expires
    clock += 60_000;
    const afterReset = await app.request("/api/properties", { headers });
    expect(afterReset.status).toBe(200);
    expect(afterReset.headers.get("X-RateLimit-Remaining")).toBe("2");
  });

  it("applies stricter bucket limits to expensive POST routes without blocking webhooks", async () => {
    const app = buildTestApp(() => 1_000);
    const headers = { "cf-connecting-ip": "203.0.113.30" };

    expect(
      (await app.request("/api/contracts", { method: "POST", headers })).status,
    ).toBe(201);
    expect(
      (await app.request("/api/contracts", { method: "POST", headers })).status,
    ).toBe(201);
    expect(
      (await app.request("/api/contracts", { method: "POST", headers })).status,
    ).toBe(429);

    // Webhook bucket stays independent and permits higher burst
    expect(
      (await app.request("/api/webhooks/midtrans", { method: "POST", headers }))
        .status,
    ).toBe(200);
  });

  it("skips health, Better Auth routes, and OPTIONS preflight", async () => {
    const app = buildTestApp(() => 1_000);
    const headers = { "cf-connecting-ip": "203.0.113.40" };

    for (let i = 0; i < 6; i++) {
      expect((await app.request("/health", { headers })).status).toBe(200);
      expect(
        (await app.request("/api/auth/get-session", { headers })).status,
      ).toBe(200);
      expect(
        (await app.request("/api/properties", { method: "OPTIONS", headers }))
          .status,
      ).toBe(204);
    }
  });
});
