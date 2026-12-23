import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { ExecutionContext } from "@cloudflare/workers-types";
import { DomainError, ValidationError } from "../src/lib/errors/domain-error";

interface CapturedCall {
  error: unknown;
  level?: string;
  fingerprint?: string[];
  tags: Record<string, string>;
  user?: { id?: string; email?: string; username?: string };
  contexts: Record<string, unknown>;
}

const capturedCalls: CapturedCall[] = [];
const scopeTags: Record<string, string> = {};
let activeUser: {
  id: string;
  name: string;
  email: string;
  role: string;
} | null = null;
let pingBehavior: () => Promise<void> = async () => {};
let pingCalls = 0;

let currentScope: CapturedCall | null = null;

mock.module("@sentry/cloudflare", () => ({
  withSentry: (_opts: unknown, handler: unknown) => handler,
  getActiveSpan: () => undefined,
  setTag: (key: string, value: string) => {
    scopeTags[key] = value;
  },
  setUser: () => {},
  withScope: (fn: (scope: unknown) => void) => {
    const prev = currentScope;
    const entry: CapturedCall = { error: undefined, tags: {}, contexts: {} };
    currentScope = entry;
    const scope = {
      setLevel: (level: string) => {
        entry.level = level;
      },
      setFingerprint: (fp: string[]) => {
        entry.fingerprint = fp;
      },
      setTag: (key: string, value: string) => {
        entry.tags[key] = value;
      },
      setUser: (user: { id?: string; email?: string; username?: string }) => {
        entry.user = user;
      },
      setContext: (name: string, ctx: unknown) => {
        entry.contexts[name] = ctx;
      },
    };
    try {
      fn(scope);
    } finally {
      currentScope = prev;
    }
  },
  captureException: (error: unknown) => {
    if (currentScope) {
      currentScope.error = error;
      capturedCalls.push(currentScope);
    } else {
      capturedCalls.push({ error, tags: { ...scopeTags }, contexts: {} });
    }
  },
}));

mock.module("../src/db", () => ({
  getDb: () => ({
    query: {
      properties: { findMany: async () => [] },
    },
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => [],
          }),
        }),
        orderBy: () => ({
          limit: async () => [],
        }),
      }),
    }),
  }),
}));

mock.module("../src/db/ping", () => ({
  pingDatabase: async () => {
    pingCalls += 1;
    await pingBehavior();
  },
}));

mock.module("../src/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async (opts: { headers: Headers }) => {
        const token = opts.headers.get("x-test-user");
        if (token === "u1") {
          return {
            user: {
              id: "user-1",
              name: "Tenant One",
              email: "one@test.com",
              role: "tenant",
            },
            session: { id: "s1", userId: "user-1", expiresAt: new Date() },
          };
        }
        if (token === "u2") {
          return {
            user: {
              id: "user-2",
              name: "Landlord Two",
              email: "two@test.com",
              role: "landlord",
            },
            session: { id: "s2", userId: "user-2", expiresAt: new Date() },
          };
        }
        return activeUser
          ? {
              user: activeUser,
              session: {
                id: "s-active",
                userId: activeUser.id,
                expiresAt: new Date(),
              },
            }
          : null;
      },
      generateOpenAPISchema: async () => ({ paths: {}, components: {} }),
    },
  }),
}));

const { workerHandler } = await import("../src/index");
const { ensureLoggerInitialized } =
  await import("../src/lib/observability/evlog");

// Re-initialize evlog capturing console.info/warn/error directly for assertions.
const emittedLogs: Array<Record<string, unknown>> = [];
function captureConsole() {
  emittedLogs.length = 0;
  const origInfo = console.info;
  const origWarn = console.warn;
  const origError = console.error;
  const record = (msg: unknown) => {
    if (msg && typeof msg === "object") {
      emittedLogs.push(msg as Record<string, unknown>);
    } else if (typeof msg === "string") {
      try {
        emittedLogs.push(JSON.parse(msg) as Record<string, unknown>);
      } catch {
        // ignore non-json console output
      }
    }
  };
  console.info = record;
  console.warn = record;
  console.error = record;
  return () => {
    console.info = origInfo;
    console.warn = origWarn;
    console.error = origError;
  };
}

