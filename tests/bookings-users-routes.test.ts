import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Context, Next } from "hono";
import type { Env } from "@/env";
import { createRouter, type AppEnv } from "@/factory";
import { globalErrorHandler, UnauthorizedError } from "@/lib/errors";
import { BookingForbiddenError } from "@/modules/bookings/bookings.errors";

let activeUser: { id: string; role: string } | null = null;
let lastStatusAction: string | null = null;
let updateStatusError: Error | null = null;
let updatedUserRole: { userId: string; role: string } | null = null;

const sampleBooking = {
  id: "book_1",
  propertyId: "prop_1",
  userId: "usr_1",
  startDate: new Date("2026-01-01T00:00:00.000Z"),
  endDate: new Date("2026-12-31T00:00:00.000Z"),
  status: "pending" as const,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

mock.module("../src/middleware/auth", () => ({
  authMiddleware: async (c: Context<AppEnv>, next: Next) => {
    if (!activeUser) throw new UnauthorizedError();
    c.set("user", activeUser as unknown as AppEnv["Variables"]["user"]);
    await next();
  },
}));

mock.module("../src/db", () => ({
  getDb: () => ({}),
}));

mock.module("../src/modules/bookings/bookings.service", () => ({
  createBooking: async () => sampleBooking,
  getMyBookings: async () => [sampleBooking],
  updateBookingStatus: async (
    _db: unknown,
    _userId: string,
    _role: string,
    _id: string,
    action: string,
  ) => {
    lastStatusAction = action;
    if (updateStatusError) throw updateStatusError;
    return sampleBooking;
  },
}));

mock.module("../src/modules/users/users.service", () => ({
  UsersService: class {
    async updateRole(userId: string, role: string) {
      updatedUserRole = { userId, role };
      return role;
    }
  },
}));

const { default: bookingsRouter } = await import("../src/modules/bookings");
const { usersRouter } = await import("../src/modules/users");

function buildApp() {
  const app = createRouter();
  app.use("*", async (c, next) => {
    c.set("requestId", "req-http-1");
    await next();
  });
  app.route("/api/bookings", bookingsRouter);
  app.route("/api/users", usersRouter);
  app.onError(globalErrorHandler);
  return app;
}

const dummyEnv = {} as Env;

describe("Bookings and users HTTP router seam", () => {
  beforeEach(() => {
    activeUser = null;
    lastStatusAction = null;
    updateStatusError = null;
    updatedUserRole = null;
  });

  it("enforces 401 on unauthenticated bookings and users requests", async () => {
    const app = buildApp();
    expect((await app.request("/api/bookings/my", {}, dummyEnv)).status).toBe(
      401,
    );
    expect(
      (
        await app.request(
          "/api/users/me",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ role: "tenant" }),
          },
          dummyEnv,
        )
      ).status,
    ).toBe(401);
  });

  it("validates create booking input and formats ISO dates on 201 and GET /my", async () => {
    activeUser = { id: "usr_1", role: "tenant" };
    const app = buildApp();

    const invalid = await app.request(
      "/api/bookings",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId: "" }),
      },
      dummyEnv,
    );
    expect(invalid.status).toBe(400);

    const created = await app.request(
      "/api/bookings",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: "prop_1",
          startDate: "2026-01-01T00:00:00.000Z",
          endDate: "2026-12-31T00:00:00.000Z",
        }),
      },
      dummyEnv,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      data: { startDate: string };
    };
    expect(createdBody.data.startDate).toBe("2026-01-01T00:00:00.000Z");

    const list = await app.request("/api/bookings/my", {}, dummyEnv);
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { data: unknown[] };
    expect(listBody.data).toHaveLength(1);
  });

  it("dispatches accept, reject, cancel actions and maps forbidden errors to 403", async () => {
    activeUser = { id: "landlord_1", role: "landlord" };
    const app = buildApp();

    for (const action of ["accept", "reject", "cancel"] as const) {
      const res = await app.request(
        `/api/bookings/book_1/${action}`,
        { method: "POST" },
        dummyEnv,
      );
      expect(res.status).toBe(200);
      expect(lastStatusAction).toBe(action);
    }

    updateStatusError = new BookingForbiddenError("Not allowed");
    const forbidden = await app.request(
      "/api/bookings/book_1/accept",
      { method: "POST" },
      dummyEnv,
    );
    expect(forbidden.status).toBe(403);
  });

  it("validates role updates on PATCH /api/users/me", async () => {
    activeUser = { id: "usr_1", role: "tenant" };
    const app = buildApp();

    const invalid = await app.request(
      "/api/users/me",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "admin" }),
      },
      dummyEnv,
    );
    expect(invalid.status).toBe(400);

    const ok = await app.request(
      "/api/users/me",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "landlord" }),
      },
      dummyEnv,
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      message: "Role updated successfully",
      role: "landlord",
    });
    expect(updatedUserRole).toEqual({ userId: "usr_1", role: "landlord" });
  });
});
