import { describe, expect, test } from "bun:test";
import type { DbClient } from "@/db";
import { BookingPropertyNotFoundError } from "@/modules/bookings/bookings.errors";
import { createBooking } from "@/modules/bookings/bookings.service";
import { PropertyNotFoundError } from "@/modules/properties/properties.errors";
import { PropertiesService } from "@/modules/properties/properties.service";
import { UsersService } from "@/modules/users/users.service";

function createFakeDb(rowsQueue: unknown[][] = []): DbClient {
  const queue = [...rowsQueue];
  const next = () => queue.shift() ?? [];

  const chain = (): Record<string, unknown> => {
    const node: Record<string, unknown> = {
      from: () => chain(),
      where: () => chain(),
      leftJoin: () => chain(),
      innerJoin: () => chain(),
      orderBy: () => chain(),
      limit: () => chain(),
      $dynamic: () => chain(),
      set: () => chain(),
      values: () => chain(),
      returning: async () => next(),
      then: (
        onFulfilled?: (value: unknown[]) => unknown,
        onRejected?: (err: unknown) => unknown,
      ) => Promise.resolve(next()).then(onFulfilled, onRejected),
    };
    return node;
  };

  return {
    select: () => chain(),
    insert: () => chain(),
    update: () => chain(),
    delete: () => chain(),
  } as unknown as DbClient;
}

describe("Repository & Service Seam Tests (injected DbClient)", () => {
  test("UsersService.updateRole delegates to users.repository with injected db", async () => {
    const db = createFakeDb([[]]);
    const service = new UsersService(db);

    const role = await service.updateRole("user_123", "landlord");
    expect(role).toBe("landlord");
  });

  test("PropertiesService.getProperties computes hasNext & nextCursor accurately", async () => {
    const now = new Date("2026-12-09T10:00:00.000Z");
    const older = new Date("2026-12-08T10:00:00.000Z");
    const extra = new Date("2026-12-07T10:00:00.000Z");

    const db = createFakeDb([
      [
        { id: "p1", createdAt: now },
        { id: "p2", createdAt: older },
        { id: "p3", createdAt: extra },
      ],
    ]);
    const service = new PropertiesService(db);

    const page = await service.getProperties(undefined, 2);
    expect(page.data).toHaveLength(2);
    expect(page.pagination.hasNext).toBe(true);
    expect(page.pagination.nextCursor).toBe(
      Buffer.from(older.toISOString()).toString("base64"),
    );
  });

  test("PropertiesService.updateProperty throws PropertyNotFoundError when repository returns null", async () => {
    const db = createFakeDb([[]]);
    const service = new PropertiesService(db);

    await expect(
      service.updateProperty("missing", "landlord_1", { name: "Updated" }),
    ).rejects.toBeInstanceOf(PropertyNotFoundError);
  });

  test("createBooking throws BookingPropertyNotFoundError when property does not exist", async () => {
    const db = createFakeDb([[]]);

    await expect(
      createBooking(
        db,
        "tenant_1",
        "prop_missing",
        "2026-12-10T00:00:00.000Z",
        "2027-01-10T00:00:00.000Z",
      ),
    ).rejects.toBeInstanceOf(BookingPropertyNotFoundError);
  });
});
