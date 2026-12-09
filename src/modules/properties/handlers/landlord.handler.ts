import type { RouteHandler } from "@hono/zod-openapi";
import type { AppEnv } from "../../../factory";
import type {
  createPropertyRoute,
  getMyPropertiesRoute,
  updatePropertyRoute,
  deletePropertyRoute,
} from "../routes/landlord.routes";
import { PropertiesService } from "../properties.service";
import { getDb } from "@/db";
import { properties } from "@/db/schema";
import type { InferSelectModel } from "drizzle-orm";
import { UnauthorizedError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { CloudinaryService } from "../../../services/cloudinary.service";

type Property = InferSelectModel<typeof properties>;

export const createPropertyHandler: RouteHandler<
  typeof createPropertyRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const data = c.req.valid("form");
  const db = getDb(c.env);

  const cloudinary = new CloudinaryService(
    c.env.CLOUDINARY_CLOUD_NAME,
    c.env.CLOUDINARY_API_KEY,
    c.env.CLOUDINARY_API_SECRET,
  );

  let imageUrl: string | undefined;
  if (data.image && data.image instanceof File) {
    const arrayBuffer = await data.image.arrayBuffer();
    imageUrl = await cloudinary.upload(arrayBuffer, "properties");
  }

  let imageUrls: string[] = [];
  if (data.images && data.images.length > 0) {
    const uploadPromises = data.images.map(async (file) => {
      if (file instanceof File) {
        const arrayBuffer = await file.arrayBuffer();
        return cloudinary.upload(arrayBuffer, "properties");
      }
      return null;
    });
    const results = await Promise.all(uploadPromises);
    imageUrls = results.filter((url): url is string => url !== null);
  }

  const { image: _image, images: _images, ...propertyData } = data;
  const propertiesService = new PropertiesService(db);
  const property = await propertiesService.createProperty(user.id, {
    ...propertyData,
    image: imageUrl || (imageUrls.length > 0 ? imageUrls[0] : undefined),
    images: imageUrls.length > 0 ? imageUrls : undefined,
  });

  return c.json(
    { message: "Property created successfully", data: property },
    201 as const,
  );
};

export const getMyPropertiesHandler: RouteHandler<
  typeof getMyPropertiesRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.get("user");
    if (!user) throw new UnauthorizedError();

    const db = getDb(c.env);
    const properties = await db.query.properties.findMany({
      where: (p, { eq }) => eq(p.landlordId, user.id),
      orderBy: (p, { desc }) => [desc(p.createdAt)],
    });

    const serialized = properties.map((p: Property) => ({
      ...p,
      createdAt:
        p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
      updatedAt:
        p.updatedAt instanceof Date ? p.updatedAt.toISOString() : p.updatedAt,
    }));

    return c.json({ message: "Success", data: serialized }, 200 as const);
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    logger.error("properties.get_my_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error", data: [] }, 500 as const);
  }
};

export const updatePropertyHandler: RouteHandler<
  typeof updatePropertyRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const data = c.req.valid("form");
  const db = getDb(c.env);

  const cloudinary = new CloudinaryService(
    c.env.CLOUDINARY_CLOUD_NAME,
    c.env.CLOUDINARY_API_KEY,
    c.env.CLOUDINARY_API_SECRET,
  );

  let imageUrl: string | undefined;
  if (data.image && data.image instanceof File) {
    const arrayBuffer = await data.image.arrayBuffer();
    imageUrl = await cloudinary.upload(arrayBuffer, "properties");
  }

  let imageUrls: string[] = [];
  if (data.images && data.images.length > 0) {
    const uploadPromises = data.images.map(async (file) => {
      if (file instanceof File) {
        const arrayBuffer = await file.arrayBuffer();
        return cloudinary.upload(arrayBuffer, "properties");
      }
      return null;
    });
    const results = await Promise.all(uploadPromises);
    imageUrls = results.filter((url): url is string => url !== null);
  }

  const { image: _image, images: _images, ...propertyData } = data;
  const updatePayload = {
    ...propertyData,
    ...(imageUrl || imageUrls.length > 0
      ? { image: imageUrl || imageUrls[0] }
      : {}),
    ...(imageUrls.length > 0 ? { images: imageUrls } : {}),
  };

  const propertiesService = new PropertiesService(db);

  const property = await propertiesService.updateProperty(
    id,
    user.id,
    updatePayload,
  );

  if (!property) {
    return c.json(
      { message: "Property not found or unauthorized" },
      404 as const,
    );
  }

  return c.json(
    { message: "Property updated successfully", data: property },
    200 as const,
  );
};

export const deletePropertyHandler: RouteHandler<
  typeof deletePropertyRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const db = getDb(c.env);
  const propertiesService = new PropertiesService(db);

  await propertiesService.deleteProperty(id, user.id);

  return c.json({ message: "Property deleted successfully" }, 200 as const);
};
