#!/usr/bin/env bash
# Boots the Worker locally in Cloudflare's workerd runtime (`wrangler dev`)
# with dummy non-production bindings and verifies DB-free HTTP contracts.
# Catches runtime issues (nodejs_compat, node:async_hooks, Sentry/evlog init)
# that Bun unit tests and `wrangler deploy --dry-run` cannot detect.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${SMOKE_PORT:-8799}"
EXPECTED_RELEASE="${SENTRY_RELEASE:-smoke-local}"
BASE_URL="http://127.0.0.1:${PORT}"
LOG_FILE="$(mktemp)"
SERVER_PID=""

cleanup() {
  if [ -n "${SERVER_PID}" ] && kill -0 "${SERVER_PID}" 2>/dev/null; then
    kill "${SERVER_PID}" 2>/dev/null || true
    wait "${SERVER_PID}" 2>/dev/null || true
  fi
  rm -f "${LOG_FILE}"
}
trap cleanup EXIT

# Use dummy non-production bindings so local .dev.vars is never overwritten.
# Passing CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE satisfies
# wrangler dev's Hyperdrive check without committing credentials to wrangler.toml.
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="${CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE:-postgresql://user:pass@127.0.0.1:5432/rentsafe_smoke}" \
bunx wrangler dev --port "${PORT}" --ip 127.0.0.1 \
  --env="" \
  --var "DATABASE_URL:postgresql://user:pass@127.0.0.1:5432/rentsafe_smoke" \
  --var "GOOGLE_CLIENT_ID:smoke-client-id" \
  --var "GOOGLE_CLIENT_SECRET:smoke-client-secret" \
  --var "BETTER_AUTH_SECRET:smoke-test-secret-minimum-32-characters-long" \
  --var "BETTER_AUTH_URL:${BASE_URL}" \
  --var "FRONTEND_URLS:http://localhost:3000" \
  --var "NODE_ENV:development" \
  --var "CLOUDINARY_CLOUD_NAME:smoke-cloud" \
  --var "CLOUDINARY_API_KEY:smoke-key" \
  --var "CLOUDINARY_API_SECRET:smoke-secret" \
  --var "GOOGLE_GENERATIVE_AI_API_KEY:smoke-gemini-key" \
  --var "MIDTRANS_SERVER_KEY:smoke-midtrans-key" \
  --var "MIDTRANS_IS_PRODUCTION:false" \
  --var "SENTRY_DSN:" \
  --var "SENTRY_RELEASE:${EXPECTED_RELEASE}" \
  >"${LOG_FILE}" 2>&1 &
SERVER_PID=$!

READY=false
for i in $(seq 1 45); do
  if ! kill -0 "${SERVER_PID}" 2>/dev/null; then
    echo "wrangler dev exited unexpectedly:" >&2
    cat "${LOG_FILE}" >&2
    exit 1
  fi
  if curl -fsS "${BASE_URL}/health" >/dev/null 2>&1; then
    READY=true
    break
  fi
  sleep 1
done

if [ "${READY}" != "true" ]; then
  echo "Timed out waiting for wrangler dev on ${BASE_URL}/health:" >&2
  cat "${LOG_FILE}" >&2
  exit 1
fi

fail() {
  echo "FAIL: $1" >&2
  cat "${LOG_FILE}" >&2
  exit 1
}

# 1. GET /health
HEALTH_HEADERS="$(curl -fsS -D - -o /dev/null -H "Origin: http://localhost:3000" "${BASE_URL}/health" | tr -d '\r')"
HEALTH_BODY="$(curl -fsS "${BASE_URL}/health")"
echo "${HEALTH_BODY}" | grep -q '"status":"ok"' || fail "/health body missing status=ok: ${HEALTH_BODY}"
echo "${HEALTH_HEADERS}" | grep -iq '^x-request-id: ' || fail "/health missing X-Request-Id header"
echo "${HEALTH_HEADERS}" | grep -iq "^x-rentsafe-release: ${EXPECTED_RELEASE}$" || fail "/health missing X-RentSafe-Release=${EXPECTED_RELEASE}"
echo "${HEALTH_HEADERS}" | grep -iq '^access-control-expose-headers:.*x-request-id' || fail "/health CORS missing exposed X-Request-Id"
echo "${HEALTH_HEADERS}" | grep -iq '^access-control-expose-headers:.*x-rentsafe-release' || fail "/health CORS missing exposed X-RentSafe-Release"

# 2. GET /
ROOT_BODY="$(curl -fsS "${BASE_URL}/")"
[ "${ROOT_BODY}" = "RentSafe-ai API is running." ] || fail "unexpected / body: ${ROOT_BODY}"

# 3. GET /api/non-existent-route -> 404 unified ErrorResponse
NF_HEADERS="$(curl -sS -D - -o /dev/null "${BASE_URL}/api/non-existent-route" | tr -d '\r')"
NF_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "${BASE_URL}/api/non-existent-route")"
NF_BODY="$(curl -sS "${BASE_URL}/api/non-existent-route")"
[ "${NF_CODE}" = "404" ] || fail "expected 404 for unknown route, got ${NF_CODE}"
echo "${NF_BODY}" | grep -q '"code":"ROUTE_NOT_FOUND"' || fail "404 body missing ROUTE_NOT_FOUND: ${NF_BODY}"
echo "${NF_HEADERS}" | grep -iq '^x-request-id: ' || fail "404 missing X-Request-Id header"

# 4. OPTIONS /health CORS preflight
PREFLIGHT_HEADERS="$(curl -fsS -D - -o /dev/null -X OPTIONS \
  -H "Origin: http://localhost:3000" \
  -H "Access-Control-Request-Method: GET" \
  -H "Access-Control-Request-Headers: sentry-trace, baggage, X-Request-Id" \
  "${BASE_URL}/health" | tr -d '\r')"
echo "${PREFLIGHT_HEADERS}" | grep -iq '^access-control-allow-headers:.*sentry-trace' || fail "CORS preflight missing sentry-trace"
echo "${PREFLIGHT_HEADERS}" | grep -iq '^access-control-allow-headers:.*baggage' || fail "CORS preflight missing baggage"
echo "${PREFLIGHT_HEADERS}" | grep -iq '^access-control-allow-headers:.*x-request-id' || fail "CORS preflight missing X-Request-Id"

echo "PASS: local workerd smoke test succeeded (release=${EXPECTED_RELEASE})"
