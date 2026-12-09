import { getAuth } from "@/auth";
import { factory } from "@/factory";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";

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

  c.set("user", {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image ?? null,
    role: rawRole,
  });
  c.set("session", session.session);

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
