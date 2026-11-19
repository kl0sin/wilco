#!/usr/bin/env bash
# Builds and starts the whole compose stack, checks that it answers, and always stops it again (volumes are kept).
set -euo pipefail
cd "$(dirname "$0")/.."

trap 'docker compose down' EXIT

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

echo 'smoke ok'
