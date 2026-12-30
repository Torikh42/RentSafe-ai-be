# AGENTS.MD — RentSafe AI Backend Directives

> **SYSTEM INSTRUCTION:** Authoritative architecture guide and Golden Rules for all AI agents working in `RentSafe-ai-be`. Read before modifying code.

---

## 1. Project Overview

**Project:** RentSafe AI — Backend API (`Torikh42/RentSafe-ai-be`)
**Purpose:** API powering **Contracts**, visual **Inspections**, **Escrow**/**Settlement**, and bounded 2-round AI **Disputes** for boarding houses (`kos`) and apartments in Indonesia.
**Domain Terms:** Follow `../GLOSSARY.md` consistently (**User**, **Tenant**, **Landlord**, **Admin**, **Property**, **Booking**, **Contract**, **Fairness Score**, **Inspection**, **Baseline Inspection**, **Check-out Inspection**, **Dispute**, **Mediation Round**, **Verdict**, **Deposit**, **Escrow**, **Settlement**, **Payment**).

**Reference Docs:**
- `IMPLEMENTATION_PLAN.md` — Actual endpoint inventory, services, and P2 backlog
- `../GLOSSARY.md` — Shared domain language across FE and BE
- `../docs/adr/` — Architectural decision records
- `Geost_RentSafeAI.md` — Historical product proposal

---

## 2. Tech Stack (Strict)

| Layer              | Tech                                                      | Notes                                                     |
| ------------------ | --------------------------------------------------------- | --------------------------------------------------------- |
| Runtime            | **Cloudflare Workers** (Wrangler)                         | Access env via `c.env`                                    |
| Framework          | Hono v4+                                                  | Lightweight web framework                                 |
| OpenAPI            | `@hono/zod-openapi` + `@scalar/hono-api-reference`        | `createRoute` + Zod schemas, Scalar UI at `/reference`    |
| Auth               | Better Auth (Google OAuth + email/password)               | Cookie sessions mounted at `/api/auth/*`                  |
| Database           | Neon Serverless PostgreSQL                                | Pooled via `env.HYPERDRIVE` in production                 |
| ORM                | Drizzle ORM                                               | Modular schema under `src/db/schema/`                     |
| Storage            | **Cloudinary**                                            | Signed upload/destroy (`cloudinary.service.ts`)           |
| AI                 | **Google Gemini** via `ai` + `@ai-sdk/google`             | Ordered 3.x fallback runner (`src/services/ai-models.ts`) |
| Payment            | **Midtrans** Snap API                                     | SHA-512 timing-safe webhook verification                  |
| Observability      | **Sentry (`@sentry/cloudflare`) + `evlog`**               | Wide-event logs, error capture, release SHA header        |
| Validation / Types | Zod v4, TypeScript strict (`tsgo`)                        | Avoid `any`                                               |
| Quality / Tests    | Oxlint, Oxfmt, Bun (`scripts/test-isolated.ts`)           | Isolated test runner                                      |

---

## 3. The 8 Golden Rules

### Rule 1: The Factory Rule
Always create module routers with `createRouter()` from `@/factory`. Avoid instantiating `new Hono()` or `new OpenAPIHono()` directly in modules.

### Rule 2: The OpenAPI Documentation Rule
Define every route with `createRoute()` and mount via `router.openapi()` so `/doc`, `/api/openapi.json`, and `openapi.json` stay complete.

### Rule 3: The Validation Rule
Declare `request.body`, `request.params`, and `request.query` Zod schemas inside `createRoute()` and read validated input via `c.req.valid(...)`.

### Rule 4: The Service Purity Rule
Keep services testable without Hono. Pass primitive arguments or typed inputs, never Hono Context (`c`).

### Rule 5: The Environment Variable Rule
In Cloudflare Workers, read environment variables from `c.env` (typed by `EnvSchema` in `src/env.ts`), never `process.env`.

### Rule 6: The Zod ISO Date Rule
Use `z.string().datetime()` for timestamp fields in OpenAPI schemas because `z.date()` cannot be represented in JSON Schema.

### Rule 7: The Import Direction Rule
- `modules/` may import `db/`, `auth.ts`, `env.ts`, `lib/`, `middleware/`, and `services/`.
- `services/` may import `db/`, `env.ts`, and `lib/`.
- Share cross-module logic through `services/`; do not import `modules/A` from `modules/B`.

### Rule 8: The Database Connection Rule
Create a fresh client per request via `getDb(env)` (`src/db/index.ts`). Module-level singleton pools break after Worker isolate freeze. Every client created inside `runWithDbScope` (`src/db/scope.ts`) is automatically registered and closed when the request completes.

---

## 4. Operational Guardrails

- **AI Calls:** Route all Gemini calls through `runWithGeminiFallback` in `src/services/ai-models.ts` (enforces `GEMINI_MODELS`, `AI_TEXT_TIMEOUT_MS = 12_000`, `AI_VISION_TIMEOUT_MS = 20_000`, `AI_TOTAL_BUDGET_MS = 30_000`, `maxRetries: 0`, and non-retryable HTTP `400`/`401`/`403` fast-fail).
- **Error Responses:** Use domain error classes and HTTP error envelopes in `src/lib/errors/`. Global errors and 404s flow through `globalErrorHandler` and `routeNotFoundResponse` in `src/app.ts`.
- **Database Schema:** Modular tables live in `src/db/schema/` (`auth.ts`, `properties.ts`, `bookings.ts`, `contracts.ts`, `inspections.ts`, `escrows.ts`, `payments.ts`, `disputes.ts`) and are re-exported from `src/db/schema/index.ts`.
- **Security:** Keep `requestIdMiddleware`, `securityHeadersMiddleware`, `corsMiddleware`, and `rateLimitMiddleware` wired ahead of routes in `src/app.ts`. Verify Midtrans webhooks with timing-safe SHA-512 comparison.

---

## 5. Directory Structure

```
src/
├── index.ts                      # Entry point (Sentry wrapper + DB scope)
├── app.ts                        # Middleware, OpenAPI docs, module mounts
├── auth.ts                       # Better Auth config
├── env.ts                        # Zod EnvSchema & Env type (incl. HYPERDRIVE, SENTRY_*)
├── factory.ts                    # createRouter(), AppEnv, AppContext
├── db/
│   ├── index.ts                  # getDb(env) — fresh pg.Client per request
│   ├── scope.ts                  # runWithDbScope (AsyncLocalStorage cleanup)
│   ├── ping.ts                   # Readiness probe helper
│   └── schema/                   # auth, bookings, contracts, disputes,
│                                 # escrows, index, inspections, payments, properties
├── lib/
│   ├── common-schemas.ts         # Shared OpenAPI schemas
│   ├── logger.ts                 # Logger wrapper
│   ├── errors/                   # Domain errors & HTTP envelopes
│   └── observability/            # Sentry Workers SDK & evlog helpers
├── middleware/
│   ├── auth.ts                   # Session & role guards
│   ├── cors.ts                   # CORS allowlist middleware
│   ├── rate-limit.ts             # Rate limiter
│   ├── request-id.ts             # Request correlation ID
│   └── security-headers.ts       # Security headers
├── modules/
│   ├── auth/                     # /api/auth/*
│   ├── users/                    # /api/users/*
│   ├── properties/               # /api/properties/*
│   ├── bookings/                 # /api/bookings/*
│   ├── contracts/                # /api/contracts/*
│   ├── inspections/              # /api/inspections/*
│   ├── escrows/                  # /api/escrows/*
│   ├── payments/                 # /api/payments/*
│   ├── webhooks/                 # /api/webhooks/*
│   ├── disputes/                 # /api/disputes/*
│   ├── statistics/               # /api/statistics
│   └── health/                   # /health, /health/ready
├── services/
│   ├── ai-models.ts              # Gemini 3.x fallback & timeout runner
│   ├── ai.service.ts             # Contract generation & Fairness Score
│   ├── inspection-ai.service.ts  # Vision analysis & comparison
│   ├── dispute-ai.service.ts     # 2-round AI arbitration & amount clamp
│   ├── inspections.service.ts    # Inspection orchestration
│   ├── cloudinary.service.ts     # Cloudinary upload/destroy (15s timeout)
│   ├── cloudinary-signer.ts      # Request signing & public ID sanitizer
│   ├── midtrans.service.ts       # Snap API (10s timeout) & webhook verify
│   ├── settlement.service.ts     # Atomic ledger-based Escrow Settlement
│   └── payout.service.ts         # Disbursement abstraction
└── scripts/
    └── generate-openapi.ts       # Generates openapi.json
```

---

## 6. Development Workflow & Quality Gate

1. **Schema:** Edit `src/db/schema/*.ts`, re-export from `index.ts`, run `bun run push` (or `bun run db:m` for migrations).
2. **Contract:** Define Zod schemas in `[name].schema.ts` and routes in `[name].routes.ts` using `createRoute()`.
3. **Logic:** Implement handlers in `[name].handlers.ts`, mount on `createRouter()` in `index.ts`, register in `src/app.ts`.
4. **Docs:** Run `bun run openapi:generate`.
5. **Verify:**
   ```bash
   bun run fl            # Oxlint (--deny-warnings) + Oxfmt
   bun run check         # tsgo --noEmit (src/ and tests/)
   bun run test          # Isolated Bun test suite
   bun run openapi:check # Confirm openapi.json is in sync
   ```

---

## 7. Current Modules & Status

- **Live (P0/P1):** `/health`, `/health/ready`, `/api/auth/*`, `/api/users/*`, `/api/properties`, `/api/bookings`, `/api/contracts`, `/api/statistics`, `/api/inspections`, `/api/escrows`, `/api/payments`, `/api/webhooks`, `/api/disputes`.
- **Docs:** `/doc` (Hono OpenAPI JSON), `/api/openapi.json` (merged with Better Auth), `/reference` (Scalar UI).
- **Backlog (P2):** Landlord Subscriptions (`/api/subscriptions/*`), Two-way Reputation/Reviews (`/api/reviews`, `/api/users/:id/reputation`).

Full route table: `IMPLEMENTATION_PLAN.md`.

---

## 8. Environment Variables

Authoritative schema lives in `src/env.ts` and `.env.example`:
- **Required:** `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FRONTEND_URLS`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `GOOGLE_GENERATIVE_AI_API_KEY`, `MIDTRANS_SERVER_KEY`.
- **Optional runtime:** `NODE_ENV`, `MIDTRANS_IS_PRODUCTION` (`"true"`/`"false"`, default `"false"`), `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `SENTRY_TRACES_SAMPLE_RATE`.
- **Bindings & deploy:** `HYPERDRIVE` (production Postgres pooling), `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`.

---

## Agent skills

### Issue tracker
Backend issues and specs live in GitHub Issues on `Torikh42/RentSafe-ai-be` via `github-mcp-server` or `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels
Canonical 5-role triage label mapping (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs
Single-context domain glossary (`../GLOSSARY.md`) and ADRs (`../docs/adr/`) at the workspace root. See `docs/agents/domain.md`.

---

**Last Updated:** 30 December 2026
