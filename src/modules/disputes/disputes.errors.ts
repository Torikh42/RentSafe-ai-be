import {
  ConflictError,
  ForbiddenError,
  ResourceNotFoundError,
  ValidationError,
} from "@/lib/errors";

export class DisputeNotFoundError extends ResourceNotFoundError {
  constructor(message = "Dispute not found") {
    super("DISPUTE_NOT_FOUND", message, { publicMessage: message });
  }
}

export class DisputeContractNotFoundError extends ResourceNotFoundError {
  constructor(message = "Contract not found") {
    super("CONTRACT_NOT_FOUND", message, { publicMessage: message });
  }
}

export class DisputeVerdictNotFoundError extends ResourceNotFoundError {
  constructor(message = "Verdict record not found") {
    super("VERDICT_NOT_FOUND", message, { publicMessage: message });
  }
}

export class DisputeForbiddenError extends ForbiddenError {
  constructor(message = "Forbidden") {
    super(message, { publicMessage: message });
  }
}

export class DisputeConflictError extends ConflictError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}

export class DisputeValidationError extends ValidationError {
  constructor(message: string) {
    super(message, { publicMessage: message });
  }
}
