#!/usr/bin/env bash
# The whole CI run, the same locally and on GitHub. Leaves the db container running. The end-to-end flow runs on its own stack and database (scripts/e2e.sh), so a running development app on port 3000 and its database wilco stay as they were.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n==> %s\n' "$1"; }

step 'node version'
version=$(node -v)
IFS=. read -r major minor _ <<<"${version#v}"
if ((major < 24 || (major == 24 && minor < 15))); then
  echo "ci needs Node >= 24.15.0, found $version (see .nvmrc)" >&2
  exit 1
fi
echo "$version"

step 'install'
pnpm install --frozen-lockfile

step 'start db'
docker compose up -d --wait db

step 'build'
pnpm run build

step 'no styleguide in the production build'
# The production build replaces dev-routes.ts, so no chunk carries the styleguide's host class.
# Not `! grep`: errexit ignores a command whose status is inverted, so that form could never fail.
if grep -rq 'wl-styleguide' apps/web/dist/web/browser; then
  echo 'the styleguide is in the production build' >&2
  exit 1
fi

step 'no MCP schemas, zod or description editor in the initial bundle'
node scripts/initial-bundle.mjs apps/web/dist/web/browser

# Four checks that only read the tree, side by side while nothing heavy runs. Each one's output is held and printed whole under its own step, in this order, once all have ended; the step fails if any of them failed.
logs=$(mktemp -d)
parts=()
pids=()
side() {
  parts+=("$1")
  "${@:2}" >"$logs/${#parts[@]}" 2>&1 &
  pids+=($!)
}
side 'format check' pnpm run format:check
side 'lint' pnpm run lint
side 'typecheck' pnpm run typecheck
side 'token test' pnpm run test:tokens
failed=()
for i in "${!parts[@]}"; do
  step "${parts[$i]}"
  wait "${pids[$i]}" || failed+=("${parts[$i]}")
  cat "$logs/$((i + 1))"
done
rm -rf "$logs"
if ((${#failed[@]})); then
  printf '\nfailed: %s\n' "$(IFS=,; echo "${failed[*]}")" >&2
  exit 1
fi

step 'migrate wilco_test and verify generated types'
test_migration_url=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco_test
docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U wilco_migrator -d wilco_test -c 'set client_min_messages = warning; drop schema public cascade; create schema public; grant usage on schema public to wilco_app'
MIGRATION_DATABASE_URL=$test_migration_url node apps/api/dist/migrate-cli.js
DATABASE_URL=$test_migration_url pnpm --filter @wilco/api db:types:verify

step 'unit tests'
pnpm run test

step 'e2e tests'
pnpm --filter @wilco/api test:e2e

step 'build the image'
docker build -t wilco:ci .

step 'end-to-end flow'
# One retry here only (e2e/playwright.config.ts); the next step names every test that needed it.
rm -f e2e/test-results/report.json
flow=0
WILCO_E2E_RETRIES=1 scripts/e2e.sh || flow=$?

step 'flaky: tests that passed only on a retry'
node scripts/flaky-flows.mjs e2e/test-results/report.json
((flow == 0)) || exit "$flow"

step 'ci ok'
