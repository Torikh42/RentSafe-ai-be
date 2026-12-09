import { Scalar } from "@scalar/hono-api-reference";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { getAuth } from "./auth";
import { EnvSchema } from "./env";
import { createRouter } from "./factory";
import { corsMiddleware } from "./middleware/cors";
import { authRouter } from "./modules/auth";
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

// cors pertama sebelum validation apapun
app.use("*", corsMiddleware);

// Env validation setelah CORS
app.use("*", async (c, next) => {
  const result = EnvSchema.safeParse(c.env);
  if (!result.success) {
    const errors = result.error.issues.map((i) => i.message);
    return c.json({ message: "Server misconfiguration", errors }, 500);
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
  const cacheKey = c.env.DATABASE_URL;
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

// Temporary Testing UI for Google Login (disabled in production)
app.get("/test-login", (c) => {
  if (c.env.NODE_ENV === "production") {
    return c.json({ message: "Route not found", data: [] }, 404);
  }
  return c.html(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Test OAuth Login</title>
        <style>
          body { font-family: sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; background: #f0f0f0; }
          .card { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; }
          h1 { margin-bottom: 20px; font-size: 24px; }
          button { padding: 15px 30px; font-size: 18px; cursor: pointer; background: #4285F4; color: white; border: none; border-radius: 5px; }
          button:hover { background: #3367D6; }
          pre { margin-top: 20px; text-align: left; background: #f5f5f5; padding: 15px; border-radius: 5px; font-size: 12px; max-height: 300px; overflow: auto; }
          .status { margin-top: 10px; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="card">
          <h1>Test OAuth Login</h1>
          <button onclick="login()">Login with Google</button>
          <div class="status" id="status"></div>
          <pre id="result"></pre>
        </div>
        <script>
          async function login() {
            const statusEl = document.getElementById("status");
            const resultEl = document.getElementById("result");
            statusEl.textContent = "Redirecting to Google...";
            resultEl.textContent = "";
            try {
              const res = await fetch("/api/auth/sign-in/social", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ provider: "google", callbackURL: "${c.env.BETTER_AUTH_URL.replace(/\/$/, "")}/test-login" })
              });
              const data = await res.json();
              if (data.url) {
                window.location.href = data.url;
              } else {
                statusEl.textContent = "Error";
                resultEl.textContent = JSON.stringify(data, null, 2);
              }
            } catch (e) {
              statusEl.textContent = "Error";
              resultEl.textContent = e.message;
            }
          }

          // Check if returning from OAuth callback
          const urlParams = new URLSearchParams(window.location.search);
          if (urlParams.has("code") || urlParams.has("error")) {
            document.getElementById("status").textContent = "Callback received. Checking session...";
            fetch("/api/auth/get-session")
              .then(r => r.json())
              .then(data => {
                document.getElementById("status").textContent = data?.user ? "Logged in!" : "Not logged in";
                document.getElementById("result").textContent = JSON.stringify(data, null, 2);
              })
              .catch(e => {
                document.getElementById("status").textContent = "Session check failed";
                document.getElementById("result").textContent = e.message;
              });
          }
        </script>
      </body>
    </html>
  `);
});

app.notFound((c) => {
  return c.json({ message: "Route not found", data: [] }, 404);
});

app.onError((err, c) => {
  console.error("Global Hono Error:", err);

  const status =
    "status" in err && typeof err.status === "number" ? err.status : 500;

  return c.json(
    {
      message:
        c.env.NODE_ENV === "development"
          ? err.message
          : "Internal Server Error",
      data: c.env.NODE_ENV === "development" ? [err.stack] : [],
    },
    status as ContentfulStatusCode,
  );
});

export { app };
