#!/bin/zsh
# Lands the checked-out integration branch on local main after TARGETED checks (the owner's CI policy of 2026-12-02; the full CI runs once a night).
# Usage: land.sh <name> [--look] [--api "test/a.e2e-spec.ts test/b.e2e-spec.ts"] [flows/x.spec.ts ...]
#   --look   also runs the whole styleguide project (a change to how something looks, or to a part many categories show)
#   --look=board,issue   runs only those styleguide categories (e2e/styleguide/<category>/, the pages at /styleguide/<category>): a change to one category's parts
#   --api    API e2e-spec files to run on the control database wilco_test_ctl
# Prints LANDED <sha> or STOPPED <step>; every log goes to .superpowers/sdd/logs/land-<name>-<step>.log
cd /path/to/wilco || exit 2
source ~/.nvm/nvm.sh && nvm use 24 >/dev/null
name=$1; shift
look=0; looks=(); api=""; flows=()
while [ $# -gt 0 ]; do
  case $1 in
    --look) look=1 ;;
    --look=*) look=1; looks=(${(s:,:)${1#--look=}}) ;;
    --api) shift; api=$1 ;;
    *) flows+=$1 ;;
  esac
  shift
done
branch=$(git rev-parse --abbrev-ref HEAD)
[ -n "$(git status --short)" ] && { echo "STOPPED dirty tree"; exit 1; }
git merge-base --is-ancestor main HEAD || { echo "STOPPED main is not under $branch"; exit 1; }
L=.superpowers/sdd/logs
step() { # step <label> <command...>: runs through the queue as a heavy run, stops on failure
  local label=$1; shift
  python3 .superpowers/tmp/heavy.py --log $L/land-$name-$label.log -- "$@" >/dev/null 2>&1
  grep -q '^EXIT 0' $L/land-$name-$label.log || { echo "STOPPED $label (log $L/land-$name-$label.log)"; tail -25 $L/land-$name-$label.log | sed 's/\x1b\[[0-9;]*m//g' | grep -E 'FAIL|×|✘|Error|failed|warn' | head -12; exit 1; }
  echo "ok $label"
}
pnpm install --offline >/dev/null 2>&1
pnpm --filter @wilco/contracts run build >/dev/null 2>&1 || { echo "STOPPED contracts build"; exit 1; }
step quick sh -c 'pnpm run format:check && node --test scripts/*.test.mjs && pnpm --filter @wilco/api run typecheck && pnpm --filter @wilco/api run lint && pnpm --filter @wilco/web run typecheck && pnpm --filter @wilco/web run lint && pnpm --filter @wilco/e2e run typecheck'
step units sh -c 'pnpm --filter @wilco/contracts run test && pnpm --filter @wilco/api run test && cd apps/web && pnpm exec ng test --watch=false'
if [ -n "$api" ]; then
  printf '%s\n' "DROP DATABASE IF EXISTS wilco_test_ctl WITH (FORCE);" "CREATE DATABASE wilco_test_ctl OWNER wilco_migrator;" "REVOKE TEMPORARY ON DATABASE wilco_test_ctl FROM PUBLIC;" '\connect wilco_test_ctl' "REVOKE CREATE ON SCHEMA public FROM PUBLIC;" "GRANT USAGE ON SCHEMA public TO wilco_app;" | docker compose -p wilco exec -T db psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres
  step api sh -c "cd apps/api && pnpm run build >/dev/null && TEST_DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/wilco_test_ctl TEST_MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco_test_ctl pnpm exec vitest run --config ./vitest.config.e2e.ts $api"
fi
rm -rf apps/web/.angular/cache/*/web/dev-server
# The flow projects the branch's config has: chromium and chromium-shared since the flows run side by side, chromium alone before.
flowProjects=(chromium); grep -q "'chromium-shared'" e2e/playwright.config.ts && flowProjects+=(chromium-shared)
if [ ${#flows[@]} -gt 0 ]; then step flows env WILCO_E2E_SLOT=e WILCO_E2E_CHANNEL=chrome pnpm run e2e ${flows[@]} --project ${flowProjects[@]}; fi
if [ $look = 1 ]; then step look env WILCO_E2E_SLOT=e WILCO_E2E_CHANNEL=chrome pnpm run e2e ${looks/#/styleguide/} --project styleguide; fi
T=$(git rev-parse --short HEAD)
git fetch -q . $branch:main || { echo "STOPPED fetch to main"; exit 1; }
python3 .superpowers/tmp/heavy.py -- sh -c 'docker compose -p wilco build app >/dev/null 2>&1 && docker compose -p wilco run --rm --no-deps migrate 2>&1 | tail -1 && docker compose -p wilco up -d --wait --no-deps app 2>&1 | tail -1'
echo "LANDED $T on main; port 3000 rebuilt"
