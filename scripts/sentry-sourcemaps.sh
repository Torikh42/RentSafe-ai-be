#!/usr/bin/env bash
# Upload Worker source maps in ./dist to Sentry using release-based matching.
# Fails closed in production when SENTRY_AUTH_TOKEN, SENTRY_ORG, or
# SENTRY_PROJECT is unset unless ALLOW_NO_SOURCEMAPS=1 is explicitly provided.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${SENTRY_AUTH_TOKEN:-}" ] || [ -z "${SENTRY_ORG:-}" ] || [ -z "${SENTRY_PROJECT:-}" ]; then
  if [ "${NODE_ENV:-}" = "production" ] && [ "${ALLOW_NO_SOURCEMAPS:-}" != "1" ]; then
    echo "Production source maps require SENTRY_AUTH_TOKEN, SENTRY_ORG, and SENTRY_PROJECT." >&2
    exit 1
  fi
  echo "Sentry credentials not fully set; skipping source map upload."
  exit 0
fi

SENTRY_RELEASE="${SENTRY_RELEASE:-${WORKERS_CI_COMMIT_SHA:-$(git rev-parse HEAD)}}"

bunx sentry-cli releases new "${SENTRY_RELEASE}" \
  --org "${SENTRY_ORG}" \
  --project "${SENTRY_PROJECT}"

bunx sentry-cli sourcemaps upload dist \
  --org "${SENTRY_ORG}" \
  --project "${SENTRY_PROJECT}" \
  --release "${SENTRY_RELEASE}" \
  --strip-prefix 'dist/..'

bunx sentry-cli releases finalize "${SENTRY_RELEASE}" \
  --org "${SENTRY_ORG}" \
  --project "${SENTRY_PROJECT}"
