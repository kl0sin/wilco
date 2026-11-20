#!/usr/bin/env bash
# Builds and starts the compose stack, runs the end-to-end flow against it, and stops the app again. The database keeps running with its data, as after scripts/ci.sh: the flow makes a project with a new key every run.
# Set WILCO_E2E_CHANNEL=chrome to run the flow in the installed Google Chrome instead of Playwright's own Chromium, which is then not downloaded.
set -euo pipefail
cd "$(dirname "$0")/.."

cleanup() {
  status=$?
  if [[ $status != 0 ]]; then docker compose logs --no-color --tail 100 app || true; fi
  docker compose stop app || true
  exit "$status"
}
trap cleanup EXIT

docker compose up -d --wait --build
if [[ -z ${WILCO_E2E_CHANNEL:-} ]]; then pnpm --filter @wilco/e2e exec playwright install --only-shell chromium; fi
pnpm --filter @wilco/e2e run e2e
