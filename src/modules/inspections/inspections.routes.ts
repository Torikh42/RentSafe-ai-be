import { createRoute, z } from "@hono/zod-openapi";
import { standardErrorResponses } from "@/lib/common-schemas";
import { InspectionResponseSchema } from "./inspections.schema";

export const analyzeInspectionRoute = createRoute({
  operationId: "analyzeInspection",
  method: "post",
  path: "/analyze",
  tags: ["Inspections"],
  summary: "Upload photos and analyze property condition via AI",
  description:
    "Uploads images to R2 and generates an AI inspection report using Gemini.",
  request: {
    body: {
      content: {
        "multipart/form-data": {
          schema: z.object({
            propertyId: z.string(),
            contractId: z.string().optional(),
            type: z.enum(["pre", "post"]),
            images: z
              .custom<File | File[]>(
                (v) =>
                  v instanceof File ||
                  (Array.isArray(v) && v.every((i) => i instanceof File)),
              )
              .openapi({
                type: "array",
                items: { type: "string", format: "binary" },
              }),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      content: { "application/json": { schema: InspectionResponseSchema } },
      description: "Inspection created successfully",
    },
    ...standardErrorResponses,
  },
});

export const getPropertyInspectionsRoute = createRoute({
  operationId: "getPropertyInspections",
  method: "get",
  path: "/property/{propertyId}",
  tags: ["Inspections"],
  summary: "Get all inspections for a property",
  request: {
    params: z.object({
      propertyId: z
        .string()
        .openapi({ param: { name: "propertyId", in: "path" } }),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: z.array(InspectionResponseSchema) },
      },
      description: "List of inspections",
    },
    ...standardErrorResponses,
  },
});

export const compareInspectionsRoute = createRoute({
  operationId: "compareInspections",
  method: "post",
  path: "/{id}/compare",
  tags: ["Inspections"],
  summary: "Compare a check-out inspection with its baseline check-in",
  request: {
    params: z.object({
      id: z.string().openapi({ param: { name: "id", in: "path" } }),
    }),
  },
  responses: {
    200: {
      content: { "application/json": { schema: InspectionResponseSchema } },
      description: "Comparison completed successfully",
    },
    ...standardErrorResponses,
  },
});
