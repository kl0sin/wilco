#!/usr/bin/env bash
# Builds and starts the whole compose stack, checks that it answers and that a person can sign in as Owner, and always stops it again (volumes are kept).
set -euo pipefail
cd "$(dirname "$0")/.."

cleanup() {
  status=$?
  # On failure, show what the services said before they are removed.
  if [[ $status != 0 ]]; then docker compose logs --no-color --tail 100 || true; fi
  docker compose down || true
  rm -f "${jar:-}"
  exit "$status"
}
trap cleanup EXIT

docker compose up --build -d --wait

fail() {
  echo "smoke failed: $1" >&2
  exit 1
}

[[ $(curl -fsS http://localhost:3000/readyz) == *'"status":"ready"'* ]] || fail '/readyz is not ready'
[[ $(curl -fsS http://localhost:3000/) == *'<app-root'* ]] || fail '/ does not serve the web app'
uid=$(docker compose exec -T app id -u)
[[ -n $uid && $uid != 0 ]] || fail 'app runs as root'
[[ $(docker compose exec -T app printenv DATABASE_URL) == *wilco_app* ]] || fail 'app does not connect as wilco_app'

jar=$(mktemp)
[[ $(curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/v1/me) == 401 ]] || fail '/api/v1/me answers without a session'
curl -fsS -o /dev/null -c "$jar" -H 'content-type: application/json' -d '{"email":"anna@example.com","name":"Anna K."}' http://localhost:3000/api/auth/dev/sign-in || fail 'the development sign-in does not work'
[[ $(curl -fsS -b "$jar" http://localhost:3000/api/v1/me) == *'"organisationRole":"Owner"'* ]] || fail '/api/v1/me is not Owner'
[[ $(curl -fsS -b "$jar" http://localhost:3000/api/v1/users) == *'"email":"anna@example.com"'* ]] || fail '/api/v1/users does not list anna@example.com'
[[ $(curl -s -w ' %{http_code}' -b "$jar" -X POST http://localhost:3000/api/auth/sign-out) == *'"code":"MISSING_OR_NULL_ORIGIN"'*' 403' ]] || fail 'a sign-out without an origin is not refused'
[[ $(curl -s -o /dev/null -w '%{http_code}' -b "$jar" -H 'Origin: http://localhost:3000' -X POST http://localhost:3000/api/auth/sign-out) == 200 ]] || fail 'a sign-out from the right origin does not work'
[[ $(curl -fsS http://localhost:3000/sign-in) == *'<app-root'* ]] || fail '/sign-in does not serve the web app'

echo 'smoke ok'
