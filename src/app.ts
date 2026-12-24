import { Scalar } from "@scalar/hono-api-reference";
import { routePath } from "hono/route";
import { getAuth } from "./auth";
import { EnvSchema } from "./env";
import { createRouter } from "./factory";
import {
  globalErrorHandler,
  routeNotFoundResponse,
  serverMisconfigurationResponse,
} from "./lib/errors";
import { getRequestLog } from "./lib/observability/evlog";
import { corsMiddleware } from "./middleware/cors";
import { rateLimitMiddleware } from "./middleware/rate-limit";
import { requestIdMiddleware } from "./middleware/request-id";
import { securityHeadersMiddleware } from "./middleware/security-headers";
import { authRouter } from "./modules/auth";
import { healthRouter } from "./modules/health";
import { usersRouter } from "./modules/users";
import propertiesRouter from "./modules/properties";
import inspectionsRouter from "./modules/inspections";
import bookingsRouter from "./modules/bookings";
import contractsRouter from "./modules/contracts";
import statisticsRouter from "./modules/statistics";
import escrowsRouter from "./modules/escrows";
import { paymentsRouter } from "./modules/payments";
import webhooksRouter from "./modules/webhooks";
import disputesRouter from "./modules/disputes";
import z from "zod";

const app = createRouter();

const openApiInfo = {
  version: "1.0.0",
  title: "RentSafe-ai API",
  description:
    "API Documentation untuk sistem Rentsafe-ai. Autentikasi utama menggunakan Google OAuth via Better-Auth.",
};

// Request correlation, security headers, and CORS before any route or validation
app.use("*", requestIdMiddleware);
app.use("*", async (c, next) => {
  await next();
  getRequestLog()?.set({ routePath: routePath(c) });
});
app.use("*", securityHeadersMiddleware);
app.use("*", corsMiddleware);
app.use("*", rateLimitMiddleware);

// Env validation setelah CORS
app.use("*", async (c, next) => {
  const result = EnvSchema.safeParse(c.env);
  if (!result.success) {
    return serverMisconfigurationResponse(
      c,
      result.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    );
  }
  await next();
});

// Base OpenAPI Documentation
app.doc("/doc", {
  openapi: "3.0.0",
  info: openApiInfo,
});

const AuthApiSchema = z.object({
  paths: z
    .record(
      z.string(),
      z.record(
        z.string(),
        z.object({ tags: z.array(z.string()).optional() }).passthrough(),
      ),
    )
    .optional(),
  components: z
    .object({
      schemas: z.record(z.string(), z.unknown()).optional(),
      securitySchemes: z.record(z.string(), z.unknown()).optional(),
    })
    .passthrough()
    .optional(),
});

const openAPICache = new Map<string, unknown>();

app.get("/api/openapi.json", async (c) => {
  const cacheKey = c.env.BETTER_AUTH_URL.replace(/\/$/, "");
  if (openAPICache.has(cacheKey)) return c.json(openAPICache.get(cacheKey));

  const auth = getAuth(c.env);
  const rawAuthSchema = await auth.api.generateOpenAPISchema();
  const authSchema = AuthApiSchema.parse(rawAuthSchema);

  const honoSchema = app.getOpenAPIDocument({
    openapi: "3.0.0",
    info: openApiInfo,
  });

  const authPaths = authSchema.paths || {};
  const authComponents = authSchema.components || {};

  const mergedPaths: Record<string, unknown> = { ...honoSchema.paths };
  for (const path in authPaths) {
    const methods = authPaths[path];
    for (const method in methods) {
      const routeInfo = methods[method];
      if (!routeInfo.tags) {
        routeInfo.tags = ["Auth"];
      }
    }
    mergedPaths[`/api/auth${path}`] = methods;
  }

  const mergedSchema = {
    ...honoSchema,
    paths: mergedPaths,
    components: {
      ...honoSchema.components,
      ...authComponents,
      schemas: {
        ...honoSchema.components?.schemas,
        ...authComponents.schemas,
      },
    },
  };

  openAPICache.set(cacheKey, mergedSchema);
  return c.json(mergedSchema);
});

app.get(
  "/reference",
  Scalar({
    pageTitle: "RentSafe-ai API Reference",
    theme: "kepler",
    sources: [{ url: "/api/openapi.json", title: "RentSafe-ai API" }],
  }),
);

// Auth — semua /api/auth/* didelegasikan ke Better Auth
app.route("/api/auth", authRouter);

// Users
app.route("/api/users", usersRouter);

// Properties
app.route("/api/properties", propertiesRouter);

// Bookings
app.route("/api/bookings", bookingsRouter);

// Contracts
app.route("/api/contracts", contractsRouter);

// Statistics
app.route("/api/statistics", statisticsRouter);

// Inspections
app.route("/api/inspections", inspectionsRouter);

// Escrows
app.route("/api/escrows", escrowsRouter);

// Payments
app.route("/api/payments", paymentsRouter);

// Webhooks
app.route("/api/webhooks", webhooksRouter);

// Disputes
app.route("/api/disputes", disputesRouter);

app.get("/", (c) => c.text("RentSafe-ai API is running."));

app.route("/health", healthRouter);

app.notFound(routeNotFoundResponse);

app.onError(globalErrorHandler);

export { app };
