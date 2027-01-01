#!/usr/bin/env bash
# Runs the end-to-end flows against their own stack: the compose services `migrate-e2e`, `app-e2e` on port 3100 and `app-e2e-mail` (the same with EMAIL_SIGN_IN on) on port 3101 (profile e2e), with the database `wilco_e2e`, which is dropped and created empty before the run and dropped again after it. The development app on port 3000 and its database `wilco` are never touched. The `db` container keeps running.
# Set WILCO_E2E_CHANNEL=chrome to run the flow in the installed Google Chrome instead of Playwright's own Chromium, which is then not downloaded.
# Set WILCO_E2E_SLOT to one letter from b to z to run a second stack beside the first, e.g. from a worktree: slot b is the compose project wilco-e2e-b with the image wilco:e2e-b, port 3110 and the database wilco_e2e_b (3100 + 10 per letter after a), and its cleanup removes only those. It reaches the shared `db` container over the network wilco_default (docker/e2e-slot.yml).
set -euo pipefail
cd "$(dirname "$0")/.."

slot=${WILCO_E2E_SLOT:-}
# The shared db container belongs to the project wilco, also when this runs from a worktree.
db=(docker compose -p wilco)
if [[ -z $slot ]]; then
  e2e=(docker compose -p wilco --profile e2e)
  export WILCO_E2E_DB=wilco_e2e WILCO_E2E_PORT=3100 WILCO_E2E_IMAGE=wilco:e2e
elif [[ $slot =~ ^[b-z]$ ]]; then
  e2e=(docker compose -p "wilco-e2e-$slot" -f docker-compose.yml -f docker/e2e-slot.yml --profile e2e)
  export WILCO_E2E_DB=wilco_e2e_$slot WILCO_E2E_IMAGE=wilco:e2e-$slot
  export WILCO_E2E_PORT=$((3100 + 10 * ($(printf %d "'$slot") - 97)))
else
  echo "WILCO_E2E_SLOT is $slot: a slot is one letter from b to z" >&2
  exit 1
fi
export WILCO_E2E_MAIL_PORT=$((WILCO_E2E_PORT + 1))

