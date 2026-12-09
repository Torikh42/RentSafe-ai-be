import { getAuth } from "@/auth";
import { createRouter } from "@/factory";
import { logger } from "@/lib/logger";

const router = createRouter();

router.on(["POST", "GET"], "/*", async (c) => {
  const requestId = c.get("requestId");
  const frontendUrls = c.env.FRONTEND_URLS;
  const allowedOrigins = Array.isArray(frontendUrls)
    ? frontendUrls
    : (frontendUrls as string).split(",").map((url) => url.trim());

  const origin = c.req.header("Origin");
  const corsHeaders: Record<string, string> = {};

  if (origin && allowedOrigins.includes(origin)) {
    corsHeaders["Access-Control-Allow-Origin"] = origin;
    corsHeaders["Access-Control-Allow-Credentials"] = "true";
  }

  try {
    logger.info("auth.request", {
      requestId,
      method: c.req.method,
      path: c.req.path,
    });
    const authResponse = await getAuth(c.env).handler(c.req.raw);

    const newHeaders = new Headers(authResponse.headers);
    Object.entries(corsHeaders).forEach(([key, value]) => {
      if (!newHeaders.has(key)) {
        newHeaders.set(key, value);
      }
    });

    return new Response(authResponse.body, {
      status: authResponse.status,
      statusText: authResponse.statusText,
      headers: newHeaders,
    });
  } catch (error: unknown) {
    logger.error("auth.handler_failed", { requestId, error });

    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    const errorStack = error instanceof Error ? error.stack : undefined;

    return c.json(
      {
        success: false as const,
        code: "AUTH_ERROR",
        message:
          c.env.NODE_ENV === "development"
            ? errorMessage
            : "Authentication service error",
        ...(requestId ? { requestId } : {}),
        ...(c.env.NODE_ENV === "development" && errorStack
          ? { stack: errorStack }
          : {}),
      },
      500,
      corsHeaders,
    );
  }
});

export const authRouter = router;
