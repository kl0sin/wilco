<h1><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/lockup-dark.svg" /><img src="docs/readme/lockup-light.svg" alt="wilco" height="56" /></picture></h1>

wilco is an open-source issue tracker that a team hosts itself and uses instead of Jira: projects and issues with a complete change history, Scrum and Kanban boards, a backlog with sprints, epics, releases, an Ideas board, files, a link to GitHub, and an MCP server, so the assistant a person already uses can work on issues as that person.

- **Using wilco:** [the guide](docs/guide/README.md), one task per page.
- **Running wilco:** [Run wilco yourself](docs/self-host/README.md): install, settings, sign-in, proxy, backups, upgrades, limits.
- **Building wilco:** this page.

The repository holds the NestJS API (`apps/api`, with the MCP server at `/mcp`), the Angular web app (`apps/web`), the schemas both share (`packages/contracts`), the Playwright flows (`e2e`) and the Claude Code plugins (`plugins/claude-code`, `plugins/claude-code-token`). What each feature does and why is in its design in [docs/superpowers/specs/](docs/superpowers/specs/).

## Develop

You need Docker, Node 24.15 or newer (`.nvmrc` holds `24`) and pnpm 12.4.1. `corepack enable` gives you the pnpm version pinned in `package.json`.

```sh
corepack enable
pnpm install
pnpm --filter @wilco/contracts build
docker compose up -d --wait db
```

`pnpm build` builds every package, so it can replace the third command. Now apply the migrations as the migration role:

```sh
MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api migrate
```

Start the API on port 3000 as the application role, with the development sign-in on. `WILCO_BASE_URL` is the dev server's address, because the browser talks to the API through it:

```sh
DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/wilco WILCO_BASE_URL=http://localhost:4200 BETTER_AUTH_SECRET=dev-only-secret-change-me-dev-only-secret ALLOWED_EMAIL_DOMAINS=example.com OWNER_EMAIL=anna@example.com DEV_SIGN_IN=true pnpm --filter @wilco/api start
```

In a second terminal, start the web dev server on http://localhost:4200. It proxies `/api`, `/healthz`, `/readyz` and `/mcp` to the API (see `apps/web/proxy.conf.json`). Open it and sign in as `anna@example.com`.

```sh
pnpm --filter @wilco/web start
```

The database types in `apps/api/src/db/db.types.ts` are generated from the migrated database and committed. After a migration changes the schema, regenerate them with the migration role, then check them:

```sh
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api db:types
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api db:types:verify
```

To build and check the whole stack in one go, run `./scripts/smoke.sh`. It prints `smoke ok` when the stack builds, starts and answers, and a person signs in through the development sign-in as `anna@example.com` and is Owner. It needs `curl` and a free port 3000, and it ends with `docker compose down`, which also stops a running `db`. The stack (`docker compose up`, see [Install wilco](docs/self-host/install.md)) and the development API both use port 3000: stop one before starting the other.

`claude plugin validate plugins/claude-code` and `claude plugin validate plugins/claude-code-token` check the Claude Code plugins; how people install it is in the guide's [Tools and prompts](docs/guide/assistants/tools-and-prompts.md).

`pnpm run ci` runs everything CI runs: install, format, build, lint, type checks, tests, the generated types check, the image build and the end-to-end flow. It starts the `db` container and leaves it running, and like `pnpm run e2e` below it needs a free port 3100. It leaves the development app on port 3000 and its database `wilco` as they were. The API's e2e tests (`pnpm --filter @wilco/api test:e2e`) and `pnpm run ci` wipe the database `wilco_test`.

```sh
pnpm run ci
```

### Demo data

