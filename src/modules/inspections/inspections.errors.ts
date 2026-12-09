import {
  ForbiddenError,
  ResourceNotFoundError,
  ValidationError,
} from "@/lib/errors";

export class InspectionNotFoundError extends ResourceNotFoundError {
  constructor(message = "Inspection not found") {
    super("INSPECTION_NOT_FOUND", message, { publicMessage: message });
  }
}

export class InspectionPropertyNotFoundError extends ResourceNotFoundError {
  constructor(message = "Property not found") {
    super("PROPERTY_NOT_FOUND", message, { publicMessage: message });
  }
}

export class InspectionContractNotFoundError extends ResourceNotFoundError {
  constructor(message = "Contract not found") {
    super("CONTRACT_NOT_FOUND", message, { publicMessage: message });
  }
}

export class InspectionForbiddenError extends ForbiddenError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}

export class InspectionValidationError extends ValidationError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}
