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

export const errorJsonContent = {
  "application/json": { schema: errorResponseSchema },
} as const;

export const standardErrorResponses = {
  400: { description: "Bad Request", content: errorJsonContent },
  401: { description: "Unauthorized", content: errorJsonContent },
  403: { description: "Forbidden", content: errorJsonContent },
  404: { description: "Not Found", content: errorJsonContent },
  409: { description: "Conflict", content: errorJsonContent },
  500: { description: "Internal Server Error", content: errorJsonContent },
} as const;