const mockEnv = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "sec",
  BETTER_AUTH_SECRET: "test-secret-minimum-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:8787",
  FRONTEND_URLS: "http://localhost:3000" as unknown as string[],
  NODE_ENV: "development" as const,
  CLOUDINARY_CLOUD_NAME: "c",
  CLOUDINARY_API_KEY: "k",
  CLOUDINARY_API_SECRET: "s",
  GOOGLE_GENERATIVE_AI_API_KEY: "g",
  MIDTRANS_SERVER_KEY: "m",
  MIDTRANS_IS_PRODUCTION: "false" as unknown as boolean,
  SENTRY_RELEASE: "sha-test-123",
};

function createCtx(): { ctx: ExecutionContext; flush: () => Promise<void> } {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => {
      pending.push(p);
    },
    passThroughOnException: () => {},
  } as unknown as ExecutionContext;
  return {
    ctx,
    flush: async () => {
      await Promise.all(pending);
    },
  };
}

class DegradedTestError extends DomainError {
  readonly code = "UPSTREAM_DEGRADED";
  readonly httpStatus = 503 as const;
  constructor() {
    super("Upstream degraded", {
      userImpact: "degraded",
      publicMessage: "Service temporarily degraded",
    });
  }
}

class ActionableTestError extends DomainError {
  readonly code = "LEDGER_MISMATCH";
  readonly httpStatus = 422 as const;
  constructor() {
    super("Ledger mismatch", {
      userImpact: "operator_actionable",
      publicMessage: "Operation could not be completed",
    });
  }
}

