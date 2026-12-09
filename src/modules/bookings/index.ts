import { createRouter } from "@/factory";
import { authMiddleware } from "@/middleware/auth";
import {
  acceptBookingHandler,
  cancelBookingHandler,
  createBookingHandler,
  getMyBookingsHandler,
  rejectBookingHandler,
} from "./bookings.handlers";
import {
  acceptBookingRoute,
  cancelBookingRoute,
  createBookingRoute,
  getMyBookingsRoute,
  rejectBookingRoute,
} from "./bookings.routes";

const bookingsRouter = createRouter();

bookingsRouter.use("*", authMiddleware);

bookingsRouter
  .openapi(createBookingRoute, createBookingHandler)
  .openapi(getMyBookingsRoute, getMyBookingsHandler)
  .openapi(acceptBookingRoute, acceptBookingHandler)
  .openapi(rejectBookingRoute, rejectBookingHandler)
  .openapi(cancelBookingRoute, cancelBookingHandler);

export default bookingsRouter;
