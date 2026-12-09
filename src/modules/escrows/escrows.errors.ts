import {
  ConflictError,
  ForbiddenError,
  ResourceNotFoundError,
  ValidationError,
} from "@/lib/errors";

export class EscrowNotFoundError extends ResourceNotFoundError {
  constructor(message = "Escrow not found") {
    super("ESCROW_NOT_FOUND", message, { publicMessage: message });
  }
}

export class EscrowContractNotFoundError extends ResourceNotFoundError {
  constructor(message = "Contract not found") {
    super("CONTRACT_NOT_FOUND", message, { publicMessage: message });
  }
}

export class EscrowInspectionNotFoundError extends ResourceNotFoundError {
  constructor(message = "Inspection not found") {
    super("INSPECTION_NOT_FOUND", message, { publicMessage: message });
  }
}

export class EscrowForbiddenError extends ForbiddenError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}

export class EscrowConflictError extends ConflictError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}

export class EscrowValidationError extends ValidationError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}
