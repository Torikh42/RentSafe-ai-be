import { beforeEach, describe, expect, it, mock } from "bun:test";

let activeUser: {
  id: string;
  name: string;
  email: string;
  role: string;
} | null = null;

function createQueryChain(rows: unknown[] = []) {
  const chain: Record<string, unknown> = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    where: () => chain,
    orderBy: () => chain,
    limit: () => chain,
    $dynamic: () => chain,
  };
  Object.defineProperty(chain, "then", {
    value: (
      onFulfilled?: (value: unknown[]) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(rows).then(onFulfilled, onRejected),
  });
  return chain;
}

const fakeDb = {
  query: {
    properties: { findMany: async () => [] },
    bookings: { findMany: async () => [] },
  },
  select: () => createQueryChain([]),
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
                id: "sess-1",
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
  NODE_ENV: "production",
  CLOUDINARY_CLOUD_NAME: "c",
  CLOUDINARY_API_KEY: "k",
  CLOUDINARY_API_SECRET: "s",
  GOOGLE_GENERATIVE_AI_API_KEY: "g",
  MIDTRANS_SERVER_KEY: "m",
  MIDTRANS_IS_PRODUCTION: "false",
};

describe("Auth and Role Middleware Seam", () => {
  beforeEach(() => {
    activeUser = null;
  });

  it("keeps public properties listing accessible without a session", async () => {
    const res = await app.fetch(
      new Request("http://localhost/api/properties"),
      mockEnv,
    );
    expect(res.status).toBe(200);
  });

  it("returns 401 UNAUTHORIZED on protected routes without session", async () => {
    const res = await app.fetch(
      new Request("http://localhost/api/bookings/my"),
      mockEnv,
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as { success: boolean; code: string };
    expect(body.success).toBe(false);
    expect(body.code).toBe("UNAUTHORIZED");

    const landlordRes = await app.fetch(
      new Request("http://localhost/api/properties/me"),
      mockEnv,
    );
    expect(landlordRes.status).toBe(401);
  });

  it("enforces requireRole('landlord') with 403 FORBIDDEN for tenants and allows landlords", async () => {
    activeUser = {
      id: "tenant-1",
      name: "Tenant User",
      email: "tenant@example.com",
      role: "tenant",
    };

    const tenantMyProps = await app.fetch(
      new Request("http://localhost/api/properties/me"),
      mockEnv,
    );
    expect(tenantMyProps.status).toBe(403);
    const body403 = (await tenantMyProps.json()) as {
      success: boolean;
      code: string;
    };
    expect(body403.success).toBe(false);
    expect(body403.code).toBe("FORBIDDEN");

    const tenantGenContract = await app.fetch(
      new Request("http://localhost/api/contracts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: "book-1" }),
      }),
      mockEnv,
    );
    expect(tenantGenContract.status).toBe(403);

    activeUser = {
      id: "landlord-1",
      name: "Landlord User",
      email: "landlord@example.com",
      role: "landlord",
    };

    const landlordMyProps = await app.fetch(
      new Request("http://localhost/api/properties/me"),
      mockEnv,
    );
    expect(landlordMyProps.status).toBe(200);

    const bookingsRes = await app.fetch(
      new Request("http://localhost/api/bookings/my"),
      mockEnv,
    );
    expect(bookingsRes.status).toBe(200);
  });
});
