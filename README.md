# RentSafe AI — Backend API

> **AI-assisted rental protection platform for boarding houses (`kos`) and apartments in Indonesia.**
> Bridges the justice gap where legal fees (IDR 5-15M) exceed typical security **Deposit** amounts (IDR 1-3M).

[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-blue)](<>)
[![Hono](https://img.shields.io/badge/Framework-Hono%20v4-black)](<>)
[![Cloudflare Workers](https://img.shields.io/badge/Runtime-Cloudflare%20Workers-orange)](<>)
[![Drizzle ORM](https://img.shields.io/badge/ORM-Drizzle-teal)](<>)

---

## Problem & Solution

### The Problem

- **9.3M students** in Indonesia, roughly half renting `kos` or apartments
- **IDR 4.6T** in annual **Deposit** circulation without neutral custody
- **70-80% of rental disputes** involve withheld **Deposits** and missing move-in records
- **Justice gap:** Lawyer/court costs (IDR 5-15M) exceed typical **Deposit** values (IDR 1-3M)

### The Solution

1. **AI Smart Contracts** — Generate KUHPerdata-compliant **Contracts** with a **Fairness Score** (0-100)
2. **AI Property Inspection** — Gemini Vision analysis for **Baseline Inspection** (`pre`) and **Check-out Inspection** (`post`) comparison
3. **Smart Escrow** — **Deposit** and first-month rent safeguarded via Midtrans Snap API with atomic ledger-based **Settlement**
4. **Automated Dispute Resolution** — Bounded 2-round AI **Mediation Round** issuing structured **Verdicts** before **Admin** escalation
5. **Two-way Reputation & Subscriptions (Planned P2)** — Rating system for **Tenants**/**Landlords** and **Landlord** tier management (not yet implemented)

---

## Tech Stack

| Layer                  | Technology                                                                  | Purpose                                                 |
| ---------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------- |
| **Runtime**            | Cloudflare Workers (Wrangler)                                               | Serverless edge runtime                                 |
| **Framework**          | [Hono](https://hono.dev) v4+                                                | Lightweight HTTP framework                              |
| **OpenAPI**            | `@hono/zod-openapi` + `@scalar/hono-api-reference`                          | Typed routes, OpenAPI JSON, and Scalar UI               |
| **Auth**               | [Better Auth](https://www.better-auth.com)                                  | Google OAuth and email/password cookie sessions         |
| **Database**           | [Neon](https://neon.tech) PostgreSQL                                        | Serverless Postgres                                     |
| **Connection Pooling** | [Cloudflare Hyperdrive](https://developers.cloudflare.com/hyperdrive/)      | Edge connection pooling (`env.HYPERDRIVE`)              |
| **ORM**                | [Drizzle ORM](https://orm.drizzle.team)                                     | Type-safe queries and modular schema                    |
| **Storage**            | [Cloudinary](https://cloudinary.com)                                        | Signed image upload and deletion                        |
| **AI**                 | Google Gemini via Vercel AI SDK (`ai` + `@ai-sdk/google`)                   | Ordered Gemini 3.x fallback waterfall (`ai-models.ts`)  |
| **Payment**            | [Midtrans](https://midtrans.com) Snap API                                   | **Escrow** payments and SHA-512 webhook verification    |
| **Observability**      | [Sentry](https://sentry.io) (`@sentry/cloudflare`) + `evlog`                | Error tracking, tracing, and wide-event structured logs |
| **Validation**         | [Zod](https://zod.dev) v4                                                   | Env, request, and response validation                   |
| **Tooling**            | TypeScript strict (`tsgo`), Oxlint, Oxfmt, Bun (`scripts/test-isolated.ts`) | Typecheck, lint, format, and isolated tests             |

---

## Documentation

| Document                                               | Purpose                                                          |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| **[AGENTS.MD](./AGENTS.MD)**                           | Architecture rules and Golden Rules (SSOT for AI agents)         |
| **[GEMINI.MD](./GEMINI.MD)**                           | Concise Gemini quick reference                                   |
| **[CLAUDE.MD](./CLAUDE.MD)**                           | Concise Claude Code quick reference                              |
| **[IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md)** | Actual backend status, endpoints, services, and backlog          |
| **[../GLOSSARY.md](../GLOSSARY.md)**                   | Shared domain glossary across FE and BE                          |
| **[Geost_RentSafeAI.md](./Geost_RentSafeAI.md)**       | Historical product specification (background and business model) |

---

## Architecture

```
┌──────────────────────────────────────────────┐
│            FRONTEND (Vercel)                 │
│  Next.js 16 + React 19 + Tailwind CSS v4     │
│  Better Auth + TanStack Query + OpenAPI SDK  │
│  ↓ All AI, DB, media, payment calls via BE   │
└──────────────┬───────────────────────────────┘
               │ REST API (CORS + cookies)
               ↓
┌──────────────────────────────────────────────┐
│       BACKEND (Cloudflare Workers)           │
│  Hono v4 + Better Auth + Hyperdrive          │
│  Sentry (@sentry/cloudflare) + evlog         │
│  ↓ Database → Neon PostgreSQL                │
│  ↓ Storage  → Cloudinary (signed)            │
│  ↓ Payment  → Midtrans Snap + SHA-512 hook   │
│  ↓ AI       → Google Gemini (3.x fallback)   │
└──────────────────────────────────────────────┘
```

### Directory Structure

```
src/
├── index.ts                      # Worker entry point (Sentry + DB scope)
├── app.ts                        # App wiring, middleware, OpenAPI, routes
├── auth.ts                       # Better Auth configuration
├── env.ts                        # Zod EnvSchema and Env type
├── factory.ts                    # createRouter(), AppEnv, AppContext
├── db/
│   ├── index.ts                  # getDb(env) — fresh client per request
│   ├── scope.ts                  # runWithDbScope cleanup via AsyncLocalStorage
│   ├── ping.ts                   # DB connectivity check for /health/ready
│   └── schema/                   # Modular Drizzle schema (auth, bookings, contracts,
│                                 # disputes, escrows, inspections, payments, properties)
├── lib/
│   ├── common-schemas.ts         # Shared Zod/OpenAPI schemas
│   ├── logger.ts                 # Structured logger wrapper
│   ├── errors/                   # Domain error classes & HTTP error envelopes
│   └── observability/            # Sentry Workers SDK & evlog integration
├── middleware/
│   ├── auth.ts                   # Session & role guards
│   ├── cors.ts                   # Origin allowlist CORS
│   ├── rate-limit.ts             # Request rate limiting
│   ├── request-id.ts             # Request correlation ID
│   └── security-headers.ts       # Security response headers
├── modules/
│   ├── auth/                     # /api/auth/* (Better Auth)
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
│   ├── ai-models.ts              # Shared Gemini 3.x fallback & timeout runner
│   ├── ai.service.ts             # Contract generation & Fairness Score
│   ├── inspection-ai.service.ts  # Gemini Vision analysis & comparison
│   ├── dispute-ai.service.ts     # 2-round AI arbitration & amount clamping
│   ├── inspections.service.ts    # Inspection orchestration & persistence
│   ├── cloudinary.service.ts     # Upload/destroy with timeout
│   ├── cloudinary-signer.ts      # Request signing & public ID sanitization
│   ├── midtrans.service.ts       # Snap API & timing-safe webhook verification
│   ├── settlement.service.ts     # Atomic ledger-based Escrow Settlement
│   └── payout.service.ts         # Payout abstraction for disbursement
└── scripts/
    └── generate-openapi.ts       # bun run openapi:generate
```

---

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) 1.0+
- [Cloudflare Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/)
- Docker (for local PostgreSQL via `docker-compose.yml`) or a Neon PostgreSQL database

### 1. Install Dependencies

```bash
bun install
```

### 2. Setup Environment Variables

```bash
cp .env.example .env
```

For local `wrangler dev`, also configure `.dev.vars` (never commit secrets). See [Environment Variables](#environment-variables) below.

### 3. Start Local Database & Sync Schema

```bash
bun run db:start     # Start local PostgreSQL container
bun run push         # Sync Drizzle schema to database
```

### 4. Start Development Server

```bash
bun dev              # Runs wrangler dev on http://localhost:8787
```

### 5. View API Documentation

- **Hono OpenAPI JSON:** `http://localhost:8787/doc`
- **Merged OpenAPI JSON (with Better Auth):** `http://localhost:8787/api/openapi.json`
- **Scalar UI:** `http://localhost:8787/reference`

---

## Database Commands

```bash
bun run db:start     # Start local Postgres (docker-compose up -d)
bun run db:stop      # Stop local Postgres (docker-compose down)
bun run db:reset     # Wipe volume and restart local Postgres
bun run push         # Push Drizzle schema directly (development)
bun run db:generate  # Generate SQL migration files
bun run db:migrate   # Apply SQL migrations
bun run db:m         # Generate and apply migrations
bun run db:studio    # Open Drizzle Studio
```

---

## Development Commands

```bash
bun dev                  # Start wrangler dev (http://localhost:8787)
bun run test             # Run isolated Bun test suite (scripts/test-isolated.ts)
bun run fl               # Lint (--deny-warnings) and format
bun run lint             # Oxlint check (--deny-warnings)
bun run format:check     # Oxfmt check
bun run check            # tsgo --noEmit on src/ and tests/
bun run openapi:generate # Regenerate openapi.json
bun run openapi:check    # Verify openapi.json has no uncommitted drift
bun run cf-typegen       # Regenerate CloudflareBindings types
bun run deploy           # Deploy via scripts/deploy-with-sentry.sh
```

### Adding a New Feature

1. Update the relevant table file in `src/db/schema/` (export from `src/db/schema/index.ts`) and run `bun run push`
2. Create `src/modules/[domain]/[name].schema.ts`, `[name].routes.ts`, `[name].handlers.ts`, and `index.ts` (using `createRouter()`)
3. Mount the router in `src/app.ts`
4. Run `bun run openapi:generate`
5. Run `bun run fl && bun run check && bun run test && bun run openapi:check`

---

## Environment Variables

Matches `src/env.ts` and `.env.example`:

| Variable                       | Description                                      | Required | Notes                                      |
| ------------------------------ | ------------------------------------------------ | -------- | ------------------------------------------ |
| `DATABASE_URL`                 | PostgreSQL connection string (local/fallback)    | Yes      | Production uses `env.HYPERDRIVE` binding   |
| `BETTER_AUTH_SECRET`           | Better Auth secret (min 32 chars)                | Yes      | Generate a strong random string            |
| `BETTER_AUTH_URL`              | Base URL of this backend API                     | Yes      | e.g. `http://localhost:8787`               |
| `GOOGLE_CLIENT_ID`             | Google OAuth client ID                           | Yes      | From Google Cloud Console                  |
| `GOOGLE_CLIENT_SECRET`         | Google OAuth client secret                       | Yes      | From Google Cloud Console                  |
| `FRONTEND_URLS`                | Comma-separated allowed frontend origins (CORS)  | Yes      | e.g. `http://localhost:3000`               |
| `CLOUDINARY_CLOUD_NAME`        | Cloudinary cloud name                            | Yes      | Signed image upload/destroy                |
| `CLOUDINARY_API_KEY`           | Cloudinary API key                               | Yes      | Signed image upload/destroy                |
| `CLOUDINARY_API_SECRET`        | Cloudinary API secret                            | Yes      | Signed image upload/destroy                |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Google Gemini API key (`@ai-sdk/google`)         | Yes      | Powers contract, inspection, dispute AI    |
| `MIDTRANS_SERVER_KEY`          | Midtrans server key                              | Yes      | Snap API and SHA-512 webhook signature     |
| `MIDTRANS_IS_PRODUCTION`       | `"true"` or `"false"`                            | No       | Defaults to `"false"` (sandbox)            |
| `NODE_ENV`                     | `"development"` or `"production"`                | No       | Runtime mode                               |
| `SENTRY_DSN`                   | Sentry DSN                                       | No       | No-op when unset (local dev/test/CI)       |
| `SENTRY_ENVIRONMENT`           | Sentry environment label                         | No       | e.g. `development`, `production`           |
| `SENTRY_RELEASE`               | Release SHA for Sentry                           | No       | Injected automatically by deploy script    |
| `SENTRY_TRACES_SAMPLE_RATE`    | Trace sample rate (`0..1`)                       | No       | Defaults to `0.05`                         |
| `SENTRY_ORG`                   | Sentry organization slug (deploy-time)           | Deploy   | Used for sourcemap upload                  |
| `SENTRY_PROJECT`               | Sentry project slug (deploy-time)                | Deploy   | Defaults to `rentsafe-ai-be`               |
| `SENTRY_AUTH_TOKEN`            | Sentry auth token (deploy-time)                  | Deploy   | Used for sourcemap upload                  |
| `CLOUDFLARE_ACCOUNT_ID`        | Cloudflare account ID (manual local deploy only) | Deploy   | Auto-provided in Cloudflare Workers Builds |
| `CLOUDFLARE_API_TOKEN`         | Cloudflare API token (manual local deploy only)  | Deploy   | Auto-provided in Cloudflare Workers Builds |

---

## Implementation Status & API Endpoints

| Module            | Base Path          | Status  | Notes                                              |
| ----------------- | ------------------ | ------- | -------------------------------------------------- |
| **Health**        | `/health`          | Live    | Liveness (`/health`) and DB readiness (`/ready`)   |
| **Auth**          | `/api/auth/*`      | Live    | Better Auth (Google OAuth, email/password)         |
| **Users**         | `/api/users/*`     | Live    | Profile and role update (`PATCH /api/users/me`)    |
| **Properties**    | `/api/properties`  | Live    | CRUD, search, keyset pagination, Cloudinary upload |
| **Bookings**      | `/api/bookings`    | Live    | Request, list, accept, reject, cancel              |
| **Contracts**     | `/api/contracts`   | Live    | AI generate, detail, sign, Fairness Score          |
| **Statistics**    | `/api/statistics`  | Live    | Role-aware dashboard statistics                    |
| **Inspections**   | `/api/inspections` | Live    | Baseline (`pre`) & Check-out (`post`) AI vision    |
| **Escrows**       | `/api/escrows`     | Live    | Snap payment, propose/accept **Settlement**        |
| **Payments**      | `/api/payments`    | Live    | **Payment** ledger history                         |
| **Webhooks**      | `/api/webhooks`    | Live    | Midtrans SHA-512 verified callback                 |
| **Disputes**      | `/api/disputes`    | Live    | 2-round AI mediation, evidence, **Admin** resolve  |
| **Reviews**       | _(backlog P2)_     | Planned | Two-way reputation system                          |
| **Subscriptions** | _(backlog P2)_     | Planned | **Landlord** Free/Pro tiers                        |

Full endpoint table: [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md)

---

## Deployment & CI

### Deploy

```bash
bun run deploy                               # Bundle, inject Sentry debug IDs/release, deploy
bash scripts/deploy-with-sentry.sh --dry-run # Verify bundle and deploy args without publishing
wrangler tail                                # Watch live production logs
```

### CI Pipeline (`.github/workflows/backend.yml`)

Runs on pushes and PRs to `main`:

- `lint` (`bun run lint`)
- `format` (`bun run format:check`)
- `typecheck` (`bun run check`)
- `test` (`bun run test`)
- `openapi-check` (`bun run openapi:check`)
- `build-dry-run` (`bash scripts/deploy-with-sentry.sh --dry-run`)
- `smoke-test-local` (`bash scripts/smoke-test-local.sh`)
- `smoke-test` (post-deploy live `/health` and `/health/ready` check on `main` when `PRODUCTION_API_URL` secret is set)

---

## Contributing

1. Read [AGENTS.MD](./AGENTS.MD) for architecture and Golden Rules
2. Check [../GLOSSARY.md](../GLOSSARY.md) for domain terms
3. Run `bun run fl && bun run check && bun run test && bun run openapi:check` before opening a PR
4. Open a pull request against `main`

---

## License

Proprietary — RentSafe AI © 2026
