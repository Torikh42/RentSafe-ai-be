import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Env } from "@/env";
import { createRouter } from "@/factory";

let handlerBehavior: (req: Request) => Promise<Response> = async () =>
  new Response(JSON.stringify({ session: { id: "s1" } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

mock.module("../src/auth", () => ({
  getAuth: () => ({
    handler: (req: Request) => handlerBehavior(req),
  }),
}));

const { authRouter } = await import("../src/modules/auth");

function buildApp() {
  const app = createRouter();
  app.use("*", async (c, next) => {
    c.set("requestId", "req-auth-1");
    await next();
  });
  app.route("/api/auth", authRouter);
  return app;
}

function makeEnv(nodeEnv: "production" | "development"): Env {
  return {
    FRONTEND_URLS: ["https://app.rentsafe.ai", "http://localhost:3000"],
    NODE_ENV: nodeEnv,
  } as unknown as Env;
}

describe("Auth router HTTP seam", () => {
  beforeEach(() => {
    handlerBehavior = async () =>
      new Response(JSON.stringify({ session: { id: "s1" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
  });

  it("attaches CORS credentials headers only for allowed origins", async () => {
    const app = buildApp();
    const env = makeEnv("production");

    const allowed = await app.request(
      "/api/auth/get-session",
      { headers: { Origin: "https://app.rentsafe.ai" } },
      env,
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://app.rentsafe.ai",
    );
    expect(allowed.headers.get("Access-Control-Allow-Credentials")).toBe(
      "true",
    );

    const denied = await app.request(
      "/api/auth/get-session",
      { headers: { Origin: "https://evil.example" } },
      env,
    );
    expect(denied.status).toBe(200);
    expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(denied.headers.get("Access-Control-Allow-Credentials")).toBeNull();
  });

  it("sanitizes auth errors in production and exposes details in development", async () => {
    handlerBehavior = async () => {
      throw new Error("secret db connection string leaked");
    };
    const app = buildApp();

    const prodRes = await app.request(
      "/api/auth/get-session",
      { headers: { Origin: "https://app.rentsafe.ai" } },
      makeEnv("production"),
    );
    expect(prodRes.status).toBe(500);
    const prodBody = (await prodRes.json()) as Record<string, unknown>;
    expect(prodBody).toEqual({
      success: false,
      code: "AUTH_ERROR",
      message: "Authentication service error",
      requestId: "req-auth-1",
    });
    expect(prodBody.stack).toBeUndefined();

    const devRes = await app.request(
      "/api/auth/get-session",
      { headers: { Origin: "http://localhost:3000" } },
      makeEnv("development"),
    );
    expect(devRes.status).toBe(500);
    const devBody = (await devRes.json()) as Record<string, unknown>;
    expect(devBody.code).toBe("AUTH_ERROR");
    expect(devBody.message).toBe("secret db connection string leaked");
    expect(devBody.requestId).toBe("req-auth-1");
  });
});
