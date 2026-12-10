import type { RouteHandler } from "@hono/zod-openapi";
import type { InferSelectModel } from "drizzle-orm";
import { getDb } from "@/db";
import type { properties } from "@/db/schema";
import type { Env } from "@/env";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import { CloudinaryService } from "@/services/cloudinary.service";
import { PropertiesService } from "../properties.service";
import type {
  createPropertyRoute,
  deletePropertyRoute,
  getMyPropertiesRoute,
  updatePropertyRoute,
} from "../routes/landlord.routes";

type Property = InferSelectModel<typeof properties>;

function serializePropertyDates(p: Property) {
  return {
    ...p,
    createdAt:
      p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
    updatedAt:
      p.updatedAt instanceof Date ? p.updatedAt.toISOString() : p.updatedAt,
  };
}

async function uploadPropertyMedia(
  env: Env,
  image: File | undefined,
  images: File[] | undefined,
): Promise<{ imageUrl?: string; imageUrls: string[] }> {
  const cloudinary = new CloudinaryService(
    env.CLOUDINARY_CLOUD_NAME,
    env.CLOUDINARY_API_KEY,
    env.CLOUDINARY_API_SECRET,
  );

  let imageUrl: string | undefined;
  if (image instanceof File) {
    imageUrl = await cloudinary.upload(await image.arrayBuffer(), "properties");
  }

  let imageUrls: string[] = [];
  if (images && images.length > 0) {
    const uploaded = await Promise.all(
      images.map(async (file) =>
        file instanceof File
          ? cloudinary.upload(await file.arrayBuffer(), "properties")
          : null,
      ),
    );
    imageUrls = uploaded.filter((url): url is string => url !== null);
  }

  return { imageUrl, imageUrls };
}

export const createPropertyHandler: RouteHandler<
  typeof createPropertyRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const data = c.req.valid("form");
  const { imageUrl, imageUrls } = await uploadPropertyMedia(
    c.env,
    data.image,
    data.images,
  );

  const { image: _image, images: _images, ...propertyData } = data;
  const service = new PropertiesService(getDb(c.env));
  const property = await service.createProperty(user.id, {
    ...propertyData,
    image: imageUrl || (imageUrls.length > 0 ? imageUrls[0] : undefined),
    images: imageUrls.length > 0 ? imageUrls : undefined,
  });

  return c.json(
    {
      message: "Property created successfully",
      data: serializePropertyDates(property),
    },
    201 as const,
  );
};

export const getMyPropertiesHandler: RouteHandler<
  typeof getMyPropertiesRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const service = new PropertiesService(getDb(c.env));
  const list = await service.getMyProperties(user.id);

  return c.json(
    { message: "Success", data: list.map(serializePropertyDates) },
    200 as const,
  );
};

export const updatePropertyHandler: RouteHandler<
  typeof updatePropertyRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const data = c.req.valid("form");
  const service = new PropertiesService(getDb(c.env));
  // Authorize before any Cloudinary upload so non-owners cannot burn quota
  // or leave orphaned files.
  await service.assertOwner(id, user.id);

  const { imageUrl, imageUrls } = await uploadPropertyMedia(
    c.env,
    data.image,
    data.images,
  );

  const { image: _image, images: _images, ...propertyData } = data;
  const updatePayload = {
    ...propertyData,
    ...(imageUrl || imageUrls.length > 0
      ? { image: imageUrl || imageUrls[0] }
      : {}),
    ...(imageUrls.length > 0 ? { images: imageUrls } : {}),
  };

  const property = await service.updateProperty(id, user.id, updatePayload);

  return c.json(
    {
      message: "Property updated successfully",
      data: serializePropertyDates(property),
    },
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
  const service = new PropertiesService(getDb(c.env));
  await service.deleteProperty(id, user.id);

  return c.json({ message: "Property deleted successfully" }, 200 as const);
};
