# wilco Phase 2 part A (the order of issues, the backlog and sprints) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each project has one hand-set order of issues that people and assistants change by naming one neighbour ("put FLT-531 after FLT-530"), safely under concurrent moves, without renumbering, and with every move kept in the issue's history. The backlog page (`/projects/<key>/backlog`) shows that order on the left and the project's sprints on the right: issues are reordered by drag, by Alt+Arrow and by a "Move to" menu, dragged or moved into a sprint, and sprints are planned (create, edit, end early) with the size tally instead of points. A sprint is active from its start date with no button to begin it (spec section 11); when it ends, its unfinished issues move on by one fixed rule. Assistants plan with one new write tool, `move_issues_to_sprint`, and read sprints through the tools they already have.

**Architecture:** Migration `0007_order_and_sprints` adds the `sprint` table (append-friendly: no delete, ended sprints frozen by a trigger), `issue.sprint_id` with a composite foreign key so an issue can only hold a sprint of its own project, an index for a sprint's list, and makes `issue`'s unique rank constraint deferrable so one statement can rewrite several ranks; the role guard learns that the application role may delete no row history points to. A new `PlanningService` under `apps/api/src/issues/` (the one write path) holds every command that touches the order or sprints: `place` (one anchor, under the project row's lock, the lock `create` already takes), `createSprint`, `changeSprint`, `endSprint`, and the settle step that ends sprints whose last day has passed (run at the start of every sprint read and write, written by the system, idempotent). Permission is the existing ability: moving needs `update` on each issue, sprint commands a new `plan` action on the project. `IssueService.search` gains a `sprint` filter (the backlog is a filter of the one order), `Issue` gains its sprint, history gains the `rank` and `sprint` fields. The web adds the backlog page in the `issues/` feature, built from design-system atoms and molecules plus two new atoms (sprint meter, size tally), CDK drag-drop across connected lists, the "Move to" menu on the existing menu directives, optimistic moves with rollback, and a Sprint row in wave C's Details rail.

**Tech Stack:** everything from milestones 1 to 6 and waves A and C, unchanged. **No new dependency:** `fractional-indexing` 4.0.0 is already in the API (`generateKeyBetween`, `generateNKeysBetween`), and `@angular/cdk/drag-drop` comes with the installed `@angular/cdk` 22.3.0.

**Spec:** `docs/superpowers/specs/2026-11-19-wilco-design.md`: sections 2 (goals and anti-goals), 4 ("Ordering"), 5 (Size, Order, Board, Sprint), 6 (data on the client, background work), 7 (rules, `issue.rank`, "Nothing that history points to is hard-deleted"), 8 (`old_display`/`new_display` for sprints, the history strip), 9 (project Member "plan sprints"), 10 (the tool list and its budget), 11 (keyboard rule, sprint meter, Backlog (phase 2), "Start" is not used for beginning a sprint), 16 (phase 2 row), 17 (issue page "sprint and release fields (phase 2)"), 18 (proposals: "no button to begin a sprint, size tally instead of points"). Ideas: `docs/ideas.md` ("Card budget", "Sprint goal risk line" (later), "Since your last visit" (board, part B), "MCP tool quality", "Token scope and undo"). Design: `docs/design/design-system.md` (sections 1 principle 8, 2.6, 4.2 "reorder", 5.1 "Later atoms: … sprint meter", 5.5 "Reorderable list", 6.4, 7.2, 9, 10 "Explicitly deferred", 11), and the mockups in `docs/design/beacon/` (`backlog-*` and `board-*` are the long-term picture; the new frames are listed under "Mockups" below).

**What this plan rests on:** `.superpowers/research/p2a/facts.md` (read on 2026-11-21 at `feab6b8`; cited as "facts N.N"; its rank-growth measurement and the PostgreSQL lock facts are used as written there and marked "not run" here too), the M6 plan (format, lock order, enumeration rule, `Denied`/`refusals`, the access matrix), the wave C plan (the issue pages' parts this plan builds on: `IssueRow`, `IssueList`, `DetailsRail`, the value labels, `SaveOutcome`), and the wave A constraints and implementer protocol in `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/`. `.superpowers/` is not tracked by git: the controller makes sure it is present in every tree an implementer works in.

**Two facts changed since `facts.md` was written.** (1) Wave C is being built in the main tree now (`git status` shows `issues/issue.store.ts`, its spec and `issues/save-messages.ts` changed), so the web tasks below are written against wave C's planned files and seams (its plan's File Structure and Interfaces), and Task 0 reports what actually landed. (2) Milestone 7 (configuration) plans a migration `0007` too (`.superpowers/research/m7/facts.md` 1.1): this plan names its migration `0007_order_and_sprints`, and Task 0 renumbers it if `0007` is taken when Task 3 starts; the controller checks the number again right before group A merges (decision 2). M7 also edits files this plan edits (decision 2 lists them) and makes an archived project read-only (decision 37). (3) This file was first written as `docs/superpowers/plans/undefined`; its name is now `2026-11-21-wilco-p2a-backlog-and-sprints.md`, and the plan checks of 2026-11-21 are answered in the "Check log" at its end.

**Depth of the tasks.** The API tasks carry complete listings for the migration, the role guard, the ability change, the settle step, the move command and the sprint commands, and every test by name with what it asserts (the e2e listings use the helpers of `apps/api/test/support/` as they are at `feab6b8`). Every API test file is given as its frame and first case in real code, its other cases by name with exactly what each asserts, in the same style. The web tasks carry the interfaces, the pure functions in full with their specs, the store's contract and every spec by name, at the depth of M6's web tasks; components are written by the implementer from those, the design-system contracts and the mockup frames named in each task. **Nothing in this plan was run.** Every mechanism whose behaviour was not observed (the deferrable constraint, `RETURNING old.*` of PostgreSQL 18, the lock interplay of a move with an edit, two settles at once, the time-zone date, zod mini's `refine` with a `path`, CDK drag-drop across lists in a zoneless app) is marked "not run" and names the test that pins it; if that test fails, the implementer stops and reports instead of bending the listing.

**Groups.** The plan runs as four groups so that two workflows can work in parallel:

| Group | Tasks | Touches | Runs |
|---|---|---|---|
| S (shared, first) | 0 reconcile, 1 mockups (controller), 2 contracts | `packages/contracts`, `docs/design/beacon/` | Task 0 first; Task 1 beside everything until the web group needs it; Task 2 before both groups fork |
| A (API) | 3 to 9 | `apps/api/**` only (no web file, no contract file): worktree-able, its own test database as M5 and M6 did (`wilco_test_p2a`, `TEST_MIGRATION_DATABASE_URL` / `TEST_DATABASE_URL`) | after Task 2, in order |
| W (web) | 10 to 15 | `apps/web/**` only; its specs fake the server (`fakeServer`), so its code and specs need Task 2's contracts but not group A's code | after Task 2, wave C merged and Task 1 drawn, in order. **Gate:** the real-stack browser check of Tasks 12 to 15 needs the planning routes, so the controller merges group A (Tasks 3 to 8 at least) into W's tree before Task 12's browser check; until then W's tasks may finish code and specs and leave the check for that merge, noted in their reports |
| F (final) | 16 flows and styleguide, 17 documents, 18 as built (controller) | `e2e/**`, `apps/web/src/app/styleguide/**`, `docs/**`, `README.md` | after A and W are merged into one tree |

## Global Constraints

- **Commits.** Each task ends with a checkpoint that lists the files and a suggested message. The implementer leaves the tree ready and does not commit; the controller commits on the plan's branch (`feat/p2a-backlog-and-sprints`, and `feat/p2a-api` in the worktree for group A). No `Co-Authored-By` lines and no mention of AI in commit messages. Never push, never merge, never commit on `main`.
- Never hard-wrap prose in any file (README, comments, messages, docs). One paragraph is one line.
- Nothing from a real company goes into the repository: no names, keys, data or branding. Examples use the invented projects Fleet (`FLT`) and Harbour (`HRB`), the domains `example.com`, `example.org` and `example.net`, and the invented people Anna K., Piotr, Jan S. and Tom R. The real Jira of anyone's employer is never contacted.
- No `license` field and no `LICENSE` file.
- Node `>=24.15.0`. In this environment start every shell command that runs `node`, `pnpm`, `ng` or `playwright` with `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&`.
- pnpm `12.4.1`. TypeScript `6.0.3` everywhere with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. The API is ESM: relative imports end in `.js`.
- Exact pins. **No new dependency** in any package, no version change. If a task seems to need one, stop and report.
- Every task leaves the tree formatted (`pnpm exec prettier --write` on the files it created or changed, never on `docs/` unless the task edits docs) and `pnpm run ci` green (group A in its worktree: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`, the full `pnpm run ci` only in the main tree, one agent at a time).
- The running API connects only as the application role. All times are `timestamptz` from the database clock; sprint days are `date` and cross the API boundary as `YYYY-MM-DD` text (decision 12).
- **One write path.** Only `apps/api/src/issues/` writes `issue` and `issue_event` (`write-path.spec.ts` unchanged); every command there checks permission, applies the change and writes its history (`issue_event`, and `audit_log` for sprint rows) in one transaction. `sprint` is written only by `apps/api/src/issues/planning.service.ts` and `sprint-settle.ts`, which `write-path.spec.ts` enforces from Task 4 on with a `SPRINT_WRITES` pattern in the shape of its `TOKEN_WRITES`. No change to the write path lands without a test that reads the history it wrote.
- **History is append-only**, as in M3: no test cleans `issue_event`, `audit_log` or `sprint` rows; a test file starts from `freshDatabase()` (or `startFleet()`).
- **Lock order** (M6 Global Constraints, extended): a command takes its scope lock first (the project row `for no key update` for every planning command and for `IssueService.create`; the issue row for `update` and `transition`), then `stillActive` reads the `user` row, the token row and the `role_binding` rows `for share`, then the command touches `sprint` and `issue` rows. Nothing takes an issue row and then the project row, so a move and an edit never wait on each other in a cycle (facts 1.1, Task 9 pins it). When M7 is in the tree, `update` and `transition` first take the project row `for key share` (M7 decision 4), which does not conflict with `for no key update`, so the order stays free of cycles. `lockProject` returns the project's `visibility` (and `archived_at` once M7's migration exists) read under the lock, and every planning command decides on that row, never on the snapshot `readableProject` took before the lock (decision 37).
- **Enumeration rule** (M6 decision 23): a project the caller cannot read answers exactly like one that does not exist (`project_not_found`, 404) and is never recorded, and nothing is settled for it; one they can read but lack the right for answers 403 `forbidden` and is recorded with `outcome: 'denied'`. Every new route starts with `readableProject(db, access, key)`.
- **Asking the ability** only through `allowed(ability, action, subject(...))` (`ability-usage.spec.ts`). **Arrays, never `in ()`**: every list of ids, numbers or names is bound as one array (`= any(${list}::uuid[])`).
- Schemas in `@wilco/contracts` use `zod/mini` only (`import * as z from 'zod/mini'`).
- Tests run against the real PostgreSQL from `docker compose up -d --wait db`, one file at a time. Do not touch the development database or port 3000 from group A's worktree.
- Web rules as in waves A and C and M6: every user-facing string through `i18n` or `$localize`; colours, lengths, durations, weights and z-indexes only from tokens (the token test); every `ui/` part to its design-system contract and the reviewer checklist of design system section 9; no feature imports another feature's folder, no molecule imports another molecule (`scripts/ui-boundaries.test.mjs`); every store request runs inside `PendingTasks` (`trackPending`); no store injects `ToastService` or `Router` (design system 7.2); the backlog route is `loadComponent`, and the initial bundle stays under its error budget (state it before and after in every web task).
- **No totals** (owner, 2026-11-20): no count that grows with the data appears anywhere: no "Backlog 41", no "Show 27 more", no "24 open, 14 done". The size tally of one sprint is bounded by that sprint and is the one count this plan shows (decision 25). "Show more" says no number.
- **Mockup first** (design system principle 8; the owner, 2026-11-21: "work until the app has the full flow of backlog, boards, configuration": mockups are drawn first, then built by default): no web task builds a look that Task 1's frames do not draw or that this plan does not mark app-designed. A state the frames miss is drawn by the controller before it is built.
- **Browser check.** Every web task says how it is verified in a real browser. It is not done until the page was seen working in Chrome at 1280 and 390 px wide, in light and dark, with the keyboard alone and with reduced motion on, against the dev server and then the built app served by the API on port 3000 (the Content-Security-Policy applies only there), side by side with its mockup PNG. Data is invented and made through the UI or the API.
- Local ports: API 3000, web dev server 4200, PostgreSQL 54320, styleguide e2e 4300.

## Review Focus

Each line names a condition this plan must not break and the tests that pin it.

1. The order breaks: two issues share a rank, a move lands somewhere other than next to its anchor, two moves (or a move and a create) at the same moment interleave, or a rebalance changes the order. (Task 3 `swaps two ranks in one statement as the application role`; Task 5 `places issues right before and right after an anchor, in the order sent`, `places at the top and the bottom of the backlog and of a sprint`, `rebalances long keys and keeps the order`; Task 9 `serialises two moves and a create in one project into one order`)
2. A move or a sprint change leaves no history, writes it under the wrong person or request, or changes `version` or `updated_at`. (Task 5 `writes one rank row per moved issue under the caller's request, and keeps version and updated_at`, `writes both rows for a move into a sprint at a place, sprint first`, `writes nothing for a move that leaves the issues where they are`; Task 6 `moves unfinished issues to the next sprint and leaves done ones` (the system's row), `writes one row per issue however many sprints ended meanwhile`)
3. Unfinished issues are lost or duplicated when a sprint ends, done issues leave their sprint, or a sprint ends twice. (Task 6 `moves unfinished issues to the next sprint and leaves done ones`, `moves them to the backlog when no sprint follows`, `ends a sprint early and starts the next one today`; Task 9 `settles once when two readers arrive together`, `ends a sprint and moves an issue into it in either order, and leaves no unfinished issue in an ended sprint`)
4. A Viewer, a read token or a person who lost their role plans: moves issues, creates, changes or ends a sprint; or a refusal is not recorded. (Task 4 the matrix's `project plan` column; Task 9 `refuses a Viewer 403 on every planning command and records each refusal once`, `refuses a role lowered while a move waits`; Task 8 `does not offer move_issues_to_sprint to a read token`)
5. A private project's sprints or order leak, or a reader who cannot see the project settles its sprints. (Task 9 `answers every planning route for a hidden project exactly like a missing one, and settles nothing`, `keeps sprints of a hidden project out of get_project_schema and search_issues`)
6. The backlog shows an issue in two places or none: a done issue in the backlog, an issue of an ended sprint lost, an epic or a reopened issue missing. (Task 7 `lists the backlog as the open issues in no running or planned sprint, in the one order`)
7. The web shows a place the server refused, loses a move, or moves without the keyboard. (Task 10 `rolls back and reloads when a move is refused`, `answers dropped for a move of a list no longer shown`; Task 13 `moves a row with Alt+ArrowUp and says where it went`, `offers every move of a drag in the Move to menu`; Task 16 the backlog flow with the keyboard alone)
8. A Viewer sees a control that the server would refuse, or a person who may plan does not see one. (Task 12 `shows no quick-add, handle, Move to or sprint action to a Viewer`; Task 15 `offers the Sprint row as plain text to a Viewer`)
9. One request names an issue twice and writes two histories for it, a done issue leaves the sprint it was done in, or a project made private or archived while a command waited is still written. (Task 2 `refuses a key twice in any case`; Task 5 `refuses a key twice even when a caller skips the contract`, `refuses to change the sprint of a done issue`; Task 9 `refuses a move into a project made private while it waited`, `refuses every planning command in an archived project` (once M7 is in the tree))
10. A sprint's dates change without a record: a chain shift or an early end moves later sprints and the audit row does not say so. (Task 4 `moves later sprints when an end day changes`; Task 6 `ends a sprint early and starts the next one today`, both asserting `shifted`)

Also pinned: an anchor that is deleted, unknown, in another project or among the moved issues (Task 5); a sprint of another project in a body (Task 3 foreign key, Task 5); a sprint that ended months ago with no reads in between (Task 6); a reopened issue of an ended sprint showing in the backlog (Task 7); 51 keys, a repeated key, two places at once (Task 2); the eleventh open sprint (Task 4); the date of "today" in the organisation's time zone around midnight UTC (Task 4); a sprint name with a line break in MCP text (Task 8); 390 px without horizontal scroll and without drag (Tasks 12, 13).

## Decisions made in this plan

Each is binding for the tasks below. Departures from the spec are marked **Departure**; questions the owner has not answered carry the default that applies and are marked **Owner question**. The owner's standing answer of 2026-11-21 ("work until the app has the full flow of backlog, boards, configuration etc.") means every default below is built unless he rules otherwise.

1. **Order of work.** Task 0 reconciles; Task 1 (mockups, controller) starts at once and runs beside group A; Task 2 (contracts) is the one task both groups need and lands first. Group A (Tasks 3 to 9) runs in a worktree on `feat/p2a-api` with its own test database. Group W (Tasks 10 to 15) starts when Task 2 is committed, wave C is merged (its `IssueRow`, `DetailsRail`, value labels, `app-select` `look="property"` and `SaveOutcome` exist) and Task 1's frames are drawn; its specs fake the server, so it does not wait for group A. Group F (Tasks 16 to 18) runs after both are merged into one tree. If wave C has not landed when group W is due, group W waits: this plan builds no wave C part.
2. **Migration number, and the files shared with M7.** `0007_order_and_sprints`. The rule is **the next free number at merge time**: if milestone 7's migration took `0007` when Task 3 starts, or lands on the base while group A works in its worktree, the file, its factory key, the test title and every mention in this plan become `0008_order_and_sprints` (Task 0 says which, and the controller checks again right before merging group A: `db/migrate.ts` does not set `allowUnorderedMigrations`, so a database that ran M7's `0007_project_configuration` refuses an unexecuted `0007_order_and_sprints`, which sorts before it). M7 and this plan also both change `apps/api/src/db/db.types.ts` (regenerated at the merge from the merged migrations, never merged by text), `apps/api/src/issues/issue.service.ts` (M7: the project lock in `update`/`transition`, `archived_at`; here: `search`, `load`, the moved helpers), `apps/api/src/audit/audit-log.service.ts` (both add actions, detail keys and a target type), `apps/api/src/access/ability.ts` and `apps/api/test/support/access-matrix.ts` (M7: `defineFields`, the check `'fields define'`), `apps/api/src/mcp/tools.ts` and `text.ts` (`schemaLines`: M7 adds fields), `apps/web/src/app/shell/top-bar.*` (M7's settings nav, this plan's project nav) and wave C's `details-rail.*` (M7 Task 25's custom fields, this plan's Task 15). Task 0 reports what M7 changed in each, and the task that edits one rebases its listing on that.
3. **One order, one anchor.** A move names the issues (1 to 50 keys, moved as one block in the order sent) and at most one place: `before: KEY`, `after: KEY`, or `at: 'top' | 'bottom'` of the target list (the backlog or a sprint). The server reads the anchor's rank and its current neighbour under the project row's lock (`for no key update`, the lock `IssueService.create` already takes, so moves and creates serialise and "the end of the order" stays right), and writes `generateNKeysBetween(low, high, n)`. The neighbour is read under the lock, so "A and B are no longer adjacent" cannot happen: the issues land next to the anchor where the anchor is now. In a filtered view the anchor is the visible neighbour, so a move may jump hidden issues (Jira's behaviour, the only consistent one). **Departure** from section 7 ("put X between A and B: the server locks the neighbour rows, computes the key, and retries once on a collision"): one anchor instead of two, the project lock instead of neighbour locks, no retry. `ponytail:` moves in one project are serial, each a few milliseconds; lock the anchor and its neighbour and retry once on a unique violation (section 7's form) if one team's planning ever waits on it.
4. **`at` names an end of a list.** `at: 'top'` is "right before the first issue of the target list", `at: 'bottom'` "right after its last one"; an empty list places the issues after the last issue of the whole order (where a new issue goes). `at` therefore needs `sprint` (a number, or `null` for the backlog): the contract refuses it without.
5. **A deferrable rank constraint.** `unique (project_id, rank)` becomes `constraint issue_rank_unique unique (project_id, rank) deferrable initially immediate`, checked at the end of each statement instead of row by row, so one `update … from unnest(…)` may give several issues keys that other rows of the same statement are leaving (facts 4.1: `generateNKeysBetween(null, null, 5)` answers `a0 … a4`, the very keys the oldest issues hold). Nothing uses `on conflict` on rank and no foreign key references it, the two things a deferrable constraint cannot serve. The default name of the old constraint is `issue_project_id_rank_key` (Task 0 confirms it with `\d issue`). Not run: pinned by Task 3 `swaps two ranks in one statement as the application role`. M3 decision 38 stands: a rank violation still means the project lock was skipped and still surfaces as a 500.
6. **The order is kept in history. Departure** from section 7 ("Reordering does not change `version` and is not written to history"). Section 7's sentence is a proposal (section 18 does not list it as the owner's), and the anti-goal of section 2 ("a change that leaves no history entry") and this milestone's goal ("kept in history") outrank it. A move writes one `field_changed` row per moved issue with `field_key 'rank'`, `old_value`/`new_value` the keys as JSON strings, `old_display` null and `new_display` the frozen readable place (`after FLT-512`, `before FLT-530`, `top of Sprint 15`, `bottom of the backlog`; a block's second and later issues read `after <the issue before it in the block>`). **`version` and `updated_at` do not change** (section 7's purpose holds: a reorder never conflicts with someone's open edit, and the `updated` order of `search_issues` is not flooded by planning). Section 7's sentence is amended in Task 17. **Owner question:** keep the order in history (default), or follow section 7 and write no rank rows (sprint changes stay in history either way: section 8 names sprint displays).
7. **A move that changes nothing writes nothing.** When the rows strictly between `low` and `high` are exactly the moved issues in the order sent, their ranks are kept and no rank row is written; a sprint that is already the issue's writes no sprint row. A move of nothing answers 200 with where the issues are. So `move_issues_to_sprint` is safe to repeat (`idempotentHint: true`).
8. **Rebalance at 64 characters.** Inserting again and again into one gap grows a key by about one character per 5.8 moves (facts 4.1, measured with the installed library). When a move would write a key longer than `RANK_REBALANCE_LENGTH` (64), the same transaction first places the issues and then rewrites every rank of the project in the current order with `generateNKeysBetween(null, null, count)`: the relative order is unchanged, so the rebalance writes no history and changes no `version`; the moved issues' history rows carry their keys after the rebalance. `ponytail:` the whole project in one statement, O(n) rows; a window around the long keys if it is ever measured slow. Two known ceilings: the other issues' last recorded rank values no longer exist after a rebalance, so a later "revert my last changes" must restore a place (the `new_display` words or the neighbours), never a stored key; and a list cursor `(done, rank)` taken before a rebalance may skip or repeat rows on its next page (about once per 370 moves into one gap; the web reloads every list after its own moves anyway).
9. **New issues still go to the end of the whole order** (section 7). The backlog's quick-add therefore lands at the bottom of the backlog. No `position` on create in this part.
10. **The sprint table.** `sprint (id uuidv7, project_id, number, name 1 to 60, goal 0 to 200, start_date date, end_date date (the last day, inclusive), ended_at timestamptz, created_at, created_by, version)`, `unique (project_id, number)`, `unique (project_id, id)` (the target of the issue's composite key), `check (end_date >= start_date and end_date - start_date < 28)` (one to 28 days; the web offers 1 to 4 weeks). The number is `max(number) + 1` over the project's sprints, read under the project lock (no counter column: every sprint create takes that lock). The application role may insert only the columns a person chooses (not `id`, `created_at`, `ended_at`, `version`), may update only `name`, `goal`, `start_date`, `end_date`, `ended_at`, `version`, and may not delete or truncate (history points to sprints: section 7). A trigger keeps an ended sprint ended and its dates fixed (as `api_token_stays_revoked` does for tokens). No hard delete and no cancel in this part.
11. **Membership is `issue.sprint_id`.** `foreign key (project_id, sprint_id) references sprint (project_id, id)`, so an issue can never hold a sprint of another project (as with type and status). One sprint at a time; past membership is read from history. An issue whose sprint has ended keeps `sprint_id` (done issues stay in the sprint they were done in; a reopened one shows in the backlog by decision 17). Index `issue_sprint_list (project_id, sprint_id, (resolved_at is not null), rank) where deleted_at is null`: a sprint's list in the same order as the issue list.
12. **Days and "today".** Sprint days are `date`; "today" is the organisation's date: `(now() at time zone <zone>)::date`, one SQL expression (`today` in `sprint-settle.ts`), where `<zone>` is `organisation.settings->>'timeZone'` when PostgreSQL knows it (`pg_timezone_names`) and `'UTC'` otherwise, so a zone written badly never turns every sprint read into a 500. Nothing writes `settings.timeZone` yet (milestone 7's organisation settings may: it must validate the zone with `Intl` on write; the controller passes this on in Task 0), so part A runs on UTC. Dates cross the API boundary as `YYYY-MM-DD` text: selected with `::text` (node-postgres would turn a `date` into a `Date` at local midnight) and written with `::date`. Working days for the sprint meter are Monday to Friday, fixed. `ponytail:` one zone per organisation and a fixed working week; a project zone and a working-days setting when a team asks. Not run: the zone expression is pinned by Task 4 `uses the organisation's time zone for today`.
13. **Planning a sprint.** The first open sprint asks a start date (today or later; the web proposes the next Monday, or today on a Monday) and a length in weeks (1 to 4, default 2). Every later one starts the day after the last open sprint ends and takes its length unless weeks are given: the chain has no gap and no overlap by construction (Task 4 pins it). At most `OPEN_SPRINTS_CAP` (10) sprints are open (not ended) at once: 422 `too_many_sprints`. The default name is `Sprint <number>`. A first day more than 365 days after today is 422 `startDate: 'too_big'` (and so is a moved start: no date reaches the year 10000, where `addDays` would write a day PostgreSQL refuses). A sprint name that is, trimmed and in any case, `current`, `next` or `backlog` is 422 `name: 'reserved'` (these are the MCP words, decision 26). Sprint numbers in bodies and queries are at most 999 999 999 (the path's nine digits), so a larger one is a 400/422, never an integer overflow.
14. **Changing a sprint.** `name`, `goal` and `endDate` of any open sprint; `startDate` only of a planned sprint that has no earlier open sprint (the first of the chain). A new end date (or a moved start, which moves the whole sprint) shifts every later open sprint by the same number of days, so the chain stays whole; the end may not be before the start or before today, and a sprint lasts at most 28 days (422 `validation_failed` with `endDate: 'too_small' | 'too_big'`, `startDate: 'too_small' | 'too_big' | 'started' | 'chained'`). The audit row says how many other sprints moved with it (`shifted`, decision 21), so no date changes without a record. `version` guards concurrent edits (409 `version_conflict`). An ended sprint answers 409 `sprint_ended`.
15. **No button to begin a sprint; "End sprint now" exists.** A sprint is active while `start_date <= today <= end_date` and it has not ended; planned before. Section 11's rule holds: no word "Start" anywhere on a sprint, and no control that begins one ("Begins on …" only describes the day: decision 34). The milestone's "complete" is the early end ("the goal is met"): `POST /projects/:key/sprints/:number/end` ends the active sprint today, moves its unfinished issues on (decision 16) and moves every planned sprint earlier by the days saved, so the next one begins today and the chain stays whole. It is not a mirror of the forbidden start button: a sprint still ends by itself on its last day. Only the active sprint can end early (409 `sprint_not_active`).
16. **Unfinished issues at the end.** Unfinished means `resolved_at is null` (M3's invariant: set exactly in the done category; never a status name). When a sprint ends, its unfinished live issues move to the first open sprint that has not ended by today (the running or next planned one), or **to the backlog when there is none**; their rank does not change; done issues stay. The settle step creates no sprint. One history row per moved issue, from the sprint it was in to where it lands, however many sprints ended since the last read. When an open issue already sits in an ended sprint (the backlog, decision 18) and is placed into a sprint, its `sprint` row keeps the ended sprint's id as `old_value` but `old_display` null ("from the backlog"): value and display disagree on purpose, because the display says where the issue was shown. **Owner question:** when no sprint follows, create the next one with the same length and move the issues there (Linear's rule), or leave them in the backlog (default: no row the team did not plan, no history per issue per idle fortnight).
17. **Settle on read and write.** No job runner is installed (pg-boss arrives with realtime). `settleSprints(projectId)` runs at the start of every sprint read (`GET /projects/:key/sprints`, the issue list with a `sprint` filter, `get_project_schema`, `search_issues` with `sprint`) and inside every planning command. It first checks without a lock whether a sprint is due (`ended_at is null and end_date < today`) and opens a transaction with the project lock only then, so an ordinary read stays a read; under the lock it ends every due sprint (idempotent: guarded by `ended_at`). Its history rows are the system's (`actor_kind 'system'`, `actor_id null`, `via 'automation'`, no credential, one fresh `request_id` per settle, `meta { sprintEnded: <number> }`), never the reader's: so a Viewer's GET or a read token's `readOnlyHint` tool can cause this write, which is the system's and needs no right of the reader beyond reading the project. Its `audit_log` entry `sprint_ended` has actor kind `system`, `via 'automation'`, and null ip, user agent and client name (the reader's request is not recorded on the system's entry; `AuditEntry.origin.via` widens to `Via | 'automation'`, which `audit_log`'s check already accepts). Once M7 is in the tree, nothing is settled in an archived project (decision 37). `occurred_at` is the settle's time, not midnight (the trigger stamps `now()`); the sprint's `end_date` says when it ended. `ponytail:` settle on read; a pg-boss cron at the day boundary when jobs arrive.
18. **The backlog is a filter of the one order.** Backlog = live issues of the project with `resolved_at is null` and (`sprint_id is null` or their sprint has ended), in rank order. A sprint's list = live issues with that `sprint_id`, done ones included, in the issue list's order (open first, each group by rank: done issues sit at the sprint's foot). Both are `IssueService.search` with a new `sprint` filter (`'backlog'` or a sprint number) on `GET /projects/:key/issues?sprint=…`, paged by the existing cursor (50 by default, 100 at most). The backlog walks `issue_project_list` (open issues by rank) and filters the sprint; a sprint's list walks `issue_sprint_list`.
19. **Version.** Neither a rank nor a sprint change bumps the issue's `version` or `updated_at` (decision 6); the planning command works on current state under the project lock, so it needs no version.
20. **Rights.** Moving issues (rank or sprint) is issue work: it needs `update` on each moved issue (Member and above; a refusal is recorded once per request as `issue_updated` denied with the first refused issue's key). Creating, changing and ending a sprint needs a new action **`plan` on `Project`**, granted wherever `update` on the project's issues is granted (Owner, Admin, project Admin and Member, organisation Member on organisation projects; never a Viewer), **not** kept for any token (`TOKEN_KEEPS` unchanged: no MCP tool creates, changes or ends a sprint, so a token's `plan` would be a dead right that goes live the day tokens reach `/api/v1`; a token moves issues with `update`), and added to the access matrix as `project plan` (true for a session that may write, false for every token). `visibleProjectIds` and `readersOf` do not change. **Departure** from Jira (project administrators only), following section 9 ("Member: … plan sprints").
21. **Audit for sprint rows.** A sprint is not an issue, so its own changes go to `audit_log`: `sprint_created { projectId, number }`, `sprint_changed { projectId, number, fields, shifted }` (the names of the fields that changed, never their values; `shifted` is how many later open sprints moved by the same days, 0 when none), `sprint_ended { projectId, number, early, moved, shifted }` (`moved` is how many issues moved on, `shifted` how many planned sprints an early end moved earlier: both bounded by the project's ten open sprints or one sprint's issues, and never shown in the web), target type `sprint` (new in the type; free text in the table). A refusal is recorded as the same action with `outcome: 'denied'` and target the project (`number` when the route names one). No names or goal text in `details`.
22. **Epics.** The spec places no epic rule in this part, so an epic is an issue like any other: it has a place in the order, shows in the backlog and may be moved into a sprint. The epic panel, the parent field and an "Epic" chip on rows are part B.
23. **Routes** (all under `/api/v1`, all starting with `readableProject`): `GET /projects/:key/sprints` (`SprintList`), `POST /projects/:key/sprints` (201, `SprintList`), `PATCH /projects/:key/sprints/:number` (`SprintList`), `POST /projects/:key/sprints/:number/end` (200, `SprintList`), `POST /projects/:key/order` (200, `PlacedIssues`), and the `sprint` filter on `GET /projects/:key/issues`. Sprints are named by their number, never their id, so a hidden project answers like a missing one before anything else is looked up. Every sprint write answers the project's sprints as they are now, which is what the web redraws.
24. **Contracts.** `Issue` gains `sprint: { number, name } | null` (the open sprint it is in; an ended one reads as null, and so does one whose last day has passed but which no read has settled yet: `load()` joins only a sprint with `ended_at is null and end_date >= today`, so an issue page never offers a sprint that a move would refuse), declared `z.optional(z.nullable(…))` **only** so that the web's existing fixtures (`issues/testing.ts`) keep compiling while the two groups run apart; the API always sends it (Task 7 asserts it) and Task 15 makes the web read it. `IssueListItem` does not change. `historyChangeSchema` does not change (`field_changed` with fields `rank` and `sprint`). `getProjectSchemaOutput` gains `sprints`; `ProjectDetail` does not (the web fixtures stay valid).
25. **The size tally.** Per open sprint, how many of its live issues have each size and how many have none (`{ XS, S, M, L, XL, none }`): counts bounded by one sprint, never a sum, never points (sections 5, 18). The web shows it on planned sprints (section 11: "the next sprint shows a tally of sizes"), not on the active one and not on the backlog, which shows no count at all.
26. **MCP.** No new read tool: the six read tools and `e2e/flows/connect.spec.ts`'s exact list stay. `get_project_schema` adds the open sprints (number, name, goal, dates, state), `search_issues` takes `sprint` (`current`, `next`, `backlog` or a sprint's name, in any case; it needs `project`), and `get_issue` shows the issue's sprint. One write tool, `move_issues_to_sprint` (section 10's phase 2 list): `keys` (1 to 50), `sprint` (`current`, `next`, `backlog` or a name), and optionally `position` (`top`, `bottom`), `before` or `after` (a key); it is how an assistant reorders too (`sprint: 'backlog'` with a place), so there is no separate reorder tool (section 10 lists none). Creating or ending sprints over MCP is not in this part (an assistant "plans a sprint" by filling it). The product's tools count 10 of about 20. A name that matches two open sprints answers a tool error naming both (never the first match), and the three words cannot be sprint names (decision 13). `get_issue` says `Sprint: backlog` for an open issue in no open sprint and `Sprint: none` for a done one (decision 38).
27. **Web data.** No TanStack Query yet: section 6 adds it "with the board in phase 2", which is part B; the backlog is one page with one page-provided `BacklogStore` of signals, like `IssueListStore`. Moves are applied at once and rolled back on a refusal, after which every list loads again; another person's moves are seen on the next load (no realtime until part B's server-sent events; the page says nothing about it).
28. **Where the web parts live.** In the `issues/` feature (`issues/backlog-*.ts`, `issues/sprint-*.ts`, `issues/placement.ts`), because the backlog rows reuse wave C's issue parts and the boundary test refuses a feature that imports another feature. New `ui/` parts: the atoms `app-sprint-meter` and `app-size-tally` (design system 5.1 "Later atoms: … sprint meter"), `ui/atoms/reorder-motion.ts` (the 4.2 "reorder" pattern as one function), and the molecule `app-quick-add`, extracted from the issue list now that the backlog is its second user (wave C left it in the page while it had one). **The backlog row reuses wave C's `IssueRow`** (wave A constraint: atomic, reused parts): `IssueRow` gains a projected leading cell (`<ng-content select="[issueRowLead]" />` in a `lead` grid area that is empty when nothing is projected) and an input `showStatus = input(true)`; `app-backlog-row` is only the handle and its Move to menu projected into that cell, the drag wiring and the keyboard steps around one `app-issue-row [showStatus]="false"`. A later row change (a 390 rule, part B's epic chip) lands once and shows in both lists. Not run, and not checked on code: `issue-row.ts` is not on `main` at `feab6b8` nor in the wave C working tree yet, so the slot and `showStatus` rest on wave C's plan (`display: contents` on the list's named grid areas); if the landed `IssueRow` cannot take a lead cell, extract its cells into one part both rows use instead, and say so in Task 13's report.
29. **Drag, and who builds the reorderable list.** The backlog drags across connected lists (the backlog and each sprint) with `CdkDropList`/`CdkDrag` directly in its organisms, which the single-list `app-reorder-list` of design system 5.5 does not cover; this plan does **not** build `app-reorder-list` (milestone 7's settings, B5, does). What both need, the reorder motion, lives in `ui/atoms/reorder-motion.ts`: whichever of the two lands first builds it to Task 11's contract and the other reuses it (decision 39: M7's plan does not name the file yet, so Task 0 hands the controller of M7 that change). The transition runs with the view-transition type `reorder`, and `motion.css`'s page rules for `::view-transition-old(root)`/`::view-transition-new(root)` are scoped to page transitions (`html:not(:active-view-transition-type(reorder))`), so a reorder slides the moved rows and never fades the whole page. A drop does not use it: CDK already animates the drop, and two motions for one gesture would be one too many; Alt+Arrow and Move to do.
30. **Keyboard.** Every drag has two other ways (section 11): Alt+ArrowUp and Alt+ArrowDown on a focused row move it one place within its list, and the row's handle is a button that opens a "Move to" menu (`appMenuPanel`/`appMenuItem`): "Move up", "Move down" (one place, as Alt+Arrow: the words of design system 5.5 and of M7's list, so touch, switch and voice users reach every place a drag can), "To the top", "To the bottom", then every other list (each open sprint, and "Backlog"); each item only where it moves the row. A move into a sprint from the menu lands at its bottom, a move into the backlog at its top (the next thing to plan). Every move is announced politely ("Moved FLT-531 above FLT-530.", "Moved FLT-531 to Sprint 15."); Alt+Arrow at a list's end sends nothing and says "FLT-531 is already at the top." (or "at the bottom"). The link and the handle carry `aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"`, and the backlog card's lead has a visually hidden second sentence "Move an issue with Alt and the arrow keys, or with its Move to button.". **Focus** after a move stays on the moved row: on its link after Alt+Arrow, on its handle in its new list after Move to (CDK menu's return target is replaced by `focusRow(key, 'handle')` once the lists are redrawn); after a rollback and reload, on the moved row if it is still shown, else on the heading of the list it was in. No visible "Move up"/"Move down" buttons on the row (no room; M7's settings list, with few rows, shows them: decision 39). **Done rows** in a sprint's list (its foot, decision 18) have no handle and no steps and are no drop position (`cdkDropListSortPredicate` keeps drops above them); placement works on the open part of a sprint's list only (decision 38).
31. **Narrow.** Below the `split` breakpoint (900 px) the panes stack in DOM order (backlog, then sprints), drag is off (`cdkDropListDisabled`: it fights scrolling on touch) and the Move to menu is the way to move. No horizontal scroll at 390 px.
32. **Layout.** `app-page width="full"`; the page heading "Backlog" in the Gen 2 heading unless Task 1 rules the compact 34/34 (design system 2.6); quick-add at the header's end; a two-column grid with the component token `--sprint-pane` (default `clamp(360px, 38%, 620px)`, Task 1 confirms) for the right pane. The left pane's lead says "Your order: what is on top is worked on next." (never "Ordered by priority": section 5). The mockup's Assignee, Type and Release filters, "blocked by", "via Desk", the beacon glyph and "Open board" are not built here (filters and the board are part B, the rest later phases). **Departure** from `backlog-light.png`, which draws the active sprint as a header with "Open board" and no rows (its rows live on the board): until part B's board exists, the active sprint card shows its rows, because the backlog is the only place they can be seen and moved; part B folds them when "Open board" arrives. Frame 1 draws a long active sprint so the cost is seen. Headings: the backlog pane and the sprint pane each have an `h2` ("Backlog", "Sprints"), each sprint card's name is an `h3`, every list is named by its heading (`aria-labelledby`), and the backlog card starts with a "Skip to sprints" link (visible on focus) so a keyboard or phone user does not pass every backlog row to reach a sprint. The handle is at least 24 × 24 px.
33. **Project navigation.** The top bar shows the project's pages when a project is open (`/projects/:key`, its backlog and members, and `/issues/:key`): "Issues" and "Backlog" (Board arrives with part B), the current one marked `aria-current="page"`, in a `nav` named "Project".
34. **Words** (each wrapped for translation; "Start" is never used for a sprint, spec section 11: the dialog's fields are "First day" and "Last day", and every sentence says "Begins"): empty backlog "Nothing waiting. Add an issue above." (for a Viewer wave C's pattern: "Nothing waiting. Ask a project Admin or Member to add the first issue."); ten open sprints, in place of "Plan next sprint", the quiet line "Ten sprints are planned. Plan more when one ends."; an early end the server refuses as `sprint_not_active` "This sprint is no longer running. The sprints were loaded again."; the quick-add's "Added FLT-122." is a link to the issue (the new issue sits at the end of the order and may be on a page not loaded); no sprint "No sprint planned" with "Plan a sprint to choose what the team works on next." and the action "Plan a sprint"; the next one "Plan next sprint"; an empty sprint "Drop issues here, or use Move to on an issue."; active sprint "active", "N working days left", "Last day" (one unit, working days, in the text and the meter's name); planned sprint "Begins when Sprint 14 ends on Thu 26 Nov" or "Begins on Mon 30 Nov"; after a sprint ended (for seven days) "Sprint 14 ended on Thu 26 Nov."; the confirm "End Sprint 14 now?" with "Unfinished issues move to Sprint 15, and Sprint 15 begins today." or "Unfinished issues go back to the backlog.", action "End sprint"; refusals "The backlog changed meanwhile. It was loaded again.", "You can no longer plan in this project.", "Your change was not saved. Try again."; activity "moved this to Sprint 15", "moved this from Sprint 14 to Sprint 15", "moved this from Sprint 14 to the backlog", "moved this in the order, after FLT-512"; a system entry is drawn with the wilco mark and named "wilco", its channel "automation".
35. **The issue page.** Wave C's Details rail gains a Sprint row after Size: an `app-select look="property"` of "Backlog" and the open sprints ("Sprint 14 · active", "Sprint 15"), plain text for a Viewer and for a done issue (decision 38), whose empty value is "None" (an open issue's empty value is "Backlog", which is where it shows); choosing one sends `POST /projects/:key/order { keys: [key], sprint }` (no place: the order is kept) and reads the issue again. The activity shows the two new fields and the system's entries (decision 34).
36. **Not in this plan:** boards (Scrum and Kanban), the board's filters and "since your last visit", the history strip, the sprint goal risk line, WIP limits, releases, the epic panel and parent field, filters on the backlog (the M6 filter parts are ready for them; part B decides with the board), realtime, creating or ending sprints over MCP, "revert my last changes" (section 16 leaves it unplaced: the history this plan writes is what it would read).
37. **Archived and private under the lock.** `lockProject(trx, projectId)` selects `id`, `visibility` and, once M7's migration is in the tree, `archived_at`, `for no key update`. Right after it and `stillActive`, every planning command (and `place`, and the settle) re-asks the ability with that row: a caller who can no longer read the project gets `project_not_found` (404, unrecorded: enumeration rule), one who lost the right gets a plain 403 (unrecorded, as `stillActive` answers a lost role). `IssueService.create` uses the same `lockProject` (it has its own inline lock today), so moves and creates serialise through one function and create gains the same re-check. With M7 in the tree, an archived project refuses `place`, `createSprint`, `changeSprint` and `endSprint` with M7's 409 `project_archived` (after the ability, so a Viewer's refusal is still recorded first, as M7 orders it), and `settleSprints`'s probe joins `project` with `archived_at is null`, so nothing is settled in it. If M7 lands after group A, the controller applies these two lines at the merge and adds Task 9's archived case then (Task 18 lists it).
38. **Done issues keep their sprint.** A done issue (`resolved_at` set) stays in the sprint it was done in, like the end of a sprint leaves it: `place` refuses to change its sprint (422 `fields: { keys: 'done' }`), whether the target is another sprint or the backlog; it may still be reordered within its list by the API (no screen offers it). The web gives a done row in a sprint no handle, no steps and no drop position, and the Details rail shows its Sprint row as plain text. **Owner question:** may a done issue be moved between sprints (Jira allows it for a closed sprint's report)? Default: no, so the backlog never shows an issue nowhere and an ended sprint keeps what it finished.
39. **One keyboard and motion vocabulary with M7.** Both lists say "Move up"/"Move down" for one place and announce the result; both run `withReorderMotion` (decision 29). The backlog puts them in the Move to menu with Alt+Arrow as the fast path (rows are dense); M7's settings list keeps them as visible buttons (few rows). Task 0 hands M7's controller one line: `app-reorder-list` uses `withReorderMotion` from `ui/atoms/reorder-motion.ts` instead of its own inline `startViewTransition`.
40. **The activity folds order moves.** Consecutive `rank` entries by the same person within ten minutes, with nothing else in between, are shown as one line with the last place ("moved this in the order, to the top of the backlog"); every row stays in history and in `get_issue_history`. Display only: it holds whatever the owner answers to decision 6.
41. **Each issue once per request.** `placeIssuesSchema` and `moveIssuesToSprintInput` both refuse a repeated key after normalising its case, and `place()` refuses repeated numbers itself (422 `fields: { keys: 'repeated' }`), because it is the one write path and a caller may skip a contract. One issue never gets two rank or sprint rows from one request.

## File Structure

```
packages/contracts/src/
  sprints.ts (+ sprints.spec.ts)                 sprint, list, create, change, place, placed, size tally, isoDate, caps
  issues.ts                                      (changed) sprintRefSchema, Issue.sprint (optional, decision 24)
  mcp.ts (+ mcp.spec.ts)                         (changed) issueListQuery.sprint, searchIssuesInput.sprint, moveIssuesToSprint input/output, getProjectSchemaOutput.sprints
  index.ts                                       (changed) exports
apps/api/
  src/db/migrations/0007_order_and_sprints.ts    sprint table and grants, the frozen-sprint trigger, issue.sprint_id, issue_sprint_list, the deferrable rank constraint
  src/db/migrations/index.ts                     (changed)
  src/db/db.types.ts                             (regenerated) sprint, issue.sprint_id
  src/db/role-guard.ts                           (changed) no DELETE on the tables history points to
  src/access/ability.ts                          (changed) 'plan' on Project (TOKEN_KEEPS unchanged: decision 20)
  src/access/ability-matrix.spec.ts              (changed) the 'project plan' check
  src/audit/audit-log.service.ts (+ .spec.ts)    (changed) sprint_created, sprint_changed, sprint_ended, target 'sprint'
  src/issues/sprint-settle.ts (+ .spec.ts)       today, day arithmetic, lockProject, sprintList, inBacklog, carryOver, settleIn, settleSprints
  src/issues/history-rows.ts                     json, actorColumns (moved from issue.service.ts), systemColumns
  src/issues/planning.service.ts                 place, sprints, createSprint, changeSprint, endSprint, rebalance
  src/issues/planning.controller.ts              the five planning routes
  src/issues/issue.service.ts                    (changed) json and actorColumns from history-rows.ts; load() reads the sprint; search() takes sprint and settles
  src/issues/issues.controller.ts                (changed) the sprint query key
  src/mcp/tools.ts, text.ts (+ specs)            (changed) schema with sprints, search with sprint, move_issues_to_sprint, change words for rank and sprint
  src/mcp/mcp.handler.ts                         (changed) PlanningService in the tool context
  src/app.module.ts                              (changed) PlanningService, PlanningController
  src/issues/write-path.spec.ts                  (changed) SPRINT_WRITES: only planning.service.ts and sprint-settle.ts write sprint
  test/mcp-eras.e2e-spec.ts                      (changed, Task 8) ten tools for a write token, move_issues_to_sprint in WRITE_TOOLS
  test/support/access-matrix.ts                  (changed) 'project plan'
  test/support/fleet.ts                          (changed) place, planSprint, pastSprint (a sprint with chosen dates, inserted as the migration role: nothing in the product makes one in the past)
  test/sprints-schema.e2e-spec.ts                Task 3
  test/role-guard.e2e-spec.ts                    (changed) the six tables
  test/sprints.e2e-spec.ts                       Task 4
  test/issues-order.e2e-spec.ts                  Task 5
  test/sprint-end.e2e-spec.ts                    Task 6
  test/backlog-read.e2e-spec.ts                  Task 7
  test/mcp-planning.e2e-spec.ts                  Task 8 (+ changes to mcp-read, mcp-security)
  test/planning-races.e2e-spec.ts, planning-leaks.e2e-spec.ts   Task 9
apps/web/src/app/
  ui/atoms/sprint-meter.ts (+ .spec.ts)          app-sprint-meter, workingDays
  ui/atoms/size-tally.ts (+ .spec.ts)            app-size-tally
  ui/atoms/reorder-motion.ts (+ .spec.ts)        withReorderMotion, reordering (decision 29)
  ui/molecules/quick-add.ts (+ .spec.ts)         app-quick-add, now with two users (the issue list and the backlog)
  issues/placement.ts (+ .spec.ts)               placeForDrop, placeForStep, applyPlace, menuMoves (pure)
  issues/backlog.store.ts (+ .spec.ts)           BacklogStore
  issues/backlog-messages.ts                     outcome to sentence
  issues/backlog-page.ts, .html (+ .spec.ts)     the container: route key, store, states, quick-add, toasts, announcements
  issues/backlog-list.ts (+ .spec.ts)            one drop list of rows (backlog or a sprint's), drag, Alt+Arrow
  issues/backlog-row.ts (+ .spec.ts)             one row: the handle and its Move to menu projected into wave C's app-issue-row (decision 28)
  issues/issue-row.ts (+ .spec.ts)               (changed, wave C's) the projected lead cell and showStatus
  styles/motion.css                              (changed) the page transition's root rules scoped away from the `reorder` type
  issues/sprint-card.ts (+ .spec.ts)             a sprint's header (meter, days left, goal, tally, begins line, More menu) around a backlog-list
  issues/sprint-dialog.ts (+ .spec.ts)           plan and edit a sprint (CDK Dialog)
  issues/details-rail.ts, .html (+ .spec.ts)     (changed, wave C's) the Sprint row
  issues/issue.store.ts (+ .spec.ts)             (changed) sprints for the rail, plan(number | null)
  issues/activity-list.ts, .html (+ .spec.ts)    (changed) rank, sprint, the system's entries
  issues/testing.ts                              (changed) SPRINTS fixture, fleetIssue({ sprint })
  shell/top-bar.ts, .html (+ .spec.ts)           (changed) the project nav
  issues/issue-list-page.ts, .html               (changed) its quick-add becomes app-quick-add, behaviour unchanged
  app.routes.ts (+ app.config.spec.ts)           (changed) /projects/:key/backlog
  styleguide/…                                   (Task 16) a Planning section
e2e/flows/backlog.spec.ts                        Task 16
scripts/tokens.test.mjs                          (changed) new contrast pairs and component tokens if any
docs/design/beacon/backlog-c-*, sprint-*         (controller, Task 1)
docs/design/design-system.md, docs/superpowers/specs/2026-11-19-wilco-design.md, README.md   (Task 17)
```

### Queries, their indexes and their leakage tests

| Query | Index it reads | Leakage test |
|---|---|---|
| backlog page (`search` with `sprint: 'backlog'`) | `issue_project_list (project_id, (resolved_at is not null), rank) where deleted_at is null`: the open half in rank order, the sprint test per row (an `exists` on `sprint` by primary key) | Task 9 hidden project, token limited elsewhere |
| a sprint's list (`search` with a number) | `issue_sprint_list (project_id, sprint_id, (resolved_at is not null), rank) where deleted_at is null` | Task 9 |
| sprint list with tallies (`sprintList`) | `sprint` unique `(project_id, number)` for the open ones (few rows); the tally joins `issue_sprint_list` per sprint | Task 9 |
| due sprints (`settleSprints`, unlocked probe) | `sprint` by project: a project has tens of sprints; `ponytail:` add `sprint (project_id) where ended_at is null` if a project ever has thousands | Task 9 (`settles nothing for a hidden project`) |
| move: anchor and neighbours | `issue_rank_unique (project_id, rank)` (the deferrable constraint's index): one index probe each side | Task 9 (anchor in a hidden project answers `unknown`) |
| rebalance | `issue_rank_unique`, the whole project once | Task 5 |
| `Issue.sprint` in `load()` | `sprint` primary key | Task 9 (`get_issue` of a hidden issue) |

## Mockups

Drawn by the controller in Task 1 (a separate workflow, as for waves C and M6), in the Beacon style of the Gen 2 mockups (`projects-*`, `connect-*`, `people-*`, `issue-c-*`, `issue-list-c-*`), with the values of `apps/web/src/styles/tokens.css`, each HTML a stack of captioned frames on the tinted sheet, each with its PNG at 1280 px wide; 390 PNGs are the same HTML at a 390 px viewport. The existing `backlog-*` and `board-*` files are not changed: they remain the long-term picture. Invented data only (Fleet `FLT`, Harbour `HRB`, Anna K., Piotr, Jan S., Tom R.; the software template's types, statuses, priorities and sizes; sprints "Sprint 14" active 16 to 26 Nov 2026 and "Sprint 15" planned 27 Nov to 10 Dec). No counts except the size tally; no "Ordered by priority"; no filters, Release, blocked, via Desk, beacon glyph or "Open board" (decision 32).

Files the plan expects: `backlog-c-light.html`, `backlog-c-dark.html` (+ `.png`), `backlog-c-390-light.png`, `backlog-c-390-dark.png`, `sprint-light.html`, `sprint-dark.html` (+ `.png`), `sprint-390-light.png`. No sprint screen says "Start" (spec section 11): the fields are "First day" and "Last day", sentences say "Begins".

`backlog-c-*` frames (the page; `backlog-light.png` as the reference for the panes and rows, `issue-list-c-*` for the Gen 2 row vocabulary):
1. **The page at 1280** with an active and a planned sprint: top bar with the project nav ("Issues", "Backlog" current, decision 33); the heading "Backlog" (Gen 2 44/44, or compact 34/34: the controller rules and names the token); quick-add at the header's end ("Add an issue, press Enter", the line pill of `backlog-light.png` and wave C, not orange: the today bar and the insertion line are the screen's orange); the pane headings `h2` "Backlog" and "Sprints" and the "Skip to sprints" link shown focused (decision 32); an active sprint long enough to push the planned one below the fold (the departure of decision 32); the left card with its lead "Your order: what is on top is worked on next." and rows of 44 px (the handle shown on hover and focus, type icon 14, key `sm` with the prefix quiet, title 14/500 ellipsized, priority glyph for High and Highest only, size chip, face 22 or the empty face), inset dividers, "Show more" inside the card foot with no number; the right pane (`--sprint-pane`) with the active sprint card (name 16/22 600, the word "active", the sprint meter with today's bar in orange, "4 working days left", the goal 13/18 `--text2`, its rows with a done one at the foot (status glyph and struck title or `--text3`: the controller rules), and a More button) and the planned sprint card (name, "Fri 27 Nov to Thu 10 Dec", goal with Edit, rows, the foot with the size tally and "Begins when Sprint 14 ends on Thu 26 Nov"), and "Plan next sprint" as a quiet line button under the cards.
2. **No sprint yet**: the right pane's empty state "No sprint planned", its lead and "Plan a sprint" (ink).
3. **Empty backlog** with sprints: "Nothing waiting. Add an issue above." whole; and a new project (empty backlog, no sprint).
4. **Loading** (skeleton rows of the row grid in both panes, `role="status"` text "Loading the backlog…" visually hidden, after `--delay-busy`), **failed** ("The backlog could not be loaded." and Try again), **missing** ("Project not found" and "All projects").
5. **Row states**: idle, hover (handle visible, `--canvas` veil), keyboard focus (the inset ring; handle visible), a 160-character title, the 10-character key `LOGISTICS1-1234`, an epic, every priority, size and assignee empty, Polish and German words, a row just moved (no spinner).
6. **Drag in progress**: the lifted row (its shadow token named), the dashed slot in the backlog, the orange insertion line between two rows of a sprint, an empty sprint highlighted as a drop target, and the caption of the polite announcement on drop.
7. **Keyboard**: a row focused after Alt+ArrowUp with the caption "Moved FLT-531 above FLT-530."; the caption "FLT-531 is already at the top." at a list's end; the Move to menu open on the handle ("Move up", "Move down", "To the top", "To the bottom", a separator, "Sprint 14 · active", "Sprint 15", the current list left out), also for a row in a sprint ("Backlog" offered); a done row at a sprint's foot with no handle; the focus on the moved row's handle in its new list after Move to.
7a. **A refused move**: the toast "The backlog changed meanwhile. It was loaded again." over the reloaded lists, focus on the moved row; and "Ten sprints are planned. Plan more when one ends." in place of "Plan next sprint".
8. **At 1024**: the panes narrower, every row's title still readable.
9. **Read-only** for a Viewer: no quick-add, no handles, no Move to, no Plan, Edit or More.
10. **390** (`backlog-c-390-*.png`): the top bar with the project nav, the heading, quick-add full width under it, the backlog card (type, key, title on up to two lines, face; priority and size dropped or moved: the controller rules), then the sprint cards stacked with a meter that fits the width; the handle stays as the Move to button; no horizontal scroll.

`sprint-*` frames (the sprint parts and dialogs, at the right pane's width and full width):
1. **The active sprint header**: first day, mid-sprint, last day ("Last day"), today on a weekend (no orange bar, the days left still said), one-week and four-week meters, a 60-character name, a 200-character goal wrapping, no goal.
2. **A planned sprint card**: dates, goal with Edit, the tally in every shape (all sizes, only "No size 7", sizes with zeros left out), an empty sprint ("Drop issues here, or use Move to on an issue.", no tally), "Begins when Sprint 14 ends on Thu 26 Nov" and, with no active sprint, "Begins on Mon 30 Nov".
3. **Plan a sprint** (the first): a dialog (`dialog.css`, 500 px) with Name (placeholder "Sprint 1", optional), First day (native date field, the next Monday proposed), Length (select "1 week" to "4 weeks", "2 weeks" chosen), Goal (optional, a text area, 200 characters), "Plan sprint" (ink) and "Cancel" (line); the error "Choose today or a later day." on First day; busy (the action disabled, so a double click plans one sprint).
4. **Plan next sprint** (chained): "Begins on Fri 27 Nov, the day after Sprint 14 ends." as text instead of the First day field, the length of the last one chosen.
5. **Edit sprint**: Name, Goal, Last day (and First day only for the first planned sprint), the note "Later sprints move by the same number of days.", the errors "A sprint lasts at most four weeks." and "The last day cannot be before the first day or in the past.", and the conflict line "This sprint changed while you were editing. Your change was not saved." (the dialog stays open with what was typed).
6. **End sprint now**: the More menu of the active card ("Edit sprint", "End sprint now"), the confirm in both variants (a next sprint exists; none), the action busy.
7. **After a sprint ended**: the quiet notice "Sprint 14 ended on Thu 26 Nov." above the cards, and a reopened issue back in the backlog.
8. **The issue page's additions** (in wave C's `issue-c-rail-*` vocabulary): the Details rail's Sprint row idle ("Sprint 15"), "Backlog" as the empty value of an open issue, "None" as plain text for a done issue (decision 38), open (options "Backlog", "Sprint 14 · active", "Sprint 15", the check on the chosen one), read-only, and at 390; the activity with "Anna K. moved this from the backlog to Sprint 15 · web", "Anna K. moved this in the order, after FLT-512 · over MCP", eight Alt+ArrowUp moves folded into one line "Anna K. moved this in the order, to the top of the backlog" (decision 40) and the system's "wilco moved this from Sprint 14 to Sprint 15 · automation" with the wilco mark as its face.
9. **Dark** parity of every frame, and the three dialogs at 390 (`sprint-390-light.png`).

Edge cases every file draws: a 160-character title, a 60-character sprint name, a 10-character project key, Polish and German words wrapping, 390 px without horizontal scroll, light and dark parity, reduced motion (no lift animation, the slot still shown), no counts beyond the tally.

---

## Tasks

The API is built from the bottom up: each task consumes only what the tasks before it produced. In the API listings `Person` is `{ cookie: string; userId: string }`, `client(app, who)` sends requests under `/api/v1` with that person's cookie, and `startFleet()` gives a fresh database, Anna K. (Owner), Piotr (Member) and Fleet (FLT, organisation-visible, software template). Test files given whole leave no import out; fragments for existing spec files use that file's own helpers.

### Task 0: Reconcile with the code as built

**Files:** none changed. A report, `.superpowers/sdd/2026-11-21-wilco-p2a-backlog-and-sprints/p2a0-reconcile.md`.

- [ ] **Step 1: Report**

Against the commit the plan's branches start from, one line per name: what this plan assumes, what the code has, "same" or the difference.

| Name | Assumed |
|---|---|
| migrations | latest `0006_project_access`; whether milestone 7 added `0007` (decision 2) |
| the rank constraint | `issue_project_id_rank_key` (`\d issue` on a fresh test database) |
| `IssueService` | `create` locks the project row `forNoKeyUpdate` before `stillActive`; `actorColumns` and `json` module-private; `search(access, filter, order, cursor, pageSize)`; `load()` as at `feab6b8` |
| `AuditLogService` | `record(entry, executor?)`, `refusals(work)`, `Denied`, `byCaller`; actor kind `'user' \| 'system'`; target types `'user' \| 'project' \| 'token' \| 'issue'` |
| `audit_log` checks | the values `actor_kind` and `via` accept (`'system'` and `'automation'`: the settle's entry, decision 17); `AuditEntry.origin` typed as `RequestOrigin` with `Via = 'web' \| 'mcp'` |
| `ability.ts` | `Project: 'read' \| 'create' \| 'administer'`; `TOKEN_KEEPS`; `LIMIT_KEY` |
| test support | `startFleet`, `createIssue`, `uuidv7`, `freshDatabase`, `rows`, `one`, `untilWaiting`, `WRITE_WAITING`, `auditRows`, `eventRows`, `client` with `put`/`delete`, `tokenFor`, `mcpClient`, `callTool`, `LIST_TOOLS`, the matrix's `CHECKS` |
| MCP | the nine tools; `mcp-security.e2e-spec.ts` loops over the three write tools; `mcp-eras.e2e-spec.ts` lists six tools to a read token and nine to a write one with `WRITE_TOOLS` and `readOnlyHint: !write` (Task 8 flips it); `mcp-read` expects `schemaLines`' text; whether the `issueText` fixture of `text.spec.ts` is done or open (Task 8's flip says `Sprint: none` or `Sprint: backlog`) |
| M7 (decisions 2, 37, 39) | whether M7's migration, `archived_at` and `project_archived` have landed; what M7 changed in `db.types.ts`, `issue.service.ts`, `audit-log.service.ts` (actions, `AUDIT_DETAIL_KEYS`, target types), `ability.ts` (`defineFields`), `test/support/access-matrix.ts` (`CHECKS` with `'fields define'`: then Task 4 asserts eight checks, not seven), `tools.ts`/`text.ts` (`schemaLines`), `shell/top-bar.*`, wave C's `details-rail.*`. The controller also hands M7's controller two lines: `app-reorder-list` uses `withReorderMotion` (decision 39), and the organisation's `timeZone` is validated with `Intl` on write (decision 12) |
| wave C (web) | which of these exist: `issues/issue-row.ts`, `issue-list.ts`, `details-rail.ts` (+ `.html`), `issue-editor.ts`, `property-options.ts`, `ui/atoms/person-label.ts`, `status-label.ts`, `type-label.ts`, `priority-label.ts`, `app-select` `look="property"` and `appSelectOption`, `SaveOutcome` in `issue.store.ts` |
| web shell | `shell/top-bar.html` nav "Projects" and "People"; `inProject()`; `current-url.ts`; how the app reads reduced motion (`shell/view-transition.ts`); the page transition's root rules in `styles/motion.css` (decision 29 scopes them) |
| wave C's `IssueRow` | its cells, grid areas and inputs (decision 28 adds a lead slot and `showStatus`) |
| web `ui/` | `appMenuPanel`, `appMenuItem`, `MENU_POSITIONS` (`ui/atoms/menu.ts`), `ConfirmDialog`, `dialog.css`, `app-form-field`, `app-select`, `app-empty-state`, `app-page-state`, `app-page-header`, `.wl-list`/`.wl-row`, `.wl-skeleton`, `announcePolitely`, `SizeChip`, `IssueKey`, `TypeIcon`, `PriorityGlyph`, `Face` |
| boundary test | `FEATURES` in `scripts/ui-boundaries.test.mjs` |
| bundle | the initial bundle size (`pnpm --filter @wilco/web build`) |
| test counts | contracts, API unit, API e2e, web, Playwright |

- [ ] **Step 2: Checkpoint**

No files. The controller fixes the Consumes lines from the report, renumbers the migration if needed (and checks the number again right before merging group A: decision 2), rebases Task 4's listings on M7's changes if M7 landed first, and holds group W until wave C is merged and Task 1 is drawn.

---

### Task 1: Mockups first (controller)

This task is the controller's. Group A does not wait for it. Group W's tasks that draw a look (11 to 15) wait for its frames; by the owner's standing answer of 2026-11-21 they then start without waiting for his yes, and the controller records each choice it made (heading size, done rows in a sprint, what drops at 390, the shadow of a lifted row) in the checkpoint message and in `docs/design/design-system.md` section 11 row C2.

**Files:**
- Create (the controller): the files listed under "Mockups" above, with the generator and renderer of wave C (`scratchpad/mock/gen_c.py`, `shot_c.mjs`) or their equivalent; the generator asserts it never writes into `docs/design/beacon/` directly, and renders only the named files.
- Modify (the controller): `docs/design/design-system.md` section 11 (row C2 "Backlog and sprints", naming the files and the parts).

- [ ] **Step 1: Draw** every frame of "Mockups" in light and dark, with contrast pairs asserted by the generator (text 4.5:1, graphics 3:1, the orange today bar against `--card` in both themes).
- [ ] **Step 2: Review** by two lenses (fidelity to the tokens and Gen 2 vocabulary; completeness and accessibility against this plan's decisions 30 to 35 and 38 to 40 and Tasks 11 to 15), fix every blocker.
- [ ] **Step 3: Checkpoint.** Files: `docs/design/beacon/backlog-c-*`, `docs/design/beacon/sprint-*`, `docs/design/design-system.md`. Suggested message: `docs: Beacon mockups for the backlog, sprints and the issue's sprint`.

---

### Task 2: Contracts (shared, before the groups fork)

**Files:**
- Create: `packages/contracts/src/sprints.ts`, `packages/contracts/src/sprints.spec.ts`
- Modify: `packages/contracts/src/issues.ts`, `packages/contracts/src/mcp.ts`, `packages/contracts/src/mcp.spec.ts`, `packages/contracts/src/index.ts`, and one line of `apps/api/src/mcp/tools.ts` (below), the shared task's only API line

**Interfaces:**
- Consumes: `ISSUE_KEY`, `sizeSchema`, `storable`, `issueKeyInput`, `projectDetailSchema`, the zod/mini rules of the package.
- Produces: the schemas below. Nothing else changes: `IssueListItem`, `ProjectDetail` and `historyChangeSchema` stay as they are (decision 24).

- [ ] **Step 1: Write the failing spec**

```ts
// packages/contracts/src/sprints.spec.ts
import * as z from 'zod/mini';
import {
  changeSprintSchema,
  createSprintSchema,
  placeIssuesSchema,
  sprintListSchema,
} from './sprints.js';
import { issueListQuery, moveIssuesToSprintInput, searchIssuesInput } from './mcp.js';
import { issueSchema } from './issues.js';

const keys = (n: number) => Array.from({ length: n }, (_, i) => `FLT-${i + 1}`);

describe('placeIssuesSchema', () => {
  it('takes keys with one place, and a list end with its list', () => {
    expect(z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], after: 'FLT-2' }).success).toBe(true);
    expect(z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], sprint: 15, at: 'top' }).success).toBe(true);
    expect(z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], sprint: null, at: 'bottom' }).success).toBe(true);
    expect(z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], sprint: 15 }).success).toBe(true);
  });
  it.each([
    ['no key', { keys: [] }],
    ['51 keys', { keys: keys(51) }],
    ['a key twice', { keys: ['FLT-1', 'FLT-1'] }],
    ['a malformed key', { keys: ['flt-1'] }],
    ['two places at once', { keys: ['FLT-1'], before: 'FLT-2', after: 'FLT-3' }],
    ['a list end without its list', { keys: ['FLT-1'], at: 'top' }],
    ['sprint 0', { keys: ['FLT-1'], sprint: 0 }],
    ['a sprint past nine digits', { keys: ['FLT-1'], sprint: 3_000_000_000 }],
    ['an unknown key', { keys: ['FLT-1'], position: 'top' }],
  ])('refuses %s', (_name, body) => {
    expect(z.safeParse(placeIssuesSchema, body).success).toBe(false);
  });
  it('names the field of a second place, so the 422 says where', () => {
    const result = z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], before: 'FLT-2', at: 'top', sprint: 1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['before']);
  });
});

describe('sprint bodies', () => {
  it('takes a first sprint, a chained one and a change', () => {
    expect(z.safeParse(createSprintSchema, { startDate: '2026-11-30', weeks: 2, goal: 'Desk replies by email' }).success).toBe(true);
    expect(z.safeParse(createSprintSchema, {}).success).toBe(true);
    expect(z.safeParse(changeSprintSchema, { version: 3, endDate: '2026-12-10' }).success).toBe(true);
  });
  it.each([
    ['five weeks', createSprintSchema, { weeks: 5 }],
    ['a date with a time', createSprintSchema, { startDate: '2026-11-30T00:00:00Z' }],
    ['30 February', createSprintSchema, { startDate: '2026-02-30' }],
    ['a 61-character name', createSprintSchema, { name: 'S'.repeat(61) }],
    ['a 201-character goal', createSprintSchema, { goal: 'g'.repeat(201) }],
    ['a NUL in the name', createSprintSchema, { name: 'Sprint\u0000' }],
    ['a change without version', changeSprintSchema, { name: 'Sprint 15' }],
  ])('refuses %s', (_name, schema, body) => {
    expect(z.safeParse(schema as z.ZodMiniType, body).success).toBe(false);
  });
  it('reads a list with its tally and the last ended sprint', () => {
    const list = {
      today: '2026-11-21',
      sprints: [
        { number: 14, name: 'Sprint 14', goal: '', startDate: '2026-11-16', endDate: '2026-11-26', state: 'active', version: 1, tally: { XS: 0, S: 4, M: 3, L: 2, XL: 0, none: 2 } },
      ],
      lastEnded: { number: 13, name: 'Sprint 13', endDate: '2026-11-15' },
    };
    expect(z.parse(sprintListSchema, list)).toEqual(list);
  });
});

describe('the sprint in the other contracts', () => {
  it('reads an issue with and without its sprint (decision 24)', () => {
    expect(z.safeParse(z.pick(issueSchema, { sprint: true }), { sprint: { number: 15, name: 'Sprint 15' } }).success).toBe(true);
    expect(z.safeParse(z.pick(issueSchema, { sprint: true }), { sprint: null }).success).toBe(true);
    expect(z.safeParse(z.pick(issueSchema, { sprint: true }), {}).success).toBe(true);
  });
  it('takes the backlog or a sprint number in the list query', () => {
    expect(z.parse(issueListQuery, { sprint: 'backlog' }).sprint).toBe('backlog');
    expect(z.parse(issueListQuery, { sprint: '14' }).sprint).toBe(14);
    expect(z.safeParse(issueListQuery, { sprint: 'Sprint 14' }).success).toBe(false);
    expect(z.safeParse(issueListQuery, { sprint: '0' }).success).toBe(false);
    expect(z.safeParse(issueListQuery, { sprint: '3000000000' }).success).toBe(false);
  });
  it('takes a sprint word in search_issues and move_issues_to_sprint', () => {
    expect(z.parse(searchIssuesInput, { project: 'flt', sprint: ' Current ' }).sprint).toBe('Current');
    expect(z.safeParse(moveIssuesToSprintInput, { keys: ['flt-1'], sprint: 'next', position: 'top' }).success).toBe(true);
    expect(z.safeParse(moveIssuesToSprintInput, { keys: ['FLT-1'], sprint: 'next', position: 'top', after: 'FLT-2' }).success).toBe(false);
    expect(z.safeParse(moveIssuesToSprintInput, { keys: keys(51), sprint: 'next' }).success).toBe(false);
  });
  it('refuses a key twice in any case (decision 41)', () => {
    expect(z.safeParse(moveIssuesToSprintInput, { keys: ['flt-1', 'FLT-1'], sprint: 'next' }).success).toBe(false);
    expect(z.safeParse(moveIssuesToSprintInput, { keys: ['FLT-1', 'FLT-2'], sprint: 'next' }).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/contracts test`
Expected: FAIL (no `sprints.js`; `issueSchema` has no `sprint`; `issueListQuery` refuses `sprint`).

- [ ] **Step 3: Implement**

New file:

```ts
// packages/contracts/src/sprints.ts
import * as z from 'zod/mini';
import { ISSUE_KEY, sprintRefSchema } from './issues.js';
import { storable } from './projects.js';

// A calendar day as `YYYY-MM-DD`: sprints have days, not times (decision 12).
export const isoDateSchema = z.iso.date();
export const SPRINT_WEEKS_MAX = 4;
export const OPEN_SPRINTS_CAP = 10;
export const PLACE_KEYS_CAP = 50;
// A sprint number as the path takes it (nine digits), so no body or query reaches the integer column out of range.
export const sprintNumberSchema = z.int().check(z.positive(), z.maximum(999_999_999));
// Each key once (decision 41); the keys are compared as they parsed, so a schema that upper-cases first compares the upper-cased keys.
export const eachOnce = <T>(list: readonly T[]) => new Set(list).size === list.length;

export const sprintNameSchema = z
  .string()
  .check(z.trim(), z.minLength(1), z.maxLength(60), storable());
export const sprintGoalSchema = z.string().check(z.trim(), z.maxLength(200), storable());

// How many of a sprint's live issues have each size, and how many have none: a tally, never a sum and never points (decision 25).
export const sizeTallySchema = z.object({
  XS: z.int(),
  S: z.int(),
  M: z.int(),
  L: z.int(),
  XL: z.int(),
  none: z.int(),
});
export type SizeTally = z.infer<typeof sizeTallySchema>;

export const sprintSchema = z.object({
  number: z.int().check(z.positive()),
  name: z.string(),
  goal: z.string(),
  startDate: isoDateSchema,
  endDate: isoDateSchema, // the last day, inclusive
  state: z.enum(['active', 'planned']),
  version: z.int(),
  tally: sizeTallySchema,
});
export type Sprint = z.infer<typeof sprintSchema>;

export const sprintListSchema = z.object({
  today: isoDateSchema, // the organisation's day, so the web draws the meter on the server's date
  sprints: z.array(sprintSchema), // the open ones by start date: at most one active, then the planned
  lastEnded: z.nullable(z.object({ number: z.int(), name: z.string(), endDate: isoDateSchema })),
});
export type SprintList = z.infer<typeof sprintListSchema>;

export const createSprintSchema = z.strictObject({
  name: z.optional(sprintNameSchema),
  goal: z.optional(sprintGoalSchema),
  startDate: z.optional(isoDateSchema), // the first open sprint only; later ones start the day after the last ends (decision 13)
  weeks: z.optional(z.int().check(z.minimum(1), z.maximum(SPRINT_WEEKS_MAX))),
});
export type CreateSprint = z.infer<typeof createSprintSchema>;

export const changeSprintSchema = z.strictObject({
  version: z.int().check(z.positive()),
  name: z.optional(sprintNameSchema),
  goal: z.optional(sprintGoalSchema),
  startDate: z.optional(isoDateSchema),
  endDate: z.optional(isoDateSchema),
});
export type ChangeSprint = z.infer<typeof changeSprintSchema>;

const issueKey = z.string().check(z.regex(ISSUE_KEY));
const places = (body: { before?: string; after?: string; at?: string }) =>
  [body.before, body.after, body.at].filter((place) => place !== undefined).length;

// Moves issues within the project's one order and, with `sprint`, into a sprint (its number) or the backlog (null). Without a place the order is kept; `at` names an end of the target list, so it needs `sprint` (decisions 3, 4).
export const placeIssuesSchema = z
  .strictObject({
    keys: z
      .array(issueKey)
      .check(
        z.minLength(1),
        z.maxLength(PLACE_KEYS_CAP),
        z.refine(eachOnce, { message: 'Each key once.' }),
      ),
    sprint: z.optional(z.nullable(sprintNumberSchema)),
    before: z.optional(issueKey),
    after: z.optional(issueKey),
    at: z.optional(z.enum(['top', 'bottom'])),
  })
  .check(
    z.refine((body) => places(body) <= 1, { message: 'One place at most.', path: ['before'] }),
    z.refine((body) => body.at === undefined || body.sprint !== undefined, {
      message: 'A list end needs its list.',
      path: ['at'],
    }),
  );
export type PlaceIssues = z.infer<typeof placeIssuesSchema>;
export type Place = Pick<PlaceIssues, 'before' | 'after' | 'at'>;

export const placedIssuesSchema = z.object({
  issues: z.array(z.object({ key: issueKey, sprint: z.nullable(sprintRefSchema) })),
});
export type PlacedIssues = z.infer<typeof placedIssuesSchema>;
```

`issues.ts` (the ref lives here, so `sprints.ts` imports `issues.ts` and never the other way round):

```diff
+// The open sprint an issue is in (decision 24). An ended sprint reads as none.
+export const sprintRefSchema = z.object({ number: z.int().check(z.positive()), name: z.string() });
+export type SprintRef = z.infer<typeof sprintRefSchema>;
+
 export const issueSchema = z.object({
@@
   parentId: z.nullable(z.uuid()),
+  // Optional only while the web's fixtures are older than this field; the API always sends it (decision 24).
+  sprint: z.optional(z.nullable(sprintRefSchema)),
   version: z.int(),
```

`mcp.ts`:

```diff
+import { eachOnce, PLACE_KEYS_CAP, placedIssuesSchema, sprintNumberSchema, sprintSchema } from './sprints.js';
@@
+// A sprint as people and assistants name it: "current", "next", "backlog" or its name, in any case (decision 26).
+const sprintWord = z.string().check(z.trim(), z.minLength(1), z.maxLength(60), storable());
@@ export const issueListQuery = z.strictObject({
   label: repeated(FILTER_VALUE.label),
+  // The backlog (decision 18), or one sprint by its number.
+  sprint: z.optional(
+    z.union([z.literal('backlog'), z.pipe(z.coerce.number(), sprintNumberSchema)]),
+  ),
   cursor: z.optional(cursorInput),
@@ export const searchIssuesInput = z.strictObject({
   text: z.optional(textInput),
+  sprint: z.optional(sprintWord), // needs project
   cursor: z.optional(cursorInput),
@@
+export const moveIssuesToSprintInput = z
+  .strictObject({
+    // issueKeyInput upper-cases, and the refine runs on the parsed output, so 'flt-1' and 'FLT-1' are one key twice (decision 41).
+    keys: z
+      .array(issueKeyInput)
+      .check(z.minLength(1), z.maxLength(PLACE_KEYS_CAP), z.refine(eachOnce, { message: 'Each key once.' })),
+    sprint: sprintWord,
+    position: z.optional(z.enum(['top', 'bottom'])),
+    before: z.optional(issueKeyInput),
+    after: z.optional(issueKeyInput),
+  })
+  .check(
+    z.refine(
+      (body) => [body.position, body.before, body.after].filter((p) => p !== undefined).length <= 1,
+      { message: 'Give position, before or after, not two of them.', path: ['position'] },
+    ),
+  );
+export const moveIssuesToSprintOutput = placedIssuesSchema;
@@
-export const getProjectSchemaOutput = z.omit(projectDetailSchema, { role: true });
+export const getProjectSchemaOutput = z.extend(z.omit(projectDetailSchema, { role: true }), {
+  sprints: z.array(z.omit(sprintSchema, { version: true, tally: true })),
+});
```

`index.ts` exports every new name (`sprints.ts` whole, `sprintRefSchema`, `SprintRef`, `moveIssuesToSprintInput`, `moveIssuesToSprintOutput`) in the file's existing style.

Not run: zod mini's `refine` with `path` (pinned by `names the field of a second place`); if `path` is not taken, use `z.superRefine((body, ctx) => { … ctx.issues.push({ code: 'custom', path: ['before'], message, input: body }) })` and keep the test. `z.coerce.number()` piped into the capped int inside a union with a literal (pinned by `takes the backlog or a sprint number in the list query`). The refine of `moveIssuesToSprintInput.keys` running on the upper-cased output of `issueKeyInput` (a transform inside the array's elements) (pinned by `refuses a key twice in any case`; if zod mini runs array checks before the element transforms, move the refine to the object's `.check` over `body.keys`, which runs after every field has parsed, and keep the test).

The one API line (`tools.ts`), both changes in one edit so the API keeps compiling: `get_project_schema` parses `{ ...(await projects.getSchema(access, project)), sprints: [] }` through the extended output, and `search_issues` takes `sprint` out of the rest it spreads into `IssueFilter` (`({ project, status, assignee, type, priority, label, parent, cursor, sprint: _sprint, ...filter }, ctx)`), so the word never reaches the filter before Task 8 resolves it, and Task 7's `IssueFilter.sprint?: 'backlog' | number` still type-checks against that spread.

Edge cases this task pins: 51 keys, a repeated key (also in two cases over MCP), a sprint number past nine digits, two places, a list end without its list, sprint 0, five weeks, a datetime or an impossible date as a day, 61-character name, 201-character goal, NUL, a change without a version, an issue without `sprint` (old fixtures).

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/contracts test && pnpm --filter @wilco/contracts typecheck && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/web exec tsc --noEmit -p tsconfig.app.json && pnpm run format:check`
Expected: all pass; the API and web compile unchanged (the new `Issue.sprint` is optional), and `pnpm run ci` stays green because of the one `tools.ts` edit above (Task 8 puts the project's sprints there, adds a line to `schemaLines` and resolves `sprint` in `search_issues`). Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/src/mcp/tools.ts`. Suggested message: `feat(contracts): sprints, placing issues, the sprint of an issue and the planning tool`.


---

### Task 3: Migration `0007_order_and_sprints` and the role guard (group A)

**Files:**
- Create: `apps/api/src/db/migrations/0007_order_and_sprints.ts`, `apps/api/test/sprints-schema.e2e-spec.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/db.types.ts` (regenerated), `apps/api/src/db/role-guard.ts`, `apps/api/test/role-guard.e2e-spec.ts`, `apps/api/test/support/fleet.ts` (`pastSprint`)

**Interfaces:**
- Consumes: the migration pattern of `0005_api_tokens.ts` (column grants, a `plpgsql` trigger with `set search_path = pg_catalog`), `startFleet`, `createIssue`, `rows`, `one`, `freshDatabase`, `TEST_APP_URL`.
- Produces: the table `sprint`, the trigger `sprint_stays_ended`, the column `issue.sprint_id` and constraint `issue_sprint`, the index `issue_sprint_list`, the constraint `issue_rank_unique` (deferrable), and `pastSprint(f, { number, start, end, ended? })` in test support.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/test/sprints-schema.e2e-spec.ts
import { sql } from 'kysely';
import { TEST_APP_URL, one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('migration 0007_order_and_sprints', () => {
  let f: Fleet;
  let fleetId: string;
  let harbourId: string;
  const insertSprint = (project: string, number: number, start: string, end: string, url?: string) =>
    one(
      sql<{ id: string }>`insert into sprint (project_id, number, name, start_date, end_date, created_by)
        values (${project}::uuid, ${number}, ${`Sprint ${number}`}, ${start}::date, ${end}::date, ${f.anna.userId}::uuid)
        returning id`,
      url,
    );

  beforeAll(async () => {
    f = await startFleet();
    fleetId = f.fleet.id;
    await client(f.app, f.anna).post('/projects', { key: 'HRB', name: 'Harbour', template: 'simple' }).expect(201);
    harbourId = (await one(sql<{ id: string }>`select id from project where key = 'HRB'`)).id;
  });
  afterAll(() => f.app.close());

  it('lets the application role plan a sprint and change what a person chooses, and nothing more', async () => {
    const { id } = await insertSprint(fleetId, 1, '2026-11-16', '2026-11-29', TEST_APP_URL);
    await rows(sql`update sprint set name = 'Sprint one', goal = 'Ship', end_date = '2026-11-27', version = version + 1 where id = ${id}::uuid`, TEST_APP_URL);
    await expect(rows(sql`update sprint set created_by = ${f.piotr.userId}::uuid where id = ${id}::uuid`, TEST_APP_URL)).rejects.toThrow(/permission denied/);
    await expect(rows(sql`delete from sprint where id = ${id}::uuid`, TEST_APP_URL)).rejects.toThrow(/permission denied/);
    await expect(rows(sql`truncate sprint cascade`, TEST_APP_URL)).rejects.toThrow(/permission denied/);
    await expect(
      rows(sql`insert into sprint (id, project_id, number, name, start_date, end_date, created_by) values (uuidv7(), ${fleetId}::uuid, 2, 'Sprint 2', '2026-11-30', '2026-12-13', ${f.anna.userId}::uuid)`, TEST_APP_URL),
    ).rejects.toThrow(/permission denied/);
  });
  it.each([
    ['ends before it starts', '2026-12-10', '2026-12-09'],
    ['lasts 29 days', '2026-12-01', '2026-12-29'],
  ])('refuses a sprint that %s', async (_name, start, end) => {
    await expect(insertSprint(fleetId, 90, start, end)).rejects.toThrow(/sprint_days/);
  });
  it('keeps one number per project, and the same number in another project', async () => {
    await insertSprint(harbourId, 1, '2026-11-16', '2026-11-29');
    await expect(insertSprint(harbourId, 1, '2026-11-30', '2026-12-13')).rejects.toThrow(/duplicate key/);
  });
  it("keeps an ended sprint's days, and lets its name change", async () => {
    const { id } = await insertSprint(fleetId, 3, '2026-10-01', '2026-10-14');
    await rows(sql`update sprint set ended_at = now() where id = ${id}::uuid`, TEST_APP_URL);
    await expect(rows(sql`update sprint set end_date = '2026-10-10' where id = ${id}::uuid`, TEST_APP_URL)).rejects.toThrow(/an ended sprint keeps its days/);
    await expect(rows(sql`update sprint set ended_at = null where id = ${id}::uuid`, TEST_APP_URL)).rejects.toThrow(/an ended sprint keeps its days/);
    await rows(sql`update sprint set name = 'Sprint three' where id = ${id}::uuid`, TEST_APP_URL);
  });
  it('lets an issue hold a sprint of its own project only', async () => {
    const issue = await createIssue(f, { title: 'Crew switcher in the header' });
    const { id: own } = await insertSprint(fleetId, 4, '2026-12-14', '2026-12-27');
    const { id: other } = await one(sql<{ id: string }>`select id from sprint where project_id = ${harbourId}::uuid and number = 1`);
    await rows(sql`update issue set sprint_id = ${own}::uuid where id = ${issue.id}::uuid`, TEST_APP_URL);
    await expect(rows(sql`update issue set sprint_id = ${other}::uuid where id = ${issue.id}::uuid`, TEST_APP_URL)).rejects.toThrow(/issue_sprint/);
  });
  it('swaps two ranks in one statement as the application role, and still refuses a real duplicate', async () => {
    const a = await createIssue(f, { title: 'Read-only tokens for assistants' });
    const b = await createIssue(f, { title: 'Dark map style' });
    const before = await rows(sql<{ id: string; rank: string }>`select id, rank from issue where id = any(${[a.id, b.id]}::uuid[]) order by rank`);
    await rows(
      sql`update issue set rank = v.rank from unnest(${[a.id, b.id]}::uuid[], ${[before[1]?.rank, before[0]?.rank]}::text[]) as v(id, rank) where issue.id = v.id`,
      TEST_APP_URL,
    );
    const after = await rows(sql<{ id: string }>`select id from issue where id = any(${[a.id, b.id]}::uuid[]) order by rank`);
    expect(after.map((row) => row.id)).toEqual([b.id, a.id]);
    await expect(rows(sql`update issue set rank = ${before[0]?.rank} where id = ${a.id}::uuid`, TEST_APP_URL)).rejects.toThrow(/issue_rank_unique/);
  });
  it('has the index a sprint list reads, and the deferrable rank constraint', async () => {
    const index = await one(sql<{ indexdef: string }>`select indexdef from pg_indexes where indexname = 'issue_sprint_list'`);
    expect(index.indexdef).toBe('CREATE INDEX issue_sprint_list ON public.issue USING btree (project_id, sprint_id, ((resolved_at IS NOT NULL)), rank) WHERE (deleted_at IS NULL)');
    const constraint = await one(sql<{ condeferrable: boolean; condeferred: boolean }>`select condeferrable, condeferred from pg_constraint where conname = 'issue_rank_unique'`);
    expect(constraint).toEqual({ condeferrable: true, condeferred: false });
    expect(await rows(sql`select 1 from pg_constraint where conname = 'issue_project_id_rank_key'`)).toEqual([]);
  });
});
```

Added to `role-guard.e2e-spec.ts`, in `describe('assertApplicationRole and the audit log')` (its `afterAll(freshDatabase)` puts the grants back):

```ts
  it.each(['project', 'issue', 'issue_type', 'status', 'sprint', 'api_token'])(
    'refuses a role that may delete %s rows, which history points to',
    async (table) => {
      await freshDatabase();
      await rows(sql`grant delete on ${sql.table(table)} to wilco_app`);
      await expect(check()).rejects.toThrow(`not a role that can delete ${table} rows`);
    },
  );
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e sprints-schema role-guard`
Expected: FAIL: `relation "sprint" does not exist`; the six new role-guard cases resolve instead of throwing.

- [ ] **Step 3: Implement**

New file:

```ts
// apps/api/src/db/migrations/0007_order_and_sprints.ts
import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Sprints, the sprint an issue is in, and a rank constraint one statement can rewrite (phase 2 part A). The application role plans and edits sprints and may never delete one: history points to them (spec section 7).
export function orderAndSprints(appRole: string): Migration {
  const app = sql.ref(appRole);
  return {
    async up(db) {
      const statements = [
        // Days, not times: a sprint runs from start_date to end_date, both included (decision 12). One to 28 days (decision 10).
        sql`
          create table sprint (
            id uuid primary key default uuidv7(),
            project_id uuid not null references project(id),
            number integer not null check (number > 0),
            name text not null check (length(btrim(name)) between 1 and 60),
            goal text not null default '' check (length(goal) <= 200),
            start_date date not null,
            end_date date not null,
            ended_at timestamptz,
            created_at timestamptz not null default now(),
            created_by uuid not null references "user"(id),
            version integer not null default 1 check (version > 0),
            unique (project_id, number),
            unique (project_id, id),
            constraint sprint_days check (end_date >= start_date and end_date - start_date < 28)
          )
        `,
        // The default privileges granted everything; the role keeps SELECT, inserts what a person chooses (not the id, the times or the version) and updates what a planning command changes.
        sql`revoke insert, update, delete, truncate on sprint from ${app}`,
        sql`grant insert (project_id, number, name, goal, start_date, end_date, created_by) on sprint to ${app}`,
        sql`grant update (name, goal, start_date, end_date, ended_at, version) on sprint to ${app}`,
        // History names an ended sprint by its days: they stay, and it stays ended.
        sql`
          create function sprint_stays_ended() returns trigger language plpgsql set search_path = pg_catalog as $$
          begin
            if old.ended_at is not null and (new.ended_at is distinct from old.ended_at or new.start_date <> old.start_date or new.end_date <> old.end_date) then
              raise exception 'an ended sprint keeps its days';
            end if;
            return new;
          end $$
        `,
        sql`create trigger sprint_stays_ended before update on sprint for each row execute function sprint_stays_ended()`,
        // An issue holds at most one sprint, and only one of its own project (decision 11).
        sql`alter table issue add column sprint_id uuid`,
        sql`alter table issue add constraint issue_sprint foreign key (project_id, sprint_id) references sprint (project_id, id)`,
        // A sprint's list in the issue list's order: open first, each group by rank (decision 18).
        sql`create index issue_sprint_list on issue (project_id, sprint_id, (resolved_at is not null), rank) where deleted_at is null`,
        // Checked at the end of each statement, so one update may hand several issues keys others are leaving (decision 5). Nothing uses ON CONFLICT on rank and no foreign key references it.
        sql`alter table issue drop constraint issue_project_id_rank_key`,
        sql`alter table issue add constraint issue_rank_unique unique (project_id, rank) deferrable initially immediate`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
```

`migrations/index.ts`: import `orderAndSprints` and add `'0007_order_and_sprints': orderAndSprints,` after `0006`.

`role-guard.ts`, after the history loop:

```ts
  // Nothing that history points to is hard-deleted (spec section 7): the role may delete none of these rows. Before a migration creates a table, to_regclass is null and the check answers false.
  for (const table of ['project', 'issue', 'issue_type', 'status', 'sprint', 'api_token']) {
    const deletable = await sql<{ can_delete: boolean }>`
      select coalesce(has_table_privilege(current_user, to_regclass(${'public.' + table}), 'DELETE, TRUNCATE'), false) as can_delete
    `.execute(db);
    if (deletable.rows[0]?.can_delete !== false) {
      throw new RoleGuardError(
        `DATABASE_URL must use the application role, not a role that can delete ${table} rows. If wilco was just upgraded, run the migrations first (the \`migrate\` service) and start again.`,
      );
    }
  }
```

`test/support/fleet.ts`:

```ts
// A sprint with the days a test needs, inserted as the migration role: the product plans no sprint in the past. `ended` stamps ended_at, as a settle would.
export async function pastSprint(
  f: Fleet,
  { number, start, end, ended = false, project = f.fleet.id }: { number: number; start: string; end: string; ended?: boolean; project?: string },
): Promise<{ id: string }> {
  return one(sql<{ id: string }>`insert into sprint (project_id, number, name, start_date, end_date, created_by, ended_at)
    values (${project}::uuid, ${number}, ${`Sprint ${number}`}, ${start}::date, ${end}::date, ${f.anna.userId}::uuid, ${ended ? sql`now()` : null})
    returning id`);
}
// A day relative to the organisation's today (UTC unless a test set a zone), as `YYYY-MM-DD`.
export async function day(offset = 0): Promise<string> {
  return (await one(sql<{ day: string }>`select ((now() at time zone 'UTC')::date + ${offset}::int)::text as day`)).day;
}
```

Regenerate the types against the test database as `scripts/ci.sh` does (build the API, recreate `public`, run `node apps/api/dist/migrate-cli.js` with the test migration URL, then `DATABASE_URL=<test migration url> pnpm --filter @wilco/api db:types`): `db.types.ts` gains `Sprint` and `Issue.sprint_id`.

Not run: dropping the constraint by its default name (Task 0 confirms the name); the swap in one statement (pinned by `swaps two ranks in one statement …`); `to_regclass` with `DELETE, TRUNCATE` (pinned by the six role-guard cases and the unchanged `accepts the application role`).

Edge cases this task pins: an insert that names the id, a change of `created_by`, delete and truncate as the application role, a sprint of 0 and of 29 days, the same number twice in one project and once in another, an ended sprint's days and its `ended_at`, an issue holding another project's sprint, a swap of two ranks in one statement, a true duplicate after it, the role guard for each table history points to.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `migrate.e2e-spec.ts` and every issue test included (new issues still get their ranks; nothing used the old constraint's name). Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/db/**`, `apps/api/test/sprints-schema.e2e-spec.ts`, `apps/api/test/role-guard.e2e-spec.ts`, `apps/api/test/support/fleet.ts`. Suggested message: `feat(api): sprints, an issue's sprint and a deferrable rank, and no deletes of what history points to`.

---

### Task 4: The `plan` right, the sprint audit entries, and sprints (group A)

**Files:**
- Create: `apps/api/src/issues/sprint-settle.ts` (this task: `today`, day arithmetic, `sprintList`; Task 6 adds the settle), `apps/api/src/issues/sprint-settle.spec.ts`, `apps/api/src/issues/planning.service.ts` (this task: the sprint commands; Task 5 adds `place`), `apps/api/src/issues/planning.controller.ts`, `apps/api/test/sprints.e2e-spec.ts`
- Modify: `apps/api/src/access/ability.ts`, `apps/api/src/access/ability-matrix.spec.ts`, `apps/api/test/support/access-matrix.ts`, `apps/api/src/audit/audit-log.service.ts` (+ `.spec.ts`), `apps/api/src/issues/write-path.spec.ts` (`SPRINT_WRITES`), `apps/api/src/app.module.ts`. If M7 landed first (Task 0), the `ability.ts`, `access-matrix.ts` and `audit-log.service.ts` diffs below apply to M7's versions of those files: the check count is eight, both sets of audit actions and both new target types stay.

**Interfaces:**
- Consumes: `readableProject`, `stillActive`, `allowed`, `subject`, `AuditLogService.record`, `byCaller`, `apiError`, `validationFailed`, `forbidden`, `KYSELY`, the contracts of Task 2.
- Produces:

```ts
// issues/sprint-settle.ts
export const today: RawBuilder<string>;                                 // the organisation's day (decision 12)
export function daysBetween(from: string, to: string): number;          // YYYY-MM-DD, whole days
export function addDays(day: string, days: number): string;
export function sprintList(db: Kysely<DB>, projectId: string): Promise<SprintList>;

// issues/planning.service.ts
@Injectable() export class PlanningService {
  sprints(access: Access, projectKey: string): Promise<SprintList>;
  createSprint(access: Access, projectKey: string, input: CreateSprint): Promise<SprintList>;
  changeSprint(access: Access, projectKey: string, number: string, input: ChangeSprint): Promise<SprintList>;
  endSprint(access: Access, projectKey: string, number: string): Promise<SprintList>;          // Task 6
  place(access: Access, projectKey: string, input: PlaceIssues): Promise<PlacedIssues>;        // Task 5
}
export const lockProject: (trx: Kysely<DB>, projectId: string) => Promise<{ id: string; key: string; visibility: string }>; // moves to sprint-settle.ts in Task 5
export function stillMay(access: Access, row: { id: string; key: string; visibility: string }, action: 'plan' | 'read'): void; // decision 37
// access/ability.ts: Project actions 'read' | 'create' | 'administer' | 'plan'
```

- [ ] **Step 1: Write the failing tests**

`access-matrix.ts`: `Check` gains `'project plan'`, `CHECKS` lists it after `'project administer'`, and `row()` sets `'project plan': writes && scope === null` (planning is issue work for a session; no token plans: decision 20). `ability-matrix.spec.ts`'s `ask` gains `case 'project plan': return allowed(ability, 'plan', project);`. The 288 rows now each assert seven checks (eight when M7's `'fields define'` is already in `CHECKS`); for a Viewer and for every token `project plan` is false.

`audit-log.service.spec.ts` "lists the keys each action may carry" gains the three sprint actions.

`write-path.spec.ts`, after the token block, in its shape:

```ts
// The shape of WRITES above, for sprint (Global Constraints: only the planning service and the settle write sprints).
const SPRINT_WRITES =
  /(?:insertInto|updateTable|deleteFrom|mergeInto|replaceInto)\(\s*(?:sql\.table\(\s*)?['"`](?:public\.)?"?sprint"?(?:\s+as\s+\w+)?['"`]|\b(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?|merge\s+into)\s+(?:only\s+)?(?:public\.)?"?sprint"?(?![\w.])/i;

describe('the sprint write path', () => {
  it('recognises a write to sprint and not to sprint_id or a read', () => {
    expect(['db.updateTable("sprint")', "trx.insertInto('sprint')", 'update sprint set ended_at = now()'].filter((t) => !SPRINT_WRITES.test(t))).toEqual([]);
    expect(['update issue set sprint_id = null', "selectFrom('sprint')", 'update sprints set'].filter((t) => SPRINT_WRITES.test(t))).toEqual([]);
  });
  it('finds writes to sprint only in the planning service and the settle', () => {
    const writing = files.filter(
      (file) => !file.startsWith('db/migrations/') && file !== 'db/db.types.ts' && SPRINT_WRITES.test(withoutComments(readFileSync(join(SRC, file), 'utf8'))),
    );
    expect(writing.sort()).toEqual(['issues/planning.service.ts', 'issues/sprint-settle.ts']);
  });
});
```

(Until Task 6 moves the settle in, only `planning.service.ts` writes: this task's expectation is `['issues/planning.service.ts']` and Task 6 adds `sprint-settle.ts`.)

`sprint-settle.spec.ts`:

```ts
import { addDays, daysBetween } from './sprint-settle.js';

describe('sprint days', () => {
  it.each([
    ['2026-11-26', 1, '2026-11-27'],
    ['2026-11-30', 1, '2026-12-01'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-03-28', 2, '2026-03-30'], // a summer-time change in Europe changes nothing in UTC
    ['2026-11-27', -11, '2026-11-16'],
  ])('adds to %s %i days: %s', (from, days, to) => {
    expect(addDays(from, days)).toBe(to);
    expect(daysBetween(from, to)).toBe(days);
  });
});
```

```ts
// apps/api/test/sprints.e2e-spec.ts (the frame and the first case; the other cases below, in the same style)
import { sprintListSchema } from '@wilco/contracts';
import { addDays } from '../src/issues/sprint-settle.js';
import { auditRows } from './support/db.js';
import { day, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('sprints', () => {
  let f: Fleet;
  const plan = (body: object, key = 'FLT', who = f.anna) => client(f.app, who).post(`/projects/${key}/sprints`, body);
  beforeAll(async () => {
    f = await startFleet();
    // No route changes a project's visibility on main: HRB is created private, so the Viewer cases can bind Piotr in it.
    await client(f.app, f.anna).post('/projects', { key: 'HRB', name: 'Harbour', template: 'simple', visibility: 'private' }).expect(201);
  });
  afterAll(() => f.app.close());

  it('plans the first sprint from a day and a length, named after its number', async () => {
    const today = await day(0);
    const { body } = await plan({ startDate: today, weeks: 2, goal: 'Desk replies by email' }).expect(201);
    const list = sprintListSchema.parse(body);
    expect(list.today).toBe(today);
    expect(list.sprints).toEqual([
      {
        number: 1,
        name: 'Sprint 1',
        goal: 'Desk replies by email',
        startDate: today,
        endDate: addDays(today, 13),
        state: 'active',
        version: 1,
        tally: { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 },
      },
    ]);
    const [entry] = await auditRows('sprint_created');
    expect(entry).toMatchObject({ outcome: 'success', actor_id: f.anna.userId, target_type: 'sprint' });
    expect(entry?.details).toEqual({ projectId: f.fleet.id, number: 1 });
  });
});
```

`test/sprints.e2e-spec.ts` (each case by name and what it asserts; `day(n)` and `pastSprint` from Task 3, `sprintListSchema.parse` on every answer):

- `plans the first sprint from a day and a length, named after its number`: `POST /projects/FLT/sprints { startDate: day(0), weeks: 2, goal: 'Desk replies by email' }` → 201; one sprint `{ number: 1, name: 'Sprint 1', startDate: day(0), endDate: day(13), state: 'active', goal, version: 1, tally: all zero }`; `today` is `day(0)`; one `audit_log` row `sprint_created`, outcome `success`, target `{ type: 'sprint' }`, details exactly `{ projectId, number: 1 }`.
- `chains the next sprint to the day after the last one ends, with its length`: `POST {}` → the second starts `day(14)`, ends `day(27)`, `state: 'planned'`; `POST { weeks: 1, name: 'Hardening' }` → starts `day(28)`, ends `day(34)`, name `Hardening`, number 3.
- `keeps the chain without gap or overlap`: for every pair of consecutive open sprints, `startDate === addDays(previous.endDate, 1)`.
- `refuses a start day for a chained sprint, none for the first, and a day in the past`: on HRB (no sprint) `POST {}` → 422 `fields: { startDate: 'required' }`; `{ startDate: day(-1) }` → 422 `too_small`; on FLT `{ startDate: day(40) }` → 422 `chained`; on HRB `{ startDate: day(366) }` → 422 `too_big`. Nothing written (`select count(*) from sprint` unchanged).
- `refuses current, next and backlog as a sprint name`: `POST { name: ' Next ' }` and `PATCH { version, name: 'BACKLOG' }` → 422 `fields: { name: 'reserved' }`; nothing written.
- `refuses the eleventh open sprint`: plan until ten are open, the next `POST` → 422 `too_many_sprints`.
- `numbers sprints after the highest ever used, ended ones included`: `pastSprint({ number: 20, …, ended: true })` on HRB, then a planned one is number 21.
- `changes name and goal, and records which fields changed, never their values`: `PATCH /projects/FLT/sprints/2 { version: 1, name: 'Sprint two', goal: 'Faster sync' }` → the sprint shows both, version 2; the audit row `sprint_changed` has details `{ projectId, number: 2, fields: ['name', 'goal'], shifted: 0 }` and no text of either.
- `moves later sprints when an end day changes`: `PATCH /sprints/1 { version, endDate: day(10) }` → sprint 1 ends `day(10)`, sprint 2 starts `day(11)` and keeps its length, sprint 3 follows it; the audit row's details are `{ projectId, number: 1, fields: ['endDate'], shifted: 2 }` (decision 14).
- `refuses an end before the start, in the past, or more than 28 days after the start`: three 422s with `endDate: 'too_small' | 'too_small' | 'too_big'`.
- `moves a planned first sprint whole, and refuses to move a started or a chained one`: on HRB with one planned sprint starting `day(3)`, `PATCH { startDate: day(5) }` → it starts `day(5)` and ends two days later than before; on FLT `PATCH /sprints/1 { startDate: day(1) }` → 422 `started`; `PATCH /sprints/2 { startDate: day(30) }` → 422 `chained`.
- `answers a version conflict with the current version`: an old version → 409 `version_conflict`, `version` the current one, nothing written.
- `changes nothing and writes nothing for the values it already has`: `PATCH { version, name: <same> }` → 200, version unchanged, no audit row.
- `answers a sprint that does not exist, or a number that cannot be one, as not found`: `/sprints/99`, `/sprints/0`, `/sprints/abc`, `/sprints/1e3` → 404 `sprint_not_found`.
- `answers an ended sprint 409`: `PATCH` of a `pastSprint(…, ended: true)` → 409 `sprint_ended`.
- `tallies the sizes of a sprint's live issues, never a sum`: five issues of sizes S, S, M, none, XL put into sprint 2 by SQL as the migration role (the move is Task 5), one of them deleted (`deleted_at = now()`) → tally `{ XS: 0, S: 2, M: 1, L: 0, XL: 1, none: 0 }` or as the rows make it (the deleted one left out).
- `uses the organisation's time zone for today`: for each of `Etc/GMT-14` and `Etc/GMT+12` (26 hours apart, so at every hour at least one differs from UTC's date), `update organisation set settings = '{"timeZone":"<zone>"}'` as the migration role → `GET /projects/FLT/sprints` answers `today` equal to `select (now() at time zone '<zone>')::date::text`; and with `'{"timeZone":"Mars/Olympus"}'` → 200 with UTC's date (decision 12's guard); set back to `'{}'` in `finally`.
- `refuses a Viewer 403 on each sprint command and records it, without a number for a create`: Anna puts Piotr in the private HRB as Viewer (`PUT /projects/HRB/members/:id { role: 'Viewer' }`, as `project-members.e2e-spec.ts` does) → `POST`, `PATCH`, `POST …/end` (Task 6 adds the last; until then two) each 403 `forbidden`, each recorded once (`sprint_created` denied with `{ projectId }`, `sprint_changed` denied with `{ projectId, number }`); `GET` answers him 200.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test -- ability-matrix audit-log sprint-settle && pnpm --filter @wilco/api test:e2e sprints`
Expected: FAIL (no `plan` action, no sprint actions, no routes).

- [ ] **Step 3: Implement**

`ability.ts`:

```diff
-  | ['read' | 'create' | 'administer', 'Project' | (ProjectSubject & ForcedSubject<'Project'>)]
+  | ['read' | 'create' | 'administer' | 'plan', 'Project' | (ProjectSubject & ForcedSubject<'Project'>)]
@@ if (role === 'Owner') {
-    can(['read', 'create', 'administer'], 'Project');
+    can(['read', 'create', 'administer', 'plan'], 'Project');
@@ } else if (role === 'Admin') {
-    can(['read', 'create', 'administer'], 'Project');
+    can(['read', 'create', 'administer', 'plan'], 'Project');
@@ } else if (role === 'Member') {
     can('read', 'Project', { visibility: 'organisation' });
+    // Planning goes with issue work (decision 20): wherever the project's issues may be updated.
+    can('plan', 'Project', { visibility: 'organisation' });
@@
-    if (member.length > 0)
-      can(['create', 'update', 'transition'], 'Issue', { projectId: { $in: member } });
+    if (member.length > 0) {
+      can(['create', 'update', 'transition'], 'Issue', { projectId: { $in: member } });
+      can('plan', 'Project', { id: { $in: member } });
+    }
```

`TOKEN_KEEPS` does not change: no token keeps `plan` (decision 20).

`audit-log.service.ts`:

```diff
+  // A project's sprints (decision 21): numbers and field names, never a name or a goal. `number` is absent on a refused create; `moved` counts the issues that moved on.
+  sprint_created: { projectId: string; number?: number };
+  sprint_changed: { projectId: string; number: number; fields?: string[]; shifted?: number };
+  sprint_ended: { projectId: string; number: number; early?: boolean; moved?: number; shifted?: number };
@@
-  target?: { type: 'user' | 'project' | 'token' | 'issue'; id: string };
+  target?: { type: 'user' | 'project' | 'token' | 'issue' | 'sprint'; id: string };
@@ AUDIT_DETAIL_KEYS
+  sprint_created: ['projectId', 'number'],
+  sprint_changed: ['projectId', 'number', 'fields', 'shifted'],
+  sprint_ended: ['projectId', 'number', 'early', 'moved', 'shifted'],
```

New file (this task's part):

```ts
// apps/api/src/issues/sprint-settle.ts
import type { SprintList } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';

// The organisation's day (decision 12): its settings.timeZone when PostgreSQL knows that zone, UTC otherwise, so a bad setting never fails a read. ponytail: one zone for the organisation, looked up in pg_timezone_names on each use; a zone per project when a team elsewhere shares the install.
export const today = sql<string>`((now() at time zone coalesce((select z.name from organisation o join pg_timezone_names z on z.name = o.settings->>'timeZone' limit 1), 'UTC'))::date)`;

// Day arithmetic on `YYYY-MM-DD` in UTC, where every day has 24 hours.
const DAY = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;
export const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from);
export const addDays = (day: string, days: number): string =>
  new Date((dayNumber(day) + days) * DAY).toISOString().slice(0, 10);

type SprintRow = {
  number: number;
  name: string;
  goal: string;
  version: number;
  start: string;
  end: string;
  started: boolean;
  xs: number;
  s: number;
  m: number;
  l: number;
  xl: number;
  unsized: number;
};

// The open sprints by start date with their size tallies (decision 25), the organisation's day and the last sprint that ended. A read: callers settle first (Task 6).
export async function sprintList(db: Kysely<DB>, projectId: string): Promise<SprintList> {
  const { rows } = await sql<SprintRow>`
    select s.number, s.name, s.goal, s.version, s.start_date::text as start, s.end_date::text as "end",
      s.start_date <= ${today} as started,
      count(i.id) filter (where i.size = 'XS')::int as xs,
      count(i.id) filter (where i.size = 'S')::int as s,
      count(i.id) filter (where i.size = 'M')::int as m,
      count(i.id) filter (where i.size = 'L')::int as l,
      count(i.id) filter (where i.size = 'XL')::int as xl,
      count(i.id) filter (where i.size is null)::int as unsized
    from sprint s
    left join issue i on i.project_id = s.project_id and i.sprint_id = s.id and i.deleted_at is null
    where s.project_id = ${projectId} and s.ended_at is null
    group by s.id
    order by s.start_date`.execute(db);
  const { rows: days } = await sql<{ day: string }>`select ${today}::text as day`.execute(db);
  const ended = await db
    .selectFrom('sprint')
    .select(['number', 'name', sql<string>`end_date::text`.as('end')])
    .where('project_id', '=', projectId)
    .where('ended_at', 'is not', null)
    .orderBy('end_date', 'desc')
    .orderBy('number', 'desc')
    .limit(1)
    .executeTakeFirst();
  const day = days[0]?.day;
  if (day === undefined) throw new Error('The database has no today.');
  return {
    today: day,
    sprints: rows.map((row) => ({
      number: row.number,
      name: row.name,
      goal: row.goal,
      startDate: row.start,
      endDate: row.end,
      state: row.started ? 'active' : 'planned',
      version: row.version,
      tally: { XS: row.xs, S: row.s, M: row.m, L: row.l, XL: row.xl, none: row.unsized },
    })),
    lastEnded: ended ? { number: ended.number, name: ended.name, endDate: ended.end } : null,
  };
}
```

New file (this task's part):

```ts
// apps/api/src/issues/planning.service.ts
import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type ChangeSprint,
  type CreateSprint,
  OPEN_SPRINTS_CAP,
  type SprintList,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import { projectNotFound, readableProject } from '../access/visible-projects.js';
import { type AuditAction, AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { addDays, daysBetween, sprintList, today } from './sprint-settle.js';

const refuse = {
  sprintNotFound: () => apiError(404, 'sprint_not_found', 'Sprint not found'),
  sprintEnded: () => apiError(409, 'sprint_ended', 'This sprint has ended.'),
  sprintNotActive: () => apiError(409, 'sprint_not_active', 'Only the running sprint can end early.'),
  tooManySprints: () =>
    apiError(422, 'too_many_sprints', `A project has at most ${OPEN_SPRINTS_CAP} open sprints.`),
  versionConflict: (version: number) =>
    apiError(409, 'version_conflict', 'This sprint has changed since you loaded it.', { version }),
};

type ReadableProject = { id: string; key: string; visibility: string };

// A sprint number from the path: anything that cannot be one is a sprint that is not there (M3 decision 4).
const sprintNumber = (raw: string): number | null => (/^[1-9][0-9]{0,8}$/.test(raw) ? Number(raw) : null);

// The project row, `for no key update`: every planning command and every create in the project wait for the one before (decision 3). It answers the row as it is now, under the lock (decision 37); with M7 in the tree it also selects `archived_at`.
export const lockProject = (trx: Kysely<DB>, projectId: string) =>
  trx.selectFrom('project').select(['id', 'key', 'visibility']).where('id', '=', projectId).forNoKeyUpdate().executeTakeFirstOrThrow();

// After the lock and stillActive: the caller still reads the project as it is now (else it is a missing project, unrecorded) and still holds `action` on it (else a plain 403, unrecorded, as stillActive answers a lost role). With M7: then `if (row.archived_at !== null) throw M7's project_archived`.
export function stillMay(access: Access, row: ReadableProject, action: 'plan' | 'read'): void {
  const project = subject('Project', { id: row.id, visibility: row.visibility as Visibility });
  if (!allowed(access.ability, 'read', project)) throw projectNotFound(); // the very refusal readableProject answers (visible-projects.ts)
  if (action !== 'read' && !allowed(access.ability, action, project)) throw forbidden();
}

// The MCP words (decision 26) are not sprint names (decision 13).
const RESERVED = new Set(['current', 'next', 'backlog']);
const reservedName = (name: string | undefined) => name !== undefined && RESERVED.has(name.trim().toLocaleLowerCase('en'));

// Plans the project's order and sprints. With IssueService, the only writer of `issue` and `issue_event`; the only writer of `sprint`.
@Injectable()
export class PlanningService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  async sprints(access: Access, projectKey: string): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    return sprintList(this.db, project.id);
  }

  async createSprint(access: Access, projectKey: string, input: CreateSprint): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    await this.mayPlan(access, project, 'sprint_created');
    if (reservedName(input.name)) throw validationFailed({ name: 'reserved' });
    return this.db.transaction().execute(async (trx) => {
      const locked = await lockProject(trx, project.id);
      await stillActive(trx, access, project.id);
      stillMay(access, locked, 'plan');
      const open = await trx
        .selectFrom('sprint')
        .select([sql<string>`end_date::text`.as('end'), sql<number>`end_date - start_date + 1`.as('days')])
        .where('project_id', '=', project.id)
        .where('ended_at', 'is', null)
        .orderBy('start_date', 'desc')
        .execute();
      if (open.length >= OPEN_SPRINTS_CAP) throw refuse.tooManySprints();
      const last = open[0];
      const { day } = await sql<{ day: string }>`select ${today}::text as day`
        .execute(trx)
        .then(({ rows }) => rows[0] ?? { day: '' });
      // The chain (decision 13): the first sprint names its day; every later one starts the day after the last ends.
      let start: string;
      if (last) {
        if (input.startDate !== undefined) throw validationFailed({ startDate: 'chained' });
        start = addDays(last.end, 1);
      } else {
        if (input.startDate === undefined) throw validationFailed({ startDate: 'required' });
        if (input.startDate < day) throw validationFailed({ startDate: 'too_small' });
        if (input.startDate > addDays(day, 365)) throw validationFailed({ startDate: 'too_big' });
        start = input.startDate;
      }
      const days = input.weeks !== undefined ? input.weeks * 7 : (last?.days ?? 14);
      const { next } = await trx
        .selectFrom('sprint')
        .select(sql<number>`coalesce(max(number), 0) + 1`.as('next'))
        .where('project_id', '=', project.id)
        .executeTakeFirstOrThrow();
      const { id } = await trx
        .insertInto('sprint')
        .values({
          project_id: project.id,
          number: next,
          name: input.name ?? `Sprint ${next}`,
          goal: input.goal ?? '',
          start_date: start,
          end_date: addDays(start, days - 1),
          created_by: access.caller.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(
        {
          action: 'sprint_created',
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'sprint', id },
          details: { projectId: project.id, number: next },
        },
        trx,
      );
      return sprintList(trx, project.id);
    });
  }

  async changeSprint(access: Access, projectKey: string, raw: string, input: ChangeSprint): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    const number = sprintNumber(raw);
    if (number === null) throw refuse.sprintNotFound();
    await this.mayPlan(access, project, 'sprint_changed', number);
    if (reservedName(input.name)) throw validationFailed({ name: 'reserved' });
    return this.db.transaction().execute(async (trx) => {
      const locked = await lockProject(trx, project.id);
      await stillActive(trx, access, project.id);
      stillMay(access, locked, 'plan');
      const sprint = await trx
        .selectFrom('sprint')
        .select([
          'id',
          'name',
          'goal',
          'version',
          'ended_at',
          sql<string>`start_date::text`.as('start'),
          sql<string>`end_date::text`.as('end'),
          sql<boolean>`start_date <= ${today}`.as('started'),
          sql<string>`${today}::text`.as('today'),
          sql<boolean>`exists (select from sprint e where e.project_id = sprint.project_id and e.ended_at is null and e.start_date < sprint.start_date)`.as('chained'),
        ])
        .where('project_id', '=', project.id)
        .where('number', '=', number)
        .executeTakeFirst();
      if (!sprint) throw refuse.sprintNotFound();
      if (sprint.ended_at !== null) throw refuse.sprintEnded();
      if (input.version !== sprint.version) throw refuse.versionConflict(sprint.version);

      // A moved start moves the whole sprint; a new end changes its length (decision 14).
      const start = input.startDate ?? sprint.start;
      const end = input.endDate ?? addDays(sprint.end, daysBetween(sprint.start, start));
      const fields: Record<string, string> = {};
      if (start !== sprint.start) {
        if (sprint.started) fields.startDate = 'started';
        else if (sprint.chained) fields.startDate = 'chained';
        else if (start < sprint.today) fields.startDate = 'too_small';
        else if (start > addDays(sprint.today, 365)) fields.startDate = 'too_big';
      }
      if (end < start || end < sprint.today) fields.endDate = 'too_small';
      else if (daysBetween(start, end) >= 28) fields.endDate = 'too_big';
      if (Object.keys(fields).length > 0) throw validationFailed(fields);

      const changed = (
        [
          ['name', input.name !== undefined && input.name !== sprint.name],
          ['goal', input.goal !== undefined && input.goal !== sprint.goal],
          ['startDate', start !== sprint.start],
          ['endDate', end !== sprint.end],
        ] as const
      ).flatMap(([field, differs]) => (differs ? [field] : []));
      if (changed.length === 0) return sprintList(trx, project.id);

      await trx
        .updateTable('sprint')
        .set((eb) => ({
          name: input.name ?? sprint.name,
          goal: input.goal ?? sprint.goal,
          start_date: start,
          end_date: end,
          version: eb('version', '+', 1),
        }))
        .where('id', '=', sprint.id)
        .execute();
      // The rest of the chain moves by the same days, so it stays whole.
      const shift = daysBetween(sprint.end, end);
      const shifted =
        shift === 0
          ? 0
          : (
              await sql`
                update sprint set start_date = start_date + ${shift}::int, end_date = end_date + ${shift}::int, version = version + 1
                where project_id = ${project.id} and ended_at is null and id <> ${sprint.id} and start_date > ${sprint.start}::date`.execute(trx)
            ).numAffectedRows;
      await this.audit.record(
        {
          action: 'sprint_changed',
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'sprint', id: sprint.id },
          // How many later sprints moved with it (decision 14): no date changes without a record.
          details: { projectId: project.id, number, fields: [...changed], shifted: Number(shifted ?? 0) },
        },
        trx,
      );
      return sprintList(trx, project.id);
    });
  }

  // Readable without the right (a Viewer, a read token): 403, recorded before any lock is taken (decision 20).
  private async mayPlan(
    access: Access,
    project: ReadableProject,
    action: Extract<AuditAction, 'sprint_created' | 'sprint_changed' | 'sprint_ended'>,
    number?: number,
  ): Promise<void> {
    const row = subject('Project', { id: project.id, visibility: project.visibility as Visibility });
    if (allowed(access.ability, 'plan', row)) return;
    await this.audit.record({
      action,
      outcome: 'denied',
      ...byCaller(access.caller),
      target: { type: 'project', id: project.id },
      details: { projectId: project.id, ...(number === undefined ? {} : { number }) },
    } as Parameters<AuditLogService['record']>[0]);
    throw forbidden();
  }
}
```

(The `as Parameters<…>` cast is there because `details` of a union of three actions does not narrow on a variable `action`; if the implementer finds a cast-free form that the type checker accepts, prefer it.)

New file:

```ts
// apps/api/src/issues/planning.controller.ts
import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  type ChangeSprint,
  changeSprintSchema,
  type CreateSprint,
  createSprintSchema,
  type SprintList,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { PlanningService } from './planning.service.js';

// Sprints by number under their project, so a hidden project answers like a missing one first (decision 23).
@Controller('projects/:key')
export class PlanningController {
  constructor(private readonly planning: PlanningService) {}

  @Get('sprints')
  sprints(@CurrentAccess() access: Access, @Param('key') key: string): Promise<SprintList> {
    return this.planning.sprints(access, key);
  }

  @Post('sprints')
  createSprint(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(createSprintSchema)) body: CreateSprint,
  ): Promise<SprintList> {
    return this.planning.createSprint(access, key, body);
  }

  @Patch('sprints/:number')
  changeSprint(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('number') number: string,
    @Body(new ZodPipe(changeSprintSchema)) body: ChangeSprint,
  ): Promise<SprintList> {
    return this.planning.changeSprint(access, key, number, body);
  }
}
```

Task 5 adds `@Post('order') @HttpCode(200) place(…)` with `@Body(new ZodPipe(placeIssuesSchema))`, and Task 6 adds `@Post('sprints/:number/end') @HttpCode(200) endSprint(…)`, both in the same shape as the routes above. `app.module.ts`: `PlanningController` in `controllers`, `PlanningService` in `providers`.

Not run: the zone expression and its guard through `pg_timezone_names` (pinned by `uses the organisation's time zone for today`); `numAffectedRows` of a raw `sql` update (a `bigint`, hence `Number`; pinned by `moves later sprints when an end day changes`); `date - date` answering an integer through node-postgres (pinned by the chained length); writing a `YYYY-MM-DD` string into a `date` column through Kysely (pinned by the first case).

Edge cases this task pins: the chain's first day today, a day in the past, a day more than a year ahead, a reserved name, a chained start, the shifted count, the eleventh sprint, numbers after an ended one, a moved end shifting later sprints, a moved first start, a started or chained start, 28 days, an unchanged change, a stale version, a number that cannot be one, an ended sprint, the tally with a deleted issue and no sizes, the zone of the organisation, a Viewer.

- [ ] **Step 4: Run the tests**

Run: as Task 3 Step 4, plus `pnpm --filter @wilco/api test`.
Expected: all pass; `access-agreement.e2e-spec.ts` unchanged (the SQL twin reads no `plan`). Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/access/ability.ts`, `apps/api/src/access/ability-matrix.spec.ts`, `apps/api/test/support/access-matrix.ts`, `apps/api/src/audit/**`, `apps/api/src/issues/{sprint-settle.ts,sprint-settle.spec.ts,planning.service.ts,planning.controller.ts}`, `apps/api/src/app.module.ts`, `apps/api/test/sprints.e2e-spec.ts`. Suggested message: `feat(api): plan sprints: the plan right, sprint routes and their audit entries`.

---

### Task 5: Placing issues: the one order and a sprint's membership (group A)

**Files:**
- Create: `apps/api/test/issues-order.e2e-spec.ts`
- Modify: `apps/api/src/issues/planning.service.ts` (`place`, `neighbours`, `openSprint`, `rebalance`), `apps/api/src/issues/planning.controller.ts` (the `order` route), `apps/api/src/issues/sprint-settle.ts` (`inBacklog`), `apps/api/src/issues/issue.service.ts` (`actorColumns` and `json` move out; `create` takes the lock through `lockProject`, decision 37), `apps/api/test/support/fleet.ts` (`place`, `planSprint`)
- Create: `apps/api/src/issues/history-rows.ts` (`actorColumns` and `json` moved from `issue.service.ts`, which imports them back; `sprint-settle.ts` and `planning.service.ts` import them too, so no module imports `issue.service.ts` for them and no import cycle forms)

**Interfaces:**
- Consumes: Task 4's `PlanningService`, `lockProject`, `sprintList`; `parseIssueKey`; `Denied` and `refusals`; `generateNKeysBetween` (`fractional-indexing` 4.0.0: deterministic, throws when `a >= b`); the contracts' `PlaceIssues`, `PlacedIssues`.
- Produces: `PlanningService.place` (decisions 3 to 8, 11, 19, 20), `POST /projects/:key/order`, `inBacklog` (the backlog predicate, decision 18, reused by Task 7), `RANK_REBALANCE_LENGTH`, test helpers `place(f, body, who?)` and `planSprint(f, body?)`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/test/issues-order.e2e-spec.ts (the frame and the first cases whole; the rest by name below, in the same style)
import { type Issue, placedIssuesSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, eventRows, one, rows } from './support/db.js';
import { createIssue, day, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('placing issues', () => {
  let f: Fleet;
  let issues: Issue[];
  const order = async () =>
    (await rows(sql<{ key: string }>`select 'FLT-' || number as key from issue where project_id = ${f.fleet.id}::uuid and deleted_at is null order by rank`)).map((row) => row.key);
  const place = (body: object, who = f.anna) => client(f.app, who).post('/projects/FLT/order', body);

  beforeAll(async () => {
    f = await startFleet();
    issues = [];
    for (const title of ['Sync stalls when the device clock changes', 'Crew switcher in the header', 'Read-only tokens for assistants', 'Photo upload from the job sheet', 'Dark map style'])
      issues.push(await createIssue(f, { title }));
    await client(f.app, f.anna).post('/projects/FLT/sprints', { startDate: await day(0), weeks: 2 }).expect(201);
    await client(f.app, f.anna).post('/projects/FLT/sprints', {}).expect(201);
  });
  afterAll(() => f.app.close());

  it('places issues right before and right after an anchor, in the order sent', async () => {
    expect(await order()).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5']);
    const { body } = await place({ keys: ['FLT-4', 'FLT-5'], before: 'FLT-2' }).expect(200);
    expect(placedIssuesSchema.parse(body)).toEqual({ issues: [{ key: 'FLT-4', sprint: null }, { key: 'FLT-5', sprint: null }] });
    expect(await order()).toEqual(['FLT-1', 'FLT-4', 'FLT-5', 'FLT-2', 'FLT-3']);
    await place({ keys: ['FLT-1'], after: 'FLT-3' }).expect(200);
    expect(await order()).toEqual(['FLT-4', 'FLT-5', 'FLT-2', 'FLT-3', 'FLT-1']);
  });

  it("writes one rank row per moved issue under the caller's request, and keeps version and updated_at", async () => {
    const before = await one(sql<{ version: number; updated_at: Date }>`select version, updated_at from issue where id = ${issues[1]!.id}::uuid`);
    const seen = (await eventRows(issues[1]!.id)).length;
    await place({ keys: ['FLT-2', 'FLT-3'], before: 'FLT-4' }).expect(200);
    const after = await one(sql<{ version: number; updated_at: Date }>`select version, updated_at from issue where id = ${issues[1]!.id}::uuid`);
    expect(after).toEqual(before);
    const [row] = (await eventRows(issues[1]!.id)).slice(seen);
    expect(row).toMatchObject({ kind: 'field_changed', field_key: 'rank', actor_kind: 'user', actor_id: f.anna.userId, via: 'web', old_display: null, new_display: 'before FLT-4' });
    expect(typeof row?.old_value).toBe('string');
    const [third] = (await eventRows(issues[2]!.id)).slice(-1);
    expect(third).toMatchObject({ field_key: 'rank', new_display: 'after FLT-2', request_id: row?.request_id });
  });
});
```

The other cases of the file:

- `writes nothing for a move that leaves the issues where they are`: place `['FLT-2', 'FLT-3']` `before: 'FLT-4'` again → 200, no new `issue_event` row, ranks byte for byte the same.
- `places at the top and the bottom of the backlog and of a sprint`: put FLT-1 and FLT-2 into sprint 1 (`{ keys, sprint: 1 }`), then `{ keys: ['FLT-2'], sprint: 1, at: 'top' }` → in sprint 1's list FLT-2 is first; `{ keys: ['FLT-5'], sprint: null, at: 'top' }` → FLT-5 is the first backlog issue (an issue of a sprint may sit above it in the whole order); `{ keys: ['FLT-3'], sprint: null, at: 'bottom' }` → the last backlog issue; the history displays read `top of Sprint 1`, `top of the backlog`, `bottom of the backlog`.
- `places into an empty sprint after the whole order`: `{ keys: ['FLT-4'], sprint: 2, at: 'top' }` with sprint 2 empty → FLT-4's rank is above every other rank of the project, deleted issues' included.
- `moves issues into a sprint and back, and writes the sprint row with frozen names`: `{ keys: ['FLT-3'], sprint: 2 }` → answer `sprint: { number: 2, name: 'Sprint 2' }`, order unchanged, one `field_changed` row `sprint` with `old_value null`, `new_value` the sprint id as JSON, `old_display null`, `new_display 'Sprint 2'`; rename sprint 2 to "Sprint two" (PATCH), move it back with `sprint: null` → the new row reads `old_display 'Sprint two'`, `new_display null`; the first row still says `Sprint 2`.
- `writes both rows for a move into a sprint at a place, sprint first`: one request, two rows per issue, in that order, one `request_id`.
- `refuses to change the sprint of a done issue` (decision 38): a closed issue in sprint 1 sent to sprint 2 and to the backlog (`sprint: null`), and a closed issue in no sprint sent to sprint 1 → each 422 `fields: { keys: 'done' }`; nothing written; the same closed issue moved with only a place (`{ keys, after }`, no `sprint`) → 200 (the API may reorder it; no screen offers it).
- `refuses a key twice even when a caller skips the contract` (decision 41): `app.get(PlanningService).place(access, 'FLT', { keys: ['FLT-1', 'FLT-1'], after: 'FLT-3' })` called directly with Anna's access (built as `mcp-write.e2e-spec.ts` builds one, or through the test-only `accessFor(f, f.anna)` helper if the support has it: Task 0 says) → rejects with 422 `fields: { keys: 'repeated' }`; no `issue_event` row.
- `takes an epic like any issue` (decision 22): an Epic-type issue moved into sprint 1 → 200.
- `refuses an anchor that is deleted, unknown, in another project, or among the moved issues`: `before: 'FLT-99'`, `before: 'HRB-1'` (HRB exists, Anna's), a deleted issue (`deleted_at` set as the migration role), `{ keys: ['FLT-1'], after: 'FLT-1' }` → each 422 `validation_failed` with `fields: { before | after: 'unknown' }`; nothing written.
- `refuses a key that is missing, deleted or of another project`: → 422 `fields: { keys: 'unknown' }`; nothing written, no partial move (the other keys of the request kept their ranks).
- `refuses an unknown sprint as a field and an ended one as 409`: `sprint: 99` → 422 `fields: { sprint: 'unknown' }`; a `pastSprint(…, ended: true)` → 409 `sprint_ended`.
- `refuses a Viewer 403 and records the first refused issue once`: Piotr as Viewer of a private HRB (created private as in Task 4's frame) moving real keys `HRB-1` after `HRB-2` (a malformed or unknown key answers 422 before the right is asked, and is not recorded) → 403, one `audit_log` row `issue_updated` denied with `{ key: 'HRB-1' }`, nothing written.
- `rebalances long keys and keeps the order` (its own `describe` on a fresh `startFleet()` with three issues, `a0`, `a1`, `a2`): as the migration role set FLT-1's rank to `a0` followed by 67 `V` and FLT-2's to `a0` followed by 66 `V` and one `W` (two valid keys that share 68 characters, so any key between them is longer than 64); place FLT-3 `after: 'FLT-1'` → afterwards every rank of the project is at most 4 characters, the order is FLT-1, FLT-3, FLT-2, FLT-3's history row's `new_value` is its rank after the rebalance, and no other issue got a history row.
- `keeps 500 when the lock is skipped` is not a case: M3 decision 38 stands and Task 9 covers concurrency.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e issues-order`
Expected: FAIL: `POST /projects/FLT/order` answers 404 (no route).

- [ ] **Step 3: Implement**

`history-rows.ts`: `json` and `actorColumns` exactly as they are in `issue.service.ts` today (with their comments), exported; `issue.service.ts` imports them from there and loses its two definitions.

`lockProject` moves from `planning.service.ts` to `sprint-settle.ts` now (Task 6 found it there), and `IssueService.create` uses it instead of its inline `for no key update` select (decision 37: moves and creates serialise through one function); right after its `stillActive`, `create` re-asks its own check with the locked row (`allowed(access.ability, 'create', subject('Issue', { projectId: locked.id, projectVisibility: locked.visibility }))`, a project no longer readable answering `project_not_found`, a lost right a plain 403). `issue-create` and `access-races` e2e files pass unchanged; Task 9 pins the visibility case.

`sprint-settle.ts`, added:

```ts
// The backlog (decision 18): live, unfinished, and in no sprint that is still open. Over `issue` unaliased.
export const inBacklog = sql<SqlBool>`(issue.deleted_at is null and issue.resolved_at is null and (issue.sprint_id is null or exists (select from sprint s where s.id = issue.sprint_id and s.ended_at is not null)))`;
```

`planning.service.ts`, added (imports: `type PlaceIssues`, `type PlacedIssues` from the contracts; `generateNKeysBetween` from `fractional-indexing`; `type SqlBool` from kysely; `Denied` from the audit service; `actorColumns`, `json` from `./history-rows.js`; `parseIssueKey` from `./issue-key.js`; `inBacklog` from `./sprint-settle.js`):

```ts
// A key longer than this is rewritten with the whole project's order (decision 8).
export const RANK_REBALANCE_LENGTH = 64;

type Moving = {
  id: string;
  number: number;
  rank: string;
  sprint_id: string | null;
  sprint_number: number | null;
  sprint_name: string | null;
  sprint_ended: boolean;
  done: boolean;
};
// The list a body moves issues into: a sprint, or the backlog (null).
type Target = { id: string; number: number; name: string } | null;
type Between = { low: string | null; high: string | null; words: string };
type Project = { id: string; key: string; visibility: string };

  // inside the class:
  // Moves issues as one block next to one anchor and, with `sprint`, into a sprint or the backlog, writing a rank row and a sprint row per issue that changed; never `version` or `updated_at` (decisions 3 to 8, 19).
  async place(access: Access, projectKey: string, input: PlaceIssues): Promise<PlacedIssues> {
    const project = await readableProject(this.db, access, projectKey);
    // A key of another project is not an issue of this one: the answer for a missing key.
    const numberOf = (key: string, field: string): number => {
      const parsed = parseIssueKey(key);
      if (!parsed || parsed.projectKey !== project.key) throw validationFailed({ [field]: 'unknown' });
      return parsed.number;
    };
    const numbers = input.keys.map((key) => numberOf(key, 'keys'));
    // The one write path refuses one issue twice itself: a caller may skip the contracts (decision 41).
    if (new Set(numbers).size !== numbers.length) throw validationFailed({ keys: 'repeated' });
    const anchorField = input.before !== undefined ? 'before' : input.after !== undefined ? 'after' : undefined;
    const anchor = anchorField === undefined ? undefined : { field: anchorField, number: numberOf(input[anchorField] ?? '', anchorField) };

    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const locked = await lockProject(trx, project.id);
        await stillActive(trx, access, project.id);
        // A project made private while this waited: a missing project now (decision 37).
        stillMay(access, locked, 'read');
        const found = await trx
          .selectFrom('issue')
          .leftJoin('sprint', 'sprint.id', 'issue.sprint_id')
          .select([
            'issue.id',
            'issue.number',
            'issue.rank',
            'issue.sprint_id',
            'sprint.number as sprint_number',
            'sprint.name as sprint_name',
            sql<boolean>`sprint.ended_at is not null`.as('sprint_ended'),
            sql<boolean>`issue.resolved_at is not null`.as('done'),
          ])
          .where('issue.project_id', '=', project.id)
          .where('issue.deleted_at', 'is', null)
          .where(sql<SqlBool>`issue.number = any(${numbers}::int[])`)
          .execute();
        const moving: Moving[] = [];
        for (const number of numbers) {
          const row = found.find((issue) => issue.number === number);
          if (!row) throw validationFailed({ keys: 'unknown' });
          moving.push(row);
        }
        for (const row of moving)
          if (!allowed(access.ability, 'update', subject('Issue', { id: row.id, projectId: project.id, projectVisibility: locked.visibility as Visibility })))
            throw new Denied({
              action: 'issue_updated',
              outcome: 'denied',
              ...byCaller(access.caller),
              target: { type: 'issue', id: row.id },
              details: { key: `${project.key}-${row.number}` },
            });

        const target = input.sprint === undefined ? undefined : await openSprint(trx, project.id, input.sprint);
        const ids = moving.map((row) => row.id);
        const between = await neighbours(trx, project, ids, input.at, anchor, target);
        // Decision 7: when the rows strictly between the neighbours are exactly the moved ones in this order, they keep their keys.
        let ranks: string[] | null = null;
        if (between) {
          const { rows: inGap } = await sql<{ id: string }>`
            select id from issue
            where project_id = ${project.id}
              and (${between.low}::text is null or rank > ${between.low})
              and (${between.high}::text is null or rank < ${between.high})
            order by rank`.execute(trx);
          const inPlace = inGap.length === ids.length && inGap.every((row, i) => row.id === ids[i]);
          if (!inPlace) ranks = generateNKeysBetween(between.low, between.high, ids.length);
        }
        // An issue of an ended sprint is already in the backlog (decision 18): sending it there changes nothing.
        const movesSprint = (row: Moving): boolean =>
          target !== undefined &&
          (target === null ? row.sprint_id !== null && !row.sprint_ended : row.sprint_id !== target.id);
        const sprintAfter = (row: Moving): string | null => (movesSprint(row) ? (target?.id ?? null) : row.sprint_id);
        // A done issue stays in the sprint it was done in (decision 38).
        if (moving.some((row) => row.done && movesSprint(row))) throw validationFailed({ keys: 'done' });

        if (ranks !== null || moving.some(movesSprint)) {
          const newRanks = moving.map((row, i) => ranks?.[i] ?? row.rank);
          await sql`
            update issue set rank = v.rank, sprint_id = v.sprint_id
            from unnest(${ids}::uuid[], ${newRanks}::text[], ${moving.map(sprintAfter)}::uuid[]) as v(id, rank, sprint_id)
            where issue.id = v.id`.execute(trx);
          if (ranks?.some((rank) => rank.length > RANK_REBALANCE_LENGTH)) {
            await rebalance(trx, project.id);
            const fresh = await trx.selectFrom('issue').select(['id', 'rank']).where(sql<SqlBool>`id = any(${ids}::uuid[])`).execute();
            ranks = moving.map((row) => fresh.find((issue) => issue.id === row.id)?.rank ?? row.rank);
          }
          const by = { ...actorColumns(access.caller), project_id: project.id, kind: 'field_changed' };
          const history = moving.flatMap((row, i) => [
            ...(movesSprint(row)
              ? [{
                  ...by,
                  issue_id: row.id,
                  field_key: 'sprint',
                  old_value: json(row.sprint_id),
                  new_value: json(target?.id ?? null),
                  // An ended sprint's issue was in the backlog: it is shown as coming from there.
                  old_display: row.sprint_ended ? null : row.sprint_name,
                  new_display: target?.name ?? null,
                }]
              : []),
            ...(ranks !== null && between
              ? [{
                  ...by,
                  issue_id: row.id,
                  field_key: 'rank',
                  old_value: json(row.rank),
                  new_value: json(ranks[i]),
                  old_display: null,
                  new_display: i === 0 ? between.words : `after ${project.key}-${moving[i - 1]?.number}`,
                }]
              : []),
          ]);
          if (history.length > 0) await trx.insertInto('issue_event').values(history).execute();
        }
        return {
          issues: moving.map((row) => ({
            key: `${project.key}-${row.number}`,
            sprint: movesSprint(row)
              ? (target === null || target === undefined ? null : { number: target.number, name: target.name })
              : row.sprint_number !== null && row.sprint_name !== null && !row.sprint_ended
                ? { number: row.sprint_number, name: row.sprint_name }
                : null,
          })),
        };
      }),
    );
  }
```

Module functions in the same file:

```ts
// The sprint a body names by number (decision 23): unknown is a field error, ended is 409.
async function openSprint(trx: Kysely<DB>, projectId: string, number: number | null): Promise<Target> {
  if (number === null) return null;
  const sprint = await trx
    .selectFrom('sprint')
    .select(['id', 'number', 'name', 'ended_at'])
    .where('project_id', '=', projectId)
    .where('number', '=', number)
    .executeTakeFirst();
  if (!sprint) throw validationFailed({ sprint: 'unknown' });
  if (sprint.ended_at !== null) throw refuse.sprintEnded();
  return { id: sprint.id, number: sprint.number, name: sprint.name };
}

// Where the block goes (decisions 3, 4): the anchor's rank and its neighbour, both read under the project lock, among every row of the project but the moved ones (deleted rows keep their ranks: the unique key covers them). Null: no place was sent, the order is kept.
async function neighbours(
  trx: Kysely<DB>,
  project: Project,
  ids: readonly string[],
  at: 'top' | 'bottom' | undefined,
  anchor: { field: 'before' | 'after'; number: number } | undefined,
  target: Target | undefined,
): Promise<Between | null> {
  const others = sql<SqlBool>`issue.project_id = ${project.id} and not (issue.id = any(${ids}::uuid[]))`;
  const below = async (rank: string) =>
    (await sql<{ rank: string }>`select rank from issue where ${others} and rank < ${rank} order by rank desc limit 1`.execute(trx)).rows[0]?.rank ?? null;
  const above = async (rank: string) =>
    (await sql<{ rank: string }>`select rank from issue where ${others} and rank > ${rank} order by rank limit 1`.execute(trx)).rows[0]?.rank ?? null;

  if (anchor) {
    const row = await trx
      .selectFrom('issue')
      .select('rank')
      .where('project_id', '=', project.id)
      .where('number', '=', anchor.number)
      .where('deleted_at', 'is', null)
      .where(sql<SqlBool>`not (id = any(${ids}::uuid[]))`)
      .executeTakeFirst();
    if (!row) throw validationFailed({ [anchor.field]: 'unknown' });
    const key = `${project.key}-${anchor.number}`;
    return anchor.field === 'before'
      ? { low: await below(row.rank), high: row.rank, words: `before ${key}` }
      : { low: row.rank, high: await above(row.rank), words: `after ${key}` };
  }
  if (at === undefined) return null;
  const inList = target ? sql<SqlBool>`issue.sprint_id = ${target.id} and issue.deleted_at is null` : inBacklog;
  const words = `${at} of ${target ? target.name : 'the backlog'}`;
  const { rows } = await sql<{ rank: string }>`
    select rank from issue where ${others} and ${inList}
    order by rank ${sql.raw(at === 'top' ? 'asc' : 'desc')} limit 1`.execute(trx);
  const edge = rows[0]?.rank;
  if (edge === undefined) {
    // An empty list: after the last issue of the whole order, where a new issue would go (decision 4).
    const last = (await sql<{ rank: string }>`select rank from issue where ${others} order by rank desc limit 1`.execute(trx)).rows[0]?.rank ?? null;
    return { low: last, high: null, words };
  }
  return at === 'top' ? { low: await below(edge), high: edge, words } : { low: edge, high: await above(edge), words };
}

// Short, evenly spread keys for the whole project in its current order (decision 8): the order does not change, so no history and no version. ponytail: every row of the project in one statement; a window around the long keys if it is ever measured slow.
async function rebalance(trx: Kysely<DB>, projectId: string): Promise<void> {
  const rows = await trx.selectFrom('issue').select('id').where('project_id', '=', projectId).orderBy('rank').execute();
  const keys = generateNKeysBetween(null, null, rows.length);
  await sql`
    update issue set rank = v.rank
    from unnest(${rows.map((row) => row.id)}::uuid[], ${keys}::text[]) as v(id, rank)
    where issue.id = v.id`.execute(trx);
}
```

`planning.controller.ts`: the `order` route of Task 4's listing. `test/support/fleet.ts`: `place(f, body, who = f.anna)` posts to `/projects/FLT/order` and parses `placedIssuesSchema`; `planSprint(f, body = {})` posts to `/projects/FLT/sprints`.

Not run: the comparison of a text parameter with the `collate "C"` column (the column's implicit collation wins over a parameter's default; pinned by every ordering case), the update of several ranks at once (pinned by `places issues right before …`, which hands FLT-4 and FLT-5 keys between FLT-1 and FLT-2 while both leave theirs), `generateNKeysBetween` with a `null` end (pinned by the empty-sprint case).

Edge cases this task pins: a block of two, an anchor before and after, both ends of the backlog and of a sprint, an empty sprint, a move that changes nothing, a sprint change without a place, both rows in one request, a done issue's sprint kept, a key twice past the contract, an epic, an anchor deleted, unknown, of another project or moved itself, a key missing, an unknown or ended sprint, a Viewer, a rebalance.

- [ ] **Step 4: Run the tests**

Run: as Task 4 Step 4.
Expected: all pass; `write-path.spec.ts` unchanged and green (the writes are under `src/issues/`). Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/issues/{planning.service.ts,planning.controller.ts,sprint-settle.ts,issue.service.ts,history-rows.ts}`, `apps/api/test/issues-order.e2e-spec.ts`, `apps/api/test/support/fleet.ts`. Suggested message: `feat(api): place issues in the one order and in sprints, with history`.

---

### Task 6: Sprints end by themselves, and early on request (group A)

**Files:**
- Create: `apps/api/test/sprint-end.e2e-spec.ts`
- Modify: `apps/api/src/issues/sprint-settle.ts` (`lockProject` is here since Task 5; `systemColumns`, `carryOver`, `settleIn`, `settleSprints`), `apps/api/src/issues/history-rows.ts` (`systemColumns`), `apps/api/src/issues/planning.service.ts` (`endSprint`; `settleIn` in every command, `settleSprints` in `sprints`), `apps/api/src/issues/planning.controller.ts` (the `end` route), `apps/api/src/audit/audit-log.service.ts` (`AuditEntry.origin.via` takes `'automation'`, decision 17), `apps/api/src/issues/write-path.spec.ts` (`sprint-settle.ts` joins the expected writers)

**Interfaces:**
- Consumes: Tasks 4 and 5; `AuditLogService.record(entry, trx)`; `RequestOrigin` (widened for the system entry); PostgreSQL 18's `RETURNING old.*`.
- Produces:

```ts
// issues/history-rows.ts
export const systemColumns: (requestId: string) => { actor_kind: 'system'; actor_id: null; via: 'automation'; credential_kind: null; credential_id: null; client_name: null; request_id: string };
// issues/sprint-settle.ts
export const lockProject: (trx: Kysely<DB>, projectId: string) => Promise<{ id: string; key: string; visibility: string }>; // since Task 5; + archived_at with M7
export function settleIn(trx: Kysely<DB>, audit: AuditLogService, projectId: string): Promise<void>;   // holds the lock; writes as the system
export function settleSprints(db: Kysely<DB>, audit: AuditLogService, projectId: string): Promise<void>; // takes it only when due
// PlanningService.endSprint(access, projectKey, number): Promise<SprintList>; POST /projects/:key/sprints/:number/end
```

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/test/sprint-end.e2e-spec.ts (the frame and the first case)
import { sprintListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { auditRows, eventRows, rows } from './support/db.js';
import { createIssue, day, type Fleet, pastSprint, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('a sprint whose last day has passed', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f.app.close());

  it('moves unfinished issues to the next sprint and leaves done ones', async () => {
    const first = await pastSprint(f, { number: 1, start: await day(-20), end: await day(-7) });
    const second = await pastSprint(f, { number: 2, start: await day(-6), end: await day(7) });
    const open = await createIssue(f, { title: 'Sync stalls when the device clock changes' });
    const done = await createIssue(f, { title: 'Crew switcher in the header' });
    await client(f.app, f.anna)
      .post(`/issues/${done.key}/transition`, { version: done.version, toStatusId: f.status('Done').id })
      .expect(200);
    await rows(sql`update issue set sprint_id = ${first.id}::uuid where id = any(${[open.id, done.id]}::uuid[])`);

    const list = sprintListSchema.parse((await client(f.app, f.anna).get('/projects/FLT/sprints').expect(200)).body);
    expect(list.sprints.map((sprint) => sprint.number)).toEqual([2]);
    expect(list.lastEnded).toEqual({ number: 1, name: 'Sprint 1', endDate: await day(-7) });
    const held = await rows(sql<{ id: string; sprint_id: string }>`select id, sprint_id from issue where id = any(${[open.id, done.id]}::uuid[])`);
    expect(Object.fromEntries(held.map((row) => [row.id, row.sprint_id]))).toEqual({ [open.id]: second.id, [done.id]: first.id });
    const [row] = (await eventRows(open.id)).filter((event) => event.field_key === 'sprint');
    expect(row).toMatchObject({
      kind: 'field_changed',
      actor_kind: 'system',
      actor_id: null,
      via: 'automation',
      credential_kind: null,
      client_name: null,
      old_display: 'Sprint 1',
      new_display: 'Sprint 2',
      meta: { sprintEnded: 1 },
    });
    const [entry] = await auditRows('sprint_ended');
    expect(entry).toMatchObject({ actor_kind: 'system', actor_id: null, via: 'automation', ip: null, user_agent: null, target_id: first.id, request_id: row?.request_id });
    expect(entry?.details).toEqual({ projectId: f.fleet.id, number: 1, early: false, moved: 1, shifted: 0 });
  });
});
```

`test/sprint-end.e2e-spec.ts`, every case on a fresh `startFleet()` (each `describe` its own), with `pastSprint` and `day(n)` from Task 3, issues put into sprints with Task 5's `place` while still open and closed afterwards (a done issue's sprint cannot change: decision 38), or by SQL for a sprint already in the past:

- `moves unfinished issues to the next sprint and leaves done ones`: sprint 1 from `day(-20)` to `day(-7)` (open), sprint 2 from `day(-6)` to `day(7)`; FLT-1 open and FLT-2 closed (moved through `transition`) in sprint 1. `GET /projects/FLT/sprints` → sprint 1 is gone from `sprints`, `lastEnded` is `{ number: 1, name: 'Sprint 1', endDate: day(-7) }`; FLT-1's `sprint_id` is sprint 2's, FLT-2's is still sprint 1's. FLT-1's new history row: `kind 'field_changed'`, `field_key 'sprint'`, `actor_kind 'system'`, `actor_id null`, `via 'automation'`, `credential_kind null`, `client_name null`, `old_display 'Sprint 1'`, `new_display 'Sprint 2'`, `meta { sprintEnded: 1 }`, a `request_id` that is not the GET's. One `audit_log` row `sprint_ended`, `actor_kind 'system'`, `actor_id null`, `via 'automation'`, ip and user agent null (not the GET's), target sprint 1, details `{ projectId, number: 1, early: false, moved: 1, shifted: 0 }`, the same `request_id` as the history row. Sprint 1's `version` went up by one.
- `moves them to the backlog when no sprint follows`: only sprint 1, ended yesterday → FLT-1's `new_display null`, `new_value null`, and FLT-1 is in `GET /projects/FLT/issues?sprint=backlog` (after Task 7; until then assert `sprint_id` is null).
- `writes one row per issue however many sprints ended meanwhile`: sprints 1 (`day(-40)` to `day(-28)`) and 2 (`day(-27)` to `day(-14)`) open, sprint 3 from `day(-13)` to `day(0)`; FLT-1 in sprint 1, FLT-2 in sprint 2 → one row each, FLT-1 `Sprint 1 → Sprint 3`, FLT-2 `Sprint 2 → Sprint 3`; both sprints ended; two audit rows with `moved: 1` each.
- `ends a sprint whose last day is today only tomorrow`: a sprint ending `day(0)` stays open and `active`.
- `settles nothing and writes nothing when nothing is due`: two GETs → no new `audit_log` or `issue_event` row.
- `settles inside a planning command, and a refusal rolls the settle back with it`: a sprint ending `day(-1)` still open; `place` into it → 409 `sprint_ended` (the settle ran first, in the command's transaction, and ended it); the refusal rolled that transaction back, so the sprint still has `ended_at null` and no row was written; the next `GET /projects/FLT/sprints` settles it (one row per issue, one audit row). A refusal never leaves half a settle.
- `ends a sprint early and starts the next one today`: sprint 1 active from `day(-3)` (`pastSprint`, ending `day(10)`), sprint 2 chained from `day(11)` to `day(24)`, sprint 3 from `day(25)` to `day(31)`; FLT-1 open and FLT-2 closed in sprint 1 → `POST /projects/FLT/sprints/1/end` → 200; sprint 1 `end_date = day(0)` and ended; sprint 2 runs `day(0)` to `day(13)` (`state: 'active'`), sprint 3 `day(14)` to `day(20)` (moved 11 days earlier); FLT-1 in sprint 2 with a history row by Anna (`actor_kind 'user'`, `via 'web'`, `request_id` the request's); FLT-2 still in sprint 1; audit `sprint_ended` with `actor_kind 'user'` and details `{ projectId, number: 1, early: true, moved: 1, shifted: 2 }` (sprints 2 and 3 moved earlier: decision 14).
- `ends early with no next sprint, and its issues go to the backlog`.
- `refuses to end a planned or an ended sprint`: 409 `sprint_not_active` for each; nothing written.
- `refuses a Viewer 403 and records sprint_ended denied once`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e sprint-end`
Expected: FAIL (nothing settles; no `end` route).

- [ ] **Step 3: Implement**

`history-rows.ts`, added:

```ts
// The system's columns of a history row (decision 17): no person, no credential, the automation channel, one request per settle.
export const systemColumns = (requestId: string) => ({
  actor_kind: 'system',
  actor_id: null,
  via: 'automation',
  credential_kind: null,
  credential_id: null,
  client_name: null,
  request_id: requestId,
});
```

`audit-log.service.ts`: `AuditEntry.origin` becomes `Omit<RequestOrigin, 'via'> & { via: Via | 'automation' }` (the table's check accepts it; only the settle writes it).

`sprint-settle.ts`, added (imports: `randomUUID` from `node:crypto`; `type SqlBool`; `type AuditEntry`, `type AuditLogService` from `../audit/audit-log.service.js`; `json`, `systemColumns` and, for the `HistoryActor` type only, `type actorColumns` from `./history-rows.js`; `lockProject` is already in this file since Task 5):

```ts
type Ending = { id: string; number: number; name: string };
type HistoryActor = ReturnType<typeof actorColumns> | ReturnType<typeof systemColumns>;

// Ends `ended` and moves their unfinished live issues (resolved_at is null, decision 16) to `next`, or to the backlog when it is null, one history row per issue under `by`; done issues stay where they were done. The caller holds the project lock.
export async function carryOver(
  trx: Kysely<DB>,
  audit: AuditLogService,
  projectId: string,
  ended: readonly Ending[],
  next: { id: string; name: string } | null,
  by: HistoryActor,
  entry: Pick<AuditEntry, 'actor' | 'origin'>,
  early: boolean,
  shifted: number, // planned sprints an early end moved earlier; 0 for a settle
): Promise<void> {
  const ids = ended.map((sprint) => sprint.id);
  // PostgreSQL 18 answers the row as it was before the update as `old`.
  const { rows: moved } = await sql<{ id: string; from_sprint: string }>`
    update issue set sprint_id = ${next?.id ?? null}
    where project_id = ${projectId} and sprint_id = any(${ids}::uuid[]) and resolved_at is null and deleted_at is null
    returning issue.id, old.sprint_id as from_sprint`.execute(trx);
  const of = new Map(ended.map((sprint) => [sprint.id, sprint]));
  if (moved.length > 0)
    await trx
      .insertInto('issue_event')
      .values(
        moved.map((row) => ({
          ...by,
          issue_id: row.id,
          project_id: projectId,
          kind: 'field_changed',
          field_key: 'sprint',
          old_value: json(row.from_sprint),
          new_value: json(next?.id ?? null),
          old_display: of.get(row.from_sprint)?.name ?? null,
          new_display: next?.name ?? null,
          meta: JSON.stringify({ sprintEnded: of.get(row.from_sprint)?.number }),
        })),
      )
      .execute();
  await sql`update sprint set ended_at = now(), version = version + 1 where id = any(${ids}::uuid[])`.execute(trx);
  for (const sprint of ended)
    await audit.record(
      {
        action: 'sprint_ended',
        outcome: 'success',
        ...entry,
        target: { type: 'sprint', id: sprint.id },
        details: { projectId, number: sprint.number, early, moved: moved.filter((row) => row.from_sprint === sprint.id).length, shifted },
      },
      trx,
    );
}

const due = (db: Kysely<DB>, projectId: string) =>
  db
    .selectFrom('sprint')
    .select(['id', 'number', 'name'])
    .where('project_id', '=', projectId)
    .where('ended_at', 'is', null)
    .where(sql<SqlBool>`end_date < ${today}`)
    .orderBy('start_date');

// Ends every open sprint of the project whose last day has passed and moves its unfinished issues to the first open sprint that has not ended by today, or to the backlog (decision 16). The caller holds the project lock. Written by the system, never by whoever caused it (decision 17).
export async function settleIn(trx: Kysely<DB>, audit: AuditLogService, projectId: string): Promise<void> {
  const ending = await due(trx, projectId).execute();
  if (ending.length === 0) return;
  const next = await trx
    .selectFrom('sprint')
    .select(['id', 'name'])
    .where('project_id', '=', projectId)
    .where('ended_at', 'is', null)
    .where(sql<SqlBool>`end_date >= ${today}`)
    .orderBy('start_date')
    .limit(1)
    .executeTakeFirst();
  const requestId = randomUUID();
  await carryOver(
    trx,
    audit,
    projectId,
    ending,
    next ?? null,
    systemColumns(requestId),
    {
      actor: { kind: 'system', userId: null, credential: null },
      // The system's entry: never the reader's channel, address or client (decision 17).
      origin: { via: 'automation', ip: null, userAgent: null, clientName: null, requestId },
    },
    false,
    0,
  );
}

// Run first by every sprint read (decision 17). It looks without a lock and opens a transaction only when a sprint is due, so an ordinary read stays a read; two readers arriving together settle once (the second finds nothing under the lock). ponytail: settle on read; a pg-boss job at the day boundary when jobs arrive.
// With M7 in the tree, `due` here also joins `project` with `archived_at is null`: nothing is settled in an archived project (decision 37).
export async function settleSprints(db: Kysely<DB>, audit: AuditLogService, projectId: string): Promise<void> {
  if (!(await due(db, projectId).limit(1).executeTakeFirst())) return;
  await db.transaction().execute(async (trx) => {
    await lockProject(trx, projectId);
    await settleIn(trx, audit, projectId);
  });
}
```

`planning.service.ts`: `sprints()` calls `await settleSprints(this.db, this.audit, project.id)` before `sprintList`; `createSprint`, `changeSprint`, `place` call `await settleIn(trx, this.audit, project.id)` right after `stillMay`; `lockProject` is imported from `sprint-settle.ts`. Added:

```ts
  // Ends the running sprint today (decision 15): its unfinished issues move to the next sprint, which begins today, or to the backlog; every planned sprint moves earlier by the days saved.
  async endSprint(access: Access, projectKey: string, raw: string): Promise<SprintList> {
    const project = await readableProject(this.db, access, projectKey);
    const number = sprintNumber(raw);
    if (number === null) throw refuse.sprintNotFound();
    await this.mayPlan(access, project, 'sprint_ended', number);
    return this.db.transaction().execute(async (trx) => {
      const locked = await lockProject(trx, project.id);
      await stillActive(trx, access, project.id);
      stillMay(access, locked, 'plan');
      await settleIn(trx, this.audit, project.id);
      const sprint = await trx
        .selectFrom('sprint')
        .select(['id', 'number', 'name', 'ended_at', sql<boolean>`start_date <= ${today}`.as('started'), sql<string>`${today}::text`.as('today')])
        .where('project_id', '=', project.id)
        .where('number', '=', number)
        .executeTakeFirst();
      if (!sprint) throw refuse.sprintNotFound();
      if (sprint.ended_at !== null || !sprint.started) throw refuse.sprintNotActive();
      await trx.updateTable('sprint').set((eb) => ({ end_date: sprint.today, version: eb('version', '+', 1) })).where('id', '=', sprint.id).execute();
      const next = await trx
        .selectFrom('sprint')
        .select(['id', 'name', sql<string>`start_date::text`.as('start')])
        .where('project_id', '=', project.id)
        .where('ended_at', 'is', null)
        .where('id', '<>', sprint.id)
        .orderBy('start_date')
        .limit(1)
        .executeTakeFirst();
      const saved = next ? daysBetween(sprint.today, next.start) : 0;
      const shifted =
        saved > 0
          ? (
              await sql`
                update sprint set start_date = start_date - ${saved}::int, end_date = end_date - ${saved}::int, version = version + 1
                where project_id = ${project.id} and ended_at is null and id <> ${sprint.id}`.execute(trx)
            ).numAffectedRows
          : 0;
      await carryOver(trx, this.audit, project.id, [sprint], next ? { id: next.id, name: next.name } : null, actorColumns(access.caller), byCaller(access.caller), true, Number(shifted ?? 0));
      return sprintList(trx, project.id);
    });
  }
```

Not run: `returning … old.sprint_id` (PostgreSQL 18; pinned by `moves unfinished issues to the next sprint …`, which reads `old_value`; if the server refuses it, use `update issue set … from issue as before where before.id = issue.id … returning issue.id, before.sprint_id`, which reads the row as the statement found it); the audit's system actor against `audit_log`'s checks (Task 0 reports them); two readers at once (Task 9 pins it with held locks).

Edge cases this task pins: done issues staying, no next sprint, several sprints ended meanwhile, a last day of today, nothing due, a refusal rolling the settle back with it, an early end with and without a next sprint, the chain moved earlier, a planned or ended sprint, a Viewer.

- [ ] **Step 4: Run the tests**

Run: as Task 4 Step 4. Expected: all pass. Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/issues/{sprint-settle.ts,history-rows.ts,planning.service.ts,planning.controller.ts}`, `apps/api/test/sprint-end.e2e-spec.ts`. Suggested message: `feat(api): sprints end on their last day or early, and unfinished issues move on`.

---

### Task 7: Reading the backlog, a sprint's list and an issue's sprint (group A)

**Files:**
- Create: `apps/api/test/backlog-read.e2e-spec.ts`
- Modify: `apps/api/src/issues/issue.service.ts` (`IssueFilter.sprint`, `search`, `load`), `apps/api/src/issues/issues.controller.ts`, `apps/api/test/issues-read.e2e-spec.ts` (the `sprint` key in the answer's exact fixtures, if any compares a whole `Issue`)

**Interfaces:**
- Consumes: `inBacklog`, `settleSprints`, `today`, `issue_sprint_list`, `issueListQuery.sprint`; Task 2's `search_issues` line in `tools.ts`, which keeps the MCP word out of `IssueFilter` until Task 8.
- Produces: `IssueFilter.sprint?: 'backlog' | number | undefined`; `Issue.sprint` always sent (decision 24); `GET /projects/:key/issues?sprint=backlog|<number>`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/test/backlog-read.e2e-spec.ts (the frame and the first case)
import { issueListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { rows } from './support/db.js';
import { createIssue, day, type Fleet, pastSprint, place, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('the backlog and a sprint\'s list', () => {
  let f: Fleet;
  const keys = async (query: string) =>
    issueListSchema.parse((await client(f.app, f.anna).get(`/projects/FLT/issues?${query}`).expect(200)).body).items.map((item) => item.key);
  beforeAll(async () => {
    f = await startFleet();
    for (const title of ['Sync stalls', 'Crew switcher', 'Read-only tokens', 'Photo upload', 'Dark map style', 'Offline maps'])
      await createIssue(f, { title });
    await client(f.app, f.anna).post('/projects/FLT/sprints', { startDate: await day(0) }).expect(201);
  });
  afterAll(() => f.app.close());

  it('lists the backlog as the open issues in no running or planned sprint, in the one order', async () => {
    await place(f, { keys: ['FLT-1', 'FLT-2'], sprint: 1 });
    await client(f.app, f.anna).post('/issues/FLT-3/transition', { version: 1, toStatusId: f.status('Done').id }).expect(200);
    const ended = await pastSprint(f, { number: 9, start: await day(-30), end: await day(-20), ended: true });
    await rows(sql`update issue set sprint_id = ${ended.id}::uuid where project_id = ${f.fleet.id}::uuid and number = 6`);
    expect(await keys('sprint=backlog')).toEqual(['FLT-4', 'FLT-5', 'FLT-6']);
    expect(await keys('sprint=1')).toEqual(['FLT-1', 'FLT-2']);
  });
});
```

`backlog-read.e2e-spec.ts` (`startFleet()`, six issues, two sprints, Task 5's `place`):

- `lists the backlog as the open issues in no running or planned sprint, in the one order`: FLT-1 and FLT-2 in sprint 1, FLT-3 closed, FLT-6 in an ended sprint (`pastSprint(…, ended: true)` and SQL) and reopened (open) → `?sprint=backlog` answers FLT-4, FLT-5, FLT-6 in rank order; FLT-3 is not in it.
- `keeps a reopened issue of an ended sprint in the backlog`: the FLT-6 case above, named.
- `lists a sprint's issues with done ones at its foot`: FLT-1 closed in sprint 1, FLT-2 open → `?sprint=1` answers FLT-2 then FLT-1.
- `pages the backlog with the list's cursor`: `?sprint=backlog&limit=2` then its cursor → every backlog issue once, in order.
- `answers an unknown sprint number with an empty page`: `?sprint=99` → `{ items: [], nextCursor: null }`.
- `refuses a sprint key that is neither the backlog nor a number`: `?sprint=Sprint%201`, `?sprint=0` → 400 `invalid_request`, the value not echoed.
- `settles before it lists a sprint`: a sprint ended yesterday, still open → `?sprint=backlog` already shows its unfinished issue.
- `shows the open sprint an issue is in, and none for an ended one or for none`: `GET /issues/FLT-2` → `sprint: { number: 1, name: 'Sprint 1' }`; after its sprint ends, `sprint: null`; `GET /issues/FLT-4` → `sprint: null` (the key is present: `'sprint' in body`); an issue in a sprint whose last day was yesterday and that no read has settled → `sprint: null` already (decision 24), and the sprint row still has `ended_at null` (a GET of one issue does not settle).
- `keeps the list without a sprint key as it was`: the existing `issues-read` and `issue-filters` files pass unchanged. Known flips: none (grepped at `feab6b8`: every issue answer in `apps/api/test` is parsed through `issueSchema` and compared field by field or partially; Task 0 confirms on the merged tree).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e backlog-read`
Expected: FAIL. `issueListQuery` accepts `sprint` since Task 2, but the controller drops it, so `?sprint=backlog` answers the whole list (the wrong keys, not a 400); and no `sprint` in `Issue`.

- [ ] **Step 3: Implement**

`issue.service.ts`:

```diff
 export type IssueFilter = {
@@
   text?: string | undefined; // part of the title, or the start of the key
+  sprint?: 'backlog' | number | undefined; // the backlog (decision 18) or one sprint by number; needs projectKey
 };
@@ async search(
-    const { parentKey, updatedSince, text } = filter;
+    const { parentKey, updatedSince, text, sprint } = filter;
+    if (sprint !== undefined && projectKey === undefined) throw new Error('A sprint is per project.');
@@
     const project =
       projectKey === undefined ? undefined : await readableProject(this.db, access, projectKey);
+    // A sprint's list is a sprint read: sprints whose last day passed end first (decision 17).
+    if (sprint !== undefined && project) await settleSprints(this.db, this.audit, project.id);
@@ (after the text filter)
+      .$if(sprint === 'backlog', (query) => query.where(inBacklog))
+      .$if(typeof sprint === 'number', (query) =>
+        query.where(
+          sql<SqlBool>`issue.sprint_id = (select s.id from sprint s where s.project_id = issue.project_id and s.number = ${sprint})`,
+        ),
+      );
```

`load()`: a left join on the open sprint and the field in the answer:

```diff
       .leftJoin('user as assignee', 'assignee.id', 'issue.assignee_id')
+      // The open sprint only: an issue of an ended sprint, or of one whose last day passed and is not settled yet, is in the backlog (decision 24).
+      .leftJoin('sprint', (join) =>
+        join.onRef('sprint.id', '=', 'issue.sprint_id').on('sprint.ended_at', 'is', null).on(sql<SqlBool>`sprint.end_date >= ${today}`),
+      )
@@ select
+        'sprint.number as sprint_number',
+        'sprint.name as sprint_name',
@@ issue: {
         parentId: row.parent_id,
+        sprint:
+          row.sprint_number === null || row.sprint_name === null
+            ? null
+            : { number: row.sprint_number, name: row.sprint_name },
```

`issues.controller.ts` `list`: destructure `sprint` from the query and pass `sprint` in the filter.

Not run: Kysely's `leftJoin` with a callback that adds `on('sprint.ended_at', 'is', null)` (pinned by `shows the open sprint …`); the planner walking `issue_project_list` for the backlog (measured by Task 9's note: `explain` of the backlog query on 10 000 issues in one project, written into the task report, not asserted).

Edge cases this task pins: done issues out of the backlog, an ended sprint's reopened issue in it, done issues at a sprint's foot, paging, an unknown number, a malformed key, settle before the list, an issue's sprint open, ended and none.

- [ ] **Step 4: Run the tests**

Run: as Task 4 Step 4. Expected: all pass; `issue-filters.e2e-spec.ts` unchanged. Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/issues/{issue.service.ts,issues.controller.ts}`, `apps/api/test/backlog-read.e2e-spec.ts`, `apps/api/test/issues-read.e2e-spec.ts` (if changed). Suggested message: `feat(api): the backlog and a sprint's list as filters of the one order, and an issue's sprint`.

---

### Task 8: MCP: sprints in the schema and the search, and `move_issues_to_sprint` (group A)

**Files:**
- Create: `apps/api/test/mcp-planning.e2e-spec.ts`
- Modify: `apps/api/src/mcp/tools.ts`, `apps/api/src/mcp/text.ts` (+ `text.spec.ts`), `apps/api/src/mcp/mcp.handler.ts` (the tool context gets `planning`), `apps/api/src/mcp/tools.spec.ts` (if it lists tools), `apps/api/test/mcp-read.e2e-spec.ts` (one added assertion: its schema case matches partially, so nothing flips), `apps/api/test/mcp-security.e2e-spec.ts` (the fourth write tool), `apps/api/test/mcp-eras.e2e-spec.ts` (`WRITE_TOOLS` gains `move_issues_to_sprint`, and the case becomes `lists six tools to a read token and ten to a write token`, so its `readOnlyHint: !write` check holds for the new tool)

**Interfaces:**
- Consumes: `PlanningService.sprints`, `.place`; `IssueService.search` with `sprint`; `byName`, `oneLine`, `quoted` of `tools.ts`/`text.ts`; the contracts' `moveIssuesToSprintInput`, `moveIssuesToSprintOutput`, `getProjectSchemaOutput`.
- Produces: `ToolContext.planning`; `sprintNumberOf(planning, access, projectKey, word): Promise<'backlog' | number>` (module function in `tools.ts`; the move turns `'backlog'` into `sprint: null`); the tool `move_issues_to_sprint`; `changeWords` for `rank` and `sprint`; a `Sprints:` line in `schemaLines`; `placedLines(placed, words)` in `text.ts`.

- [ ] **Step 1: Write the failing tests**

`text.spec.ts` (added):

```ts
  it.each([
    [{ field: 'sprint', oldDisplay: null, newDisplay: 'Sprint 15' }, 'moved this to Sprint 15'],
    [{ field: 'sprint', oldDisplay: 'Sprint 14', newDisplay: 'Sprint 15' }, 'moved this from Sprint 14 to Sprint 15'],
    [{ field: 'sprint', oldDisplay: 'Sprint 14', newDisplay: null }, 'moved this from Sprint 14 to the backlog'],
    [{ field: 'rank', oldDisplay: null, newDisplay: 'after FLT-512' }, 'moved this in the order, after FLT-512'],
  ])('says %o as %s', (change, words) => {
    const page = { items: [{ requestId: '019aa0c0-0000-7000-8000-000000000001', occurredAt: '2026-11-21T10:00:00.000Z', actor: null, via: 'automation' as const, clientName: null, changes: [{ kind: 'field_changed' as const, oldId: null, newId: null, ...change }] }], nextCursor: null };
    expect(historyLines(page)).toBe(`2026-11-21 10:00 UTC  System, ${'automation'}: ${words}`);
  });
  it('keeps a sprint name with a line break on one line', () => {
    expect(schemaLines({ ...project, sprints: [{ number: 1, name: 'Sprint\n1', goal: '', startDate: '2026-11-16', endDate: '2026-11-29', state: 'active' }] })).not.toMatch(/Sprint\n1/);
  });
```

(The `automation` wording is whatever `VIA.automation` says today; `project` is the spec file's existing schema fixture, lifted to the `describe` so both cases use it; `schemaLines` now takes `z.infer<typeof getProjectSchemaOutput>`.)

```ts
// apps/api/test/mcp-planning.e2e-spec.ts (the frame and the first case; ERAS, tokenFor's options and mcpClient as mcp-write.e2e-spec.ts uses them)
import { eventRows } from './support/db.js';
import { createIssue, day, type Fleet, planSprint, startFleet } from './support/fleet.js';
import { callTool, ERAS, mcpClient, tokenFor } from './support/mcp.js';

describe.each(ERAS)('planning over MCP (%s)', (era) => {
  let f: Fleet;
  let mcp: Awaited<ReturnType<typeof mcpClient>>;
  beforeAll(async () => {
    f = await startFleet();
    for (const title of ['Sync stalls', 'Crew switcher', 'Read-only tokens', 'Photo upload', 'Dark map style'])
      await createIssue(f, { title });
    await planSprint(f, { startDate: await day(0) });
    await planSprint(f);
    mcp = await mcpClient(f.app, (await tokenFor(f.app, f.anna, { scope: 'issues:write' })).secret, era);
  });
  afterAll(async () => {
    await mcp.close();
    await f.app.close();
  });

  it('moves issues into the current sprint by its word in any case, and answers one line per issue', async () => {
    const result = await callTool(mcp, 'move_issues_to_sprint', { keys: ['flt-1', 'FLT-2'], sprint: ' Current ' });
    expect(result.isError).toBe(false);
    const sprint = { number: 1, name: 'Sprint 1' };
    expect(result.structured).toEqual({ issues: [{ key: 'FLT-1', sprint }, { key: 'FLT-2', sprint }] });
    expect(result.text.split('\n')).toEqual(expect.arrayContaining(['FLT-1: Sprint 1', 'FLT-2: Sprint 1']));
    const issue = await callTool(mcp, 'get_issue', { key: 'FLT-1' });
    const [row] = (await eventRows((issue.structured as { issue: { id: string } }).issue.id)).filter((event) => event.field_key === 'sprint');
    expect(row).toMatchObject({ via: 'mcp', credential_kind: 'token', actor_id: f.anna.userId, new_display: 'Sprint 1' });
  });
});
```

`mcp-planning.e2e-spec.ts` (an `issues:write` token of Anna's made with `tokenFor`, `callTool` from `support/mcp.ts`, both protocol eras as `mcp-write.e2e-spec.ts` runs them):

- `moves issues into the current sprint by its word in any case, and answers one line per issue`: `move_issues_to_sprint { keys: ['flt-1', 'FLT-2'], sprint: ' Current ' }` → structured `{ issues: [{ key: 'FLT-1', sprint: { number: 1, name: 'Sprint 1' } }, …] }`, text one line per issue naming the sprint; the history rows have `via 'mcp'`, the token as credential and the client's name.
- `reorders the backlog with before and after`: `{ keys: ['FLT-5'], sprint: 'backlog', before: 'FLT-3' }` → FLT-5 right before FLT-3; `position: 'top'` → the first backlog issue.
- `answers the same call twice with the same placement and writes once` (decision 7).
- `lists the project's sprints when a word matches none, and says when there is no current or next sprint`: `sprint: 'Sprint 99'` → a tool error naming "Sprint 1, Sprint 2"; with no planned sprint, `next` → "FLT has no planned sprint." (the project's name through `oneLine`).
- `refuses a key of another project as unknown, and the call writes nothing`.
- `refuses the same issue twice in any case`: `{ keys: ['flt-1', 'FLT-1'], sprint: 'next' }` → a tool error (the input schema refuses it); no `issue_event` row (decision 41).
- `refuses a name two open sprints share`: rename sprints 1 and 2 to "Hardening" (as the migration role) → `sprint: 'hardening'` answers a tool error naming both ("FLT has two sprints named "Hardening": Sprint numbers 1 and 2. Use current or next."); nothing written.
- `says Sprint: none for a done issue`: `get_issue` of a closed issue in no open sprint → the text has `Sprint: none` (decision 38).
- `searches the current sprint and the backlog`: `search_issues { project: 'FLT', sprint: 'current' }` lists sprint 1's issues; `sprint: 'backlog'` the backlog; without `project` → a tool error "Name the project to search a sprint."
- `describes the open sprints in get_project_schema, in text and structured`: structured `sprints: [{ number, name, goal, startDate, endDate, state }]` without `version` or `tally`; the text has a `Sprints:` line.
- `shows the issue's sprint in get_issue`: the text has a `Sprint: Sprint 1` line and the structure `sprint: { number: 1, name: 'Sprint 1' }`.
- `does not offer move_issues_to_sprint to a read token, and refuses it if called` (also in `mcp-security`: the loop over write tools gains `move_issues_to_sprint`).
- `settles before it reads sprints`: a sprint ended yesterday is not `current` any more.

Known flips (grepped at `feab6b8`: only `text.spec.ts` compares whole texts): `text.spec.ts` "schemaLines" (its `project` fixture gains `sprints: []`, its expected lines gain `Sprints: none planned.`) and the `issueText` case (its expected lines gain `Sprint: backlog` after `Size: -`, or `Sprint: none` if its fixture is done: Task 0 says which); name both in the checkpoint. `mcp-eras.e2e-spec.ts` flips too: ten tools for a write token and `move_issues_to_sprint` in its `WRITE_TOOLS` (Files above). `mcp-read.e2e-spec.ts` "describes a project" matches with `toMatchObject` and `arrayContaining`, so it passes unchanged; add `expect(result.structured).toMatchObject({ sprints: [] })` and the `Sprints:` line to it. Task 0's report lists any other whole-object or whole-text assertion on an issue or a schema in `apps/api/test/{mcp-*,issues-*}.e2e-spec.ts` (none expected: they parse through `issueSchema` and compare partially).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test -- text && pnpm --filter @wilco/api test:e2e mcp-planning mcp-read mcp-security`
Expected: FAIL.

- [ ] **Step 3: Implement**

`text.ts` `changeWords`, before `default`:

```ts
    case 'sprint':
      if (from === null) return `moved this to ${to}`;
      return to === null ? `moved this from ${from} to the backlog` : `moved this from ${from} to ${to}`;
    case 'rank':
      return `moved this in the order, ${to}`;
```

`schemaLines` adds, after the statuses, `Sprints: ${sprints.length === 0 ? 'none planned.' : sprints.map((s) => `${oneLine(s.name)} (${s.state}, ${s.startDate} to ${s.endDate}${s.goal === '' ? '' : `, goal ${quoted(s.goal)}`})`).join(', ')}`. `issueText` adds `Sprint: ${issue.sprint ? oneLine(issue.sprint.name) : issue.resolvedAt !== null ? 'none' : 'backlog'}` after Size (a done issue in no open sprint is not in the backlog: decision 38; `resolvedAt` or whatever `Issue` calls it, Task 0 confirms). `placedLines(placed, words)`: `Placed ${keys} ${words}.` when a place was sent, then one line per issue `FLT-1: Sprint 1` or `FLT-1: backlog`, names through `oneLine`.

`tools.ts`:

```ts
// A sprint word of an assistant as the number the services take (decision 26): "backlog", "current" (the running sprint), "next" (the first planned one), or a name in any case. Settles first, through `sprints`.
async function sprintNumberOf(
  planning: PlanningService,
  access: Access,
  projectKey: string,
  word: string,
): Promise<'backlog' | number> {
  const wanted = word.trim().toLocaleLowerCase('en');
  if (wanted === 'backlog') return 'backlog';
  const { sprints } = await planning.sprints(access, projectKey);
  const found =
    wanted === 'current'
      ? sprints.find((s) => s.state === 'active')
      : wanted === 'next'
        ? sprints.find((s) => s.state === 'planned')
        : byName(sprints, word);
  // Names are not unique: a name two open sprints share is never resolved to the first (decision 26).
  const same = sprints.filter((s) => s.name.trim().toLocaleLowerCase('en') === wanted);
  if (wanted !== 'current' && wanted !== 'next' && same.length > 1)
    throw apiError(422, 'ambiguous_sprint', `${projectKey} has ${same.length} sprints named "${oneLine(word.trim())}": Sprint numbers ${same.map((s) => s.number).join(' and ')}. Use current or next.`);
  if (found) return found.number;
  if (wanted === 'current' || wanted === 'next')
    throw apiError(422, 'unknown_sprint', `${projectKey} has no ${wanted === 'current' ? 'running' : 'planned'} sprint.${sprints.length === 0 ? '' : ` Its sprints: ${names(sprints)}.`}`);
  throw apiError(422, 'unknown_sprint', `${projectKey} has no sprint "${oneLine(word)}". Its sprints: ${names(sprints) || 'none'}.`);
}
```

`get_project_schema` builds `{ ...(await projects.getSchema(access, project)), sprints: (await planning.sprints(access, project)).sprints.map(({ version, tally, ...rest }) => rest) }` and parses it through `getProjectSchemaOutput`. `search_issues`: when `sprint` is sent and `project` is not, a tool error `apiError(422, 'sprint_needs_project', 'Name the project to search a sprint.')`; otherwise `filter.sprint = await sprintNumberOf(…)`. Registered inside the `issues:write` block, after `transition_issue`:

```ts
    server.registerTool(
      'move_issues_to_sprint',
      {
        title: 'Move issues to a sprint or in the backlog',
        description:
          'Plan issues: put them in a sprint ("current", "next" or its name) or the backlog ("backlog"), and optionally at a place: position "top" or "bottom" of that list, or right before or after one issue. The issues keep their order among themselves as listed. With the same sprint and a place, this reorders. Repeating a call changes nothing.',
        inputSchema: withJsonSchema(moveIssuesToSprintInput),
        outputSchema: withJsonSchema(moveIssuesToSprintOutput),
        annotations: { ...WRITE, idempotentHint: true },
      },
      ({ keys, sprint, position, before, after }, ctx) =>
        runTool(async () => {
          const access = callAccess(context, ctx);
          // Every key must be of this project; place() answers any other as unknown.
          const projectKey = (keys[0] ?? '').slice(0, (keys[0] ?? '').lastIndexOf('-'));
          const number = await sprintNumberOf(planning, access, projectKey, sprint);
          const placed = await planning.place(access, projectKey, {
            keys,
            sprint: number === 'backlog' ? null : number,
            ...(before === undefined ? {} : { before }),
            ...(after === undefined ? {} : { after }),
            ...(position === undefined ? {} : { at: position }),
          });
          const words = before !== undefined ? `before ${before}` : after !== undefined ? `after ${after}` : position !== undefined ? `at the ${position}` : '';
          return { text: placedLines(placed, words), structured: z.parse(moveIssuesToSprintOutput, placed) };
        }, logger),
    );
```

A hidden or missing project in the first key answers `project_not_found` through `readableProject`, as `create_issue` does; a validation error of `place` (an unknown key or anchor) comes back as the tool error `runTool` builds from its body.

Not run: the SDK listing a tool registered after the first write tools in the same order for both eras (pinned by `does not offer … to a read token`), the JSON Schema of a refined `strictObject` (pinned by `mcp.spec.ts` through `withJsonSchema`, as for the other inputs).

Edge cases this task pins: a word in any case and with spaces, `backlog` for a move and for a search, no running or planned sprint, an unknown name, a key of another project, a repeated call, a read token, a sprint word without a project, a name with a line break, a sprint that ended since the last read.

- [ ] **Step 4: Run the tests**

Run: as Task 4 Step 4. Expected: all pass; `e2e/flows/connect.spec.ts` is untouched (the read tools are still six). Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/mcp/**`, `apps/api/test/mcp-planning.e2e-spec.ts`, `apps/api/test/mcp-read.e2e-spec.ts`, `apps/api/test/mcp-security.e2e-spec.ts`. Suggested message: `feat(api): plan issues over MCP: sprints in the schema and search, and move_issues_to_sprint`.

---

### Task 9: Races and leaks (group A)

**Files:**
- Create: `apps/api/test/planning-races.e2e-spec.ts`, `apps/api/test/planning-leaks.e2e-spec.ts`

**Interfaces:**
- Consumes: everything above; `untilWaiting(n)`, `WRITE_WAITING`, `connect(TEST_MIGRATION_URL)` to hold a lock in a transaction of the test's own, as `access-races.e2e-spec.ts` does.

- [ ] **Step 1: Write the tests**

```ts
// apps/api/test/planning-races.e2e-spec.ts (the frame and one case; the others hold their lock the same way)
import { issueSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { TEST_MIGRATION_URL, connect, one, untilWaiting } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

// Holds a row lock in a transaction of the test's own until `release` is called.
function hold(statement: ReturnType<typeof sql>) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let locked!: () => void;
  const ready = new Promise<void>((resolve) => (locked = resolve));
  const db = connect(TEST_MIGRATION_URL);
  const done = db
    .transaction()
    .execute(async (trx) => {
      await statement.execute(trx);
      locked();
      await gate;
    })
    .finally(() => db.destroy());
  return { ready, release, done };
}

describe('planning under concurrent writes', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
    for (const title of ['Sync stalls', 'Crew switcher', 'Read-only tokens', 'Photo upload']) await createIssue(f, { title });
  });
  afterAll(() => f.app.close());

  it('runs a move and an edit of the same issue without a deadlock', async () => {
    const before = await one(sql<{ version: number; rank: string }>`select version, rank from issue where project_id = ${f.fleet.id}::uuid and number = 1`);
    const lock = hold(sql`select 1 from issue where project_id = ${f.fleet.id}::uuid and number = 1 for no key update`);
    await lock.ready;
    const edit = client(f.app, f.anna).patch('/issues/FLT-1', { version: before.version, title: 'Sync stalls when the clock changes' }).then((r) => r);
    const move = client(f.app, f.anna).post('/projects/FLT/order', { keys: ['FLT-1'], after: 'FLT-3' }).then((r) => r);
    await untilWaiting(2);
    lock.release();
    await lock.done;
    const [edited, moved] = await Promise.all([edit, move]);
    expect([edited.status, moved.status]).toEqual([200, 200]);
    expect(issueSchema.parse(edited.body).version).toBe(before.version + 1);
    const after = await one(sql<{ version: number; rank: string }>`select version, rank from issue where project_id = ${f.fleet.id}::uuid and number = 1`);
    expect(after.version).toBe(before.version + 1);
    expect(after.rank).not.toBe(before.rank);
  });
});
```


`planning-races.e2e-spec.ts` (a lock held by the test as the migration role in an open transaction; requests started without awaiting; `untilWaiting(n)`; then the lock released and every answer awaited):

- `serialises two moves and a create in one project into one order`: hold `select … from project where key = 'FLT' for no key update`; start `place FLT-1 after FLT-4`, `place FLT-2 before FLT-1`, and a create; `untilWaiting(3)`; release → all three succeed; ranks of the project are unique; every request's history rows are there; the final order has FLT-2 directly before FLT-1 if the second move ran last, or FLT-1 directly after FLT-4 otherwise: assert the one that matches the order of their `issue_event.id`s.
- `runs a move and an edit of the same issue without a deadlock`: hold FLT-1's row `for no key update`; start `PATCH /issues/FLT-1` (title) and `place FLT-1 after FLT-3`; `untilWaiting(2)`; release → both 200, FLT-1's `version` up by exactly one (the edit), its rank the move's; no `deadlock detected` in either answer.
- `refuses a role lowered while a move waits`: HRB private, Piotr bound Member; hold HRB's project row; start his `place`; `untilWaiting(1)`; as the migration role set his binding to `Viewer`; release → 403 `forbidden`, nothing written and nothing recorded (`stillActive` answers a lost role with a plain 403, as in M6).
- `refuses a move into a project made private while it waited` (decision 37): Piotr (organisation Member, no binding in FLT) starts `place FLT-1 after FLT-3` while the test's own transaction holds FLT's row; that transaction then runs `update project set visibility = 'private' where key = 'FLT'` and commits; → 404 `project_not_found` (exactly the body of a missing project), no `issue_event` row, no `audit_log` row. The same for a create (`POST /projects/FLT/issues`), which now takes the lock through `lockProject`. Set FLT back to `organisation` afterwards as the migration role.
- `refuses every planning command in an archived project, and settles nothing in it` (only once M7 is in the tree: until then `it.todo` with that reason; decision 37): archive FLT as the migration role with a due sprint in it → `POST /order`, `POST /sprints`, `PATCH /sprints/1`, `POST /sprints/1/end` each 409 `project_archived`; `GET /projects/FLT/sprints` answers 200 and the due sprint still has `ended_at null`.
- `settles once when two readers arrive together`: a due sprint with two unfinished issues; hold the project row; start two `GET /projects/FLT/sprints`; `untilWaiting(2)`; release → both 200 with the same answer; exactly two history rows (one per issue) and one `sprint_ended` audit row.
- `ends a sprint and moves an issue into it in either order, and leaves no unfinished issue in an ended sprint`: hold the project row; start `POST …/sprints/1/end` and `place FLT-5 { sprint: 1 }`; release → the end is 200; the move is 200 (it ran first, and the end carried FLT-5 on) or 409 `sprint_ended` (it ran second); either way no open issue has `sprint_id` of sprint 1.

`planning-leaks.e2e-spec.ts` (SEC private, created by Anna, with an open sprint that ended yesterday and two issues; Piotr has no role in it; a token of Piotr's; a token of Anna's limited to FLT):

- `answers every planning route for a hidden project exactly like a missing one, and settles nothing`: for `GET /sprints`, `POST /sprints`, `PATCH /sprints/1`, `POST /sprints/1/end`, `POST /order`, `GET /issues?sprint=backlog` on SEC and on NOPE (missing) as Piotr → the same status and the same body; SEC's due sprint still has `ended_at null` afterwards; no `audit_log` row was written by those requests.
- `refuses a Viewer 403 on every planning command and records each refusal once`: Piotr as Viewer of SEC → `POST /sprints`, `PATCH`, `end`, `order` (with SEC's real keys and anchor: a malformed one answers 422 before the right is asked) each 403; four `audit_log` rows (`sprint_created`, `sprint_changed`, `sprint_ended` and `issue_updated`, all `denied`); `GET /sprints` answers him 200 (and may settle: the system's entry, not his).
- `keeps sprints of a hidden project out of get_project_schema and search_issues`: Piotr's token → `get_project_schema { project: 'SEC' }` and `search_issues { project: 'SEC', sprint: 'current' }` answer exactly like for `NOPE`.
- `keeps a limited token inside its limit`: Anna's FLT-only write token → `move_issues_to_sprint { keys: ['SEC-1'], sprint: 'backlog' }` answers like a missing project; nothing written.
- `answers an anchor or a key of a hidden project as unknown`: Anna in FLT with `before: 'SEC-1'` → 422 `fields: { before: 'unknown' }`, the same as `before: 'NOPE-1'`.

- [ ] **Step 2: Run them**

Run: `pnpm --filter @wilco/api test:e2e planning-races planning-leaks`
Expected: pass. A failure here is a finding against Tasks 4 to 8, fixed there (the test stays as written unless the plan's decision says otherwise). Also run, and paste into the report, `explain (analyze, buffers)` of the backlog query and a sprint's list on a scratch database with 10 000 issues in one project (seeded by SQL as the migration role): the backlog should walk `issue_project_list` and stop after the page; say what it does. Also time `GET /issues/FLT-1` before and after Task 7 (its `load()` now evaluates `today`, which reads `pg_timezone_names`): if the zone lookup costs more than a millisecond per read, report it, and the fix is to read the zone once per request (decision 12's `ponytail:`).

- [ ] **Step 3: Run the whole group's checks**

Run: as Task 4 Step 4. Expected: all pass. Browser check: no UI.

- [ ] **Step 4: Checkpoint**

Files: `apps/api/test/planning-races.e2e-spec.ts`, `apps/api/test/planning-leaks.e2e-spec.ts`. Suggested message: `test(api): planning under concurrent moves, settles and lost roles, and no leaks of hidden projects`.

---

**As built in Tasks 10 to 12 (2026-11-22).** Built on `main` at `bbb3f8a` (the API, wave C and M7 merged); where the listings below differ, the code won. (1) `BacklogStore` follows the API as built: a move refused with 409 `project_archived` answers its own reason `archived` ("This project is archived."), not `gone`; a 422 or another 409 is `gone`, 403 or 404 `forbidden`, the rest `not_saved`. A refused move puts the lists back, gives up every move still waiting behind it (`dropped`, nothing sent: the issue page's rule that a failure drops what is waiting) and reads everything again without passing through the loading state, so the page keeps its rows and its focus. A move that changes an issue's sprint reads the sprints again for their tallies. A sprint command's conflict carries the server's `code` (`version_conflict`, `sprint_ended`, `sprint_not_active`, `too_many_sprints`, `sprint_not_found`), so Task 14 can tell "This sprint is no longer running" from a stale version; every refusal but a refused field or an unanswered request reads the page again; `project_archived` is `archived`. `SPRINT_FIELD_MESSAGES` adds `startDate.required` ("Choose the first day."), which the API sends for a first sprint without a day. `samePlace` treats a place that names nothing as where the block is. `listItemOf` (the row of a created issue) moved into `issue-list.store.ts` and both stores use it. (2) Who may plan is `mayWork` (Member or Admin, never in an archived project), not `role !== 'Viewer'`. (3) The sprint meter follows the mockups report (C1-I2): past bars `--meter-past`, today taller in `--accent`, future bars outlined in `--meter-future` (no `--strip-track` fill); its tokens (`--meter-bar-width` 4, `--meter-bar-height` 14, `--meter-today-height` 18, `--meter-gap` 3, `--meter-future-ring` 1.5, `--meter-bar-min` 2) are component tokens on its host (design system 2.1), not in `tokens.css`; `--meter-past` carries alpha, so it is not in the contrast list. After the last day it is named "Ended on Thu 26 Nov". `formatDay` (the app's "Mon 30 Nov" for a calendar day, read in UTC) lives beside it, because an atom may not import `ui/format`. The size tally is one image named in words ("Sizes: small 2, medium 3, no size 1", mockups report C2-I7), not visually hidden separators. (4) `withReorderMotion` starts the transition one microtask after the call (it renders the rows' names first, and a move may be asked for during a render: M7's list settles an answer in an effect), and `motion.css` keeps the root out of a `reorder` transition (`html:active-view-transition-type(reorder) { view-transition-name: none }`) besides scoping the page rules, which replaces M7's inline root style; M7's `app-reorder-list` uses it (decision 39), its rows named through `reordering`. (5) The backlog's rows are wave C's `IssueList` and `IssueRow`: `IssueList` gained `density` (`compact`: a 32 px lead column, 12 px gaps, a 14 px priority column, the mockups report's ruling C1-B3), `showStatus`, `labelledBy` and two projected slots (`[listHead]`, `[listEmpty]`); `IssueRow` gained `showStatus` (filed under Task 13, needed here) and `everyPriority` (false in the backlog, which draws High and Highest only); its two-line rows under 640 use named grid lines, so the backlog's lead column fits before them; below 420 px of card (a container query on the list, the mockups report's C1-I8 ruling, not a third media breakpoint) priority and size leave. The lead slot itself is Task 13's. (6) The sprint pane is `clamp(360px, 42%, 620px)` (mockups report, row C2). The empty backlog is "Nothing waiting." over "Add an issue above." (or the Viewer's sentence) inside the card, under the three type tiles that the issue list's empty state draws (now `issues/type-tiles.ts`, shared); "No sprint planned" stands in the quiet frame with the empty meter as its picture. "Plan a sprint" is not drawn yet: it comes with its dialog in Task 14 (no control without its behaviour); an empty sprint's drop sentence comes with Task 13. (7) The quick-add molecule's message is projected by the page (`[quickAddSaid]`), not a `message` input: a molecule may not import the router, and the key is a router link inside a whole sentence. (8) The project nav sits in the top bar's deferred block (`shell/project-nav.ts`), after the switcher; it shows "Issues" and "Backlog" only (as drawn; Members and Settings stay the issue list's buttons), Issues current on the issue list and the issue pages, neither on members or settings. Like the switcher it hides for a project the person's list does not hold (backlog-c frame 07), after asking the list once more (`ProjectsStore.ensure()` asks once per person for both). People stays in the main nav (the frames leave it out; no ruling drops it), so at 390 the switcher's name ellipsizes sooner than frame 24 draws.

### Task 10: Placement and the backlog store (group W)

No UI. Group W starts here, after Task 2, wave C's merge and Task 1.

**Files:**
- Create: `apps/web/src/app/issues/placement.ts` (+ `.spec.ts`), `apps/web/src/app/issues/backlog.store.ts` (+ `.spec.ts`), `apps/web/src/app/issues/backlog-messages.ts`
- Modify: `apps/web/src/app/issues/testing.ts` (fixtures: `SPRINTS: SprintList`, `backlogItem(key, overrides)`)

**Interfaces:**
- Consumes: `ApiClient` (`get`, `post`, `patch`), `trackPending`, `newId`, the contracts' `SprintList`, `PlacedIssues`, `Place`, `CreateSprint`, `ChangeSprint`, `IssueListItem`, `issueListSchema`, `sprintListSchema`, `placedIssuesSchema`, `projectDetailSchema`, `issueSchema`; `IssueListStore.add`'s rules (same id after a failure, inserted only while the same list is shown).
- Produces:

```ts
// issues/placement.ts (pure)
export type ListId = 'backlog' | number;
export type Lists = ReadonlyMap<ListId, readonly IssueListItem[]>;
export function placeForDrop(list: readonly IssueListItem[], index: number): Place;
export function placeForStep(list: readonly IssueListItem[], key: string, step: -1 | 1): Place | null;
export function applyPlace(lists: Lists, keys: readonly string[], to: ListId, place: Place): Map<ListId, IssueListItem[]>;
export const isDone: (item: IssueListItem) => boolean;                     // status in the done category (decision 38)
export const movable: (list: readonly IssueListItem[]) => IssueListItem[];  // the open part of a list: what drops, steps and the menu work on
export type MenuMove = { kind: 'up' | 'down' | 'top' | 'bottom' | 'list'; to: ListId; place: Place };
export function menuMoves(from: ListId, list: readonly IssueListItem[], key: string, sprints: readonly Pick<Sprint, 'number'>[]): MenuMove[];
export function samePlace(list: readonly IssueListItem[], keys: readonly string[], place: Place): boolean; // the block already sits there: no request

// issues/backlog.store.ts: provided by the page; no toasts, no router (design system 7.2)
export type PlanReason = 'gone' | 'forbidden' | 'not_saved' | 'dropped';
export type PlanOutcome = { ok: true } | { ok: false; reason: PlanReason };
export type SprintOutcome =
  | { ok: true }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> }
  | { ok: false; reason: 'conflict' | 'forbidden' | 'not_saved' | 'dropped' };
@Injectable() export class BacklogStore {
  readonly project: Signal<ProjectDetail | null>;
  readonly sprints: Signal<SprintList | null>;
  readonly lists: Signal<Lists>;                                 // 'backlog' and every open sprint's number
  readonly cursors: Signal<ReadonlyMap<ListId, string | null>>;  // the next page of each list
  readonly state: Signal<'loading' | 'ready' | 'missing' | 'failed'>;
  load(key: string): Promise<void>;
  more(list: ListId): Promise<boolean | null>;
  place(keys: readonly string[], to: ListId, place: Place): Promise<PlanOutcome>;
  add(title: string): Promise<ApiResult<IssueListItem>>;
  planSprint(body: CreateSprint): Promise<SprintOutcome>;
  changeSprint(number: number, body: Omit<ChangeSprint, 'version'>): Promise<SprintOutcome>;
  endSprint(number: number): Promise<SprintOutcome>;
}

// issues/backlog-messages.ts
export const PLAN_MESSAGES: Readonly<Record<Exclude<PlanReason, 'dropped'>, string>>;
export const SPRINT_FIELD_MESSAGES: Readonly<Record<string, string>>; // `${field}.${code}` → sentence
```

- [ ] **Step 1: Write the failing specs**

```ts
// apps/web/src/app/issues/placement.spec.ts
import type { IssueListItem } from '@wilco/contracts';
import { applyPlace, menuMoves, movable, placeForDrop, placeForStep, samePlace, type ListId } from './placement';
import { backlogItem } from './testing';

const list = (...keys: string[]): IssueListItem[] => keys.map((key) => backlogItem(key));
const keysOf = (items: readonly IssueListItem[] | undefined) => (items ?? []).map((item) => item.key);

describe('placeForDrop', () => {
  it('puts a dropped issue after the one above the gap, before the first, or at the top of an empty list', () => {
    const rest = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(placeForDrop(rest, 2)).toEqual({ after: 'FLT-2' });
    expect(placeForDrop(rest, 0)).toEqual({ before: 'FLT-1' });
    expect(placeForDrop(rest, 3)).toEqual({ after: 'FLT-3' });
    expect(placeForDrop([], 0)).toEqual({ at: 'top' });
  });
});

describe('placeForStep', () => {
  it('moves one place up or down within the list, and nowhere past its ends', () => {
    const items = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(placeForStep(items, 'FLT-2', -1)).toEqual({ before: 'FLT-1' });
    expect(placeForStep(items, 'FLT-2', 1)).toEqual({ after: 'FLT-3' });
    expect(placeForStep(items, 'FLT-1', -1)).toBeNull();
    expect(placeForStep(items, 'FLT-3', 1)).toBeNull();
    expect(placeForStep(items, 'FLT-9', 1)).toBeNull();
  });
});

describe('applyPlace', () => {
  const lists = new Map<ListId, IssueListItem[]>([
    ['backlog', list('FLT-1', 'FLT-2', 'FLT-3')],
    [14, list('FLT-4', 'FLT-5')],
    [15, []],
  ]);
  it('moves a block next to its anchor in the order sent, leaving every other list as it was', () => {
    const next = applyPlace(lists, ['FLT-3', 'FLT-1'], 14, { after: 'FLT-4' });
    expect(keysOf(next.get('backlog'))).toEqual(['FLT-2']);
    expect(keysOf(next.get(14))).toEqual(['FLT-4', 'FLT-3', 'FLT-1', 'FLT-5']);
    expect(keysOf(next.get(15))).toEqual([]);
  });
  it('puts issues at the top or the bottom of a list, and into an empty one', () => {
    expect(keysOf(applyPlace(lists, ['FLT-5'], 'backlog', { at: 'top' }).get('backlog'))).toEqual(['FLT-5', 'FLT-1', 'FLT-2', 'FLT-3']);
    expect(keysOf(applyPlace(lists, ['FLT-1'], 14, { at: 'bottom' }).get(14))).toEqual(['FLT-4', 'FLT-5', 'FLT-1']);
    expect(keysOf(applyPlace(lists, ['FLT-2'], 15, { at: 'top' }).get(15))).toEqual(['FLT-2']);
  });
  it('reorders within one list', () => {
    expect(keysOf(applyPlace(lists, ['FLT-3'], 'backlog', { before: 'FLT-1' }).get('backlog'))).toEqual(['FLT-3', 'FLT-1', 'FLT-2']);
  });
  it('changes nothing it was given', () => {
    applyPlace(lists, ['FLT-1'], 15, { at: 'top' });
    expect(keysOf(lists.get('backlog'))).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
  });
});

describe('menuMoves', () => {
  const sprints = [{ number: 14 }, { number: 15 }];
  it("offers one place up and down, the row's list ends, then every other list: a sprint at its bottom, the backlog at its top", () => {
    expect(menuMoves('backlog', list('FLT-1', 'FLT-2', 'FLT-3'), 'FLT-2', sprints)).toEqual([
      { kind: 'up', to: 'backlog', place: { before: 'FLT-1' } },
      { kind: 'down', to: 'backlog', place: { after: 'FLT-3' } },
      { kind: 'top', to: 'backlog', place: { at: 'top' } },
      { kind: 'bottom', to: 'backlog', place: { at: 'bottom' } },
      { kind: 'list', to: 14, place: { at: 'bottom' } },
      { kind: 'list', to: 15, place: { at: 'bottom' } },
    ]);
    expect(menuMoves(14, list('FLT-4'), 'FLT-4', sprints)).toEqual([
      { kind: 'list', to: 15, place: { at: 'bottom' } },
      { kind: 'list', to: 'backlog', place: { at: 'top' } },
    ]);
  });
  it('offers nothing for a done row, and works on the open part of a sprint only (decision 38)', () => {
    const sprint = [backlogItem('FLT-4'), backlogItem('FLT-5'), backlogItem('FLT-6', { done: true })];
    expect(menuMoves(14, sprint, 'FLT-6', sprints)).toEqual([]);
    expect(menuMoves(14, sprint, 'FLT-5', sprints).map((move) => move.kind)).toEqual(['up', 'top', 'list', 'list']);
    expect(placeForStep(movable(sprint), 'FLT-5', 1)).toBeNull();
    expect(placeForDrop(movable(sprint), 2)).toEqual({ after: 'FLT-5' });
  });
});

describe('samePlace', () => {
  it('knows a block that already sits at its place, so nothing is sent', () => {
    const items = list('FLT-1', 'FLT-2', 'FLT-3');
    expect(samePlace(items, ['FLT-2'], { after: 'FLT-1' })).toBe(true);
    expect(samePlace(items, ['FLT-2'], { before: 'FLT-3' })).toBe(true);
    expect(samePlace(items, ['FLT-1'], { at: 'top' })).toBe(true);
    expect(samePlace(items, ['FLT-2'], { after: 'FLT-3' })).toBe(false);
  });
});
```

`backlog.store.spec.ts` (`fakeServer`, as `issue-list.store.spec.ts`):
- `loads the project, the sprints, the backlog and each open sprint's first page` (the paths: `/projects/FLT`, `/projects/FLT/sprints`, `/projects/FLT/issues?sprint=backlog`, `/projects/FLT/issues?sprint=14&limit=100`, `…sprint=15&limit=100`; the lists in that order).
- `says missing for a project it cannot see and failed for anything else`.
- `drops the answers of a load that a newer load replaced`.
- `moves at once and sends the keys, the list and the place` (the lists change before the answer; the body is `{ keys, sprint: 14, after: 'FLT-4' }`, and `sprint: null` for the backlog).
- `sends moves one after another, each from the state the previous left` (two quick moves: the second request starts after the first answer).
- `rolls back and reloads when a move is refused`: a 422 or a 409 (`sprint_ended`: the target sprint ended meanwhile, so a retry would fail again) → `{ ok: false, reason: 'gone' }`, the lists as they were and then reloaded; a 403 or a 404 (the project hidden meanwhile) → `forbidden`; a 500 or a network failure → `not_saved`.
- `sends nothing for a move to where the block already is` (`samePlace`): `{ ok: true }`, no request, the lists unchanged.
- `answers dropped for a move of a list no longer shown` (a `load` of another key before the answer: nothing changes).
- `adds an issue with the same id after a failure, at the bottom of the backlog when its last page is loaded`.
- `pages a list with more and appends without repeating rows`.
- `plans, changes and ends a sprint and shows the list the server answers` (`endSprint` reloads the lists too: issues moved).
- `answers invalid with the fields of a refused sprint body, and conflict with a stale version` (`changeSprint` sends the version from `sprints()`).
- `injects nothing from the UI` (constructed with `ApiClient` and `PendingTasks` only).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/{placement,backlog.store}.spec.ts'`
Expected: FAIL (no files).

- [ ] **Step 3: Implement**

```ts
// apps/web/src/app/issues/placement.ts
import type { IssueListItem, Place, Sprint } from '@wilco/contracts';

/** A list of the backlog page: the backlog, or a sprint by its number. */
export type ListId = 'backlog' | number;
export type Lists = ReadonlyMap<ListId, readonly IssueListItem[]>;

/** The place of an issue dropped at `index` of `list`, a list that no longer holds it: after the issue above the gap, before the first, or the top of an empty list (plan decision 3). */
export function placeForDrop(list: readonly IssueListItem[], index: number): Place {
  const above = list[index - 1];
  if (above) return { after: above.key };
  const below = list[index];
  return below ? { before: below.key } : { at: 'top' };
}

/** Alt+ArrowUp or Alt+ArrowDown: one place within the list, or null at its end (plan decision 30). */
export function placeForStep(list: readonly IssueListItem[], key: string, step: -1 | 1): Place | null {
  const index = list.findIndex((item) => item.key === key);
  const neighbour = index < 0 ? undefined : list[index + step];
  if (!neighbour) return null;
  return step === -1 ? { before: neighbour.key } : { after: neighbour.key };
}

/** The lists after a move as the server will order them: the optimistic picture (plan decision 27). The block keeps the order of `keys`. */
export function applyPlace(lists: Lists, keys: readonly string[], to: ListId, place: Place): Map<ListId, IssueListItem[]> {
  const moving: IssueListItem[] = [];
  const next = new Map<ListId, IssueListItem[]>();
  for (const [id, items] of lists)
    next.set(
      id,
      items.filter((item) => {
        if (!keys.includes(item.key)) return true;
        moving.push(item);
        return false;
      }),
    );
  moving.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
  const target = next.get(to) ?? [];
  const anchor = place.before ?? place.after;
  const found = anchor === undefined ? -1 : target.findIndex((item) => item.key === anchor);
  // ponytail: an anchor this page does not show (never sent by it) lands at the end until the next load.
  const at =
    found >= 0 ? (place.before !== undefined ? found : found + 1) : place.at === 'top' ? 0 : target.length;
  next.set(to, [...target.slice(0, at), ...moving, ...target.slice(at)]);
  return next;
}

/** A done issue stays where it was done (plan decision 38): it has no handle, no step and no drop position. */
export const isDone = (item: IssueListItem): boolean => item.status.category === 'done';
/** The open part of a list (a sprint's done rows sit at its foot): drops, steps and the menu work on this only. */
export const movable = (list: readonly IssueListItem[]): IssueListItem[] => list.filter((item) => !isDone(item));

/** True when `keys` already sit, in that order, at `place` of `list`: a drop back where it was sends nothing. */
export function samePlace(list: readonly IssueListItem[], keys: readonly string[], place: Place): boolean {
  const at = list.findIndex((item) => item.key === keys[0]);
  if (at < 0 || keys.some((key, i) => list[at + i]?.key !== key)) return false;
  if (place.at === 'top') return at === 0;
  if (place.at === 'bottom') return at + keys.length === list.length;
  if (place.after !== undefined) return list[at - 1]?.key === place.after;
  if (place.before !== undefined) return list[at + keys.length]?.key === place.before;
  return true;
}

/** The Move to menu of the row `key` of the list `from`: one place up and down, its list's ends where it is not already, then every other list; a sprint is entered at its bottom, the backlog at its top. Nothing for a done row (plan decisions 30, 38). */
export type MenuMove = { kind: 'up' | 'down' | 'top' | 'bottom' | 'list'; to: ListId; place: Place };
export function menuMoves(from: ListId, list: readonly IssueListItem[], key: string, sprints: readonly Pick<Sprint, 'number'>[]): MenuMove[] {
  const open = movable(list);
  const index = open.findIndex((item) => item.key === key);
  if (index < 0) return [];
  const up = placeForStep(open, key, -1);
  const down = placeForStep(open, key, 1);
  return [
    ...(up ? [{ kind: 'up' as const, to: from, place: up }] : []),
    ...(down ? [{ kind: 'down' as const, to: from, place: down }] : []),
    ...(index > 0 ? [{ kind: 'top' as const, to: from, place: { at: 'top' as const } }] : []),
    ...(index < open.length - 1 ? [{ kind: 'bottom' as const, to: from, place: { at: 'bottom' as const } }] : []),
    ...sprints
      .filter((sprint) => sprint.number !== from)
      .map((sprint) => ({ kind: 'list' as const, to: sprint.number, place: { at: 'bottom' as const } })),
    ...(from === 'backlog' ? [] : [{ kind: 'list' as const, to: 'backlog' as const, place: { at: 'top' as const } }]),
  ];
}
```

The store follows `IssueListStore` (a `run` counter, `trackPending`, the same-id rule of `add`), plus: `place` answers `{ ok: true }` without a request when the block stays in its list and `samePlace` holds; otherwise it applies `applyPlace` to `lists` at once, chains the request on `private queue: Promise<unknown>` so moves leave in the order made, sends `{ keys, sprint: to === 'backlog' ? null : to, ...place }` to `/projects/:key/order` with `placedIssuesSchema`, and on a refusal puts back the lists it replaced and calls `load(key)` again (a 422 or 409 is `gone`: the anchor, a key or the target sprint changed meanwhile, and the reload shows how; 403 or 404 `forbidden`; anything else `not_saved`). `planSprint` is a no-op while a plan request runs (the dialog's action is disabled while busy too), so a double click plans one sprint. Sprint commands send to `/projects/:key/sprints` (`post`), `/sprints/:number` (`patch`, with the version of that sprint in `sprints()`), `/sprints/:number/end` (`post`, `{}`), parse `sprintListSchema`, replace `sprints`, and load each new sprint's list (`endSprint` reloads all lists). 422 `validation_failed` answers `invalid` with the body's `fields`; 409 `version_conflict` answers `conflict` and reloads the sprints; 409 `sprint_ended`/`sprint_not_active` and 422 `too_many_sprints` answer `conflict` too (the sprints reload). `add` posts as `IssueListStore.add` and appends to the backlog only when its cursor is null.

`backlog-messages.ts`: `PLAN_MESSAGES` (`gone`: "The backlog changed meanwhile. It was loaded again.", `forbidden`: "You can no longer plan in this project.", `not_saved`: "Your change was not saved. Try again.") and `SPRINT_FIELD_MESSAGES` (`startDate.too_small`: "Choose today or a later day.", `startDate.too_big`: "Choose a day within a year.", `startDate.started`: "This sprint has begun: its first day stays.", `startDate.chained`: "This sprint begins the day after the one before it ends.", `endDate.too_small`: "The last day cannot be before the first day or in the past.", `endDate.too_big`: "A sprint lasts at most four weeks.", `name.reserved`: "Current, next and backlog are words assistants use. Choose another name.", `name.too_big`, `goal.too_big`; no message says "Start": decision 34), every string through `$localize`.

`testing.ts`: `SPRINTS` (Sprint 14 active 16 to 26 Nov 2026 with a tally, Sprint 15 planned 27 Nov to 10 Dec, `today: '2026-11-21'`, `lastEnded: null`) and `backlogItem(key, overrides?)` built from `FLEET`'s Task type and To do status (`{ done: true }` gives it the Done status, category `done`).

Edge cases this task pins: drops at both ends and into an empty list, steps at both ends, an unknown key, a block of two, the ends of a list, the menu of a first, last, only and done row, the open part of a sprint, a move to where it already is, a 409 on a move, a refusal of each kind, a move answered after a new load, two quick moves, the quick-add with more pages, a stale sprint version.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass; the initial bundle unchanged (nothing imports the new files yet). Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/{placement.ts,placement.spec.ts,backlog.store.ts,backlog.store.spec.ts,backlog-messages.ts,testing.ts}`. Suggested message: `feat(web): placement and the backlog store`.

---

### Task 11: The sprint meter, the size tally and the reorder motion (group W)

**Files:**
- Create: `apps/web/src/app/ui/atoms/sprint-meter.ts` (+ `.spec.ts`), `apps/web/src/app/ui/atoms/size-tally.ts` (+ `.spec.ts`), `apps/web/src/app/ui/atoms/reorder-motion.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/styles/tokens.css` (component tokens the frames name: `--meter-bar-width`, `--meter-bar-height`, `--meter-gap`; the meter's colours from existing tokens: past `--text2`, today `--accent`, future `--strip-track`), `apps/web/src/styles/motion.css` (the page rules scoped away from the `reorder` type, decision 29), `scripts/tokens.test.mjs` (the accent bar against `--card` in both themes at 3:1; the scoped root rules), the styleguide's glyph section

**Interfaces:**
- Consumes: `SizeChip`, `$localize`, `Intl.DateTimeFormat` through the app's date helpers (`lastChange` style "Mon 30 Nov"), `ApplicationRef`, design system 4.2 "reorder", Task 1 `sprint-*` frames 1 and 2, `backlog-c-*` frame 6.
- Produces:

```ts
// ui/atoms/sprint-meter.ts
/** The working days (Monday to Friday) from `start` to `end`, both included, as `YYYY-MM-DD`. */
export function workingDays(start: string, end: string): string[];
/** Working days from `today` to `end`, both included (today counts only if it is a working day): "4 working days left", "Last day" on the last day. One unit with the meter's name (decision 34). */
export function daysLeft(today: string, end: string): number;
@Component({ selector: 'app-sprint-meter' })
export class SprintMeter {
  readonly start = input.required<string>();
  readonly end = input.required<string>();
  readonly today = input.required<string>();
  // role="img"; its name: "Working day 6 of 10", or "Begins on Mon 30 Nov" before the first day, or "Weekend, 4 of 10 working days left"
}
// ui/atoms/size-tally.ts
@Component({ selector: 'app-size-tally' })
export class SizeTally {
  readonly tally = input.required<SizeTally>(); // contracts' type, imported as SizeTallyCounts
  // each size with a count above zero as its chip and the count, then "No size N"; nothing when all are zero; a visually hidden "Sizes:" first
}
// ui/atoms/reorder-motion.ts
/** The lists a running reorder touches (empty when none): only their rows bind `view-transition-name: row-<id>`, so the names never meet a page transition and a move snapshots its two lists, not every row (design system 4.2 "that list only"). */
export const reordering: Signal<ReadonlySet<string>>;
/** Runs `change` inside a view transition of type `reorder` so rows slide to their new places, or at once under reduced motion or without the API (design system 4.2). `lists` names the lists the move touches. */
export function withReorderMotion(change: () => void, appRef: ApplicationRef, reduced: boolean, lists: readonly string[]): Promise<void>;
```

```ts
// the implementations of the two pure functions
export function workingDays(start: string, end: string): string[] {
  const days: string[] = [];
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86_400_000) {
    const weekday = new Date(t).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}
export const daysLeft = (today: string, end: string): number => workingDays(today, end).length;

// withReorderMotion: a count per list, so overlapping moves do not clear each other's names mid-run.
const running = signal<ReadonlyMap<string, number>>(new Map());
export const reordering = computed<ReadonlySet<string>>(() => new Set(running().keys()));
const bump = (lists: readonly string[], by: 1 | -1) =>
  running.update((now) => {
    const next = new Map(now);
    for (const list of lists) {
      const count = (next.get(list) ?? 0) + by;
      if (count > 0) next.set(list, count);
      else next.delete(list);
    }
    return next;
  });
export function withReorderMotion(change: () => void, appRef: ApplicationRef, reduced: boolean, lists: readonly string[]): Promise<void> {
  if (reduced || typeof document.startViewTransition !== 'function') {
    change();
    return Promise.resolve();
  }
  bump(lists, 1);
  appRef.tick(); // the names are on the rows before the old picture is taken
  // The `reorder` type keeps motion.css's page rules (the root fade and rise) off this transition (decision 29).
  return document
    .startViewTransition({
      update: () => {
        change();
        appRef.tick();
      },
      types: ['reorder'],
    })
    .finished.finally(() => bump(lists, -1));
}
```

- [ ] **Step 1: Write the failing specs**

- `sprint-meter.spec.ts`: `counts Monday to Friday, both ends included` (`workingDays('2026-11-16', '2026-11-27')` has 10 days, none on 21 or 22 Nov), `says the working days left, and Last day on the last` (`daysLeft('2026-11-21', '2026-11-26')` is 4, `daysLeft(d, d)` is 1 on a weekday), `draws one bar per working day with today's marked` (the `today` class on exactly one bar, `past` on the ones before), `marks no bar on a weekend and says so in its name`, `names itself by the working day` ("Working day 6 of 10"), `says when it starts before the first day`, `draws four weeks without passing its container` (a class that lets bars shrink: no layout in jsdom).
- `size-tally.spec.ts`: `shows each size with a count above zero, in size order, then no size`, `shows nothing when the sprint has no issues`, `reads as one phrase to a screen reader` (text content "Sizes: S 4, M 3, L 2, no size 2" through visually hidden separators), `never sums` (no element holds 11).
- `reorder-motion.spec.ts`: `runs the change at once under reduced motion`, `runs the change at once without startViewTransition`, `starts the transition with the type reorder` (the fake receives `{ update, types: ['reorder'] }`), `names only the lists the move touches while it runs and clears them after, also when it fails`, `keeps a list named until the last of two overlapping moves ends` (a fake `document.startViewTransition`).
- `motion.css` (checked by `scripts/tokens.test.mjs`'s CSS read, or a new case beside it): the rules for `::view-transition-old(root)` and `::view-transition-new(root)` sit under `html:not(:active-view-transition-type(reorder))`, so a reorder never fades and lifts the page (the page transition keeps its look); and `daysLeft` counts working days in `sprint-meter.spec.ts` (`daysLeft('2026-11-21', '2026-11-26')` is 4: Saturday 21 and Sunday 22 do not count).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/ui/atoms/{sprint-meter,size-tally,reorder-motion}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `sprint-*` frames 1 and 2: bars `--meter-bar-width` × `--meter-bar-height` with `--meter-gap`, past `--text2`, today `--accent` (the screen's second orange: the spec names it, design system 1), future `--strip-track`; at 390 the bars shrink (`flex: 1 1 0; max-inline-size: var(--meter-bar-width)`). The tally uses `app-size-chip` and the count in `--fs-mono-sm` mono. Both are `aria-hidden` inside and named once on the host. No motion in either.

Not run: `document.startViewTransition({ update, types })` and `:active-view-transition-type()` in the Chrome the browser check uses (pinned by the browser check: Alt+ArrowUp slides one row and the page does not fade; if the DOM types of TypeScript 6.0.3 lack the options form, a local interface, not `any`).

Edge cases this task pins: a one-day sprint, a sprint over a weekend only, two overlapping reorders, four weeks, today before the start and after the end (the meter after a settle never shows an ended sprint, but the atom draws all past), a tally of one size only, all zero.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass; bundle unchanged (lazy users only).

Browser check: `/styleguide` (glyph section) in Chrome, light and dark, 1280 and 390, against `sprint-*.png` frames 1 and 2; VoiceOver reads the meter's and the tally's names once each.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/ui/atoms/{sprint-meter,size-tally,reorder-motion}*`, `apps/web/src/styles/tokens.css`, `scripts/tokens.test.mjs`, `apps/web/src/app/styleguide/**`. Suggested message: `feat(web): sprint meter, size tally and the reorder motion`.

---

### Task 12: The backlog page: route, project navigation, layout and states (group W)

**Files:**
- Create: `apps/web/src/app/issues/backlog-page.ts`, `backlog-page.html` (+ `.spec.ts`), `apps/web/src/app/ui/molecules/quick-add.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/app.routes.ts` (+ `app.config.spec.ts`), `apps/web/src/app/shell/top-bar.ts`, `top-bar.html` (+ `.spec.ts`), `apps/web/src/app/issues/issue-list-page.ts`, `.html` (the quick-add molecule replaces its own field; behaviour and the flow's selector unchanged), `apps/web/src/styles/tokens.css` (`--sprint-pane`, `--quick-add-width` if wave C did not add it)

**Interfaces:**
- Consumes: `BacklogStore`, `PLAN_MESSAGES`, `AppPage` (`width="full"`), `PageHeader`, `PageState`, `EmptyState`, `.wl-list`, `.wl-skeleton`, `ToastService`, `announcePolitely`, `current-url.ts`, Task 1 `backlog-c-*` frames 1 to 5, 8 to 10.
- Produces:

```ts
// ui/molecules/quick-add.ts: the field at the top of a list that adds an issue with Enter (two users now: the issue list and the backlog)
@Component({ selector: 'app-quick-add' })
export class QuickAdd {
  readonly label = input($localize`Add an issue, press Enter`);
  readonly busy = input(false);
  readonly message = input<{ text: string; link?: string } | null>(null); // "Added FLT-12." under the field, polite; the key a link to `link` (decision 34)
  readonly add = output<string>();                 // the trimmed title; empty titles are not emitted
  clear(): void;                                   // the page calls it after a success
}
// issues/backlog-page.ts: the container
// route 'projects/:key/backlog', loadComponent, canActivate [signedIn], title "FLT backlog – wilco"
// providers: [BacklogStore]; mayPlan = computed(() => role !== null && role !== 'Viewer')
```

The page: the header ("Backlog", the quick-add at its end for people who may plan; its "Added FLT-12." message is a link to the issue, decision 34); a grid of two panes, each with its `h2` ("Backlog", "Sprints"), the backlog card starting with a "Skip to sprints" link visible on focus (decision 32) (`grid-template-columns: minmax(0, 1fr) var(--sprint-pane)`, one column below 900 px, DOM order backlog then sprints: decisions 31, 32); the left pane a card with the lead "Your order: what is on top is worked on next." and the backlog's `app-backlog-list` (Task 13); the right pane the sprint cards (Task 14) or the "No sprint planned" empty state; states through `app-page-state` (loading: skeleton rows of the row grid in both panes, `role="status"` "Loading the backlog…" visually hidden; failed: "The backlog could not be loaded." with Try again; missing: "Project not found" with "All projects"). Outcomes map to toasts through `PLAN_MESSAGES` (the page owns the toast, design system 7.2). The top bar's project nav (decision 33): a `nav` named "Project" with "Issues" (`/projects/:key`) and "Backlog" (`/projects/:key/backlog`), the current one `aria-current="page"`, shown when the URL is under `/projects/:key` (not `/projects/new`) or `/issues/:key` (the key's project part).

- [ ] **Step 1: Write the failing specs**

- `quick-add.spec.ts`: `emits the trimmed title on Enter and nothing for a blank one`, `keeps what was typed while busy and clears only when told`, `says the message politely under the field`, `is named by its label` (the flow's `textbox "Add an issue, press Enter"`).
- `issue-list-page.spec.ts`: every quick-add case passes unchanged (run it).
- `backlog-page.spec.ts`: `shows the backlog and the sprints of the project in two panes`, `shows the loading shape, then the page, without a skeleton flash for a fast answer`, `says the backlog could not be loaded and loads again on Try again`, `says when the project is not there`, `says Nothing waiting with the sentence whole, and tells a Viewer who can add one`, `names each pane by its heading and skips to the sprints from the first link`, `says No sprint planned and offers Plan a sprint to a person who may plan`, `shows no quick-add, handle, Move to or sprint action to a Viewer` (role `Viewer` in the project detail fixture), `adds an issue from the field and says Added FLT-7`, `shows a refused move's sentence as a toast and the page as the server has it`, `names the page FLT backlog – wilco`.
- `top-bar.spec.ts`: `shows Issues and Backlog for the open project and marks the current one`, `shows no project nav outside a project and on New project`, `takes the project of an issue page from its key`.
- `app.config.spec.ts`: the backlog route is lazy and signed-in.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/{issues/backlog-page,ui/molecules/quick-add,shell/top-bar,app.config}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To the frames named above. This task renders each list as plain rows (wave C's `app-issue-row` with `[showStatus]="false"` on the list grid, no handle and no drag; decision 28) inside the backlog card and inside a minimal card per sprint (its name only); Task 13 replaces the plain rows with `app-backlog-list`, and Task 14 replaces the minimal cards with `app-sprint-card`. The page's spec cases above assert texts, roles and controls that survive both replacements.

Edge cases this task pins: a fast load, a failed load and its retry, a missing project, an empty backlog with and without sprints, a Viewer, a 10-character key in the header and the title, the nav on every project page.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && pnpm --filter @wilco/web build && pnpm --filter @wilco/e2e exec playwright test --project styleguide && pnpm run format:check`
Expected: all pass; the initial bundle before and after stated (the page is lazy; the top bar grows by the nav only).

Browser check: `/projects/FLT/backlog` and `/projects/HRB/backlog` (a new project) on the dev stack and on port 3000, light and dark, 1280, 1024 and 390, against `backlog-c-*.png` frames 1 to 4, 8 to 10; throttled ("Slow 4G") for the skeleton; `/projects/NOPE/backlog`; Tab from the top bar through the project nav and the quick-add; `e2e/flows/issue-history.spec.ts` still passes (`pnpm run e2e`).

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/backlog-page*`, `apps/web/src/app/ui/molecules/quick-add*`, `apps/web/src/app/issues/issue-list-page*`, `apps/web/src/app/shell/top-bar*`, `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.config.spec.ts`, `apps/web/src/styles/tokens.css`. Suggested message: `feat(web): the backlog page, the project navigation and the quick-add molecule`.

---

**As built in Tasks 13 to 14 (2026-11-22).** Built on the Tasks 10 to 12 commit (`53e7f5f`); where the listings below differ, the code won. (1) Drag is CDK's (`@angular/cdk/drag-drop`), measured first: the initial bundle went from 362.03 to 363.34 kB (rxjs pieces CDK shares land in main) and the lazy backlog chunk from 21.19 to 79.55 kB; frames 09 to 12 draw CDK's lifted row, placeholder and settle, which the browser's own drag of M7's list cannot. (2) `BacklogList` draws its own `ul`/`li` (the drop list and its drag items must be its elements) on the issue list's grid, now one stylesheet both parts use (`issues/issue-list.css`), so the two lists keep one geometry; it takes the backlog card's head and empty text and a sprint card's head and foot through slots (`[listHead]`, `[listEmpty]`, `[listFoot]`) and an empty sprint's drop sentence through `emptyText`. An empty list keeps its `ul` (no list role while empty) over what it says, so it still takes a drop and lights (frame 11). While loading the page draws `IssueList`'s skeleton, so `BacklogList.items` is never null. (3) `IssueRow` gained the `[issueRowLead]` slot after its link (tab order link then handle, and the handle paints over the link's stretched hit area without a z-index) and `shortcuts` (`aria-keyshortcuts` on the link of an open row); `app-backlog-row` became `app-backlog-handle` (`issues/backlog-handle.ts`): the handle is the only per-row part, the row stays wave C's. (4) Done rows are no drag items at all, so no `cdkDropListSortPredicate` is needed: CDK counts only open rows, a drop index past them (the pointer entered below the done rows, where CDK appends its placeholder) lands after the last open row, and a done row sorts after the slot (`order`). `applyPlace` now keeps a list's done rows at its foot, as the server lists them (a move to a sprint's bottom showed after its done rows). (5) The lifted row is a preview in the list's DOM (`cdkDragPreviewContainer` parent; CDK shows it in the top layer, so the card does not clip it) so it inherits the grid's tokens, without the popover's own frame; the slot is drawn by the list it is over (dashed in the backlog, the orange line in a sprint); a sprint's rows make room on `--dur-base`; under reduced motion no tilt and no settle. After the review the lifted row takes the width of the list it is over (no `matchSize`; `cdkDragStarted` and `cdkDragEntered` measure the list) and hangs `--lift-offset` (30 px) below the pointer, a `translate` that settles onto the slot on the drop (frame 10); it is `inert` and shows its grip. (6) Alt+Arrow and Move to run inside `withReorderMotion` with the lists they touch (`motionName`), a drop does not; every move is said when it is shown ("Moved FLT-531 above FLT-530.", "below", "to the top", "to the bottom", "to Sprint 15", "to the backlog"); "FLT-531 is already at the top." is said by the list. `reducedMotion()` now lives in `ui/atoms/reorder-motion.ts` (the reorder list's copy went), because a feature may not import `shell/`. Move to's items carry the frames' icons (new `to-top`, `to-bottom`, `sprint`, `backlog`) and are 44 px high below the split. (7) `SprintDialog` follows the remove dialog: the page hands it `submit`, the dialog stays open on refused fields (each under its field, focus on the first), on a newer version ("This sprint changed while you were editing. Your change was not saved.", the plan's words, at the top as `role="alert"`) and on a request that did not get through, and closes otherwise (the page says the rest as a toast: `too_many_sprints` with the ten-sprints sentence, another conflict with the backlog's "changed meanwhile"). An edit sends only what changed, and an edit that changes nothing sends nothing. `SPRINT_FIELD_MESSAGES` adds `name.too_small` ("Give the sprint a name."); the frames' proposed wordings for the two date errors were not taken (the plan's strings stand). The dialog card hides an empty body line (`p:empty`). (8) "End sprint now" asks through `ConfirmDialog.confirm` with a `run` (added after the review): the confirm stays open with "End sprint" busy ("Ending the sprint…"), Cancel unavailable and Escape held until the answer (frame 15); while it is open a second end asks nothing, and focus then goes to the Sprints heading with the ended notice said. (9) The planned card's Edit is named "Edit Sprint 15", the active card's More "More for Sprint 14"; the edit of a later sprint's start is offered only for the first sprint when it is planned (`first`), and the note "Later sprints move by the same number of days." shows when later sprints exist. A Viewer's empty sprint shows no drop sentence. The ended notice's glyph is the plain check, not the frames' circled one. (10) Editing the first planned sprint's First day moves Last day in the dialog by the same days and sends both, so the server stores the last day the dialog shows (`changeSprint` moves the whole sprint with its start). The backlog card's lead carries the visually hidden keyboard sentence for people who may plan only. Token-test rule 8 adds `--control-ring` on `--canvas` and on `--card` (the dashed slot and drop area). (11) After the review: a row with nowhere to go (the only row, no sprint) has no handle, no shortcut and no drag; after Move to into a sprint whose row lands past its loaded rows focus goes to that sprint's heading; after a refused move whose sprint is gone, to the Sprints heading, and after a refused drop only when focus went with the row; a refused move answered after the page left does no focus work; the backlog `h2` and a sprint's `h3` show the focus ring as the Sprints heading does. The sprint dialog asks for a cleared First day or Last day ("Choose the first day.", the new `endDate.required` "Choose the last day.") instead of saving without it, finds the refused field by a template ref, clears the top sentence while it sends again, and says "Today, a Monday, is proposed." on a Monday; planning a sprint says "Sprint 15 is planned.". `addDays` and the new `daysBetween` live in `ui/atoms/sprint-meter.ts`; the shell's copy of `reducedMotion()` went; `--divider-below` replaces the two 1 px rule tokens; `menu.css` offers `--menu-item-height` (Move to's 44 px rows below the split); the issue list's skeleton rules moved to `issue-list-skeleton.css`, which only `IssueList` loads; the slot is as tall as a row (its dashed box drawn inside it); the open handle takes the `--select-ring` ring.

### Task 13: Backlog rows: drag, Alt+Arrow and Move to (group W)

**Files:**
- Create: `apps/web/src/app/issues/backlog-list.ts` (+ `.spec.ts`), `apps/web/src/app/issues/backlog-row.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/issues/issue-row.ts` (+ `.spec.ts`: the projected lead cell and `showStatus`, decision 28; the issue list's existing cases pass unchanged), `apps/web/src/app/issues/backlog-page.ts`, `.html` (the drop list group, the announcements, focus after a move), `apps/web/src/styles/tokens.css` (`--drag-shadow` if Task 1 names one)

**Interfaces:**
- Consumes: `CdkDropListGroup`, `CdkDropList`, `CdkDrag`, `CdkDragHandle`, `CdkDragPlaceholder` (`@angular/cdk/drag-drop`), `appMenuPanel`, `appMenuItem`, `MENU_POSITIONS`, `CdkMenuTrigger`, wave C's `IssueRow` (its cells: type icon, key `sm`, title link, priority glyph, size chip, face), `placeForDrop`, `placeForStep`, `menuMoves`, `movable`, `samePlace`, `withReorderMotion`, `reordering`, `announcePolitely`, Task 1 `backlog-c-*` frames 5 to 7 and 10.
- Produces:

```ts
// issues/backlog-list.ts: one drop list (the backlog or a sprint's); presentational
@Component({ selector: 'app-backlog-list' })
export class BacklogList {
  readonly id = input.required<ListId>();
  readonly items = input.required<readonly IssueListItem[] | null>(); // null: skeleton rows
  readonly sprints = input.required<readonly Pick<Sprint, 'number' | 'name' | 'state'>[]>(); // for Move to
  readonly canPlan = input(false);
  readonly dragOff = input(false);           // below 900 px (decision 31)
  readonly hasMore = input(false);
  readonly emptyText = input<string>('');
  readonly moved = output<{ keys: string[]; to: ListId; place: Place; how: 'drag' | 'step' | 'menu' }>();
  readonly more = output<void>();
  focusRow(key: string, on: 'link' | 'handle'): boolean; // the page calls it after a move; false when the row is not in this list
  focusHeading(): void;                                  // after a rollback when the moved row is gone
}
// issues/backlog-row.ts: one li (cdkDrag) around wave C's app-issue-row [showStatus]="false" (decision 28), with the handle (a button that opens Move to, also the drag handle) projected into its lead cell; a done row projects nothing
@Component({ selector: 'app-backlog-row' })
export class BacklogRow {
  readonly item = input.required<IssueListItem>();
  readonly moves = input.required<readonly (MenuMove & { label: string })[]>();
  readonly canPlan = input(false);
  readonly step = output<-1 | 1>();          // Alt+ArrowUp, Alt+ArrowDown on the link or the handle
  readonly pick = output<MenuMove>();
}
```

The handle is `button` named "Move FLT-531" (`aria-haspopup="menu"`, `aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"`, as is the row's link; at least 24 × 24 px), shown on hover and focus, always present for keyboard users (visible on focus; at 390 always visible). Alt+ArrowUp/Down on the row's link or handle emit `step`; the page computes the place with `placeForStep` over `movable(list)`, calls `store.place` inside `withReorderMotion` (with the one list it touches), announces "Moved FLT-531 above FLT-530." or "below", keeps focus on the moved row's link (`focusRow(key, 'link')`); at a list's end it sends nothing and announces "FLT-531 is already at the top." (or "at the bottom"). The menu's labels: "Move up", "Move down", "To the top", "To the bottom", "Sprint 14 · active", "Sprint 15", "Backlog" (`menuMoves`, decision 30); a menu move runs inside `withReorderMotion` with the lists it touches, and afterwards focus goes to the moved row's handle in its new list (`focusRow(key, 'handle')` on that list once it has redrawn, replacing CDK menu's return to a trigger that no longer exists). After a refused move and the reload, focus goes to the moved row if a list still shows it, else to the heading of the list it was in (`focusHeading`). A drop announces "Moved FLT-531 to Sprint 15." (another list) or "Moved FLT-531 below FLT-530." (same list), runs no view transition (CDK animates the drop: decision 29), and sends nothing when it lands where it was (`samePlace`); CDK's own drag announcements are not relied on. A finished drag does not also open the menu (CDK's `cdkDragStarted` sets a flag the click handler reads), and a click without movement does. The placeholder is the dashed slot in the backlog and the orange insertion line in a sprint (frame 6); the lifted row has `--drag-shadow`; under reduced motion CDK's drop animation is off (`.cdk-drag-animating { transition: none }` in the reduced-motion block). A done row in a sprint's list has no handle, no steps and no Move to, and `cdkDropListSortPredicate` allows an index up to and including the first done row's index (the foot of the open part, which is index 0 in an all-done sprint) and refuses every index after it, so nothing drops among the done rows (decision 38). Rows bind `view-transition-name: row-<id>` only while their list is in `reordering()`.

- [ ] **Step 1: Write the failing specs**

- `issue-row.spec.ts` (added): `projects a lead cell when one is given and keeps its grid area empty otherwise`, `leaves the status out when showStatus is false`.
- `backlog-row.spec.ts`: `names the row's link by its key and title` (the link is `app-issue-row`'s), `opens Move to from the handle with every move of the row`, `emits a step for Alt+ArrowUp and Alt+ArrowDown on the link and on the handle, and nothing for a plain arrow`, `tells assistive technology the shortcut` (`aria-keyshortcuts` on the link and the handle), `shows no handle and no menu to a person who may not plan, and none on a done row`, `does not open the menu at the end of a drag, and opens it on a click`, `draws the empty face and nothing for no size`.
- `backlog-list.spec.ts`: `emits the place of a drop from the drop index` (CDK's `cdkDropListDropped` event built by hand: `{ previousContainer, container, previousIndex, currentIndex, item }`; the place is `placeForDrop` over the target's open rows without the dragged row, at `currentIndex`, which is right for a drop within one list and between two), `emits a move into another list with its place`, `offers every move of a drag in the Move to menu` (for each open row, every place a drag could reach is reachable through Move up, Move down, the ends and the other lists, applied repeatedly), `refuses a drop among the done rows of a sprint` (the sort predicate), `names the list by its heading`, `draws skeleton rows while items are null`, `shows the empty text whole and Show more without a number`, `turns drag off below the breakpoint and keeps Move to`.
- `backlog-page.spec.ts` (added): `moves a row with Alt+ArrowUp and says where it went` (the request body, the announcement, focus on the row's link), `says the row is already at the top and sends nothing`, `moves a row to a sprint from Move to, says so and puts focus on its handle there`, `rolls the rows back, says the backlog changed and puts focus on the moved row or its list's heading when the move is refused`, `sends nothing for a drop where the row was`, `slides rows under the reorder motion and not under reduced motion` (the `reordering` set holds the touched lists only).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/{backlog-row,backlog-list,backlog-page}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To the frames named above. Not run: CDK drag-drop across a `cdkDropListGroup` in this zoneless app with signal inputs (pinned by Task 16's flow, which drags with the mouse; if dragging fails there, stop and report: Move to and Alt+Arrow still cover every move, so the flow's keyboard half is not blocked).

Edge cases this task pins: a drop at the top, the bottom and the middle, into an empty sprint, back where it was (no request: `samePlace`, Task 10), Alt+Arrow at both ends (no request, "already at the top" announced), Move up and Move down at 390 (the only path to a middle place without drag), focus after Move to and after a rollback, a 160-character title, a 10-character key, a done row in a sprint (no handle, no drop among done rows), a Viewer, 390 px (drag off), reduced motion, a drag that ends on the handle.

- [ ] **Step 4: Run the tests**

Run: as Task 12 Step 4.
Expected: all pass; bundle stated.

Browser check: on port 3000 with FLT holding twelve issues and two sprints: drag within the backlog, into a sprint, into an empty sprint, back; Alt+ArrowUp and Down with VoiceOver on (the announcements); Move to from the keyboard alone (Tab to a row, Tab to its handle, Enter, arrows, Enter); 390 px (no drag, Move to works, no horizontal scroll); reduced motion on (no slide); light and dark against `backlog-c-*.png` frames 5 to 7 and 10.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/{backlog-list*,backlog-row*,backlog-page*,issue-row*}`, `apps/web/src/styles/tokens.css`. Suggested message: `feat(web): reorder the backlog by drag, Alt+Arrow and Move to`.

---

### Task 14: The sprint pane: cards, planning and editing a sprint, ending one early (group W)

**Files:**
- Create: `apps/web/src/app/issues/sprint-card.ts` (+ `.spec.ts`), `apps/web/src/app/issues/sprint-dialog.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/issues/backlog-page.ts`, `.html`

**Interfaces:**
- Consumes: `SprintMeter`, `daysLeft`, `SizeTally`, `BacklogList`, `appMenuPanel`/`appMenuItem` (the card's More menu), `ConfirmDialog.confirm`, `Dialog` from `@angular/cdk/dialog` with `dialog.css`, `app-form-field`, `appInput` (`input type="date"`, `textarea`), `app-select` (`look="field"`, the length), `SPRINT_FIELD_MESSAGES`, `BacklogStore.planSprint`, `.changeSprint`, `.endSprint`, Task 1 `sprint-*` frames 1 to 7 and 9.
- Produces:

```ts
// issues/sprint-card.ts: presentational
@Component({ selector: 'app-sprint-card' })
export class SprintCard {
  readonly sprint = input.required<Sprint>();
  readonly today = input.required<string>();
  readonly previous = input<Sprint | null>(null);   // for "Begins when Sprint 14 ends on Thu 26 Nov"
  readonly items = input.required<readonly IssueListItem[] | null>();
  readonly sprints = input.required<readonly Sprint[]>();
  readonly canPlan = input(false);
  readonly hasMore = input(false);
  readonly moved = output<{ keys: string[]; to: ListId; place: Place; how: 'drag' | 'step' | 'menu' }>();
  readonly more = output<void>();
  readonly edit = output<void>();
  readonly end = output<void>();
  focusRow(key: string, on: 'link' | 'handle'): boolean; // passed through to its app-backlog-list, so focus follows a row moved into this sprint (decision 30)
  focusHeading(): void;
}
// issues/sprint-dialog.ts: opened with Dialog.open(SprintDialog, { data }); answers the body or undefined
export type SprintDialogData =
  | { mode: 'plan'; chainedAfter: Sprint | null; weeks: number; nextNumber: number; today: string }
  | { mode: 'edit'; sprint: Sprint; first: boolean; today: string };
export type SprintDialogResult = CreateSprint | Omit<ChangeSprint, 'version'>;
```

The card: the active one with name, "active", the meter, "4 working days left" / "Last day", the goal, its list, and the More menu ("Edit sprint", "End sprint now"); a planned one with name, its dates ("Fri 27 Nov to Thu 10 Dec"), the goal and Edit, its list, the foot with `app-size-tally` and the begins line (decision 34). The pane under the cards: "Plan next sprint" (a quiet line button) when fewer than ten are open, the quiet line "Ten sprints are planned. Plan more when one ends." when ten are, or the empty state with "Plan a sprint" when none is. Each card's name is an `h3` and names its list (decision 32). The dialog's fields are "First day" and "Last day" (never "Start": decision 34), its action is disabled while busy (one sprint per double click), and an early end refused as `sprint_not_active` shows "This sprint is no longer running. The sprints were loaded again." as a toast. The notice "Sprint 14 ended on Thu 26 Nov." above the cards while `lastEnded.endDate` is within seven days of `today`. The dialog keeps what was typed when the server refuses it, shows each field's message under its field (`app-form-field` error), and the conflict sentence at its top; the page reloads the sprints on a conflict. "End sprint now" asks through `ConfirmDialog.confirm({ heading: 'End Sprint 14 now?', body, action: 'End sprint', tone: 'default' })` with the body of decision 34 (the next sprint's name, or the backlog).

- [ ] **Step 1: Write the failing specs**

- `sprint-card.spec.ts`: `shows an active sprint's meter, days left and goal`, `says Last day on its last day`, `shows a planned sprint's dates, goal, tally and when it begins`, `says Begins on its day when no sprint runs`, `offers Edit sprint and End sprint now on the active sprint only to a person who may plan`, `shows the empty sprint's sentence and no tally`, `shows a 60-character name and a 200-character goal whole` (wrapping, no ellipsis on the goal), `names its list by its heading`.
- `backlog-page.spec.ts` (also): `says why Plan next sprint is gone at ten open sprints`, `says the sprint is no longer running when an early end is refused`.
- `sprint-dialog.spec.ts`: `plans the first sprint with a first day, a length and an optional name and goal` (the result body), `labels the days First day and Last day and never says Start`, `disables Plan sprint while busy`, `proposes the next Monday, or today on a Monday`, `shows a chained sprint's first day as a sentence and no field`, `keeps the last length for a chained sprint`, `edits name, goal and end, and the start only of the first planned sprint`, `shows each refused field's sentence under its field and keeps what was typed`, `closes with nothing on Cancel and on Escape, and puts focus back on the button that opened it`.
- `backlog-page.spec.ts` (added): `plans a sprint and shows its card`, `ends the running sprint after the confirm and shows where its issues went`, `does nothing when the confirm is cancelled`, `shows that a sprint ended for seven days`, `reloads the sprints and says so when an edit meets a newer version`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/{sprint-card,sprint-dialog,backlog-page}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To the frames named above. Dates shown with the app's day format ("Thu 26 Nov", as `lastChange` formats a day), never a raw ISO day. The native date field takes `min` = today and `max` = today plus 365 days for a first day, and `min` = the first day for a last day; the server's answer is the rule (the field's `min` is a convenience). One accent per screen: "Plan a sprint" and "Plan sprint" are ink, the quick-add keeps the orange.

Edge cases this task pins: a sprint planned on a Monday and on a Sunday, a chained sprint, the tenth open sprint (no "Plan next sprint"), a refused start, a refused end, a conflict, an early end with and without a next sprint, the confirm cancelled, a sprint name of 60 characters, a goal of 200, a Viewer, the dialogs at 390 (`sprint-390-light.png`).

- [ ] **Step 4: Run the tests**

Run: as Task 12 Step 4. Expected: all pass; bundle stated.

Browser check: on port 3000: plan the first sprint, plan the next, edit the end (the next one moves), end the running one early (the next begins today, the issues moved), keyboard alone through the dialogs (focus starts in the first field, Escape closes, focus returns), light and dark, 1280 and 390, against `sprint-*.png` frames 1 to 7 and 9.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/{sprint-card*,sprint-dialog*,backlog-page*}`. Suggested message: `feat(web): sprint cards, planning and editing sprints, ending one early`.

---

**As built in Tasks 15 to 17 (2026-11-23).** Built on the Tasks 13 to 14 commit (`55961fe`); where the listings below differ, the code won. (1) The Sprint row is decision 35's property select (sprint frame 17), plain text for a person who may not work (`mayWork`), for a done issue and until the sprints are read; the dispatch's "read-only None / Sprint 15" is the done-issue case. Its choices are `sprintOptions` (with `sprintPlace`, the "Sprint 14 · active" words, now shared with the backlog's Move to, which had its own copy); the rail emits a new `planned` output (a plan is no `UpdateIssue`), and "None" is quiet. (2) `IssueStore` reads `GET /projects/:key/sprints` after the page is shown (the role arrives with the project, so the read cannot join the first `Promise.all`), only when `mayWork`; a failed read leaves the row as text. `plan()` runs in the store's save queue (so its answer never lands between a PATCH and its answer), shows the sprint at once, takes the sprint from the `PlacedIssues` answer and reads the history again, instead of a second GET of the issue; a 409 or 422 is `gone` (the issue and the sprints read again), 403 or 404 `forbidden` and `project_archived` `archived` (the project read again too), anything else `not_saved` with the issue put back: the page's existing sentences, no new strings. The store spec is named "plans the issue into a sprint and reads its history again". (3) The activity reads the API's rank words back (`orderPlace`: `after KEY`, `before KEY`, `top of …`, `bottom of …`, `the backlog`) so the sentence is translated, the key drawn with the key atom (never broken inside), and an unknown shape shown as it is; `sprint` changes follow decision 34, and a change with neither side says "moved this to the backlog". `foldOrderMoves` (`issues/activity-fold.ts`) folds entries that hold only rank rows, by one person (never an entry without one) over one channel (fix wave: the line names one), within ten minutes of the run's newest; `ActivitySection.row()` maps a page's first entry to the row it shows in, so focus after "Show earlier changes" survives a fold. (4) An entry without a person is wilco's: the mark in a new `ink` tone (`--text` with the beacon in `--card`, sprint frame 18's caption) without the faces' ring, named "wilco", for every such entry (it replaces milestone 3's "System" with the rule face; three activity specs changed with it). (5) Specs changed beyond Task 15's list: the rail's and the page's row lists gain `['Sprint', 'Backlog']`, and `issue-page.spec.ts` counts nine terms; `fleetIssue` has `sprint: null`. (6) Task 16: the flow is `e2e/flows/backlog.spec.ts` (a project of its own through the API, archived at the end); step 3 asserts the meter's name in both forms (a weekend draws no orange bar) and fills the organisation's day from `GET …/sprints`; the drag is real (CDK driven in pointer steps, then into the top half of the row), so no `test.fixme`; step 6 also plans the issue from the Sprint row with the keyboard. The styleguide's "Planning" section (`styleguide/planning-parts.ts`) took the meters and tallies from Glyphs and adds backlog rows, three sprint cards, the dialogs and the busy end confirm; `STYLEGUIDE_SHOWS` gains `backlog-list.ts`, `sprint-card.ts` and `sprint-dialog.ts`. The styleguide walk found the handle's fade-in racing the focus ring: keyboard focus now shows the handle at once (`transition: none` under `li:has(:focus-visible)`, so a click keeps the fade: fix wave), and the walk's `tabTo` reaches 400 stops. (7) Task 17: the spec, the design system (5.1 atoms, the quick-add molecule, the backlog organisms and the issue page additions in 5.3, `ConfirmRequest.run`/`busyLabel`, `--menu-item-height`, `--divider-below`, the meter and drag tokens, the 4.2 drag pattern, the Move announcement ruling in 5.5, 2.6's nav pill amended, row C2) and the README; the README does not yet name part B's tools (`get_board`, `start_issue`), which are on `main` and are part B's to describe.

### Task 15: The issue page: the Sprint row and the new activity lines (group W)

**Files:**
- Modify: `apps/web/src/app/issues/details-rail.ts`, `details-rail.html` (+ `.spec.ts`), `apps/web/src/app/issues/property-options.ts` (+ `.spec.ts`: `sprintOptions`), `apps/web/src/app/issues/issue.store.ts` (+ `.spec.ts`), `apps/web/src/app/issues/issue-editor.ts` (+ `.spec.ts`) or wherever wave C put the rail's pickers' save path (Task 0 says), `apps/web/src/app/issues/activity-list.ts`, `.html` (+ `.spec.ts`), `apps/web/src/app/issues/testing.ts` (`fleetIssue` with `sprint`)

**Interfaces:**
- Consumes: wave C's `DetailsRail` (property rows, `app-select look="property"`, `appSelectOption`), `IssueStore`, `SaveOutcome`, `PersonLabel`, `Mark` (`app-mark`, the wilco mark for the system's face), the contracts' `SprintList`, `PlacedIssues`, Task 1 `sprint-*` frame 8.
- Produces:

```ts
// issues/property-options.ts
export function sprintOptions(list: SprintList): SelectOption<number | null>[]; // "Backlog" (null) first, then each open sprint: "Sprint 14 · active", "Sprint 15"
// issues/issue.store.ts
readonly sprints: Signal<SprintList | null>;          // loaded beside the project detail, for people who may plan
plan(sprint: number | null): Promise<SaveOutcome>;    // POST /projects/:key/order { keys: [key], sprint }; then reads the issue again (its sprint and history)
```

The Sprint row sits after Size; its value is `issue.sprint?.name ?? (issue.resolvedAt !== null ? 'None' : 'Backlog')`; for a Viewer, for a done issue (decision 38) and while the sprints have not loaded it is plain text. A refused plan maps to the page's existing outcome sentences (`not_saved`, `forbidden` if wave C added it). The activity's words (decision 34): `sprint` with old and new displays, `rank` with its new display, and an entry whose `actor` is null drawn with the wilco mark in the face's place and named "wilco", its channel "automation" in the existing channel words. Consecutive `rank` entries by the same person within ten minutes, with no other entry between them, show as one line with the last place (decision 40); the fold is display only (`foldOrderMoves(entries)`, a pure function beside the list, with its spec).

- [ ] **Step 1: Write the failing specs**

- `property-options.spec.ts`: `offers the backlog first, then the open sprints with the running one marked`.
- `details-rail.spec.ts`: `shows the issue's sprint, or Backlog for an open issue and None for a done one`, `offers the Sprint row as plain text to a Viewer and for a done issue`, `emits the chosen sprint` (or the backlog as null).
- `issue.store.spec.ts`: `loads the project's sprints beside its detail`, `plans the issue into a sprint and reads it again`, `answers not_saved and keeps the issue for a refused plan`.
- `activity-list.spec.ts`: `says a move into, between and out of sprints`, `says a move in the order with its place`, `folds eight order moves by one person into one line with the last place, and keeps moves by two people or split by a comment apart`, `draws the system's entry with the wilco mark and the automation channel`.
- `issue-page.spec.ts`: every existing case passes unchanged (the fixture's `sprint` is `null` by default).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/{property-options,details-rail,issue.store,activity-list,issue-page}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `sprint-*` frame 8 in wave C's rail vocabulary. `IssueStore.load` requests `GET /projects/:key/sprints` beside the project detail it already loads, only when the project role is not Viewer (a Viewer sees the value from `issue.sprint` and needs no list).

Edge cases this task pins: an issue in the running sprint, in a planned one, in none, in an ended one (null), a done issue ("None", plain text), eight folded order moves, a Viewer, a refused plan, an activity entry with both sprint and rank rows under one request, the system's entry.

- [ ] **Step 4: Run the tests**

Run: as Task 12 Step 4. Expected: all pass; `issue-page.spec.ts` unchanged; `e2e/flows/issue-history.spec.ts` unchanged and green.

Browser check: `/issues/FLT-1` on port 3000: choose a sprint with the keyboard alone, see the activity line; a sprint ended by the settle shows the system's entry; a Viewer; light and dark, 1280 and 390, against `sprint-*.png` frame 8.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/{details-rail*,property-options*,issue.store*,issue-editor*,activity-list*,testing.ts}`. Suggested message: `feat(web): the issue's sprint in the Details rail, and order and sprint moves in its activity`.

---

### Task 16: The backlog flow and the styleguide (group F)

Runs after groups A and W are merged into one tree.

**Files:**
- Create: `e2e/flows/backlog.spec.ts`
- Modify: `apps/web/src/app/styleguide/**` (a "Planning" section: the sprint meter in every frame-1 state, the size tally, backlog rows in every state, a sprint card active and planned, the sprint dialog in both modes, with `NOW` fixed), `e2e/styleguide/styleguide.spec.ts` (axe over the section with a Move to menu open, light and dark), `e2e/styleguide/keyboard-and-narrow.spec.ts` (the new stops; 390 without horizontal scroll)

- [ ] **Step 1: Write the flow**

`backlog.spec.ts` (Anna K. signs in through the development form; a run-unique project key, `F` and seven clock characters, as the other flows; invented titles):
1. Creates the project, opens Backlog from the project nav, adds three issues with the quick-add ("Sync stalls when the device clock changes", "Crew switcher in the header", "Dark map style"); the backlog lists them in that order.
2. With the keyboard alone: focuses the third row's link, presses Alt+ArrowUp twice; the list reads Dark map style, Sync stalls…, Crew switcher…; reloads; the same order.
3. "Plan a sprint": today, 2 weeks, goal "First pilot"; the card shows "active", a meter with one orange bar and the days left.
4. Moves "Crew switcher in the header" into the sprint through its Move to menu (Tab to its handle, Enter, choose the sprint); the row is in the sprint's card; reloads; still there.
5. Drags "Sync stalls…" into the sprint with the mouse (Playwright `dragTo` on the handle, or `mouse.move/down/move/up` in steps as CDK needs); the row lands above or below "Crew switcher…" where it was dropped. If CDK's drag cannot be driven, the step is marked `test.fixme` with the reason, and steps 2 and 4 stand for it.
6. Opens the moved issue: the Details rail says the sprint; the activity says "moved this to Sprint 1".
7. "Plan next sprint": the second card says when it begins; its tally shows nothing until an issue with a size is in it; sets a size on one issue and moves it there; the tally says it.
8. "End sprint now", confirms: the next sprint is active from today; the unfinished issues are in it; the notice says the first one ended today.
9. At 390 × 844: no horizontal scroll (`document.documentElement.scrollWidth <= 390`), the handles are buttons, Move to works, and "Move up" in a row's menu moves it one place (the only way to a middle place without drag).
10. axe (WCAG 2.2 AA tags) clean on the backlog in light and dark, with a Move to menu open and with the sprint dialog open (`checkAccessibility(page, name)`).

- [ ] **Step 2: Run it**

Run: `pnpm run e2e`
Expected: the existing flows pass unchanged (`issue-history`, `connect` with its six read tools, `page-transition`) and the new flow passes.

- [ ] **Step 3: The styleguide**

Run: `pnpm --filter @wilco/e2e exec playwright test --project styleguide && pnpm --filter @wilco/e2e typecheck && pnpm run format:check`
Expected: all pass; screenshots of the Planning section saved as report artefacts.

- [ ] **Step 4: Checkpoint**

Files: `e2e/**`, `apps/web/src/app/styleguide/**`. Suggested message: `test(e2e): the backlog flow with the keyboard, the mouse and at 390, and the planning parts in the styleguide`.

---

### Task 17: Spec, design system and README (group F)

**Files:**
- Modify: `docs/superpowers/specs/2026-11-19-wilco-design.md`, `docs/design/design-system.md`, `README.md`

- [ ] **Step 1: The spec**

- Section 7, the `issue.rank` rule: replace "A move (from phase 2) sends "put X between A and B": the server locks the neighbour rows, computes the key, and retries once on a collision. Reordering does not change `version` and is not written to history." with the as-built rule: a move names one neighbour (before, after, or an end of a list), runs under the project row's lock, writes the keys for the moved block in one statement (the rank constraint is deferrable), rebalances the project's keys past 64 characters, is written to history as the `rank` field with the place in words, and changes neither `version` nor `updated_at` (decisions 3 to 8 of this plan, marked as a change of 2026-11-21).
- Section 7, "Tables in phase 1": a sentence that phase 2 part A adds `sprint` and `issue.sprint_id`.
- Section 11, "Backlog (phase 2)": replace "How the first sprint starts and what happens to unfinished issues is part of the phase 2 design." with the rules of decisions 13 to 17 in two sentences (the first sprint is planned with a day and a length and every later one follows the last; a sprint is active from its first day and ends after its last, or early with "End sprint now", and its unfinished issues move to the next sprint or to the backlog).
- Section 10's tool table: phase 2 row says `move_issues_to_sprint` is built (part A) and how it also reorders.
- Section 18 "Proposals": "the order of issues kept in history, and the end-of-sprint rule (unfinished issues to the next sprint or the backlog)" added as proposals, with the three owner questions of decisions 6, 16 and 38.

- [ ] **Step 2: The design system**

5.1: the sprint meter and the size tally built (contracts as Task 11), the reorder motion as `withReorderMotion`. 5.2: `app-quick-add` built (two users). 5.5: the reorderable list's row says the backlog drags across lists in its own organisms and shares `withReorderMotion` (decision 29). 4.2: the "reorder" row's "Used by" adds the backlog. Section 10 "Explicitly deferred": strike the sprint meter; keep the history strip, kbd and the drop area for the board. Section 11: row C2 "Backlog and sprints" with the mockups, the controller's choices of Task 1, and the parts.

- [ ] **Step 3: README**

The features list gains the backlog and sprints; "Known limits" gains: sprints end when someone next reads them (settle on read, decision 17), "today" is UTC until the organisation's time zone can be set, another person's moves show on the next load.

- [ ] **Step 4: Checkpoint**

Files: `docs/superpowers/specs/2026-11-19-wilco-design.md`, `docs/design/design-system.md`, `README.md`. Suggested message: `docs: the order, the backlog and sprints in the spec, the design system and the README`.

---

### Task 18: As built (controller)

The controller appends an "As built" section to this plan: what each task changed against its plan (with the reports' departures), the migration's final number, the owner questions still open (decisions 6, 16 and 38) and the defaults built, the migration number checked again right before group A merged (decision 2), and, if M7 merged after group A, the two archived lines of decision 37 and Task 9's archived case applied at that merge, the controller's choices in Task 1, the explain output of Task 9, the bundle sizes and the test counts before and after, and what nobody verified in a real browser. Then the controller sends the owner the before and after screenshots of the backlog and the issue page's Sprint row at 1280 and 390, light and dark, and one paragraph on what part B (boards) builds on this.

## Done for this plan

- A project has one order of issues; people move issues by drag, Alt+Arrow and Move to, and assistants with `move_issues_to_sprint`; every move is in the issue's history with the place in words, and no move changes `version`.
- Sprints are planned with a day and a length, follow each other without gaps, are active from their first day with no button to begin them, end on their last day or early, and move their unfinished issues on by one rule written by the system.
- The backlog page matches `backlog-c-*` and `sprint-*` at 1280, 1024 and 390, light and dark, with every state drawn, and works with the keyboard alone.
- Every planning command checks the ability on each issue or the project, refuses a Viewer with a recorded 403, answers a hidden project like a missing one, and holds under concurrent moves, edits, creates and settles (Task 9).
- `pnpm run ci` green; the existing flows pass unchanged; the MCP read tools are still six.

## Not in this plan

Boards and their filters, "since your last visit", the history strip, releases, the epic panel and parent field, filters on the backlog, realtime, creating or ending sprints over MCP, the sprint goal risk line, WIP limits, "revert my last changes" (decision 36). Each gets its own plan in part B or later.

## As built (2026-11-23)

Where the code departs from this plan or settled what it left open, taken from the reports of groups p2aa and p2ab (API), the API integration int1, p2aw-a to p2aw-c (web) and `p2a-mockups-report.md`, all in `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/`, and the CI log `.superpowers/sdd/logs/ci-p2a-web.log`. The dated "As built in Tasks ..." paragraphs above stay as written and cover web Tasks 10 to 17 only; this section adds Tasks 0 to 9, the integration and the web fix rounds. The plan above is not rewritten. Commits: the plan `4f4f021`; the mockups `19d99ee` (11 `backlog-c-*` and `sprint-*` files); contracts `2dbbfba`; API part 1 `d2bcaa2`, `b37b895`; API part 2 with its fix round, one commit, `0befa3d`; the integration on `feat/api-integration`: part A merged at `f2d23c1`, `4b6b48e`, fixes `26d3ab1`, `eb0cad4`, `0f2bff2`, into `main` at `90594d3`; web part 1 `595aaac`, `53e7f5f`; part 2 `5ce4ea1`, `55961fe`; part 3 `b73c918`; documents `5cbd70f`; the API test address fix `cf23e10`, merged at `a365c34`. `feat/p2a-web` reached `main` by fast-forward.

### Departures and rulings

- The owner's message of 2026-11-21 ("just work until the app has the full flow of backlog, boards, configuration") replaced the mockup-approval gate: `backlog-c-*` and `sprint-*` were drawn and built with this plan's default answers, and no owner approval of any mockup is recorded. The screenshots of Task 18 are still owed to the owner.
- Migration as built: `0009_order_and_sprints` (written as `0007`). Milestone 4's `0007_project_importing` merged first and milestone 7's became `0008_project_configuration`, so part A was renumbered at `f2d23c1`; part B's `0010_board_visits` followed (`21c09bf`). Decision 2's check before the merge: no migration had landed on `main` since the base, and no placeholder `0007` is left in code or tests (int1 reviews). This plan's text still names `0007`.
- Milestone 7 merged in the same integration, so decision 37's archived lines were applied there: the archived check sits in `PlanningService.inPlan`, `lockProject` also reads `archived_at` and `importing_since`, `due()` skips archived projects, `create` keeps M7's recorded `Denied` under the lock, and Task 9's `it.todo` became a real archived case plus a Viewer case (`4b6b48e`). A `grants.e2e-spec` snapshot of the application role's grants was added.
- Owner decisions built with their defaults (spec section 18 lists them as open): the order kept in history without rank rows, with decision 40's fold (6); unfinished issues go to the next open sprint or the backlog, no sprint created for them (16); a done issue keeps its sprint (38). Decision 7 ("already in place") is judged across the whole order, not per list, with a `ponytail:` note.
- Task 1 choices (`p2a-mockups-report.md`; the drawing workflow's own report was overwritten and is lost): rows `density="compact"`; `--sprint-pane` 42 % (not 38 %); the meter's geometry as component tokens with outlined future bars; empty states 16/22; the conflict as the danger line; done rows with the glyph and a `--text3` title; priority and size dropped below 420 px of card. "Backlog" as both h1 and h2 was left as the owner's call; the frames' date-error wording was not taken.
- Tasks 3 and 4: one `todayOf` read per command; `mayPlan` is asked before the number parse, so a Viewer's `PATCH /sprints/abc` is a recorded 403; reserved names are NFKC-normalised without `\p{Cf}` characters (uniqueness of names rejected, decision 26); one `SPRINT_NUMBER` pattern for query and path; the role guard adds `user`.
- Tasks 5 to 9 fix round: a move racing a close could pull a done issue out of its sprint (blocker), fixed with `forNoKeyUpdate('issue')` on `place`'s read; a Viewer's move is refused and recorded once before the lock; the ambiguous-name message ends "...or rename one of them."
- Task 9 explain, 10,000 issues: the backlog walks `issue_project_list`, 0.28 ms; a sprint's list with the listing's correlated subquery took 5.86 ms, uncorrelated it walks `issue_sprint_list` in 0.31 ms (built uncorrelated); `today` over `pg_timezone_names` cost 4.4 ms per call, now looked up only when `settings ? 'timeZone'` (0.02 ms).
- Web fix rounds not in the paragraphs above: the store keeps `base` and `pending` and repaints, because a move made during a reload was wiped (blocker); `everyPriority` became a boolean `compact` (paragraph 10 to 12 still names `everyPriority`); the project nav marks its page with `isActive`; the top bar is two lines under 900 px, not 640; "Ask a project Admin or Member to plan one." for a Viewer and an archived project; "Plan a sprint" was drawn and built (paragraph 10 to 12's "not drawn yet" is superseded); the lifted row sits over the slot (`--lift-offset: -8px`, `--lift-offset-line: 12px`), not 30 px below the pointer as paragraph 13 to 14 says; the 79.55 kB there is the drag probe, not the backlog chunk; the end confirm holds 10 s with Escape checked.
- Initial bundle: 361.03 kB before, 362.03 after part 1, 364.07 after part 2, 364.30 kB final (warning 396 kB, error 420 kB); the lazy backlog page 126.31 kB.

### How it was verified

Each group had an implementer, an engineering reviewer, a second reviewer (security with database probes for the API groups, design for the web groups) and a fixer working test-first or by mutation. Web checks in Chrome only (playwright-core) against the built image with the Content-Security-Policy, at 1280, 1024 and 390 px, light and dark, reduced motion, axe on WCAG 2.2 AA, compared frame by frame with mockup crops. Every manual browser check stubbed the API; only the Playwright backlog flow ran against the real stack.

Final CI on the merged tree (`ci-p2a-web.log`, with milestones 4 and 7 and part B's API): contracts 84, API unit 737 in 27 files, API e2e 1317 in 71 files, web 1739 in 154 files, Playwright 60. Part A alone on `feat/p2a-api`: contracts 30 to 54, API unit 544 to 561, API e2e 817 to 933 and one todo. Web before part 1: about 1511; Playwright 58.

### Not verified

- Safari and Firefox (Chrome only), a screen reader (no VoiceOver or NVDA), touch drag (no touch hardware, no emulated `hover: none`), real Google sign-in, two real people against the real API at once, and the MCP smoke checklist with real assistant clients (`docs/release/mcp-smoke.md` still says "not run yet"), including `move_issues_to_sprint`.
- No manual browser check against the real API; the reorder slide on backlog rows (seen on milestone 7's list only); skeletons beyond 900 ms; the remaining dark twins and the no-sprint state at 390; the Sprint row as text while sprints load; mockup frames backlog 12, 14, 23, 24 and sprint 05, 07, 09, 14, 19 to 23 one by one.
- API reviews: e2e mutations reasoned, not run (p2ab engineering); the blocker's fix not tested by its reviewer; int1's engineering review ran no database test.
- Seen failing intermittently: `dev-sign-in` in `resetTestDatabase` (p2aa, p2aw-a's first CI), a `sprint-end` hook (p2ab), `placeholder-users` once (int1). `flake-investigation.md` traced them to a TCP self-connect on `[::1]:54320` (`localhost` resolved to `::1` first; the port lies in macOS's ephemeral range), proven for `dev-sign-in` and inferred for the others; fixed by `cf23e10` (test addresses use 127.0.0.1), on `main` from `a365c34`.

### Carried forward

- Owner: decisions 6, 7, 16 and 38; "Backlog" twice; the snap of the lifted row to its slot; "wilco" as the name of entries without a person, imports included; no Sprint in the 390 Details summary; the app-designed states of design-system section 10 (the handle at once on keyboard focus, "Sprint 15 is planned.", "Today, a Monday, is proposed.", the Sprint row as text until sprints are read).
- `settings.timeZone` is never written; its first writer must validate it with `Intl` (reading a zone costs about 4 ms). `Issue.sprint` is still optional in the contracts. A sprint named "the backlog" is not reserved and misreads in activity lines. Escape does not cancel a drag (CDK has no public cancel). Decision 8 assumed the web reloads lists after its own moves; it does not. Table-wide grants (issue UPDATE, project INSERT, organisation DELETE) wait for a migration.
- Part B builds on the one order (`place`), the sprint scope and the activity lines of this part.

## Check log

Three checks of 2026-11-21 (engineering, data and concurrency, UX and design; reports in `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/p2a-plan-check-{eng,data,ux}.md`), each finding verified against `main` at `feab6b8` (and the M7 and wave C plans) before it was applied. One line per finding: fixed (where), or rejected (why).

**Engineering.** Blocker, duplicate keys over MCP: fixed (decision 41; Task 2 refine on the upper-cased keys and its case; Task 5 `place()` refuses repeated numbers and its direct-call case; Task 8 case). Important 1, `mcp-eras` nine tools: fixed (Task 0, Task 8 Files and Known flips). Important 2, Task 7 typecheck through `search_issues`' spread: fixed (Task 2's `tools.ts` edit takes `sprint` out of the rest). Important 3, archived projects: fixed (decision 37, Task 9 case, Task 18). Important 4, M7 merge points: fixed (decision 2 lists the files, `db.types.ts` regenerated, Task 0 row, Global Constraints lock paragraph). Important 5, the file name: fixed (renamed; header note). Important 6, the row duplicating `IssueRow`: fixed (decision 28: `IssueRow` gains a lead slot and `showStatus`, the backlog row wraps it; Tasks 12, 13). Minor 1, 409 as `not_saved`: fixed (Task 10: 409 is `gone`, 404 `forbidden`). Minor 2, the system entry with the reader's origin: fixed (decision 17, Task 6 listing and assertions). Minor 3, ambiguous and reserved sprint names: fixed (decisions 13, 26; Tasks 4, 8). Minor 4, Task 7's stated failure: fixed. Minor 5, Kiritimati: fixed (two zones and a bad zone, Task 4). Minor 6, the decision-7 gap query and deleted rows: **rejected**: `neighbours()` takes `low` and `high` as the nearest rows that are not moved, deleted ones included, so the rows strictly between them are only moved rows and the gap query can never see a deleted row; the case described (a deleted row inside an already adjacent block) rewrites the block's keys once, after which `low`/`high` frame the block and every repeat writes nothing; excluding deleted rows from `low`/`high` instead would let a new key equal a deleted row's key, which the unique constraint covers. Minor 7, rebalance and stale recorded ranks: fixed (decision 8 names the ceiling). Minor 8, no write-path test for `sprint`: fixed (`SPRINT_WRITES`, Task 4, Task 6). Minor 9, listing errors: fixed (`ERAS` imported, unused `place` import removed, `actorColumns` imported as a type for `HistoryActor`, which does use it, `sprintNumberOf`'s type aligned). Minor 10, year 10000: fixed (decision 13, 422 `too_big` a year ahead, Task 4 case, the web field's `max`). Minor 11, HRB private and not created: fixed (created private in Task 4's frame; Task 5 points to it). Minor 12, `create`'s inline lock: fixed (Task 5, decision 37). Minor 13, `Issue.sprint` without a settle: fixed (decision 24: `load()` ignores a sprint past its last day; Task 7 case) and the done issue's MCP text (decision 26, Task 8). Minor 14, a drop back where it was: fixed (Task 10 `samePlace` and its store case).

**Data.** Important 1, archived and M7's lock rule: fixed (decision 37). Important 2, the migration number checked once: fixed (decision 2: next free number at merge time, checked again before group A merges; Task 18). Important 3, chain shifts without a record: fixed (decision 14, `shifted` in `sprint_changed` and `sprint_ended`, `AUDIT_DETAIL_KEYS`, Tasks 4 and 6 assertions). Important 4, the same issue twice: fixed (decision 41). Important 5, done issues leaving their sprint: fixed (decision 38, an owner question with its default; Task 5 case replaces `takes a done issue into a sprint`; Tasks 10, 13, 15). Important 6, visibility changed while a move waits: fixed (decision 37, `stillMay` on the row read under the lock, 404 unrecorded; Task 9 case for a move and a create). Important 7, M7 edits the same files as Task 4: fixed (Task 4 Files note and the seven-or-eight check count; Task 0 row). Minor 1, integer overflow: fixed (`sprintNumberSchema`, nine digits, contract cases). Minor 2, far-future start: fixed (as eng minor 10). Minor 3, a double click plans two sprints: fixed in the web (Task 10 store no-op while busy, Task 14 disabled action); no client id on the API: a sprint is not an MCP write and the web is its only caller. Minor 4: fixed (as eng minor 2). Minor 5: fixed (as eng minor 13). Minor 6, a cursor across a rebalance: fixed (decision 8 names it). Minor 7, 422 before the right: fixed (Tasks 5 and 9 send real keys). Minor 8, the lock pair for part B's `link_issues`: accepted as a note here; no change in this part (history rows reference their own issue only). Minor 9: fixed (as eng minor 8). Minor 10: fixed (as eng minor 9). Minor 11, value and display disagree when coming from an ended sprint: fixed (decision 16 says so). Minor 12, `plan` kept for tokens: fixed (decision 20: no token keeps `plan`; the matrix's `project plan` is `writes && scope === null`). Minor 13: fixed (as eng minor 3). Minor 14: fixed (renamed). Minor 15: confirms important 2. Minor 16, an invalid zone fails every read: fixed (decision 12, `today` looks the zone up in `pg_timezone_names` and falls back to UTC; Task 4 case; Task 0 hands M7 the write-side validation).

**UX.** Important 1, every reorder fading the page: fixed (decision 29, the `reorder` view-transition type, `motion.css` scoped, Task 11 specs; a drop runs no view transition). Important 2, no middle place without Alt: fixed (decision 30, "Move up"/"Move down" in Move to; Task 10 `menuMoves`, Task 13, Task 16 step 9). Important 3, two keyboard patterns with M7: fixed on this side (decision 39: one vocabulary and one motion helper); M7's plan is not this plan's file, so Task 0 hands its controller the one-line change. Important 4, Alt+Arrow undiscoverable and silent at the ends: fixed (decision 30, `aria-keyshortcuts`, the hidden lead sentence, "already at the top"; Task 13 specs; frame 7). Important 5, focus lost after Move to and a rollback: fixed (decision 30, `focusRow(key, 'handle')`, `focusHeading`; Task 13 specs). Important 6, done rows moved to places that do not show them: fixed (decision 38, `movable`, the sort predicate; Tasks 10, 13). Important 7, the long tab order: fixed (decision 32, `h2` per pane, `h3` per sprint, lists named by headings, "Skip to sprints"; Tasks 12, 14; frame 1). Important 8, "Start": fixed (decision 34 and 15 wording, frames 3 to 5, `SPRINT_FIELD_MESSAGES`, the meter's name, Task 14 spec). Important 9, "Sprint: Backlog" for a done issue: fixed (decision 35 "None", Task 15, frame 8, and `get_issue` says `none`). Important 10, the activity flooded by order moves: fixed (decision 40, Task 15 `foldOrderMoves`, frame 8). Minor 1, the active sprint card departs from `backlog-light.png`: fixed (decision 32 names the departure; frame 1 draws a long active sprint). Minor 2, a new issue out of sight: fixed ("Added FLT-122." is a link; decision 34, Task 12). Minor 3, "Plan next sprint" vanishing at ten: fixed (decision 34 line, Task 14, frame 7a). Minor 4, the refused move undrawn: fixed (frame 7a; the `sprint_not_active` words in decision 34). Minor 5, `reordering` a boolean: fixed (a per-list count, names on the touched lists only; Task 11). Minor 6, units: fixed (working days in both; `daysLeft`). Minor 7, 390 frames and the handle size: fixed (frame 10 top bar, frame 8 at 390, 24 × 24 px in decision 32 and Task 13). Minor 8, the quick-add called orange: fixed (frame 1 says line pill). Minor 9, the Viewer's empty backlog: fixed (wave C's pattern, decision 34, Task 12 spec). Minor 10, a drag also opening the menu: fixed (Task 13 spec and the flag). Minor 11: fixed (renamed).
