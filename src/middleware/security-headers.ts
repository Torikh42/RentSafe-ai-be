import { factory } from "@/factory";

/** Applies standard defensive HTTP response headers on every API response. */
export const securityHeadersMiddleware = factory.createMiddleware(
  async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  },
);
