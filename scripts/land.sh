#!/bin/zsh
# Lands the checked-out integration branch on local main after TARGETED checks (the full CI runs on its own, never for a single change).
# Usage: land.sh <name> [--all] [--look | --look=board,issue] [--api "test/a.e2e-spec.ts test/b.e2e-spec.ts"] [flows/x.spec.ts ...]
# Beyond the quick checks and the unit suites it runs what the branch's change needs: scripts/affected.mjs reads `git diff --name-only main...HEAD` and chooses the styleguide categories that show the changed files (apps/web/src/app/styleguide/covers.json), the flow files about them (e2e/flows/covers.json) and the API e2e-spec files of the changed API folders, and prints what it chose and why. The options add to that choice:
#   --all    everything: the whole styleguide project, every flow, every API e2e spec
#   --look   the whole styleguide project;  --look=board,issue   those categories (e2e/styleguide/<category>/)
#   --api    API e2e-spec files, run on the control database wilco_test_ctl
#   flows/x.spec.ts   flow files
#   --dry    prints what it would run, and stops
# It also prints "docs to look at: …", the docs that show the changed files and that the branch leaves unchanged (docs/guide/covers.json), and goes on.
# Prints LANDED <sha> or STOPPED <step>; every log goes to .superpowers/sdd/logs/land-<name>-<step>.log (git-ignored)
cd ${WILCO_LAND_DIR:-$(git rev-parse --path-format=absolute --git-common-dir)/..} || exit 2
source ~/.nvm/nvm.sh && nvm use 24 >/dev/null
name=$1; shift
dry=0; all=0; lookAll=0; looks=(); api=(); apiAll=0; flows=(); flowsAll=0
while [ $# -gt 0 ]; do
  case $1 in
    --all) all=1 ;;
    --dry) dry=1 ;;
    --look) lookAll=1 ;;
    --look=*) looks+=(${(s:,:)${1#--look=}}) ;;
    --api) shift; api+=(${=1}) ;;
    *) flows+=$1 ;;
  esac
  shift
done
# What the change needs; a branch from before scripts/affected.mjs gets what the options name, or everything with --all.
if [ -f scripts/affected.mjs ]; then
  choice=$(node scripts/affected.mjs $([ $all = 1 ] && echo --all) main) || { echo "STOPPED choosing what to run"; exit 1; }
  chosen() { sed -n "s/^$1 *//p" <<<$choice; }
  case $(chosen LOOK) in '*') lookAll=1 ;; *) looks+=(${=$(chosen LOOK)}) ;; esac
  case $(chosen FLOWS) in '*') flowsAll=1 ;; *) flows+=(${=$(chosen FLOWS)}) ;; esac
  case $(chosen API) in '*') apiAll=1 ;; *) api+=(${=$(chosen API)}) ;; esac
  docs=$(chosen DOCS)
elif [ $all = 1 ]; then lookAll=1; flowsAll=1; apiAll=1
fi
[ $lookAll = 1 ] && looks=(); [ $flowsAll = 1 ] && flows=(); [ $apiAll = 1 ] && api=()
looks=(${(u)looks}); flows=(${(u)flows}); api=(${(u)api})
say() { [ $1 = 1 ] && echo all || echo ${${@:2}:-none}; }
echo "runs: styleguide $(say $lookAll $looks); flows $(say $flowsAll $flows); api e2e $(say $apiAll $api)"
# A warning, never a stop (docs drift design): the guide pages and pictures that show what the branch changed and that it leaves as they are.
[ -n "$docs" ] && echo "docs to look at: $docs"
[ $dry = 1 ] && exit 0
branch=$(git rev-parse --abbrev-ref HEAD)
[ -n "$(git status --short)" ] && { echo "STOPPED dirty tree"; exit 1; }
git merge-base --is-ancestor main HEAD || { echo "STOPPED main is not under $branch"; exit 1; }
L=.superpowers/sdd/logs; mkdir -p $L
step() { # step <label> <command...>: runs through the queue as a heavy run, stops on failure
  local label=$1; shift
  python3 scripts/heavy.py --log $L/land-$name-$label.log -- "$@" >/dev/null 2>&1
  grep -q '^EXIT 0' $L/land-$name-$label.log || { echo "STOPPED $label (log $L/land-$name-$label.log)"; tail -25 $L/land-$name-$label.log | sed 's/\x1b\[[0-9;]*m//g' | grep -E 'FAIL|×|✘|Error|failed|warn' | head -12; exit 1; }
  echo "ok $label"
}
pnpm install --prefer-offline --frozen-lockfile >/dev/null 2>&1 || { echo "STOPPED install"; exit 1; }
pnpm --filter @wilco/contracts run build >/dev/null 2>&1 || { echo "STOPPED contracts build"; exit 1; }
step quick sh -c 'pnpm run format:check && node --test scripts/*.test.mjs && pnpm --filter @wilco/api run typecheck && pnpm --filter @wilco/api run lint && pnpm --filter @wilco/web run typecheck && pnpm --filter @wilco/web run lint && pnpm --filter @wilco/e2e run typecheck && pnpm --filter ./packages/cli run typecheck && pnpm --filter ./packages/cli run lint'
step units sh -c 'pnpm --filter @wilco/contracts run test && pnpm --filter ./packages/cli run test && pnpm --filter @wilco/api run test && cd apps/web && pnpm exec ng test --watch=false'
if [ $apiAll = 1 ] || [ ${#api[@]} -gt 0 ]; then
  printf '%s\n' "DROP DATABASE IF EXISTS wilco_test_ctl WITH (FORCE);" "CREATE DATABASE wilco_test_ctl OWNER wilco_migrator;" "REVOKE TEMPORARY ON DATABASE wilco_test_ctl FROM PUBLIC;" '\connect wilco_test_ctl' "REVOKE CREATE ON SCHEMA public FROM PUBLIC;" "GRANT USAGE ON SCHEMA public TO wilco_app;" | docker compose -p wilco exec -T db psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres
  step api sh -c "cd apps/api && pnpm run build >/dev/null && TEST_DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/wilco_test_ctl TEST_MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco_test_ctl pnpm exec vitest run --config ./vitest.config.e2e.ts ${api[*]}"
fi
rm -rf apps/web/.angular/cache/*/web/dev-server(N)
# The flow projects the branch's config has: chromium and chromium-shared since the flows run side by side, chromium alone before.
flowProjects=(chromium); grep -q "'chromium-shared'" e2e/playwright.config.ts && flowProjects+=(chromium-shared)
if [ $flowsAll = 1 ] || [ ${#flows[@]} -gt 0 ]; then step flows env WILCO_E2E_SLOT=e WILCO_E2E_CHANNEL=chrome pnpm run e2e ${flows[@]} --project ${flowProjects[@]}; fi
if [ $lookAll = 1 ] || [ ${#looks[@]} -gt 0 ]; then step look env WILCO_E2E_SLOT=e WILCO_E2E_CHANNEL=chrome pnpm run e2e ${looks/#/styleguide/} --project styleguide; fi
T=$(git rev-parse --short HEAD)
git fetch -q . $branch:main || { echo "STOPPED fetch to main"; exit 1; }
python3 scripts/heavy.py -- sh -c 'docker compose -p wilco build app >/dev/null 2>&1 && docker compose -p wilco run --rm --no-deps migrate 2>&1 | tail -1 && docker compose -p wilco up -d --wait --no-deps app 2>&1 | tail -1'
echo "LANDED $T on main; port 3000 rebuilt"
