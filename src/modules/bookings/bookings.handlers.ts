import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import {
  acceptBookingRoute,
  cancelBookingRoute,
  createBookingRoute,
  getMyBookingsRoute,
  rejectBookingRoute,
} from "./bookings.routes";
import {
  createBooking,
  getMyBookings,
  updateBookingStatus,
} from "./bookings.service";

const toISO = (val: string | Date) =>
  val instanceof Date ? val.toISOString() : val;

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
  startDate: toISO(booking.startDate),
  endDate: toISO(booking.endDate),
  createdAt: toISO(booking.createdAt),
  updatedAt: toISO(booking.updatedAt),
});

export const createBookingHandler: RouteHandler<
  typeof createBookingRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { propertyId, startDate, endDate } = c.req.valid("json");
  const booking = await createBooking(
    getDb(c.env),
    user.id,
    propertyId,
    startDate,
    endDate,
  );

  return c.json(
    { message: "Booking created", data: formatBookingDates(booking) },
    201,
  );
};

export const getMyBookingsHandler: RouteHandler<
  typeof getMyBookingsRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const list = await getMyBookings(getDb(c.env), user.id, user.role);
  return c.json(
    { message: "List of user bookings", data: list.map(formatBookingDates) },
    200,
  );
};

export const acceptBookingHandler: RouteHandler<
  typeof acceptBookingRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const booking = await updateBookingStatus(
    getDb(c.env),
    user.id,
    user.role,
    id,
    "accept",
  );
  return c.json(
    { message: "Booking accepted", data: formatBookingDates(booking) },
    200,
  );
};

export const rejectBookingHandler: RouteHandler<
  typeof rejectBookingRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const booking = await updateBookingStatus(
    getDb(c.env),
    user.id,
    user.role,
    id,
    "reject",
  );
  return c.json(
    { message: "Booking rejected", data: formatBookingDates(booking) },
    200,
  );
};

export const cancelBookingHandler: RouteHandler<
  typeof cancelBookingRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const booking = await updateBookingStatus(
    getDb(c.env),
    user.id,
    user.role,
    id,
    "cancel",
  );
  return c.json(
    { message: "Booking cancelled", data: formatBookingDates(booking) },
    200,
  );
};
