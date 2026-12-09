import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { Env } from "@/env";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import { CloudinaryService } from "@/services/cloudinary.service";
import { InspectionValidationError } from "./inspections.errors";
import type {
  analyzeInspectionRoute,
  compareInspectionsRoute,
  getPropertyInspectionsRoute,
} from "./inspections.routes";
import {
  analyzeAndSaveInspection,
  comparePropertyInspections,
  listPropertyInspections,
} from "./inspections.service";

function makeCloudinary(env: Env): CloudinaryService {
  return new CloudinaryService(
    env.CLOUDINARY_CLOUD_NAME,
    env.CLOUDINARY_API_KEY,
    env.CLOUDINARY_API_SECRET,
  );
}

export const analyzeInspectionHandler: RouteHandler<
  typeof analyzeInspectionRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { propertyId, contractId, type, images } = c.req.valid("form");
  const files = Array.isArray(images) ? images : [images];
  if (!images || files.length === 0) {
    throw new InspectionValidationError("Please upload at least one image");
  }

  const inspection = await analyzeAndSaveInspection(
    getDb(c.env),
    makeCloudinary(c.env),
    c.env.GOOGLE_GENERATIVE_AI_API_KEY,
    { userId: user.id, propertyId, contractId, type, files },
  );

  if (!inspection) {
    return c.json({ error: "Failed to retrieve saved inspection" }, 500);
  }
  return c.json(inspection, 201);
};

export const getPropertyInspectionsHandler: RouteHandler<
  typeof getPropertyInspectionsRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { propertyId } = c.req.valid("param");
  const result = await listPropertyInspections(
    getDb(c.env),
    makeCloudinary(c.env),
    c.env.GOOGLE_GENERATIVE_AI_API_KEY,
    propertyId,
    user.id,
  );

  return c.json(result, 200);
};

export const compareInspectionsHandler: RouteHandler<
  typeof compareInspectionsRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const result = await comparePropertyInspections(
    getDb(c.env),
    makeCloudinary(c.env),
    c.env.GOOGLE_GENERATIVE_AI_API_KEY,
    id,
    user.id,
  );

  return c.json(result, 200);
};