`pnpm demo:seed` fills a running development instance with two invented projects and the Ideas board to show the product with: "Dispatch" (DSP), a scrum project with an ended, an active and a planned sprint and a backlog, "Depot floor" (DPF), a kanban project with its own statuses and a narrowed workflow, and the Ideas board (IDEA) with twenty-one ideas, their owners, fields and status updates, and the Dispatch and Depot floor work that delivers them. It works through the public API only: it signs in through the development sign-in as seven invented people (`anna@example.com`, who must be the Owner, and `piotr`, `jan`, `tom`, `maja`, `olek` and `ewa` at `example.com`; Ewa N. is in the organisation but not on the board), so every issue has a real history made by several people, and every date it writes is relative to the day it runs. It gives Dispatch releases (1.0 shipped, 1.1 next with a target, 1.2 and 1.3 planned). It also puts nine invented files on four issues of Dispatch and Depot floor (two pictures in a description, a PDF, a CSV, a video and a ZIP in the strip, a comment with a picture and one with a file, a photo on a fault), each sent by a member of the project, from `e2e/fixtures/attachments/` with the PDF's and the video's posters from `scripts/demo-files/`. It refuses an instance without the development sign-in, and it is idempotent: a project whose key already exists, a board that already holds its ideas and an issue that already has files and a Dispatch that has releases are skipped, so running it again creates nothing (on an instance seeded before the files, it adds just the files). It also adds the organisation fields "Customer" and "Due" when they do not exist yet. `WILCO_URL` names the instance (default `http://127.0.0.1:3000`); writes are sent with the origin of `WILCO_BASE_URL`, which the script finds itself for `localhost` and `127.0.0.1`, or takes from `WILCO_ORIGIN`.

```sh
pnpm demo:seed
```

### MCP smoke test

`pnpm --filter @wilco/api run smoke:mcp` checks a running wilco's `/mcp` with the SDK client in both protocol eras: the revision each negotiates, the tool list, the projects and, with `WILCO_SMOKE_PROJECT` set, creating an issue and moving it. It reads `WILCO_MCP_URL` and `WILCO_TOKEN` from the environment only and prints neither. Before a release it is run together with the manual checklist for Claude Code and Codex in [docs/release/mcp-smoke.md](docs/release/mcp-smoke.md).

### End-to-end test

`pnpm run e2e` builds and starts its own compose stack (below), signs in as `anna@example.com` through the development sign-in and runs the flows in `e2e/flows/`: it creates projects with a new key in every flow, adds an issue, edits it, moves it to Closed and reads its activity; makes a read-only token on "Connect your assistant", copies it, lists the ten read tools over `/mcp` with it and revokes it (each run names its own token and revokes it, also when the run fails); works the filters, the Details rail, people and a private project; changes a project's settings (a rename, archiving, issue types, statuses and resolutions, a status removed with its issue moved, the workflow, every section at 390 px); plans on a backlog (three issues added, reordered with Alt+ArrowUp, a sprint planned, issues moved into it with Move to and a real mouse drag, the issue's Sprint row used with the keyboard, a second sprint with its size tally, the first ended early, Move up at 390 px, the page scrolled by a row held near the window's edge and dropped where the preview stood, and in a project of its own a reorder, a drag into a sprint, out of one and between two each put back with Undo from the keyboard with the order read from the API, and an Undo refused after another person's move; the projects are archived at the end); works the board in five projects of its own, each archived at the end (both scopes, a card moved with Alt and the four arrows, Move to from a card and from a done row through the move panel, real mouse drags within a column and across, the strip scrolled down and sideways by a card held near its edges and dropped where the preview stood, a drop into Closed with its error, Cancel and Move, a release outside every column that writes nothing, a move the narrowed workflow refuses, drops into an empty column, within a column and next to a card in another put back with Undo from the keyboard, sending only the drop's own move, and an Undo refused after another person's move and after their edit, a second person's changes marked on the next visit with Next changed, J and the changed filter with Back and Forward, that person as a Viewer, the copy line read back from the clipboard, the backlog's Open board, reduced motion, and one column at a time at 390 px); types into the description editor's corpus and the review's documents and actions with the keyboard, in four kinds of line endings, and checks that no other line changed, that the stored Markdown draws as the editor showed it, and that a description saved untouched sends nothing (`WILCO_DESCRIPTION_MATRIX=full` runs every document with every edit, some 5 minutes); and takes two custom fields from their definition to an issue (each run names its own fields and retires them at the end, also when the run fails, because fields belong to the whole organisation and are never deleted); each with an accessibility check (axe, WCAG 2.2 AA) on the pages it visits in light and in dark. The flows never run against the development app: `scripts/e2e.sh` drops the database `wilco_e2e` and creates it empty, starts the compose services `migrate-e2e` and `app-e2e` (profile `e2e`) on port 3100 with the same development settings, refuses to go on unless that app is on `wilco_e2e`, runs the flows and then removes both containers and drops `wilco_e2e` again. `e2e/playwright.config.ts` refuses a `WILCO_E2E_URL` on port 3000. The development app on port 3000 and its database `wilco` are not touched, so a running `docker compose up` stays up during and after the run. It needs Docker and a free port 3100.

