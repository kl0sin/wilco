# Contributing to wilco

Thank you for helping. This page says how to set wilco up for development, run it, test it and send a change. How wilco is used is in [the guide](docs/guide/README.md); how it is installed and run for a team is in [Run wilco yourself](docs/self-host/README.md).

## What is where

wilco is one pnpm workspace:

- `apps/api`: the NestJS API on PostgreSQL 18 (Kysely), with the MCP server at `/mcp`. Migrations are in `apps/api/src/db/migrations/`, numbered; `apps/api/src/db/db.types.ts` is generated from them and committed.
- `apps/web`: the Angular web app (zoneless, signals, Tailwind 4 with the `tw` prefix, Tiptap for the editor). Shared parts are in `apps/web/src/app/ui/`; a living styleguide runs at `/styleguide` on the dev server.
- `packages/contracts`: the zod schemas both share.
- `e2e`: the Playwright flows (`e2e/flows/`) and the styleguide's checks (`e2e/styleguide/<category>/`).
- `plugins/claude-code` and `plugins/claude-code-token`: the Claude Code plugins.

What each feature does and why is in its design in [docs/superpowers/specs/](docs/superpowers/specs/), with its plan in [docs/superpowers/plans/](docs/superpowers/plans/). The product design is [2026-11-19-wilco-design.md](docs/superpowers/specs/2026-11-19-wilco-design.md); the look, its parts, tokens and motion, and the checklist a UI change is reviewed against, are in [docs/design/design-system.md](docs/design/design-system.md). Read the design of the feature you change first.

## Set up

You need Docker, Node 24.15 or newer (`.nvmrc` holds `24`) and pnpm 12.31.0. `corepack enable` gives you the pnpm version pinned in `package.json`.

```sh
corepack enable
pnpm install
pnpm --filter @wilco/contracts build
docker compose up -d --wait db
```

`pnpm build` builds every package, so it can replace the third command. After you change `packages/contracts`, build it again, or the web app and the styleguide compile against the old `dist`.

Apply the migrations as the migration role:

```sh
MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api migrate
```

Use `127.0.0.1` in database addresses, not `localhost`: port 54320 is in macOS's range of ephemeral ports, and `localhost` tries `::1` first.

## Run it

Start the API on port 3000 as the application role, with the development sign-in on. `WILCO_BASE_URL` is the dev server's address, because the browser talks to the API through it:

```sh
DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/wilco WILCO_BASE_URL=http://localhost:4200 BETTER_AUTH_SECRET=dev-only-secret-change-me-dev-only-secret ALLOWED_EMAIL_DOMAINS=example.com OWNER_EMAIL=anna@example.com DEV_SIGN_IN=true pnpm --filter @wilco/api start
```

In a second terminal, start the web dev server on http://localhost:4200. It proxies `/api`, `/healthz`, `/readyz` and `/mcp` to the API (see `apps/web/proxy.conf.json`). Open it and sign in as `anna@example.com`.

```sh
pnpm --filter @wilco/web start
```

The whole stack in containers (`docker compose up`, see [Install wilco](docs/self-host/install.md)) also uses port 3000: stop one before you start the other.

After a migration changes the schema, regenerate the database types with the migration role, then check them:

```sh
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api db:types
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api db:types:verify
```

`./scripts/smoke.sh` builds and checks the whole stack in one go. It prints `smoke ok` when the stack builds, starts and answers, and a person signs in through the development sign-in as `anna@example.com` and is Owner. It needs `curl` and a free port 3000, and it ends with `docker compose down`, which also stops a running `db`.

### Demo data

`pnpm demo:seed` fills a running development instance with invented data to show the product with: "Dispatch" (DSP), a Scrum project with an ended, an active and a planned sprint, a backlog and releases; "Depot floor" (DPF), a Kanban project with its own statuses and a narrowed workflow; and the Ideas board (IDEA) with twenty-one ideas, their status updates and the work that delivers them. It also puts a few invented files on issues.

It works through the public API only. It signs in through the development sign-in as seven invented people (`anna@example.com`, who must be the Owner, and `piotr`, `jan`, `tom`, `maja`, `olek` and `ewa` at `example.com`), so every issue has a real history made by several people, and every date it writes is relative to the day it runs. It refuses an instance without the development sign-in, and a second run creates nothing. `WILCO_URL` names the instance (default `http://127.0.0.1:3000`).

```sh
pnpm demo:seed
```

### MCP smoke test

`pnpm --filter @wilco/api run smoke:mcp` checks a running wilco's `/mcp` with the MCP SDK client in both protocol eras: the revision each negotiates, the tool list, the projects and, with `WILCO_SMOKE_PROJECT` set, creating an issue and moving it. It reads `WILCO_MCP_URL` and `WILCO_TOKEN` from the environment only and prints neither. Before a release it is run together with the manual checklist for Claude Code and Codex in [docs/release/mcp-smoke.md](docs/release/mcp-smoke.md).

`claude plugin validate plugins/claude-code` and `claude plugin validate plugins/claude-code-token` check the Claude Code plugins.

### The public site

`node scripts/site.mjs` builds the site (the product page, the changelog and the guide) into `site/dist`; preview it with `python3 -m http.server 4500 --directory site/dist` and open http://127.0.0.1:4500/. GitHub publishes it on Pages when a release tag is pushed, or when the Pages workflow is run by hand (`.github/workflows/pages.yml`).

