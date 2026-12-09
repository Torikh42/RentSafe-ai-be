import {
  ForbiddenError,
  ResourceNotFoundError,
  ValidationError,
} from "@/lib/errors";

export class ContractNotFoundError extends ResourceNotFoundError {
  constructor(message = "Contract not found") {
    super("CONTRACT_NOT_FOUND", message, { publicMessage: message });
  }
}

export class ContractBookingNotFoundError extends ResourceNotFoundError {
  constructor(message = "Booking or related entities not found") {
    super("BOOKING_NOT_FOUND", message, { publicMessage: message });
  }
}

export class ContractForbiddenError extends ForbiddenError {
  constructor(message = "Forbidden") {
    super(message, { publicMessage: message });
  }
}

export class ContractValidationError extends ValidationError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}
