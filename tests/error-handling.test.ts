import { describe, expect, it } from "bun:test";
import { app } from "../src/app";
import { createRouter } from "../src/factory";
import {
  ConflictError,
  ForbiddenError,
  ResourceNotFoundError,
  UnauthorizedError,
  ValidationError,
  asUniqueViolation,
  mapErrorToHttp,
  redactIdentifiers,
} from "../src/lib/errors";
import { requestIdMiddleware } from "../src/middleware/request-id";
import { securityHeadersMiddleware } from "../src/middleware/security-headers";

const mockEnv = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "sec",
  BETTER_AUTH_SECRET: "test-secret-minimum-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:8787",
  FRONTEND_URLS: "http://localhost:3000",
  NODE_ENV: "production",
  CLOUDINARY_CLOUD_NAME: "c",
  CLOUDINARY_API_KEY: "k",
  CLOUDINARY_API_SECRET: "s",
  GOOGLE_GENERATIVE_AI_API_KEY: "g",
  MIDTRANS_SERVER_KEY: "m",
  MIDTRANS_IS_PRODUCTION: "false",
};

describe("DomainError and HTTP Error Envelope Seam", () => {
  it("redacts emails, UUIDs, and long numeric identifiers", () => {
    const raw =
      "User john.doe@example.com with id 550e8400-e29b-41d4-a716-446655440000 and ref 12345678 failed";
    const redacted = redactIdentifiers(raw);
    expect(redacted).not.toContain("john.doe@example.com");
    expect(redacted).not.toContain("550e8400-e29b-41d4-a716-446655440000");
    expect(redacted).not.toContain("12345678");
    expect(redacted).toContain("[redacted]");
  });

  it("maps nested Postgres 23505 unique violation to 409 CONFLICT without leaking detail", () => {
    const cause = {
      message: "Failed query",
      cause: {
        code: "23505",
        constraint: "users_email_unique",
        detail: "Key (email)=(secret@example.com) already exists.",
      },
    };
    expect(asUniqueViolation(cause)).toEqual({
      constraint: "users_email_unique",
    });

    const mapped = mapErrorToHttp(cause, "req-123");
    expect(mapped.status).toBe(409);
    expect(mapped.body).toEqual({
      success: false,
      code: "CONFLICT",
      message: "Resource already exists",
      requestId: "req-123",
    });
  });

  it("maps DomainError subclasses via createRouter globalErrorHandler with correlation headers", async () => {
    const router = createRouter();
    router.use("*", requestIdMiddleware);
    router.use("*", securityHeadersMiddleware);

    router.get("/validation", () => {
      throw new ValidationError("Bad input for tenant@example.com");
    });
    router.get("/unauthorized", () => {
      throw new UnauthorizedError();
    });
    router.get("/forbidden", () => {
      throw new ForbiddenError();
    });
    router.get("/not-found", () => {
      throw new ResourceNotFoundError(
        "PROPERTY_NOT_FOUND",
        "Property 550e8400-e29b-41d4-a716-446655440000 not found",
      );
    });
    router.get("/conflict", () => {
      throw new ConflictError("Booking already exists");
    });
    router.get("/crash", () => {
      throw new Error("Sensitive internal SQL connection string leaked");
    });

    const r400 = await router.fetch(
      new Request("http://localhost/validation", {
        headers: { "X-Request-Id": "req-abc-1" },
      }),
    );
    expect(r400.status).toBe(400);
    expect(r400.headers.get("x-request-id")).toBe("req-abc-1");
    expect(r400.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r400.headers.get("x-frame-options")).toBe("DENY");
    expect((await r400.json()) as unknown).toEqual({
      success: false,
      code: "VALIDATION_ERROR",
      message: "Bad input for [redacted]",
      requestId: "req-abc-1",
    });

    const r404 = await router.fetch(new Request("http://localhost/not-found"));
    expect(r404.status).toBe(404);
    const body404 = (await r404.json()) as {
      code: string;
      message: string;
      requestId?: string;
    };
    expect(body404.code).toBe("PROPERTY_NOT_FOUND");
    expect(body404.message).toBe("Property [redacted] not found");
    expect(body404.requestId).toBeDefined();

    const r500 = await router.fetch(new Request("http://localhost/crash"));
    expect(r500.status).toBe(500);
    const body500 = (await r500.json()) as { code: string; message: string };
    expect(body500.code).toBe("INTERNAL_SERVER_ERROR");
    expect(body500.message).toBe("Internal Server Error");
  });

  it("returns 404 ROUTE_NOT_FOUND, security headers, and X-Request-Id on main app", async () => {
    const res = await app.fetch(
      new Request("http://localhost/api/does-not-exist", {
        headers: { "X-Request-Id": "trace-42" },
      }),
      mockEnv,
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("x-request-id")).toBe("trace-42");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect((await res.json()) as unknown).toEqual({
      success: false,
      code: "ROUTE_NOT_FOUND",
      message: "The requested resource does not exist.",
      requestId: "trace-42",
    });

    const removedTestLogin = await app.fetch(
      new Request("http://localhost/test-login"),
      mockEnv,
    );
    expect(removedTestLogin.status).toBe(404);
  });
});
