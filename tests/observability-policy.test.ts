import { describe, expect, it } from "bun:test";
import type * as Sentry from "@sentry/cloudflare";
import {
  getSentryOptions,
  isCriticalTraceRoute,
  resolveBaselineTraceRate,
  scrubSentryEvent,
  shouldDrainEventToSentry,
} from "../src/lib/observability";
import { checkReadiness } from "../src/modules/health/health.service";

type SamplerArg = Parameters<
  NonNullable<NonNullable<ReturnType<typeof getSentryOptions>>["tracesSampler"]>
>[0];

function samplerContext(url: string): SamplerArg {
  return {
    normalizedRequest: { url, method: "POST" },
    inheritOrSampleWith: (rate: number) => rate,
  } as unknown as SamplerArg;
}

describe("Observability policy", () => {
  it("returns undefined Sentry options when SENTRY_DSN is unset", () => {
    expect(getSentryOptions({})).toBeUndefined();
    expect(getSentryOptions({ SENTRY_DSN: "   " })).toBeUndefined();
  });

  it("configures Sentry with userInfo dataCollection, release, and clamped sample rate", () => {
    const opts = getSentryOptions({
      SENTRY_DSN: "https://key@sentry.example/1",
      SENTRY_ENVIRONMENT: "production",
      SENTRY_RELEASE: "abc123",
      SENTRY_TRACES_SAMPLE_RATE: "2.5",
    });
    expect(opts).toBeDefined();
    expect(opts?.dataCollection?.userInfo).toBe(true);
    expect(opts?.dataCollection?.cookies).toBe(false);
    expect(opts?.release).toBe("abc123");
    expect(resolveBaselineTraceRate(undefined)).toBe(0.05);
    expect(resolveBaselineTraceRate("not-a-number")).toBe(0.05);
    expect(resolveBaselineTraceRate("-1")).toBe(0);
    expect(resolveBaselineTraceRate("2.5")).toBe(1);
  });

  it("samples critical money and dispute routes at 1.0 and others at baseline", () => {
    const opts = getSentryOptions({
      SENTRY_DSN: "https://key@sentry.example/1",
      SENTRY_TRACES_SAMPLE_RATE: "0.05",
    });
    const sample = opts?.tracesSampler;
    expect(sample).toBeDefined();
    expect(isCriticalTraceRoute("/api/escrows/esc-1/pay")).toBe(true);
    expect(isCriticalTraceRoute("/api/webhooks/midtrans")).toBe(true);
    expect(isCriticalTraceRoute("/api/disputes/d-1/arbitrate")).toBe(true);
    expect(isCriticalTraceRoute("/api/properties")).toBe(false);

    expect(
      sample?.(samplerContext("https://api.test/api/escrows/e1/pay")),
    ).toBe(1);
    expect(
      sample?.(samplerContext("https://api.test/api/webhooks/midtrans")),
    ).toBe(1);
    expect(
      sample?.(samplerContext("https://api.test/api/disputes/d1/verdict")),
    ).toBe(1);
    expect(sample?.(samplerContext("https://api.test/api/properties"))).toBe(
      0.05,
    );
    expect(sample?.(samplerContext("https://api.test/health"))).toBe(0.05);
  });

  it("scrubs secrets and sensitive headers while preserving event.user", () => {
    const event = {
      user: { id: "u-1", email: "tenant@test.com", username: "Budi" },
      request: {
        headers: {
          Authorization: "Bearer super-secret-token",
          Cookie: "rents.session_token=xyz",
          "x-better-auth-secret": "auth-secret",
          "Content-Type": "application/json",
        },
        data: {
          password: "pw",
          nested: { apiKey: "k-123", note: "token eyJhbGciOiJIUzI1NiJ9.a.b" },
        },
      },
      extra: { refreshToken: "rt-1", ok: "keep" },
    } as unknown as Sentry.ErrorEvent;

    const scrubbed = scrubSentryEvent(event);
    expect(scrubbed.user).toEqual({
      id: "u-1",
      email: "tenant@test.com",
      username: "Budi",
    });
    expect(scrubbed.request?.headers).toEqual({
      "Content-Type": "application/json",
    });
    expect(scrubbed.request?.data).toEqual({
      password: "[redacted]",
      nested: { apiKey: "[redacted]", note: "token [redacted]" },
    });
    expect(scrubbed.extra).toEqual({ refreshToken: "[redacted]", ok: "keep" });
  });

  it("drains errors, warnings, critical routes at 100% and info baseline at 1%", () => {
    const base = {
      timestamp: "2026-12-23T00:00:00.000Z",
      service: "s",
      environment: "prod",
    };
    expect(
      shouldDrainEventToSentry({ ...base, level: "error" }, () => 0.99),
    ).toBe(true);
    expect(
      shouldDrainEventToSentry({ ...base, level: "warn" }, () => 0.99),
    ).toBe(true);
    expect(
      shouldDrainEventToSentry(
        { ...base, level: "info", routePath: "/api/escrows/{id}" },
        () => 0.99,
      ),
    ).toBe(true);
    expect(
      shouldDrainEventToSentry(
        { ...base, level: "info", routePath: "/api/webhooks/midtrans" },
        () => 0.99,
      ),
    ).toBe(true);
    expect(
      shouldDrainEventToSentry(
        { ...base, level: "info", routePath: "/api/disputes/{id}" },
        () => 0.99,
      ),
    ).toBe(true);
    expect(
      shouldDrainEventToSentry(
        { ...base, level: "info", routePath: "/api/auth/get-session" },
        () => 0.99,
      ),
    ).toBe(true);
    expect(
      shouldDrainEventToSentry(
        { ...base, level: "info", routePath: "/api/properties" },
        () => 0.005,
      ),
    ).toBe(true);
    expect(
      shouldDrainEventToSentry(
        { ...base, level: "info", routePath: "/api/properties" },
        () => 0.5,
      ),
    ).toBe(false);
  });

  it("checkReadiness handles ok, driver failure, and timeout without leaking details", async () => {
    const ok = await checkReadiness(async () => {});
    expect(ok.ok).toBe(true);
    expect(ok.body.status).toBe("ok");
    expect(ok.body.checks.database).toBe("ok");

    const failed = await checkReadiness(async () => {
      throw new Error("password authentication failed for postgres://secret");
    });
    expect(failed.ok).toBe(false);
    expect(failed.body.status).toBe("unavailable");
    expect(JSON.stringify(failed.body)).not.toContain("secret");
    expect(JSON.stringify(failed.body)).not.toContain("postgres://");

    const timedOut = await checkReadiness(
      () => new Promise<void>(() => {}),
      30,
    );
    expect(timedOut.ok).toBe(false);
    expect(timedOut.body.status).toBe("unavailable");
  });
});
