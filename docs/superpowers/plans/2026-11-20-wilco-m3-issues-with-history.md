# wilco Milestone 3 (Issues with history) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person creates a project from a built-in template and creates, edits and moves issues in the browser, and every change is written to an append-only history that the issue page shows with who, what, how and when.

**Architecture:** Migration `0003_projects_and_issues` adds the project and issue tables and `issue_event`, which is guarded like `audit_log`. `ProjectService` and `IssueService` are the only code that writes them: each command finds its row through the visible-projects helper, checks the ability on the tagged row, applies the change and writes its history in one transaction, and thin controllers expose the commands under `/api/v1` with `zod/mini` contracts. The Angular app gains a project list, a plain issue list and the phase 1 issue page, built on one `fetch` client and small signal stores, and a Playwright flow drives the built image in CI.

**Tech Stack:** everything from milestones 1 and 2, plus `fractional-indexing` 4.0.0, `marked` 18.2.1, `@playwright/test` 1.65.1 and `@axe-core/playwright` 4.14.0.

**Spec:** `docs/superpowers/specs/2026-11-19-wilco-design.md` (sections 5, 6, 7, 8, 9, 11, 15 and, in section 17, milestone 3 and "The issue page in phase 1"). Mockups: `docs/design/beacon/`.

**What this plan rests on:** `.superpowers/research/m3/decisions.md` (the decisions for this milestone; where they and the spec disagree the spec wins, and "Decisions made in this plan" says where that happened), the CASL part of `.superpowers/research/m2/FACTS.md` with the working code in `.superpowers/research/m2/casl-snippets.md` (it already holds the Project and Issue subjects and `visibleProjectIds`), and the milestone 2 web files in `.superpowers/research/m2/web-snippets/` as the model for clients, stores, guards, the face and the CDK menu. `.superpowers/research/m3/plan-findings.md` holds three independent checks of this plan, and `.superpowers/research/m3/web-snippets/` holds the working files the web check ended with: every web file of Tasks 9 to 13 with its spec (180 web specs passing with lint, typecheck, the token test and the build), the contracts, the end-to-end package and `tools/fake-api.mjs` (a stand-in API the check used; it is not a repository file). They are a verified starting point for Tasks 9 to 14, not a replacement for the tasks: where they and this plan differ, the plan wins (known differences: the stores here run their own requests inside `PendingTasks.run`, the Markdown renderer keeps the task-list state and drops non-`https` images, and Task 13 changes the Labels assertion of Task 12; the snippets still write `.pill-accent` and `.pill-ink`, which this plan names `.pill .accent` and `.pill .ink`), and a file that already exists in the repository is merged with the snippet, never replaced by it. These snippet files are older than milestone 2's review and fix wave and break its specs if copied, so the repository's version is the base and only this plan's changes go into it: `session/session.store.ts`, `session.client.ts`, `session.guards.ts` (no `status` or `'error'`, `signOut(): void`), `app.config.ts` (drops the eager `load()`), `shell/user-menu.html` (button radios, no "Could not sign out" alert), `sign-in/sign-in-page.*` (no page title, busy state or "Try again"), `shell/top-bar.*` (no `@error` block) and `people/face.html` (a fifth drawing). `.superpowers/` is not tracked by git: the controller makes sure the folder is present in the tree the implementer works in.

Checked for this plan on 2026-11-20 (Node 24, pnpm 12.4.1, TypeScript 6.0.3 with the three strict flags), in scratch installs and in the three checks of `plan-findings.md`:

- `fractional-indexing` 4.0.0: `generateKeyBetween(null, null)` is `'a0'`, `generateKeyBetween(last, null)` gives `'a1'`, `'a2'` and so on, and 200 keys made this way sort in creation order when compared byte by byte, which is what `COLLATE "C"` does.
- `marked` 18.2.1: with `new Marked({ gfm: true, renderer: { html, checkbox, image } })`, `parse(source, { async: false })` is typed and returns a `string` (only with `async: false` at the call site). The `html` override turns block and inline raw HTML into escaped text, the `checkbox` override replaces a task item's `<input type="checkbox">` with the text `[x] ` or `[ ] `, and an `image` override that returns `false` for an `https:` address falls back to marked's own `<img>`. A `javascript:` link target is left in the `href` by marked itself.
- Angular 22.3.0 as installed in the repository: the built-in HTML sanitizer's allow-list has no `script`, `style`, `iframe`, `object`, `form` or `input` and no `on*` or `style` attribute, and it rewrites a `javascript:` address to `unsafe:javascript:`, logging `WARNING: sanitizing unsafe URL value …` (and `WARNING: sanitizing HTML stripped some content` when it removes markup) with `console.warn` in development mode. `Route.title` accepts a `ResolveFn<string>`. Every web listing of Tasks 9 to 13 ran as written under `ng test --watch=false` (180 of 180), apart from the changes this plan made after that check (the Labels assertion, the Markdown renderer, the console spy, and from the reconciliation with milestone 2: the 403 refresh case of `api-client.spec.ts`, `SessionStore.load()` and its spec, the two `aria-busy` lines of the sign-in spec, the `.pill.accent` selector and the `SessionClient` stub of Task 10's specs).
- `@playwright/test` 1.65.1 with `@axe-core/playwright` 4.14.0: the flow and the configuration in Task 14 type-check, and the flow passed twice in a row (new keys each time), axe included in light and dark, against the built web app served with the Content-Security-Policy and a stand-in API. The compose stack, `scripts/e2e.sh` and `--with-deps` were not run. pnpm resolves the `playwright-core` peer of `@axe-core/playwright` to the 1.65.1 that `@playwright/test` brings, asks for no build approval and adds no `minimumReleaseAgeExclude` entry. `axe-core` 4.14.1 knows the tag `wcag22aa`, which selects the `target-size` rule (24 px).
- `zod/mini` 4.6.7: every schema in the Interfaces blocks of Tasks 2, 4 and 5 compiles and parses as the tests expect, including `z.strictObject`, `z.trim()`, `z.uuidv7()`, `z.omit`, `z.partial`, `z.pick` and `z.extend`, with the issue codes the tests expect (`invalid_type` for a missing or fractional `version`, `unrecognized_keys` for a key `z.partial` of a strict object does not know). A mini schema fits the structural `Parser<T>` type of Task 9.
- The helper bodies this plan prints (`newId`, `suggestKey`, `projectKeyOf`) were run with the values their tests expect, and the write-path pattern of Task 5 was run over write and non-write samples and over today's `apps/api/src` (no match).
- PostgreSQL 18, against the SQL the API tasks prescribe: the migration of Task 1 applies on a database holding milestone 1 and 2 data, with every constraint, index, grant and trigger as listed and nothing cascading; the role guard query; twenty concurrent creates in Task 5's order (lock, id lookup, counter, last rank) give gapless numbers and ranks in number order, and five creates with one id give `[200, 200, 200, 200, 201]`; the update and transition rules of Tasks 6 and 7, two edits or moves from one version giving one 200 and one 409; the history grouping and the text cursor of Task 8 (every group once, where a `Date` cursor lost 8 to 10 of 15); the Task 3 ability table and `visibleProjectIds`.

The API test listings themselves have not been run, because their code does not exist yet: each listing is the specification of its task. Where a listing and a library disagree, stop and report instead of bending either.

This plan covers milestone 3 only. It builds on milestone 2 as its plan (`docs/superpowers/plans/2026-11-20-wilco-m2-sign-in-and-roles.md`) describes it: `startApp`, `testEnv`, `freshDatabase`, `rows`, `one`, `auditRows`, `signInAs` and `cookieOf` in `apps/api/test/support/`, `Caller`, `AuditLogService` with `byCaller`, `MembershipService`, `defineAbilityFor(caller, bindings)`, the `AuthGuard` with `CurrentCaller()` and `CurrentAbility()`, `ZodPipe`, `GET /api/v1/users`, and in the web app `SessionStore`, `Face`, `UserMenu`, the route guards and the shared classes. If milestone 2's final review changed one of these names or signatures, the controller corrects the Consumes line of the tasks that use it before dispatching them.

## Global Constraints

- **Commits.** Each task ends with a checkpoint that lists the files and a suggested message. The implementer leaves the tree ready and does not commit; the controller commits on the milestone branch. No `Co-Authored-By` lines and no mention of AI in commit messages. Never push, never merge, never commit on `main`.
- Never hard-wrap prose in any file (README, comments, messages). One paragraph is one line.
- Nothing from a real company goes into the repository: no names, keys, data or branding. Examples use the invented project "Fleet" (FLT), the domains `example.com`, `example.org` and `example.net`, and the invented people Anna K., Piotr, Jan S. and Tom R.
- No `license` field and no `LICENSE` file: the licence is still not chosen.
- Node `>=24.15.0`, `.nvmrc` holds `24`. In this environment start every shell command that runs `node`, `pnpm`, `ng` or `playwright` with `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&`.
- pnpm `12.4.1`, plain workspaces. `minimumReleaseAgeExclude` entries pnpm adds for very recent releases are expected and are kept. The four new pins are old enough that pnpm adds none (`marked` 18.2.1 published 2026-11-16, `@playwright/test` 1.65.1 on 2026-11-13, `@axe-core/playwright` 4.14.0 on 2026-10-15; observed in the web check).
- TypeScript `6.0.3` everywhere, with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. The API is ESM: relative imports end in `.js`.
- Exact pins, no `^` or `~`. No existing version changes. New in this milestone, and nothing else: `fractional-indexing` 4.0.0 (API, Task 5; no dependencies, no peers), `marked` 18.2.1 (web, Task 12; no dependencies, no peers, Node 20 or newer), and in the new workspace package `e2e` (Task 14) `@playwright/test` 1.65.1 (Node 20 or newer) and `@axe-core/playwright` 4.14.0 (Node 22.12 or newer, its peer `playwright-core` comes with Playwright), next to the already pinned `typescript` 6.0.3 and `@types/node` 24.19.2 that the package needs to type-check itself. None of the four has a peer on Angular or TypeScript. Still not added: `@casl/angular`, `@casl/ability` in the web app, an HTTP client library, TanStack Query, a Markdown sanitizer library, a dialog or editor library, a UUID library. If a pinned version does not install or its peers clash, stop and report instead of loosening the pin.
- Every task leaves the tree formatted (`pnpm exec prettier --write` on the files it created or changed) and leaves `pnpm run ci` green.
- The running API connects only as the application role. The migration role's credentials are used only by the migrate command and by tests.
- All times in the database are `timestamptz` from the database clock. Primary keys default to `uuidv7()`. Nothing that history points to is hard-deleted. History refers to people by id only: no name and no email address goes into `issue_event` or `audit_log`, their `meta` and `details` included.
- **One write path.** Only code under `apps/api/src/issues/` writes `issue` and `issue_event`, and every command there checks permission, applies the change and writes its history in one transaction. No change to the write path lands without a test that reads the history it wrote.
- **History is append-only.** `issue_event` and `audit_log` cannot be updated, deleted or truncated, so no test cleans their rows up: a test file starts from a fresh database (`freshDatabase()`, which drops the schema as the migration role) and asserts on what it caused.
- **Permission.** A service finds a project or an issue only through `visibleProjectIds`, and then checks the ability on a tagged row (`subject('Issue', {...})`, a fresh object each time), never on a bare subject type. A project or issue the caller cannot see answers exactly like one that does not exist: 404, never 403.
- Tests run against the real PostgreSQL from `docker compose up -d --wait db`, in the database `wilco_test`, one file at a time, as in milestones 1 and 2. Every test that builds the application passes `NODE_ENV: 'test'`, which `testEnv` does.
- Do not improvise around a library. The four new libraries and the Angular features this plan names were checked only as far as the list above says. Where a step says "not run", it names the test that pins the behaviour and what to do if the test fails.
- Schemas in `@wilco/contracts` are written with `zod/mini` (`import * as z from 'zod/mini'`), never classic zod: wrappers and checks are functions (`z.optional(...)`, `z.nullable(...)`, `z.extend(...)`, `.check(z.minLength(1))`), never chained methods. The API may use classic zod for query and path parameters.
- Every timestamp in a contract is an ISO 8601 UTC string as `Date.prototype.toISOString()` produces it, never a raw database value.
- Error bodies of wilco's own routes are JSON of the form `{ statusCode, code, message }`, where `code` is a stable lower-case word that tests and the web app read. Two codes carry one more key: `validation_failed` carries `fields` (field name to a code word, never a value) and `version_conflict` carries `version` (the current one). No message contains a secret, a setting's value, an email address or what a person typed.
- Every user-facing string in the web app is wrapped for translation (`i18n` attribute or `$localize`). English is the only language.
- Colours come only from the tokens in `apps/web/src/styles/tokens.css`. No colour literals in components: the token test fails on any `#rgb`, `rgb(` or `hsl(` in another file under `apps/web/src`. Pages and controls use the shared classes in `src/styles.css` instead of copying those styles.
- Every action in the web app works with the keyboard alone and shows its focus (`.focus-ring`). Status is always a glyph plus the name, never colour alone. Orange (`--accent`) is used for one action per screen at most.
- The API sends `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`. The web app must work under it: no inline scripts and no inline event handlers, requests only to its own origin. The Angular dev server does not send this header, so it is checked on the built app served by the API.
- The web build keeps its budgets as `apps/web/angular.json` sets them: a warning at 400 kB for the initial bundle and at 4 kB for one component's styles (errors at 500 kB and 8 kB). A build that prints a budget warning is a failure to report with the sizes, not a reason to raise a budget. Layout that more than one screen uses lives in the shared classes of `src/styles.css`, and a component whose own styles would pass 4 kB is split into smaller components. Measured in the web check: 395.63 kB initial with milestone 2 and Task 9, 409.30 kB after Task 10 without a remedy, 331.73 kB after Task 10 and 350.39 kB after Task 13 with the menus of the top bar in `@defer` (Task 10).
- **Asking the ability.** Services ask the ability only through `allowed(ability, action, subject(...))` from `access/ability.ts`, never `ability.can(...)`: `apps/api/src/access/ability-usage.spec.ts` fails on any `.can(` or `.cannot(` in `apps/api/src` outside the ability files. Tests under `apps/api/test/` may call `.can(`. A refusal on the ability answers `{ statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' }`, the body milestone 2 already sends.
- **Stores and `whenStable()`.** In the web app, every store method that sends a request runs it inside `inject(PendingTasks).run(...)`, so every component that uses a store (page, switcher, panel) is awaited by `fixture.whenStable()` in its spec.
- **Whitespace in templates.** Angular drops whitespace-only text between elements, so adjacent elements whose text a spec reads with spaces are separated with `&ngsp;` (`<span class="name">{{ project.name }}&ngsp;</span><span class="mono">{{ project.key }}</span>`).
- Local ports: API 3000, web dev server 4200, PostgreSQL on host port 54320.

## Review Focus

Each line names a condition the spec implies and the tests that pin it.

1. Two people edit or move the same issue from the same version. One change is saved, the other is refused with the current version and leaves no history, and the person who lost is told and sees the current issue. (Task 6 `lets only one of two edits based on the same version through` and `refuses an edit based on an old version and says which version is current`; Task 7 `lets only one of two moves from the same version through`; Task 13 `reloads and says so when somebody else changed the issue first`)
2. A change leaves no history entry, or a history row is altered afterwards. Every command's rows are read back with actor, channel, credential and request id, the application role has no right to change them or to choose their id or time, the trigger stops the table's owner, the API refuses to start as a role that could, a column grant included, and no other module writes the issue tables. (Task 1 `the application role has no right to %s`, `the trigger stops the owner of the table on %s`, `refuses a role that may %s issue_event`, `refuses a role that may update a column of %s`, `lets the application role choose neither the id nor the time of %s (%s)` and `keeps the time an import brings, and stamps every other row`; Task 5 `fills in the defaults and writes one history row` and `finds such writes only under src/issues`; Task 6 `writes one history row per changed field, all under one request`; Task 7 `moves to a status, with a note, and writes it to history`)
3. A Member reads or changes an issue in a project they cannot see, or learns that it exists. Every route answers exactly as for a project that does not exist, nothing is written, and a row that is visible but not allowed is refused on the ability. (Task 4 `hides a private project from a Member as if it did not exist`; Task 8 `answers a Member exactly as it answers for a project that does not exist` and `checks the ability on the row, not only what the caller can see`)
4. A move breaks the workflow, or leaves the resolved time or the resolution out of step with the status: a status that needs a resolution gets none or a made-up one, a reopened issue keeps its resolution, a project that narrowed its workflow is ignored. (Task 7 `asks for a resolution from the list when the status has one`, `keeps the resolved time between two done statuses and clears the resolution where there is no list`, `clears the resolved time when the issue is reopened`, `follows the workflow once a project narrows it` and `leaves every issue with a resolved time exactly when it is done, and a resolution only from its status`)
5. Issues are created at the same moment, or the same create is sent twice because the answer was lost. Numbers and ranks never collide and follow one order, and a repeated create returns the first issue without a second row, a second history entry or a burnt number. (Task 5 `gives issues created at the same moment their own numbers and ranks, in one order`, `answers a repeated create with the same issue and writes nothing`, `makes one issue out of the same create sent five times at once` and `refuses an id that somebody else used, or that lives in another project`; Task 11 `sends the same id again when the first try failed`)

Also pinned, though outside the five: Markdown that carries script or markup (Task 12 `shows raw HTML as text instead of passing it on` and `never lets script, handlers or script addresses into the page`); a body that names a field the caller may not set (Task 5 `refuses what does not fit the project`, Task 6 `refuses values that do not fit`); a key taken by two people at once (Task 4 `refuses a key that is taken, also when two people ask at once`); a name that changes after history was written (Task 8 `looks people up when it is read and keeps status and type names as they were written`); a cursor a client made up (Task 8 `refuses a limit or a cursor it cannot use`); and a task list or an image address in a description (Task 12 `keeps the state of a task list as text, and drops images that are not https` and `shows https images only, and keeps the state of a task list readable`).

## Decisions made in this plan

The decisions file leaves these open, or the code as it stands forces them. Each is binding for the tasks below. Departures from the decisions file are marked **Departure**.

