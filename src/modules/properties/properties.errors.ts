import { ResourceNotFoundError } from "@/lib/errors";

export class PropertyNotFoundError extends ResourceNotFoundError {
  constructor(message = "Property not found or unauthorized") {
    super("PROPERTY_NOT_FOUND", message, { publicMessage: message });
  }
}
