import {
  ConflictError,
  ForbiddenError,
  ResourceNotFoundError,
  ValidationError,
} from "@/lib/errors";

export class BookingNotFoundError extends ResourceNotFoundError {
  constructor(message = "Booking not found") {
    super("BOOKING_NOT_FOUND", message, { publicMessage: message });
  }
}

export class BookingPropertyNotFoundError extends ResourceNotFoundError {
  constructor(message = "Property not found") {
    super("PROPERTY_NOT_FOUND", message, { publicMessage: message });
  }
}

export class BookingConflictError extends ConflictError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}

export class BookingForbiddenError extends ForbiddenError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}

export class BookingValidationError extends ValidationError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}
