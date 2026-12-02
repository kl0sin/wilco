#!/usr/bin/env bash
# The whole CI run, the same locally and on GitHub. Leaves the db container running. The end-to-end flow runs on its own stack and database (scripts/e2e.sh), so a running development app on port 3000 and its database wilco stay as they were.
# WILCO_E2E_SLOT (one letter from b to z, as for scripts/e2e.sh) runs it beside another checkout's CI, e.g. from a worktree: the flows on that slot's stack, and the migration check and the API e2e specs on the database wilco_test_<slot>, made empty for the run.
set -euo pipefail
cd "$(dirname "$0")/.."

slot=${WILCO_E2E_SLOT:-}
# The shared db container belongs to the project wilco, also when this runs from a worktree.
db=(docker compose -p wilco)
test_db=wilco_test${slot:+_$slot}
results=e2e/test-results${slot:+-$slot}

step() { printf '\n==> %s  (%s)\n' "$1" "$(date +%T)"; }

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
# A running db is left as it is: `up` from another checkout would recreate it, since its bind mount's path differs.
[[ -n $("${db[@]}" ps -q --status running db) ]] || "${db[@]}" up -d --wait db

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

step "migrate $test_db and verify generated types"
# The statements of docker/postgres/init.sql, for a slot's database.
if [[ -n $slot ]]; then
  printf '%s\n' "DROP DATABASE IF EXISTS $test_db WITH (FORCE);" "CREATE DATABASE $test_db OWNER wilco_migrator;" "REVOKE TEMPORARY ON DATABASE $test_db FROM PUBLIC;" "\\connect $test_db" 'REVOKE CREATE ON SCHEMA public FROM PUBLIC;' 'GRANT USAGE ON SCHEMA public TO wilco_app;' |
    "${db[@]}" exec -T db psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres
fi
test_migration_url=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/$test_db
export TEST_MIGRATION_DATABASE_URL=$test_migration_url TEST_DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/$test_db
"${db[@]}" exec -T db psql -q -v ON_ERROR_STOP=1 -U wilco_migrator -d "$test_db" -c 'set client_min_messages = warning; drop schema public cascade; create schema public; grant usage on schema public to wilco_app'
MIGRATION_DATABASE_URL=$test_migration_url node apps/api/dist/migrate-cli.js
DATABASE_URL=$test_migration_url pnpm --filter @wilco/api db:types:verify

step 'unit tests'
pnpm run test

step 'e2e tests'
pnpm --filter @wilco/api test:e2e

# Each browser run on its own: the styleguide beside the API e2e specs (2026-12-02, with the machine's swap full) took 11.1 min against 6.6 alone and slowed the specs from 7.7 to 15.7 min. One retry in the browser runs only (e2e/playwright.config.ts), and each flaky step names every test that needed it.
step 'styleguide, every category'
rm -f "$results/report-look.json" "$results/report-flows.json"
look=0
WILCO_E2E_RETRIES=1 WILCO_E2E_REPORT=report-look.json scripts/e2e.sh --project styleguide || look=$?

step 'flaky: styleguide tests that passed only on a retry'
node scripts/flaky-flows.mjs "$results/report-look.json"
((look == 0)) || exit "$look"

# scripts/e2e.sh builds the stack's image when its sources changed. The flows run side by side, the ones that share the organisation's singletons in chromium-shared (e2e/playwright.config.ts).
step 'end-to-end flow'
flow=0
WILCO_E2E_RETRIES=1 WILCO_E2E_REPORT=report-flows.json scripts/e2e.sh --project chromium chromium-shared || flow=$?

step 'flaky: flows that passed only on a retry'
node scripts/flaky-flows.mjs "$results/report-flows.json"
((flow == 0)) || exit "$flow"

step 'ci ok'
