#!/usr/bin/env bash
# Deploy the Cloudflare Worker with matching SENTRY_RELEASE and source maps.
# Fails closed before deploying when Sentry credentials are missing unless
# ALLOW_NO_SOURCEMAPS=1 is explicitly set.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${ALLOW_NO_SOURCEMAPS:-}" != "1" ]; then
  if [ -z "${SENTRY_AUTH_TOKEN:-}" ] || [ -z "${SENTRY_ORG:-}" ] || [ -z "${SENTRY_PROJECT:-}" ]; then
    echo "SENTRY_AUTH_TOKEN, SENTRY_ORG, and SENTRY_PROJECT are required before production deploy (override: ALLOW_NO_SOURCEMAPS=1)." >&2
    exit 1
  fi
fi

export NODE_ENV=production
SENTRY_RELEASE="${SENTRY_RELEASE:-${WORKERS_CI_COMMIT_SHA:-$(git rev-parse HEAD)}}"
export SENTRY_RELEASE

echo "Building rentsafe-ai-be (SENTRY_RELEASE=${SENTRY_RELEASE})..."
rm -rf dist
bunx wrangler deploy --dry-run --minify --outdir dist

echo "Injecting Sentry debug IDs..."
bunx sentry-cli sourcemaps inject dist

echo "Deploying rentsafe-ai-be (SENTRY_RELEASE=${SENTRY_RELEASE})..."
# Keep positional entrypoint before --var so Wrangler does not parse it as a var binding.
bunx wrangler deploy dist/index.js --no-bundle --var "SENTRY_RELEASE:${SENTRY_RELEASE}" "$@"

bun run sentry:sourcemaps
