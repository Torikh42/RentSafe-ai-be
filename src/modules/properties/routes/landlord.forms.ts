import { z } from "@hono/zod-openapi";

function parseFacilities(v: string | string[] | undefined) {
  if (typeof v === "string") {
    try {
      const parsed: unknown = JSON.parse(v);
      return Array.isArray(parsed) ? (parsed as string[]) : [v];
    } catch {
      return [v];
    }
  }
  return v;
}

const fileField = z
  .custom<File>((v) => v instanceof File)
  .openapi({ type: "string", format: "binary" });

const imagesField = z
  .union([fileField, z.array(fileField)])
  .optional()
  .transform((v) => (Array.isArray(v) ? v : v ? [v] : []));

export const createPropertyFormSchema = z.object({
  name: z.string().min(1),
  address: z.string().min(1),
  price: z.coerce.number().int().positive(),
  description: z.string().optional(),
  type: z.enum(["kos", "apartemen"]).optional().default("kos"),
  rooms: z.coerce.number().int().positive().optional().default(1),
  facilities: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform(parseFacilities),
  available: z
    .string()
    .default("true")
    .transform((v) => v === "true" || v === "1"),
  image: fileField.optional(),
  images: imagesField,
});

export const updatePropertyFormSchema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  price: z.coerce.number().int().positive().optional(),
  description: z.string().optional(),
  type: z.enum(["kos", "apartemen"]).optional(),
  rooms: z.coerce.number().int().positive().optional(),
  facilities: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform(parseFacilities),
  available: z
    .string()
    .transform((v) => v === "true" || v === "1")
    .optional(),
  image: fileField.optional(),
  images: imagesField,
});
