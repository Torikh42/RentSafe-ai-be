import type { RouteHandler } from "@hono/zod-openapi";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  createBooking,
  getMyBookings,
  updateBookingStatus,
} from "./bookings.service";
import {
  acceptBookingRoute,
  cancelBookingRoute,
  createBookingRoute,
  getMyBookingsRoute,
  rejectBookingRoute,
} from "./bookings.routes";

const formatBookingDates = <
  T extends {
    startDate: string | Date;
    endDate: string | Date;
    createdAt: string | Date;
    updatedAt: string | Date;
  },
>(
  booking: T,
) => ({
  ...booking,
  startDate:
    booking.startDate instanceof Date
      ? booking.startDate.toISOString()
      : (booking.startDate as string),
  endDate:
    booking.endDate instanceof Date
      ? booking.endDate.toISOString()
      : (booking.endDate as string),
  createdAt:
    booking.createdAt instanceof Date
      ? booking.createdAt.toISOString()
      : (booking.createdAt as string),
  updatedAt:
    booking.updatedAt instanceof Date
      ? booking.updatedAt.toISOString()
      : (booking.updatedAt as string),
});

export const createBookingHandler: RouteHandler<
  typeof createBookingRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  try {
    const { propertyId, startDate, endDate } = c.req.valid("json");
    const booking = await createBooking(
      c.env,
      user.id,
      propertyId,
      startDate,
      endDate,
    );

    return c.json(
      { message: "Booking created", data: formatBookingDates(booking) },
      201,
    );
  } catch (error) {
    return c.json(
      { message: error instanceof Error ? error.message : "Bad Request" },
      400,
    );
  }
};

export const getMyBookingsHandler: RouteHandler<
  typeof getMyBookingsRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  try {
    const bookings = await getMyBookings(c.env, user.id, user.role);
    const formattedBookings = bookings.map(formatBookingDates);
    return c.json(
      { message: "List of user bookings", data: formattedBookings },
      200,
    );
  } catch (error) {
    logger.error("bookings.get_my_failed", {
      requestId: c.get("requestId"),
      error,
    });
    return c.json({ message: "Internal Server Error" }, 500);
  }
};

export const acceptBookingHandler: RouteHandler<
  typeof acceptBookingRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");

  try {
    const booking = await updateBookingStatus(
      c.env,
      user.id,
      user.role,
      id,
      "accept",
    );
    return c.json(
      { message: "Booking accepted", data: formatBookingDates(booking) },
      200,
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error";
    if (msg.includes("Unauthorized") || msg.includes("Only landlords")) {
      return c.json({ message: msg }, 403);
    }
    if (msg.includes("not found")) {
      return c.json({ message: msg }, 404);
    }
    return c.json({ message: msg }, 400);
  }
};

export const rejectBookingHandler: RouteHandler<
  typeof rejectBookingRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");

  try {
    const booking = await updateBookingStatus(
      c.env,
      user.id,
      user.role,
      id,
      "reject",
    );
    return c.json(
      { message: "Booking rejected", data: formatBookingDates(booking) },
      200,
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error";
    if (msg.includes("Unauthorized") || msg.includes("Only landlords")) {
      return c.json({ message: msg }, 403);
    }
    if (msg.includes("not found")) {
      return c.json({ message: msg }, 404);
    }
    return c.json({ message: msg }, 400);
  }
};

export const cancelBookingHandler: RouteHandler<
  typeof cancelBookingRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");

  try {
    const booking = await updateBookingStatus(
      c.env,
      user.id,
      user.role,
      id,
      "cancel",
    );
    return c.json(
      { message: "Booking cancelled", data: formatBookingDates(booking) },
      200,
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error";
    if (msg.includes("Unauthorized")) {
      return c.json({ message: msg }, 403);
    }
    if (msg.includes("not found")) {
      return c.json({ message: msg }, 404);
    }
    return c.json({ message: msg }, 400);
  }
};