1. **Order.** The tables come first, then the two things every service needs (error bodies and abilities), then projects, then the issue commands one by one, then reading history. The web follows the API in the order a person meets the screens, and the end-to-end flow comes when all of them exist.
2. **What a service receives. Departure.** The decisions file writes `create(caller, ...)`. A service needs three things from the request: the caller for history, the ability for the check, and the bindings for `visibleProjectIds`. They travel together as `Access = { caller, ability, bindings }`, which the guard attaches and `CurrentAccess()` hands to controllers. Milestone 2's `CurrentCaller()` and `CurrentAbility()` stay. The ability is the guard's, but every command (`ProjectService.create`, `IssueService.create`, `update`, `transition`) reads the caller again inside its transaction: `select 1 from "user" where id = $caller and disabled_at is null`, as the first statement of `ProjectService.create`'s transaction and right after the lock in the three issue commands. No row means 403 `forbidden` with nothing written, no audit entry included, as `MembershipService.change` answers a caller disabled while it waited; the guard's answer to that person's next request stays 401 `unauthenticated`. The accepted window: a role change or a disable that commits after that read is not seen by the command. Reads take no such step.
3. **Error bodies.** The error filter of milestone 1 rebuilds every coded body as exactly three keys, which would drop `fields` and `version`. It now sends a coded body whole, with `statusCode` taken from the exception. `ZodPipe` answers a body that does not match its schema with 422 `validation_failed` and `fields`, and keeps 400 `invalid_request` for path and query parameters. This changes one milestone 2 answer: `PATCH /users/:id/role` with an unknown role is now 422, and its test is updated in Task 2. A `fields` value is the zod issue code (`too_small`, `invalid_format`, `invalid_value`, `invalid_type`, `too_big`, `unrecognized_keys`) or, for a rule the service checks, `unknown`.
4. **Not found.** An unknown, malformed or invisible project key answers `{ statusCode: 404, code: 'project_not_found', message: 'Project not found' }`, and the same for issues with `issue_not_found` and `Issue not found`. A malformed key is not a 400: a key that cannot exist is not found. 403 `forbidden`, with milestone 2's message `You are not allowed to do this.`, is left for an action on something the caller can see: creating a project as a Member, and any issue command the ability refuses on a visible row. Every check goes through `allowed()`.
5. **Database details.** `issue` points at its type and status through composite foreign keys that include `project_id`, so an issue can never hold a type or status of another project. `check (resolution is null or resolved_at is not null)` keeps a resolution off an open issue. `issue_event.request_id` is `not null`. One transition per pair: `unique nulls not distinct (project_id, from_status_id, to_status_id)`. `issue_event` gets the same partial unique index on `(source, external_id)` as `issue`. The role guard's message names the table it found changeable.
6. **Template files.** A template is a typed object with `types` and `statuses` in their order, and `transitions: 'any'`. `ProjectService` turns `'any'` into one `workflow_transition` row per status with `from_status_id` null and the status's name. Positions are the array indexes.
7. **Creating a project.** The ability is checked before the key, so a Member learns nothing about which keys exist. The insert uses `on conflict do nothing`, and no row back means 409 `project_key_taken` with nothing written. The audit entry is `project_created` with target type `project` and details `{ key, template }`. A refusal is logged with outcome `denied` and details `{ key }`, after the fact, as milestone 2 does.
8. **Creating an issue.** The transaction first locks the project row (`for no key update`), then looks for a client-supplied id, then takes the number and the rank. A repeat is recognised by the `created` history row: same project and `actor_id` equal to the caller. Any other use of the id, in another project or by another person, is 409 `id_conflict`. A client-supplied id must be a UUIDv7. The type defaults to the project's first `standard` type by position, the status to its first `todo` status by position.
9. **Updating.** The transaction locks the issue row (`for no key update`), compares the version, and compares each sent field with the stored value. Fields that did not change write nothing. A request that changes nothing answers 200 with the issue as it is: no history, same version. History rows are written in a fixed order: title, description, type, assignee, priority, labels, size. Labels are trimmed and repeated ones dropped. The body's `typeId` and `assigneeId` are the history fields `type` and `assignee`.
10. **History values.** `old_value` and `new_value` hold JSON (`JSON.stringify` of the value, also for strings and arrays), and SQL `null` when there was no value. `old_display` and `new_display` are `null` for people and for the description, the joined list (`'auth, tablet'`, `''` when empty) for labels, and the value itself for title, priority and size.
11. **Moving.** Checks run in this order: found, the caller still active (decision 2), allowed, version (409 `version_conflict`), already there (409 `same_status`), reachable (422 `transition_not_allowed`, also for a status id that is not this project's), resolution (422 `resolution_required` when the target has a list and none is sent, 422 `resolution_invalid` when the one sent is not on the list or the target has no list). After a move the resolution is the one sent when the target has a list, otherwise `null`, which covers leaving the done category. `resolved_at` is set on entering the done category, cleared on leaving it and untouched between two done statuses. A resolution that changes writes a second row of kind `field_changed` with field `resolution` under the same request.
12. **Limits.** Title 1 to 255 characters after trimming. Description up to 50,000 characters. Up to 20 labels of 1 to 50 characters. Transition note 1 to 2,000 characters. Project name 1 to 100 characters. Bodies are strict: an unknown key is a `fields` error.
13. **Pages.** The issue list answers `{ items, nextCursor }`, 50 items by default and 100 at most, open issues first (`resolved_at is null`), each group by rank. Its cursor is opaque (base64url of the last row's done flag and rank). History answers `{ items, nextCursor }` in whole entries, 50 per page, newest first by `(occurred_at, id)`. Its cursor carries the timestamp as UTC ISO-8601 text with microseconds made by PostgreSQL (`to_char`), never through a JavaScript `Date`, which would cut microseconds and skip rows. Both cursors are checked strictly when they come back, and one that does not decode to its exact shape is 400 `invalid_cursor`, never a database error.
14. **History contract. Departure.** Each change also carries `oldId` and `newId`: the ids for the fields whose value is an id (status, type, assignee), `null` for the others. The web needs them to draw the status glyph of a status that was renamed after the entry was written.
15. **What reads leave out.** Issues with `deleted_at` set are left out everywhere, though nothing sets it yet. Archived projects are not filtered: nothing can archive one before milestone 7.
16. **Creating an issue in the web app. Departure.** The decisions file offers a page or a dialog. This plan builds neither: the field at the top of the issue list is the one way to create an issue, with the title only. Every other field is edited on the issue page, a second form would repeat that page, and the dialog part does not exist yet. The API takes every field at creation, for milestone 5.
17. **Web data.** One injectable `ApiClient` wraps `fetch`, parses with the contract schemas, never throws, on a 401 refreshes the session and sends the person to the sign-in page, and on a 403 `forbidden` refreshes the session and stays, so that a changed role shows. `SessionClient` keeps `/me`, `/auth/methods` and the Better Auth routes: through `ApiClient` they would make a cycle (`ApiClient` → `SessionStore` → `SessionClient` → `ApiClient`). `SessionStore.load()` resolves only once the latest refresh has answered. Stores hold signals. `ProjectsStore` is root-provided, `IssueListStore` and `IssueStore` live with their page. New ids are UUIDv7 made in the browser by a small function. TanStack Query is still not added: the spec names it, and it is deferred until the board in phase 2 needs shared caches.
18. **Hiding controls.** `SessionStore.can(action, subject)` reads the rules data from `/me`: true when a rule that is not inverted lists the action and the subject. It ignores conditions, like CASL's check on a bare type, and is used only to hide controls. No CASL in the browser.
19. **Routes.** `/` project list, `/projects/new`, `/projects/:key` issue list, `/issues/:key` issue page, `/status` (the status page, signed-in only, linked from nowhere), `/sign-in`, and the not-found page last. The new-project page, the issue list and the issue page are loaded with `loadComponent`, so `marked` stays out of the initial bundle. The two pages with a key take their title from it: `FLT – wilco`, `FLT-449 – wilco`.
20. **Key suggestion.** For a name of several words, their initials. For one word, its first letter and the consonants after it, three characters at most: Fleet gives FLT. Fewer than two characters left: no suggestion. The suggestion stops as soon as the person edits the key.
21. **Parts.** The status glyph is chosen by the status's palette token, and an unknown token gets the to-do glyph. The priority glyph is not in the mockups: one chevron up for High, two for Highest, drawn in `--text2`, and nothing at Medium and below except in the Details rail, where all five show. An error toast stays until it is dismissed or replaced. Menu, pill and card styles become shared classes, and milestone 2's user menu moves to them.
22. **Editing on the issue page.** The title is a button inside the `<h1>` that turns into a text field (Enter or leaving the field saves, Escape cancels). Choosing a status from the menu opens a small panel under the header with the resolution choice when the status has one, an optional note, and "Move" and "Cancel": one path for every move, so a note is always possible and no move happens by a slip. Assignee, type, priority and size are CDK menus. Labels are one text field, separated by commas. The description is edited in a text area with "Save" and "Cancel".
23. **Markdown.** `marked` 18.2.1 with GitHub flavour, raw HTML in the source rendered as text, the result bound with `[innerHTML]` so Angular's sanitizer has the last word. Images with an `https` address render, as the Content-Security-Policy allows; any other image address becomes its alt text, so a `javascript:` source never reaches the page. A task item keeps its state as the text `[x]` or `[ ]`, since the sanitizer drops checkboxes. Turning bare keys and @handles into links on save (spec section 6) stays out, as the decisions file says.
24. **Activity wording.** One entry per save, one line per change: "created this issue", "moved this from A to B", "set the resolution to X", "cleared the resolution", "changed the title from “A” to “B”", "changed the description", "changed the type from A to B", "assigned this to A", "unassigned this from A", "reassigned this from A to B", "changed the priority from A to B", "set the size to A", "changed the size from A to B", "cleared the size", "changed the labels". The channel is shown in plain words: `web`, `API`, `over MCP`, `by email`, `through the form`, `automation`, `imported`. Times use Angular's `DatePipe` with `EEE d MMM, HH:mm`, and `EEE d MMM` for the created date.
25. **End-to-end test.** A new workspace package `e2e/`, not a folder under `apps/web`: the flow drives the whole product through the image the API serves, Playwright's dependencies stay out of the web app, and neither `ng test` nor `ng lint` can pick its files up. It has no `test` script, so `pnpm -r run test` does not run it. `scripts/e2e.sh` builds and starts the compose stack, runs the flow and stops the app (decision 33), and `scripts/ci.sh` ends with it. **Departure:** the flow's project is named Fleet but its key is new on every run (`F` plus seven characters from the clock), because the development database is kept between runs and nothing can delete a project. A reset would wipe the developer's data. **Departure, spec wins:** the decisions file names three pages for the accessibility check, spec section 15 says every page a flow visits, so the flow checks five (sign-in, project list, new project, issue list, issue page), each in light and in dark.
26. **No new Nest module classes.** The providers and controllers of this milestone are registered directly in `AppModule`, as in milestone 2.
27. **The repeat check reads past visibility.** A create with a client id looks that id up in `issue` without `visibleProjectIds`: an id used in any project is a clash, and the 409 `id_conflict` says nothing about where. It is the one read in the issue service that does not go through the helper.
28. **The write-path scan.** A source scan of `apps/api/src/**/*.ts` (specs left out) for Kysely write calls and SQL that write `issue` or `issue_event`, with aliases, `sql.table(...)`, a `public.` schema, quotes and backticks, and with comments stripped before matching so prose never trips it. Migrations and the generated types are left out: they create and name the tables, they write no row. A second assertion proves the pattern finds the real writes under `src/issues/`, so a scan that matches nothing cannot pass.
29. **Reads refused on the ability are 404.** `get`, `history` and `list` answer a refusal of `read` on a visible row like a row that does not exist, as `getSchema` does in Task 4. Only commands answer 403.
30. **History entries share one time.** All rows of one command are written in one transaction, and the `before insert` trigger of `issue_event` sets `recorded_at`, and `occurred_at` for every row without a `source`, to the transaction's `now()`, so they share `occurred_at`, and an entry is the group `(request_id, occurred_at)`. The history cursor relies on this.
31. **Saving on the issue page.** Changes are applied at once and sent one after another, each with the version the previous answer carried, so a person's own quick edits never conflict with each other. A failure drops the changes still waiting. One error toast at a time, replaced by the next.
32. **Web specs fake the network, not the services.** `fakeServer` answers `fetch` by method and path, so specs run the real `ApiClient`, stores and parts, and read what was sent from its calls. Specs of pages sign in through a stubbed `SessionClient`, so `can` reads real rules (`ANNA` for an Owner, `PIOTR` for a Member).
33. **What the end-to-end run leaves behind.** `scripts/e2e.sh` stops the `app` container and leaves the database running with its data, as `scripts/ci.sh` and the README already say of the database. The GitHub workflow installs Chromium with its system libraries before `pnpm run ci`, and its time limit goes from 20 to 30 minutes.
34. **Spec section 17, read for this milestone.** The Details rail shows "the project's custom fields", and none exist before milestone 7, so the rail has none. The top bar shows "the project switcher and search field that phase 1 can back": nothing backs a search yet, so the search field stays out with the navigation pills, as the decisions file says.
35. **Budget.** The menus of the top bar (the switcher and the user menu) load in `@defer (on immediate)`, which moves the CDK menu and overlay out of the initial bundle: measured 331.73 kB after Task 10 and 350.39 kB after Task 13, where the switcher alone would have made it 409.30 kB. Making pages lazy is not enough (406.63 kB with the project list, status and sign-in pages lazy), so `ProjectListPage` stays eager.
36. **Shared classes and milestone 2.** The shared classes keep milestone 2's names: `.card`, `.pill` with the modifiers `.accent` and `.ink` (`class="pill accent"`), and `.pill-outline`, whose bare form `outline` is a Tailwind utility. The new global `.field` keeps its name, and milestone 2's sign-in wrapper of the same name becomes `.row`, because a wrapper styled as a 36 px pill shrank the inputs to 18 px and failed axe's target-size rule. Pills are 32 px as in the mockup's header, and every control takes the shared accent `.focus-ring`, so the sign-in page and the user menu change size and focus colour slightly.
37. **Strict cursors.** Both cursors are checked in full before a query sees them (decision 13): a bad shape, a timestamp PostgreSQL would refuse or an id outside `bigint` answers 400 `invalid_cursor`, never a 500 from a failed cast. `invalid_request` stays the answer for a bad `limit`.
38. **Only the primary key is a clash.** A unique violation is `409 id_conflict` only when the constraint is `issue_pkey`. A violation of the number or rank constraint means the project lock was skipped, and it surfaces as a 500.
39. **Verified snippets.** `.superpowers/research/m3/web-snippets/` is the starting point for Tasks 9 to 14 and is merged into what is in the repository, never copied over it; where it differs from this plan, the plan wins. The snippet files the header names as older than milestone 2's fix wave are never the base of a merge.

## File Structure

```
pnpm-workspace.yaml                      (changed) the e2e package
package.json                             (changed) script "e2e"
.gitignore, .prettierignore, .dockerignore   (changed) Playwright's output folders
.github/workflows/ci.yml                 (changed) installs the Chromium headless shell, 30 minutes
scripts/ci.sh                            (changed) ends with the end-to-end flow
scripts/e2e.sh                           builds and starts the stack, runs the flow, stops the app
README.md                                (changed) what exists now, the end-to-end test
docs/superpowers/specs/2026-11-19-wilco-design.md   (changed) sections 6, 9, 11, 15 and 19
packages/contracts/
  src/errors.ts                          apiErrorSchema
  src/projects.ts                        project, template, type, status, transition schemas
  src/issues.ts                          issue, list, create, update, transition, history schemas
  src/index.ts                           (changed)
apps/api/
  package.json                           (changed) fractional-indexing
  src/app.ts                             (changed) the error filter sends a coded body whole, logs a 5xx HttpException
  src/app.module.ts                      (changed) new providers and controllers
  src/http/api-error.ts                  apiError, validationFailed
  src/http/zod.pipe.ts (+ .spec.ts)      (changed) 422 with fields for a body
  src/db/migrations/0003_projects_and_issues.ts
  src/db/migrations/index.ts             (changed)
  src/db/db.types.ts                     (regenerated)
  src/db/role-guard.ts                   (changed) also refuses a role that can change issue_event, column grants included
  src/access/ability.ts (+ .spec.ts)     (changed) Project and Issue subjects
  src/access/visible-projects.ts         visibleProjectIds
  src/access/access.ts                   Access
  src/access/auth.guard.ts               (changed) attaches the bindings, CurrentAccess
  src/audit/audit-log.service.ts (+ .spec.ts)   (changed) details typed per action, project_created, target type project
  src/auth/auth.ts                       (changed) rejected and bySession take typed details
  src/people/membership.service.ts       (changed) ensure raises nobody who is disabled
  src/config/config.ts (+ .spec.ts)      (changed) hunter2 and percent-encoded passwords are example secrets
  src/projects/templates/template.ts     ProjectTemplate
  src/projects/templates/software.ts, simple.ts, index.ts
  src/projects/project.service.ts        create, list, getSchema
  src/projects/projects.controller.ts    /projects
  src/issues/issue-key.ts (+ .spec.ts)   parseIssueKey
  src/issues/issue.service.ts            create, get, update, transition, list, history
  src/issues/issues.controller.ts        /projects/:key/issues, /issues/:key, /issues/:key/transition, /issues/:key/history
  src/issues/write-path.spec.ts          no other module writes the issue tables
  test/support/db.ts                     (changed) eventRows, one pool per address, closeTestPools
  test/support/setup.ts                  closes the pools after each file
  vitest.config.e2e.ts                   (changed) setupFiles
  test/support/http.ts                   Person, client
  test/support/fleet.ts                  Fleet, startFleet, createIssue, uuidv7
  test/*.e2e-spec.ts                     issues-schema, visible-projects, projects, issues-create, issues-update, issues-transition, issues-read, and additions to role-guard, routing, people, me, audit-log, dev-sign-in
apps/web/
  package.json                           (changed) marked
  eslint.config.js                       (changed) stroke-linejoin added to ignoreAttributes
  src/styles.css                         (changed) shared card, pill, field, menu, mono and prose classes
  src/app/app.ts, app.html               (changed) the toast outlet
  src/app/app.config.ts                  (changed) component input binding
  src/app/app.routes.ts, app.config.spec.ts, app.spec.ts   (changed) the routes of decision 19
  src/app/session/session.store.ts (+ .spec.ts)   (changed) can, load waits for the latest refresh
  src/app/session/testing.ts             (changed) Project and Issue rules for ANNA, PIOTR
  src/app/sign-in/sign-in-page.ts, .html, .spec.ts (changed) the shared classes, wrapper renamed row, aria-busy on the card
  src/app/api/api-client.ts (+ .spec.ts) ApiClient, Parser, ApiResult
  src/app/api/new-id.ts (+ .spec.ts)     newId
  src/app/api/testing.ts                 fakeServer, for specs
  src/app/parts/issue-key.ts, status-glyph.ts (+ .html), type-icon.ts (+ .html), priority-glyph.ts (+ .html), size-chip.ts, parts.spec.ts
  src/app/parts/toast.service.ts, toasts.ts (+ .spec.ts)
  src/app/projects/projects.store.ts
  src/app/projects/suggest-key.ts (+ .spec.ts)
  src/app/projects/project-list-page.ts (+ .html, .spec.ts)
  src/app/projects/new-project-page.ts (+ .html, .spec.ts)
  src/app/shell/project-switcher.ts (+ .html, .spec.ts)   ProjectSwitcher, projectKeyOf
  src/app/shell/top-bar.ts, top-bar.html, top-bar.spec.ts, user-menu.ts, user-menu.html   (changed) the menus in @defer, the shared classes
  src/app/issues/testing.ts              FLEET, status, type, fleetIssue, listItem, for specs
  src/app/issues/issue-list.store.ts, issue-list-page.ts (+ .html, .spec.ts)
  src/app/issues/markdown.ts, markdown-view.ts (+ specs)
  src/app/issues/issue.store.ts (+ .spec.ts)
  src/app/issues/activity-list.ts (+ .html, .spec.ts)
  src/app/issues/issue-page.ts (+ .html, .spec.ts)
  src/app/issues/move-panel.ts (+ .html, .spec.ts)
e2e/
  package.json, tsconfig.json, playwright.config.ts
  flows/issue-history.spec.ts
```

---

## Tasks

Task 0 comes first because every later task consumes milestone 2's names. Then the order follows what each piece needs: the tables, then the two things every service uses (error bodies that can carry fields, and the abilities with the visible-projects helper), then projects, because an issue needs one, then the issue commands in the order a person uses them (create and read, edit, move), then reading history, which needs all three to have written something. The web app follows in the order a person meets its screens, each built on the parts before it: the client and the shared parts first, then projects, the issue list, the issue page as a reader sees it and then the same page made editable, because editing builds on everything the reading part shows. The end-to-end flow and the documents come last because they describe the whole.

Test listings leave out their import lines: every name they use is in the task's Interfaces block, or comes from `vitest`, `supertest` (`request`), `kysely` (`sql`), `@casl/ability` (`subject`) or the framework under test. In the API listings `Person` is `{ cookie: string; userId: string }`, and from Task 4 on `client(app, who)` sends requests under `/api/v1` with that person's cookie and the `Origin` the guard wants.

### Task 0: Reconcile with the milestone 2 code

This plan was written against milestone 2's plan and its web snippets. Milestone 2's API tasks are committed and its web tasks may have changed in review. Before anything else, compare what milestone 2 actually produced with what this plan assumes. This task changes no code and no plan text: it writes a report the controller uses to correct the Consumes lines before dispatching Task 1.

**Files:**
- Read only: `apps/api/src/access/**` (`ability.ts` with `allowed`, `auth.guard.ts` with `SignedIn`, `signedIn`, `CurrentCaller`, `CurrentAbility`), `apps/api/src/http/zod.pipe.ts`, `apps/api/src/app.ts` (the error filter), `apps/api/test/support/**`, `apps/web/src/app/session/**`, `apps/web/src/app/sign-in/**`, `apps/web/src/app/people/**`, `apps/web/src/app/shell/**`, `apps/web/src/app/app.routes.ts`, `app.config.ts`, `app.config.spec.ts`, `app.spec.ts`, `apps/web/src/styles.css`, `scripts/tokens.test.mjs`, `packages/contracts/src/access.ts`.
- Create: nothing in the repository. The report goes to the controller.

- [ ] **Step 1: Compare and report**

For each name this plan's Consumes lines and Interfaces blocks take from milestone 2, write one line: the name, what this plan assumes, what the code has, and "same" or the difference. Cover at least: `Caller`, `CallerBinding`, `defineAbilityFor`, `allowed`, the guard's `SignedIn` record (does it hold the bindings?), `ZodPipe`'s constructor and `transform`, the error filter's handling of a coded body, the 403 body (`You are not allowed to do this.`), `startApp`, `freshDatabase`, `rows`, `one`, `auditRows`, `signInAs`, `TEST_ORIGIN`; in the web app `SessionStore` (`person`, `role`, `rules`, `load`, `refresh`, `signOut`), `SessionClient`, `ANNA` in `session/testing.ts`, `Face` and its inputs, `UserMenu` and its classes, the sign-in page's wrapper class (`field` collides with the shared class of Task 9), the guards `signedIn` and `signedOut`, the route list with its titles, and whether `app.config.spec.ts` exists and `scripts/tokens.test.mjs` still holds the colour-literal test. The web check of `plan-findings.md` found in milestone 2's snippets: route titles missing, `referrerpolicy` and `aria-labelledby` literal attributes that the i18n lint rule refuses, and a token test without the colour-literal check; say for each whether the merged code still has it. One page at most.

- [ ] **Step 2: Checkpoint**

No files. The controller fixes the plan's Consumes lines from the report before dispatching Task 1, and asks milestone 2's owner to fix any defect the report finds in its code.

---

### Task 1: Migration `0003_projects_and_issues` and the append-only guard for issue history

**Files:**
- Create: `apps/api/src/db/migrations/0003_projects_and_issues.ts`
- Create: `apps/api/test/support/setup.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/role-guard.ts`, `apps/api/src/db/db.types.ts` (regenerated), `apps/api/test/support/db.ts`, `apps/api/vitest.config.e2e.ts`
- Test: `apps/api/test/issues-schema.e2e-spec.ts`, `apps/api/test/role-guard.e2e-spec.ts` (added to), `apps/api/test/auth-schema.e2e-spec.ts` (one assertion)

**Interfaces:**
- Consumes: `migrations(appRole)` with its record of factories, `migrateToLatest`, `migrationNames`, `assertApplicationRole`, `RoleGuardError`, `reject_history_change()` from `0002_auth`, `resetTestDatabase`, `freshDatabase`, `connect`, `rows`, `one`, `TEST_MIGRATION_URL`, `TEST_APP_URL`.
- Produces: `projectsAndIssues(appRole: string): Migration`, registered as `0003_projects_and_issues`.
- Produces tables `project`, `issue_type`, `status`, `workflow_transition`, `issue`, `issue_event`, as the SQL in Step 3 defines them.
- Produces: `assertApplicationRole` throws `RoleGuardError` with the message `DATABASE_URL must use the application role, not a role that can change issue_event.` when that table exists and the current role has `UPDATE`, `DELETE` or `TRUNCATE` on it, or `UPDATE` on any of its columns. The `audit_log` check and its message stay, and gain the same column check.
- Produces: the application role inserts `issue_event` rows without `id` and `recorded_at`, and `audit_log` rows without `id` and `occurred_at` (column-level `INSERT` grants); the trigger `issue_event_stamp` sets `recorded_at`, and `occurred_at` for a row without `source`, to `now()`.
- Produces in `apps/api/test/support/db.ts`: `eventRows(issueId?: string): Promise<Selectable<DB['issue_event']>[]>`, every history row (or those of one issue) ordered by `id`, read as the migration role like `auditRows`; `rows`, `one`, `auditRows` and `eventRows` reuse one `Kysely` per address from a module-level `Map` instead of a pool per statement, and `closeTestPools(): Promise<void>` destroys them. `apps/api/test/support/setup.ts` runs `afterAll(closeTestPools)` in every e2e file, through `setupFiles` in `vitest.config.e2e.ts`. `connect()` and `resetTestDatabase()` keep their own connections.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/test/issues-schema.e2e-spec.ts
const asApp = <T>(query: RawBuilder<T>) => rows(query, TEST_APP_URL);
type Seed = { anna: string; project: string; type: string; status: string; issue: string };

// Rows made as the migration role, the way a later service will make them as the application role.
async function seed(): Promise<Seed> {
  const id = async (query: RawBuilder<{ id: string }>) => (await one(query)).id;
  const anna = await id(sql`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`);
  const project = await id(sql`insert into project (org_id, key, name, created_by) select o.id, 'FLT', 'Fleet', ${anna} from organisation o returning id`);
  const type = await id(sql`insert into issue_type (project_id, name, icon, level, position) values (${project}, 'Task', 'task', 'standard', 0) returning id`);
  const status = await id(sql`insert into status (project_id, name, category, position, color) values (${project}, 'To do', 'todo', 0, 'st-todo') returning id`);
  const issue = await id(sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${project}, 1, ${type}, ${status}, 'First', ${anna}, 'a0') returning id`);
  return { anna, project, type, status, issue };
}
const event = (s: Seed, kind = 'created', via = 'web') => sql`
  insert into issue_event (issue_id, project_id, actor_id, actor_kind, via, request_id, kind)
  values (${s.issue}, ${s.project}, ${s.anna}, 'user', ${via}, uuidv7(), ${kind})`;

describe('0003_projects_and_issues', () => {
  let s: Seed;
  beforeAll(async () => {
    await freshDatabase();
    s = await seed();
  });
  it('runs third and gives every row its defaults', async () => {
    expect(migrationNames().slice(0, 3)).toEqual(['0001_baseline', '0002_auth', '0003_projects_and_issues']);
    expect(await one(sql`select visibility, next_issue_number, archived_at from project`)).toEqual({ visibility: 'organisation', next_issue_number: 1, archived_at: null });
    expect(await one(sql`select description, priority, labels, size, custom_values, version, created_via, resolution, resolved_at, deleted_at from issue`)).toEqual({
      description: '', priority: 'medium', labels: [], size: null, custom_values: {}, version: 1, created_via: 'web', resolution: null, resolved_at: null, deleted_at: null,
    });
    expect([s.issue[14], s.project[14]]).toEqual(['7', '7']);
  });
  it('lets the application role write working rows, and never delete what history points at', async () => {
    await asApp(sql`update issue set title = 'First, edited', version = version + 1 where id = ${s.issue}`);
    await asApp(sql`update project set next_issue_number = next_issue_number + 1 where id = ${s.project}`);
    for (const table of ['issue', 'project', 'issue_type', 'status']) {
      await expect(asApp(sql`delete from ${sql.table(table)}`), table).rejects.toMatchObject({ code: '42501' });
    }
  });
  // Each statement is built when its test runs, because the seed does not exist before.
  it.each<[what: string, statement: () => RawBuilder<unknown>, code: string]>([
    ['a key in lower case', () => sql`insert into project (org_id, key, name, created_by) select id, 'flt', 'Fleet', ${s.anna} from organisation`, '23514'],
    ['a key of one character', () => sql`insert into project (org_id, key, name, created_by) select id, 'F', 'Fleet', ${s.anna} from organisation`, '23514'],
    ['a key that starts with a digit', () => sql`insert into project (org_id, key, name, created_by) select id, '1FL', 'Fleet', ${s.anna} from organisation`, '23514'],
    ['a key that is taken', () => sql`insert into project (org_id, key, name, created_by) select id, 'FLT', 'Other', ${s.anna} from organisation`, '23505'],
    ['a number that is taken', () => sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${s.project}, 1, ${s.type}, ${s.status}, 'Second', ${s.anna}, 'a1')`, '23505'],
    ['a rank that is taken', () => sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${s.project}, 2, ${s.type}, ${s.status}, 'Second', ${s.anna}, 'a0')`, '23505'],
    ['an empty title', () => sql`update issue set title = '  ' where id = ${s.issue}`, '23514'],
    ['a priority outside the five', () => sql`update issue set priority = 'urgent' where id = ${s.issue}`, '23514'],
    ['a size outside the five', () => sql`update issue set size = 'XXL' where id = ${s.issue}`, '23514'],
    ['a resolution on an open issue', () => sql`update issue set resolution = 'Duplicate' where id = ${s.issue}`, '23514'],
    ['a status category outside the three', () => sql`insert into status (project_id, name, category, position, color) values (${s.project}, 'Waiting', 'blocked', 9, 'st-todo')`, '23514'],
    ['a second transition for the same pair', () => sql`insert into workflow_transition (project_id, to_status_id, name) values (${s.project}, ${s.status}, 'To do'), (${s.project}, ${s.status}, 'Again')`, '23505'],
    ['a history kind outside the spec', () => event(s, 'edited'), '23514'],
    ['a channel outside the spec', () => event(s, 'created', 'fax'), '23514'],
  ])('refuses %s', async (_what, statement, code) => {
    await expect(asApp(statement())).rejects.toMatchObject({ code });
  });
  it('refuses an issue whose type or status belongs to another project', async () => {
    const other = (await one(sql<{ id: string }>`insert into project (org_id, key, name, created_by) select id, 'OPS', 'Operations', ${s.anna} from organisation returning id`)).id;
    await expect(asApp(sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${other}, 1, ${s.type}, ${s.status}, 'Stray', ${s.anna}, 'a0')`)).rejects.toMatchObject({ code: '23503' });
  });
  it('orders ranks byte by byte', async () => {
    for (const [number, rank] of [[2, 'Zz'], [3, 'a1'], [4, 'b00']] as const) {
      await asApp(sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) values (${s.project}, ${number}, ${s.type}, ${s.status}, 'Ranked', ${s.anna}, ${rank})`);
    }
    expect((await rows(sql<{ rank: string }>`select rank from issue order by rank`)).map((row) => row.rank)).toEqual(['Zz', 'a0', 'a1', 'b00']);
  });
});

describe('issue_event is append-only', () => {
  const changes = [
    ['update', sql`update issue_event set kind = 'deleted'`],
    ['delete', sql`delete from issue_event`],
    ['truncate', sql`truncate issue_event`],
  ] as const;
  beforeAll(async () => {
    await freshDatabase();
    await asApp(event(await seed()));
  });
  it.each(changes)('the application role has no right to %s', async (_label, statement) => {
    await expect(asApp(statement)).rejects.toMatchObject({ code: '42501' });
  });
  it.each(changes)('the trigger stops the owner of the table on %s', async (_label, statement) => {
    await expect(rows(statement)).rejects.toThrow('issue_event is append-only');
  });
  it('still holds the row, numbered by the database, with the same time twice', async () => {
    const [row, ...more] = await eventRows();
    expect(more).toEqual([]);
    expect(row).toMatchObject({ id: '1', kind: 'created', actor_kind: 'user', via: 'web', visibility: 'internal', meta: {}, field_key: null, old_value: null, new_value: null });
    expect(row?.occurred_at).toEqual(row?.recorded_at);
  });
});

describe('history keeps the id and the time the database gives it', () => {
  let s: Seed;
  beforeAll(async () => {
    await freshDatabase();
    s = await seed();
  });
  it.each<[table: string, column: string, statement: () => RawBuilder<unknown>]>([
    ['issue_event', 'id', () => sql`insert into issue_event (id, issue_id, project_id, actor_kind, via, request_id, kind) overriding system value values (999, ${s.issue}, ${s.project}, 'user', 'web', uuidv7(), 'created')`],
    ['issue_event', 'recorded_at', () => sql`insert into issue_event (issue_id, project_id, actor_kind, via, request_id, kind, recorded_at) values (${s.issue}, ${s.project}, 'user', 'web', uuidv7(), 'created', '2000-01-01T12:00:00Z')`],
    ['audit_log', 'id', () => sql`insert into audit_log (id, org_id, actor_kind, via, action, outcome) overriding system value select 999, id, 'system', 'web', 'sign_in', 'success' from organisation`],
    ['audit_log', 'occurred_at', () => sql`insert into audit_log (org_id, actor_kind, via, action, outcome, occurred_at) select id, 'system', 'web', 'sign_in', 'success', '2000-01-01T12:00:00Z' from organisation`],
  ])('lets the application role choose neither the id nor the time of %s (%s)', async (_table, _column, statement) => {
    await expect(asApp(statement())).rejects.toMatchObject({ code: '42501' });
  });
  it('keeps the time an import brings, and stamps every other row', async () => {
    const write = (source: string | null) => one(sql<{ id: string }>`
      insert into issue_event (issue_id, project_id, actor_kind, via, request_id, kind, occurred_at, source, external_id)
      values (${s.issue}, ${s.project}, 'user', ${source === null ? 'web' : 'import'}, uuidv7(), 'created', '2000-01-01T12:00:00Z', ${source}, ${source === null ? null : 'X-1'})
      returning id`, TEST_APP_URL);
    const [stamped, imported] = [await write(null), await write('jira')];
    const events = await eventRows(s.issue);
    const row = (id: string) => events.find((event) => event.id === id);
    expect(row(stamped.id)?.occurred_at).toEqual(row(stamped.id)?.recorded_at);
    expect(Date.now() - (row(stamped.id)?.occurred_at.getTime() ?? 0)).toBeLessThan(60_000);
    expect([row(imported.id)?.occurred_at.toISOString(), Date.now() - (row(imported.id)?.recorded_at.getTime() ?? 0) < 60_000]).toEqual(['2000-01-01T12:00:00.000Z', true]);
  });
});
```

`pg` returns a `bigint` as a string, which is why the id above is `'1'`. If `auditRows` in the repository returns numbers for `audit_log.id`, a type parser is set somewhere: use the same form here.

```ts
// apps/api/test/role-guard.e2e-spec.ts: add, inside the describe 'assertApplicationRole and the audit log'
it.each(['update', 'delete', 'truncate'])('refuses a role that may %s issue_event', async (privilege) => {
  await freshDatabase();
  await rows(sql`grant ${sql.raw(privilege)} on issue_event to wilco_app`);
  await expect(check()).rejects.toThrow(RoleGuardError);
  await expect(check()).rejects.toThrow('issue_event');
});
it.each([['audit_log', 'action'], ['issue_event', 'kind']])('refuses a role that may update a column of %s', async (table, column) => {
  await freshDatabase();
  await rows(sql`grant update (${sql.ref(column)}) on ${sql.table(table)} to wilco_app`);
  await expect(check()).rejects.toThrow(RoleGuardError);
  await expect(check()).rejects.toThrow(table);
});
```

The application-role inserts above (`42501` for a named `id`, `recorded_at` or `occurred_at`, the stamped time) were not run as the application role: the grants and the trigger were run as the migration role in a rolled-back transaction (the role sees no `INSERT` on exactly those columns, the trigger overwrites `occurred_at` and keeps it for a row with a `source`). If `overriding system value` gets past the column grant, refuse an explicit id in `stamp_issue_event()` with `if new.id is distinct from currval(pg_get_serial_sequence('issue_event', 'id')) then raise exception ...` (checked as the migration role, multi-row inserts included), the same in a `before insert` trigger on `audit_log`, and report.

In `auth-schema.e2e-spec.ts`, `migrationNames().slice(0, 2)` already tolerates a third migration: change nothing there unless it fails.

- [ ] **Step 2: Run them to see them fail**

Run: `docker compose up -d --wait db && pnpm --filter @wilco/api test:e2e issues-schema role-guard`
Expected: FAIL. `eventRows` is not exported and the tables do not exist.

- [ ] **Step 3: Write `0003_projects_and_issues.ts`, register it, extend the role guard, add `eventRows`**

The migration runs these statements in this order, with the application role passed through `sql.ref` as in `0002_auth.ts`. The channel list and the kind list are the spec's (section 8).

```sql
create table project (
  id uuid primary key default uuidv7(),
  org_id uuid not null references organisation(id),
  key text not null check (key ~ '^[A-Z][A-Z0-9]{1,9}$'),
  name text not null check (length(btrim(name)) between 1 and 100),
  visibility text not null default 'organisation' check (visibility in ('organisation', 'private')),
  next_issue_number integer not null default 1 check (next_issue_number > 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid not null references "user"(id),
  unique (org_id, key)
);

create table issue_type (
  id uuid primary key default uuidv7(),
  project_id uuid not null references project(id),
  name text not null,
  icon text not null,
  level text not null check (level in ('epic', 'standard')),
  position integer not null,
  unique (project_id, name),
  unique (project_id, id)
);

create table status (
  id uuid primary key default uuidv7(),
  project_id uuid not null references project(id),
  name text not null,
  category text not null check (category in ('todo', 'in_progress', 'done')),
  position integer not null,
  color text not null,
  resolutions text[] not null default '{}',
  unique (project_id, name),
  unique (project_id, id)
);

create table workflow_transition (
  id uuid primary key default uuidv7(),
  project_id uuid not null references project(id),
  from_status_id uuid,
  to_status_id uuid not null,
  name text not null,
  foreign key (project_id, from_status_id) references status (project_id, id),
  foreign key (project_id, to_status_id) references status (project_id, id),
  unique nulls not distinct (project_id, from_status_id, to_status_id)
);

create table issue (
  id uuid primary key default uuidv7(),
  project_id uuid not null references project(id),
  number integer not null check (number > 0),
  type_id uuid not null,
  status_id uuid not null,
  resolution text,
  title text not null check (length(btrim(title)) between 1 and 255),
  description text not null default '',
  assignee_id uuid references "user"(id),
  reporter_id uuid not null references "user"(id),
  priority text not null default 'medium' check (priority in ('highest', 'high', 'medium', 'low', 'lowest')),
  labels text[] not null default '{}',
  size text check (size in ('XS', 'S', 'M', 'L', 'XL')),
  parent_id uuid references issue(id),
  rank text collate "C" not null,
  custom_values jsonb not null default '{}',
  version integer not null default 1,
  created_via text not null default 'web' check (created_via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import')),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references "user"(id),
  source text,
  external_id text,
  unique (project_id, number),
  unique (project_id, rank),
  foreign key (project_id, type_id) references issue_type (project_id, id),
  foreign key (project_id, status_id) references status (project_id, id),
  check (resolution is null or resolved_at is not null),
  check ((source is null) = (external_id is null))
);
create unique index issue_source_external_id on issue (source, external_id) where source is not null;

create table issue_event (
  id bigint generated always as identity primary key,
  issue_id uuid not null references issue(id),
  project_id uuid not null references project(id),
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now(),
  actor_id uuid references "user"(id),
  actor_kind text not null check (actor_kind in ('user', 'automation', 'system')),
  via text not null check (via in ('web', 'api', 'mcp', 'email', 'form', 'automation', 'import')),
  credential_kind text check (credential_kind in ('session', 'token')),
  credential_id uuid,
  client_name text,
  request_id uuid not null,
  kind text not null check (kind in ('created', 'field_changed', 'transitioned', 'commented', 'comment_edited', 'comment_deleted', 'link_added', 'link_removed', 'attachment_added', 'attachment_removed', 'moved_project', 'deleted', 'restored')),
  field_key text,
  old_value jsonb,
  new_value jsonb,
  old_display text,
  new_display text,
  visibility text not null default 'internal' check (visibility in ('internal', 'public')),
  meta jsonb not null default '{}',
  source text,
  external_id text
);
create index issue_event_issue on issue_event (issue_id, occurred_at, id);
create unique index issue_event_source_external_id on issue_event (source, external_id) where source is not null;

create trigger issue_event_no_change before update or delete on issue_event
  for each row execute function reject_history_change();
create trigger issue_event_no_truncate before truncate on issue_event
  for each statement execute function reject_history_change();

revoke update, delete, truncate on issue_event from <application role>;
revoke delete on project, issue, issue_type, status from <application role>;

-- The database, not the caller, numbers a history row and says when it was written; only an import (a row with a source) brings its own occurred_at.
create function stamp_issue_event() returns trigger language plpgsql as $$
begin
  new.recorded_at := now();
  if new.source is null then
    new.occurred_at := now();
  end if;
  return new;
end $$;
create trigger issue_event_stamp before insert on issue_event
  for each row execute function stamp_issue_event();

revoke insert on issue_event, audit_log from <application role>;
grant insert (issue_id, project_id, occurred_at, actor_id, actor_kind, via, credential_kind, credential_id, client_name, request_id, kind, field_key, old_value, new_value, old_display, new_display, visibility, meta, source, external_id) on issue_event to <application role>;
grant insert (org_id, actor_id, actor_kind, via, credential_kind, credential_id, ip, user_agent, action, target_type, target_id, outcome, request_id, details) on audit_log to <application role>;
```

No foreign key cascades, and `credential_id` has none, because sessions are deleted. `rank` must keep `collate "C"`: the keys of Task 5 are ordered by byte, and the database's own collation would put `a0` before `Zz`. The column grants leave out `id` and `recorded_at` of `issue_event` and `id` and `occurred_at` of `audit_log`: an insert that names one of them, `overriding system value` included, is refused. `AuditLogService.record` names neither. The whole block above, with these grants and the trigger, was run as the migration role on `wilco_test` in a rolled-back transaction: the application role then lacks `INSERT` on exactly those four columns and on neither table as a whole, the guard query below answers false for both tables and for a missing one and true after `grant update (kind)` or `grant update (action)`, and the trigger sets both times to `now()` for a row without a source and keeps `2000-01-01` for one with `source = 'jira'`.

In `role-guard.ts`, turn the `audit_log` check into a loop over `['audit_log', 'issue_event']` with the table's name in the message, and widen the query so that a column grant counts too (`has_table_privilege` alone answers false for `grant update (kind)`):

```sql
select coalesce(
  has_table_privilege(current_user, to_regclass('public.<table>'), 'UPDATE, DELETE, TRUNCATE')
  or has_any_column_privilege(current_user, to_regclass('public.<table>'), 'UPDATE'),
  false
) as can_change
```

The table name goes in as a parameter (`to_regclass(${'public.' + table})`), never spliced. A table that does not exist yet answers null from both functions and is skipped, as now.

In `test/support/db.ts`, keep one `Kysely` per address in a module-level `Map` for `rows`, `one`, `auditRows` and `eventRows` (a fresh pool per statement caused rare 2 s connect timeouts in milestone 2, and this milestone multiplies these calls), export `closeTestPools()`, which destroys them all and empties the map, and add `apps/api/test/support/setup.ts` with `afterAll(closeTestPools)`, listed as `setupFiles: ['./test/support/setup.ts']` in `vitest.config.e2e.ts`. `connect()` and `resetTestDatabase()` keep their own connections. Not run: if a file then hangs at its end or a pool outlives `freshDatabase()`, call `afterAll(closeTestPools)` in each e2e file instead and report.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e`
Expected: all pass, the milestone 1 and 2 files included.

- [ ] **Step 5: Regenerate the types**

Run: `MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api migrate && DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types && DATABASE_URL=postgres://wilco_migrator:wilco_migrator@localhost:54320/wilco pnpm --filter @wilco/api db:types:verify; echo "exit=$?"`
Expected: `applied 0003_projects_and_issues`, then `exit=0`, and `db.types.ts` declares `Project`, `IssueType`, `Status`, `WorkflowTransition`, `Issue` and `IssueEvent`. Then `pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check` pass.

- [ ] **Step 6: Checkpoint**

Files: `apps/api/src/db/**`, `apps/api/test/**`, `apps/api/vitest.config.e2e.ts`. Suggested message: `feat(api): add project and issue tables and the append-only issue history`.

---

### Task 2: Error bodies that carry fields and a version

The error filter rebuilds every coded body as `{ statusCode, code, message }`, and `ZodPipe` answers every failure with 400. The issue commands need more: which fields were wrong, and which version is current (decision 3).

**Files:**
- Create: `apps/api/src/http/api-error.ts`, `packages/contracts/src/errors.ts`
- Modify: `apps/api/src/app.ts` (the `ErrorFilter`), `apps/api/src/http/zod.pipe.ts`, `packages/contracts/src/index.ts`
- Test: `apps/api/src/http/zod.pipe.spec.ts` (added to), `apps/api/test/routing.e2e-spec.ts` (added to), `apps/api/test/people.e2e-spec.ts` (one assertion)

**Interfaces:**
- Consumes: `ErrorFilter` in `app.ts`, `ZodPipe`, `changeRoleSchema`, the test module with its own controller in `routing.e2e-spec.ts`.
- Produces in `http/api-error.ts`: `apiError(statusCode: number, code: string, message: string, extra?: Record<string, unknown>): HttpException`, whose response is `{ statusCode, code, message, ...extra }`, and `validationFailed(fields: Record<string, string>): HttpException`, which is `apiError(422, 'validation_failed', 'Some fields are not valid.', { fields })`. Every service of this milestone throws its errors through these two.
- Produces: the error filter sends the response object of an `HttpException` whole when it carries a string `code`, with `statusCode` set from the exception and `message` a string (the generic one for the status when the body has none). Any other exception answers as before.
- Produces: `ZodPipe.transform(value: unknown, metadata?: ArgumentMetadata): T`. When `metadata?.type` is `'body'` and the value does not parse, it throws `validationFailed(fields)`: one entry per zod issue, the key is the issue's path joined with `.` (`labels.1`), the value is the issue's `code`, the first issue of a field wins, an `unrecognized_keys` issue gives one entry per unknown key, and an issue with an empty path gives the key `_`. For any other `metadata.type`, and with no metadata, it answers 400 `invalid_request` as in milestone 2.
- Produces in `@wilco/contracts`:

```ts
export const apiErrorSchema = z.object({
  statusCode: z.number(),
  code: z.string(),
  message: z.string(),
  fields: z.optional(z.record(z.string(), z.string())),
  version: z.optional(z.number()),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
```

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/http/zod.pipe.spec.ts: add (here `z` is classic zod)
const body = { type: 'body' } as const;
const project = z.strictObject({ key: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/), name: z.string().trim().min(1), labels: z.array(z.string().min(1)).optional() });
const thrown = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return (error as HttpException).getResponse();
  }
  return undefined;
};

it('answers a body that does not fit with 422 and one code word per field, never a value', () => {
  const answer = thrown(() => new ZodPipe(project).transform({ key: 'flt', name: '  ', labels: ['auth', ''], colour: 'red' }, body));
  expect(answer).toEqual({
    statusCode: 422, code: 'validation_failed', message: 'Some fields are not valid.',
    fields: { key: 'invalid_format', name: 'too_small', 'labels.1': 'too_small', colour: 'unrecognized_keys' },
  });
  expect(JSON.stringify(answer)).not.toMatch(/flt|red/);
});
it('takes a body that fits, from a classic and from a mini schema', () => {
  expect(new ZodPipe(project).transform({ key: 'FLT', name: ' Fleet ' }, body)).toEqual({ key: 'FLT', name: 'Fleet' });
  expect(new ZodPipe(changeRoleSchema).transform({ role: 'Admin' }, body)).toEqual({ role: 'Admin' });
});
it('names a body that is no object at all', () => {
  expect(thrown(() => new ZodPipe(project).transform(undefined, body))).toMatchObject({ statusCode: 422, code: 'validation_failed', fields: { _: 'invalid_type' } });
});
it('keeps 400 for a path or query value', () => {
  for (const metadata of [{ type: 'param' } as const, { type: 'query' } as const, undefined]) {
    expect(thrown(() => new ZodPipe(z.uuid()).transform('not-a-uuid', metadata))).toMatchObject({ statusCode: 400, code: 'invalid_request' });
  }
});
```

In `routing.e2e-spec.ts`, add two routes to the file's own test controller and assert what the client receives: a route that throws `apiError(409, 'version_conflict', 'This issue has changed since you loaded it.', { version: 4 })` answers exactly `{ statusCode: 409, code: 'version_conflict', message: 'This issue has changed since you loaded it.', version: 4 }`, and a route that throws `validationFailed({ title: 'too_small' })` answers exactly `{ statusCode: 422, code: 'validation_failed', message: 'Some fields are not valid.', fields: { title: 'too_small' } }`. Name the tests `sends a coded body whole, with what it carries` and `answers a validation failure with its fields`.

In `people.e2e-spec.ts`, the test `refuses bad input, unknown people and callers without a session`: `changeRole(anna, jan, 'Boss')` now expects 422, and the next line stays 400 (a path value).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test zod.pipe; pnpm --filter @wilco/api test:e2e routing people`
Expected: FAIL. `./api-error.js` does not exist, the pipe answers 400 for a body, and the filter drops `version` and `fields`.

- [ ] **Step 3: Implement**

`apiError` and `validationFailed` as the Interfaces block says. In the filter, replace the three-key rebuild of a coded body with the whole response object, overriding `statusCode` and filling a missing `message`, and log an `HttpException` whose status is 500 or above as it already logs any other exception (no task of this milestone throws one, but one must never pass silently). In `ZodPipe`, branch on `metadata?.type === 'body'`. Add `errors.ts` to the contracts and export it from the index.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck && pnpm run format:check`
Expected: all pass.

- [ ] **Step 5: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/src/app.ts`, `apps/api/src/http/**`, `apps/api/test/**`. Suggested message: `feat(api): let error bodies carry fields and a version`.

