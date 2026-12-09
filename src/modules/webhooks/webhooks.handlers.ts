import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { logger } from "@/lib/logger";
import type { midtransWebhookRoute } from "./webhooks.routes";
import {
  type MidtransWebhookPayload,
  processMidtransWebhook,
} from "./webhooks.service";

export const midtransWebhookHandler: RouteHandler<
  typeof midtransWebhookRoute,
  AppEnv
> = async (c) => {
  try {
    const payload = (await c.req.json()) as MidtransWebhookPayload;
    const result = await processMidtransWebhook(
      getDb(c.env),
      {
        serverKey: c.env.MIDTRANS_SERVER_KEY,
        isProduction: c.env.MIDTRANS_IS_PRODUCTION,
      },
      payload,
      c.get("requestId"),
    );

    return c.json(
      { status: result.status, message: result.message },
      result.statusCode,
    );
  } catch (err) {
    logger.error("webhook.midtrans.failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json(
      { status: "error", message: "Internal Server Error" },
      500 as const,
    );
  }
};
