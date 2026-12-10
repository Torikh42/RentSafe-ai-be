import type { z } from "zod";
import type { DbClient } from "@/db";
import { PropertyNotFoundError } from "./properties.errors";
import {
  deletePropertyByOwner,
  findPropertiesByLandlord,
  findPropertyByIdWithLandlord,
  findPropertyLandlordId,
  findPublicPropertiesPage,
  insertProperty,
  type PropertySearchFilters,
  searchPropertiesPage,
  updatePropertyByOwner,
} from "./properties.repository";
import type {
  createPropertySchema,
  updatePropertySchema,
} from "./properties.schema";

function decodeCursor(cursor?: string): Date | undefined {
  if (!cursor) return undefined;
  try {
    const decoded = new Date(Buffer.from(cursor, "base64").toString("utf-8"));
    return Number.isNaN(decoded.getTime()) ? undefined : decoded;
  } catch {
    return undefined;
  }
}

function buildCursorPage<T extends { createdAt: Date }>(
  rows: T[],
  limit: number,
) {
  const result = [...rows];
  const hasNext = result.length > limit;
  if (hasNext) result.pop();

  const last = result.length > 0 ? result[result.length - 1] : undefined;
  const nextCursor = last
    ? Buffer.from(last.createdAt.toISOString()).toString("base64")
    : undefined;

  return {
    data: result,
    pagination: { limit, hasNext, nextCursor },
  };
}

export class PropertiesService {
  constructor(private db: DbClient) {}

  async createProperty(
    landlordId: string,
    data: z.infer<typeof createPropertySchema>,
  ) {
    const id = crypto.randomUUID();
    return insertProperty(this.db, {
      id,
      landlordId,
      name: data.name,
      address: data.address,
      price: data.price,
      description: data.description ?? undefined,
      image: data.image ?? undefined,
      type: data.type,
      rooms: data.rooms,
      facilities: data.facilities || [],
      images: data.images || [],
      available: data.available,
    });
  }

  async getMyProperties(landlordId: string) {
    return findPropertiesByLandlord(this.db, landlordId);
  }

  async getProperties(cursor?: string, limit: number = 12) {
    const rows = await findPublicPropertiesPage(
      this.db,
      limit,
      decodeCursor(cursor),
    );
    return buildCursorPage(rows, limit);
  }

  async getPropertyById(id: string) {
    return findPropertyByIdWithLandlord(this.db, id);
  }

  async searchProperties(
    query: string,
    filters?: PropertySearchFilters,
    cursor?: string,
    limit: number = 12,
  ) {
    const rows = await searchPropertiesPage(
      this.db,
      query,
      filters,
      limit,
      decodeCursor(cursor),
    );
    return buildCursorPage(rows, limit);
  }

  /**
   * Cheap ownership gate to run before side effects (e.g. media uploads).
   * Missing and foreign properties are indistinguishable to avoid enumeration.
   */
  async assertOwner(propertyId: string, landlordId: string) {
    const ownerId = await findPropertyLandlordId(this.db, propertyId);
    if (ownerId !== landlordId) throw new PropertyNotFoundError();
  }

  async updateProperty(
    propertyId: string,
    landlordId: string,
    data: z.infer<typeof updatePropertySchema>,
  ) {
    const updated = await updatePropertyByOwner(
      this.db,
      propertyId,
      landlordId,
      data,
    );
    if (!updated) throw new PropertyNotFoundError();
    return updated;
  }

  async deleteProperty(propertyId: string, landlordId: string) {
    return deletePropertyByOwner(this.db, propertyId, landlordId);
  }
}
