import * as Sentry from "@sentry/cloudflare";
import { getAuth } from "@/auth";
import { factory } from "@/factory";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getRequestLog } from "@/lib/observability/evlog";

export type PlatformRole = "tenant" | "landlord" | "admin";

/**
 * Authenticates requests via Better Auth session cookies and attaches typed
 * `user` (with non-optional `role`) and `session` onto Hono request context.
 */
export const authMiddleware = factory.createMiddleware(async (c, next) => {
  const auth = getAuth(c.env);
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (!session?.user) {
    throw new UnauthorizedError("Unauthorized", {
      publicMessage: "Unauthorized",
    });
  }

  const rawRole =
    "role" in session.user && typeof session.user.role === "string"
      ? session.user.role
      : "tenant";

  const user = {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image ?? null,
    role: rawRole,
  };
  c.set("user", user);
  c.set("session", session.session);

  getRequestLog()?.set({
    userId: user.id,
    userRole: user.role,
    userEmail: user.email,
    userName: user.name,
  });
  Sentry.setUser({ id: user.id, email: user.email, username: user.name });
  Sentry.setTag("user.role", user.role);

  await next();
});

/**
 * Enforces that the authenticated user holds one of the permitted platform roles.
 * Must run after `authMiddleware`.
 */
export const requireRole = (...allowedRoles: PlatformRole[]) =>
  factory.createMiddleware(async (c, next) => {
    const user = c.get("user");
    if (!user) {
      throw new UnauthorizedError("Unauthorized", {
        publicMessage: "Unauthorized",
      });
    }

    if (!allowedRoles.includes(user.role as PlatformRole)) {
      throw new ForbiddenError("Forbidden", {
        publicMessage: "Forbidden",
        auditReason: `role_required:${allowedRoles.join(",")}`,
      });
    }

    await next();
  });
