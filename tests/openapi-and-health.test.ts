import { describe, expect, it, mock } from "bun:test";

// Isolate HTTP seam tests from live PostgreSQL TCP connections
mock.module("../src/db", () => ({
  getDb: () => ({}),
}));

const { app } = await import("../src/app");

const mockEnv = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/rentsafe_test",
  GOOGLE_CLIENT_ID: "test-google-client-id",
  GOOGLE_CLIENT_SECRET: "test-google-client-secret",
  BETTER_AUTH_SECRET: "test-secret-minimum-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:8787",
  FRONTEND_URLS: "http://localhost:3000",
  NODE_ENV: "development",
  CLOUDINARY_CLOUD_NAME: "test-cloud",
  CLOUDINARY_API_KEY: "test-key",
  CLOUDINARY_API_SECRET: "test-secret",
  GOOGLE_GENERATIVE_AI_API_KEY: "test-gemini-key",
  MIDTRANS_SERVER_KEY: "test-midtrans-server",
  MIDTRANS_IS_PRODUCTION: "false",
};

describe("HTTP App Seam (app.fetch)", () => {
  it("returns 200 for root health endpoint", async () => {
    const res = await app.fetch(new Request("http://localhost/"), mockEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("RentSafe-ai API is running.");
  });

  it("returns 200 structured JSON for /health liveness endpoint", async () => {
    const res = await app.fetch(
      new Request("http://localhost/health"),
      mockEnv,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; timestamp: string };
    expect(body.status).toBe("ok");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it("returns 500 with unified ErrorResponse and no config details when env bindings are missing", async () => {
    const res = await app.fetch(new Request("http://localhost/"), {});
    expect(res.status).toBe(500);
    const body = (await res.json()) as {
      success: boolean;
      code: string;
      message: string;
      requestId?: string;
      errors?: unknown;
    };
    expect(body.success).toBe(false);
    expect(body.code).toBe("SERVER_MISCONFIGURATION");
    expect(body.message).toBe("Server misconfiguration");
    expect(body.requestId).toBeDefined();
    expect(body.errors).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("DATABASE_URL");
  });

  it("serves merged OpenAPI schema including Better Auth paths at /api/openapi.json", async () => {
    const res = await app.fetch(
      new Request("http://localhost/api/openapi.json"),
      mockEnv,
    );
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      openapi: string;
      paths: Record<string, unknown>;
    };
    expect(doc.openapi).toBe("3.0.0");
    expect(doc.paths["/health"]).toBeDefined();
    expect(doc.paths["/health/ready"]).toBeDefined();
    expect(doc.paths["/api/properties"]).toBeDefined();
    expect(doc.paths["/api/contracts/generate"]).toBeDefined();
    expect(doc.paths["/api/inspections/analyze"]).toBeDefined();
    expect(
      Object.keys(doc.paths).some((path) => path.startsWith("/api/auth/")),
    ).toBe(true);
  });

  it("serves Scalar API reference HTML at /reference", async () => {
    const res = await app.fetch(
      new Request("http://localhost/reference"),
      mockEnv,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("RentSafe-ai API Reference");
  });

  it("returns consistent 404 JSON payload on unknown routes", async () => {
    const res = await app.fetch(
      new Request("http://localhost/api/non-existent-route"),
      mockEnv,
    );
    expect(res.status).toBe(404);
    const body = (await res.json()) as {
      success: boolean;
      code: string;
      message: string;
      requestId?: string;
    };
    expect(body.success).toBe(false);
    expect(body.code).toBe("ROUTE_NOT_FOUND");
    expect(body.message).toBe("The requested resource does not exist.");
    expect(body.requestId).toBeDefined();
  });

  it("disables /test-login when NODE_ENV is production", async () => {
    const res = await app.fetch(new Request("http://localhost/test-login"), {
      ...mockEnv,
      NODE_ENV: "production",
    });
    expect(res.status).toBe(404);
  });
});
