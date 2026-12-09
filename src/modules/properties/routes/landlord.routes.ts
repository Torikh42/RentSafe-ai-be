import { createRoute, z } from "@hono/zod-openapi";
import { standardErrorResponses } from "@/lib/common-schemas";
import {
  propertiesListResponseSchema,
  propertyResponseSchema,
} from "../properties.schema";
import {
  createPropertyFormSchema,
  updatePropertyFormSchema,
} from "./landlord.forms";

export const createPropertyRoute = createRoute({
  operationId: "createProperty",
  method: "post",
  path: "/",
  tags: ["Properties"],
  request: {
    body: {
      content: { "multipart/form-data": { schema: createPropertyFormSchema } },
    },
  },
  responses: {
    201: {
      description: "Property created successfully",
      content: { "application/json": { schema: propertyResponseSchema } },
    },
    ...standardErrorResponses,
  },
});

export const getMyPropertiesRoute = createRoute({
  operationId: "listMyProperties",
  method: "get",
  path: "/me",
  tags: ["Properties"],
  responses: {
    200: {
      description: "Get current landlord's properties",
      content: {
        "application/json": { schema: propertiesListResponseSchema },
      },
    },
    ...standardErrorResponses,
  },
});

export const updatePropertyRoute = createRoute({
  operationId: "updateProperty",
  method: "patch",
  path: "/{id}",
  tags: ["Properties"],
  request: {
    params: z.object({
      id: z.string().openapi({ param: { name: "id", in: "path" } }),
    }),
    body: {
      content: { "multipart/form-data": { schema: updatePropertyFormSchema } },
    },
  },
  responses: {
    200: {
      description: "Property updated successfully",
      content: { "application/json": { schema: propertyResponseSchema } },
    },
    ...standardErrorResponses,
  },
});

export const deletePropertyRoute = createRoute({
  operationId: "deleteProperty",
  method: "delete",
  path: "/{id}",
  tags: ["Properties"],
  request: {
    params: z.object({
      id: z.string().openapi({ param: { name: "id", in: "path" } }),
    }),
  },
  responses: {
    200: {
      description: "Property deleted successfully",
      content: {
        "application/json": { schema: z.object({ message: z.string() }) },
      },
    },
    ...standardErrorResponses,
  },
});