describe("Worker observability seam", () => {
  beforeEach(() => {
    capturedCalls.length = 0;
    for (const k of Object.keys(scopeTags)) delete scopeTags[k];
    activeUser = null;
    pingCalls = 0;
    pingBehavior = async () => {};
    ensureLoggerInitialized(mockEnv, { forceReinit: true });
  });

  it("serves GET /health without DB ping and sets X-Request-Id and X-RentSafe-Release", async () => {
    const restore = captureConsole();
    try {
      const { ctx, flush } = createCtx();
      const res = await workerHandler.fetch(
        new Request("http://localhost/health", {
          headers: { "X-Request-Id": "req-health-1" },
        }),
        mockEnv,
        ctx,
      );
      await flush();

      expect(res.status).toBe(200);
      expect(pingCalls).toBe(0);
      expect(res.headers.get("X-Request-Id")).toBe("req-health-1");
      expect(res.headers.get("X-RentSafe-Release")).toBe("sha-test-123");

      const completed = emittedLogs.filter(
        (e) => e.eventName === "request.completed",
      );
      expect(completed).toHaveLength(1);
      expect(completed[0].requestId).toBe("req-health-1");
      expect(completed[0].status).toBe(200);
      expect(completed[0].routePath).toBe("/health");
      expect(typeof completed[0].durationMs).toBe("number");
    } finally {
      restore();
    }
  });

  it("serves GET /health/ready returning 200 on success and 503 without leaking error text", async () => {
    const { ctx: c1, flush: f1 } = createCtx();
    const okRes = await workerHandler.fetch(
      new Request("http://localhost/health/ready"),
      mockEnv,
      c1,
    );
    await f1();
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as {
      status: string;
      checks: { database: string };
    };
    expect(okBody.status).toBe("ok");
    expect(okBody.checks.database).toBe("ok");

    pingBehavior = async () => {
      throw new Error("FATAL: password failed for neon-secret-host");
    };
    const { ctx: c2, flush: f2 } = createCtx();
    const failRes = await workerHandler.fetch(
      new Request("http://localhost/health/ready"),
      mockEnv,
      c2,
    );
    await f2();
    expect(failRes.status).toBe(503);
    const raw = await failRes.text();
    expect(raw).not.toContain("neon-secret-host");
    expect(raw).not.toContain("password");
    expect(JSON.parse(raw)).toMatchObject({
      status: "unavailable",
      checks: { database: "unavailable" },
    });
  });

  it("allows sentry-trace, baggage, X-Request-Id and exposes correlation headers in CORS", async () => {
    const { ctx, flush } = createCtx();
    const res = await workerHandler.fetch(
      new Request("http://localhost/health", {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:3000",
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers":
            "sentry-trace, baggage, X-Request-Id",
        },
      }),
      mockEnv,
      ctx,
    );
    await flush();

    const allowHeaders = res.headers.get("Access-Control-Allow-Headers") ?? "";
    expect(allowHeaders).toContain("sentry-trace");
    expect(allowHeaders).toContain("baggage");
    expect(allowHeaders).toContain("X-Request-Id");

    const { ctx: c2, flush: f2 } = createCtx();
    const getRes = await workerHandler.fetch(
      new Request("http://localhost/health", {
        headers: { Origin: "http://localhost:3000" },
      }),
      mockEnv,
      c2,
    );
    await f2();
    const exposeHeaders =
      getRes.headers.get("Access-Control-Expose-Headers") ?? "";
    expect(exposeHeaders).toContain("X-Request-Id");
    expect(exposeHeaders).toContain("X-RentSafe-Release");
  });

  it("isolates wide events across concurrent authenticated requests", async () => {
    const restore = captureConsole();
    try {
      const { ctx: c1, flush: f1 } = createCtx();
      const { ctx: c2, flush: f2 } = createCtx();

      const [r1, r2] = await Promise.all([
        workerHandler.fetch(
          new Request("http://localhost/api/properties/me", {
            headers: { "X-Request-Id": "req-u1", "x-test-user": "u1" },
          }),
          mockEnv,
          c1,
        ),
        workerHandler.fetch(
          new Request("http://localhost/api/properties/me", {
            headers: { "X-Request-Id": "req-u2", "x-test-user": "u2" },
          }),
          mockEnv,
          c2,
        ),
      ]);
      await Promise.all([f1(), f2()]);

      expect(r1.headers.get("X-Request-Id")).toBe("req-u1");
      expect(r2.headers.get("X-Request-Id")).toBe("req-u2");

      const completed = emittedLogs.filter(
        (e) => e.eventName === "request.completed",
      );
      expect(completed).toHaveLength(2);
      const e1 = completed.find((e) => e.requestId === "req-u1");
      const e2 = completed.find((e) => e.requestId === "req-u2");
      expect(e1?.userId).toBe("user-1");
      expect(e1?.userRole).toBe("tenant");
      expect(e2?.userId).toBe("user-2");
      expect(e2?.userRole).toBe("landlord");
    } finally {
      restore();
    }
  });

  it("captures only actionable/degraded DomainErrors and 5xx, skipping expected 4xx", async () => {
    const { Hono } = await import("hono");
    const { globalErrorHandler } = await import("../src/lib/errors");
    const testApp = new Hono<{
      Variables: { requestId?: string; user?: typeof activeUser };
    }>();
    testApp.onError(globalErrorHandler as never);
    testApp.use("*", async (c, next) => {
      c.set("requestId", "req-err-1");
      if (c.req.header("x-with-user") === "1") {
        c.set("user", {
          id: "u-9",
          name: "Budi",
          email: "budi@test.com",
          role: "landlord",
        });
      }
      await next();
    });
    testApp.post("/api/escrows/:id/settle", (c) => {
      const mode = c.req.query("mode");
      if (mode === "expected") {
        throw new ValidationError("Bad input", {
          userImpact: "user_correctable",
        });
      }
      if (mode === "actionable") throw new ActionableTestError();
      if (mode === "degraded") throw new DegradedTestError();
      throw new Error("boom");
    });

    const restore = captureConsole();
    try {
      const r400 = await testApp.request(
        "/api/escrows/e1/settle?mode=expected",
        { method: "POST" },
      );
      expect(r400.status).toBe(400);
      expect(capturedCalls).toHaveLength(0);

      await testApp.request("/api/escrows/e1/settle?mode=actionable", {
        method: "POST",
        headers: { "x-with-user": "1" },
      });
      await testApp.request("/api/escrows/e1/settle?mode=degraded", {
        method: "POST",
      });
      await testApp.request("/api/escrows/e1/settle?mode=boom", {
        method: "POST",
      });

      expect(capturedCalls).toHaveLength(3);
      expect(capturedCalls[0].error).toBeInstanceOf(ActionableTestError);
      expect(capturedCalls[0].user).toEqual({
        id: "u-9",
        email: "budi@test.com",
        username: "Budi",
      });
      expect(capturedCalls[0].fingerprint).toEqual([
        "handled-failure",
        "LEDGER_MISMATCH",
        "POST",
        "/api/escrows/:id/settle",
      ]);
      expect(capturedCalls[1].error).toBeInstanceOf(DegradedTestError);
      expect(capturedCalls[2].error).toBeInstanceOf(Error);
    } finally {
      restore();
    }
  });
});