---

### Task 3: Abilities for projects and issues, and the visible-projects helper

**Files:**
- Create: `apps/api/src/access/visible-projects.ts`
- Modify: `apps/api/src/access/ability.ts`, `apps/api/src/access/ability.spec.ts`
- Test: `apps/api/src/access/ability.spec.ts`, `apps/api/test/visible-projects.e2e-spec.ts`, `apps/api/test/me.e2e-spec.ts` (added to)

**Interfaces:**
- Consumes: `defineAbilityFor`, `AppAbilities`, `AppAbility`, `CallerBinding`, `Caller`, `KYSELY`, `DB`, `createDb`, `freshDatabase`, `rows`, `one`, `signInAs`, `meSchema`, and the helpers `caller`, `org` and `cases` already in `ability.spec.ts`.
- Produces in `access/ability.ts`, added to the union `AppAbilities`:

```ts
export type ProjectSubject = { id: string; visibility: 'organisation' | 'private' };
export type IssueSubject = { id: string; projectId: string; projectVisibility: 'organisation' | 'private' };
// | ['read' | 'create', 'Project' | (ProjectSubject & ForcedSubject<'Project'>)]
// | ['read' | 'create' | 'update' | 'transition', 'Issue' | (IssueSubject & ForcedSubject<'Issue'>)]
```

| Role | `Project` | `Issue` |
|---|---|---|
| Owner, Admin | `read`, `create` | `read`, `create`, `update`, `transition` |
| Member | `read` where `visibility` is `organisation` | `read`, `create`, `update`, `transition` where `projectVisibility` is `organisation` |

- Produces in `access/visible-projects.ts`: `visibleProjectIds(db: Kysely<DB>, bindings: readonly CallerBinding[]): SelectQueryBuilder<DB, 'project', { id: string }>`, the ids of the projects the caller can see, as a subquery for `where('issue.project_id', 'in', visibleProjectIds(db, bindings))`. It takes a transaction as `db` too.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/access/ability.spec.ts: add
const P = {
  open: () => subject('Project', { id: 'p-open', visibility: 'organisation' as const }),
  secret: () => subject('Project', { id: 'p-secret', visibility: 'private' as const }),
};
const I = {
  open: () => subject('Issue', { id: 'i-open', projectId: 'p-open', projectVisibility: 'organisation' as const }),
  secret: () => subject('Issue', { id: 'i-secret', projectId: 'p-secret', projectVisibility: 'private' as const }),
};

