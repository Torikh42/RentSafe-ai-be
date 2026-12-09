import { ulid } from "ulid";
import type { DbClient } from "@/db";
import {
  BookingConflictError,
  BookingForbiddenError,
  BookingNotFoundError,
  BookingPropertyNotFoundError,
  BookingValidationError,
} from "./bookings.errors";
import {
  findBookingById,
  findBookingsForLandlord,
  findBookingsForTenant,
  findPropertyBookingOverlap,
  findPropertyById,
  findTenantBookingOverlap,
  insertBooking,
  updateBookingAndMaybeDraftContract,
  updateBookingOnly,
} from "./bookings.repository";

export const createBooking = async (
  db: DbClient,
  userId: string,
  propertyId: string,
  startDate: string,
  endDate: string,
) => {
  const property = await findPropertyById(db, propertyId);
  if (!property) {
    throw new BookingPropertyNotFoundError("Property not found");
  }

  const start = new Date(startDate);
  const end = new Date(endDate);

  const [tenantOverlap, propertyOverlap] = await Promise.all([
    findTenantBookingOverlap(db, userId, start, end),
    findPropertyBookingOverlap(db, propertyId, start, end),
  ]);

  if (tenantOverlap.length > 0) {
    throw new BookingConflictError(
      "Anda sudah memiliki pengajuan sewa aktif (pending/approved) yang bertabrakan dengan jadwal periode sewa ini.",
    );
  }

  if (propertyOverlap.length > 0) {
    throw new BookingConflictError(
      "Properti ini sudah disewa oleh orang lain pada rentang tanggal tersebut.",
    );
  }

  return insertBooking(db, {
    id: `book_${ulid()}`,
    propertyId,
    userId,
    startDate: start,
    endDate: end,
  });
};

export const getMyBookings = async (
  db: DbClient,
  userId: string,
  role: string,
) => {
  if (role === "landlord") {
    return findBookingsForLandlord(db, userId);
  }
  return findBookingsForTenant(db, userId);
};

export const updateBookingStatus = async (
  db: DbClient,
  userId: string,
  role: string,
  bookingId: string,
  action: "accept" | "reject" | "cancel",
) => {
  const booking = await findBookingById(db, bookingId);
  if (!booking) {
    throw new BookingNotFoundError("Booking not found");
  }

  const property = await findPropertyById(db, booking.propertyId);
  if (!property) {
    throw new BookingPropertyNotFoundError(
      "Property associated with booking not found",
    );
  }

  if (action === "cancel") {
    if (booking.userId !== userId) {
      throw new BookingForbiddenError("Unauthorized to cancel this booking");
    }
    return updateBookingOnly(db, bookingId, "cancelled");
  }

  if (action === "accept" || action === "reject") {
    if (role !== "landlord") {
      throw new BookingForbiddenError(
        "Only landlords can accept or reject bookings",
      );
    }
    if (property.landlordId !== userId) {
      throw new BookingForbiddenError("Unauthorized to modify this booking");
    }

    return updateBookingAndMaybeDraftContract(db, {
      bookingId,
      propertyId: booking.propertyId,
      tenantId: booking.userId,
      landlordId: property.landlordId,
      startDate: booking.startDate,
      endDate: booking.endDate,
      monthlyRent: property.price,
      status: action === "accept" ? "approved" : "rejected",
      createDraftContract: action === "accept",
    });
  }

  throw new BookingValidationError("Invalid action");
};
