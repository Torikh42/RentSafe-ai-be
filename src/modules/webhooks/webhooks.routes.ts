import { createRoute, z } from "@hono/zod-openapi";
import { errorJsonContent } from "@/lib/common-schemas";

export const midtransWebhookRoute = createRoute({
  operationId: "handleMidtransWebhook",
  method: "post",
  path: "/midtrans",
  summary: "Midtrans Payment Webhook Notification",
  description: "Handles Midtrans payment callback notifications",
  tags: ["Webhooks"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({}).passthrough(),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Notification received and processed",
      content: {
        "application/json": {
          schema: z.object({
            status: z.string(),
            message: z.string(),
          }),
        },
      },
    },
    400: {
      description: "Bad Request / Verification Failed",
      content: errorJsonContent,
    },
    404: { description: "Not Found", content: errorJsonContent },
    500: { description: "Internal Server Error", content: errorJsonContent },
  },
});