```sh
pnpm run e2e
```

The flows run side by side: the project `chromium` on three workers (`WILCO_E2E_FLOW_WORKERS` sets how many), each file on one worker in its order, every flow on projects and people of its own, stamped with its run. The flows that change what the organisation has only one of (the demo seed's Dispatch, Depot floor and Ideas board; the GitHub connection) are the project `chromium-shared`, one at a time beside them; `e2e/playwright.config.ts` names them and says why. A run of chosen flow files names both projects: `pnpm run e2e flows/backlog.spec.ts flows/ideas-row.spec.ts --project chromium chromium-shared`.

The first run downloads Playwright's Chromium. On Linux, install the browser's system libraries once with `pnpm --filter @wilco/e2e exec playwright install --with-deps --only-shell chromium`. To use an installed Google Chrome instead, which skips the download, set `WILCO_E2E_CHANNEL=chrome`: `WILCO_E2E_CHANNEL=chrome pnpm run e2e`, and the same for `pnpm run ci`.

#### A second stack from a worktree

A flow written in a worktree runs there, beside the first stack, on a slot: `WILCO_E2E_SLOT` set to one letter from `b` to `z` gives the stack its own compose project (`wilco-e2e-b`), image (`wilco:e2e-b`, built from the worktree's code), port (3110 for `b`, 3100 + 10 per letter after `a`) and database (`wilco_e2e_b`) in the shared `db` container, and its cleanup removes only those. `e2e/playwright.config.ts` then refuses any URL but the slot's port, and the script refuses an app that is not on the slot's database. The `db` container must be running already (it is never recreated from a worktree); the development app on port 3000 and the first stack on port 3100 are not touched. Two builders take two letters. For one flow, from the worktree:

```sh
WILCO_E2E_SLOT=b WILCO_E2E_CHANNEL=chrome pnpm run e2e flows/backlog.spec.ts
```

A flow that reaches the database itself (`ideas-list.spec.ts` dates a done issue back through the owner role) runs `docker compose -p wilco exec db psql` on the run's database, which `scripts/e2e.sh` hands it as `WILCO_E2E_DB` (`wilco_e2e`, or `wilco_e2e_b` on slot b). The preview's flows are `preview-list`, `preview-board`, `preview-backlog`, `preview-reading` and `preview-ideas`; the last fills the stack with the demo data itself (`scripts/demo-seed.mjs`), and a second run skips what is there.

The path is relative to `e2e/` and matches as a pattern, so `backlog.spec.ts` alone would also run `epics-backlog.spec.ts`. The slot's results go to `e2e/test-results-b`, and its styleguide server, which Playwright starts for every run, to port 4310. That server compiles against `packages/contracts/dist`, so a worktree whose contracts changed since their last build runs `pnpm --filter @wilco/contracts run build` first. Without the slot, the script runs the first stack (the compose project `wilco`, port 3100, database `wilco_e2e`, image `wilco:e2e`), as `pnpm run ci` does.

The flow needs `anna@example.com` to be an Owner or Admin. That holds on a new database, and on a kept one unless another active Owner demoted her; then that Owner raises her again on **People**.

## Design

- [The product design](docs/superpowers/specs/2026-11-19-wilco-design.md)
- [The implementation plans](docs/superpowers/plans/)
- [The Beacon mockups](docs/design/beacon/)

## Licence

wilco is free software under the [GNU Affero General Public License, version 3](LICENSE) (AGPL-3.0-only). You may run, change and share it; if you offer a changed wilco to others over a network, you must offer them its source too. The packages it uses keep their own licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
