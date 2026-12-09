import { z } from "@hono/zod-openapi";

export const errorResponseSchema = z.object({
  success: z.literal(false).optional().openapi({ example: false }),
  code: z.string().optional().openapi({ example: "VALIDATION_ERROR" }),
  message: z.string().openapi({
    example: "An error occurred",
  }),
  errors: z.unknown().optional(),
  requestId: z.string().optional(),
  data: z.array(z.unknown()).optional().openapi({
    example: [],
  }),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
