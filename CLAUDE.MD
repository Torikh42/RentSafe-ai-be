# CLAUDE.MD — RentSafe AI Backend Quick Reference

Authoritative architecture rules, Golden Rules, directory layout, and env schema live in **[AGENTS.MD](./AGENTS.MD)**. Read it before editing code.

## Reference Pointers

- Architecture & Golden Rules (SSOT): `AGENTS.MD`
- Endpoint inventory & P2 backlog: `IMPLEMENTATION_PLAN.md`
- Domain glossary: `../GLOSSARY.md`
- ADRs: `../docs/adr/`
- Agent workflows: `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`, `docs/agents/domain.md`

## Core Runtime Invariants

- **Runtime:** Cloudflare Workers (`wrangler dev` at `http://localhost:8787`). Read env from `c.env` (`src/env.ts`), never `process.env`.
- **Database:** Neon PostgreSQL via `env.HYPERDRIVE` (fallback `DATABASE_URL`). Create a fresh client per request via `getDb(env)`; `runWithDbScope` (`src/db/scope.ts`) closes clients automatically. Modular schema lives in `src/db/schema/`.
- **Routes & Services:** Always use `createRouter()` (`@/factory`), `createRoute()` + `router.openapi()`, `z.string().datetime()` for timestamps, and pure services (no Hono Context, no cross-module imports).
- **Integrations:** Cloudinary (signed upload/destroy), Midtrans Snap + timing-safe SHA-512 webhook verification, Sentry (`@sentry/cloudflare`) + `evlog` observability.
- **Errors:** Use domain errors and HTTP envelopes in `src/lib/errors/`.

## AI Service Guidelines

Route all Gemini calls through `runWithGeminiFallback` in `src/services/ai-models.ts`:
- **Fallback waterfall (`GEMINI_MODELS`):** `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite-preview`
- **Timeouts & budget:** `AI_TEXT_TIMEOUT_MS = 12_000`, `AI_VISION_TIMEOUT_MS = 20_000`, `AI_TOTAL_BUDGET_MS = 30_000`
- **Retries:** `maxRetries: 0` per attempt; HTTP `400`/`401`/`403` fail fast without cascading across fallback models.

## Environment Variables (`src/env.ts`)

- **Required:** `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FRONTEND_URLS`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `GOOGLE_GENERATIVE_AI_API_KEY`, `MIDTRANS_SERVER_KEY`
- **Optional runtime:** `NODE_ENV`, `MIDTRANS_IS_PRODUCTION`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `SENTRY_TRACES_SAMPLE_RATE`
- **Deploy-time:** `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`

## Commands

```bash
bun dev                  # Local wrangler dev (http://localhost:8787)
bun run test             # Isolated Bun test suite
bun run fl               # Oxlint (--deny-warnings) + Oxfmt
bun run check            # tsgo --noEmit (src/ and tests/)
bun run push             # Push Drizzle schema (dev)
bun run openapi:generate # Regenerate openapi.json
bun run openapi:check    # Verify openapi.json has no drift
bun run deploy           # Deploy with Sentry sourcemaps & release SHA
```

## Status Summary

- **Live (P0/P1):** Health, Auth, Users, Properties, Bookings, Contracts, Statistics, Inspections, Escrows, Payments, Webhooks, Disputes, Sentry/`evlog` observability, AI timeout/fallback runner.
- **Backlog (P2):** Landlord Subscriptions, Two-way Reputation/Reviews.

## Agent skills

### Issue tracker
Backend issues and specs live in GitHub Issues on `Torikh42/RentSafe-ai-be` via `github-mcp-server` or `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels
Canonical 5-role triage label mapping (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs
Single-context domain glossary (`../GLOSSARY.md`) and ADRs (`../docs/adr/`) at the workspace root. See `docs/agents/domain.md`.

**Last Updated:** 30 December 2026
