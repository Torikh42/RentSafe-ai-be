import type { RouteHandler } from "@hono/zod-openapi";
import type { InferSelectModel } from "drizzle-orm";
import { getDb } from "@/db";
import type { properties } from "@/db/schema";
import type { AppEnv } from "@/factory";
import { PropertyNotFoundError } from "../properties.errors";
import { PropertiesService } from "../properties.service";
import type {
  getPropertyDetailRoute,
  listPropertiesRoute,
  searchPropertiesRoute,
} from "../routes/public.routes";

type Property = InferSelectModel<typeof properties>;

function serializeProperty(p: Property) {
  return {
    ...p,
    createdAt:
      p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
    updatedAt:
      p.updatedAt instanceof Date ? p.updatedAt.toISOString() : p.updatedAt,
  };
}

export const listPropertiesHandler: RouteHandler<
  typeof listPropertiesRoute,
  AppEnv
> = async (c) => {
  const query = c.req.valid("query");
  const service = new PropertiesService(getDb(c.env));
  const result = await service.getProperties(query.cursor, query.limit);

  return c.json(
    {
      message: "Success",
      data: result.data.map(serializeProperty),
      pagination: result.pagination,
    },
    200 as const,
  );
};

export const getPropertyDetailHandler: RouteHandler<
  typeof getPropertyDetailRoute,
  AppEnv
> = async (c) => {
  const { id } = c.req.valid("param");
  const service = new PropertiesService(getDb(c.env));
  const property = await service.getPropertyById(id);

  if (!property) {
    throw new PropertyNotFoundError("Property not found");
  }

  return c.json(
    {
      message: "Success",
      data: serializeProperty(property),
    },
    200 as const,
  );
};

export const searchPropertiesHandler: RouteHandler<
  typeof searchPropertiesRoute,
  AppEnv
> = async (c) => {
  const query = c.req.valid("query");
  const service = new PropertiesService(getDb(c.env));
  const result = await service.searchProperties(
    query.q || "",
    {
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      available: query.available,
    },
    query.cursor,
    query.limit,
  );

  return c.json(
    {
      message: "Success",
      data: result.data.map(serializeProperty),
      pagination: result.pagination,
    },
    200 as const,
  );
};
