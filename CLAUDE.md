# wilco

A self-hosted issue tracker (an open-source Jira alternative). pnpm workspace:

- `apps/api`: NestJS, Kysely on PostgreSQL 18, an MCP server at `/mcp`. Migrations in `apps/api/src/db/migrations/` (numbered, the last one is the highest number; `db.types.ts` is generated and committed).
- `apps/web`: Angular 22, zoneless with signals, Tailwind 4 with the `tw` prefix, @angular/cdk, Tiptap for the editor. Shared parts in `apps/web/src/app/ui/`, a living styleguide at `/styleguide` (dev only).
- `packages/contracts`: zod/mini schemas shared by both. After changing it, run `pnpm --filter @wilco/contracts run build`, or the web and the styleguide server compile against the old `dist`.
- `e2e`: Playwright. `e2e/flows/` (browser flows against a real stack), `e2e/styleguide/<category>/` (the styleguide's checks, per category page).

The look is "Beacon, signal". The rules for parts, tokens, motion and the reviewer checklist are in `docs/design/design-system.md` (section 9 is the checklist). Each feature has a design in `docs/superpowers/specs/` and a plan in `docs/superpowers/plans/`. Read the feature's design before changing it.

Use Node 24 (`.nvmrc`). With nvm, in a shell that does not have it: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && …`.

## Checks

Run the smallest check that proves the change. A whole suite runs only where the table says.

| What                                            | Command                                                                                                                                                                                                                                                                                 | When                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Format                                          | `pnpm run format:check` (fix: `pnpm exec prettier --write <files>`)                                                                                                                                                                                                                     | every change                                                                                  |
| Script tests (tokens, boundaries, bundle, maps) | `node --test scripts/*.test.mjs`                                                                                                                                                                                                                                                        | every change                                                                                  |
| Types and lint                                  | `pnpm --filter @wilco/<api\|web\|contracts\|e2e> run typecheck`, `… run lint`                                                                                                                                                                                                           | every change                                                                                  |
| One unit spec                                   | API: `cd apps/api && pnpm exec vitest run src/x/y.spec.ts`; web: `cd apps/web && pnpm exec ng test --watch=false --include src/app/x/y.spec.ts`                                                                                                                                         | while working                                                                                 |
| Whole unit suites                               | `pnpm --filter @wilco/api run test`; `cd apps/web && pnpm exec ng test --watch=false`                                                                                                                                                                                                   | before landing (land.sh runs them)                                                            |
| One API e2e spec                                | `cd apps/api && TEST_DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/<db> TEST_MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/<db> pnpm exec vitest run --config ./vitest.config.e2e.ts test/x.e2e-spec.ts` on a test database of your own | the specs your change touches                                                                 |
| Flow files                                      | `WILCO_E2E_SLOT=<letter> WILCO_E2E_CHANNEL=chrome pnpm run e2e flows/x.spec.ts --project chromium chromium-shared`                                                                                                                                                                      | the flows of the screens you touched                                                          |
| One styleguide category                         | `WILCO_E2E_SLOT=<letter> WILCO_E2E_CHANNEL=chrome pnpm run e2e styleguide/<category>/ --project styleguide`                                                                                                                                                                             | when a part's look changed                                                                    |
| Full CI                                         | `WILCO_E2E_CHANNEL=chrome pnpm run ci`                                                                                                                                                                                                                                                  | GitHub Actions runs it on pull requests and pushes to main; locally never for a single change |

- `--project chromium` alone is refused: always name `chromium chromium-shared` for flows.
- A flow path matches as a pattern (`backlog.spec.ts` also runs `epics-backlog.spec.ts`); give the full name.
- `node scripts/affected.mjs main` prints which styleguide categories, flows and API specs a branch's diff needs.

## The queue: one heavy run at a time

Browser runs and whole suites are heavy: two side by side on an ordinary computer slow each other down until both time out. Every suite, browser run, build or CI goes through `scripts/heavy.py`, which shares one queue across all worktrees on the computer:

```sh
python3 scripts/heavy.py --log /tmp/x.log -- <command>          # a heavy run: waits for the slot
python3 scripts/heavy.py --light --log /tmp/x.log -- <command>  # a single spec file: runs beside one heavy run
python3 scripts/heavy.py --ci --log /tmp/x.log -- <command>     # the full CI: takes the whole machine
python3 scripts/heavy.py --await /tmp/x.log 540                 # wait in the foreground; prints DONE or PENDING
```

A run started in the background is not finished until `--await` prints DONE. Do not end a turn on PENDING; await again.

## Test stacks and databases

- Port 3000 and the database `wilco` are your development app. Tests never run against them and never write data there.
- Browser flows run on their own stack: `WILCO_E2E_SLOT=<b..z>` gives port 3100 + 10 per letter after `a`, database `wilco_e2e_<slot>`, image `wilco:e2e-<slot>`. Pick a letter no other job uses. The image is rebuilt only when its sources changed.
- API e2e specs need a database of their own on the shared container: create it as `postgres` (owner `wilco_migrator`, `GRANT USAGE ON SCHEMA public TO wilco_app`; `scripts/land.sh` shows the exact statements) and drop it when done.
- Test database addresses use `127.0.0.1`, never `localhost` (port 54320 is in the macOS ephemeral range; `localhost` dials `::1` first and caused random 500s).
- The development app in a browser is `http://localhost:3000`, never `127.0.0.1:3000` (every write from that origin answers 403 `origin_not_allowed`).
- Rebuild the development app after a change reaches main: `docker compose -p wilco build app && docker compose -p wilco run --rm --no-deps migrate && docker compose -p wilco up -d --no-deps --wait app` (migrate first). After Docker restarts: `docker compose -p wilco up -d --wait db app`.

## Branches and landing

- Work on a branch in a sibling worktree (`../wilco-<name>`); `main` is never checked out in any worktree.
- `main` moves only by fast-forward: `git fetch . <branch>:main`. Never `git merge` into main. The `land` skill has the whole procedure (`scripts/land.sh <name>` from the main tree on the branch to land: quick checks, unit suites, then the styleguide categories, flows and API specs `scripts/affected.mjs` picks).
- Commit messages: a subject of at most 70 characters in the repo's style (`feat(web): …`, `fix(api): …`, `test(e2e): …`, `docs: …`), each body paragraph on one line.

## Writing code here

- Read the feature's design and the code around the change before editing; reuse the part, store or helper that already exists (`apps/web/src/app/ui/`, `e2e/github.ts`, `e2e/attachments.ts`, `e2e/stamp.ts`).
- Data in tests, fixtures, the demo seed and screenshots is invented: projects Dispatch (DSP), Depot floor (DPF) and the Ideas board (IDEA); people Anna K. (Owner), Piotr, Jan S., Tom R., Maja W., Olek B., Ewa N. at `example.com`. Nothing from a real company ever goes into the repo.
- Every flow makes its own projects and names with `stampNow()` from `e2e/stamp.ts`, so flows can run side by side. A stamped name never starts like a seeded person's name.
- Every visible string is `$localize` or `i18n`. UI sentences are short and plain.

## UI rules

UI and UX are judged by looking at the product. These are settled decisions; a change that breaks one is a bug.

- A new look or interaction is shown first as options or a working prototype in the browser, with a recommendation, before it is built. Small fixes to an approved look go straight in.
- Views are consistent with each other: one page header, one grid, two page widths. A spacing asymmetry or misalignment reads as a bug.
- Use the width of the screen. Content never sits pinned to the left edge with a wide empty area on the right on a wide screen (check 1920 as well as 1440): let lists and tables fill the sheet, or put a second column (Details, a rail) beside them. No layout that leaves needless empty space.
- No box inside a box, no heavy outlines, no coloured side edge, band, gradient, glow or tinted card.
- Orange means only "something is about to happen here".
- No totals or counts that grow with data. Agreed exceptions: the project list's "N assigned to you" and an issue's "Pull requests N · Commits N".
- Motion uses only transform and opacity, stays subtle, and does nothing under reduced motion.
- Writing fields show focus with the caret only, no ring.
- Whole readable words beat "nothing moves": rows may wrap beside a pane rather than cut text with an ellipsis.
- Targets are at least 24 × 24 px; nothing scrolls sideways at 390 px; axe (WCAG 2.2 AA) passes in light and dark.
- Check a visual change in a real browser at 1440 and 390, light and dark, and say what was and was not checked (the `ui-check` skill).

## Skills in this repo

- `land`: put a finished branch on main after the right checks.
- `brief-agent`: write the brief for a builder, reviewer or fixer agent.
- `ui-check`: look at a UI change in a real browser before calling it done.
