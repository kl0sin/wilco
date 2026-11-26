#!/usr/bin/env bash
# Runs the end-to-end flows against their own stack: the compose services `migrate-e2e` and `app-e2e` (profile e2e) on port 3100, with the database `wilco_e2e`, which is dropped and created empty before the run and dropped again after it. The development app on port 3000 and its database `wilco` are never touched. The `db` container keeps running.
# Set WILCO_E2E_CHANNEL=chrome to run the flow in the installed Google Chrome instead of Playwright's own Chromium, which is then not downloaded.
set -euo pipefail
cd "$(dirname "$0")/.."

e2e=(docker compose --profile e2e)

# Drops wilco_e2e, and with `create` makes it again with the statements of docker/postgres/init.sql. WITH (FORCE) ends the connections a stopped run left open.
database() {
  {
    echo 'DROP DATABASE IF EXISTS wilco_e2e WITH (FORCE);'
    if [[ ${1:-} == create ]]; then
      echo 'CREATE DATABASE wilco_e2e OWNER wilco_migrator;'
      echo 'REVOKE TEMPORARY ON DATABASE wilco_e2e FROM PUBLIC;'
      echo '\connect wilco_e2e'
      echo 'REVOKE CREATE ON SCHEMA public FROM PUBLIC;'
      echo 'GRANT USAGE ON SCHEMA public TO wilco_app;'
    fi
  } | docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres
}

cleanup() {
  status=$?
  if [[ $status != 0 ]]; then "${e2e[@]}" logs --no-color --tail 100 app-e2e || true; fi
  "${e2e[@]}" rm -sf app-e2e migrate-e2e || true
  database || true
  exit "$status"
}
trap cleanup EXIT

docker compose up -d --wait db
"${e2e[@]}" rm -sf app-e2e migrate-e2e
database create
# Named, so the profile does not also recreate `app` or migrate `wilco`.
"${e2e[@]}" up -d --wait --build app-e2e
# The guard's second half (the first is in e2e/playwright.config.ts): the app the flows will drive must sit on wilco_e2e.
[[ $("${e2e[@]}" exec -T app-e2e printenv DATABASE_URL) == */wilco_e2e ]] || {
  echo 'app-e2e is not on the database wilco_e2e: refusing to run the flows' >&2
  exit 1
}
if [[ -z ${WILCO_E2E_CHANNEL:-} ]]; then pnpm --filter @wilco/e2e exec playwright install --only-shell chromium; fi
# A flow file or Playwright option given to this script reaches Playwright (pnpm passes what follows the script name on); none runs every flow.
pnpm --filter @wilco/e2e run e2e "$@"