## Test

Run the smallest check that proves your change while you work, and the checks below before you send it.

| What                                                   | Command                                                                                                                                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format                                                 | `pnpm run format:check` (fix with `pnpm exec prettier --write <files>`)                                                                                                     |
| Script tests (tokens, boundaries, bundle, guide, logo) | `node --test scripts/*.test.mjs`                                                                                                                                            |
| Types and lint                                         | `pnpm --filter @wilco/<api\|web\|contracts\|e2e> run typecheck`; `pnpm --filter @wilco/<api\|web\|contracts> run lint`, or `pnpm run typecheck` and `pnpm run lint` for all |
| One API unit spec                                      | `cd apps/api && pnpm exec vitest run src/x/y.spec.ts`                                                                                                                       |
| One web unit spec                                      | `cd apps/web && pnpm exec ng test --watch=false --include src/app/x/y.spec.ts`                                                                                              |
| The unit suites                                        | `pnpm --filter @wilco/api run test`; `cd apps/web && pnpm exec ng test --watch=false`                                                                                       |
| The API's end-to-end specs                             | `pnpm --filter @wilco/api test:e2e` (it empties the database `wilco_test`)                                                                                                  |
| Browser flows                                          | `pnpm run e2e flows/x.spec.ts --project chromium chromium-shared`                                                                                                           |
| One styleguide category                                | `pnpm run e2e styleguide/<category>/ --project styleguide`                                                                                                                  |
| Everything CI runs                                     | `pnpm run ci`                                                                                                                                                               |

`node scripts/affected.mjs main` prints which styleguide categories, flows and API specs your branch's changes need.

### End-to-end flows

`pnpm run e2e` builds and starts a stack of its own (the compose services `migrate-e2e`, `app-e2e` and, with the sign-in by email on, `app-e2e-mail`, profile `e2e`) on ports 3100 and 3101 with the database `wilco_e2e`, signs in as `anna@example.com` through the development sign-in and runs the flows in `e2e/flows/`, each with an accessibility check (axe, WCAG 2.2 AA) in light and in dark. It drops `wilco_e2e` before and after the run and never touches the development app on port 3000 or its database `wilco`; `e2e/playwright.config.ts` refuses a URL on port 3000. It needs Docker and free ports 3100 and 3101.

The flows run side by side, each on projects and people of its own, named with `stampNow()` from `e2e/stamp.ts`. The flows that change what the organisation has only one of (the demo data, the GitHub connection) are the project `chromium-shared`, run one at a time beside them; a run of chosen flow files names both projects. A flow path matches as a pattern, so `backlog.spec.ts` also runs `epics-backlog.spec.ts`: give the full name.

The first run downloads Playwright's Chromium. On Linux, install the browser's system libraries once with `pnpm --filter @wilco/e2e exec playwright install --with-deps --only-shell chromium`. To use an installed Google Chrome instead, set `WILCO_E2E_CHANNEL=chrome`, for `pnpm run e2e` and for `pnpm run ci`.

`WILCO_E2E_SLOT` set to one letter from `b` to `z` runs a second stack beside the first, for example from a git worktree: slot `b` gets the compose project `wilco-e2e-b`, the image `wilco:e2e-b`, port 3110 (3100 + 10 per letter after `a`) and the database `wilco_e2e_b` in the shared `db` container, which must already be running. Its cleanup removes only those.

```sh
WILCO_E2E_SLOT=b WILCO_E2E_CHANNEL=chrome pnpm run e2e flows/backlog.spec.ts --project chromium chromium-shared
```

`pnpm run ci` runs everything CI runs: install, format, build, lint, type checks, tests, the generated types check, the image build and the end-to-end flows. It needs a free port 3100 and leaves the development app and its database as they were. It takes a while: run the targeted checks above first.

## Write a change

- Read the design of the feature and the code around your change first, and reuse the part, store or helper that already exists (`apps/web/src/app/ui/`, `e2e/stamp.ts` and the other helpers in `e2e/`).
- Every visible string goes through `$localize` or `i18n`. UI sentences are short and plain.
- A UI change follows [the design system](docs/design/design-system.md) and its checklist (section 9). Look at it in a real browser at 1440 and 390 px wide, in light and in dark.
- Data in tests, fixtures, the demo seed and screenshots is invented: the projects Dispatch (DSP), Depot floor (DPF) and the Ideas board (IDEA), and the people of the demo seed at `example.com`. Nothing from a real company or person goes into the repository.
- Tests never run against the development app on port 3000 or its database `wilco`.

## Commits

Commit messages follow the repository's style: a subject of at most 70 characters, a type and a scope, then what the change does.

```text
feat(web): Show the sprint goal under the board's title
fix(api): Refuse a transition the workflow does not allow
test(e2e): Drag a card into an empty column
docs: Say where the backup volume lives
```

Write each paragraph of the body on one line; the reader's screen wraps it. Keep a commit to one change, with its tests.

## Licence of contributions

wilco is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (AGPL-3.0-only). By sending a contribution, you agree that it is licensed under the same licence.

## Bugs and ideas

Open an issue with one of the two forms, **Report a bug** or **Suggest an improvement**. Use invented data only, and say which version you run.

## Security

Do not report a vulnerability in a public issue. [SECURITY.md](SECURITY.md) says how to report one privately.