# The styleguide's project drives the development server that e2e/playwright.config.ts starts, never the app on the stack: a run of that project alone (`--project styleguide`, a category's folder given or not, e.g. `pnpm run e2e styleguide/board/ --project styleguide`) brings up no stack and builds no image. The names after --project run up to the next option, as Playwright reads them.
styleguide_only() {
  local names=() args=("$@") i j
  for ((i = 0; i < ${#args[@]}; i++)); do
    if [[ ${args[i]} == --project=* ]]; then
      names+=("${args[i]#--project=}")
    elif [[ ${args[i]} == --project ]]; then
      for ((j = i + 1; j < ${#args[@]}; j++)); do
        [[ ${args[j]} == -* ]] && break
        names+=("${args[j]}")
      done
    fi
  done
  ((${#names[@]})) || return 1
  for i in "${names[@]}"; do [[ $i == styleguide ]] || return 1; done
}
if styleguide_only "$@"; then
  rm -rf apps/web/.angular/cache/*/web/dev-server
  if [[ -z ${WILCO_E2E_CHANNEL:-} ]]; then pnpm --filter @wilco/e2e exec playwright install --only-shell chromium; fi
  exec pnpm --filter @wilco/e2e run e2e "$@"
fi

# Drops the run's database, and with `create` makes it again with the statements of docker/postgres/init.sql. WITH (FORCE) ends the connections a stopped run left open.
database() {
  {
    echo "DROP DATABASE IF EXISTS $WILCO_E2E_DB WITH (FORCE);"
    if [[ ${1:-} == create ]]; then
      echo "CREATE DATABASE $WILCO_E2E_DB OWNER wilco_migrator;"
      echo "REVOKE TEMPORARY ON DATABASE $WILCO_E2E_DB FROM PUBLIC;"
      echo "\\connect $WILCO_E2E_DB"
      echo 'REVOKE CREATE ON SCHEMA public FROM PUBLIC;'
      echo 'GRANT USAGE ON SCHEMA public TO wilco_app;'
    fi
  } | "${db[@]}" exec -T db psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres
}

cleanup() {
  status=$?
  if [[ $status != 0 ]]; then "${e2e[@]}" logs --no-color --tail 100 app-e2e app-e2e-mail || true; fi
  "${e2e[@]}" rm -sf app-e2e app-e2e-mail migrate-e2e || true
  database || true
  exit "$status"
}
trap cleanup EXIT

# The styleguide's development server keeps a prebundled copy of @wilco/contracts and is not told when the package is rebuilt: with a stale copy a new export "is not provided" and the styleguide draws nothing. Each run starts without one.
rm -rf apps/web/.angular/cache/*/web/dev-server

# A running db is left as it is: `up` from another checkout would recreate it, since its bind mount's path differs.
[[ -n $("${db[@]}" ps -q --status running db) ]] || "${db[@]}" up -d --wait db
"${e2e[@]}" rm -sf app-e2e app-e2e-mail migrate-e2e
database create
# The image is built only when what it is built from changed: every file the build context sends (tracked or new, not ignored, less .dockerignore's docs and .superpowers, but with the guide the image ships, docs/guide), by content, uncommitted changes included. The flows' own files (e2e/, but its package.json) go into the context but never into the image, so a changed flow does not rebuild it. The hash is the image's label wilco.inputs; WILCO_E2E_BUILD=1 builds it anyway.
inputs=$({ git ls-files -co --exclude-standard -- . ':!docs' ':!.superpowers'; git ls-files -co --exclude-standard -- docs/guide; } | awk '!/^e2e\// || $0 == "e2e/package.json"' |
  while IFS= read -r f; do [[ -f $f ]] && echo "$f"; done | sort -u)
inputs=$(paste <(echo "$inputs") <(echo "$inputs" | git hash-object --stdin-paths) | shasum -a 256 | cut -c1-16)
if [[ ${WILCO_E2E_BUILD:-} == 1 || $(docker image inspect -f '{{index .Config.Labels "wilco.inputs"}}' "$WILCO_E2E_IMAGE" 2>/dev/null) != "$inputs" ]]; then
  docker build --label wilco.inputs="$inputs" -t "$WILCO_E2E_IMAGE" .
else
  echo "$WILCO_E2E_IMAGE is built from these sources already ($inputs): no build"
fi
# --no-deps, so this run never creates or recreates `db` or `app`.
"${e2e[@]}" up --no-deps --exit-code-from migrate-e2e migrate-e2e
"${e2e[@]}" up -d --wait --no-deps app-e2e app-e2e-mail
# The guard's second half (the first is in e2e/playwright.config.ts): the app the flows will drive must sit on the run's database.
[[ $("${e2e[@]}" exec -T app-e2e printenv DATABASE_URL) == */"$WILCO_E2E_DB" ]] || {
  echo "app-e2e is not on the database $WILCO_E2E_DB: refusing to run the flows" >&2
  exit 1
}
# And the address the flows will open must be that app: another server on the port (on IPv6, say, where localhost goes first) would answer every flow with its own 404.
url=${WILCO_E2E_URL:-http://localhost:$WILCO_E2E_PORT}
[[ $(curl -s --max-time 5 "$url/readyz") == *'"status":"ready"'* ]] || {
  echo "$url/readyz does not answer as wilco: is another server on port $WILCO_E2E_PORT? (lsof -nP -iTCP:$WILCO_E2E_PORT -sTCP:LISTEN); pick a free slot with WILCO_E2E_SLOT" >&2
  exit 1
}
if [[ -z ${WILCO_E2E_CHANNEL:-} ]]; then pnpm --filter @wilco/e2e exec playwright install --only-shell chromium; fi
# A flow file or Playwright option given to this script reaches Playwright (pnpm passes what follows the script name on); none runs every flow.
pnpm --filter @wilco/e2e run e2e "$@"