describe('projects and issues', () => {
  it.each<[name: string, bindings: CallerBinding[], check: Check, expected: boolean]>([
    ['Owner creates a project', [org('Owner')], (a) => a.can('create', P.open()), true],
    ['Admin creates a project', [org('Admin')], (a) => a.can('create', P.open()), true],
    ['Member cannot create a project', [org('Member')], (a) => a.can('create', P.open()), false],
    ['Member reads a project the organisation sees', [org('Member')], (a) => a.can('read', P.open()), true],
    ['Member cannot read a private project', [org('Member')], (a) => a.can('read', P.secret()), false],
    ['Admin reads a private project', [org('Admin')], (a) => a.can('read', P.secret()), true],
    ['Owner reads a private project', [org('Owner')], (a) => a.can('read', P.secret()), true],
    ['nobody reads without a binding', [], (a) => a.can('read', P.open()), false],
  ])('%s', (_name, bindings, check, expected) => {
    expect(check(defineAbilityFor(caller, bindings))).toBe(expected);
  });
  it.each(['read', 'create', 'update', 'transition'] as const)('lets a Member %s issues only where the organisation sees the project', (action) => {
    const member = defineAbilityFor(caller, [org('Member')]);
    expect([member.can(action, I.open()), member.can(action, I.secret())]).toEqual([true, false]);
    for (const role of ['Owner', 'Admin'] as const) expect(defineAbilityFor(caller, [org(role)]).can(action, I.secret())).toBe(true);
    expect(defineAbilityFor(caller, []).can(action, I.open())).toBe(false);
  });
  it('answers for a bare Issue without its conditions, which is why services pass a tagged row', () => {
    const member = defineAbilityFor(caller, [org('Member')]);
    expect([member.can('update', 'Issue'), member.can('update', I.secret())]).toEqual([true, false]);
  });
  it('still uses no wildcard, and gives nobody a way to delete', () => {
    for (const role of ['Owner', 'Admin', 'Member'] as const) {
      expect(JSON.stringify(defineAbilityFor(caller, [org(role)]).rules)).not.toMatch(/"manage"|"all"|"delete"/);
    }
  });
});
```

```ts
// apps/api/test/visible-projects.e2e-spec.ts
const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
const caller: Caller = { userId: '019aa0c0-0000-7000-8000-000000000001', credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' }, via: 'web', ip: null, userAgent: null, requestId: '019aa0c0-0000-7000-8000-0000000000c0' };
const org = (role: CallerBinding['role']): CallerBinding => ({ scopeType: 'organisation', scopeId: ORG, role });

describe('visibleProjectIds', () => {
  let db: Kysely<DB>;
  beforeAll(async () => {
    await freshDatabase();
    const anna = await one(sql<{ id: string }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`);
    // Nothing in the product makes a project private before milestone 6, so the test writes the column itself.
    await rows(sql`
      insert into project (org_id, key, name, visibility, created_by)
      select o.id, p.key, p.name, p.visibility, ${anna.id}::uuid from organisation o,
        (values ('FLT', 'Fleet', 'organisation'), ('OPS', 'Operations', 'organisation'), ('SEC', 'Secret', 'private')) as p (key, name, visibility)`);
    db = createDb<DB>(TEST_APP_URL);
  });
  afterAll(() => db.destroy());
  it.each<[who: string, bindings: CallerBinding[], expected: string[]]>([
    ['an Owner', [org('Owner')], ['FLT', 'OPS', 'SEC']],
    ['an Admin', [org('Admin')], ['FLT', 'OPS', 'SEC']],
    ['a Member', [org('Member')], ['FLT', 'OPS']],
    ['somebody with no binding', [], []],
  ])('gives %s exactly the projects the ability lets them read', async (_who, bindings, expected) => {
    const visible = await db.selectFrom('project').select('key').where('id', 'in', visibleProjectIds(db, bindings)).orderBy('key').execute();
    expect(visible.map((project) => project.key)).toEqual(expected);
    const ability = defineAbilityFor(caller, bindings);
    const all = await db.selectFrom('project').select(['id', 'key', 'visibility']).orderBy('key').execute();
    const readable = all.filter((project) => ability.can('read', subject('Project', { id: project.id, visibility: project.visibility as ProjectSubject['visibility'] })));
    expect(readable.map((project) => project.key)).toEqual(expected);
  });
});
```

```ts
// apps/api/test/me.e2e-spec.ts: add, inside the describe 'who am I'
it('sends the project and issue rules to the browser', async () => {
  for (const [email, name, mayCreate] of [['anna@example.com', 'Anna K.', true], ['piotr@example.com', 'Piotr', false]] as const) {
    const person = await signInAs(app, email, name);
    const ability = createMongoAbility(meSchema.parse((await me(person.cookie).expect(200)).body).rules as never);
    expect([ability.can('create', 'Project'), ability.can('read', 'Project'), ability.can('transition', 'Issue')]).toEqual([mayCreate, true, true]);
  }
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test ability; pnpm --filter @wilco/api test:e2e visible-projects me`
Expected: FAIL. `'Project'` is no subject of the ability, and `../src/access/visible-projects.js` does not exist.

- [ ] **Step 3: Implement**

Extend `defineAbilityFor` by the table, following section 1 of `.superpowers/research/m2/casl-snippets.md` reduced to these actions: explicit action lists, no `manage`, no `all`, rules for the highest organisation role only. `visibleProjectIds` is the helper of section 4 of that file, reduced to organisation bindings: no filter for an Owner or Admin, `visibility = 'organisation'` for a Member, and `false` when there is no grant, so that an empty set of bindings sees nothing and never everything. Project bindings join both in milestone 6.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck && pnpm run format:check`
Expected: all pass.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/access/**`, `apps/api/test/**`. Suggested message: `feat(api): add project and issue abilities and the visible-projects helper`.

---

### Task 4: Templates, `ProjectService` and the project routes

**Files:**
- Create: `apps/api/src/projects/templates/template.ts`, `software.ts`, `simple.ts`, `index.ts`, `apps/api/src/projects/project.service.ts`, `apps/api/src/projects/projects.controller.ts`, `apps/api/src/access/access.ts`, `packages/contracts/src/projects.ts`, `apps/api/test/support/http.ts`
- Modify: `packages/contracts/src/index.ts`, `apps/api/src/access/auth.guard.ts`, `apps/api/src/audit/audit-log.service.ts`, `apps/api/src/auth/auth.ts`, `apps/api/src/people/membership.service.ts`, `apps/api/src/config/config.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/test/projects.e2e-spec.ts`, `apps/api/src/audit/audit-log.service.spec.ts`, `apps/api/test/audit-log.e2e-spec.ts` (two lines), `apps/api/test/dev-sign-in.e2e-spec.ts` (added to), `apps/api/src/config/config.spec.ts` (added to)

**Interfaces:**
- Consumes: `Caller`, `AppAbility`, `allowed`, `CallerBinding`, `ProjectSubject`, `visibleProjectIds`, `AuthGuard`, `AuditLogService`, `byCaller`, `organisationId`, `ZodPipe`, `apiError`, `KYSELY`, `DB`, `startApp`, `freshDatabase`, `signInAs`, `TEST_ORIGIN`, `rows`, `one`, `auditRows`, `OrganisationRole`, `RequestOrigin`, `MembershipService` (`ensure`), `EXAMPLE_SECRETS`, `loadConfig`, and in the specs they change `ORIGIN`, `addPeople`, `production` and `failure`.
- Produces in `access/access.ts`: `type Access = { caller: Caller; ability: AppAbility; bindings: readonly CallerBinding[] }`. The guard already loads the bindings to build the ability: its `SignedIn` record gains `bindings`, and `auth.guard.ts` exports `CurrentAccess()`, a parameter decorator that gives `{ caller, ability, bindings }` of `signedIn(request)` as one `Access`.
- Produces in `audit-log.service.ts`: `details` typed per action, so a new action must declare its shape, and `AuditEntry.target` becomes `{ type: 'user' | 'project'; id: string }`. Issue commands write no audit entry (their record is `issue_event`), so the union has no issue action.

```ts
export type AuditDetails = {
  sign_in: { method: 'google' | 'dev' };
  sign_in_rejected: { reason: 'domain_not_allowed' | 'user_disabled'; method: 'google' | 'dev'; hostedDomain?: string | null };
  sign_out: Record<string, never>;
  user_role_changed: { from: OrganisationRole | null; to: OrganisationRole };
  user_disabled: Record<string, never>;
  user_enabled: Record<string, never>;
  project_created: { key: string; template?: TemplateName };
};
export type AuditAction = keyof AuditDetails;
type AuditEntryOf<A extends AuditAction> = {
  action: A;
  outcome: 'success' | 'denied' | 'failed';
  actor: { kind: 'user' | 'system'; userId: string | null; credential: Caller['credential'] | null };
  origin: RequestOrigin;
  target?: { type: 'user' | 'project'; id: string };
  details?: AuditDetails[A];
};
export type AuditEntry = { [A in AuditAction]: AuditEntryOf<A> }[AuditAction];
export const AUDIT_DETAIL_KEYS: { readonly [A in AuditAction]: readonly string[] };
```

  `record()` refuses, before it touches the database, an entry whose `details` carry a key outside `AUDIT_DETAIL_KEYS[action]`, with an `Error` that names the action and the key, never a value. In `auth/auth.ts`, `rejected` takes `AuditDetails['sign_in_rejected']` and `bySession` takes `details?: AuditDetails['sign_in']` (both took `Record<string, unknown>`).
- Produces in `membership.service.ts`: `ensure` raises the named person to Owner only when their own `disabled_at` is null, read under the organisation lock with the other reads. In `config/config.ts`: `EXAMPLE_SECRETS` gains `hunter2`, and a `DATABASE_URL` password is compared after `decodeURIComponent` (a password that does not decode is compared as it is).
- Produces in `@wilco/contracts` (`projects.ts`):

```ts
export const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
export const projectKeySchema = z.string().check(z.regex(PROJECT_KEY));
export const templateNameSchema = z.enum(['software', 'simple']);
export const statusCategorySchema = z.enum(['todo', 'in_progress', 'done']);
export const createProjectSchema = z.strictObject({
  key: projectKeySchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(100)),
  template: templateNameSchema,
});
export const projectSchema = z.object({ id: z.uuid(), key: projectKeySchema, name: z.string() });
export const projectListItemSchema = z.extend(projectSchema, { openIssueCount: z.int().check(z.minimum(0)) });
export const projectListSchema = z.array(projectListItemSchema);
export const issueTypeSchema = z.object({ id: z.uuid(), name: z.string(), icon: z.string(), level: z.enum(['epic', 'standard']) });
export const statusSchema = z.object({ id: z.uuid(), name: z.string(), category: statusCategorySchema, color: z.string(), resolutions: z.array(z.string()) });
export const transitionSchema = z.object({ id: z.uuid(), name: z.string(), fromStatusId: z.nullable(z.uuid()), toStatusId: z.uuid() });
export const projectDetailSchema = z.extend(projectSchema, { types: z.array(issueTypeSchema), statuses: z.array(statusSchema), transitions: z.array(transitionSchema) });
// and the types TemplateName, StatusCategory, CreateProject, Project, ProjectListItem, IssueType, Status, Transition, ProjectDetail
```
- Produces in `projects/templates/`: `type ProjectTemplate = { types: readonly { name: string; icon: 'task' | 'bug' | 'epic'; level: 'epic' | 'standard' }[]; statuses: readonly { name: string; category: StatusCategory; color: string; resolutions?: readonly string[] }[]; transitions: 'any' }` and `TEMPLATES: Record<TemplateName, ProjectTemplate>`.
- Produces `ProjectService` (injectable, registered in `AppModule`):

```ts
create(access: Access, input: CreateProject): Promise<Project>;
list(access: Access): Promise<ProjectListItem[]>;            // sorted by lower(name), then key
getSchema(access: Access, key: string): Promise<ProjectDetail>; // types and statuses by position, transitions by the position of their target
```
- Produces: `GET /api/v1/projects` (200, `ProjectListItem[]`), `POST /api/v1/projects` (body `CreateProject`, 201 with the `Project`), `GET /api/v1/projects/:key` (200, `ProjectDetail`).
- Produces in `test/support/http.ts`: `type Person = { cookie: string; userId: string }` and `client(app: INestApplication, who: Person): { get(path: string): request.Test; post(path: string, body?: object): request.Test; patch(path: string, body?: object): request.Test }`, which sends to `/api/v1` + `path` with the person's cookie and `Origin: TEST_ORIGIN`.

| Situation | Answer | Audit entry |
|---|---|---|
| the body does not fit `createProjectSchema` | 422 `validation_failed` with `fields` | none |
| the caller may not create a project | 403 `forbidden`, message `You are not allowed to do this.` | `project_created`, outcome `denied`, details `{ key }`, no target |
| the caller was disabled after the guard let the request in (decision 2) | 403 `forbidden`, nothing written | none |
| the key is taken | 409 `project_key_taken`, message `This key is already used by another project.` | none |
| the project is created | 201 | `project_created`, outcome `success`, target the project, details `{ key, template }`, in the same transaction |
| `GET /projects/:key` for a key that is unknown, malformed or not visible to the caller | 404 `project_not_found`, message `Project not found` | none |

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/projects.e2e-spec.ts
const SOFTWARE_STATUSES: [string, string, string, string[]][] = [
  ['To do', 'todo', 'st-todo', []],
  ['Reopened', 'todo', 'st-reopened', []],
  ['In progress', 'in_progress', 'st-progress', []],
  ['Code review', 'in_progress', 'st-review', []],
  ['Ready for QA', 'in_progress', 'st-readyqa', []],
  ['In QA', 'in_progress', 'st-inqa', []],
  ['Done', 'done', 'st-done', []],
  ['Closed', 'done', 'st-closed', ['Duplicate', "Won't do", 'No repro']],
];
const shape = (detail: ProjectDetail) => {
  const name = new Map(detail.statuses.map((status) => [status.id, status.name]));
  return {
    types: detail.types.map((type) => [type.name, type.icon, type.level]),
    statuses: detail.statuses.map((status) => [status.name, status.category, status.color, status.resolutions]),
    transitions: detail.transitions.map((transition) => [transition.fromStatusId, name.get(transition.toStatusId), transition.name]),
  };
};

describe('projects', () => {
  let app: INestApplication;
  let anna: Person;
  let piotr: Person;
  const create = (who: Person, body: object) => client(app, who).post('/projects', body);
  const detail = async (who: Person, key: string) => projectDetailSchema.parse((await client(app, who).get(`/projects/${key}`).expect(200)).body);
  const keys = async (who: Person) => projectListSchema.parse((await client(app, who).get('/projects').expect(200)).body).map((project) => project.key);

  beforeAll(async () => {
    await freshDatabase();
    app = await startApp();
    anna = await signInAs(app, 'anna@example.com', 'Anna K.');
    piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
  });
  afterAll(() => app.close());
  it('creates Fleet from the software template and logs it', async () => {
    const response = await create(anna, { key: 'FLT', name: '  Fleet ', template: 'software' }).expect(201);
    const fleet = projectSchema.parse(response.body);
    expect([fleet.key, fleet.name, fleet.id[14]]).toEqual(['FLT', 'Fleet', '7']);
    expect(shape(await detail(piotr, 'FLT'))).toEqual({
      types: [['Task', 'task', 'standard'], ['Bug', 'bug', 'standard'], ['Epic', 'epic', 'epic']],
      statuses: SOFTWARE_STATUSES,
      transitions: SOFTWARE_STATUSES.map(([name]) => [null, name, name]), // any status to any status: one row per target
    });
    expect(await one(sql`select visibility, next_issue_number, created_by from project where key = 'FLT'`)).toEqual({ visibility: 'organisation', next_issue_number: 1, created_by: anna.userId });
    expect(await auditRows('project_created')).toMatchObject([
      { outcome: 'success', actor_kind: 'user', actor_id: anna.userId, target_type: 'project', target_id: fleet.id, request_id: response.headers['x-request-id'], details: { key: 'FLT', template: 'software' } },
    ]);
  });
  it('gives a simple project three statuses and rows of its own', async () => {
    await create(anna, { key: 'OPS', name: 'Operations', template: 'simple' }).expect(201);
    const [ops, fleet] = [await detail(anna, 'OPS'), await detail(anna, 'FLT')];
    expect(shape(ops)).toEqual({
      types: [['Task', 'task', 'standard']],
      statuses: [['To do', 'todo', 'st-todo', []], ['In progress', 'in_progress', 'st-progress', []], ['Done', 'done', 'st-done', []]],
      transitions: [[null, 'To do', 'To do'], [null, 'In progress', 'In progress'], [null, 'Done', 'Done']],
    });
    const ids = (project: ProjectDetail) => [...project.types, ...project.statuses, ...project.transitions].map((row) => row.id);
    expect(ids(ops).filter((id) => ids(fleet).includes(id))).toEqual([]);
  });
  it('refuses a key that is taken, also when two people ask at once', async () => {
    const taken = await create(anna, { key: 'FLT', name: 'Other', template: 'simple' }).expect(409);
    expect(taken.body).toEqual({ statusCode: 409, code: 'project_key_taken', message: 'This key is already used by another project.' });
    const desk = { key: 'DSK', name: 'Desk', template: 'simple' };
    const answers = await Promise.all([create(anna, desk), create(anna, desk)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
    expect(await rows(sql`select 1 from status s join project p on p.id = s.project_id where p.key = 'DSK'`)).toHaveLength(3); // one copy, not one and a half
    expect(await auditRows('project_created')).toHaveLength(3);
  });
  it('lets only Owners and Admins create, and logs what it refused', async () => {
    const refused = await create(piotr, { key: 'FLT', name: 'Mine', template: 'simple' }).expect(403); // the key is taken, and a Member is not told
    expect(refused.body).toEqual({ statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' });
    expect((await auditRows('project_created')).at(-1)).toMatchObject({ outcome: 'denied', actor_id: piotr.userId, target_id: null, details: { key: 'FLT' } });
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${piotr.userId}`);
    await create(piotr, { key: 'LAB', name: 'Lab', template: 'simple' }).expect(201);
    await rows(sql`update role_binding set role = 'Member' where principal_id = ${piotr.userId}`);
  });
  it.each<[body: object, fields: Record<string, string>]>([
    [{ key: 'flt', name: 'New', template: 'software' }, { key: 'invalid_format' }],
    [{ key: 'N', name: 'New', template: 'software' }, { key: 'invalid_format' }],
    [{ key: 'NEWNEWNEWNE', name: 'New', template: 'software' }, { key: 'invalid_format' }],
    [{ key: 'NEW', name: '   ', template: 'software' }, { name: 'too_small' }],
    [{ key: 'NEW', name: 'x'.repeat(101), template: 'software' }, { name: 'too_big' }],
    [{ key: 'NEW', name: 'New', template: 'kanban' }, { template: 'invalid_value' }],
    [{ key: 'NEW', name: 'New', template: 'simple', visibility: 'private' }, { visibility: 'unrecognized_keys' }],
  ])('answers %j with 422 and %j', async (body, fields) => {
    const response = await create(anna, body).expect(422);
    expect(response.body).toMatchObject({ statusCode: 422, code: 'validation_failed', fields });
    expect(await rows(sql`select 1 from project where name = 'New' or key = 'NEW'`)).toEqual([]);
  });
  it('lists what the caller can see, by name, with the open issue count', async () => {
    const list = projectListSchema.parse((await client(app, piotr).get('/projects').expect(200)).body);
    expect(list.map((project) => [project.name, project.key, project.openIssueCount])).toEqual([['Desk', 'DSK', 0], ['Fleet', 'FLT', 0], ['Lab', 'LAB', 0], ['Operations', 'OPS', 0]]);
  });
  it('hides a private project from a Member as if it did not exist', async () => {
    await rows(sql`update project set visibility = 'private' where key = 'LAB'`); // nothing in the product does this before milestone 6
    const notFound = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };
    for (const key of ['LAB', 'NOPE', 'lab', 'L', 'new']) await client(app, piotr).get(`/projects/${key}`).expect(404, notFound);
    expect([await keys(piotr), await keys(anna)]).toEqual([['DSK', 'FLT', 'OPS'], ['DSK', 'FLT', 'LAB', 'OPS']]);
    await client(app, anna).get('/projects/LAB').expect(200);
  });
  it('wants a session, and an origin for a change', async () => {
    await request(app.getHttpServer()).get('/api/v1/projects').expect(401);
    const response = await request(app.getHttpServer()).post('/api/v1/projects').set('Cookie', anna.cookie).send({ key: 'NEW', name: 'New', template: 'simple' }).expect(403);
    expect(response.body.code).toBe('origin_not_allowed');
  });
});
```

```ts
// apps/api/src/audit/audit-log.service.spec.ts
const entry = (action: AuditAction, details: Record<string, unknown>) =>
  ({ action, outcome: 'success', actor: { kind: 'system', userId: null, credential: null }, origin: { via: 'web', ip: null, userAgent: null, requestId: '019aa0c0-0000-7000-8000-0000000000c0' }, details }) as AuditEntry;

describe('audit details', () => {
  it('lists the keys each action may carry, and none is a name or an address', () => {
    expect(AUDIT_DETAIL_KEYS).toEqual({
      sign_in: ['method'],
      sign_in_rejected: ['reason', 'method', 'hostedDomain'],
      sign_out: [],
      user_role_changed: ['from', 'to'],
      user_disabled: [],
      user_enabled: [],
      project_created: ['key', 'template'],
    });
  });
  it.each<[AuditAction, Record<string, unknown>]>([
    ['user_disabled', { project: 'Fleet' }],
    ['sign_in', { method: 'dev', email: 'anna@example.com' }],
    ['project_created', { key: 'FLT', name: 'Fleet' }],
  ])('refuses details of %s with a key it does not declare, before touching the database', async (action, details) => {
    const refused = new AuditLogService({} as never).record(entry(action, details));
    await expect(refused).rejects.toThrow(action);
    await expect(refused).rejects.not.toThrow(/Fleet|anna/);
  });
});
```

In `test/audit-log.e2e-spec.ts`, the test `writes who, how, from where and what` records `user_disabled` with `details: { project: 'Fleet' }`, which no longer compiles: write `details: {}` and expect `details: {}`.

```ts
// apps/api/test/dev-sign-in.e2e-spec.ts: add, inside the describe 'membership under concurrency'
it('does not raise the named person while they are disabled', async () => {
  const anna = (await addPeople()).find((person) => person.email === 'anna@example.com');
  if (anna === undefined) throw new Error('no Anna');
  await rows(sql`update "user" set disabled_at = now() where id = ${anna.id}`);
  expect(await app.get(MembershipService).ensure(anna, ORIGIN)).toBe('Member');
  expect((await auditRows('user_role_changed')).map((entry) => entry.details)).toEqual([{ from: null, to: 'Member' }]);
});
```

```ts
// apps/api/src/config/config.spec.ts: add, inside the describe 'loadConfig'
it('knows an example password also when it is percent-encoded', () => {
  for (const password of ['hunter2', 'wilco%5Fapp', 'hunter%32']) {
    expect(failure({ ...production, DATABASE_URL: `postgres://wilco_app:${password}@db.example.com/wilco` }), password).toContain('DATABASE_URL: must not use an example password');
  }
  expect(failure({ ...production, DATABASE_URL: 'postgres://wilco_app:%E0%A4%A@db.example.com/wilco' })).not.toContain('example password');
});
```

The existing `refuses the example secret %s in production only` covers `hunter2` once it is in the set.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test audit-log config; pnpm --filter @wilco/api test:e2e projects dev-sign-in`
Expected: FAIL. `./support/http.js` does not exist, `projectSchema` and `AUDIT_DETAIL_KEYS` are not exported, `/api/v1/projects` answers 404, `ensure` raises the disabled Anna to Owner, and a percent-encoded example password passes.

- [ ] **Step 3: Write the contracts, the templates, `Access` and the test helper**

The two templates are exactly the table in spec section 5, in this order. Software team: types Task (`task`, standard), Bug (`bug`, standard), Epic (`epic`, epic); statuses To do (`todo`, `st-todo`), Reopened (`todo`, `st-reopened`), In progress (`in_progress`, `st-progress`), Code review (`in_progress`, `st-review`), Ready for QA (`in_progress`, `st-readyqa`), In QA (`in_progress`, `st-inqa`), Done (`done`, `st-done`), Closed (`done`, `st-closed`, resolutions Duplicate, Won't do, No repro). Simple: type Task; statuses To do (`st-todo`), In progress (`st-progress`), Done (`st-done`). Both have `transitions: 'any'`. `color` is the name of a palette token, never a colour value.

- [ ] **Step 4: Implement `ProjectService` and the controller**

`create`: check `allowed(access.ability, 'create', subject('Project', { id: 'new', visibility: 'organisation' }))` first. When it is false, write the denied entry with the plain connection and throw 403. Otherwise, in one transaction: read the caller again (decision 2; none is the 403 with nothing written, no audit entry), insert the project with `on conflict (org_id, key) do nothing returning id`, `org_id` from `organisationId` and `created_by` the caller. No row back: throw the 409, which rolls the transaction back. Then insert the template's types and statuses with `position` their index, one `workflow_transition` per status with `from_status_id` null, `to_status_id` that status and `name` its name, and the audit entry with the transaction as executor.

`list`: the projects whose id is in `visibleProjectIds(db, access.bindings)`, each with the number of its issues where `resolved_at is null and deleted_at is null`, as an integer.

`getSchema`: the project with that key among the visible ones, then `allowed(access.ability, 'read', subject('Project', { id, visibility }))`. Either failing is the 404 of the table. A key needs no format check of its own: one that is malformed matches no row.

The controller takes `@CurrentAccess()` and validates the body with `new ZodPipe(createProjectSchema)`. It holds no logic.

- [ ] **Step 5: Type the audit details, and fold in milestone 2's leftovers**

`AuditDetails`, `AuditAction`, `AuditEntry` and `AUDIT_DETAIL_KEYS` as the Interfaces block says; `record()` checks the keys first, before `organisationId(executor)`. Retype `rejected` and `bySession` in `auth/auth.ts`. Not run: if the type checker cannot narrow the union where `bySession` passes its `action` through, give `sign_in` and `sign_out` a call each instead of a shared generic one, and report. In `MembershipService.ensure`, add to the reads under the lock that the named person's own `"user"` row has `disabled_at` null, and raise only then. In `config/config.ts`, add `'hunter2'` to `EXAMPLE_SECRETS` and compare `DATABASE_URL`'s password after `decodeURIComponent` inside a `try` (a malformed one is compared as it is). The dotted last segment of a route needs nothing: project and issue keys cannot contain a dot.

- [ ] **Step 6: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck && pnpm run format:check`
Expected: all pass. Run `pnpm --filter @wilco/api test:e2e projects` five more times: the two-at-once test must pass every time.

- [ ] **Step 7: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/src/**`, `apps/api/test/**`. Suggested message: `feat(api): create projects from the built-in templates`.

---

### Task 5: `IssueService` create and read, and the issue routes

**Files:**
- Create: `packages/contracts/src/issues.ts`, `apps/api/src/issues/issue-key.ts`, `apps/api/src/issues/issue.service.ts`, `apps/api/src/issues/issues.controller.ts`, `apps/api/test/support/fleet.ts`
- Modify: `packages/contracts/src/index.ts`, `apps/api/package.json` (dependency `fractional-indexing` 4.0.0), `apps/api/src/app.module.ts`, `pnpm-lock.yaml`
- Test: `apps/api/src/issues/issue-key.spec.ts`, `apps/api/src/issues/write-path.spec.ts`, `apps/api/test/issues-create.e2e-spec.ts`

**Interfaces:**
- Consumes: `Access`, `CurrentAccess()`, `allowed`, `visibleProjectIds`, `IssueSubject`, `apiError`, `validationFailed`, `ZodPipe`, `KYSELY`, `DB`, `projectKeySchema`, `issueTypeSchema`, `statusSchema`, `transitionSchema`, `ProjectDetail`, `Status`, `IssueType`, `projectDetailSchema`, `client`, `Person`, `startApp`, `freshDatabase`, `signInAs`, `rows`, `one`, `eventRows`.
- Produces in `@wilco/contracts` (`issues.ts`), exactly:

```ts
export const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/;
export const prioritySchema = z.enum(['highest', 'high', 'medium', 'low', 'lowest']);
export const sizeSchema = z.enum(['XS', 'S', 'M', 'L', 'XL']);
export const viaSchema = z.enum(['web', 'api', 'mcp', 'email', 'form', 'automation', 'import']);
export const personRefSchema = z.object({ id: z.uuid(), name: z.string(), image: z.nullable(z.string()) });
const titleSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(255));
const descriptionSchema = z.string().check(z.maxLength(50_000));
const labelsSchema = z.array(z.string().check(z.trim(), z.minLength(1), z.maxLength(50))).check(z.maxLength(20));
const versionSchema = z.int().check(z.positive());
export const createIssueSchema = z.strictObject({
  id: z.optional(z.uuidv7()),
  title: titleSchema,
  description: z.optional(descriptionSchema),
  typeId: z.optional(z.uuid()),
  assigneeId: z.optional(z.nullable(z.uuid())),
  priority: z.optional(prioritySchema),
  labels: z.optional(labelsSchema),
  size: z.optional(z.nullable(sizeSchema)),
});
export const updateIssueSchema = z.extend(z.partial(z.omit(createIssueSchema, { id: true })), { version: versionSchema });
export const transitionIssueSchema = z.strictObject({
  version: versionSchema,
  toStatusId: z.uuid(),
  resolution: z.optional(z.string().check(z.minLength(1))),
  note: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(2000))),
});
export const issueSchema = z.object({
  id: z.uuid(), key: z.string().check(z.regex(ISSUE_KEY)), projectKey: projectKeySchema,
  title: z.string(), description: z.string(), type: issueTypeSchema, status: statusSchema, resolution: z.nullable(z.string()),
  assignee: z.nullable(personRefSchema), reporter: personRefSchema, priority: prioritySchema, labels: z.array(z.string()),
  size: z.nullable(sizeSchema), parentId: z.nullable(z.uuid()), version: z.int(), createdVia: viaSchema,
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(), resolvedAt: z.nullable(z.iso.datetime()),
  transitions: z.array(transitionSchema), // the moves allowed from the current status, by the position of their target
});
export const issueListItemSchema = z.pick(issueSchema, { id: true, key: true, title: true, type: true, status: true, assignee: true, priority: true, size: true, updatedAt: true });
export const issueListSchema = z.object({ items: z.array(issueListItemSchema), nextCursor: z.nullable(z.string()) });
export const historyChangeSchema = z.object({
  kind: z.enum(['created', 'field_changed', 'transitioned']),
  field: z.nullable(z.string()),
  oldId: z.nullable(z.string()), newId: z.nullable(z.string()),
  oldDisplay: z.nullable(z.string()), newDisplay: z.nullable(z.string()),
  note: z.optional(z.string()),
});
export const historyEntrySchema = z.object({ requestId: z.uuid(), occurredAt: z.iso.datetime(), actor: z.nullable(personRefSchema), via: viaSchema, changes: z.array(historyChangeSchema) });
export const historyPageSchema = z.object({ items: z.array(historyEntrySchema), nextCursor: z.nullable(z.string()) });
// and the types Priority, Size, Via, PersonRef, CreateIssue, UpdateIssue, TransitionIssue, Issue, IssueListItem, IssueList, HistoryChange, HistoryEntry, HistoryPage
```

The list, update, transition and history schemas are used from Task 6 on: they are written here so that the contract file is reviewed once.

- Produces in `issues/issue-key.ts`: `parseIssueKey(key: string): { projectKey: string; number: number } | null`, null for anything `ISSUE_KEY` refuses and for a number above 2147483647 (the column is an `integer`).
- Produces `IssueService` (injectable, registered in `AppModule`), the only writer of `issue` and `issue_event`:

```ts
create(access: Access, projectKey: string, input: CreateIssue): Promise<{ issue: Issue; created: boolean }>;
get(access: Access, issueKey: string): Promise<Issue>;
```
- Produces: `POST /api/v1/projects/:key/issues` (body `CreateIssue`, 201 with the new `Issue`, 200 with the existing one for a repeat), `GET /api/v1/issues/:key` (200, `Issue`).
- Produces in `test/support/fleet.ts`: `type Fleet = { app: INestApplication; anna: Person; piotr: Person; fleet: ProjectDetail; status(name: string): Status; type(name: string): IssueType }`; `startFleet(): Promise<Fleet>` (fresh database, a started app, Anna K. signed in as Owner and Piotr as Member, Fleet `FLT` created by Anna from the software template; `status` and `type` look a row of Fleet up by name and throw when there is none); `createIssue(f: Fleet, body: object, who?: Person): Promise<Issue>` (posts to `/projects/FLT/issues` as `who`, Anna by default, expects 201 and parses with `issueSchema`); `uuidv7(): Promise<string>` (asks the database: `select uuidv7() as id`, since Node has no UUIDv7).

| Situation | Answer |
|---|---|
| the body does not fit `createIssueSchema` | 422 `validation_failed` with `fields` |
| the project key is unknown, malformed or not visible | 404 `project_not_found` |
| the ability refuses `create` on the tagged row | 403 `forbidden`, message `You are not allowed to do this.` |
| the caller was disabled after the guard let the request in (decision 2) | 403 `forbidden`, nothing written |
| `typeId` is not a type of this project, `assigneeId` is not a person with an organisation role who is not disabled | 422 `validation_failed`, `fields` `{ typeId: 'unknown' }` or `{ assigneeId: 'unknown' }` |
| the id is the caller's own issue in this project | 200 with that issue as it is now, nothing written |
| the id is any other issue | 409 `id_conflict`, message `This id is already used.` |
| `GET /issues/:key` for a key that is malformed, unknown, deleted or not visible | 404 `issue_not_found`, message `Issue not found` |

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/issues/issue-key.spec.ts
it.each([
  ['FLT-449', { projectKey: 'FLT', number: 449 }],
  ['F2-1', { projectKey: 'F2', number: 1 }],
  ['FLT-2147483647', { projectKey: 'FLT', number: 2147483647 }],
  ['FLT-2147483648', null], ['flt-1', null], ['FLT-0', null], ['FLT-01', null], ['FLT-', null], ['F-1', null], ['FLT-1 ', null], ['ABCDEFGHIJK-1', null],
])('parseIssueKey(%j) is %j', (key, expected) => {
  expect(parseIssueKey(key)).toEqual(expected);
});
```

```ts
// apps/api/src/issues/write-path.spec.ts (node:fs and node:path)
const SRC = join(import.meta.dirname, '..');
// A Kysely write call on either table (aliases, `sql.table`, quotes and schema included), or SQL that writes it. `issue_type` and reads do not match.
const WRITES = /(?:insertInto|updateTable|deleteFrom|mergeInto|replaceInto)\(\s*(?:sql\.table\(\s*)?['"`](?:public\.)?"?(?:issue|issue_event)"?(?:\s+as\s+\w+)?['"`]|\b(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?|merge\s+into)\s+(?:only\s+)?(?:public\.)?"?(?:issue|issue_event)"?(?![\w.])/i;
// Comments are prose, not code: they are removed before matching.
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const writesIssues = (text: string) => WRITES.test(withoutComments(text));
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'));
const writing = (file: string) => writesIssues(readFileSync(join(SRC, file), 'utf8'));

describe('the one write path', () => {
  it('recognises a write to the issue tables in Kysely and in SQL, and nothing else', () => {
    const writes = ["db.insertInto('issue')", 'trx.updateTable("issue_event")', "deleteFrom('issue')", "trx.updateTable('issue as i')", "db.insertInto(sql.table('issue'))", 'insertInto(`issue`)', "db.replaceInto('issue')", 'sql`update issue set title = 1`', 'update issue as i set title = 1', 'insert into issue_event (kind)', 'insert into public.issue (id)', 'delete from "issue"', 'truncate issue_event', 'truncate table issue_event'];
    const others = ["insertInto('issue_type')", 'update issue_type set', "selectFrom('issue')", "selectFrom('issue as i')", 'revoke delete on project, issue, issue_type', 'for no key update of issue', '// we update issue rows here', '/* delete from issue */'];
    expect([writes.filter((text) => !writesIssues(text)), others.filter((text) => writesIssues(text))]).toEqual([[], []]);
  });
  it('finds such writes only under src/issues', () => {
    // Migrations create the tables, and the generated types name them: neither writes a row.
    const outside = files.filter((file) => !file.startsWith('issues/') && !file.startsWith('db/migrations/') && file !== 'db/db.types.ts');
    expect(outside.filter(writing)).toEqual([]);
    expect(files.filter((file) => file.startsWith('issues/')).some(writing)).toBe(true); // the scan sees the real writes
  });
});
```

```ts
// apps/api/test/issues-create.e2e-spec.ts
const notFound = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };

describe('creating and reading issues', () => {
  let f: Fleet;
  const post = (body: object, who = f.anna, key = 'FLT') => client(f.app, who).post(`/projects/${key}/issues`, body);
  const count = () => one(sql<{ issues: number; events: number; next: number }>`select (select count(*)::int from issue) as issues, (select count(*)::int from issue_event) as events, (select next_issue_number from project where key = 'FLT') as next`);

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f.app.close());
  it('fills in the defaults and writes one history row', async () => {
    const response = await post({ title: '  Sign-in loop with single sign-on ' }).expect(201);
    const issue = issueSchema.parse(response.body);
    expect(issue).toMatchObject({
      key: 'FLT-1', projectKey: 'FLT', title: 'Sign-in loop with single sign-on', description: '', resolution: null, assignee: null,
      reporter: { id: f.anna.userId, name: 'Anna K.', image: null }, priority: 'medium', labels: [], size: null, parentId: null, version: 1, createdVia: 'web', resolvedAt: null,
    });
    expect([issue.type.name, issue.status.name, issue.id[14]]).toEqual(['Task', 'To do', '7']);
    expect(issue.transitions.map((transition) => transition.name)).toEqual(['Reopened', 'In progress', 'Code review', 'Ready for QA', 'In QA', 'Done', 'Closed']);
    const session = await one(sql<{ id: string }>`select id from session where user_id = ${f.anna.userId}`);
    expect(await eventRows(issue.id)).toMatchObject([
      { kind: 'created', project_id: f.fleet.id, actor_id: f.anna.userId, actor_kind: 'user', via: 'web', credential_kind: 'session', credential_id: session.id, request_id: response.headers['x-request-id'], field_key: null, old_value: null, new_value: null, meta: {} },
    ]);
    await client(f.app, f.piotr).get('/issues/FLT-1').expect(200, response.body);
  });
  it('takes every field at creation and cleans the labels', async () => {
    const issue = await createIssue(f, { title: 'Map pin flicker', description: 'Seen on **tablets**.', typeId: f.type('Bug').id, assigneeId: f.piotr.userId, priority: 'high', labels: [' tablet', 'map ', 'tablet'], size: 'M' });
    expect(issue).toMatchObject({ key: 'FLT-2', description: 'Seen on **tablets**.', type: { name: 'Bug', icon: 'bug' }, assignee: { id: f.piotr.userId, name: 'Piotr' }, priority: 'high', labels: ['tablet', 'map'], size: 'M' });
  });
  it('gives issues created at the same moment their own numbers and ranks, in one order', async () => {
    const answers = await Promise.all(Array.from({ length: 10 }, (_, index) => post({ title: `At once ${index}` })));
    expect(answers.map((answer) => answer.status)).toEqual(Array(10).fill(201));
    const all = await rows(sql<{ number: number; rank: string }>`select number, rank from issue order by rank`);
    expect(all.map((row) => row.number)).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
    expect(new Set(all.map((row) => row.rank)).size).toBe(12);
    expect((await count()).next).toBe(13);
  });
  it('answers a repeated create with the same issue and writes nothing', async () => {
    const body = { id: await uuidv7(), title: 'Sent twice' };
    const first = await post(body).expect(201);
    const before = await count();
    expect((await post(body).expect(200)).body).toEqual(first.body);
    expect(await count()).toEqual(before);
  });
  it('makes one issue out of the same create sent five times at once', async () => {
    const id = await uuidv7();
    const before = await count();
    const answers = await Promise.all(Array.from({ length: 5 }, () => post({ id, title: 'Sent five times' })));
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(answers.map((answer) => answer.body.key)).size).toBe(1);
    expect(await count()).toEqual({ issues: before.issues + 1, events: before.events + 1, next: before.next + 1 });
  });
  it('refuses an id that somebody else used, or that lives in another project', async () => {
    const id = await uuidv7();
    await post({ id, title: 'Mine' }).expect(201);
    await client(f.app, f.anna).post('/projects', { key: 'OPS', name: 'Operations', template: 'simple' }).expect(201);
    const before = await count();
    const conflict = { statusCode: 409, code: 'id_conflict', message: 'This id is already used.' };
    await post({ id, title: 'Mine' }, f.piotr).expect(409, conflict);
    await post({ id, title: 'Mine' }, f.anna, 'OPS').expect(409, conflict);
    expect((await post({ id: randomUUID(), title: 'Not a v7' }).expect(422)).body.fields).toEqual({ id: 'invalid_format' });
    expect(await count()).toEqual(before);
  });
  it('refuses what does not fit the project', async () => {
    const ops = projectDetailSchema.parse((await client(f.app, f.anna).get('/projects/OPS').expect(200)).body);
    const jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await rows(sql`update "user" set disabled_at = now() where id = ${jan.userId}`);
    const before = await count();
    const cases: [body: object, fields: Record<string, string>][] = [
      [{ title: 'x', typeId: ops.types[0]?.id }, { typeId: 'unknown' }],
      [{ title: 'x', typeId: f.status('To do').id }, { typeId: 'unknown' }],
      [{ title: 'x', assigneeId: '019aa0c0-0000-7000-8000-000000000999' }, { assigneeId: 'unknown' }],
      [{ title: 'x', assigneeId: jan.userId }, { assigneeId: 'unknown' }],
      [{ title: '   ' }, { title: 'too_small' }],
      [{ title: 'x'.repeat(256) }, { title: 'too_big' }],
      [{ title: 'x', description: 'x'.repeat(50_001) }, { description: 'too_big' }],
      [{ title: 'x', labels: Array.from({ length: 21 }, (_, index) => `l${index}`) }, { labels: 'too_big' }],
      [{ title: 'x', labels: ['ok', ' '] }, { 'labels.1': 'too_small' }],
      [{ title: 'x', labels: ['x'.repeat(51)] }, { 'labels.0': 'too_big' }],
      [{ title: 'x', priority: 'urgent' }, { priority: 'invalid_value' }],
      [{ title: 'x', size: 'XXL' }, { size: 'invalid_value' }],
      [{ title: 'x', statusId: f.status('Done').id }, { statusId: 'unrecognized_keys' }],
      [{ title: 'x', version: 3 }, { version: 'unrecognized_keys' }],
    ];
    for (const [body, fields] of cases) {
      const response = await post(body).expect(422);
      expect(response.body, JSON.stringify(body).slice(0, 80)).toEqual({ statusCode: 422, code: 'validation_failed', message: 'Some fields are not valid.', fields });
    }
    expect(await count()).toEqual(before);
  });
  it('answers keys that cannot be found, and wants an origin', async () => {
    await post({ title: 'x' }, f.anna, 'NOPE').expect(404, { statusCode: 404, code: 'project_not_found', message: 'Project not found' });
    for (const key of ['FLT-999', 'flt-1', 'FLT-0', 'FLT-01', 'FLT', 'FLT-99999999999']) await client(f.app, f.anna).get(`/issues/${key}`).expect(404, notFound);
    await rows(sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId} where number = 3`); // nothing in the product deletes yet
    await client(f.app, f.anna).get('/issues/FLT-3').expect(404, notFound);
    const response = await request(f.app.getHttpServer()).post('/api/v1/projects/FLT/issues').set('Cookie', f.anna.cookie).send({ title: 'x' }).expect(403);
    expect(response.body.code).toBe('origin_not_allowed');
  });
});
```

`randomUUID` comes from `node:crypto` and gives a version 4 id. The Member who cannot see a project is tested for every route in Task 8.

- [ ] **Step 2: Run them to see them fail**

Run: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && pnpm --filter @wilco/api add fractional-indexing@4.0.0 --save-exact && pnpm --filter @wilco/api test issue-key write-path; pnpm --filter @wilco/api test:e2e issues-create`
Expected: the package installs, and the tests FAIL: `./issue-key.js`, `../src/issues/` writers and `./support/fleet.js` do not exist. (`finds such writes only under src/issues` fails on its last line until the service exists.)

- [ ] **Step 3: Write the contracts, `parseIssueKey`, the test helper and the controller**

Messages and strings outside `src/issues/` never use the phrases `update issue`, `insert into issue`, `delete from issue` or `truncate issue_event` (say "change"): the scan strips comments, not strings. The controller takes `@CurrentAccess()`, validates the body with `new ZodPipe(createIssueSchema)` and sets the status with `@Res({ passthrough: true })`: 201 when `created`, otherwise 200. It holds no logic. Issue keys in paths are passed to the service as they are: `parseIssueKey` inside the service turns a malformed one into the 404.

- [ ] **Step 4: Implement `create` and `get`**

Every issue answer is built by one private loader that takes the executor (the database or the transaction) and a condition, joins `project`, `issue_type`, `status` and the two people (`"user"` for reporter and assignee), filters `issue.deleted_at is null`, and reads the allowed transitions: the project's `workflow_transition` rows whose `from_status_id` is null or the issue's status and whose target is not the issue's status, ordered by the target's `position`. Timestamps go out as `toISOString()`. The key is the project key, `-` and the number.

`get`: `parseIssueKey`, then the issue whose project key and number match and whose `project_id` is in `visibleProjectIds(db, access.bindings)`, then `allowed(access.ability, 'read', subject('Issue', { id, projectId, projectVisibility }))` with the visibility joined from `project`. Any of the three failing is the 404 of the table.

`create`, in this order:

1. Find the project among the visible ones by key (404), then check `allowed(access.ability, 'create', subject('Issue', { id: input.id ?? 'new', projectId, projectVisibility }))` (403).
2. Open one transaction. Lock the project row: `select id from project where id = $1 for no key update`. Every create in the project now waits for the one before it, which is what makes the number, the rank and the repeat check safe. Then read the caller again (decision 2): no active row is the 403 with nothing written.
3. When `input.id` is set, read `issue` by that id. This lookup does not go through `visibleProjectIds`, on purpose: an id used in any project is a clash, and the 409 says nothing about where. Found: when its `project_id` is this project and a `created` row in `issue_event` for it has `actor_id` equal to the caller, return the loader's issue with `created: false`; otherwise throw the 409. A violation of the primary key on the insert below (`error.code === '23505' && error.constraint === 'issue_pkey'`) is the same 409: it is a create with the same id in another project, which this project's lock does not hold back. Any other error is rethrown: a `23505` on `issue_project_id_number_key` or `issue_project_id_rank_key` means the project was not locked first, a bug that surfaces as a 500 with a log line, so stop and report if a test shows one.
4. Check `typeId` (a row of this project's `issue_type`) and `assigneeId` (a `"user"` with an organisation `role_binding` and `disabled_at` null) and throw `validationFailed` naming each field that fails. Default the type to the project's first `standard` type and the status to its first `todo` status, both by `position`. Drop repeated labels, keeping the first.
5. `update project set next_issue_number = next_issue_number + 1 where id = $1 returning next_issue_number - 1 as number`.
6. The rank is `generateKeyBetween(last, null)` from `fractional-indexing`, where `last` is the project's highest `rank` (`order by rank desc limit 1`; the column's `collate "C"` gives byte order) or `null` for the first issue. If `generateKeyBetween` throws or a rank comes out that does not sort after `last` byte by byte, stop and report: the header's check says it does.
7. Insert the issue (`reporter_id` the caller, `created_via` the caller's `via`, `id` the client's when given), then one `issue_event` row: `kind` `created`, no field, `actor_kind` `user`, `actor_id`, `via`, `credential_kind`, `credential_id` and `request_id` from the caller. The insert names neither `id` nor `occurred_at` nor `recorded_at` (the application role may not name the first and last, and the trigger stamps the times), so every row of one command carries the transaction's `now()`. Return the loader's issue, read with the transaction, and `created: true`.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck && pnpm run format:check`
Expected: all pass. Run `pnpm --filter @wilco/api test:e2e issues-create` five more times: the two tests with requests at the same moment must pass every time. If the 50,001-character description answers 413 instead of 422, the API's body limit is below 64 kB: stop and report.

- [ ] **Step 6: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/package.json`, `apps/api/src/**`, `apps/api/test/**`, `pnpm-lock.yaml`. Suggested message: `feat(api): create and read issues, with their first history row`.

---

### Task 6: Editing an issue, with optimistic concurrency

**Files:**
- Modify: `apps/api/src/issues/issue.service.ts`, `apps/api/src/issues/issues.controller.ts`
- Test: `apps/api/test/issues-update.e2e-spec.ts`

**Interfaces:**
- Consumes: everything Task 5 produces, `updateIssueSchema`, `UpdateIssue`.
- Produces on `IssueService`: `update(access: Access, issueKey: string, input: UpdateIssue): Promise<Issue>`.
- Produces: `PATCH /api/v1/issues/:key` (body `UpdateIssue`, 200 with the `Issue`).

| Situation | Answer | History |
|---|---|---|
| the body does not fit `updateIssueSchema` | 422 `validation_failed` with `fields` | none |
| the key is malformed, unknown, deleted or not visible | 404 `issue_not_found` | none |
| the caller was disabled after the guard let the request in (decision 2) | 403 `forbidden` | none |
| the ability refuses `update` on the tagged row | 403 `forbidden` | none |
| `version` is not the stored one | 409 `version_conflict`, message `This issue has changed since you loaded it.`, `version` the stored one | none |
| `typeId` or `assigneeId` does not fit, as in Task 5 | 422 `validation_failed` with `{ typeId: 'unknown' }` or `{ assigneeId: 'unknown' }` | none |
| nothing sent differs from what is stored | 200, the issue as it is, same version | none |
| some fields differ | 200, `version` one higher, `updated_at` now | one `field_changed` row per changed field, in the order title, description, type, assignee, priority, labels, size |

Each history row (decision 10):

| `field_key` | `old_value`, `new_value` | `old_display`, `new_display` |
|---|---|---|
| `title` | the strings as JSON | the strings |
| `description` | the full texts as JSON | `null` |
| `type` | the type ids as JSON | the type names at this moment |
| `assignee` | the user ids as JSON, SQL `null` for nobody | `null` |
| `priority` | the values as JSON | the values (`high`) |
| `labels` | the arrays as JSON | the labels joined with `, `, `''` for none |
| `size` | the values as JSON, SQL `null` for none | the value, `null` for none |

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/issues-update.e2e-spec.ts
const conflict = (version: number) => ({ statusCode: 409, code: 'version_conflict', message: 'This issue has changed since you loaded it.', version });

describe('editing issues', () => {
  let f: Fleet;
  const patch = (key: string, body: object, who = f.anna) => client(f.app, who).patch(`/issues/${key}`, body);
  const changes = async (issueId: string) => (await eventRows(issueId)).filter((row) => row.kind === 'field_changed');

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f.app.close());
  it('writes one history row per changed field, all under one request', async () => {
    const issue = await createIssue(f, { title: 'Sign-in loop', description: 'Seen on tablets.', labels: ['auth'] });
    const response = await patch('FLT-1', { version: 1, size: 'L', labels: ['auth', ' tablet', 'tablet'], priority: 'high', assigneeId: f.piotr.userId, typeId: f.type('Bug').id, description: 'Seen on tablets after an hour.', title: 'Sign-in loop on tablets' }).expect(200);
    expect(issueSchema.parse(response.body)).toMatchObject({ version: 2, title: 'Sign-in loop on tablets', type: { name: 'Bug' }, assignee: { id: f.piotr.userId }, priority: 'high', labels: ['auth', 'tablet'], size: 'L' });
    const rows = await changes(issue.id);
    expect(rows.map((row) => [row.field_key, row.old_value, row.new_value, row.old_display, row.new_display])).toEqual([
      ['title', 'Sign-in loop', 'Sign-in loop on tablets', 'Sign-in loop', 'Sign-in loop on tablets'],
      ['description', 'Seen on tablets.', 'Seen on tablets after an hour.', null, null],
      ['type', f.type('Task').id, f.type('Bug').id, 'Task', 'Bug'],
      ['assignee', null, f.piotr.userId, null, null],
      ['priority', 'medium', 'high', 'medium', 'high'],
      ['labels', ['auth'], ['auth', 'tablet'], 'auth', 'auth, tablet'],
      ['size', null, 'L', null, 'L'],
    ]);
    expect(new Set(rows.map((row) => row.request_id))).toEqual(new Set([response.headers['x-request-id']]));
    expect(rows.every((row) => row.actor_id === f.anna.userId && row.via === 'web' && row.credential_kind === 'session' && row.occurred_at.getTime() === rows[0]?.occurred_at.getTime())).toBe(true);
  });
  it('writes only what changed, and nothing when nothing did', async () => {
    const issue = await createIssue(f, { title: 'Dark map style', labels: ['map'] });
    const before = (await eventRows()).length;
    const same = await patch(issue.key, { version: 1, title: 'Dark map style', labels: [' map'], size: null, assigneeId: null }).expect(200);
    expect([same.body.version, (await eventRows()).length]).toEqual([1, before]);
    await patch(issue.key, { version: 1, title: 'Dark map style', priority: 'low' }).expect(200);
    expect((await changes(issue.id)).map((row) => row.field_key)).toEqual(['priority']);
    await patch(issue.key, { version: 2, assigneeId: f.anna.userId }).expect(200);
    await patch(issue.key, { version: 3, assigneeId: null, size: 'S', labels: [] }).expect(200);
    expect((await changes(issue.id)).slice(2).map((row) => [row.field_key, row.old_value, row.new_value, row.new_display])).toEqual([
      ['assignee', f.anna.userId, null, null],
      ['labels', ['map'], [], ''],
      ['size', null, 'S', 'S'],
    ]);
  });
  it('lets only one of two edits based on the same version through', async () => {
    const issue = await createIssue(f, { title: 'Crew switcher' });
    const answers = await Promise.all([patch(issue.key, { version: 1, title: 'Crew switcher in the header' }), patch(issue.key, { version: 1, title: 'Crew picker' }, f.piotr)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    const won = answers.find((answer) => answer.status === 200);
    expect(answers.find((answer) => answer.status === 409)?.body).toEqual(conflict(2));
    expect((await changes(issue.id)).map((row) => row.new_value)).toEqual([won?.body.title]);
  });
  it('refuses an edit based on an old version and says which version is current', async () => {
    const issue = await createIssue(f, { title: 'Offline maps' });
    await patch(issue.key, { version: 1, title: 'Offline maps for crews' }).expect(200);
    await patch(issue.key, { version: 2, priority: 'high' }).expect(200);
    const before = await eventRows(issue.id);
    await patch(issue.key, { version: 1, title: 'Offline maps, again' }, f.piotr).expect(409, conflict(3));
    await patch(issue.key, { version: 9, title: 'Offline maps, again' }, f.piotr).expect(409, conflict(3));
    expect(await eventRows(issue.id)).toEqual(before);
    expect((await client(f.app, f.piotr).get(`/issues/${issue.key}`).expect(200)).body).toMatchObject({ version: 3, title: 'Offline maps for crews' });
  });
  it('refuses values that do not fit', async () => {
    const issue = await createIssue(f, { title: 'Keyboard shortcuts' });
    await client(f.app, f.anna).post('/projects', { key: 'OPS', name: 'Operations', template: 'simple' }).expect(201);
    const ops = projectDetailSchema.parse((await client(f.app, f.anna).get('/projects/OPS').expect(200)).body);
    const cases: [body: object, fields: Record<string, string>][] = [
      [{ title: 'x' }, { version: 'invalid_type' }],
      [{ version: 0, title: 'x' }, { version: 'too_small' }],
      [{ version: 1.5, title: 'x' }, { version: 'invalid_type' }],
      [{ version: 1, title: ' ' }, { title: 'too_small' }],
      [{ version: 1, typeId: ops.types[0]?.id }, { typeId: 'unknown' }],
      [{ version: 1, assigneeId: '019aa0c0-0000-7000-8000-000000000999' }, { assigneeId: 'unknown' }],
      [{ version: 1, statusId: f.status('Done').id }, { statusId: 'unrecognized_keys' }],
      [{ version: 1, id: issue.id }, { id: 'unrecognized_keys' }],
      [{ version: 1, labels: ['a', 'x'.repeat(51)] }, { 'labels.1': 'too_big' }],
    ];
    for (const [body, fields] of cases) {
      expect((await patch(issue.key, body).expect(422)).body, JSON.stringify(body)).toEqual({ statusCode: 422, code: 'validation_failed', message: 'Some fields are not valid.', fields });
    }
    expect(await changes(issue.id)).toEqual([]);
    await patch('FLT-999', { version: 1, title: 'x' }).expect(404, { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' });
  });
});
```

`old_value` and `new_value` come back from `pg` already parsed from JSON, which is why the listing compares strings and arrays.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e issues-update`
Expected: FAIL. `PATCH /api/v1/issues/FLT-1` answers 404 `not_found`.

- [ ] **Step 3: Implement `update` and the route**

In one transaction: `parseIssueKey`, then the issue among the visible projects, locked with `for no key update of issue` (only the issue row, not the joined project). Then, in the order of the table: the caller read again (decision 2), `allowed(access.ability, 'update', subject('Issue', { id, projectId, projectVisibility }))`, the version, the `typeId` and `assigneeId` checks. Compare each sent field with the stored value: trim and de-duplicate labels the way `create` does before comparing, compare arrays element by element, and treat an absent field as unchanged. Build the history rows in the fixed order with the values of the second table, `JSON.stringify` for every value and SQL `null` where there is none. When there is no row, answer the loader's issue without writing. Otherwise update the changed columns with `version = version + 1` and `updated_at = now()`, insert the rows (caller columns as in Task 5), and answer the loader's issue read with the transaction. The controller validates with `new ZodPipe(updateIssueSchema)` and holds no logic.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck && pnpm run format:check`
Expected: all pass. Run `pnpm --filter @wilco/api test:e2e issues-update` five more times: the two-edits test must pass every time.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/issues/**`, `apps/api/test/**`. Suggested message: `feat(api): edit issues with a version check and one history row per field`.

---

### Task 7: Moving an issue through the workflow, with resolutions

**Files:**
- Modify: `apps/api/src/issues/issue.service.ts`, `apps/api/src/issues/issues.controller.ts`
- Test: `apps/api/test/issues-transition.e2e-spec.ts`

**Interfaces:**
- Consumes: everything Task 5 produces, `transitionIssueSchema`, `TransitionIssue`, the version check and the lock of Task 6.
- Produces on `IssueService`: `transition(access: Access, issueKey: string, input: TransitionIssue): Promise<Issue>`.
- Produces: `POST /api/v1/issues/:key/transition` (body `TransitionIssue`, 200 with the `Issue`).

The checks run in this order (decision 11), and each refusal writes nothing:

| Situation | Answer |
|---|---|
| the body does not fit `transitionIssueSchema` | 422 `validation_failed` with `fields` |
| the key is malformed, unknown, deleted or not visible | 404 `issue_not_found` |
| the caller was disabled after the guard let the request in (decision 2) | 403 `forbidden` |
| the ability refuses `transition` on the tagged row | 403 `forbidden` |
| `version` is not the stored one | 409 `version_conflict` with `version`, as in Task 6 |
| `toStatusId` is the current status | 409 `same_status`, message `The issue is already in this status.` |
| no `workflow_transition` of this project leads there from the current status or from any (a status of another project, or no status, included) | 422 `transition_not_allowed`, message `This move is not allowed by the workflow.` |
| the target has resolutions and none is sent | 422 `resolution_required`, message `This status needs a resolution.` |
| the resolution sent is not on the target's list, or the target has no list | 422 `resolution_invalid`, message `This resolution is not offered by this status.` |

A move sets `status_id`, sets `resolution` to the one sent when the target has a list and to `null` otherwise, sets `resolved_at` to `now()` when the issue enters the done category, to `null` when the target is not in it, and leaves it alone between two done statuses, and adds one to `version`. It writes a `transitioned` row with `field_key` `status`, the two status ids as values, the two status names as displays and `meta` `{ note }` when a note was sent (`{}` otherwise), and, when the resolution changed, a `field_changed` row with `field_key` `resolution`, the two resolutions as values and displays (SQL `null` and `null` where there is none), under the same request.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/issues-transition.e2e-spec.ts
const failure = (statusCode: number, code: string, message: string) => ({ statusCode, code, message });
const invalidResolution = failure(422, 'resolution_invalid', 'This resolution is not offered by this status.');
const notAllowed = failure(422, 'transition_not_allowed', 'This move is not allowed by the workflow.');

describe('moving issues', () => {
  let f: Fleet;
  const move = (key: string, body: object, who = f.anna) => client(f.app, who).post(`/issues/${key}/transition`, body);
  const to = (name: string) => f.status(name).id;
  const moved = async (key: string, body: object) => issueSchema.parse((await move(key, body).expect(200)).body);

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f.app.close());
  it('moves to a status, with a note, and writes it to history', async () => {
    const issue = await createIssue(f, { title: 'Sync stalls when the clock changes' });
    const response = await move(issue.key, { version: 1, toStatusId: to('In progress'), note: '  Starting with the tablet build. ' }).expect(200);
    const started = issueSchema.parse(response.body);
    expect(started).toMatchObject({ version: 2, status: { name: 'In progress' }, resolution: null, resolvedAt: null });
    expect(started.transitions.map((transition) => transition.name)).toEqual(['To do', 'Reopened', 'Code review', 'Ready for QA', 'In QA', 'Done', 'Closed']);
    const [, row, ...more] = await eventRows(issue.id);
    expect(more).toEqual([]);
    expect(row).toMatchObject({ kind: 'transitioned', field_key: 'status', old_value: to('To do'), new_value: to('In progress'), old_display: 'To do', new_display: 'In progress', meta: { note: 'Starting with the tablet build.' }, actor_id: f.anna.userId, via: 'web', credential_kind: 'session', request_id: response.headers['x-request-id'] });
  });
  it('asks for a resolution from the list when the status has one', async () => {
    const issue = await createIssue(f, { title: 'Duplicate push after reconnect' });
    await move(issue.key, { version: 1, toStatusId: to('Closed') }).expect(422, failure(422, 'resolution_required', 'This status needs a resolution.'));
    await move(issue.key, { version: 1, toStatusId: to('Closed'), resolution: 'Fixed' }).expect(422, invalidResolution);
    await move(issue.key, { version: 1, toStatusId: to('Done'), resolution: 'Duplicate' }).expect(422, invalidResolution);
    expect(await eventRows(issue.id)).toHaveLength(1);
    const closed = await moved(issue.key, { version: 1, toStatusId: to('Closed'), resolution: "Won't do" });
    expect(closed).toMatchObject({ version: 2, status: { name: 'Closed' }, resolution: "Won't do" });
    expect(closed.resolvedAt).not.toBeNull();
    const rows = (await eventRows(issue.id)).slice(1);
    expect(rows.map((row) => [row.kind, row.field_key, row.old_value, row.new_value, row.old_display, row.new_display, row.meta])).toEqual([
      ['transitioned', 'status', to('To do'), to('Closed'), 'To do', 'Closed', {}],
      ['field_changed', 'resolution', null, "Won't do", null, "Won't do", {}],
    ]);
    expect(rows[0]?.request_id).toBe(rows[1]?.request_id);
  });
  it('keeps the resolved time between two done statuses and clears the resolution where there is no list', async () => {
    const issue = await createIssue(f, { title: 'Map tiles blank after a locale switch' });
    const closed = await moved(issue.key, { version: 1, toStatusId: to('Closed'), resolution: 'Duplicate' });
    const done = await moved(issue.key, { version: 2, toStatusId: to('Done') });
    expect([done.resolution, done.resolvedAt]).toEqual([null, closed.resolvedAt]);
    expect((await eventRows(issue.id)).slice(-2).map((row) => [row.field_key, row.old_value, row.new_value])).toEqual([['status', to('Closed'), to('Done')], ['resolution', 'Duplicate', null]]);
  });
  it('clears the resolved time when the issue is reopened', async () => {
    const issue = await createIssue(f, { title: 'Wrong time zone in the weekly summary' });
    await moved(issue.key, { version: 1, toStatusId: to('Closed'), resolution: 'No repro' });
    const reopened = await moved(issue.key, { version: 2, toStatusId: to('Reopened') });
    expect([reopened.status.name, reopened.resolution, reopened.resolvedAt]).toEqual(['Reopened', null, null]);
    expect((await eventRows(issue.id)).map((row) => row.field_key)).toEqual([null, 'status', 'resolution', 'status', 'resolution']);
  });
  it('refuses a move to the status it is in, and one based on an old version', async () => {
    const issue = await createIssue(f, { title: 'Export the change history' });
    await move(issue.key, { version: 1, toStatusId: to('To do') }).expect(409, failure(409, 'same_status', 'The issue is already in this status.'));
    await moved(issue.key, { version: 1, toStatusId: to('In QA') });
    await move(issue.key, { version: 1, toStatusId: to('Done') }).expect(409, { ...failure(409, 'version_conflict', 'This issue has changed since you loaded it.'), version: 2 });
    expect(await eventRows(issue.id)).toHaveLength(2);
  });
  it('lets only one of two moves from the same version through', async () => {
    const issue = await createIssue(f, { title: 'Per-crew sync schedule' });
    const answers = await Promise.all([move(issue.key, { version: 1, toStatusId: to('In progress') }), move(issue.key, { version: 1, toStatusId: to('Code review') }, f.piotr)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect((await eventRows(issue.id)).filter((row) => row.kind === 'transitioned')).toHaveLength(1);
  });
  it('follows the workflow once a project narrows it', async () => {
    await client(f.app, f.anna).post('/projects', { key: 'OPS', name: 'Operations', template: 'simple' }).expect(201);
    const ops = projectDetailSchema.parse((await client(f.app, f.anna).get('/projects/OPS').expect(200)).body);
    const id = (name: string) => ops.statuses.find((status) => status.name === name)?.id ?? '';
    // Nothing in the product edits a workflow before milestone 7, so the test does it as the migration role.
    await rows(sql`delete from workflow_transition where project_id = ${ops.id} and to_status_id = ${id('Done')}`);
    await rows(sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${ops.id}, ${id('In progress')}, ${id('Done')}, 'Finish')`);
    const issue = issueSchema.parse((await client(f.app, f.anna).post('/projects/OPS/issues', { title: 'Rotate the keys' }).expect(201)).body);
    expect(issue.transitions.map((transition) => transition.name)).toEqual(['In progress']);
    for (const toStatusId of [id('Done'), to('Done'), '019aa0c0-0000-7000-8000-000000000999']) await move(issue.key, { version: 1, toStatusId }).expect(422, notAllowed);
    const started = await moved(issue.key, { version: 1, toStatusId: id('In progress') });
    expect(started.transitions.map((transition) => transition.name)).toEqual(['To do', 'Finish']);
    await moved(issue.key, { version: 2, toStatusId: id('Done') });
  });
  it('refuses bodies that do not fit', async () => {
    const issue = await createIssue(f, { title: 'Empty state for a new project' });
    const cases: [body: object, fields: Record<string, string>][] = [
      [{ toStatusId: to('Done') }, { version: 'invalid_type' }],
      [{ version: 1, toStatusId: 'done' }, { toStatusId: 'invalid_format' }],
      [{ version: 1, toStatusId: to('Done'), note: ' ' }, { note: 'too_small' }],
      [{ version: 1, toStatusId: to('Done'), note: 'x'.repeat(2001) }, { note: 'too_big' }],
      [{ version: 1, toStatusId: to('Closed'), resolution: '' }, { resolution: 'too_small' }],
      [{ version: 1, toStatusId: to('Done'), statusId: to('Done') }, { statusId: 'unrecognized_keys' }],
    ];
    for (const [body, fields] of cases) expect((await move(issue.key, body).expect(422)).body.fields, JSON.stringify(body).slice(0, 80)).toEqual(fields);
    expect(await eventRows(issue.id)).toHaveLength(1);
  });
  // Last, so that it checks every issue the tests above moved.
  it('leaves every issue with a resolved time exactly when it is done, and a resolution only from its status', async () => {
    const issue = await createIssue(f, { title: 'Walk the whole workflow' });
    let version = 1;
    for (const name of ['In progress', 'Closed', 'Reopened', 'Done', 'Closed', 'Done', 'To do', 'Closed', 'In QA', 'Done']) {
      const status = f.status(name);
      const resolution = status.resolutions.at(-1);
      version = (await moved(issue.key, { version, toStatusId: status.id, ...(resolution === undefined ? {} : { resolution }) })).version;
    }
    expect(version).toBe(11);
    const broken = await rows(sql`
      select i.number from issue i join status s on s.id = i.status_id
      where (s.category = 'done') <> (i.resolved_at is not null)
         or (i.resolution is not null and not i.resolution = any (s.resolutions))
         or (cardinality(s.resolutions) > 0 and i.resolution is null)`);
    expect(broken).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e issues-transition`
Expected: FAIL. `POST /api/v1/issues/FLT-1/transition` answers 404 `not_found`.

- [ ] **Step 3: Implement `transition` and the route**

One transaction, the lock, the caller read again and the first three checks as in `update`, the ability asked with `allowed(access.ability, 'transition', subject('Issue', { ... }))`. The target is found in one query that answers both "is it this project's status" and "may the issue go there": the `status` row with that id and the issue's `project_id` for which a `workflow_transition` of the same project has it as `to_status_id` and a `from_status_id` that is null or the current status. Then the resolution rules, the update and the history rows as described above the listing. The controller validates with `new ZodPipe(transitionIssueSchema)`, answers 200 (`@HttpCode(200)`; Nest's default for `POST` is 201), and holds no logic.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck && pnpm run format:check`
Expected: all pass. Run `pnpm --filter @wilco/api test:e2e issues-transition` five more times: the two-moves test must pass every time.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/issues/**`, `apps/api/test/**`. Suggested message: `feat(api): move issues through the workflow, with resolutions and notes`.

---

### Task 8: Reading: the issue list, the history, and what a Member cannot see

**Files:**
- Modify: `apps/api/src/issues/issue.service.ts`, `apps/api/src/issues/issues.controller.ts`
- Test: `apps/api/test/issues-read.e2e-spec.ts`

**Interfaces:**
- Consumes: everything Tasks 5 to 7 produce, `Access`, `allowed`, `Person`, `client`, `issueListSchema`, `IssueList`, `historyPageSchema`, `HistoryPage`, `HistoryChange`, `Caller`, `CallerBinding`, `defineAbilityFor`, `ProjectSubject`, `ProjectService`, `uuidv7`.
- Produces on `IssueService`:

```ts
list(access: Access, projectKey: string, cursor: string | undefined, limit: number): Promise<IssueList>;
history(access: Access, issueKey: string, cursor: string | undefined): Promise<HistoryPage>;
```
- Produces: `GET /api/v1/projects/:key/issues?cursor=&limit=` (200, `IssueList`) and `GET /api/v1/issues/:key/history?cursor=` (200, `HistoryPage`). The query is validated with classic zod through `ZodPipe` (`limit`: `z.coerce.number().int().min(1).max(100).default(50)`, `cursor`: `z.string().optional()`), so a bad value answers 400 `invalid_request`.

Rules for the two pages (decision 13):

- **List.** The project is found as `getSchema` finds it (404 `project_not_found`, also when the ability refuses `read` on the tagged project). Items are the project's issues with `deleted_at` null, ordered by `(resolved_at is not null, rank)`: open ones first, each group by rank. The cursor is `base64url(JSON.stringify([done, rank]))` of the last item sent, and the next page continues with `((resolved_at is not null), rank) > ($done, $rank)`. The query asks for `limit + 1` rows: `nextCursor` is set only when that extra row came back.
- **History.** The issue is found as `get` finds it (404 `issue_not_found`). An entry is all rows of one command: they share `request_id` and, being written in one transaction, the same `occurred_at` (the transaction's `now()`). Entries are the groups `(request_id, occurred_at)` ordered by `occurred_at desc, max(id) desc`, 50 per page, and the cursor is `base64url(JSON.stringify([occurredAt, lastId]))` of the last entry sent, where `occurredAt` is `to_char(occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')` (UTC ISO-8601 with all six digits of microseconds, made by PostgreSQL) and `lastId` is `max(id)::text`. The next page keeps the groups with `(occurred_at, max(id)) < ($occurredAt::timestamptz, $lastId::bigint)`. The time never passes through a JavaScript `Date`, which would cut it to milliseconds and skip entries. A change's rows are ordered by `id`.
- Cursors are checked strictly before any query uses them, and any failure answers 400 `invalid_cursor`, message `The cursor is not valid.`, never a database error. A list cursor must be base64url of a JSON array `[done, rank]` with a boolean and a non-empty string. A history cursor must be base64url of a JSON array `[occurredAt, lastId]` where `occurredAt` matches `^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$`, `Date.parse` takes it, and `new Date(occurredAt).toISOString().slice(0, 19)` equals `occurredAt.slice(0, 19)` (which refuses 30 February and 24:00, which `Date` would roll over but PostgreSQL refuses), and `lastId` matches `^[1-9][0-9]{0,18}$` and is at most `9223372036854775807` as a `BigInt`. A bad `limit` stays 400 `invalid_request` (the query pipe).

A history change maps a row like this: `kind` and `field` from `kind` and `field_key`; `oldId` and `newId` are the stored values for the fields `status`, `type` and `assignee` and `null` for every other field; `oldDisplay` and `newDisplay` are the stored displays, except for `assignee`, where they are the current names of those people (`null` for nobody); `note` is `meta.note` when it is a string and absent otherwise. `actor` is the person's current `{ id, name, image }`, or `null` when `actor_id` is null. People are looked up when history is read, never stored.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/issues-read.e2e-spec.ts
const projectMissing = { statusCode: 404, code: 'project_not_found', message: 'Project not found' };
const issueMissing = { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' };
const forbidden = { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' };

describe('reading issues and their history', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const list = async (query = '') => issueListSchema.parse((await as(f.anna).get(`/projects/FLT/issues${query}`).expect(200)).body);
  const history = async (key: string, query = '') => historyPageSchema.parse((await as(f.anna).get(`/issues/${key}/history${query}`).expect(200)).body);
  const written = async () => ({ events: (await eventRows()).length, issues: await rows(sql`select number, version, title, status_id from issue order by number`) });
  const answer = (run: () => Promise<unknown>) => run().then(() => 'answered', (error: HttpException) => error.getResponse());

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f.app.close());
  it('lists open issues first, each group by rank, a page at a time', async () => {
    for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) await createIssue(f, { title });
    for (const key of ['FLT-2', 'FLT-4']) await as(f.anna).post(`/issues/${key}/transition`, { version: 1, toStatusId: f.status('Done').id }).expect(200);
    await as(f.anna).patch('/issues/FLT-3', { version: 1, assigneeId: f.piotr.userId, size: 'S' }).expect(200);
    const all = await list();
    expect([all.items.map((item) => item.key), all.nextCursor]).toEqual([['FLT-1', 'FLT-3', 'FLT-5', 'FLT-2', 'FLT-4'], null]);
    expect(all.items[1]).toEqual({ id: expect.any(String), key: 'FLT-3', title: 'Three', type: f.type('Task'), status: f.status('To do'), assignee: { id: f.piotr.userId, name: 'Piotr', image: null }, priority: 'medium', size: 'S', updatedAt: expect.any(String) });
    const pages: string[][] = [];
    for (let cursor: string | null = ''; cursor !== null; ) {
      const page = await list(`?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      pages.push(page.items.map((item) => item.key));
      cursor = page.nextCursor;
    }
    expect(pages).toEqual([['FLT-1', 'FLT-3'], ['FLT-5', 'FLT-2'], ['FLT-4']]);
  });
  it('refuses a limit or a cursor it cannot use', async () => {
    const cursor = (value: unknown) => `?cursor=${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
    const invalidCursor = { statusCode: 400, code: 'invalid_cursor', message: 'The cursor is not valid.' };
    for (const query of ['?limit=0', '?limit=101', '?limit=ten']) {
      expect((await as(f.anna).get(`/projects/FLT/issues${query}`).expect(400)).body.code, query).toBe('invalid_request');
    }
    for (const query of ['?cursor=nonsense', cursor([1]), cursor(['a0', false]), cursor([false, ''])]) await as(f.anna).get(`/projects/FLT/issues${query}`).expect(400, invalidCursor);
    const historyCursors = ['?cursor=nonsense', cursor(['x', '1']), cursor(['2026-11-20T10:00:00.000000Z', 'abc']), cursor(['2026-02-30T10:00:00.000000Z', '1']), cursor(['2026-11-20 10:00:00+00', '1']), cursor(['2026-11-20T10:00:00.000000Z', '99999999999999999999'])];
    for (const query of historyCursors) await as(f.anna).get(`/issues/FLT-1/history${query}`).expect(400, invalidCursor);
  });
  it('gives history newest first, one entry per save', async () => {
    const issue = await createIssue(f, { title: 'Sign-in loop' });
    const edit = await as(f.anna).patch(`/issues/${issue.key}`, { version: 1, title: 'Sign-in loop on tablets', priority: 'high' }).expect(200);
    const move = await as(f.piotr).post(`/issues/${issue.key}/transition`, { version: 2, toStatusId: f.status('Closed').id, resolution: 'Duplicate', note: 'Same as the token expiry issue.' }).expect(200);
    const [created] = await eventRows(issue.id);
    const anna = { id: f.anna.userId, name: 'Anna K.', image: null };
    const none = { oldId: null, newId: null };
    expect(await history(issue.key)).toEqual({
      nextCursor: null,
      items: [
        { requestId: move.headers['x-request-id'], occurredAt: expect.any(String), actor: { id: f.piotr.userId, name: 'Piotr', image: null }, via: 'web', changes: [
          { kind: 'transitioned', field: 'status', oldId: f.status('To do').id, newId: f.status('Closed').id, oldDisplay: 'To do', newDisplay: 'Closed', note: 'Same as the token expiry issue.' },
          { kind: 'field_changed', field: 'resolution', ...none, oldDisplay: null, newDisplay: 'Duplicate' },
        ] },
        { requestId: edit.headers['x-request-id'], occurredAt: expect.any(String), actor: anna, via: 'web', changes: [
          { kind: 'field_changed', field: 'title', ...none, oldDisplay: 'Sign-in loop', newDisplay: 'Sign-in loop on tablets' },
          { kind: 'field_changed', field: 'priority', ...none, oldDisplay: 'medium', newDisplay: 'high' },
        ] },
        { requestId: created?.request_id, occurredAt: created?.occurred_at.toISOString(), actor: anna, via: 'web', changes: [{ kind: 'created', field: null, ...none, oldDisplay: null, newDisplay: null }] },
      ],
    });
  });
  it('pages history in whole entries, newest first, without losing one', async () => {
    const issue = await createIssue(f, { title: 'Edit 0' });
    for (let version = 1; version <= 60; version++) await as(f.anna).patch(`/issues/${issue.key}`, { version, title: `Edit ${version}` }).expect(200);
    const first = await history(issue.key);
    const second = await history(issue.key, `?cursor=${first.nextCursor}`);
    expect([first.items.length, second.items.length, second.nextCursor]).toEqual([50, 11, null]);
    const titles = [...first.items, ...second.items].map((entry) => entry.changes[0]?.newDisplay ?? 'created');
    expect(titles).toEqual([...Array.from({ length: 60 }, (_, index) => `Edit ${60 - index}`), 'created']);
  });
  it('looks people up when it is read and keeps status and type names as they were written', async () => {
    const issue = await createIssue(f, { title: 'Renamed later' });
    await as(f.anna).patch(`/issues/${issue.key}`, { version: 1, assigneeId: f.piotr.userId, typeId: f.type('Bug').id }).expect(200);
    await as(f.anna).post(`/issues/${issue.key}/transition`, { version: 2, toStatusId: f.status('In progress').id }).expect(200);
    // Renaming arrives with milestones 6 and 7, so the test renames as the migration role.
    await rows(sql`update "user" set name = 'Piotr N.' where id = ${f.piotr.userId}`);
    await rows(sql`update status set name = 'Doing' where id = ${f.status('In progress').id}`);
    await rows(sql`update issue_type set name = 'Defect' where id = ${f.type('Bug').id}`);
    const [moved, edited] = (await history(issue.key)).items;
    expect(moved?.changes[0]).toMatchObject({ newId: f.status('In progress').id, newDisplay: 'In progress' });
    expect(edited?.changes).toEqual([
      { kind: 'field_changed', field: 'type', oldId: f.type('Task').id, newId: f.type('Bug').id, oldDisplay: 'Task', newDisplay: 'Bug' },
      { kind: 'field_changed', field: 'assignee', oldId: null, newId: f.piotr.userId, oldDisplay: null, newDisplay: 'Piotr N.' },
    ]);
    expect(JSON.stringify(await eventRows())).not.toMatch(/Anna|Piotr|example\.com/);
  });
  it('answers a Member exactly as it answers for a project that does not exist', async () => {
    await rows(sql`update project set visibility = 'private' where key = 'FLT'`); // nothing in the product does this before milestone 6
    const before = await written();
    const same = async (method: 'get' | 'post' | 'patch', hidden: string, missing: string, body?: object) => {
      const call = (path: string) => (method === 'get' ? as(f.piotr).get(path) : as(f.piotr)[method](path, body));
      const [shown, absent] = [await call(hidden), await call(missing)];
      expect([shown.status, shown.body], hidden).toEqual([absent.status, absent.body]);
      return shown.body;
    };
    expect(await same('get', '/projects/FLT/issues', '/projects/NOPE/issues')).toEqual(projectMissing);
    expect(await same('post', '/projects/FLT/issues', '/projects/NOPE/issues', { title: 'Sneak in' })).toEqual(projectMissing);
    for (const [method, path, body] of [['get', '', undefined], ['get', '/history', undefined], ['patch', '', { version: 1, title: 'Sneak' }], ['post', '/transition', { version: 1, toStatusId: f.status('In QA').id }]] as const) {
      expect(await same(method, `/issues/FLT-1${path}`, `/issues/FLT-999999${path}`, body)).toEqual(issueMissing);
    }
    expect(await written()).toEqual(before);
    await as(f.anna).get('/issues/FLT-1').expect(200); // an Owner still sees it
  });
  it('checks the ability on the row, not only what the caller can see', async () => {
    // FLT is still private. Visible through an Owner's binding, refused by a Member's ability: two halves that never meet in a real request, so the service is called directly.
    const service = f.app.get(IssueService);
    const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const caller: Caller = { userId: f.piotr.userId, credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' }, via: 'web', ip: null, userAgent: null, requestId: await uuidv7() };
    const access: Access = { caller, ability: defineAbilityFor(caller, [{ scopeType: 'organisation', scopeId: org, role: 'Member' }]), bindings: [{ scopeType: 'organisation', scopeId: org, role: 'Owner' }] };
    const { version } = await one(sql<{ version: number }>`select version from issue where number = 1`);
    const before = await written();
    expect(await answer(() => service.get(access, 'FLT-1'))).toEqual(issueMissing);
    expect(await answer(() => service.history(access, 'FLT-1', undefined))).toEqual(issueMissing);
    expect(await answer(() => service.list(access, 'FLT', undefined, 50))).toEqual(projectMissing);
    expect(await answer(() => service.create(access, 'FLT', { title: 'Sneak in' }))).toEqual(forbidden);
    expect(await answer(() => service.update(access, 'FLT-1', { version, title: 'Sneak' }))).toEqual(forbidden);
    expect(await answer(() => service.transition(access, 'FLT-1', { version, toStatusId: f.status('In QA').id }))).toEqual(forbidden);
    expect(await written()).toEqual(before);
  });
  it('refuses every command of a caller disabled after the guard let the request in', async () => {
    // An Owner's ability and bindings, so that the only reason left to refuse is the disabled row the command reads again (decision 2).
    const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const owner: CallerBinding[] = [{ scopeType: 'organisation', scopeId: org, role: 'Owner' }];
    const caller: Caller = { userId: f.piotr.userId, credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' }, via: 'web', ip: null, userAgent: null, requestId: await uuidv7() };
    const access: Access = { caller, ability: defineAbilityFor(caller, owner), bindings: owner };
    const service = f.app.get(IssueService);
    const { version } = await one(sql<{ version: number }>`select version from issue where number = 1`);
    await rows(sql`update "user" set disabled_at = now() where id = ${f.piotr.userId}`);
    try {
      const before = await written();
      expect(await answer(() => f.app.get(ProjectService).create(access, { key: 'LATE', name: 'Late', template: 'simple' }))).toEqual(forbidden);
      expect(await answer(() => service.create(access, 'FLT', { title: 'Too late' }))).toEqual(forbidden);
      expect(await answer(() => service.update(access, 'FLT-1', { version, title: 'Too late' }))).toEqual(forbidden);
      expect(await answer(() => service.transition(access, 'FLT-1', { version, toStatusId: f.status('In QA').id }))).toEqual(forbidden);
      expect(await written()).toEqual(before);
      expect(await rows(sql`select 1 from project where key = 'LATE'`)).toEqual([]);
    } finally {
      await rows(sql`update "user" set disabled_at = null where id = ${f.piotr.userId}`);
    }
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e issues-read`
Expected: FAIL. `GET /api/v1/projects/FLT/issues` answers 404 `not_found`, and `service.list` is not a function.

- [ ] **Step 3: Implement `list`, `history` and the two routes**

As the rules above say. The list item is the loader's issue without the fields the contract leaves out: read only the columns and joins it needs, not the transitions. The history reads the page of groups first and then the rows of those groups in one query each, and the people in one more (`where id in (...)`). The two cursors are encoded and decoded by two small functions next to the service; decoding runs the checks of the rules above (classic zod for the shape, the regular expressions and the round trip for the contents) inside a `try`, and any failure, `JSON.parse` included, becomes the 400.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api lint && pnpm --filter @wilco/api typecheck && pnpm run format:check`
Expected: all pass, the earlier issue files included.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/issues/**`, `apps/api/test/**`. Suggested message: `feat(api): read the issue list and the issue history a page at a time`.

---

### Task 9: Web: the API client, new ids, `can`, the toast, and the shared parts and classes

**Files:**
- Create: `apps/web/src/app/api/api-client.ts`, `apps/web/src/app/api/new-id.ts`, `apps/web/src/app/api/testing.ts`, `apps/web/src/app/parts/toast.service.ts`, `apps/web/src/app/parts/toasts.ts`, `apps/web/src/app/parts/issue-key.ts`, `apps/web/src/app/parts/status-glyph.ts`, `status-glyph.html`, `apps/web/src/app/parts/type-icon.ts`, `type-icon.html`, `apps/web/src/app/parts/priority-glyph.ts`, `priority-glyph.html`, `apps/web/src/app/parts/size-chip.ts`
- Modify: `apps/web/src/app/session/session.store.ts`, `apps/web/src/app/session/testing.ts`, `apps/web/src/app/app.ts`, `apps/web/src/app/app.html`, `apps/web/src/styles.css`, `apps/web/src/app/shell/user-menu.ts`, `user-menu.html`, `apps/web/src/app/shell/top-bar.ts`, `top-bar.html` (the `@error` button), `apps/web/src/app/sign-in/sign-in-page.ts`, `sign-in-page.html`, `apps/web/eslint.config.js`
- Test: `apps/web/src/app/api/api-client.spec.ts`, `apps/web/src/app/api/new-id.spec.ts`, `apps/web/src/app/session/session.store.spec.ts` (added to), `apps/web/src/app/sign-in/sign-in-page.spec.ts` (two lines), `apps/web/src/app/parts/toasts.spec.ts`, `apps/web/src/app/parts/parts.spec.ts`

**Interfaces:**
- Consumes: `apiErrorSchema`, `ApiError`, `createIssueSchema`, `projectSchema`, `projectListSchema`, `issueSchema`, `Priority`, `Size`, `Me` from `@wilco/contracts`; `SessionStore`, `ANNA`, the tokens.
- Object shapes are `interface`s, not `type` aliases: the repository's lint (`@typescript-eslint/consistent-type-definitions` from the stylistic set) refuses `type X = { ... }`. Unions stay `type`.
- Produces in `api/api-client.ts`:

```ts
export interface Parser<T> { safeParse(value: unknown): { success: true; data: T } | { success: false } }
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: ApiError };
@Injectable({ providedIn: 'root' }) export class ApiClient {
  get<T>(path: string, parser: Parser<T>): Promise<ApiResult<T>>;
  post<T>(path: string, body: object, parser: Parser<T>): Promise<ApiResult<T>>;
  patch<T>(path: string, body: object, parser: Parser<T>): Promise<ApiResult<T>>;
}
```
  `path` is relative to `/api/v1` and carries its own query string. It never throws. A 2xx body that parses is `ok`. Otherwise `error` is the body when `apiErrorSchema` takes it, and else one of three bodies of its own: `{ statusCode: 0, code: 'offline', message: 'The server could not be reached.' }` when `fetch` rejects or times out (10 seconds), `{ statusCode: status, code: 'bad_response', message: 'Something went wrong.' }` for a 2xx body that does not parse, `{ statusCode: status, code: 'unknown', message: 'Something went wrong.' }` for any other answer. A 401 also calls `SessionStore.refresh()` and then `router.navigateByUrl('/sign-in')`. A 403 whose `code` is `forbidden` also calls `SessionStore.refresh()`, without navigating, so that a role changed since the page loaded shows (decision 17).
- Produces in `api/new-id.ts`: `newId(now?: number, fill?: (bytes: Uint8Array<ArrayBuffer>) => void): string`, a UUIDv7, by default from `Date.now()` and `crypto.getRandomValues`.
- Produces in `api/testing.ts`, for specs only: `type Reply = { status: number; body?: unknown } | 'offline'`, `interface Call { method: string; path: string; body: unknown }` and `fakeServer(routes: Record<string, Reply | readonly Reply[]>): { fetch: typeof fetch; calls: Call[] }`. A key is `METHOD /path` as `ApiClient` gets it (query included); a list answers in turn and then repeats its last reply; `'offline'` rejects with a `TypeError`; an unknown route answers 404 `not_found`; a string body is sent as it is and anything else as JSON. A spec installs it with `vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch)` and restores with `vi.restoreAllMocks()`: the file itself does not use `vi`, because the app's type check reads it.
- Produces on `SessionStore`: `can(action: string, subject: string): boolean`, true when a rule of `rules()` that is not inverted lists the action and the subject (a string or an array). Conditions are ignored (decision 18), so it only ever hides controls. `load()` waits for the latest refresh: the store keeps `private latest: Promise<void>`, which every `refresh()` sets, and `load()` is `this.first ??= this.refresh(); await this.first; while (this.status() === 'loading') await this.latest;`. Today a refresh started while the first `/me` is on its way makes `seq` drop the first answer, and `load()` resolves with `loading`, which `signedIn` turns into a redirect to `/sign-in`.
- Produces in `session/testing.ts`: `ANNA.rules` gains `{ action: ['read', 'create'], subject: 'Project' }` and `{ action: ['read', 'create', 'update', 'transition'], subject: 'Issue' }`, and `PIOTR: Me`, the Member: user `{ id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', email: 'piotr@example.com', image: null, avatar: null }`, role `Member`, rules `[{ action: 'read', subject: 'Organisation' }, { action: 'read', subject: 'User' }, { action: 'read', subject: 'Project', conditions: { visibility: 'organisation' } }, { action: ['read', 'create', 'update', 'transition'], subject: 'Issue', conditions: { projectVisibility: 'organisation' } }]`.
- Produces `ToastService` (root-provided): `readonly message: Signal<string | null>`, `show(message: string): void` (replaces what is shown), `dismiss(): void`. `Toasts` (selector `app-toasts`, in `app.html` after `<main>`) shows the message in an element with `role="alert"` with a button "Dismiss", until dismissed or replaced (decision 21).
- Produces the parts, standalone components without logic of their own:

| Part | Selector and inputs | What it renders |
|---|---|---|
| `IssueKey` | `app-issue-key`, `key: string` (required) | `<span class="mono">` holding the project part with the hyphen in `var(--text2)` and the number in `<b>` (weight 600, `var(--text)`), no whitespace between them |
| `StatusGlyph` | `app-status-glyph`, `color: string` (required, a palette token name) | the 14 px `<svg aria-hidden="true">` of that token, with `data-glyph` the token drawn; any token outside the eight draws `st-todo` |
| `TypeIcon` | `app-type-icon`, `icon: string`, `name: string` (both required) | the 14 px `<svg role="img">` with `aria-label` the type's name and `data-icon` the icon drawn; an icon outside `task`, `bug`, `epic` draws `task` |
| `PriorityGlyph` | `app-priority-glyph`, `priority: Priority` (required), `always: boolean` (default false) | for `highest` and `high` an `<svg role="img">` labelled `Highest priority` or `High priority`, and nothing for the other three; with `always`, all five, `aria-hidden`, because the Details rail writes the name next to it. `data-glyph` is the priority |
| `SizeChip` | `app-size-chip`, `size: Size` (required) | `<span role="img" aria-label="Size M">M</span>`: mono, 600, `var(--text2)`, at least 20 px wide and 20 px high, radius 6 px, `box-shadow: inset 0 0 0 1px var(--hairline2)` |

The status glyphs are the eight 14 px `<svg viewBox="0 0 14 14">` elements in front of the column headings of `docs/design/beacon/board-light.html`, copied exactly (circles, paths, stroke widths, `stroke-dasharray` and `style` with `var(--st-...)` and `var(--card)`). The type icons are the `<svg>` elements labelled `Task` and `Epic` in `backlog-light.html` and `Bug` in `issue-light.html`, copied exactly. The priority glyphs are not in the mockups (decision 21); draw them in the same style, `viewBox="0 0 14 14"`, `fill="none"`, `stroke-width="1.6"`, `stroke-linecap="round"`, `stroke-linejoin="round"`, `style="stroke: var(--text2)"`, with these paths: highest `M4 7 7 4l3 3M4 10.5l3-3 3 3`, high `M4 8.5l3-3 3 3`, medium `M4 7h6`, low `M4 5.5l3 3 3-3`, lowest `M4 3.5l3 3 3-3M4 7l3 3 3-3`.

Shared classes in `src/styles.css`, built from tokens only and taken from the mockups' inline styles (decision 21): `.card` (`var(--card)`, radius 12 px, `var(--card-shadow)`), `.pill` (an inline-flex control 32 px high, radius 999 px, padding 0 14 px, no border, `font: inherit`, `cursor: pointer`), `.pill.accent` (`var(--accent)` with `var(--on-accent)`, weight 600: the screen's one main action), `.pill.ink` (`var(--ink)`, `var(--on-ink)`, `inset 0 0 0 1px var(--ink-ring)`, weight 600), both milestone 2's names, written `class="pill accent"` and `class="pill ink"`, `.pill-outline` (no background, its bare form `outline` being a Tailwind utility, `inset 0 0 0 1px var(--control-ring)`, `var(--text)`), `.field` (a 36 px pill input: `var(--field)`, `inset 0 0 0 1px var(--control-ring)`, padding 0 14 px; milestone 2's sign-in page uses `field` for its label-and-input wrapper, which this class would shrink to 18 px and axe's target-size rule would then refuse, so that wrapper and its rule `form, .field` are renamed `row` and `form, .row`), `.menu-panel` and `.menu-item` (the user menu's `.panel` and `.item` rules, checked state included) and `.mono` (`var(--font-mono)`, `font-stretch: 87.5%`, 11 px on 16 px, `font-variant-numeric: tabular-nums`). The user menu, the sign-in page and the top bar's `@error` button (`class="sign-out pill ink focus-ring"`, its local rule keeping only `margin-left: auto`) drop their own copies of these rules and use the classes. Their sizes change slightly with that: the sign-in buttons become 32 px pills like the mockup's, and every control takes the shared accent `.focus-ring` instead of milestone 2's ink outline.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/app/api/api-client.spec.ts
function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const refresh = vi.fn(() => Promise.resolve());
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionStore, useValue: { refresh } }] });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  return { api: TestBed.inject(ApiClient), fetch, calls: server.calls, refresh, navigate };
}
const fleet = { id: '019aa0c0-0000-7000-8000-000000000100', key: 'FLT', name: 'Fleet' };

describe('ApiClient', () => {
  afterEach(() => vi.restoreAllMocks());
  it('sends JSON under /api/v1 and parses the answer with the contract', async () => {
    const { api, fetch, calls } = setup({ 'POST /projects': { status: 201, body: fleet } });
    expect(await api.post('/projects', { key: 'FLT', name: 'Fleet', template: 'software' }, projectSchema)).toEqual({ ok: true, status: 201, data: fleet });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect([url, init?.method, new Headers(init?.headers).get('content-type')]).toEqual(['/api/v1/projects', 'POST', 'application/json']);
    expect(calls).toEqual([{ method: 'POST', path: '/projects', body: { key: 'FLT', name: 'Fleet', template: 'software' } }]);
  });
  it('gives the error body of a refusal, and a word of its own when there is none', async () => {
    const conflict = { statusCode: 409, code: 'version_conflict', message: 'This issue has changed since you loaded it.', version: 4 };
    const { api } = setup({
      'PATCH /issues/FLT-449': { status: 409, body: conflict },
      'GET /issues/FLT-1': { status: 502, body: '<html>Bad gateway</html>' },
      'GET /issues/FLT-2': { status: 200, body: { nonsense: true } },
      'GET /issues/FLT-3': 'offline',
    });
    expect(await api.patch('/issues/FLT-449', { version: 3, title: 'x' }, issueSchema)).toEqual({ ok: false, status: 409, error: conflict });
    expect(await api.get('/issues/FLT-1', issueSchema)).toEqual({ ok: false, status: 502, error: { statusCode: 502, code: 'unknown', message: 'Something went wrong.' } });
    expect(await api.get('/issues/FLT-2', issueSchema)).toEqual({ ok: false, status: 200, error: { statusCode: 200, code: 'bad_response', message: 'Something went wrong.' } });
    expect(await api.get('/issues/FLT-3', issueSchema)).toEqual({ ok: false, status: 0, error: { statusCode: 0, code: 'offline', message: 'The server could not be reached.' } });
  });
  it('sends a person whose session ended to the sign-in page', async () => {
    const { api, refresh, navigate } = setup({ 'GET /projects': { status: 401, body: { statusCode: 401, code: 'unauthenticated', message: 'Unauthenticated' } } });
    expect((await api.get('/projects', projectListSchema)).ok).toBe(false);
    expect(refresh).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('/sign-in');
  });
  it('asks for the rules again after a refusal, and stays on the page', async () => {
    const { api, refresh, navigate } = setup({
      'POST /projects': { status: 403, body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' } },
      'PATCH /issues/FLT-1': { status: 403, body: { statusCode: 403, code: 'origin_not_allowed', message: 'Origin not allowed' } },
    });
    expect((await api.post('/projects', { key: 'FLT', name: 'Fleet', template: 'software' }, projectSchema)).ok).toBe(false);
    expect([refresh.mock.calls.length, navigate.mock.calls.length]).toEqual([1, 0]);
    expect((await api.patch('/issues/FLT-1', { version: 1, title: 'x' }, issueSchema)).ok).toBe(false);
    expect([refresh.mock.calls.length, navigate.mock.calls.length]).toEqual([1, 0]);
  });
});
```

```ts
// apps/web/src/app/api/new-id.spec.ts
it('makes a version 7 id from the time and the random bytes', () => {
  expect(newId(0x019aa0c01234, (bytes) => void bytes.fill(0xff))).toBe('019aa0c0-1234-7fff-bfff-ffffffffffff');
  expect(newId(0x019aa0c01234, (bytes) => void bytes.fill(0))).toBe('019aa0c0-1234-7000-8000-000000000000');
});
it('is taken by the contract, differs every time and sorts by time', () => {
  expect(createIssueSchema.safeParse({ id: newId(), title: 'x' }).success).toBe(true);
  expect(newId()).not.toBe(newId());
  expect(newId(1) < newId(2)).toBe(true);
});
```

```ts
// apps/web/src/app/session/session.store.spec.ts: add, inside the describe 'SessionStore'
it('says what the rules allow, without their conditions, and nothing for nobody', async () => {
  const { client, store } = setup();
  expect(store.can('read', 'Project')).toBe(false);
  await store.load();
  expect([store.can('create', 'Project'), store.can('transition', 'Issue'), store.can('delete', 'Issue')]).toEqual([true, true, false]);
  client.me.mockResolvedValue(PIOTR);
  await store.refresh();
  expect([store.can('create', 'Project'), store.can('read', 'Project'), store.can('update', 'Issue')]).toEqual([false, true, true]);
});
it('lets load() wait for a refresh that started before the first answer came', async () => {
  const { client, store } = setup();
  const answers: ((me: Me) => void)[] = [];
  client.me.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  let loaded = false;
  const load = store.load().then(() => {
    loaded = true;
  });
  const refresh = store.refresh();
  answers[0]?.(ANNA);
  await new Promise((resolve) => setTimeout(resolve));
  expect([loaded, store.status()]).toEqual([false, 'loading']);
  answers[1]?.(PIOTR);
  await Promise.all([load, refresh]);
  expect([store.status(), store.role()]).toEqual(['ready', 'Member']);
});
```

In `sign-in-page.spec.ts`, `is busy while %s is on its way` reads `aria-busy` from `el.querySelector('.card')` instead of `form` (two lines): the whole card is busy while any attempt runs, not only the development form.

```ts
// apps/web/src/app/parts/toasts.spec.ts
it('shows one message until it is dismissed or replaced', async () => {
  const fixture = TestBed.createComponent(Toasts);
  const el = fixture.nativeElement as HTMLElement;
  const toasts = TestBed.inject(ToastService);
  const shown = async () => {
    await fixture.whenStable();
    return [...el.querySelectorAll('[role="alert"]')].map((alert) => alert.querySelector('p')?.textContent?.trim());
  };
  expect(await shown()).toEqual([]);
  toasts.show('Your change was not saved. Try again.');
  expect(await shown()).toEqual(['Your change was not saved. Try again.']);
  toasts.show('This issue changed while you were editing. Your change was not saved.');
  expect(await shown()).toEqual(['This issue changed while you were editing. Your change was not saved.']);
  el.querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
  expect(await shown()).toEqual([]);
});
```

```ts
// apps/web/src/app/parts/parts.spec.ts
async function render<T>(component: Type<T>, inputs: Record<string, unknown>): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}
const svg = (el: HTMLElement) => el.querySelector('svg');
const STATUS_TOKENS = ['st-todo', 'st-reopened', 'st-progress', 'st-review', 'st-readyqa', 'st-inqa', 'st-done', 'st-closed'];

describe('parts', () => {
  it('shows a key with a quiet project part and a bold number', async () => {
    const el = await render(IssueKey, { key: 'FLT-449' });
    expect([el.textContent, el.querySelector('b')?.textContent, el.querySelector('.mono') !== null]).toEqual(['FLT-449', '449', true]);
  });
  it.each([...STATUS_TOKENS, 'st-blue', 'red; background: url(x)'])('draws the status glyph for %s from tokens, hidden from screen readers', async (color) => {
    const el = await render(StatusGlyph, { color });
    const drawn = STATUS_TOKENS.includes(color) ? color : 'st-todo';
    expect([svg(el)?.getAttribute('data-glyph'), svg(el)?.getAttribute('aria-hidden')]).toEqual([drawn, 'true']);
    expect(el.innerHTML).toContain(`var(--${drawn})`);
    expect(el.innerHTML).not.toContain('url(');
  });
  it.each([['task', 'Task', 'task'], ['bug', 'Bug', 'bug'], ['epic', 'Epic', 'epic'], ['story', 'Story', 'task']])('draws the type icon %s, named %s', async (icon, name, drawn) => {
    const el = await render(TypeIcon, { icon, name });
    expect(['role', 'aria-label', 'data-icon'].map((attribute) => svg(el)?.getAttribute(attribute))).toEqual(['img', name, drawn]);
  });
  it.each([
    ['highest', false, 'highest', 'Highest priority'], ['high', false, 'high', 'High priority'], ['medium', false, null, null], ['low', false, null, null], ['lowest', false, null, null],
    ['medium', true, 'medium', null], ['low', true, 'low', null], ['lowest', true, 'lowest', null], ['high', true, 'high', null],
  ] as const)('shows priority %s (always: %s) as %s', async (priority, always, glyph, label) => {
    const el = await render(PriorityGlyph, { priority, always });
    expect([svg(el)?.getAttribute('data-glyph') ?? null, svg(el)?.getAttribute('aria-label') ?? null]).toEqual([glyph, label]);
    if (always) expect(svg(el)?.getAttribute('aria-hidden')).toBe('true');
  });
  it('shows a size as a chip named for screen readers', async () => {
    const chip = (await render(SizeChip, { size: 'M' })).querySelector('[role="img"]');
    expect([chip?.getAttribute('aria-label'), chip?.textContent?.trim()]).toEqual(['Size M', 'M']);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test`
Expected: FAIL. The new modules do not exist and `store.can` is not a function.

- [ ] **Step 3: Implement the client, `newId`, `can` and the toast**

`ApiClient` follows `SessionClient`: `fetch` with the relative address `/api/v1` + `path`, `content-type: application/json` and `JSON.stringify(body)` for a body, `AbortSignal.timeout(10_000)`. Only the `fetch` call is inside the `try`, whose `catch` is the `offline` answer. The body is read after it with `await response.json().catch(() => NO_BODY)`: a body that is not JSON (a proxy's HTML error page) is an answer of the server, not `offline`, and a 401 without a JSON body still refreshes the session and goes to the sign-in page. Then a 401 calls `refresh()` and `navigateByUrl('/sign-in')`, a 403 whose body's `code` is `forbidden` calls `refresh()` only, a 2xx is parsed with the parser (`bad_response` when it fails), and any other status is parsed with `apiErrorSchema` (`unknown` when it fails). `web-snippets/apps/web/src/app/api/api-client.ts` is this file, without the 403 refresh. `load()` in `SessionStore` as the Interfaces block says; the rest of the store stays as milestone 2 left it. Not run: the 403 case, `load()` and its spec were written after the web check; if the `load()` spec does not settle, check that `refresh()` sets `latest` before it awaits `me()`, and report. The browser adds the `Origin` header the guard wants to every same-origin `POST` and `PATCH`. `newId` is the algorithm below, which its signature does not determine:

```ts
export function newId(now: number = Date.now(), fill: (bytes: Uint8Array<ArrayBuffer>) => void = (bytes) => void crypto.getRandomValues(bytes)): string {
  const bytes = new Uint8Array(16);
  fill(bytes);
  let time = now;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f);
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
```

The toast is a pill like the mockup's at the bottom of `board-light.html`: fixed at the bottom centre, 24 px from the edge, `var(--ink)` with `inset 0 0 0 1px var(--ink-ring), var(--toast-shadow)`, the message in `var(--on-ink)` and the "Dismiss" button as an underlined text button in `var(--toast-text2)` with `.focus-ring`. All strings are wrapped for translation.

- [ ] **Step 4: Implement the parts and the shared classes**

As the table and the paragraphs under it say. The glyphs are chosen with `@switch` in the templates, so every colour is a literal `var(--...)` in the template and no style binding takes a value from data. `ng lint` flags `stroke-linejoin`, which the mockup copy brings: append it to the existing `ignoreAttributes` of the i18n rule in `eslint.config.js`, which becomes `['d', 'stroke-linecap', 'aria-labelledby', 'referrerpolicy', 'stroke-linejoin']` (dropping one of milestone 2's four would fail `face.html` and `sign-in-page.html`), and change nothing else there. Any other literal attribute that is data, not text (a radio's `value`, `aria-current="true"`), is bound instead (`[value]="'software'"`, `[attr.aria-current]="'true'"`), in this task and the later ones; never turn the rule off. Move the user menu's `.panel` and `.item` rules to `.menu-panel` and `.menu-item` and its trigger's focus rule to `.focus-ring`; give the sign-in page `.card`, `.pill`, `.pill .accent`, `.pill .ink` and `.field` in place of its own rules, rename its wrapper to `row`, and move `[attr.aria-busy]` from the development form to the `.card`. Give the top bar's `@error` button the shared `.pill .ink` and remove its local pill rule. Their tests pass unchanged, apart from the two `aria-busy` lines of the sign-in spec. Separate adjacent elements whose text a spec reads with `&ngsp;` (Global Constraints).

- [ ] **Step 5: Run the tests, the linter and the build**

Run: `pnpm run test:tokens && pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web typecheck && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, without a budget warning. Write down the build's "Initial total" (the web check saw 395.63 kB at this point, just under the 400 kB warning) and every component style above 3 kB, and put them in the report: Tasks 10 to 13 compare against them.

- [ ] **Step 6: Look at it**

Run `docker compose up -d --wait --build`, open `http://localhost:3000` with the browser console open, sign in as `anna@example.com` (`Anna K.`), and open the user menu. Take screenshots of the sign-in page and of the open menu in light and dark: they keep their layout, with the pill sizes and the focus ring of the shared classes (compare with the milestone 2 screenshots, and the menu with the panel in `docs/design/beacon/board-light.png` and `board-dark.png`). The console must show no Content-Security-Policy violation. Finish with `docker compose down`. The parts are seen on screen in Tasks 11 to 13. Report what was checked and attach the screenshots.

- [ ] **Step 7: Checkpoint**

Files: `apps/web/**`. Suggested message: `feat(web): add the API client, the toast and the shared parts`.

---

### Task 10: Web: the project list, "New project" and the project switcher

**Files:**
- Create: `apps/web/src/app/projects/projects.store.ts`, `apps/web/src/app/projects/suggest-key.ts`, `apps/web/src/app/projects/project-list-page.ts`, `project-list-page.html`, `apps/web/src/app/projects/new-project-page.ts`, `new-project-page.html`, `apps/web/src/app/shell/project-switcher.ts`, `project-switcher.html`
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/shell/top-bar.ts`, `top-bar.html` (the `@defer` block)
- Test: `apps/web/src/app/projects/suggest-key.spec.ts`, `project-list-page.spec.ts`, `new-project-page.spec.ts`, `apps/web/src/app/shell/project-switcher.spec.ts`, `apps/web/src/app/shell/top-bar.spec.ts` (added to), `apps/web/src/app/app.config.spec.ts` (changed, or created if milestone 2 has none), `apps/web/src/app/app.spec.ts`

**Interfaces:**
- Consumes: `ApiClient`, `ApiResult`, `ToastService`, `SessionStore` (`can`, `load`), `SessionClient`, `ANNA`, `PIOTR`, `fakeServer`, `Reply`, the shared classes, `PROJECT_KEY`, `createProjectSchema`, `projectSchema`, `projectListSchema`, `CreateProject`, `Project`, `ProjectListItem`, `signedIn`.
- Produces `ProjectsStore` (root-provided): `readonly projects: Signal<ProjectListItem[] | null>` (null until the first answer), `readonly failed: Signal<boolean>`, `load(): Promise<void>` (asks every time it is called), `create(input: CreateProject): Promise<ApiResult<Project>>` (loads the list again after a success). Both run their requests inside `inject(PendingTasks).run(...)`, so the list page, the new-project page and the switcher are each awaited by `whenStable()` without wrapping the calls themselves.
- Produces `suggestKey(name: string): string | null` (decision 20) and, in `shell/project-switcher.ts`, `projectKeyOf(url: string): string | null`, the project key of a project or issue page address. Both bodies are below.
- Produces `ProjectListPage` (route `''`), `NewProjectPage` (route `projects/new`, loaded with `loadComponent`) and `ProjectSwitcher` (selector `app-project-switcher`, shown by `TopBar` next to the wordmark when somebody is signed in; it renders nothing when the address has no project key). In `top-bar.html`, the switcher and the user menu sit inside the existing `@defer (on immediate) { <app-project-switcher /> <app-user-menu class="menu" /> } @error { ...the sign-out button... }` within `@if (person())`, milestone 2's `@error` block kept as it is (`top-bar.spec.ts` `still offers to sign out when the user menu cannot be loaded` pins it; the web snippet's `top-bar.html` drops it): that moves the CDK menu and overlay (about 71 kB) out of the initial bundle, which the switcher would otherwise push to 409.30 kB, past the 400 kB warning (decision 35). `ProjectListPage` stays eager: making it and the status and sign-in pages lazy only reached 406.63 kB.
- Produces the routes, in this order: `''` (`ProjectListPage`, title `Projects – wilco`), `projects/new` (title `New project – wilco`), `status` (`StatusPage`, title `Status – wilco`), `sign-in`, `**`. Every route but the last two has `canActivate: [signedIn]`; `sign-in` keeps `signedOut`.

What the pages show:

- **Project list.** `.page` with the `<h1 class="page-title">` "Projects" and, for a person for whom `can('create', 'Project')`, a link "New project" to `/projects/new` styled `.pill .accent`: the screen's one main action. Then a grid of `.card` links, one per project, to `/projects/<key>`: the name (16 px, 600), the key in `.mono` and `<n> open`. With no project: "No projects yet. Create the first one to start tracking issues." for a person who may create, "No projects yet. Ask an Owner or Admin to create one." for anyone else. When the list cannot be loaded: "The projects could not be loaded. Reload the page to try again." in an element with `role="alert"`.
- **New project.** `<h1>` "New project", then a form without `@angular/forms`: "Name" (`.field`, `name="name"`), "Key" (`.field .mono`, `name="key"`, upper-cased as it is typed, filled with `suggestKey(name)` until the person edits it), and a `<fieldset>` with the `<legend>` "Template" holding two radio tiles (`.card`, the checked one with `inset 0 0 0 1.5px var(--ink)`): "Software team", "Task, Bug and Epic, with statuses from To do to Closed and any move allowed.", checked at first, and "Simple", "Tasks with To do, In progress and Done, and any move allowed.". The button "Create project" is `.pill .accent`. The fields are checked with `createProjectSchema` before anything is sent, and the API's answer goes next to the field it is about, in an element the field names with `aria-describedby`:

| Cause | Where | Sentence |
|---|---|---|
| `key` fails, locally or in `fields` | under Key | Use 2 to 10 capital letters and digits, starting with a letter. |
| 409 `project_key_taken` | under Key | This key is already used by another project. |
| `name` fails, locally or in `fields` | under Name | Give the project a name of up to 100 characters. |
| 403 | toast | Only Owners and Admins can create projects. |
| anything else | toast | The project could not be created. Try again. |

  A 201 navigates with `router.navigateByUrl('/projects/<key>')`.
- **Project switcher.** On `/projects/<key>` and `/issues/<key>-<n>`: a `.pill` button with the project's name (600), its key in `.mono` `var(--text3)` and a chevron, as in the header of `issue-light.html`, opening a CDK menu (`.menu-panel`, `.menu-item`, positions as the user menu's but aligned to the left edge) with one `menuitem` per project, "<name> <key>", the current one `aria-current="true"`, and "All projects" last. Choosing one navigates. It loads the projects through `ProjectsStore` the first time it is shown.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/app/projects/suggest-key.spec.ts
it.each([
  ['Fleet', 'FLT'], ['Customer desk', 'CD'], ['Operations', 'OPR'], ['Lab', 'LB'], ['Eagle', 'EGL'], ['Mobile app 2', 'MA2'], ['2 fast cars', 'FC'],
  ['a', null], ['Ui', null], ['  ', null],
])('suggestKey(%j) is %j', (name, key) => {
  expect(suggestKey(name)).toBe(key);
});
```

```ts
// apps/web/src/app/shell/project-switcher.spec.ts
it.each([
  ['/projects/FLT', 'FLT'], ['/issues/FLT-449', 'FLT'], ['/projects/FLT?x=1', 'FLT'],
  ['/projects/new', null], ['/', null], ['/issues/FLT-0', null], ['/projectsX/FLT', null],
])('projectKeyOf(%j) is %j', (url, key) => {
  expect(projectKeyOf(url)).toBe(key);
});

describe('ProjectSwitcher', () => {
  const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
  async function at(url: string) {
    const server = fakeServer({ 'GET /projects': { status: 200, body: [{ id: '019aa0c0-0000-7000-8000-000000000100', key: 'FLT', name: 'Fleet', openIssueCount: 3 }, { id: '019aa0c0-0000-7000-8000-000000000110', key: 'OPS', name: 'Operations', openIssueCount: 0 }] } });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: ProjectSwitcher }])] });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    return { harness, el, trigger: el.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]') };
  }
  afterEach(() => vi.restoreAllMocks());
  it('renders nothing away from a project', async () => {
    expect((await at('/')).trigger).toBeNull();
  });
  it('names the current project and lists them all', async () => {
    const { harness, trigger } = await at('/issues/FLT-449');
    expect(trigger?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Fleet FLT');
    trigger?.click();
    await harness.fixture.whenStable();
    const items = [...(menu()?.querySelectorAll('[role="menuitem"]') ?? [])];
    expect(items.map((item) => [item.textContent?.replace(/\s+/g, ' ').trim(), item.getAttribute('aria-current')])).toEqual([['Fleet FLT', 'true'], ['Operations OPS', null], ['All projects', null]]);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    (items[1] as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/projects/OPS');
  });
});
```

The `ProjectSwitcher` route in the test is only a host: the component is rendered by the router outlet of the harness and reads the address from the `Router`.

```ts
// apps/web/src/app/projects/project-list-page.spec.ts
const FLT = { id: '019aa0c0-0000-7000-8000-000000000100', key: 'FLT', name: 'Fleet', openIssueCount: 12 };
async function render(me: Me, reply: Reply) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer({ 'GET /projects': reply }).fetch);
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } }] });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(ProjectListPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (selector: string) => [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
  return { el, text, create: el.querySelector('a[href="/projects/new"]') };
}

describe('ProjectListPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows a card per project and one main action for those who may create', async () => {
    const { el, text, create } = await render(ANNA, { status: 200, body: [FLT] });
    expect(text('h1')).toEqual(['Projects']);
    expect(text('a.card')).toEqual(['Fleet FLT 12 open']);
    expect(el.querySelector('a.card')?.getAttribute('href')).toBe('/projects/FLT');
    expect([create?.textContent?.trim(), el.querySelectorAll('.pill.accent').length]).toEqual(['New project', 1]);
  });
  it('keeps "New project" from a Member', async () => {
    expect((await render(PIOTR, { status: 200, body: [FLT] })).create).toBeNull();
  });
  it.each([
    [ANNA, 'No projects yet. Create the first one to start tracking issues.'],
    [PIOTR, 'No projects yet. Ask an Owner or Admin to create one.'],
  ])('invites the first project, or says who can create one', async (me, sentence) => {
    expect((await render(me, { status: 200, body: [] })).el.textContent).toContain(sentence);
  });
  it('says so when the list cannot be loaded', async () => {
    expect((await render(ANNA, 'offline')).text('[role="alert"]')).toEqual(['The projects could not be loaded. Reload the page to try again.']);
  });
});
```

```ts
// apps/web/src/app/projects/new-project-page.spec.ts
async function render(reply: Reply = { status: 201, body: { id: '019aa0c0-0000-7000-8000-000000000100', key: 'FLT', name: 'Fleet' } }) {
  const server = fakeServer({ 'POST /projects': reply, 'GET /projects': { status: 200, body: [] } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  // A 403 makes ApiClient refresh the session: the stub answers it without a request. Not run since the web check; if the toast case still sees a `/me` call, report.
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } }] });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(NewProjectPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = (name: string) => el.querySelector<HTMLInputElement>(`input[name="${name}"]`) as HTMLInputElement;
  const type = async (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const submit = async () => {
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const said = (name: string) => el.querySelector(`#${field(name).getAttribute('aria-describedby')}`)?.textContent?.trim();
  const posts = () => server.calls.filter((call) => call.method === 'POST');
  return { el, field, type, submit, said, posts, navigate };
}

describe('NewProjectPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('suggests a key from the name until the key is edited', async () => {
    const { field, type } = await render();
    await type('name', 'Fleet');
    expect(field('key').value).toBe('FLT');
    await type('key', 'fleet');
    expect(field('key').value).toBe('FLEET');
    await type('name', 'Fleet operations');
    expect(field('key').value).toBe('FLEET');
  });
  it('creates the project from the template chosen and opens it', async () => {
    const { el, type, submit, posts, navigate } = await render();
    await type('name', 'Fleet');
    expect([...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((radio) => [radio.value, radio.checked])).toEqual([['software', true], ['simple', false]]);
    await submit();
    expect(posts()).toEqual([{ method: 'POST', path: '/projects', body: { key: 'FLT', name: 'Fleet', template: 'software' } }]);
    expect(navigate).toHaveBeenCalledWith('/projects/FLT');
  });
  it('checks the fields before sending anything', async () => {
    const { type, submit, said, posts } = await render();
    await type('name', ' ');
    await type('key', 'f');
    await submit();
    expect([said('key'), said('name'), posts()]).toEqual(['Use 2 to 10 capital letters and digits, starting with a letter.', 'Give the project a name of up to 100 characters.', []]);
  });
  it.each([
    [{ status: 409, body: { statusCode: 409, code: 'project_key_taken', message: 'This key is already used by another project.' } }, 'key', 'This key is already used by another project.'],
    [{ status: 422, body: { statusCode: 422, code: 'validation_failed', message: 'Some fields are not valid.', fields: { name: 'too_big' } } }, 'name', 'Give the project a name of up to 100 characters.'],
  ] as const)('puts the answer next to the field it is about', async (reply, name, sentence) => {
    const { type, submit, said, navigate } = await render(reply);
    await type('name', 'Fleet');
    await submit();
    expect(said(name)).toBe(sentence);
    expect(navigate).not.toHaveBeenCalled();
  });
  it.each([
    [{ status: 403, body: { statusCode: 403, code: 'forbidden', message: 'You are not allowed to do this.' } }, 'Only Owners and Admins can create projects.'],
    ['offline', 'The project could not be created. Try again.'],
  ] as const)('says in a toast what no field explains', async (reply, sentence) => {
    const { type, submit } = await render(reply);
    await type('name', 'Fleet');
    await submit();
    expect(TestBed.inject(ToastService).message()).toBe(sentence);
  });
});
```

In `app.config.spec.ts`, the route test becomes:

```ts
expect(routes.map((route) => [route.path, route.title, route.canActivate?.length ?? 0, route.loadComponent !== undefined])).toEqual([
  ['', 'Projects – wilco', 1, false],
  ['projects/new', 'New project – wilco', 1, true],
  ['status', 'Status – wilco', 1, false],
  ['sign-in', 'Sign in – wilco', 1, false],
  ['**', 'Page not found – wilco', 0, false],
]);
```

In `top-bar.spec.ts`, `shows the user menu to a signed-in person` also expects an `app-project-switcher` element, and `render` adds `provideRouter([])` to its providers if the switcher needs it; `whenStable()` waits for the `@defer` block, and the top-bar, user-menu and app specs passed unchanged with it in the web check. If milestone 2 left no `app.config.spec.ts`, this task creates it with the route test above. In `app.spec.ts`, the title test visits `/status` for `Status – wilco` instead of `/`; give it the providers it needs for a guarded route (a `SessionClient` answering `ANNA`) if milestone 2 did not already.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test`
Expected: FAIL. The new modules do not exist and the routes are the old ones.

- [ ] **Step 3: Implement `suggestKey`, `projectKeyOf` and `ProjectsStore`**

The two helpers, whose bodies the tests do not determine:

```ts
export function suggestKey(name: string): string | null {
  const words = name.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const [first] = words;
  if (first === undefined) return null;
  const letters = words.length > 1 ? words.map((word) => word.charAt(0)).join('') : first.charAt(0) + first.slice(1).replace(/[AEIOU]/g, '').slice(0, 2);
  const key = letters.replace(/^[0-9]+/, '').slice(0, 10);
  return PROJECT_KEY.test(key) ? key : null;
}

export function projectKeyOf(url: string): string | null {
  return /^\/(?:projects|issues)\/([A-Z][A-Z0-9]{1,9})(?:-[1-9][0-9]*)?(?:[/?#]|$)/.exec(url)?.[1] ?? null;
}
```

- [ ] **Step 4: Implement the pages, the switcher and the routes**

As the description above the listing says. The store runs its requests inside `PendingTasks.run`, as `StatusPage` does, so that `fixture.whenStable()` waits for them wherever the store is used. The switcher follows the address with `toSignal` over the router's `NavigationEnd` events (initial value `router.url`) and builds its menu like the user menu, from `@angular/cdk/menu`, with `.menu-panel` and `.menu-item`. Every string is wrapped for translation, attributes included. The new-project page's route uses `loadComponent: () => import('./projects/new-project-page').then((m) => m.NewProjectPage)`.

- [ ] **Step 5: Run the tests, the linter and the build**

Run: `pnpm run test:tokens && pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web typecheck && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, without a budget warning. The "Initial total" stays under 400 kB (the web check measured 331.73 kB after this task) and no component style passes 4 kB; if one does, move its layout into shared classes or split the component, and report the sizes.

- [ ] **Step 6: Look at it**

Run `docker compose up -d --wait --build` and open `http://localhost:3000` with the browser console open. Sign in as `anna@example.com` (`Anna K.`). Take screenshots in light and dark of: the project list (empty if the development database has no project, otherwise as it is), the new-project page with the name "Fleet" typed, the same page after submitting a key that is taken (create one first if needed), and the project list with the switcher open on a project page (open `/projects/<key>` by hand: the page itself arrives in Task 11, so the not-found page under the switcher is expected). Compare the cards with the cards of `docs/design/beacon/backlog-light.png` and `backlog-dark.png`, the fields with the search field and the switcher with the header of `issue-light.png` and `issue-dark.png`. In a private window, sign in as `piotr@example.com` (`Piotr`): no "New project". With the keyboard alone, create a project and use the switcher. The console must show no Content-Security-Policy violation. Finish with `docker compose down`. Report what was checked and attach the screenshots.

- [ ] **Step 7: Checkpoint**

Files: `apps/web/**`. Suggested message: `feat(web): add the project list, new projects and the project switcher`.

---

### Task 11: Web: the issue list with quick add

**Files:**
- Create: `apps/web/src/app/issues/testing.ts`, `apps/web/src/app/issues/issue-list.store.ts`, `apps/web/src/app/issues/issue-list-page.ts`, `issue-list-page.html`
- Modify: `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.config.ts`
- Test: `apps/web/src/app/issues/issue-list-page.spec.ts`, `apps/web/src/app/app.config.spec.ts`

**Interfaces:**
- Consumes: `ApiClient`, `newId`, `fakeServer`, `Reply`, `ToastService`, `SessionStore`, `SessionClient`, `ANNA`, the parts and shared classes of Task 9, `Face`, `projectDetailSchema`, `issueListSchema`, `issueSchema`, `ProjectDetail`, `Issue`, `IssueListItem`, `signedIn`.
- Produces in `issues/testing.ts`, for specs only: `FLEET: ProjectDetail`, Fleet as the software template makes it, with the ids `019aa0c0-0000-7000-8000-000000000NNN` where NNN is 100 for the project, 201 to 203 for the types, 301 to 308 for the statuses and 401 to 408 for the transitions (one per status, from any status, named after it); `status(name: string): Status` and `type(name: string): IssueType`, which look a row of `FLEET` up and throw when there is none; `fleetIssue(overrides?: Partial<Issue>): Issue`, by default `FLT-449` "Sign-in loop with single sign-on" (id NNN 500), a Bug in To do, reporter Anna K. (`{ id: ANNA.user.id, name: 'Anna K.', image: null }`), no assignee, priority `medium`, no labels, no size, version 3, created `2026-11-10T09:00:00.000Z`, with `transitions` the `FLEET` transitions to every other status unless `overrides` names them; `listItem(issue: Issue): IssueListItem`.
- Produces `IssueListStore`, provided by the page: `readonly project: Signal<ProjectDetail | null>`, `readonly items: Signal<IssueListItem[]>`, `readonly nextCursor: Signal<string | null>`, `readonly state: Signal<'loading' | 'ready' | 'missing' | 'failed'>`, `load(key: string): Promise<void>` (`GET /projects/<key>` and `GET /projects/<key>/issues`; a 404 is `missing`), `more(): Promise<void>` (`GET /projects/<key>/issues?cursor=<encoded>`, appended), `add(title: string): Promise<IssueListItem | null>`. Every method runs its requests inside `inject(PendingTasks).run(...)`.
- Produces `IssueListPage` with the input `key: string`, on the route `projects/:key` (with `canActivate: [signedIn]`, loaded with `loadComponent`, its title a `ResolveFn<string>` giving `<key> – wilco`, `$localize`d). `provideRouter` in `app.config.ts` gains `withComponentInputBinding()`, which binds the route parameter to the input.

`add` sends `{ id, title }`. The id is new for every title, but when the last attempt failed and the title is the same, it is that attempt's id again: a lost answer then gives the same issue back instead of a second one (spec section 6). After a success, the new item goes in front of the first done item already loaded, or at the end when no done item is loaded and there is no next page; with a next page and no done item loaded, it is not inserted, because it belongs further down.

What the page shows, from the rows and the add field of `backlog-light.html`:

- A header row: the `<h1 class="page-title">` with the project's name, and on the right, for a person for whom `can('create', 'Issue')`, the add field: a 360 px `.field` pill with the plus icon of the mockup, an `<input>` with `aria-label` and `placeholder` "Add an issue, press Enter" and `maxlength="255"`. Enter with a title that is not blank calls `add`; a success empties the field, a failure keeps the title. Under it an element with `role="status"` says "Added FLT-12." after a success.
- A `<ul class="card" aria-label="Issues">`: one `<li>` per item holding one link to `/issues/<key>` (44 px high, padding 0 16 px, 8 px gaps, a 1 px `var(--hairline2)` line between rows, `.focus-ring`), with `TypeIcon`, `IssueKey`, the title (14 px, weight 550, one line with an ellipsis) and, on the right, `StatusGlyph` with the status's name, `PriorityGlyph` (only High and Highest show), `SizeChip` when there is a size, and the assignee's `Face` at 22 px or an empty 22 px slot.
- "Show more", a `.pill .pill-outline` button, when there is a next page.
- With no issue: "No issues yet. Add the first one above." for a person who may add, "No issues yet." otherwise. `missing`: `<h1>` "Project not found", "There is no project with this key, or you cannot see it." and a link "All projects" to `/`. `failed`: "The issues could not be loaded. Reload the page to try again." in an element with `role="alert"`.
- A failed add shows the toast "The issue was not added. Press Enter to try again."

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/app/issues/issue-list-page.spec.ts
const PIOTR_REF = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const loop = listItem(fleetIssue({ priority: 'high', size: 'M', assignee: PIOTR_REF, status: status('In progress') }));
const token = listItem(fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000501', key: 'FLT-450', title: 'Token expiry on a cold start', status: status('Done') }));
const crew = fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000502', key: 'FLT-451', title: 'Crew switcher in the header', type: type('Task') });
const page = (items: IssueListItem[], nextCursor: string | null = null): Reply => ({ status: 200, body: { items, nextCursor } });

async function render(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer({ 'GET /projects/FLT': { status: 200, body: FLEET }, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } }] });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssueListPage);
  fixture.componentRef.setInput('key', 'FLT');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = () => el.querySelector<HTMLInputElement>('input[aria-label="Add an issue, press Enter"]') as HTMLInputElement;
  const rows = () => [...el.querySelectorAll('ul[aria-label="Issues"] > li')].map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
  const add = async (title: string) => {
    field().value = title;
    field().dispatchEvent(new Event('input'));
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
  };
  const posts = () => server.calls.filter((call) => call.method === 'POST').map((call) => call.body as { id: string; title: string });
  return { fixture, el, field, rows, add, posts };
}

describe('IssueListPage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows one row per issue with its type, key, title, status, priority, size and assignee', async () => {
    const { el, rows } = await render({ 'GET /projects/FLT/issues': page([loop, token]) });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Fleet');
    expect(rows()).toEqual(['FLT-449 Sign-in loop with single sign-on In progress M', 'FLT-450 Token expiry on a cold start Done']);
    const [first, second] = [...el.querySelectorAll('ul[aria-label="Issues"] > li')];
    expect(first?.querySelector('a')?.getAttribute('href')).toBe('/issues/FLT-449');
    expect(['[aria-label="Bug"]', '[aria-label="High priority"]', 'app-face[aria-label="Piotr"]'].map((selector) => first?.querySelector(selector) !== null)).toEqual([true, true, true]);
    expect(second?.querySelector('app-priority-glyph svg')).toBeNull();
  });
  it('offers the next page', async () => {
    const { el, fixture, rows } = await render({ 'GET /projects/FLT/issues': page([loop], 'b2s'), 'GET /projects/FLT/issues?cursor=b2s': page([token]) });
    const more = () => [...el.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Show more');
    more()?.click();
    await fixture.whenStable();
    expect([rows().length, more()]).toEqual([2, undefined]);
  });
  it('adds an issue with Enter and shows it at once, in front of the done ones', async () => {
    const { el, field, rows, add, posts } = await render({ 'GET /projects/FLT/issues': page([loop, token]), 'POST /projects/FLT/issues': { status: 201, body: crew } });
    await add('Crew switcher in the header');
    expect(posts()).toEqual([{ id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7/), title: 'Crew switcher in the header' }]);
    expect(rows()).toEqual(['FLT-449 Sign-in loop with single sign-on In progress M', 'FLT-451 Crew switcher in the header To do', 'FLT-450 Token expiry on a cold start Done']);
    expect([field().value, el.querySelector('[role="status"]')?.textContent?.trim()]).toEqual(['', 'Added FLT-451.']);
  });
  it('sends the same id again when the first try failed', async () => {
    const { field, add, posts } = await render({ 'GET /projects/FLT/issues': page([]), 'POST /projects/FLT/issues': ['offline', { status: 201, body: crew }] });
    await add('Crew switcher in the header');
    expect([TestBed.inject(ToastService).message(), field().value]).toEqual(['The issue was not added. Press Enter to try again.', 'Crew switcher in the header']);
    await add('Crew switcher in the header');
    await add('Keyboard shortcuts on the board');
    const [first, second, third] = posts();
    expect([second?.id, field().value]).toEqual([first?.id, '']);
    expect(third?.id).not.toBe(first?.id);
  });
  it.each([
    [page([]), 'No issues yet. Add the first one above.'],
    [{ status: 500, body: '' }, 'The issues could not be loaded. Reload the page to try again.'],
  ] as const)('says when there is nothing to show', async (reply, sentence) => {
    expect((await render({ 'GET /projects/FLT/issues': reply })).el.textContent).toContain(sentence);
  });
  it('says when the project is not there', async () => {
    const notFound = { status: 404, body: { statusCode: 404, code: 'project_not_found', message: 'Project not found' } };
    const { el } = await render({ 'GET /projects/FLT': notFound, 'GET /projects/FLT/issues': notFound });
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Project not found');
  });
});
```

In `app.config.spec.ts`, the route list gains `['projects/:key', 'resolver', 1, true]` after `projects/new` (the test maps a function title to `'resolver'`), and one more test calls that resolver: `TestBed.runInInjectionContext(() => title({ paramMap: convertToParamMap({ key: 'FLT' }) } as never, {} as never))` is `'FLT – wilco'`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test`
Expected: FAIL. `./issue-list-page` and `./testing` do not exist.

- [ ] **Step 3: Implement the fixtures, the store, the page and the route**

As the description above the listing says. The page loads through an `effect` on `key()` that calls `store.load`; the store's own `PendingTasks.run` is what `whenStable()` waits for, for loading, "Show more" and the add field alike. Every string is wrapped for translation, the placeholder and the labels included, and "Added FLT-12." is one message with the key as a placeholder.

- [ ] **Step 4: Run the tests, the linter and the build**

Run: `pnpm run test:tokens && pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web typecheck && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, without a budget warning. The "Initial total" stays under 400 kB (the web check measured 331.73 kB after Task 10 and 350.39 kB after Task 13) and no component style passes 4 kB; if one does, move its layout into shared classes or split the component, and report the sizes.

- [ ] **Step 5: Look at it**

Run `docker compose up -d --wait --build`, open `http://localhost:3000` with the browser console open and sign in as `anna@example.com` (`Anna K.`). Open a project (create one if there is none), see the empty state, add five issues with the field and the keyboard alone, and give two of them a size, a high priority and an assignee through the API (`curl -X PATCH` to `/api/v1/issues/<key>` with the browser's session cookie, `Origin: http://localhost:3000` and the body `{ "version": 1, "size": "M", "priority": "high", "assigneeId": "<Anna's id from /api/v1/me>" }`), since the issue page edits them only from Task 13. Take screenshots of the list in light and dark and compare the rows and the add field with `docs/design/beacon/backlog-light.png` and `backlog-dark.png`: icon, key with the quiet prefix, title weight, size chip, face, and the 44 px rows. Stop the `app` container (`docker compose stop app`), try to add an issue, see the toast and the title kept, start it again (`docker compose start app`), press Enter again and see exactly one new row. The console must show no Content-Security-Policy violation. Finish with `docker compose down`. Report what was checked and attach the screenshots.

- [ ] **Step 6: Checkpoint**

Files: `apps/web/**`. Suggested message: `feat(web): add the issue list with quick add`.

---

### Task 12: Web: the issue page, its Markdown and its activity

This task builds the page as a reader sees it. Task 13 makes its fields editable.

**Files:**
- Create: `apps/web/src/app/issues/markdown.ts`, `apps/web/src/app/issues/markdown-view.ts`, `apps/web/src/app/issues/issue.store.ts`, `apps/web/src/app/issues/activity-list.ts`, `activity-list.html`, `apps/web/src/app/issues/issue-page.ts`, `issue-page.html`
- Modify: `apps/web/package.json` (dependency `marked` 18.2.1), `pnpm-lock.yaml`, `pnpm-workspace.yaml` (only if pnpm adds a `minimumReleaseAgeExclude` entry), `apps/web/src/app/app.routes.ts`, `apps/web/src/styles.css` (`.prose`)
- Test: `apps/web/src/app/issues/markdown.spec.ts`, `markdown-view.spec.ts`, `activity-list.spec.ts`, `issue-page.spec.ts`, `apps/web/src/app/app.config.spec.ts`

**Interfaces:**
- Consumes: `ApiClient`, `fakeServer`, `Reply`, `FLEET`, `status`, `type`, `fleetIssue`, `ANNA`, `SessionClient`, `SessionStore`, the parts of Task 9, `Face`, `issueSchema`, `projectDetailSchema`, `historyPageSchema`, `Issue`, `ProjectDetail`, `Status`, `HistoryEntry`, `HistoryChange`, `Via`, `signedIn`.
- Produces in `issues/markdown.ts`: `renderMarkdown(source: string): string`, GitHub-flavoured Markdown to HTML, with raw HTML in the source turned into escaped text, a task item's checkbox turned into the text `[x] ` or `[ ] ` (the sanitizer would drop an `<input>` and lose the state), and an image whose address is not `https:` turned into its escaped alt text (a `javascript:` source would otherwise become `unsafe:javascript:` and log a Content-Security-Policy violation for `img-src`).
- Produces `MarkdownView` (selector `app-markdown`, input `source: string`, required): `<div class="prose" [innerHTML]="html()">`, so Angular's sanitizer has the last word (decision 23).
- Produces `ActivityList` (selector `app-activity-list`, inputs `entries: HistoryEntry[]` and `statuses: Status[]`, both required): an `<ol aria-label="Activity">`, newest first as given.
- Produces `IssueStore`, provided by the page: `readonly issue: Signal<Issue | null>`, `readonly project: Signal<ProjectDetail | null>`, `readonly history: Signal<HistoryEntry[]>`, `readonly historyCursor: Signal<string | null>`, `readonly state: Signal<'loading' | 'ready' | 'missing' | 'failed'>`, `load(key: string): Promise<void>` (`GET /issues/<key>`, then `GET /projects/<projectKey>` and `GET /issues/<key>/history`; a 404 is `missing`), `moreHistory(): Promise<void>` (`GET /issues/<key>/history?cursor=<encoded>`, appended). Every method runs its requests inside `inject(PendingTasks).run(...)`.
- Produces `IssuePage` with the input `key: string`, on the route `issues/:key` (after `projects/:key`, with `canActivate: [signedIn]`, loaded with `loadComponent`, title a `ResolveFn<string>` giving `<key> – wilco`).

An activity entry is an `<li>` with the actor's `Face` (22 px), a first row with the actor's name in `<b class="who">` (a null actor is "System"), the entry's first change as a `<span class="line">`, the channel in plain words in `<span class="via">` (`var(--text3)`, 12 px) and the time in a `<time>` in `.mono` on the right, then one `<p class="line">` per further change, and a `<blockquote>` with the note under the line that carries it (`var(--canvas)`, radius 8 px, padding 8 px 14 px, as in the mockup). The wording is decision 24's, one translatable message per phrase with its values as placeholders:

| Change | Line |
|---|---|
| `created` | created this issue |
| `transitioned` | moved this from `<glyph>` A to `<glyph>` B (the names in weight 600; each glyph is the `StatusGlyph` of the status with that id in `statuses`, `st-todo` when there is none) |
| `resolution`, none before | set the resolution to X |
| `resolution`, none after | cleared the resolution |
| `title` | changed the title from “A” to “B” |
| `description` | changed the description |
| `type` | changed the type from A to B |
| `assignee` | assigned this to A / unassigned this from A / reassigned this from A to B |
| `priority` | changed the priority from A to B, with the names Highest, High, Medium, Low, Lowest |
| `size` | set the size to A / changed the size from A to B / cleared the size |
| `labels` | changed the labels |

The channels: `web` web, `api` API, `mcp` over MCP, `email` by email, `form` through the form, `automation` automation, `import` imported. Times use `DatePipe` with `EEE d MMM, HH:mm`.

The page, from `issue-light.html` with only the parts of phase 1 (spec section 17): a main column and a 340 px rail. The main column has a line with `TypeIcon` and `IssueKey` (13 px), the `<h1 class="page-title">` with the title, a row with the status as a `.pill .pill-outline` holding `StatusGlyph` and the name, and "Assigned to" with the assignee's `Face` and name (or "Unassigned"); then a `.card` "Description" (`<h2>`, 14 px, 600) with `MarkdownView` or "No description." in `var(--text3)`; then "Activity" (`<h2>`), the lead "Every change is kept with who made it, when and how. Entries cannot be edited or deleted.", a `.card` with `ActivityList`, and "Show earlier changes" (`.pill .pill-outline`) when `historyCursor()` is set. The rail is a panel (`var(--panel)`, `var(--panel-shadow)`, radius 12 px, padding 16 px 20 px 18 px) with the `<h2>` "Details" and a `<dl>` in a grid of 96 px and the rest, rows at least 28 px, 13 px text, the terms in `var(--text2)`: Status (glyph and name), Assignee (face and name, or "Unassigned"), Reporter (face and name), Type (icon and name), Priority (`PriorityGlyph` with `always` and the name), Size (`SizeChip`, or "None"), Labels (joined with `, `, or "None"), Created (`EEE d MMM`, `.mono`). `missing`: `<h1>` "Issue not found", "There is no issue with this key, or you cannot see it." and a link "All projects". `failed`: "The issue could not be loaded. Reload the page to try again." with `role="alert"`.

`.prose` in `src/styles.css` sets the rendered description in the body type (14 px on 22 px, `var(--text)`): headings at 16 and 14 px weight 600 with 12 px above, paragraphs and lists with 8 px between, lists indented 20 px, `code` and `pre` in `var(--font-mono)` on `var(--canvas)` with radius 6 px, tables with `var(--hairline2)` lines, `blockquote` like the activity note, links underlined in `var(--text)`, images at most 100% wide, and `overflow-wrap: anywhere`, so that a 5,000-character word stays inside the card.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/app/issues/markdown.spec.ts
it('renders GitHub-flavoured Markdown', () => {
  const html = renderMarkdown('# Steps\n\n1. Sign in\n2. Wait an hour\n\n| Expected | Actual |\n|---|---|\n| board | sign-in |\n\n~~old~~ **bold** https://example.com');
  for (const part of ['<h1>Steps</h1>', '<ol>', '<table>', '<del>old</del>', '<strong>bold</strong>', '<a href="https://example.com">']) expect(html).toContain(part);
});
it('shows raw HTML as text instead of passing it on', () => {
  const html = renderMarkdown('<div onclick="steal()">Hi</div>\n\nInline <b>bold</b> text');
  expect(html).not.toMatch(/<div|<b>/);
  expect(html).toContain('&lt;div onclick=&quot;steal()&quot;&gt;Hi&lt;/div&gt;');
  expect(html).toContain('&lt;b&gt;bold&lt;/b&gt;');
});
it('keeps the state of a task list as text, and drops images that are not https', () => {
  const html = renderMarkdown('- [x] done\n- [ ] open\n\n![map](https://example.com/map.png) ![bad](javascript:alert(2)) ![plain](http://example.com/a.png)');
  expect(html).toContain('<li>[x] done</li>');
  expect(html).toContain('<li>[ ] open</li>');
  expect(html).toContain('<img src="https://example.com/map.png" alt="map">');
  expect(html).not.toMatch(/javascript:|http:\/\/example|<input/);
});
```

```ts
// apps/web/src/app/issues/markdown-view.spec.ts
// Angular's sanitizer warns on the console in development mode whenever it removes something. Those warnings are expected here: the spy keeps them out of the output, and the tests assert that only the two known ones appear.
const KNOWN_WARNINGS = ['sanitizing unsafe URL value', 'sanitizing HTML stripped some content'];
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  expect(warn.mock.calls.filter(([message]) => !KNOWN_WARNINGS.some((known) => String(message).includes(known)))).toEqual([]);
  vi.restoreAllMocks();
});
async function render(source: string): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(MarkdownView);
  fixture.componentRef.setInput('source', source);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

it('never lets script, handlers or script addresses into the page', async () => {
  const el = await render(['[click](javascript:alert(1))', '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '![x](javascript:alert(2))', '<a href="javascript:alert(3)">a</a>'].join('\n\n'));
  const attributes = [...el.querySelectorAll('*')].flatMap((node) => [...node.attributes].map((attribute) => [attribute.name, attribute.value] as const));
  expect(el.querySelector('script')).toBeNull();
  expect(attributes.filter(([name]) => name.startsWith('on'))).toEqual([]);
  expect(attributes.filter(([name, value]) => (name === 'href' || name === 'src') && /^\s*javascript:/i.test(value))).toEqual([]);
  expect(el.textContent).toContain('<script>alert(1)</script>'); // shown as text
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('sanitizing unsafe URL value javascript:alert(1)'));
});
it('shows https images only, and keeps the state of a task list readable', async () => {
  const el = await render('![map](https://example.com/map.png)\n\n![bad](javascript:alert(2))\n\n- [x] call the crew\n- [ ] check the tablet');
  expect([...el.querySelectorAll('img')].map((image) => image.getAttribute('src'))).toEqual(['https://example.com/map.png']);
  expect([...el.querySelectorAll('li')].map((item) => item.textContent?.trim())).toEqual(['[x] call the crew', '[ ] check the tablet']);
  expect(el.querySelector('input')).toBeNull();
});
it('keeps nested lists, code, tables and long lines, with no inline style or handler', async () => {
  const el = await render('- one\n  - two\n\n```ts\nconst a = 1 < 2;\n```\n\n| a | b |\n|:-|-:|\n| 1 | 2 |\n\n' + 'x'.repeat(5000));
  expect([el.querySelectorAll('ul ul li').length, el.querySelector('pre code')?.textContent, el.querySelectorAll('td').length]).toEqual([1, 'const a = 1 < 2;\n', 2]);
  expect(el.querySelector('[style], script, iframe, style')).toBeNull();
  expect(el.textContent).toContain('x'.repeat(5000));
});
```

```ts
// apps/web/src/app/issues/activity-list.spec.ts
const ANNA_REF = { id: ANNA.user.id, name: 'Anna K.', image: null };
const entry = (changes: HistoryChange[], extra: Partial<HistoryEntry> = {}): HistoryEntry => ({ requestId: '019aa0c0-0000-7000-8000-000000000600', occurredAt: '2026-11-19T10:48:00.000Z', actor: ANNA_REF, via: 'web', changes, ...extra });
const change = (kind: HistoryChange['kind'], field: string | null, oldDisplay: string | null = null, newDisplay: string | null = null, oldId: string | null = null, newId: string | null = null): HistoryChange => ({ kind, field, oldId, newId, oldDisplay, newDisplay });

async function render(entries: HistoryEntry[]) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [{ provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }] });
  const fixture = TestBed.createComponent(ActivityList);
  fixture.componentRef.setInput('entries', entries);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (selector: string) => [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
  return { el, text };
}

describe('ActivityList', () => {
  it.each([
    [change('created', null), 'created this issue'],
    [change('transitioned', 'status', 'To do', 'In progress', status('To do').id, status('In progress').id), 'moved this from To do to In progress'],
    [change('field_changed', 'resolution', null, 'Duplicate'), 'set the resolution to Duplicate'],
    [change('field_changed', 'resolution', 'Duplicate', null), 'cleared the resolution'],
    [change('field_changed', 'title', 'Sign-in loop', 'Sign-in loop on tablets'), 'changed the title from “Sign-in loop” to “Sign-in loop on tablets”'],
    [change('field_changed', 'description'), 'changed the description'],
    [change('field_changed', 'type', 'Task', 'Bug'), 'changed the type from Task to Bug'],
    [change('field_changed', 'assignee', null, 'Piotr'), 'assigned this to Piotr'],
    [change('field_changed', 'assignee', 'Piotr', null), 'unassigned this from Piotr'],
    [change('field_changed', 'assignee', 'Piotr', 'Jan S.'), 'reassigned this from Piotr to Jan S.'],
    [change('field_changed', 'priority', 'medium', 'high'), 'changed the priority from Medium to High'],
    [change('field_changed', 'size', null, 'M'), 'set the size to M'],
    [change('field_changed', 'size', 'M', 'L'), 'changed the size from M to L'],
    [change('field_changed', 'size', 'L', null), 'cleared the size'],
    [change('field_changed', 'labels', 'auth', 'auth, tablet'), 'changed the labels'],
  ])('says %j as %j', async (one, line) => {
    expect((await render([entry([one])])).text('.line')).toEqual([line]);
  });
  it('shows who, how and when once per save, one line per change, and the note as a quote', async () => {
    const moved = change('transitioned', 'status', 'In QA', 'Reopened', status('In QA').id, status('Reopened').id);
    const { el, text } = await render([entry([{ ...moved, note: 'Still loops on the tablet build.' }, change('field_changed', 'resolution', 'Duplicate', null)], { via: 'mcp' })]);
    expect([text('.who'), text('.line'), text('.via'), text('time'), text('blockquote')]).toEqual([['Anna K.'], ['moved this from In QA to Reopened', 'cleared the resolution'], ['over MCP'], ['Thu 19 Nov, 10:48'], ['Still loops on the tablet build.']]);
    expect([...el.querySelectorAll('.line app-status-glyph svg')].map((glyph) => glyph.getAttribute('data-glyph'))).toEqual(['st-inqa', 'st-reopened']);
    expect(el.querySelector('ol')?.getAttribute('aria-label')).toBe('Activity');
  });
  it.each([['web', 'web'], ['api', 'API'], ['mcp', 'over MCP'], ['email', 'by email'], ['form', 'through the form'], ['automation', 'automation'], ['import', 'imported']] as const)('names the channel %s as %j', async (via, words) => {
    expect((await render([entry([change('created', null)], { via })])).text('.via')).toEqual([words]);
  });
});
```

```ts
// apps/web/src/app/issues/issue-page.spec.ts
const ok = (body: unknown): Reply => ({ status: 200, body });
const PIOTR_REF = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const issue = fleetIssue({ description: '# Steps\n\n1. Sign in on a tablet', assignee: PIOTR_REF, priority: 'high', size: 'M', labels: ['auth', 'tablet'] });
const created: HistoryEntry = { requestId: '019aa0c0-0000-7000-8000-000000000600', occurredAt: '2026-11-10T09:00:00.000Z', actor: { id: ANNA.user.id, name: 'Anna K.', image: null }, via: 'web', changes: [{ kind: 'created', field: null, oldId: null, newId: null, oldDisplay: null, newDisplay: null }] };
const titled: HistoryEntry = { ...created, requestId: '019aa0c0-0000-7000-8000-000000000601', occurredAt: '2026-11-12T09:00:00.000Z', changes: [{ kind: 'field_changed', field: 'title', oldId: null, newId: null, oldDisplay: 'Sign-in loop', newDisplay: issue.title }] };

async function render(routes: Record<string, Reply | readonly Reply[]> = {}) {
  const server = fakeServer({ 'GET /issues/FLT-449': ok(issue), 'GET /projects/FLT': ok(FLEET), 'GET /issues/FLT-449/history': ok({ items: [titled], nextCursor: 'c1' }), 'GET /issues/FLT-449/history?cursor=c1': ok({ items: [created], nextCursor: null }), ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } }, { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }] });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssuePage);
  fixture.componentRef.setInput('key', 'FLT-449');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  return { fixture, el, server, text };
}

describe('IssuePage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows the key, the title, the status, the assignee and the description', async () => {
    const { el, text } = await render();
    expect([text(el.querySelector('app-issue-key')), text(el.querySelector('h1')), text(el.querySelector('.prose h1'))]).toEqual(['FLT-449', 'Sign-in loop with single sign-on', 'Steps']);
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain('Assigned to Piotr');
  });
  it('lists the details in the rail', async () => {
    const { el, text } = await render();
    const terms = [...el.querySelectorAll('dt')].map((term) => [text(term), text(term.nextElementSibling)]);
    expect(terms).toEqual([['Status', 'To do'], ['Assignee', 'Piotr'], ['Reporter', 'Anna K.'], ['Type', 'Bug'], ['Priority', 'High'], ['Size', 'M'], ['Labels', 'auth, tablet'], ['Created', 'Tue 10 Nov']]);
  });
  it('shows the activity newest first, and earlier changes on request', async () => {
    const { el, fixture, text } = await render();
    const lines = () => [...el.querySelectorAll('ol[aria-label="Activity"] .line')].map(text);
    expect(lines()).toEqual(['changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”']);
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Show earlier changes')?.click();
    await fixture.whenStable();
    expect(lines()).toEqual(['changed the title from “Sign-in loop” to “Sign-in loop with single sign-on”', 'created this issue']);
  });
  it('says when the issue is not there', async () => {
    const { el, text } = await render({ 'GET /issues/FLT-449': { status: 404, body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' } } });
    expect(text(el.querySelector('h1'))).toBe('Issue not found');
  });
});
```

In `app.config.spec.ts`, the route list gains `['issues/:key', 'resolver', 1, true]` after `projects/:key`, and the resolver test checks `FLT-449 – wilco` for it too.

The web check ran `markdown.spec.ts` and `markdown-view.spec.ts` under jsdom with marked's default renderer for checkboxes and images: the sanitizer turned `javascript:` into `unsafe:javascript:`, dropped the task list's `<input>`, kept `class="language-ts"` and table `align` attributes, and logged the two known warnings. The task-list and image tests and the console spy were added after that check, and the renderer overrides they rely on were run against marked 18.2.1 in a scratch install (`<li>[x] done</li>`, alt text for `javascript:` and `http:` images). If a test here fails for a reason this paragraph does not foresee, stop and report with the output; do not loosen the assertions, and do not add a sanitizer library.

- [ ] **Step 2: Run them to see them fail**

Run: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && pnpm --filter @wilco/web add marked@18.2.1 --save-exact && pnpm --filter @wilco/web test`
Expected: `marked` installs (pnpm adds no `minimumReleaseAgeExclude` entry for it), and the tests FAIL: the new modules do not exist.

- [ ] **Step 3: Implement `renderMarkdown` and `MarkdownView`**

One module-level instance, and `renderMarkdown` returns `markdown.parse(source, { async: false })`: `parse` is typed `string` only with `async: false` at the call site.

```ts
const markdown = new Marked({
  gfm: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
    checkbox: ({ checked }) => (checked ? '[x] ' : '[ ] '),
    image: ({ href, text }) => (/^https:\/\//i.test(href) ? false : escapeHtml(text)), // false: marked's own <img>
  },
});
```

`escapeHtml` replaces `&`, `<`, `>`, `"` and `'` with `&amp;`, `&lt;`, `&gt;`, `&quot;` and `&#39;`. Nothing else touches the output: Angular's sanitizer removes what is left (a `javascript:` link address becomes `unsafe:javascript:`), and in development mode it logs a warning when it does, which the spec's spy expects. Do not use `bypassSecurityTrustHtml` anywhere.

- [ ] **Step 4: Implement `ActivityList`, `IssueStore`, `IssuePage` and the route**

As the description above the listing says. The page loads through an `effect` on `key()`, like the issue list, and the store's own `PendingTasks.run` is what `whenStable()` waits for. The store asks for the project and the history at the same time once it has the issue, and a failure of either leaves the page `failed`.

- [ ] **Step 5: Run the tests, the linter and the build**

Run: `pnpm run test:tokens && pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web typecheck && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, without a budget warning. The "Initial total" stays under 400 kB (the web check measured 331.73 kB after Task 10 and 350.39 kB after Task 13) and no component style passes 4 kB; if one does, move its layout into shared classes or split the component, and report the sizes. In the build output, `marked` is in a lazy chunk, not in the initial bundle.

- [ ] **Step 6: Look at it**

Run `docker compose up -d --wait --build`, open `http://localhost:3000` with the browser console open, sign in as `anna@example.com` (`Anna K.`), and open an issue from the list. Give it a description with a heading, a numbered list, a table, a link, an `https` image, a line with `<b>raw</b>`, a task list with one item done, an image with a `javascript:` address and a `[link](javascript:alert(1))` through the API (`curl -X PATCH` as in Task 11), and change its title and its status once each (`PATCH` and `POST .../transition`) so that the activity has three entries. Take screenshots of the page in light and dark, and compare the header, the description card, the activity rows and the Details rail with `docs/design/beacon/issue-light.png` and `issue-dark.png`, leaving out what phase 1 does not build. `<b>raw</b>` shows as text, the task list shows `[x]` and `[ ]`, the `javascript:` image shows its alt text, the script link does nothing when clicked, and the console shows no Content-Security-Policy violation (the image loads under `img-src https:`). Finish with `docker compose down`. Report what was checked and attach the screenshots.

- [ ] **Step 7: Checkpoint**

Files: `apps/web/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` if pnpm changed it. Suggested message: `feat(web): add the issue page with its description and activity`.

---

### Task 13: Web: editing on the issue page, the move panel and conflicts

**Files:**
- Create: `apps/web/src/app/issues/move-panel.ts`, `move-panel.html`
- Modify: `apps/web/src/app/issues/issue.store.ts`, `apps/web/src/app/issues/issue-page.ts`, `issue-page.html`
- Test: `apps/web/src/app/issues/issue.store.spec.ts`, `apps/web/src/app/issues/move-panel.spec.ts`, `apps/web/src/app/issues/issue-page.spec.ts` (changed and added to)

**Interfaces:**
- Consumes: everything Task 12 produces, `ToastService`, `SessionStore.can`, `userListSchema`, `UserListItem`, `UpdateIssue`, `Status`, the CDK menu as the user menu uses it, `.menu-panel`, `.menu-item`.
- Produces on `IssueStore`:

```ts
readonly people: Signal<UserListItem[]>; // the people who are not disabled, from GET /users, loaded with the issue
update(change: Omit<UpdateIssue, 'version'>): Promise<boolean>;
move(toStatusId: string, extra: { resolution?: string; note?: string }): Promise<boolean>;
```
- Produces `MovePanel` (selector `app-move-panel`): input `status: Status` (the target, required), outputs `confirmed: { resolution?: string; note?: string }` and `cancelled: void`.

How a change is saved (decision 17 and the decisions file's "optimistic update with rollback"):

1. The change is applied to `issue()` at once: the fields as sent, `typeId` as the project's type, `assigneeId` as the person from `people()` (or `null`), a move as the target status with the resolution sent or `null`.
2. Changes are sent one after another: each waits until the one before has answered and sends the `version` of the last answer, so that a person's own quick edits never conflict with each other. An answer replaces `issue()` when nothing else is waiting, and otherwise only sets its `version`. Each success reloads the first page of the history, and that reload is awaited inside the same queued step, so a later change is sent, and its history read, only after it.
3. A 409 `version_conflict` loads the issue and the history again and shows the toast "This issue changed while you were editing. Your change was not saved." Any other failure puts back the last issue the server sent and shows "Your change was not saved. Try again." Either way the changes still waiting are dropped (their local effect goes with the reload or the rollback) and every pending call answers `false`.

What becomes editable on the page, for a person for whom `can('update', 'Issue')` (and `can('transition', 'Issue')` for the status); for anyone else the page stays as Task 12 left it:

- **Title.** A button inside the `<h1>`, styled as the heading, that turns into a text field labelled "Title" (`maxlength="255"`, focused, its text selected). Enter or leaving the field saves when the trimmed text is not blank and differs; Escape, or a blank or unchanged text, puts the button back without a request. Focus returns to the button.
- **Status.** The status pill becomes a CDK menu trigger (`aria-haspopup="menu"`) listing `issue().transitions` as `menuitem`s, each with the target's glyph and the transition's name. Choosing one opens `MovePanel` under the header row for that status; nothing is sent until "Move".
- **Move panel.** A `<section class="card">` labelled "Move to <status>" (`aria-labelledby` its heading "Move to `<glyph>` Closed"): when the status has resolutions, a `<fieldset>` with the `<legend>` "Resolution" and one radio per resolution; a text area "Note (optional)" (`maxlength="2000"`); "Move" (`.pill .ink`) and "Cancel" (`.pill .pill-outline`). It focuses its first control when it opens. "Move" without a resolution where one is needed shows "Choose a resolution." under the fieldset and sends nothing; otherwise it emits `confirmed` with the resolution and the trimmed note, each left out when there is none. "Cancel" and Escape emit `cancelled`. After either, focus returns to the status button.
- **Details rail.** Assignee, Type, Priority and Size become CDK menu triggers showing their current value, with `menuitemradio`s: "Unassigned" and `people()` with their faces; the project's types with their icons; the five priorities with their glyphs; "None", XS, S, M, L, XL. Labels becomes a `.field` labelled "Labels" holding the labels joined with `, `: Enter or leaving it saves the list split on commas, trimmed, blanks and repeats dropped, when it differs.
- **Description.** "Edit" (`.pill .pill-outline`) in the card's heading row turns the rendered text into a text area labelled "Description" (`maxlength="50000"`, 12 rows, `var(--font-mono)`) with "Save" (`.pill .ink`) and "Cancel". Save sends the text when it differs.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/app/issues/issue.store.spec.ts
const ok = (body: unknown): Reply => ({ status: 200, body });
const PEOPLE = [
  { ...ANNA.user, organisationRole: 'Owner', disabledAt: null },
  { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', email: 'piotr@example.com', image: null, avatar: null, organisationRole: 'Member', disabledAt: null },
  { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', email: 'jan@example.com', image: null, avatar: null, organisationRole: 'Member', disabledAt: '2026-11-18T09:00:00.000Z' },
];
const fresh = fleetIssue({ version: 5, title: 'Sign-in loop, as Piotr left it' });

async function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer({ 'GET /issues/FLT-449': [ok(fleetIssue()), ok(fresh)], 'GET /projects/FLT': ok(FLEET), 'GET /issues/FLT-449/history': ok({ items: [], nextCursor: null }), 'GET /users': ok(PEOPLE), ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({ providers: [provideRouter([]), IssueStore, { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } }] });
  const store = TestBed.inject(IssueStore);
  await store.load('FLT-449');
  const writes = () => server.calls.filter((call) => call.method !== 'GET');
  return { store, server, writes, toast: () => TestBed.inject(ToastService).message() };
}

describe('IssueStore', () => {
  afterEach(() => vi.restoreAllMocks());
  it('knows the people who can be assigned', async () => {
    expect((await setup({})).store.people().map((person) => person.name)).toEqual(['Anna K.', 'Piotr']);
  });
  it("applies a change at once and keeps the server's answer", async () => {
    const answer = fleetIssue({ version: 4, title: 'Sign-in loop on tablets', updatedAt: '2026-11-20T08:00:00.000Z' });
    const { store, writes } = await setup({ 'PATCH /issues/FLT-449': ok(answer) });
    const saving = store.update({ title: 'Sign-in loop on tablets', assigneeId: PEOPLE[1]?.id ?? null });
    expect([store.issue()?.title, store.issue()?.assignee?.name]).toEqual(['Sign-in loop on tablets', 'Piotr']);
    expect(await saving).toBe(true);
    expect(store.issue()).toEqual(answer);
    expect(writes()).toEqual([{ method: 'PATCH', path: '/issues/FLT-449', body: { version: 3, title: 'Sign-in loop on tablets', assigneeId: PEOPLE[1]?.id } }]);
  });
  it('sends one change after another, each with the version the one before got back', async () => {
    const { store, writes } = await setup({ 'PATCH /issues/FLT-449': [ok(fleetIssue({ version: 4, title: 'A' })), ok(fleetIssue({ version: 5, title: 'A', priority: 'high' }))] });
    expect(await Promise.all([store.update({ title: 'A' }), store.update({ priority: 'high' })])).toEqual([true, true]);
    expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([3, 4]);
    expect(store.issue()).toMatchObject({ version: 5, title: 'A', priority: 'high' });
  });
  it('moves at once, with the resolution and the note', async () => {
    const closed = status('Closed');
    const { store, writes } = await setup({ 'POST /issues/FLT-449/transition': ok(fleetIssue({ version: 4, status: closed, resolution: 'Duplicate' })) });
    const moving = store.move(closed.id, { resolution: 'Duplicate', note: 'Same as FLT-450.' });
    expect([store.issue()?.status.name, store.issue()?.resolution]).toEqual(['Closed', 'Duplicate']);
    await moving;
    expect(writes()).toEqual([{ method: 'POST', path: '/issues/FLT-449/transition', body: { version: 3, toStatusId: closed.id, resolution: 'Duplicate', note: 'Same as FLT-450.' } }]);
  });
  it('puts the old value back and says so when the change fails', async () => {
    const { store, toast } = await setup({ 'PATCH /issues/FLT-449': 'offline' });
    expect(await store.update({ title: 'Lost' })).toBe(false);
    expect([store.issue()?.title, toast()]).toEqual(['Sign-in loop with single sign-on', 'Your change was not saved. Try again.']);
  });
  it('reloads and says so when somebody else changed the issue first', async () => {
    const conflict = { status: 409, body: { statusCode: 409, code: 'version_conflict', message: 'This issue has changed since you loaded it.', version: 5 } };
    const { store, server, toast } = await setup({ 'POST /issues/FLT-449/transition': conflict, 'PATCH /issues/FLT-449': ok(fresh) });
    expect(await Promise.all([store.move(status('In progress').id, {}), store.update({ priority: 'low' })])).toEqual([false, false]);
    expect([store.issue(), toast()]).toEqual([fresh, 'This issue changed while you were editing. Your change was not saved.']);
    expect(server.calls.filter((call) => call.method === 'PATCH')).toEqual([]); // the waiting change was dropped
    expect(server.calls.filter((call) => call.path === '/issues/FLT-449/history')).toHaveLength(2);
  });
});
```

```ts
// apps/web/src/app/issues/move-panel.spec.ts
async function render(target: Status) {
  const fixture = TestBed.createComponent(MovePanel);
  fixture.componentRef.setInput('status', target);
  const confirmed = vi.fn();
  const cancelled = vi.fn();
  fixture.componentInstance.confirmed.subscribe(confirmed);
  fixture.componentInstance.cancelled.subscribe(cancelled);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (name: string) => {
    [...el.querySelectorAll('button')].find((button) => button.textContent?.trim() === name)?.click();
    await fixture.whenStable();
  };
  const note = el.querySelector('textarea') as HTMLTextAreaElement;
  return { fixture, el, confirmed, cancelled, press, note, radios: () => [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')] };
}

describe('MovePanel', () => {
  it('asks for a resolution only when the status has one', async () => {
    expect((await render(status('In progress'))).radios()).toEqual([]);
    const closed = await render(status('Closed'));
    expect(closed.radios().map((radio) => radio.value)).toEqual(['Duplicate', "Won't do", 'No repro']);
    expect(document.activeElement).toBe(closed.radios()[0]);
  });
  it('sends the move with the resolution and the note', async () => {
    const { el, confirmed, press, note, radios } = await render(status('Closed'));
    await press('Move');
    expect([confirmed.mock.calls.length, el.textContent]).toEqual([0, expect.stringContaining('Choose a resolution.')]);
    radios()[0]?.click();
    note.value = '  Same as FLT-450. ';
    note.dispatchEvent(new Event('input'));
    await press('Move');
    expect(confirmed).toHaveBeenCalledWith({ resolution: 'Duplicate', note: 'Same as FLT-450.' });
    const plain = await render(status('In progress'));
    await plain.press('Move');
    expect(plain.confirmed).toHaveBeenCalledWith({});
  });
  it('cancels without sending anything', async () => {
    const { fixture, confirmed, cancelled, press, note } = await render(status('Done'));
    await press('Cancel');
    note.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect([cancelled.mock.calls.length, confirmed.mock.calls.length]).toEqual([2, 0]);
  });
});
```

```ts
// apps/web/src/app/issues/issue-page.spec.ts: change one line of Task 12's 'lists the details in the rail', because Labels is now a text field for a person who may edit
    const terms = [...el.querySelectorAll('dt')].map((term) => [text(term), text(term.nextElementSibling) || term.nextElementSibling?.querySelector('input')?.value]);
```

```ts
// apps/web/src/app/issues/issue-page.spec.ts: add, using render, ok, issue and PIOTR_REF from Task 12
const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const menuItems = () => [...(menu()?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? [])];
const writes = (server: { calls: Call[] }) => server.calls.filter((call) => call.method !== 'GET').map((call) => [call.method, call.path, call.body]);

describe('IssuePage editing', () => {
  afterEach(() => vi.restoreAllMocks());
  it('edits the title in place with Enter and cancels with Escape', async () => {
    const { el, fixture, server } = await render({ 'PATCH /issues/FLT-449': ok({ ...issue, version: 4, title: 'Sign-in loop on tablets' }), 'GET /users': ok([]) });
    const title = () => el.querySelector('h1 button') as HTMLButtonElement;
    const edit = async (text: string, key: string) => {
      title().click();
      await fixture.whenStable();
      const input = el.querySelector<HTMLInputElement>('input[aria-label="Title"]') as HTMLInputElement;
      expect(document.activeElement).toBe(input);
      input.value = text;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await fixture.whenStable();
    };
    await edit('Sign-in loop on tablets', 'Enter');
    await edit('Something else', 'Escape');
    expect([title().textContent?.trim(), document.activeElement]).toEqual(['Sign-in loop on tablets', title()]);
    expect(writes(server)).toEqual([['PATCH', '/issues/FLT-449', { version: 3, title: 'Sign-in loop on tablets' }]]);
  });
  it('offers only the moves the workflow allows, and moves through the panel', async () => {
    const allowed = FLEET.transitions.filter((transition) => ['In progress', 'Closed'].includes(transition.name));
    const closed = status('Closed');
    const { el, fixture, server } = await render({ 'GET /issues/FLT-449': ok({ ...issue, transitions: allowed }), 'POST /issues/FLT-449/transition': ok({ ...issue, version: 4, status: closed, resolution: 'Duplicate', transitions: [] }), 'GET /users': ok([]) });
    el.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.click(); // the status pill comes first
    await fixture.whenStable();
    expect(menuItems().map((item) => item.textContent?.trim())).toEqual(['In progress', 'Closed']);
    menuItems()[1]?.click();
    await fixture.whenStable();
    el.querySelector<HTMLInputElement>('app-move-panel input[value="Duplicate"]')?.click();
    [...el.querySelectorAll('app-move-panel button')].find((button) => button.textContent?.trim() === 'Move')?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();
    expect(writes(server)).toEqual([['POST', '/issues/FLT-449/transition', { version: 3, toStatusId: closed.id, resolution: 'Duplicate' }]]);
    expect([el.querySelector('app-move-panel'), el.querySelector('dd')?.textContent?.trim()]).toEqual([null, 'Closed']);
  });
  it('sets the assignee and the priority from the rail, and edits the labels', async () => {
    const people = [{ ...ANNA.user, organisationRole: 'Owner', disabledAt: null }];
    const { el, fixture, server } = await render({ 'GET /users': ok(people), 'PATCH /issues/FLT-449': [ok({ ...issue, version: 4 }), ok({ ...issue, version: 5 }), ok({ ...issue, version: 6 })] });
    const open = async (term: string) => {
      const row = [...el.querySelectorAll('dt')].find((dt) => dt.textContent?.trim() === term);
      row?.nextElementSibling?.querySelector('button')?.click();
      await fixture.whenStable();
    };
    await open('Assignee');
    expect(menuItems().map((item) => item.textContent?.trim())).toEqual(['Unassigned', 'Anna K.']);
    menuItems()[1]?.click();
    await fixture.whenStable();
    await open('Priority');
    expect(menuItems().map((item) => [item.textContent?.trim(), item.getAttribute('aria-checked')])).toEqual([['Highest', 'false'], ['High', 'true'], ['Medium', 'false'], ['Low', 'false'], ['Lowest', 'false']]);
    menuItems()[3]?.click();
    await fixture.whenStable();
    const labels = el.querySelector<HTMLInputElement>('input[aria-label="Labels"]') as HTMLInputElement;
    labels.value = 'auth, tablet , ,auth, sso';
    labels.dispatchEvent(new Event('input'));
    labels.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(writes(server)).toEqual([
      ['PATCH', '/issues/FLT-449', { version: 3, assigneeId: ANNA.user.id }],
      ['PATCH', '/issues/FLT-449', { version: 4, priority: 'low' }],
      ['PATCH', '/issues/FLT-449', { version: 5, labels: ['auth', 'tablet', 'sso'] }],
    ]);
  });
});
```

`Call` comes from `api/testing.ts`. The CDK menu renders in an overlay outside the component, which is why the menu is looked up in the document, as in the user menu's spec.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test`
Expected: FAIL. `./move-panel` does not exist, `store.update` is not a function, and the title is no button.

- [ ] **Step 3: Implement the store's commands and `MovePanel`**

As described above the listing. The queue is a promise chain on the store, and a counter that every failure raises tells the waiting changes they were dropped. A failed `GET /users` leaves `people()` empty and the page as it is: only the issue, the project and the history decide `failed`. The panel takes no `@angular/forms`: radios with one `name`, a text area, and the values read when "Move" is pressed.

- [ ] **Step 4: Make the page editable**

As described above the listing, with the CDK menu parts the user menu uses (`CdkMenuTrigger`, `CdkMenu`, `CdkMenuItem`, `CdkMenuItemRadio`) and the shared menu classes. Every control carries `.focus-ring` and is at least 24 px high and wide (axe checks WCAG 2.2's target size in Task 14), every string is wrapped for translation, and no control is reachable only with a mouse.

- [ ] **Step 5: Run the tests, the linter and the build**

Run: `pnpm run test:tokens && pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web typecheck && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, without a budget warning. The "Initial total" stays under 400 kB (the web check measured 350.39 kB after this task) and no component style passes 4 kB; if one does, move its layout into shared classes or split the component, and report the sizes.

- [ ] **Step 6: Look at it**

Run `docker compose up -d --wait --build`, open `http://localhost:3000` with the browser console open, sign in as `anna@example.com` (`Anna K.`) and open an issue. With the keyboard alone: edit the title, move the issue to In progress with a note, then to Closed with the resolution Duplicate, set the assignee, the type, the priority and the size, edit the labels and the description. The activity shows each save as one entry. Take screenshots in light and dark of the open status menu, the move panel for Closed, an open rail menu and the page after all the changes, and compare with `docs/design/beacon/issue-light.png` and `issue-dark.png` (the status pill, the menus' panel, the activity rows with the quoted note, the rail). Then open the same issue in a second window signed in as `piotr@example.com` (`Piotr`), change its title there, change it again in the first window without reloading: the first window shows the toast "This issue changed while you were editing. Your change was not saved." and Piotr's title. The console must show no Content-Security-Policy violation. Finish with `docker compose down`. Report what was checked and attach the screenshots.

- [ ] **Step 7: Checkpoint**

Files: `apps/web/**`. Suggested message: `feat(web): edit and move issues on the issue page`.

---

### Task 14: The first end-to-end flow, with the accessibility check, in CI

**Files:**
- Create: `e2e/package.json`, `e2e/tsconfig.json`, `e2e/playwright.config.ts`, `e2e/flows/issue-history.spec.ts`, `scripts/e2e.sh`
- Modify: `pnpm-workspace.yaml`, `package.json` (script `e2e`), `pnpm-lock.yaml`, `.gitignore`, `.prettierignore`, `.dockerignore`, `scripts/ci.sh`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: the compose stack with the development sign-in (`anna@example.com`, the compose `OWNER_EMAIL`, becomes Owner on a new database, and on a kept one only while it has no other active Owner; a database where another active Owner demoted Anna fails the flow at the link "New project", and is put right by that Owner making Anna an Owner or Admin on the people page, or by starting from an empty database), and every page of Tasks 10 to 13 with the names their specs pin: the labels "Email", "Name", "Key", "Add an issue, press Enter", "Title", "Note (optional)", the buttons "Sign in", "Create project", "Move", the status pill named after the status, the `menuitem`s named after the transitions, the radio "Duplicate", the list "Activity".
- Produces: the workspace package `@wilco/e2e` (decision 25) with the scripts `e2e` (`playwright test`) and `typecheck` (`tsc --noEmit`), and no `test`, `build` or `lint` script, so `pnpm -r run test` leaves it out and `pnpm -r run typecheck` checks it. Its `devDependencies`, exactly: `@axe-core/playwright` 4.14.0, `@playwright/test` 1.65.1, `@types/node` 24.19.2, `typescript` 6.0.3. `"private": true`, `"type": "module"`.
- Produces: `scripts/e2e.sh` and the root script `"e2e": "scripts/e2e.sh"`, which run the flow against a freshly built stack in one command, and `scripts/ci.sh` ending with it.

- [ ] **Step 1: Create the package, the configuration and the flow**

`e2e/tsconfig.json` extends `../tsconfig.base.json` and adds `"module": "nodenext"`, `"moduleResolution": "nodenext"`, `"noEmit": true`, `"types": ["node"]`, with `"include": ["flows", "playwright.config.ts"]`. Add `e2e` to `packages` in `pnpm-workspace.yaml`, and add `test-results` and `playwright-report` to `.gitignore` and `.prettierignore`, and `**/test-results` and `**/playwright-report` to `.dockerignore`. The `e2e/` folder itself stays in the image's build context: the Dockerfile installs the whole workspace from the frozen lockfile, which names this package.

```ts
// e2e/playwright.config.ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './flows',
  forbidOnly: !!process.env['CI'],
  workers: 1,
  reporter: 'list',
  use: { baseURL: process.env['WILCO_E2E_URL'] ?? 'http://localhost:3000', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
```

```ts
// e2e/flows/issue-history.spec.ts
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The development database is kept between runs and nothing deletes a project, so every run makes a project of its own.
const KEY = `F${Date.now().toString(36).toUpperCase().slice(-7)}`;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function checkAccessibility(page: Page, name: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const found = violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
    expect(found, `${name} in ${colorScheme}`).toEqual([]);
  }
}

test('a person creates an issue, edits it and moves it, and the activity shows each change', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  await checkAccessibility(page, 'the sign-in page');
  await page.getByLabel('Email', { exact: true }).fill('anna@example.com');
  await page.getByLabel('Name', { exact: true }).fill('Anna K.');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await checkAccessibility(page, 'the project list');
  await page.getByRole('link', { name: 'New project' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'New project' })).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Fleet');
  await expect(page.getByLabel('Key', { exact: true })).toHaveValue('FLT');
  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await expect(page.getByRole('radio', { name: /Software team/ })).toBeChecked();
  await checkAccessibility(page, 'the new-project page');
  await page.getByRole('button', { name: 'Create project' }).click();

  await expect(page).toHaveURL(new RegExp(`/projects/${KEY}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Fleet' })).toBeVisible();
  await expect(page.getByText('No issues yet. Add the first one above.')).toBeVisible();
  await checkAccessibility(page, 'the issue list');
  await page.getByRole('textbox', { name: 'Add an issue, press Enter' }).fill('Sign-in loop with single sign-on');
  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: new RegExp(`${KEY}-1`) }).click();

  await expect(page).toHaveURL(new RegExp(`/issues/${KEY}-1$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign-in loop with single sign-on');
  await page.getByRole('heading', { level: 1 }).getByRole('button').click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Sign-in loop on tablets');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign-in loop on tablets');

  await page.getByRole('button', { name: 'To do', exact: true }).click();
  await page.getByRole('menuitem', { name: 'In progress', exact: true }).click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByRole('button', { name: 'In progress', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'In progress', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Closed', exact: true }).click();
  await page.getByRole('radio', { name: 'Duplicate' }).check();
  await page.getByRole('textbox', { name: 'Note (optional)' }).fill('Same as the token expiry issue.');
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Closed', exact: true })).toBeVisible();

  const activity = page.getByRole('list', { name: 'Activity' }).getByRole('listitem');
  await expect(activity).toHaveCount(4);
  await expect(activity).toContainText([
    'moved this from In progress to Closed',
    'moved this from To do to In progress',
    'changed the title from “Sign-in loop with single sign-on” to “Sign-in loop on tablets”',
    'created this issue',
  ]);
  await expect(activity.first()).toContainText('set the resolution to Duplicate');
  await expect(activity.first()).toContainText('Same as the token expiry issue.');
  for (const entry of await activity.all()) {
    await expect(entry).toContainText('Anna K.');
    await expect(entry).toContainText('web');
  }
  await checkAccessibility(page, 'the issue page');
});
```

Both files are the ones in `web-snippets/e2e/`: they type-check, and the flow passed twice in a row against the built web app with the Content-Security-Policy and a stand-in API (`web-snippets/tools/fake-api.mjs`, a check tool, not a repository file). It has not run against the compose stack. The project key is new on every run (decision 25), the project's name is always Fleet, and the key field must first show the suggestion `FLT`.

- [ ] **Step 2: Install, type-check and run it against the stack**

Run: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && pnpm install && pnpm --filter @wilco/e2e typecheck && pnpm --filter @wilco/e2e exec playwright install --only-shell chromium && docker compose up -d --wait --build && pnpm --filter @wilco/e2e run e2e; echo "exit=$?"; docker compose stop app`
Expected: `1 passed` and `exit=0` (Anna is an Owner or Admin in the development database: see Consumes). pnpm adds no `minimumReleaseAgeExclude` entry and asks for no build approval for these packages (observed); if it does, stop and report. If a locator finds nothing, compare the page and the flow with decisions 22 and 24 and the page's spec, change whichever of the two disagrees with them, and report it. If axe reports a violation, stop and report it with its id and target: do not disable a rule, exclude an element, or change a token, because the colour tokens are pinned to the mockups by the token test.

- [ ] **Step 3: Write `scripts/e2e.sh` and the root script**

```bash
#!/usr/bin/env bash
# Builds and starts the compose stack, runs the end-to-end flow against it, and stops the app again. The database keeps running with its data, as after scripts/ci.sh: the flow makes a project with a new key every run.
set -euo pipefail
cd "$(dirname "$0")/.."

cleanup() {
  status=$?
  if [[ $status != 0 ]]; then docker compose logs --no-color --tail 100 app || true; fi
  docker compose stop app || true
  exit "$status"
}
trap cleanup EXIT

docker compose up -d --wait --build
pnpm --filter @wilco/e2e exec playwright install --only-shell chromium
pnpm --filter @wilco/e2e run e2e
```

Make it executable (`chmod +x`). `playwright install` does nothing when the browser is already there. `--only-shell` installs only the headless shell (about 206 MB) instead of Chrome for Testing as well (about 377 MB more): headless runs need only the shell. It is listed in `playwright install --help` for 1.65.1 but was not run; if it fails, drop it and report.

- [ ] **Step 4: Add the flow to CI**

In `scripts/ci.sh`, after the step `build the image`, add `step 'end-to-end flow'` with `scripts/e2e.sh`. In `.github/workflows/ci.yml`, before `- run: pnpm run ci`, add `- run: pnpm install --frozen-lockfile` and `- run: pnpm --filter @wilco/e2e exec playwright install --with-deps --only-shell chromium`: the browser and the system libraries it needs are installed by the workflow, which is the only place with the rights to install system packages, and the install that `ci.sh` repeats is then quick. Raise `timeout-minutes` from 20 to 30: the run now builds the image twice (once for the image check, once through compose, mostly from the cache) and starts a browser.

- [ ] **Step 5: Run CI and see the flow fail when it should**

Run: `pnpm run ci; echo "exit=$?"`
Expected: `exit=0`, `1 passed` in the last step, the image build of `ci.sh` included. Run `pnpm run e2e` twice more: both pass, which proves repeated local runs stay green on a kept database.
Then, one at a time, make each change, run `pnpm run e2e`, expect a non-zero exit, and undo it: change "created this issue" in `ActivityList` to "made this issue" (the flow's activity check); add an empty `<button type="button"></button>` to `project-list-page.html` (axe, `button-name`). Report the two results.

- [ ] **Step 6: Checkpoint**

Files: `e2e/**`, `scripts/e2e.sh`, `scripts/ci.sh`, `.github/workflows/ci.yml`, `package.json`, `pnpm-workspace.yaml` (the package and any release-age entries), `pnpm-lock.yaml`, `.gitignore`, `.prettierignore`, `.dockerignore`. Suggested message: `test: add the first end-to-end flow with an accessibility check`.

---

### Task 15: README and spec

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`

**Interfaces:**
- Consumes: `pnpm run e2e`, `pnpm run ci`, the routes of decision 19, the decisions of this plan.
- Produces: a README that says what exists after milestone 3 and how to run the end-to-end flow, and a spec that names what this plan settled.

- [ ] **Step 1: Update the README**

In "What is here today": a person signs in, creates a project from the software or the simple template, adds issues from the issue list, and edits and moves them on the issue page, and every change is kept in the issue's history with who, how and when; there are no boards, backlog, comments or MCP yet. In "Develop", after the paragraph on `pnpm run ci`, add a short section "End-to-end test": `pnpm run e2e` builds and starts the compose stack, signs in as `anna@example.com` through the development sign-in, creates a project named Fleet with a new key every run (the development database keeps them, and nothing deletes a project), runs the flow with an accessibility check on every page in light and dark, and stops the app while the database keeps running; it needs Docker and a free port 3000, the first run downloads Chromium, and on Linux the browser's system libraries come with `pnpm --filter @wilco/e2e exec playwright install --with-deps --only-shell chromium` once. Say that the flow needs `anna@example.com` to be an Owner or Admin: true on a new database, and on a kept one unless another active Owner demoted them, in which case that Owner raises them again on the people page. Extend the sentence on `pnpm run ci` with "and the end-to-end flow". Under "Known limits", add one line: every member sees every member's email address in the people list (`GET /api/v1/users`), which the assignee picker uses. One paragraph per line.

- [ ] **Step 2: Follow the README**

Compose names its project after the folder, so a copy starts a second stack on the same host ports (54320 and 3000). In the original tree, stop the stack first: `docker compose stop`. Then, on a copy of the working tree without `node_modules`, `dist`, `.angular` and `e2e/test-results` (no `git stash`, no `git clean`), run the "Develop" install commands and then `pnpm run e2e` exactly as written. When it is done, run `docker compose down -v` inside the copy only (it removes the copy's own project and volume, never the original's), and start the original database again with `docker compose up -d --wait db` in the original tree.
Expected: `1 passed` without a step that is missing from the README, and the original stack's data untouched.

- [ ] **Step 3: Update the spec**

Each paragraph stays on one line, and nothing else changes:

- Section 6, "API": after the sentence on errors that carry a `code`, add that a validation error also carries `fields` (field name to a code word) and a version conflict carries `version` (the current one).
- Section 6, "Data on the client": add that phase 1 holds server data in small signal stores over a typed `fetch` client, with optimistic changes and rollback, and that TanStack Query is added with the board in phase 2, when lists start to share data.
- Section 6, "Text": add that phase 1 renders Markdown with `marked` (GitHub flavour, raw HTML shown as text) and lets Angular's sanitizer clean the result, and change "The server turns bare keys and @handles into this form on save" to say that this arrives with mentions in phase 2.
- Section 9, "Enforcement": the Angular app reads the rules that `/api/v1/me` sends and uses them only to hide controls, without CASL in the browser.
- Section 9, the `OWNER_EMAIL` paragraph, and the README's matching paragraph under the roles ("when every Owner has been disabled or demoted, signing in as the named person is the way back in"): the way back in holds only while the named person is not disabled and their domain is still allowed; say so in the same sentence. Add `README.md` to this step's changes.
- Section 11, "Not drawn yet": the project list, "new project" and the issue list are built from the Beacon parts; add the phase 1 addresses `/`, `/projects/new`, `/projects/<key>`, `/issues/<key>`, `/status` and `/sign-in`, and that an issue is created from the field at the top of the issue list, with its other fields set on the issue page.
- Section 15: the end-to-end flows run in CI against the compose stack, starting with the flow from sign-in to a closed issue, and the accessibility check uses axe with the WCAG 2.2 AA tags in light and dark.
- Section 19: mark as settled the error response format (`{ statusCode, code, message }`, with `fields` or `version`), the cursor format (opaque, base64url), the template file format (typed TypeScript objects in `apps/api/src/projects/templates/`) and the first end-to-end flow.

- [ ] **Step 4: Check the formatting**

Run: `pnpm run format:check`
Expected: pass.

- [ ] **Step 5: Checkpoint**

Files: `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`. Suggested message: `docs: describe issues, history and the end-to-end flow`.

---

## Done for this milestone

- `pnpm run ci` exits 0 and ends with `1 passed` from the end-to-end flow, and `pnpm run e2e` passes again on the kept development database. The flow and the accessibility check were each seen to fail when they should.
- In the browser, a person signs in, creates Fleet from the software template, adds an issue with Enter, edits its title, moves it to In progress and then to Closed with the resolution Duplicate and a note, and the activity shows each save with Anna K., "web" and the time, with no axe violation on the five pages in light and dark.
- The application role cannot update, delete or truncate `issue_event`, nor choose a history row's id or time, the trigger stops the table's owner, the API refuses to start as a role that could (a column grant included), and the application role cannot delete a project, an issue, a type or a status.
- Every issue command writes its history in the same transaction, read back by a test with actor, channel, credential and request id, and the source scan finds no write to the issue tables outside `apps/api/src/issues/`.
- Two edits or two moves from the same version: one wins, the other gets 409 with the current version and leaves no history, and the web app reloads and says so. A create sent five times at once makes one issue.
- A Member gets exactly the answer for a project or issue that does not exist on every route for a project they cannot see, and nothing is written.
- Every page of this milestone was checked on screenshots in light and dark against the Beacon mockups, with the keyboard alone, and without a Content-Security-Policy violation on the built app.
- The README's end-to-end section was followed on a clean copy, and the spec names what this plan settled.

## Reconciled with milestone 2 (2026-11-20)

- Header and decision 39: name the snippet files that are older than milestone 2's fix wave and must not be the base of a merge, because copying them breaks milestone 2's specs.
- Decision 2, decision 11 and the tables of Tasks 4 to 7: every command reads the caller again in its transaction and answers 403 with nothing written when they were disabled, with the window stated (carried item 7).
- Decision 17 and Task 9: `ApiClient` also refreshes the session on 403 `forbidden`, without navigating, and `SessionClient` keeps its own routes to avoid a cycle (carried item 4).
- Decision 30 and Task 5 Step 4: the history time comes from the new insert trigger, and the service names no time or id column (carried item 2).
- Decision 36 and Tasks 9, 10, 13: shared classes keep milestone 2's names `.pill .accent` and `.pill .ink` instead of `.pill-accent` and `.pill-ink`; `.pill-outline` stays because `outline` is a Tailwind utility (carried item 6).
- Review Focus 2, Task 1: role guard counts a column-level `UPDATE` grant (`has_any_column_privilege`), verified as the migration role to be missed by `has_table_privilege` alone (carried item 1).
- Task 1: column-level `INSERT` grants on `issue_event` (no `id`, `recorded_at`) and `audit_log` (no `id`, `occurred_at`) and the `stamp_issue_event` trigger, with tests as the application role and a fallback (carried item 2).
- Task 1: the e2e helpers share one pool per address, closed by a `setupFiles` hook, because a pool per statement caused connect timeouts (carried item 12).
- Task 2 Step 3: the error filter logs an `HttpException` of 500 or above (carried item 9).
- Task 4: audit `details` typed per action with `AUDIT_DETAIL_KEYS` and a unit spec, `auth.ts` retyped, and `audit-log.e2e-spec.ts` changed so it compiles; issue commands get no audit entry, their record is `issue_event` (carried item 3).
- Task 4 Step 5: `MembershipService.ensure` raises nobody who is disabled, and `EXAMPLE_SECRETS` gains `hunter2` and percent-encoded passwords, because no other task touches those files (carried item 13).
- Task 8: a direct-call test that a disabled caller's create, update, transition and project create write nothing (carried item 7).
- Task 9: `ignoreAttributes` keeps milestone 2's four entries and appends `stroke-linejoin`, since replacing the list fails `face.html` and `sign-in-page.html`.
- Task 9: `SessionStore.load()` waits for the latest refresh, with a spec (carried item 5).
- Task 9: `aria-busy` moves to the sign-in card, and the top bar's `@error` button uses the shared pill classes (carried items 6 and 13).
- Task 10: the new `@defer` keeps milestone 2's `@error` sign-out button, which `top-bar.spec.ts` pins, and the new-project spec stubs `SessionClient` for the 403 refresh.
- Task 14 and Task 15: the flow needs Anna to be an Owner or Admin, which since milestone 2's fix wave holds on a kept database only while no other active Owner exists; the README says how to recover.
- Task 15: README "Known limits" notes that every member sees every member's email in the people list, and the README and spec section 9 recovery sentence names the conditions it holds under (carried items 10 and 13).
- Web budget baseline: milestone 2's build as merged measures an "Initial total" of 312.58 kB (the web check's figures of 395.63, 331.73 and 350.39 kB came from the older snippets, so treat them as rough). The 400 kB warning is the limit that counts: Task 9 reports the new total, and a task that pushes it over 400 kB moves code into a lazy route before going on.

## As built (2026-11-20)

Where the code departs from this plan or settled what it left open, taken from the milestone's ledger and task reports. The plan above is not rewritten.

### Departures and rulings

- Task 1 fix round, migration `0003`: `issue_event.source` is allowed only with `via = 'import'`, `occurred_at <= recorded_at` is checked, `source` and `external_id` come as a pair on `issue_event`, a composite foreign key `(project_id, issue_id)` keeps an event's project equal to its issue's, the role guard also refuses a table-wide `INSERT` grant on `issue_event`, and the trigger functions pin `search_path`. The SQL and guard text of Task 1 above is older than the migration.
- Task 2: the error filter collects `fields` in a null-prototype object, because `fields[key] ??=` on a plain object dropped keys like `constructor` and `__proto__`; a nested unknown key is named `path.key`.
- Task 3 fix round: an Admin gets project and issue rights only in organisation projects (`ability.ts` and `visible-projects.ts`), because spec section 9 gives private projects to Admins only through project roles in milestone 6. The Owner keeps everything.
- Task 4: `bySession` in `auth.ts` returns only outcome, actor and origin, and `sign_in` and `sign_out` each record their own entry (the brief's fallback). Issue commands write no `audit_log` entry: `issue_event` is their record.
- Task 6: `PATCH` checks `typeId` and `assigneeId` only when they differ from the stored value, so re-sending an unchanged assignee who was disabled meanwhile does not fail.
- Tasks 6 and 7 (fix round): the locking reads of `update` and `transition` lock the issue row without joining `issue_type` or `status`, because with the join the loser of a race answered 404 instead of 409 (seen 5 of 5 times); names are read after the lock.
- Task 6 fix round: ids in the contracts are lower-cased (an upper-case current id wrote a history row for no change), the create body's id included; a no-op with a stale version answers 409, because the version is checked first. Final fix wave: every free-text field the contracts take (issue title, description, label, transition note, project name) refuses U+0000 and lone UTF-16 surrogates with 422 `invalid_format`, instead of a database 500 or a U+FFFD stored without a word (create and update now agree); a project key in a path that cannot exist answers 404 `project_not_found` before it reaches the database, like a missing project; the start-up guard's message for a changeable history table tells an operator who has just upgraded to run the migrations first.
- Task 8: the cursors are stricter than decision 37 lists: a list cursor's rank must not hold U+0000 and a history cursor's year must not be `0000`, both 400 `invalid_cursor`; `history` finds the issue through `get`.
- Task 10: `PendingTasks.run` returns `void` in Angular 22, so stores register the work's promise through a small helper; the new-project form has an in-flight guard, `aria-invalid`, a live region and focus on the first invalid field; `ProjectsStore` keeps its answer per person (by the signed-in person's id), so a person signed in after another never sees the other's projects.
- Task 11: in-flight guards on quick add and "Show more", loading lines for projects and issues, late answers for a page that was left are dropped, keys are URL-encoded; the "Added …" line does not survive a project switch, and a failed add's toast goes once a retry worked. A failure toast did survive a project switch (and a sign-out) until the final fix wave, which clears toasts on every navigation.
- Task 12: every kept link gets `rel="noopener noreferrer"` and no `target`; `data:`, `vbscript:` and `file:` links render as plain text, since Angular's sanitizer refuses only `javascript:`; when `marked` throws on deep nesting (about 2,000 nested `>`), the description falls back to its escaped source in a paragraph instead of an empty card.
- Task 13: the move panel is keyed by the target status, so a second status gets a fresh panel; focus returns to the title button only after Enter or Escape; nothing typed is lost on a 409: the issue reloads in place, the title and labels editors stay open with the draft, the description editor and move panel keep theirs; `transition_not_allowed` reloads the workflow and closes the panel; NUL characters are stripped before sending.
- Test-order flake, resolved: `role-guard.e2e-spec` granted privileges to `wilco_app` in `wilco_test` and left them, so `main.e2e-spec` failed whenever vitest ran it after; `role-guard` now resets the database in `afterAll` and `main.e2e-spec` starts from `freshDatabase()`.
- Task 14: `playwright.config.ts` reads `WILCO_E2E_CHANNEL` (locally `chrome`), and `scripts/e2e.sh` skips the Chromium download when it is set. Every local run used Chrome: the bundled-Chromium path (`--only-shell`, `--with-deps`) and the GitHub workflow have not run yet.
- Task 15: there is no people screen, so the README sends an Owner who must raise Anna again to `PATCH /api/v1/users/:id/role`.
- Final fix wave, web: a 401 sends the person to `/sign-in?returnUrl=<path>`, where the page says "Your session ended. Sign in to continue." and signing in (development, Google's `callbackURL`, or "Try again") goes back to that path, checked again on the sign-in page (one leading `/`, no `//` or `/\`, not the sign-in page; anything else is `/`).
- Final fix wave, web: an open description draft is kept in `sessionStorage` per person id and issue key (blocked storage is tolerated), reopened when the same person comes back to the issue, and dropped on save, cancel, sign-out and when another person signs in.
- Final fix wave, web: a toast belongs to the page and the person it was shown for: every completed navigation clears it, it shows only while that person is signed in, nothing is shown while nobody is, and "Show more" and project creation take their failure toast away once a retry worked.
- Final fix wave, web: after each navigation to another path (not the first load, not a query-only change) focus goes to the new page's `h1` (given `tabindex="-1"`), or to `main` when there is none, once the app is stable, and never when the person or the page moved focus meanwhile.
- Final fix wave, web: the rail's buttons are named for screen readers ("Assignee: Unassigned", "Type: Task", "Priority: Medium", "Size: None"); the issue list's loading and failed states have a hidden `h1`, and "Loading issues…" is a `role="status"`; `ProjectsStore.load` keeps only the latest answer, so a slow first load cannot undo a create's.
- Final fix wave, e2e and CI: the flow waits for the "Sign in" button and for the project list to load before their scans, waits for the first move's answer before the second, and scans the move panel open in light and dark; the test timeout is 60 s; on CI the HTML report is written too, and the workflow uploads `e2e/test-results` and `e2e/playwright-report` when it fails (`actions/upload-artifact` v7.0.1 by commit). The changed flow has not run yet.
- Not re-reviewed separately: the fix rounds of Tasks 3, 6, 10 and 11 (each covered by tests seen failing first, and left to the whole-branch review).

### Carried forward

- Milestone 6: the assignee of an issue need not be able to see its project; decide with private projects.
- Milestone 7: only done statuses may carry resolutions (a status with resolutions outside the done category would fail the check `resolution is null or resolved_at is not null` with a 500); the composite foreign key on `issue_event` (no action) would block moving an issue to another project by updating `issue.project_id`; allowed transitions are not de-duplicated by target once a project narrows its workflow.
- The web app's retry id memory is one slot: only the last failed quick add is retried with the same id.
- A hostile description still costs up to about 0.7 s per render at the 50,000-character cap (`'- '` repeated); memoise the rendered result per description.
- A remote `https:` image in a description is fetched by every reader's browser, so its author sees readers' addresses and timing; documented in the README, proxy or disallow later with the owner.
- Phase 4: history reads do not filter `issue_event.visibility`, needed when customers exist.
- Other deferred minors:
  - an image started against a database still at `0002` crashes at boot with the role guard's message instead of answering `/readyz` 503; `issue.created_via` and `source` have no import check;
  - no test for the 5xx `HttpException` log line, for the `issue_pkey` 23505 path, or for "caller disabled after the guard" on project create beyond Task 8's direct calls; `apiErrorSchema` has no contracts spec; dotted names in `fields` are ambiguous;
  - `me.e2e-spec` checks bare types only; no tests for a row missing visibility, a Project tagged as Issue, or mixed Member and Admin bindings;
  - audit detail types stop extra keys, not values; `getSchema` reads three tables outside a transaction (harmless until milestone 7);
  - the transition race test checks codes only, not the loser's body; no history count after `transition_not_allowed`; `updatedAt` compared as ISO strings to the millisecond; the hidden-project test compares with a key in the same project; `list` repeats the project lookup of `project.service.ts`; `history` through `get` loads transitions it does not use;
  - parallel 401s each refresh and navigate; the 10 s abort also covers the body read; no spec for a 401 with a non-JSON body; identical toast text is not re-announced;
  - the issue list loads the project and its issues at the same time;
  - a description `# x` renders a second `<h1>`; `DatePipe` adds about 13.7 kB to `main` (under budget);
  - the optimistic move keeps the old transitions; the textarea styles are copied into two components; while the title field is held open after a conflict the other person's title shows only after Escape;
  - on a 401 only the description draft is kept: a title or labels being edited, a move's note and the new-project form are lost; a signed-out visit to a deep link goes to the sign-in page without a way back; the status pill in the header is not named "Status: …"; Google's `callbackURL` with a path was not tried against Better Auth;
  - from the Task 14 review: the CDK menus (status, assignee, type, priority, size, switcher, user menu) are never scanned by axe; Playwright's browser is downloaded on every CI run (no cache of `~/.cache/ms-playwright`), and `scripts/e2e.sh` runs `playwright install` again after the workflow's `--with-deps` step;
  - not exercised in a browser: the assignee, type, priority and size menus, the labels input end to end, a Member's read-only issue page, 390 px for the issue page, "Show more", and the switcher's menu.
