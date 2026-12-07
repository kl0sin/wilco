# wilco Milestone 7 (Project configuration) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A project Admin opens `/projects/<key>/settings` and changes the project's name, description and visibility, archives and unarchives it, and edits its issue types, statuses, resolutions, workflow and switched-on fields, on screens a person can follow; an organisation Owner or Admin manages the custom field definitions shared by every project on `/settings/fields`; the issue page shows and edits the project's custom fields. Every change follows the rules of spec section 5 ("Changing configuration that issues already use"), is refused or applied in one transaction under one lock with the issue commands, and leaves an `audit_log` entry (and, for issues it moves, `issue_event` rows) in that same transaction. The settings screens are drawn as Beacon mockups first and then built by default.

**Architecture:** Migration `0007_project_configuration` adds `project.config_version`, `retired_at` on `issue_type` and `status`, case-insensitive unique names among active rows, the checks the code has relied on (icons, palette tokens, resolutions only on done statuses, no self-move), the tables `custom_field` and `custom_field_project`, an index for the project's configuration changes in `audit_log`, and narrows the application role's update grants to the columns the product changes (so a key, a type's project, a field's type can never change in SQL). Every settings command runs through one helper, `configCommand` (`apps/api/src/projects/config-command.ts`): the organisation row `for share`, the project row `FOR UPDATE` (an explicit `select … for update`), the caller's live bindings and an ability built from them, 404/403/409 in a fixed order, the work, `config_version + 1`, and the new `ProjectSettings` read in the same transaction. Every issue command takes the project row `FOR KEY SHARE` (create keeps `FOR NO KEY UPDATE`) before its issue row, so a settings command and an issue command never interleave, and checks `archived_at` under that lock. Statuses and types are retired, never deleted; the issues in one are moved by a set-based method under `src/issues/` on the caller's transaction (the one write path), with `transitioned` or `field_changed` history rows under the same request id as the audit entry. Custom values live in `issue.custom_values` (spec 7) and are written by `IssueService.update` with one `field_changed` row per field. The web gains a `settings/` feature (a settings shell with its nav and store, one section component per screen, the organisation fields page), three shared parts in `ui/` (Switch, Reorderable list, Colour swatch group), and custom fields in the issue page's Details rail after wave C.

**Tech Stack:** everything from milestones 1 to 6 and the design system's waves A and C, unchanged. No new dependency. (`@angular/cdk/drag-drop` was planned for the reorderable list; as built in Task 16 the list uses the browser's own drag instead, because CDK's drag and drop brought about 1.6 kB of rxjs schedulers into the initial bundle.)

**Spec:** `docs/superpowers/specs/2026-11-19-wilco-design.md` sections 2, 5 (Concepts, Built-in templates, "Changing configuration that issues already use"), 6 (One write path, API), 7, 8, 9, 10, 11 ("Not drawn yet"), 17 (milestone 7, "The issue page in phase 1", "Other screens in phase 1"), 18. Design: `docs/design/design-system.md` sections 1 (principle 8), 4.2 (disclosure, inline confirmation, reorder), 5.5 (Switch, Settings nav, Reorderable list, Colour swatch group, Transition list, Save bar), 6.4, 7.2, 9, 11 row B5; mockups in `docs/design/beacon/`.

**What this plan rests on:** `.superpowers/research/m7/facts.md` (cited as "facts N.N"; its section 4 "Hard problems" is the source of most decisions below, and where this plan departs from a recommendation there, the decision says so), the code on `main` at `feab6b8` (read for this plan with `git show`/`cat`; nothing was built, compiled, tested or run, so every listing below is unrun and every task's Step 2 is the first time its test meets the code), the M6 plan (`2026-11-21-wilco-m6-access-people-filters.md`: the member command is the model for a settings command) and the wave C plan (`2026-11-21-wilco-wave-c-issue-pages-in-beacon.md`: the issue page split this plan's rail task builds on). `.superpowers/` is not tracked by git: the controller makes sure the folder is present in the tree the implementer works in.

**The owner's instruction of 2026-11-21** (to keep working until the app has the whole flow of backlog, boards and configuration): mockups are drawn first, then the screens are built by default. The spec's "the project settings mockup, approved by the owner" (section 17, milestone 7) is answered by that instruction: Task 1 draws the mockups, the controller reviews them, and the web tasks start without waiting for the owner (decision 2). Every open question to the owner is a numbered decision below with the default that applies.

## Global Constraints

- **Commits.** Each task ends with a checkpoint that lists the files and a suggested message. The implementer leaves the tree ready and does not commit; the controller commits on the milestone branch (`feat/m7-api` for Tasks 0 to 15 in the worktree `wilco-m7`, `feat/m7-web` for the web group and the joint tasks in the worktree `wilco-m7-web`, see "Groups"). Nothing of this milestone is done, staged or committed in the main tree: it belongs to wave C (branch `feat/wave-c`, with uncommitted edits under `apps/web/src/app/issues/`). No `Co-Authored-By` lines and no mention of AI in commit messages. Never push, never merge, never commit on `main`.
- Never hard-wrap prose in any file (README, comments, messages, docs). One paragraph is one line.
- Nothing from a real company goes into the repository: no names, keys, data or branding. No real Jira is ever contacted. Examples use the invented projects Fleet (`FLT`) and Harbour (`HRB`), the domains `example.com`, `example.org`, `example.net`, and the invented people Anna K., Piotr, Jan S. and Tom R.
- No `license` field and no `LICENSE` file.
- Node `>=24.15.0`. In this environment start every shell command that runs `node`, `pnpm`, `ng` or `playwright` with `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&`.
- pnpm `12.4.1`. TypeScript `6.0.3` everywhere with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. The API is ESM: relative imports end in `.js`. Exact pins. **No new dependency** in any package, no version change; if a task seems to need one, stop and report.
- Every task leaves the tree formatted (`pnpm exec prettier --write` on the files it created or changed, never on `docs/` outside the file the task names) and `pnpm run ci` green in the tree it runs in.
- **Listings are unrun.** Every code listing in this plan was written against `main` at `feab6b8` and never compiled. Where a listing and the code or a library disagree, the code and the library win: adapt the listing, keep the behaviour and the test's assertion, and say so in the report. Where the assertion itself looks wrong, stop and report.
- The running API connects only as the application role. All times are `timestamptz` from the database clock. Primary keys default to `uuidv7()`.
- **One write path.** Only `apps/api/src/issues/` writes `issue` and `issue_event` (`write-path.spec.ts`); moving issues out of a retired status or type and writing custom values are methods there, called with the settings command's transaction. Only `projects/` writes `project`, `issue_type`, `status`, `workflow_transition` and `custom_field_project`; only `fields/` writes `custom_field`. Every command checks permission, applies the change and writes its history (`audit_log`, and `issue_event` for issues it changes) in one transaction.
- **History is append-only.** No test cleans `issue_event` or `audit_log` rows; a test file starts from `freshDatabase()` and asserts on what it caused. History refers to people by id only: no name, email or free text a person typed (a description, an option label, a resolution) goes into `audit_log.details` or `issue_event.meta`. Names of statuses, types and options go into `issue_event.old_display/new_display` only, frozen at write time, as milestone 3 does for statuses (spec 8).
- **Lock order** (extends milestone 6's, decision 4): organisation row → project row → issue rows → the caller's `user` row → their `api_token` row → their `role_binding` rows → `custom_field` rows. Nothing takes a later lock and then an earlier one. Settings commands take the organisation row `for share` and the project row `FOR UPDATE`; issue commands take the project row `FOR KEY SHARE` (create: `FOR NO KEY UPDATE`, as built) before the issue row; field definition commands take the organisation row `for share`, then the caller's rows (`liveBindings`), then the `custom_field` row `FOR UPDATE`; an issue save with custom values reads `custom_field` rows `for share` last.
- **Enumeration rule** (M6 decision 23): a project, issue, status, type or field the caller cannot read answers exactly like one that does not exist (404) and is never recorded; one they can read but lack the right for answers 403 `forbidden` and is recorded with `outcome: 'denied'` through `Denied`/`refusals`.
- **Asking the ability.** Services ask only through `allowed(ability, action, subject(...))` (`ability-usage.spec.ts`); a settings command builds its ability from the caller's live bindings under the lock (`liveBindings` + `defineAbilityFor`), as `ProjectMembersService.command` does, never from the guard's snapshot alone.
- **Arrays, never `in ()`** (M6 decision 15): every list of ids bound to SQL is one array (`= any(${ids}::uuid[])`); an empty list matches nothing. Field ids and option ids are UUID-checked by the contract before they reach SQL (spec 7).
- Error bodies are `{ statusCode, code, message }`; `validation_failed` (422) carries `fields` (field name to a code word, never a value), `version_conflict` (409) carries `version`. New codes of this milestone are listed in decision 30.
- Schemas in `@wilco/contracts` use `zod/mini` only (`import * as z from 'zod/mini'`, functions not chained methods). **After Task 3 neither group edits `packages/contracts`**: a group that finds it needs a contract change stops and reports, and the controller makes it once for both trees.
- Tests run against the real PostgreSQL from `docker compose up -d --wait db`, one file at a time, in the worktree's own test database `wilco_test_m7` (never `wilco_test`, which the main tree's work uses). Only one agent at a time runs the compose stack, the e2e flows or port 3000.
- Web rules as in wave A, milestone 6 and wave C: every user-facing string through `i18n` or `$localize`; colours, lengths, durations, weights and z-indexes only from tokens (`scripts/tokens.test.mjs`); every `ui/` part to its design-system contract and the reviewer checklist of design system section 9; no feature imports another feature's folder, no molecule imports another molecule (`scripts/ui-boundaries.test.mjs`); every store request runs inside `PendingTasks`; no store injects `ToastService` or `Router` (design system 7.2); stores answer outcomes, never toasts. New routes are `loadComponent`/`loadChildren`, so the initial bundle stays under its error budget (state it before and after in every web task).
- **No totals** (owner, 2026-11-20): no count that grows with the data appears anywhere: the remove dialog says "Issues use Bug.", never "4 issues use Bug."; the fields list says nothing like "used by 3 projects"; "Show earlier changes" says no number.
- **Mockup first** (design system principle 8, decision 2): no web task builds a look that Task 1's mockups do not draw. A state the mockups miss: stop and report; the controller draws it.
- **Browser check.** Every web task says how it is verified in a real browser, or says "no UI". A web task is not done until the page was seen working in Chrome at 1280 and 390 px wide, in light and dark, with the keyboard alone and with reduced motion on, against the dev server and then the built app served by the API on port 3000 (the Content-Security-Policy applies only there), and compared side by side with its mockup PNG. The web group's browser checks need the API group merged: until then the implementer runs the specs, and the controller runs the browser check after the merge (Task 27 lists them again). Data is invented and made through the UI or the API.
- Local ports: API 3000, web dev server 4200, PostgreSQL 54320, styleguide e2e 4300.

## Groups

The main tree is wave C's: it is on `feat/wave-c` with wave C's uncommitted edits, and this milestone never switches its branch, stages, edits or commits there. Before Task 0 the controller creates the worktree `../wilco-m7` with `git worktree add -b feat/m7-api ../wilco-m7 main` (from `main`, never from the main tree's working state), runs `pnpm install --frozen-lockfile --offline` in it, copies `.superpowers/` into it, and creates its test database `wilco_test_m7` from `init.sql` (with `TEST_MIGRATION_DATABASE_URL` and `TEST_DATABASE_URL` set, as milestone 5's worktree did). Tasks 0 to 3 are shared and run first, in order, in that worktree on `feat/m7-api`. Then two groups run in parallel:

- **API group** (Tasks 4 to 15): `apps/api/**` only (and `README.md` lines named in a task: none until Task 28). It keeps the worktree `wilco-m7` (branch `feat/m7-api`, test database `wilco_test_m7`). Never touches `apps/web`, `e2e/`, `packages/contracts`.
- **Web group** (Tasks 16 to 26): `apps/web/**`, `scripts/ui-boundaries.test.mjs`, `scripts/tokens.test.mjs`, `e2e/styleguide/**` only. After Task 3 the controller creates a second worktree, `git worktree add -b feat/m7-web ../wilco-m7-web feat/m7-api` (install and `.superpowers/` as above), and the web group runs there. Web specs fake the network (`fakeServer`), so they need only the contracts of Task 3.
- **Joint** (Tasks 27 to 29): after both groups, in `wilco-m7-web` on `feat/m7-web` with `feat/m7-api` merged in: browser flows, documents, As built.

**Wave C.** Wave C rewrites `apps/web/src/app/issues/` (`issue-page.*`, `issue-list-page.*`, `issue.store.*`, `issue-list.ts`, new rail, editor and activity files). This milestone's web work in `issues/` is therefore split by when wave C lands:
- Before wave C is on `main`: only Task 3's mechanical fixture keys (`customValues: {}`, `archivedAt: null`, `configVersion: 1`, `fields: []`) touch `issues/` (`testing.ts` and inline fixtures in specs), and only Tasks 16 to 23 run (they live in `ui/`, `settings/`, `shell/`, `styleguide/`, `projects/`, `app.routes.ts`).
- Gated on wave C (its Task 12 committed on `main`): Task 17b's "Settings" link in `issue-list-page.html`, Task 24's `issues/` part (the banner and the read-only switch on the issue list and the issue page) and Task 25. Before they start, the controller merges `main` into `feat/m7-web` and resolves the conflicts itself: wave C's version of every `issues/` file wins, and the M7 fixture keys are added back where `pnpm --filter @wilco/web exec tsc --noEmit -p tsconfig.spec.json` asks for them (a key per fixture, nothing else). If wave C has not landed when every other web task is done, the controller decides: wait, or build the gated parts on the pre-wave-C pages and redo them after the merge (report which).

The controller merges `feat/m7-api` into `feat/m7-web` once the API group is done (a plain merge: the two groups share no file after Task 3), runs `pnpm run ci`, then the web group's browser checks and Task 27. `feat/m7-web` is the branch that later goes to `main`.

## Review Focus

Each line names a condition the spec implies and the tests that pin it.

1. A settings change and an issue command interleave: an issue lands in a status or type that was just retired, a move follows a workflow that was just replaced, an issue is created or changed in a project that was just archived, or a retire misses an issue created while it waited. (Task 5 `makes an edit wait for a settings command that holds the project, and see what it committed`, `makes a move wait the same way`, `refuses an issue write that waited for the archive, and writes nothing`; Task 6 `makes a settings command wait for an issue command in flight`; Task 8 `moves every issue that was in the status when it is retired, also one created while the retire waited`; Task 15 the two races)
2. A configuration change leaves no history, or history is rewritten: a retire moves issues without `issue_event` rows, a rename rewrites what old history shows, an audit entry names a person or carries typed text, or the rows of one command carry different request ids. (Task 7 `retires a type, moves its issues with a history row each under the request of its audit entry`; Task 8 `retires a status, moving its issues to a done status with the resolution chosen, a history row each under one request` and `renames a status, keeps its transitions named after it, and old history keeps the old name`; Task 4 `lists the keys each action may carry`; Task 14 `shows no refusal and no member change`)
3. Configuration that issues use changes under them against spec 5: a status or type with issues disappears without a destination; a field switched off loses its values; a required field blocks a save that does not touch it; a field changes type; a retired option is dropped from issues. (Task 7 `refuses to retire a type in use without a destination, or to itself`; Task 8 `refuses a category change while issues use the status, and allows it when none do`; Task 12 `keeps the values of a field switched off and shows them again when it is switched on`, `never refuses a stored value on a save that does not change it: a retired option, a reviewer who lost access`, `refuses clearing a required field, and never asks for it on a save that does not touch it`; Task 10 `refuses to change a field's type, through the API and in SQL`)
4. A project loses what the code needs: no to-do status (every create would be a 500), no standard type, no done status, a resolution on an open status (a 500 from the resolved check), a self-move, two active statuses named "Done" and "done". (Task 2 the checks and the unique indexes; Task 7 `keeps one standard type: the last cannot be retired or made an epic`; Task 8 `keeps one active status in each category` and `keeps resolutions on done statuses only, each once, at most 20`; Task 9 `refuses a move from a status to itself`)
5. Two Admins edit settings from the same version: one is refused with the current version and nothing written, the person who lost keeps what they typed, and saving again never undoes what the other changed. (Task 6 `lets only one of two changes from the same version through`; Task 17b `keeps the draft and says so when somebody else saved first` and `after a conflict sends only the fields the person edited`; Task 20 `rebases` and `keeps the targets the person changed after a conflict`)
6. A Member, Viewer or token changes configuration, or learns that a hidden project exists through a settings route. (Task 6 `refuses a reader without administer with 403 and records it`, `answers a hidden project like a missing one on every settings route, and records nothing`; Task 10 `refuses a Member with 403 and records it, and lets every role list`; Task 4 `never lets a token define fields, whatever its owner may do`; Task 15 `answers exactly like a missing key` over every new route and `lets no token reach a settings route`)
7. A custom value that does not fit its field is stored, or one that fits is refused: wrong type, a retired option newly chosen, a person who cannot read the project, a field off or not for this type. (Task 12 the unit tables and `refuses a field that is off, retired, of another type or unknown`, `refuses a value that does not fit, and a reviewer who cannot read the project`)
8. The web shows a control the server refuses, hides one it allows, loses a draft on a conflict, or uses colour alone. (Tasks 17 to 25, each `is read-only for a Member`; Task 16 `names every colour by its glyph and words`; Task 27 flows with axe)

Also pinned: an archived project read-only everywhere but readable (Task 5, Task 6, Task 13, Task 24); the project list and `list_projects` without archived projects in the main list (Task 13, Task 24); `getSchema` answering active rows from one transaction (Task 5; a commit between its reads cannot be forced deterministically, so the snapshot is pinned by the code path, not by a race test); a retired status still drawn in old history (Task 8 keeps the frozen names, decision 33's glyph fallback is as built); MCP schema listing fields (Task 13).

## Decisions made in this plan

Each is binding for the tasks below. "Owner question" marks a default the owner may overturn; the plan builds the default.

1. **Order and groups.** The migration first (Task 2), then the contracts with every producer and fixture they touch (Task 3), so the two groups never edit a shared file afterwards. The API group then goes bottom up: ability and audit vocabulary, the lock and the command helper, general settings, types, statuses, workflow, organisation fields, project fields, custom values, MCP, the changes list, the sweep. The web group: shared parts, the settings shell with General, one section per task in the order a person meets them, the organisation fields page, the changes section, the rail, archived states.
2. **Mockups first, built by default** (owner, 2026-11-21, replacing spec 17's "approved by the owner"). Task 1 draws every frame in "Mockups"; the controller reviews them (two lenses, as milestone 6's mockups were) and the web tasks start without waiting for the owner, as milestone 6 decision 51's default. The owner's later remarks become fix tasks. All new mockup files start with `settings-` (the other workflow writes `docs/design/beacon/` too).
3. **One version for a project's configuration.** `project.config_version integer not null default 1`, compared and bumped by every settings command (name, description, visibility and archive included), carried by `ProjectDetail.configVersion`. A command that changes nothing (the same name again) bumps nothing and writes nothing, as an issue update that changes nothing (M3 decision 9). Per-row versions are not worth it for an Admin screen (facts 4.2). The organisation's field definitions have their own `custom_field.version` per field; renaming, retiring or changing the options of an organisation field changes `ProjectDetail.fields` without moving any project's `config_version`. That is harmless: no project settings command sends a field definition, and a switch for a field retired meanwhile answers 404 `field_not_found`.
4. **Locks.** As Global Constraints. A settings command takes the project row with an explicit `select … for update`: an `update project …` alone takes only `FOR NO KEY UPDATE`, which does not conflict with `FOR KEY SHARE`. Issue `update` and `transition` gain one statement before their issue query, `select project.id, project.archived_at from project where key = $key and id in visible for key share`; `create` adds `archived_at` to its existing `for no key update` select. `for key share` does not conflict with create's `for no key update`, so issue edits keep running beside creates as today. After waiting, an issue command reads statuses, types, transitions and fields fresh, so it sees the configuration before or after a settings command, never half (facts 4.1).
5. **`getSchema` reads one snapshot.** Its reads run in one `repeatable read`, read-only transaction (facts 4.3), through the same `detailOf` the settings read uses.
6. **Retired, never deleted.** `status.retired_at` and `issue_type.retired_at`. A retired row stays readable by id (history, the activity's frozen names) and is left out of `ProjectDetail`, settings, menus, filters, MCP names, create defaults and the transition target check. Its name may be reused. Unretiring is not offered (owner question: a "Restore" would need its own minimums and workflow rules; add when asked).
7. **Moving issues out of a retired status or type** (spec 5 rule 1, facts 4.4). Retiring a status or type that live issues use requires `moveTo` (an active status or type of the project, not itself; for a type, one of the same level, so no issue silently becomes an epic or stops being one; a type's level changes only while no live issue uses it, 409 `type_in_use`, as decision 9 for a status's category) and, for a status target with resolutions, a `resolution` from its list. `IssueService.moveAllToStatus` and `retypeAll` (in `src/issues/`, on the settings command's transaction) move every live issue (`deleted_at is null`) in one statement and write one history row each (`transitioned` with `meta: { reason: 'status_retired' }`, or `field_changed` `type` with `meta: { reason: 'type_retired' }`), plus `field_changed` `resolution` where it changes, all under the caller's `request_id`, which the `status_retired`/`issue_type_retired` audit entry shares. The workflow is bypassed on purpose (an Admin's repair, not a person's move; the audit entry says so by its action). `resolved_at` and `resolution` follow the transition rules (M3 decision 11). Each moved issue's `version` goes up by one. Issues with `deleted_at` set stay where they are (nothing sets it in phase 1; restoring one into a retired status is the delete milestone's problem, named in "Not in this milestone"). `ponytail:` one statement over all of a status's issues; fine to tens of thousands, batch if measured slow.
8. **Minimums** (facts 4.5). A project always keeps at least one active status in each category and at least one active standard type: retiring, re-categorising or re-levelling the last one answers 409 `last_status_in_category` or `last_standard_type`; the screen disables the control with that reason. New issues start in the first active to-do status and the first active standard type by position, and the screens say so ("New issues start in To do.", "New issues are Tasks.").
9. **A status's category changes only while no live issue uses it** (facts 4.6): 409 `status_in_use` otherwise, and the screen explains "Issues use In QA, so its category cannot change. To change it, add a status in the category you want and remove In QA, moving its issues there." Leaving done clears its resolutions in the same command.
10. **Resolutions stay names** (facts 4.7). `status.resolutions text[]`, now checked in SQL: only on done statuses, at most 20. Each 1 to 50 characters trimmed, storable, unique case-insensitively within the status. The whole list is sent with a status change (`resolutions`). Renaming or removing one never touches issues: an issue keeps the word it was closed with, and the issue page shows it as is. Adding a list to a done status that issues use blocks nothing; only new moves into it ask.
11. **Workflow editor per target status** ("Can be reached from"), as storage holds it (facts 4.8). **Departure from design system 5.5**, which describes the Transition list per source ("its allowed targets"): per target, each status is one fieldset with an "Any status" checkbox (one `from null` row) or explicit source checkboxes (one row each), never both; the docs task amends the 5.5 row. Saving replaces all of the project's rows in one command (`PUT /projects/:key/workflow`); every active status must appear exactly once; a target with no source is allowed and the screen warns "Nothing moves into Ready for QA."; a source equal to its target is refused (and checked in SQL). A new status is reachable from any status. Retiring a status deletes the transitions to and from it (transitions are not history). A transition's `name` is its target's name, kept in step on a rename. "Allow every move" in the editor sets every target to "Any status". This also ends the duplicate moves milestone 3 carried forward (a target has `from null` or explicit rows, never both).
12. **Names.** Types and statuses: 1 to 50 characters trimmed, storable, unique among the project's active rows case-insensitively (SQL: partial unique index on `lower(name)`); a clash is 422 `{ fields: { name: 'taken' } }`. Field definitions: 1 to 60, unique among the organisation's active fields the same way. Option labels: 1 to 50, unique among a field's active options. 0007 drops the old case-sensitive uniques (Postgres's names `issue_type_project_id_name_key`, `status_project_id_name_key`, asserted gone by Task 2's test).
13. **Order.** `position` integers, rewritten for the whole active list by one reorder command (`{ version, ids }`, exactly the active ids, else 422 `{ ids: 'invalid_value' }`). No unique index on position. Adds go to the end. A project has at most 100 active statuses and 100 active issue types (the contracts' reorder and workflow lists hold 100): a further add is 409 `too_many`.
14. **Icons and colours.** A type's icon is `task`, `bug` or `epic` (the three the interface draws), checked in SQL and the contract. A status's colour and an option's colour is one of the eight palette tokens (`STATUS_COLOURS`), checked in SQL for statuses and in the service for options. `StatusGlyph` draws its shape from the token (a ring for `st-todo` and `st-reopened`, a partly filled circle for `st-progress`, `st-review`, `st-readyqa`, `st-inqa`, a check for `st-done` and `st-closed`), so a status's colour must fit its category, or a to-do status would show a finished check on every board: `STATUS_COLOURS_BY_CATEGORY` (contracts) lists the tokens of each category, the service refuses another with 422 `{ color: 'invalid_value' }`, and the screens offer only those. A category change whose stored colour does not fit, and that sends no colour, takes the new category's first token (and lists `color` among the changed fields). The templates already fit. Options may use all eight (an option has no category); they are drawn with the same glyph as their name says. The swatch group names each by its glyph and words (decision 37), never by colour alone.
15. **General settings.** Name (1 to 100) and description (up to 200, empty stored as null) are edited with the save bar; the key is shown read-only with "Keys cannot change yet." (spec 5: phase 3 brings key aliases). Audit `project_updated { fields }` names which of `name`, `description` changed, never the text.
16. **Visibility changes revoke no token** (facts 4.13 recommends revoking; **departure**, following milestone 6 decision 19's precedent for demotions): organisation → private ends read access for organisation Members without a binding; their tokens limited to the project read nothing from then on (bindings are read on every request and a limit is intersected with them) and read again if the project goes back to organisation. A set-based revocation over many people would add a lock pattern for a token that is already inert. Assignments stay (a stored assignee is never refused; the picker no longer offers them). The confirm dialog says who loses access. The other direction asks too, since it opens the project's issues to everyone: "Make Fleet visible to the organisation?", "Every member of the organisation will see Fleet and its issues.", action "Make visible" (default tone). Audit `project_visibility_changed { from, to }`. Owner question: revoke them instead (then a `TokenService.revokeUnboundLimitedTo(trx, projectId)` and a race test with a write in flight).
17. **Archiving** (facts 4.14). `POST /projects/:key/archive` and `/unarchive` (project Admin). An archived project is read-only: issue create, update and transition and every settings command except unarchive answer 409 `project_archived`, checked under the project lock. Member commands keep working (they decide who may read it). Reads work by URL and key. The project list shows archived projects after the others under a closed "Archived" disclosure; the project switcher leaves them out; `list_projects` leaves them out; `search_issues` without a project leaves them out, with a named project it reads them. The issue list and the issue page show an "Archived" banner with Unarchive for Admins. Unarchiving a project that is not archived is 409 `project_not_archived`. Tokens limited to an archived project stay.
18. **Who may do what.** Project settings: `administer` on the Project row (project Admin, organisation Owner and Admin), as built. Field definitions: a new action `defineFields` on `Organisation`, for Owner and Admin (spec 9's Admin row: "managing custom fields … arrive with their milestones"; facts 2.3), dropped for tokens by `TOKEN_KEEPS` automatically; not named `manage…` (`ability.spec.ts` forbids `manage`). `updateSettings` stays Owner-only and unused. Reading: anyone who reads a project reads its settings (`GET /projects/:key/settings`, a read-only view for Members and Viewers: configuration is not secret, and seeing it is the "understandable" promise); every person with an organisation role reads `GET /fields`, each field only when it is set up in no project or in one they read (security review A2-2, 2026-12-07: the later Ideas per project design keeps a board's fields that board's, so a private project's Ideas fields are not listed to people who do not read it; organisation Owners and Admins read every project and so see every field; a project's settings list the same fields, and a field set up only in projects the caller does not read answers a switch as an unknown field). All new routes are REST under a session; no MCP tool administers anything (spec 2, 10).
19. **Custom field definitions** (spec 5, 7; facts 4.11, 4.12). Table `custom_field (id, org_id, name, type, options jsonb, position, version, created_at, created_by, retired_at)`. **Departure (small) from spec 7's column name `config`:** the column holds only the options, so it is `options`; the docs task updates spec 7. `type` is one of text, number, date, checkbox, select, multi_select, user and cannot change: the application role has no update grant on it. Options (`[{ id, label, color, retired }]`, select and multi-select only, at most 50) get a server-made UUIDv7 id when added, are renamed and recoloured in place, reordered by their order in the list, and never deleted: an option left out of a change is 422 `{ options: 'invalid_value' }`; retiring one keeps it on the issues that hold it, shown "retired", never offered. Retired options count toward the 50 (in SQL and the contract): a field that has had 50 options takes no new one, and the screen says "At most 50 options, retired ones included." (`ponytail:` raise the cap when a team reaches it). A field is retired (hidden everywhere, values kept, history readable) and can be restored (`POST /fields/:id/retire|restore`); never deleted. New fields go to the end of the organisation's order; that order is the order fields show in every project's rail (no per-project order: `ponytail:` add `custom_field_project.position` when a team asks).
20. **A project switches a field on** (spec 5 rule 2): `custom_field_project (project_id, field_id, enabled, required, type_ids)`, one row per project and field, never deleted. `PUT /projects/:key/fields/:fieldId { version, enabled, required, typeIds }` (a settings command, bumps `config_version`): `typeIds` null for every type, else 1 to 50 active types of the project. Switching off sets `enabled = false` and keeps every value in `issue.custom_values`; switching on brings them back. A checkbox field cannot be required (false is a value): 422 `{ required: 'invalid_value' }`. A retired field cannot be switched on: 404 `field_not_found`. Retiring a type rewrites, in the same command, every switch that names it: the id is replaced by the type its issues moved to (or dropped when nothing moved), and a list left empty switches the field off (`enabled = false`, `type_ids = null`, values kept), each with a `project_field_changed` entry; so `typeIds` only ever names active types, and the fields screen can send a stored switch back unchanged. `required` is one setting for every type the field is shown for: "Customer required for Bug" means Customer is shown for Bug alone and required.
21. **Custom values** (spec 7). Set only through `PATCH /issues/:key` with `customValues: { [fieldId]: value | null }` (null clears), on fields switched on in the project, not retired, and shown for the issue's type; anything else is 422 `{ 'customValues.<fieldId>': 'unknown' }`. Per type: text a string, trimmed, 1 to 2,000 characters (empty clears); number a finite JSON number with at most 1e15 in size; date `YYYY-MM-DD` that is a real date; checkbox `true` or `false`; select one active option id; multi-select an array of 1 to 20 distinct active option ids (`[]` clears); user the id of a person `findAssignee` accepts for the project. A wrong value is 422 `{ 'customValues.<fieldId>': 'invalid_value' }`. A value equal to the stored one is never checked (a retired option, a person who lost access: milestone 3's "checked only when they change"). Not settable at create (the web's only create path is the quick add, M3 decision 16; owner question: take them on REST create too). Not settable over MCP in this milestone (decision 28).
22. **Required** (spec 5 rule 3, facts 2.3 and 4.11, the narrow reading): a required field is refused only when a save sends it empty (`null`, `''`, `[]`): 422 `{ 'customValues.<fieldId>': 'required' }`. It is not demanded on create or on saves that do not touch it, so existing issues are never blocked; the rail marks an empty required field "Required". Owner question: demand it on every save of an issue whose type it applies to.
23. **Custom values in history.** One `field_changed` row per changed field, after the built-in fields of M3 decision 9, in the organisation's field order; `field_key` is the field id; `old_value`/`new_value` the JSON values; `old_display`/`new_display` frozen at write: the option label (select), the labels joined with ", " (multi-select), the value as text (text, number, date), null for checkbox and user (the web words checkbox values; a person's name is looked up at read, as the assignee's). History reading adds `fieldName` (the field's current name, looked up by id) to such a change, and for a user field `oldId`/`newId` and the names, as for the assignee.
24. **Which values an issue shows.** `Issue.customValues` holds the stored values of the fields switched on in its project, not retired, and shown for its type; the rest stay stored and hidden. `ProjectDetail.fields` lists those fields with their options (retired ones flagged, so a retired value has its label), `required` and `typeIds`, in the organisation's order.
25. **Settings read and answers.** `GET /projects/:key/settings` answers `ProjectSettings { project: ProjectDetail, inUse: { statuses, types }, fields }`: `inUse` lists the ids of active statuses and types that live issues use (so the screen knows when a destination is needed and when a category is locked, without a count); `fields` is every active organisation field with this project's switch (`enabled`, `required`, `typeIds`; a field never switched on is `enabled: false, required: false, typeIds: null`). Every settings command answers the same `ProjectSettings`, read in its transaction after the bump, so the web replaces its state with one answer.
26. **History of configuration** (spec 8: "project configuration changes, organisation settings changes" go to `audit_log`). Actions and their details (ids and words of a fixed vocabulary only): `project_updated { fields }`, `project_visibility_changed { from, to }`, `project_archived {}`, `project_unarchived {}`, `issue_type_added { typeId }`, `issue_type_changed { typeId, fields }`, `issue_type_retired { typeId, movedTo, issuesMoved }`, `issue_types_reordered {}`, `status_added { statusId }`, `status_changed { statusId, fields }`, `status_retired { statusId, movedTo, issuesMoved }`, `statuses_reordered {}`, `workflow_changed { statusIds }` (the targets whose sources changed), `project_field_changed { fieldId, enabled, required, typeIds }` (target the project); `custom_field_created { type }`, `custom_field_changed { fields, optionIds }` (`optionIds`: the options added, retired or restored), `custom_field_retired {}`, `custom_field_restored {}` (target the field, new target type `custom_field`). A refused command records its action with `outcome: 'denied'` and the details it knows (often `{}`). `issuesMoved` is a number in an audit row, not a total on a screen.
27. **The changes list.** `GET /projects/:key/changes?cursor=` answers the project's successful configuration entries (target the project, the actions of decision 26 plus `project_created`), newest first, 30 a page, for anyone who reads the project, with names looked up at read (the person, the status or type, the destination, the field). Shown as the "Changes" section of settings. It reads through a new partial index `audit_log_project (target_id, id desc) where target_type = 'project'`. Field definition changes are not listed per project (an organisation audit view is phase 3, M6 decision 37).
28. **MCP** (spec 10; facts 4.19). `get_project_schema` lists the project's fields (structured: `fields`; text: one line per field with its type, options and "required for …"), leaves out `configVersion`, and says "Archived." for an archived project. `get_issue` shows the issue's custom values (structured: `customValues`; text: one line per value, by field name). `create_issue`, `update_issue` and `transition_issue` on an archived project answer the service's `project_archived`. `list_projects` leaves archived projects out; `search_issues` leaves them out unless `project` names one. Setting custom values over MCP is **not** in this milestone (owner question: `update_issue` taking `fields: { "<name>": value }` by field name and option label, case-insensitively): the tool budget stays nine.
29. **Addresses.** `/projects/:key/settings` (General), `/projects/:key/settings/types`, `/statuses`, `/workflow`, `/fields`, `/changes`; the organisation's fields at `/settings/fields`. The issue list header shows "Settings" (beside "Members" if that link has landed by then) to everyone who reads the project: an Admin edits there, a Member or Viewer sees the read-only view (decision 18's "understandable" promise needs a way in). The user menu shows "Custom fields" for Owners and Admins, linking to `/settings/fields` (page header and title "Custom fields"); Members reach it by address and see a read-only list. Spec 11's closed address list gains these in the docs task.
30. **New error codes.** 409 `project_archived`, `project_not_archived`, `last_status_in_category`, `last_standard_type`, `status_in_use`, `type_in_use` ("Issues use this issue type."), `too_many` ("A project has at most 100 statuses." / "… 100 issue types."), `version_conflict` (with `version`; already exists for issues, the same body for settings and fields); 404 `status_not_found`, `type_not_found`, `field_not_found`; 422 `validation_failed` with the code words `taken`, `required`, `unknown`, `invalid_value` (the last two exist). Messages: "This project is archived.", "This project is not archived.", "A project keeps at least one status in each category.", "A project keeps at least one standard issue type.", "Issues use this status.", "This configuration has changed since you loaded it.", "Status not found", "Issue type not found", "Field not found".
31. **Saving on the settings screens.** General and Workflow edit a draft with the save bar (Save, Discard; "Saved" as the inline confirmation of design system 4.2); leaving with unsaved changes asks through the confirm dialog (a `canDeactivate` guard) and the browser's `beforeunload` while dirty. Types, statuses and project fields act per row: each add, rename (a form field in the row with Save and Cancel), colour, category, level, resolution list, reorder and switch is one command, never optimistic, with the row busy while it runs (the members screen's pattern). A 409 `version_conflict` reloads the settings and keeps only what the person changed, with "Somebody else changed these settings. Your change was not saved; check it and save again." A kept draft never carries the old version's values back: General tracks which fields the person touched (`name`, `description`, `visibility`), reseeds every untouched one from each answer and reload, and sends only touched fields that differ from the settings now shown; Workflow keeps the base it was edited from and, on a reload, rebases: a target the person changed against the base keeps their sources (minus statuses that are gone), every other target takes the reloaded sources (`rebase` in `workflow-draft.ts`). So another Admin's change to a field or a target the person did not touch is never undone by pressing Save again. A row's typed text (a rename) is kept as typed. Changing visibility in either direction asks first (decision 16). (the conflict banner of wave C decision 13 if wave C built it, else the page's toast).
32. **Web structure.** A new feature `settings/` (added to `FEATURES` in `scripts/ui-boundaries.test.mjs`): `SettingsStore` (provided by the shell, injected by the sections), `SettingsPage` (shell: header, nav, outlet), one component per section, the organisation fields page with its own `FieldsStore`, and the feature-local organisms (Settings nav, which needs the router that `ui/` may not import; Transition list, which works on the settings draft; the remove dialog; the resolutions editor; the field form). New `ui/` parts: Switch (atom), Reorderable list, Colour swatch group and Save bar (molecules; the Save bar uses only `appButton`). The styleguide is a feature and may import only `ui/` (`scripts/ui-boundaries.test.mjs`, design system 6.4; `styleguide/people-controls.ts` imports only `ui/`): it shows the four `ui/` parts, and the feature-local organisms are covered by their specs, the flows' axe scans and the browser checks instead. The Details rail's custom fields are built in `issues/` on wave C's `DetailsRail` and `app-select`.
33. **Retired statuses in old history** (facts 4.18): `ProjectDetail` lists active statuses only; the activity draws a status it cannot find with the to-do glyph and the frozen name (`StatusGlyph`'s fallback, as built). Not worth a second array.
34. **Grants** (0007). `project`: update only `name, description, visibility, archived_at, next_issue_number, config_version`. `issue_type`: update only `name, icon, level, position, retired_at`. `status`: update only `name, category, color, position, resolutions, retired_at`. `workflow_transition`: update only `name` (rows are replaced by delete and insert; delete stays: transitions are not history). `custom_field`: no delete, update only `name, options, position, version, retired_at`. `custom_field_project`: no delete, update only `enabled, required, type_ids`. The role guard (`db/role-guard.ts`) does not change: these tables are not history; `role-guard.e2e-spec.ts` stays green and Task 2's test asserts every grant.
35. **Index ceilings.** No index on `issue (project_id, status_id)`: the in-use read and the mover read the project's live rows through `issue_project_list` (0006), `ponytail:` fine to tens of thousands of issues per project, add `issue (status_id) where deleted_at is null` when measured slow. No GIN index on `custom_values` until filtering by fields arrives.
36. **What the settings screens show to whom.** Project Admin: every control. Member and Viewer: the same sections read-only (no add rows, no switches, no save bar, values as text and glyphs), with a lead "Only project Admins can change these settings." An archived project: every section read-only with the archived banner and, for Admins, Unarchive.
37. **Colour names.** The swatch group and the option colour picker name each palette token by its look, in words (defaults, Task 1 may change them and the plan follows): `st-todo` "Grey dashed ring", `st-reopened` "Red ring", `st-progress` "Amber", `st-review` "Blue", `st-readyqa` "Pink", `st-inqa` "Teal", `st-done` "Green check", `st-closed` "Grey cross". The names live once in `ui/atoms/status-glyph.ts` (`STATUS_LOOK_NAMES`).

## Mockups

Task 1 draws these files (light and dark HTML, each with its PNG at 1280 px; the main ones also at 390 px), in the Beacon style of the Gen 2 mockups (`people-*`, `filters-*`, `issue-c-*` if present), with the values of `apps/web/src/styles/tokens.css`, each HTML a stack of captioned frames on the tinted sheet, with the generator milestone 6's mockups report names (`scratchpad/mock/gen_m6.py`, `shot_m6.mjs`) or its equivalent. Invented data only: Fleet `FLT`, Harbour `HRB`, a 10-character key `LOGISTICS1`, Anna K. (Owner), Jan S. (Admin), Piotr (Member), Tom R. (Viewer in HRB), the software template's statuses and types, custom fields "Customer" (select: Northwind, Contoso Ltd, Tailspin, one retired "Fabrikam"), "Due" (date), "Estimate hours" (number), "Needs design" (checkbox), "Platforms" (multi-select: iOS, Android, Web), "Reviewer" (user), "Release note" (text). No counts anywhere. German words for wrapping ("Sicherheitsanforderungen", "Abnahmebereitschaft").

| File | Frames (each light and dark; 1280 unless marked) |
|---|---|
| `settings-general-light/dark.html` (+ `settings-general-390-light/dark.png`) | 1 the shell: top bar, page header (project tile 48, project name, "Settings" as the h1 or the crumb + h1: the controller picks one and names it), the page grid (decision 32): a nav column first, then `app-split` holding the `--page-form` column (main) and the `--aside-width` aside; the settings nav (General, Issue types, Statuses, Workflow, Fields, Changes; `aria-current` on General) in the nav column, before the content in the DOM; the aside ("What settings change" lead: "Changes apply to this project only. Every change is kept in Changes."); 2 General idle: Name, Description with its counter ("38 of 200"), Key read-only with "Keys cannot change yet.", "Who sees it" radio tiles (Everyone in the organisation / Private, the tiles of `new-project-visibility-*`); 3 dirty: the save bar (Save ink, Discard line) pinned at the bottom of the column, the name changed; 4 saving (Save busy); 5 saved (the bar stays, Save unavailable with `aria-disabled` and focus on it, "Saved" inline beside it, until the next edit); 6 validation: empty name "Enter a name."; 7 conflict ("Somebody else changed these settings. Your change was not saved; check it and save again.", the draft kept); 8 the visibility confirm dialog (organisation → private): heading "Make Fleet private?", body "Members of the organisation who are not added to Fleet will no longer see it or its issues. Their assistant tokens limited to Fleet stop reading it.", action "Make private" (default tone), and beside it the other direction (private → organisation): "Make Fleet visible to the organisation?", "Every member of the organisation will see Fleet and its issues.", "Make visible"; 9 the danger zone card under the form: "Archive project" (danger line button) with "An archived project is read-only. You can unarchive it at any time.", and the same card while the form is dirty: Archive disabled with "Save or discard your changes first."; 10 the archive confirm dialog ("Archive Fleet?", danger); 11 the archived state: a banner "Fleet is archived. It is read-only." with "Unarchive" (ink) for an Admin, every field read-only; 12 the read-only view for Piotr (Member): values as text, the lead "Only project Admins can change these settings.", no save bar, no danger zone; 13 loading (skeleton of the nav and three fields), failed ("Settings could not be loaded." + Try again), missing ("Project not found", "All projects"); 14 at 390: the nav as a list above the content (or a select: the controller draws one and says why), then the form full width, then the aside's note, the save bar full width, no sideways scroll; 15 the "Leave without saving?" dialog ("Your changes to these settings are not saved.", "Leave" danger, "Stay"); 16 the issue list header with its "Settings" link (shown to everyone who reads the project, decision 29) and the user menu with "Custom fields" for an Owner or Admin |
| `settings-types-light/dark.html` (+ `-390-light.png`) | 1 the list (Reorderable list): drag handle, type icon, name, level chip (Standard / Epic), "Default for new issues" on the first standard type, "More for Bug" menu (Rename, Remove), "Move up"/"Move down" always visible (design system 5.5 requires them; hidden-until-hover would hide them from touch and low-vision users), the drag handle pointer-only; 2 rename in place (a form field in the row with Save and Cancel; error "A type named Bug exists."); 3 the add row ("Add issue type": name field, icon choice task/bug/epic as three radio swatches with words, level Standard/Epic, Add); 4 a move in progress (the row lifted, drop target) and the keyboard move announced ("Bug moved to position 2"); 5 the remove dialog with issues: "Remove Bug?", "Issues use Bug. Choose the type they move to.", a select of the other types, danger action "Remove Bug", busy; 6 the remove dialog without issues: "Remove Bug?", "No issue uses Bug.", "Remove Bug"; 7 the last standard type: Remove disabled with "A project keeps at least one standard issue type."; 8 read-only (Member); 9 at 390 (row stacks: handle, icon and name on one line, chips and menu on the next); 10 the level change from the row menu, disabled while issues use the type with its sentence (decision 7), and for the last standard type with decision 8's; the remove dialog offering only types of the same level; 11 a busy row (its controls `aria-disabled`, focus kept), Move up/Move down always visible, the handle pointer-only |
| `settings-statuses-light/dark.html` (+ `-390-light.png`) | 1 the list grouped by category headings (To do, In progress, Done), each row: handle, status glyph and name, the category, the colour (glyph), "More for In QA"; the line "New issues start in To do."; 2 the colour choice open: the swatch group offering only the category's colours (decision 14: two for to do, four for in progress, two for done), the chosen ringed and checked; 3 the category select, and disabled with "Issues use In QA, so its category cannot change. To change it, add a status in the category you want and remove In QA, moving its issues there."; 4 a done status with resolutions (Closed: chips Duplicate, Won't do, No repro; "Edit resolutions" opens a small list editor: add, rename, remove, reorder by Move up/Move down, error "Each resolution once."); 5 add status row (name, category, colour); 6 the remove dialog with issues: "Remove In QA?", "Issues use In QA. Choose the status they move to.", the status select, for a target with resolutions a second select "Resolution", danger action; 7 last in category disabled with "A project keeps at least one status in each category."; 8 reorder motion frames (before, during, after, and the slide back after a refused move) and the reduced-motion note; 9 read-only; 10 at 390; 11 rename in the row with "A status named In QA exists."; 12 a busy row |
| `settings-workflow-light/dark.html` (+ `-390-light.png`) | 1 the Transition list per target status (decision 11): each status a disclosure "Can reach In QA from" with "Any status" checked (sources hidden) or explicit sources as checkboxes (glyph and name), the summary line in the closed disclosure ("From any status" / "From In progress, Code review"); 2 one target narrowed (sources checked); 3 the warning "Nothing moves into Ready for QA." on a target with no source; 4 the save bar dirty; "Allow every move" (line button) with its confirm ("Every status can then be reached from every other."); 5 the `app-status-flow` summary at the top (the statuses in order, as the template tiles show); 6 read-only (lists of sources as text); 7 at 390 |
| `settings-fields-light/dark.html` (+ `-390-light.png`) | 1 the project's fields: every organisation field as a row: name, type in words ("Select", "Date"…), a Switch "Show in Fleet" (on/off), when on: "Show for: All types / Chosen types" (radio) with the type checkboxes, a Switch "Required" (absent for a checkbox field, with "A checkbox is never required."); 2 a field switched off: "Off. Values on issues are kept."; 3 empty: "No fields in this organisation yet." with "Create fields" (link to `/settings/fields`) for an Owner/Admin, the same sentence alone for a project Admin who is an organisation Member; 4 busy row; 5 read-only; 6 at 390; 7 "Show for: Chosen types" with none checked and "Choose at least one type."; Required's description "Asked when someone clears it. Existing issues are not blocked."; every control named after its field ("Show Customer in Fleet", "Customer required") |
| `settings-changes-light/dark.html` (+ `-390-light/dark.png`) | 1 the Changes section: a list of entries newest first, each: face 22, a sentence in the words of `changeSentence` (Task 23) ("Anna K. removed the status Ready for QA and moved its issues to In QA.", "Jan S. made Fleet private.", "Anna K. showed the field Customer.", "Jan S. changed the name of the issue type Story.", "Anna K. removed a status that no longer exists." …), time (`EEE d MMM, HH:mm`, with the year for an entry outside the current year); "Show earlier changes" in the card foot (no number); 2 a new project (only "Anna K. created Fleet."), loading, failed; 3 at 390 |
| `settings-org-fields-light/dark.html` (+ `-390-light.png`) | 1 `/settings/fields` for an Owner: page header "Custom fields", lead "Fields are defined once for the organisation. Each project chooses which to show. A retired field or option keeps its values and can be restored."; the list (name, type in words, options as chips for select fields, "More for Customer": Edit, Retire); "Create field" button (the screen's one accent action); 2 the create form (name, type select with the seven types in words, for select types the options editor: label, colour (a compact swatch group in the option row, no menu), Move up/down, Retire; "Add option"); the note "The type cannot change after the field is created."; 3 edit form for Customer: the type shown as text with the same note, options with one retired ("Fabrikam", struck through with "Retired" chip and "Restore"); 4 retire field confirm ("Retire Customer?", "Customer disappears from every project. Values stay on the issues and come back if you restore it.", danger); 5 retired fields under a closed "Retired fields" disclosure with Restore; 6 empty ("No fields yet." + Create field); 7 Member view: the same list read-only, no buttons; 8 errors: name taken "A field named Customer exists.", option label taken "Each option once.", "At most 50 options, retired ones included."; 9 at 390; 10 loading, failed ("Fields could not be loaded." + Try again), a busy row |
| `settings-issue-fields-light/dark.html` (+ `-390-light.png`) | the Details rail of `issue-c-rail-*` (or the current rail if wave C's mockups are not there) with custom fields after Labels, before Created: 1 every type with a value (Customer with its option's status glyph and label, decision 14, Due `12 Dec 2026`, Estimate hours `6`, Needs design `Yes`, Platforms as chips, Reviewer face and name, Release note one line ellipsized with the full text in the name); 2 every type empty ("None" in `--text3`), a required empty one marked "Required"; 3 the pickers open, each with a "Clear" item when the field has a value: select (options with their glyphs, the chosen with its check, no retired option offered), multi-select (checkbox items as the filter menu, chips in the trigger), person (the assignee picker's faces), a retired value shown "Fabrikam (retired)"; 4 date (native date input in the property look), number (a field in place), text (a field in place, Enter saves, Escape cancels), checkbox (a Switch named by the field); 5 the refused save "Customer is required." under the row; 6 read-only; 7 the archived banner on the issue page and on the issue list ("Fleet is archived. It is read-only." + the link "Unarchive in settings" for an Admin); 8 the project list with the "Archived" disclosure at the end, closed and open; 9 at 390 |
| `settings-controls-light/dark.html` | the shared parts in every state for the styleguide: Switch (off, on, focus, disabled with reason, busy), Reorderable list row (idle, hover, focus on the handle, dragging, Move up/Move down, first row without Move up, last without Move down), Colour swatch group (eight swatches, chosen, focus, disabled), Save bar (dirty, busy, saved), Settings nav (current, hover, focus, at 390), Transition list fieldset (any, explicit, warning) |

Every file with a 390 frame also has its 390 PNG in dark (`-390-dark.png`), `settings-changes-*` included. Every file must draw: a 50-character status name, a 60-character field name, Polish and German words wrapping, a 10-character key in the header, light and dark parity, 390 px without sideways scroll, focus rings on every control drawn focused, no counts.

## File Structure

```
apps/api/
  src/db/migrations/0007_project_configuration.ts   config_version, retired_at, names, checks, custom_field, custom_field_project, audit_log_project, grants
  src/db/migrations/index.ts                        (changed)
  src/db/db.types.ts                                (regenerated)
  src/access/ability.ts (+ ability.spec.ts)         (changed) defineFields on Organisation
  src/audit/audit-log.service.ts (+ .spec.ts)       (changed) the actions of decision 26, target type custom_field
  src/projects/config-command.ts                    configCommand, ConfigProject, settings errors
  src/projects/project-detail.ts                    detailOf, settingsOf (one snapshot, used by reads and commands)
  src/projects/project.service.ts                   (changed) getSchema through detailOf, archivedAt in list and create
  src/projects/project-settings.service.ts          settings read, general, visibility, archive, project field switches
  src/projects/project-workflow.service.ts          types, statuses, resolutions, reorders, retire, workflow
  src/projects/projects.controller.ts               (changed) the settings routes
  src/fields/custom-field.service.ts                organisation field definitions
  src/fields/fields.controller.ts                   GET/POST /fields, PATCH /fields/:id, retire, restore
  src/fields/custom-values.ts (+ .spec.ts)          checkValue(field, value): the per-type rules, pure
  src/issues/issue.service.ts                       (changed) project lock, archived, retired, custom values, moveAllToStatus, retypeAll, history fieldName
  src/issues/issues.controller.ts                   (unchanged; customValues arrive through updateIssueSchema)
  src/mcp/tools.ts, text.ts (+ specs)               (changed) fields in the schema, values in get_issue, archived out of lists
  src/app.module.ts                                 (changed) the new services and controller
  test/support/access-matrix.ts                     (changed) the 'fields define' check
  test/support/fleet.ts                             (changed) settingsOf helper and a versioned client for settings
  test/project-configuration-schema.e2e-spec.ts     0007: checks, names, grants, types of columns
  test/project-lock.e2e-spec.ts                     the lock between settings and issue commands, archived
  test/project-settings.e2e-spec.ts                 read, general, visibility, archive
  test/project-types.e2e-spec.ts                    types
  test/project-statuses.e2e-spec.ts                 statuses, resolutions
  test/project-workflow.e2e-spec.ts                 workflow
  test/custom-fields.e2e-spec.ts                    organisation fields
  test/project-fields.e2e-spec.ts                   switches
  test/custom-values.e2e-spec.ts                    values on issues and their history
  test/project-changes.e2e-spec.ts                  the changes list
  test/configuration-leaks.e2e-spec.ts              the sweep
  test/*.e2e-spec.ts                                (changed where Task 3 names a flip) projects, project-list, issues-schema, issues-transition, mcp-read, mcp-search
packages/contracts/src/
  projects.ts                                       (changed) archivedAt, configVersion, fields, colours, icons, field schemas, name and description schemas
  issues.ts                                         (changed) customValues on issue and update, fieldName on history changes
  settings.ts                                       the settings and field command bodies, ProjectSettings, changes
  mcp.ts                                            (changed) getProjectSchemaOutput without configVersion
  index.ts                                          (changed) exports
apps/web/src/app/
  ui/atoms/switch.ts (+ .spec.ts)                   app-switch (as built: a component around a native button)
  ui/atoms/status-glyph.ts                          (changed) STATUS_LOOK_NAMES
  ui/molecules/reorder-list.ts (+ .spec.ts)         app-reorder-list
  ui/molecules/swatch-group.ts (+ .spec.ts)         app-swatch-group
  ui/molecules/save-bar.ts (+ .spec.ts)             app-save-bar
  settings/settings.store.ts (+ .spec.ts)           ProjectSettings, commands, outcomes
  settings/settings-page.ts, .html (+ .spec.ts)     the shell: header, nav, archived banner, outlet
  settings/settings-nav.ts (+ .spec.ts)             app-settings-nav
  settings/unsaved.ts (+ .spec.ts)                  the canDeactivate guard and beforeunload
  settings/general-section.ts, .html (+ .spec.ts)
  settings/types-section.ts, .html (+ .spec.ts)
  settings/statuses-section.ts, .html (+ .spec.ts)
  settings/resolutions-editor.ts (+ .spec.ts)
  settings/remove-dialog.ts (+ .spec.ts)            "move issues to …"
  settings/workflow-section.ts, .html (+ .spec.ts)
  settings/transition-list.ts (+ .spec.ts)          app-transition-list
  settings/workflow-draft.ts (+ .spec.ts)           pure: rows to draft, draft to body, warnings
  settings/fields-section.ts, .html (+ .spec.ts)
  settings/changes-section.ts, .html (+ .spec.ts)
  settings/change-sentence.ts (+ .spec.ts)          pure: an entry to its sentence
  settings/fields.store.ts (+ .spec.ts)             organisation fields
  settings/org-fields-page.ts, .html (+ .spec.ts)
  settings/field-form.ts (+ .spec.ts)               create and edit a field, the options editor
  settings/testing.ts                               fixtures: FLEET_SETTINGS, CUSTOMER, …
  settings/refusals.ts                              the toast words of a refusal, shared by the sections (as built; no settings.routes.ts: the sections are inline children in app.routes.ts)
  issues/custom-field-property.ts (+ .spec.ts)      one custom field in the rail (after wave C)
  issues/custom-value.ts (+ .spec.ts)               pure: a value to its words, an input to a value
  issues/details-rail.*, activity-list.*            (changed) the custom fields; wording for custom changes
  issues/issue-list-page.*, issue-page.*            (changed) Settings link, archived banner
  projects/project-list.*, shell/project-switcher.* (changed) archived
  shell/user-menu.*                                 (changed) "Custom fields" for Owners and Admins
  app.routes.ts (+ app.config.spec.ts)              (changed) the settings routes
  styleguide/settings-controls.ts                   the four new ui/ parts (imports ui/ only)
scripts/ui-boundaries.test.mjs                      (changed) settings in FEATURES
e2e/flows/project-settings.spec.ts                  types, statuses, workflow, archive with axe
e2e/flows/custom-fields.spec.ts                     a field from definition to the issue page
docs/design/beacon/settings-*                       (controller, Task 1)
docs/design/design-system.md, README.md, docs/superpowers/specs/2026-11-19-wilco-design.md   (changed, Task 28)
```

---

## Tasks

The API listings use the e2e helpers as built: `startFleet()` (fresh database, Anna K. Owner, Piotr Member, FLT from the software template), `client(app, who)` with `get/post/patch/put/delete`, `signInAs`, `rows`, `one`, `auditRows`, `eventRows`, `untilWaiting`, `connect`, `TEST_MIGRATION_URL`, `TEST_APP_URL`, `createIssue`, `tokenFor` (`support/mcp.ts`). `Person` is `{ cookie, userId }`.

### Task 0: Reconcile with the code as built

**Files:** none changed. A report, `.superpowers/sdd/<m7 folder>/m7-0-reconcile.md`.

- [ ] **Step 1: Compare and report**

One line per name: what this plan assumes, what the tree has, "same" or the difference.

| Name | Assumed |
|---|---|
| migrations | `0001` to `0006`; the next is `0007`; `0003` created `unique (project_id, name)` on `issue_type` and `status` unnamed (report their names from `pg_constraint` on a migrated test database: expected `issue_type_project_id_name_key`, `status_project_id_name_key`) |
| `ProjectService` | `create`, `list`, `people`, `getSchema` as in facts 1.3; `getSchema` reads three tables with `Promise.all` outside a transaction |
| `ProjectMembersService.command` | org `for share` → project `forNoKeyUpdate` → `liveBindings` → `defineAbilityFor` → 404 / `Denied` |
| `IssueService` | `create` locks the project `forNoKeyUpdate`; `update` and `transition` lock only the issue row; `load()` builds every `Issue`; history `ID_FIELDS = status, type, assignee`; `findAssignee(trx, userId, projectId)` module function |
| `AuditLogService` | `AuditDetails`, `AUDIT_DETAIL_KEYS`, target `'user' \| 'project' \| 'token' \| 'issue'`, `Denied`, `refusals`, `byCaller` |
| `ability.ts` | Organisation actions `read \| updateSettings \| nameOwner`; Admin has only `read` on Organisation; `TOKEN_KEEPS` lists Organisation `read` only |
| contracts | `projectSchema` without `archivedAt`; `projectDetailSchema` without `configVersion`, `fields`; `issueSchema` without `customValues`; `historyChangeSchema` without `fieldName`; `getProjectSchemaOutput = z.omit(projectDetailSchema, { role: true })` |
| test support | `startFleet`, `createIssue`, `client` with `put` and `delete`, `untilWaiting`, `WRITE_WAITING`, `auditRows`, `eventRows`, `tokenFor` |
| web | `issues/` as before wave C (`issue-page.*`, `issue.store.ts`, no `details-rail.ts`) or after it (`details-rail.ts`, `issue-editor.ts`, `property-options.ts`): say which, and which wave C tasks are committed on `main`; whether `issue-list-page.html` has a "Members" link; `ApiClient` `get/post/patch/put/delete`; `SessionStore.can`; `ui/atoms/menu.ts`; `Select` with `searchable`, `label`, `busy`, `placeholder`, `look`; `ConfirmDialog`; `Disclosure`; `RadioTiles`; `FormField`; `Checkbox`; `StatusFlow`; `PageHeader`; `PageState`; `Split`; `EmptyState` |
| fixtures | every typed fixture of `ProjectDetail`, `Project`, `ProjectListItem`, `Issue`, `IssueListItem`, `HistoryChange` in `apps/web/src` (`grep -rln "visibility: '" apps/web/src`), `apps/api/test` and `packages/contracts/src/*.spec.ts` |
| mockups | no `settings-*` in `docs/design/beacon/`; whether `issue-c-rail-*` exist |
| `scripts/ui-boundaries.test.mjs` | `FEATURES` list (without `settings`) |

Also report: every `forUpdate|forNoKeyUpdate|forShare|forKeyShare` in `apps/api/src` (file, line, table), to check decision 4's order against them; every test that edits `workflow_transition`, `status` or `issue_type` by hand as the migration role (`issues-transition.e2e-spec.ts` "follows the workflow once a project narrows it"), which Task 9 may move onto the new route.

- [ ] **Step 2: Checkpoint**

No commit. The controller corrects the Consumes lines before Task 2, renumbers the migration if `0007` is taken, and records which wave C tasks are on `main` (the gate of "Groups").

---

### Task 1: Mockups first (controller)

This task is the controller's, not an implementer's. The API group does not wait for it; the web group does (decision 2).

**Files:**
- Create (the controller): every file of the "Mockups" table, HTML and PNG, in `docs/design/beacon/`.
- Modify (the controller): `docs/design/design-system.md` section 11, row B5 (the files above; the parts; "built by default, owner instruction 2026-11-21").

- [ ] **Step 1: Draw**

To the "Mockups" table and its data. Draw with the parts that exist (form field, radio tiles, select with search, menu panel, confirm dialog, disclosure, checkbox, status glyph, type icon, chip, face, page header, split, empty state, page state, status flow) and the five 5.5 parts this milestone adds (Switch, Reorderable list, Colour swatch group, Save bar, Settings nav) plus the Transition list per target (decision 11). Name in each frame's caption the decision it shows.

- [ ] **Step 2: Review (two lenses) and fix**

A fidelity review (tokens, type, spacing against the Gen 2 mockups; contrast of every new pair: a glyph on `--card`, the switch thumb on its track in both themes, the chosen swatch's ring) and a completeness review (every frame of the table, every state of decision 36, every string of decisions 8, 9, 11, 16, 17, 22, 30 word for word, keyboard paths drawn: focus on a drag handle, Move up, a switch, a swatch). Fix the blockers in the HTML. Record in the checkpoint which defaults of decision 37 and which open choices (h1 or crumb; nav as list or select at 390; the nav column's width token) were taken; Task 29 sends them to the owner.

- [ ] **Step 3: Checkpoint**

Files: `docs/design/beacon/settings-*`, `docs/design/design-system.md`. Suggested message: `docs: Beacon mockups for project settings, organisation fields and custom fields on the issue page`.

---

### Task 2: Migration `0007_project_configuration` (shared, first)

**Files:**
- Create: `apps/api/src/db/migrations/0007_project_configuration.ts`, `apps/api/test/project-configuration-schema.e2e-spec.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/db.types.ts` (regenerated)

**Interfaces:**
- Consumes: the migration pattern of `0005_api_tokens.ts` and `0006_project_access.ts` (a factory taking `appRole`, statements in order inside the migrator's transaction), `freshDatabase`, `rows`, `one`, `TEST_APP_URL`, `TEST_MIGRATION_URL`.
- Produces: the columns `project.config_version`, `issue_type.retired_at`, `status.retired_at`; the indexes `issue_type_active_name`, `status_active_name`, `custom_field_active_name`, `audit_log_project`; the checks `issue_type_name_length`, `issue_type_icon`, `status_name_length`, `status_color`, `status_resolutions`, `workflow_transition_not_to_itself`; the tables `custom_field`, `custom_field_project`; the grants of decision 34.

- [ ] **Step 1: Write the failing test**

```ts
import { type RawBuilder, sql } from 'kysely';
import { TEST_APP_URL, freshDatabase, one, rows } from './support/db.js';

describe('migration 0007_project_configuration', () => {
  let anna: string;
  let fleet: string;
  let org: string;
  const asApp = <T>(query: RawBuilder<T>) => rows(query, TEST_APP_URL);

  beforeAll(async () => {
    await freshDatabase();
    org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    anna = (
      await one(
        sql<{ id: string }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
      )
    ).id;
    fleet = (
      await one(
        sql<{ id: string }>`insert into project (org_id, key, name, created_by) values (${org}, 'FLT', 'Fleet', ${anna}) returning id`,
      )
    ).id;
  });

  const status = (name: string, extra: { category?: string; color?: string; resolutions?: string[] } = {}) =>
    rows(
      sql`insert into status (project_id, name, category, position, color, resolutions)
        values (${fleet}, ${name}, ${extra.category ?? 'todo'}, 0, ${extra.color ?? 'st-todo'}, ${extra.resolutions ?? []}::text[])
        returning id`,
    );

  it('starts every project at configuration version 1', async () => {
    expect(await one(sql<{ v: number }>`select config_version as v from project where id = ${fleet}`)).toEqual({ v: 1 });
  });
  it('keeps active status names unique in any case, and lets a retired name come back', async () => {
    const [done] = await status('Done', { category: 'done', color: 'st-done' });
    await expect(status('done', { category: 'done', color: 'st-done' })).rejects.toThrow(/status_active_name/);
    await rows(sql`update status set retired_at = now() where id = ${(done as { id: string }).id}`);
    await expect(status('DONE', { category: 'done', color: 'st-done' })).resolves.toHaveLength(1);
  });
  it.each([
    ['an empty name', '  ', {}, /status_name_length/],
    ['a 51-character name', 'x'.repeat(51), {}, /status_name_length/],
    ['a colour that is not a palette token', 'Blocked', { color: '#ff0000' }, /status_color/],
    ['resolutions on a to-do status', 'Parked', { resolutions: ['Later'] }, /status_resolutions/],
    ['21 resolutions', 'Shut', { category: 'done', color: 'st-closed', resolutions: Array.from({ length: 21 }, (_, i) => `R${i}`) }, /status_resolutions/],
  ])('refuses %s', async (_name, name, extra, error) => {
    await expect(status(name, extra)).rejects.toThrow(error);
  });
  it('keeps type names unique among active types, 1 to 50 characters, with a drawn icon', async () => {
    const type = (name: string, icon = 'task') =>
      rows(sql`insert into issue_type (project_id, name, icon, level, position) values (${fleet}, ${name}, ${icon}, 'standard', 0) returning id`);
    await type('Task');
    await expect(type('TASK')).rejects.toThrow(/issue_type_active_name/);
    await expect(type('Story', 'rocket')).rejects.toThrow(/issue_type_icon/);
    await expect(type('')).rejects.toThrow(/issue_type_name_length/);
  });
  it('has dropped the case-sensitive unique names of 0003', async () => {
    const names = await rows(
      sql<{ conname: string }>`select conname from pg_constraint where conname in ('issue_type_project_id_name_key', 'status_project_id_name_key')`,
    );
    expect(names).toEqual([]);
  });
  it('refuses a transition from a status to itself', async () => {
    const [todo] = (await status('To do')) as { id: string }[];
    await expect(
      rows(sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${fleet}, ${todo?.id}, ${todo?.id}, 'To do')`),
    ).rejects.toThrow(/workflow_transition_not_to_itself/);
  });
  it('makes a custom field with its options, and refuses options on a field that has none', async () => {
    const field = (type: string, options: unknown[]) =>
      rows(
        sql`insert into custom_field (org_id, name, type, options, position, created_by)
          values (${org}, ${`F ${type} ${options.length}`}, ${type}, ${JSON.stringify(options)}::jsonb, 0, ${anna}) returning id`,
      );
    await expect(field('select', [{ id: '019aa0c0-0000-7000-8000-000000000001', label: 'Northwind', color: 'st-review', retired: false }])).resolves.toHaveLength(1);
    await expect(field('text', [{ id: 'x' }])).rejects.toThrow(/custom_field_options/);
    await expect(field('rating', [])).rejects.toThrow(/custom_field_type/);
  });
  it('keeps active field names unique in any case', async () => {
    const named = (name: string) =>
      rows(sql`insert into custom_field (org_id, name, type, position, created_by) values (${org}, ${name}, 'text', 0, ${anna}) returning id`);
    await named('Customer');
    await expect(named('customer')).rejects.toThrow(/custom_field_active_name/);
  });
  it.each([
    ['project', 'key'],
    ['project', 'org_id'],
    ['project', 'created_by'],
    ['issue_type', 'project_id'],
    ['status', 'project_id'],
    ['workflow_transition', 'to_status_id'],
    ['workflow_transition', 'from_status_id'],
    ['custom_field', 'type'],
    ['custom_field', 'org_id'],
    ['custom_field_project', 'field_id'],
    ['custom_field_project', 'project_id'],
  ])('gives the application role no right to update %s.%s', async (table, column) => {
    const [row] = await asApp(
      sql<{ can: boolean }>`select has_column_privilege(current_user, ${`public.${table}`}, ${column}, 'UPDATE') as can`,
    );
    expect(row).toEqual({ can: false });
  });
  it.each([
    ['project', 'name'],
    ['project', 'visibility'],
    ['project', 'archived_at'],
    ['project', 'config_version'],
    ['project', 'next_issue_number'],
    ['issue_type', 'retired_at'],
    ['status', 'resolutions'],
    ['status', 'category'],
    ['workflow_transition', 'name'],
    ['custom_field', 'options'],
    ['custom_field', 'retired_at'],
    ['custom_field_project', 'enabled'],
    ['custom_field_project', 'type_ids'],
  ])('lets the application role update %s.%s', async (table, column) => {
    const [row] = await asApp(
      sql<{ can: boolean }>`select has_column_privilege(current_user, ${`public.${table}`}, ${column}, 'UPDATE') as can`,
    );
    expect(row).toEqual({ can: true });
  });
  it.each(['custom_field', 'custom_field_project', 'project', 'status', 'issue_type'])(
    'gives the application role no right to delete from %s',
    async (table) => {
      const [row] = await asApp(
        sql<{ can: boolean }>`select has_table_privilege(current_user, ${`public.${table}`}, 'DELETE') as can`,
      );
      expect(row).toEqual({ can: false });
    },
  );
  it.each(['INSERT', 'DELETE'])('still lets the application role %s transitions', async (privilege) => {
    // One privilege per question: has_table_privilege with a list answers true when any one is held.
    const [row] = await asApp(
      sql<{ can: boolean }>`select has_table_privilege(current_user, 'public.workflow_transition', ${privilege}) as can`,
    );
    expect(row).toEqual({ can: true });
  });
  it('indexes the configuration changes of a project', async () => {
    const [index] = await rows(sql<{ indexdef: string }>`select indexdef from pg_indexes where indexname = 'audit_log_project'`);
    expect(index?.indexdef).toBe(
      "CREATE INDEX audit_log_project ON public.audit_log USING btree (target_id, id DESC) WHERE (target_type = 'project'::text)",
    );
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-configuration-schema`
Expected: FAIL: `config_version` does not exist; the checks and tables are missing; `has_column_privilege` answers true for `project.key`.

- [ ] **Step 3: Implement**

New file:

```ts
import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Project configuration (milestone 7): one version for a project's configuration, statuses and types retired instead of deleted, the rules the code relied on made checks, custom fields and where a project switches them on, an index for a project's configuration history, and the application role's update rights narrowed to the columns the product changes (decision 34).
export function projectConfiguration(appRole: string): Migration {
  const app = sql.ref(appRole);
  const colours = sql`('st-todo', 'st-reopened', 'st-progress', 'st-review', 'st-readyqa', 'st-inqa', 'st-done', 'st-closed')`;
  return {
    async up(db) {
      const statements = [
        // Compared and bumped by every settings command (decision 3).
        sql`alter table project add column config_version integer not null default 1 check (config_version > 0)`,
        // Retired, never deleted: issues, history and frozen names still point at them (decision 6).
        sql`alter table issue_type add column retired_at timestamptz`,
        sql`alter table status add column retired_at timestamptz`,
        // Names unique among active rows in any case: REST, MCP and search match names case-insensitively (decision 12). A migration on data with two names differing only in case fails here, loudly; nothing through the API could make such data.
        sql`alter table issue_type drop constraint issue_type_project_id_name_key`,
        sql`alter table status drop constraint status_project_id_name_key`,
        sql`create unique index issue_type_active_name on issue_type (project_id, lower(name)) where retired_at is null`,
        sql`create unique index status_active_name on status (project_id, lower(name)) where retired_at is null`,
        sql`alter table issue_type add constraint issue_type_name_length check (length(btrim(name)) between 1 and 50)`,
        sql`alter table status add constraint status_name_length check (length(btrim(name)) between 1 and 50)`,
        // The three icons the interface draws, the eight palette tokens the glyph is drawn from (decision 14).
        sql`alter table issue_type add constraint issue_type_icon check (icon in ('task', 'bug', 'epic'))`,
        sql`alter table status add constraint status_color check (color in ${colours})`,
        // Resolutions belong to done statuses (spec 5); a list on an open status made every move into it a 500 (M3 carried forward).
        sql`alter table status add constraint status_resolutions check ((category = 'done' or cardinality(resolutions) = 0) and cardinality(resolutions) <= 20)`,
        sql`alter table workflow_transition add constraint workflow_transition_not_to_itself check (from_status_id is distinct from to_status_id)`,
        // Defined once for the organisation (spec 5, 7). Options only for the two select types, as [{ id, label, color, retired }] (decision 19); the service checks their shape.
        sql`
          create table custom_field (
            id uuid primary key default uuidv7(),
            org_id uuid not null references organisation(id),
            name text not null constraint custom_field_name_length check (length(btrim(name)) between 1 and 60),
            type text not null constraint custom_field_type check (type in ('text', 'number', 'date', 'checkbox', 'select', 'multi_select', 'user')),
            options jsonb not null default '[]' constraint custom_field_options check (
              jsonb_typeof(options) = 'array'
              and jsonb_array_length(options) <= 50
              and (type in ('select', 'multi_select') or options = '[]'::jsonb)
            ),
            position integer not null,
            version integer not null default 1 check (version > 0),
            created_at timestamptz not null default now(),
            created_by uuid not null references "user"(id),
            retired_at timestamptz
          )
        `,
        sql`create unique index custom_field_active_name on custom_field (org_id, lower(name)) where retired_at is null`,
        // A field switched on (or off, keeping its values) in a project (decision 20). type_ids null: every type.
        sql`
          create table custom_field_project (
            project_id uuid not null references project(id),
            field_id uuid not null references custom_field(id),
            enabled boolean not null,
            required boolean not null default false,
            type_ids uuid[] check (type_ids is null or cardinality(type_ids) between 1 and 50),
            primary key (project_id, field_id)
          )
        `,
        // The changes list of a project's settings (decision 27). A plain create index inside the migration's transaction blocks audit writes while it builds: fine at self-hosted sizes; a large instance would build it concurrently outside the transaction.
        sql`create index audit_log_project on audit_log (target_id, id desc) where target_type = 'project'`,
        // Update rights narrowed to what the product changes; a key, an owner, a parent project or a field's type never changes (decision 34). Deletes: statuses, types and projects lost theirs in 0003; fields and switches never had a reason to.
        sql`revoke update on project, issue_type, status, workflow_transition, custom_field, custom_field_project from ${app}`,
        sql`revoke delete on custom_field, custom_field_project from ${app}`,
        sql`grant update (name, description, visibility, archived_at, next_issue_number, config_version) on project to ${app}`,
        sql`grant update (name, icon, level, position, retired_at) on issue_type to ${app}`,
        sql`grant update (name, category, color, position, resolutions, retired_at) on status to ${app}`,
        sql`grant update (name) on workflow_transition to ${app}`,
        sql`grant update (name, options, position, version, retired_at) on custom_field to ${app}`,
        sql`grant update (enabled, required, type_ids) on custom_field_project to ${app}`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
```

`index.ts`: import `projectConfiguration` from `./0007_project_configuration.js` and add `'0007_project_configuration': projectConfiguration,` after `0006`.

Why every table keeps one updatable column: PostgreSQL requires the `UPDATE` privilege on at least one column of a table for `FOR UPDATE`, `FOR NO KEY UPDATE`, `FOR SHARE` and `FOR KEY SHARE` on it. The settings command locks `project` and the field commands lock `custom_field`; both keep column grants. `role_binding` kept `role` in 0006 for the same reason.

Regenerate the types against the test database as `scripts/ci.sh` does (build the API, drop and recreate `public`, `node apps/api/dist/migrate-cli.js` with `MIGRATION_DATABASE_URL` set to the test migration URL, then `DATABASE_URL=<test migration url> pnpm --filter @wilco/api db:types`). Expected diff in `db.types.ts`: `Project.config_version`, `IssueType.retired_at`, `Status.retired_at`, the interfaces `CustomField` and `CustomFieldProject`, and their entries in `DB`.

Edge cases this task pins: names in any case among active rows and a retired name reused; the length, icon, colour, resolutions and self-move checks; options only on select fields; every narrowed grant both ways; delete refused on the five tables; transitions still replaceable. The data of existing projects passes every check (the templates' names, icons, colours and Closed's three resolutions on a done status). Checked for this plan: the rows existing tests make by hand also pass the new checks, so no existing test flips: `issues-read.e2e-spec.ts` renames In progress to "Doing" and Bug to "Defect" (lines 228 and 229), `issues-schema.e2e-spec.ts` inserts Task (`task`), To do (`st-todo`), a status of category `blocked` that it expects the category check to refuse (still refused by that check), and two from-any transitions to one status that it expects the unique to refuse (the new self-move check does not fire: from is null), and `issues-transition.e2e-spec.ts` inserts In progress → Done.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `migrate.e2e-spec.ts` and `role-guard.e2e-spec.ts` included, the whole existing suite unchanged (nothing in the product writes a column the grants took away; if a test fails on a privilege, report the statement instead of widening a grant).

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/db/**`, `apps/api/test/project-configuration-schema.e2e-spec.ts`. Suggested message: `feat(api): migration for project configuration and custom fields`.

---

### Task 3: Contracts, their producers and every fixture (shared, before the split)

After this task neither group edits `packages/contracts`. It adds every new key, fills it in the API with what exists today (no fields, no custom values, `configVersion` from the column, `archivedAt` from the column), and flips every typed fixture.

**Files:**
- Create: `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`
- Modify: `packages/contracts/src/projects.ts`, `issues.ts`, `mcp.ts`, `index.ts`, `projects.spec.ts`; `apps/api/src/projects/project.service.ts` (`create`, `list`, `getSchema` emit the new keys), `apps/api/src/issues/issue.service.ts` (`load` emits `customValues: {}`), `apps/api/src/mcp/text.ts` (`schemaLines` takes `Omit<ProjectDetail, 'role' | 'configVersion'>`); every fixture Task 0 listed (`apps/web/src/app/issues/testing.ts`, `apps/web/src/app/people/testing.ts`, inline fixtures in web specs, `apps/api/test/*.e2e-spec.ts` that compare whole bodies)

**Interfaces:**
- Consumes: `storable`, `versionSchema`, `projectKeySchema`, `personRefSchema`, the existing schemas.
- Produces (exact):

```ts
// packages/contracts/src/projects.ts (added or changed)
export const projectNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable());
export const projectDescriptionSchema = z.string().check(z.trim(), z.maxLength(200), storable());
// createProjectSchema uses the two above instead of its inline copies (same checks).

// The eight palette tokens a status or a select option is drawn with; the glyph's shape is tied to the token (design system 5.1).
export const STATUS_COLOURS = ['st-todo', 'st-reopened', 'st-progress', 'st-review', 'st-readyqa', 'st-inqa', 'st-done', 'st-closed'] as const;
export const statusColourSchema = z.enum(STATUS_COLOURS);
export type StatusColour = z.infer<typeof statusColourSchema>;
// The tokens whose glyph fits each category (decision 14): rings for to do, partly filled for in progress, checks for done. The first is the default.
export const STATUS_COLOURS_BY_CATEGORY = {
  todo: ['st-todo', 'st-reopened'],
  in_progress: ['st-progress', 'st-review', 'st-readyqa', 'st-inqa'],
  done: ['st-done', 'st-closed'],
} as const satisfies Record<StatusCategory, readonly StatusColour[]>;
// The icons the interface draws.
export const TYPE_ICONS = ['task', 'bug', 'epic'] as const;
export const typeIconSchema = z.enum(TYPE_ICONS);
export type TypeIcon = z.infer<typeof typeIconSchema>;
export const typeLevelSchema = z.enum(['epic', 'standard']);

export const CUSTOM_FIELD_TYPES = ['text', 'number', 'date', 'checkbox', 'select', 'multi_select', 'user'] as const;
export const customFieldTypeSchema = z.enum(CUSTOM_FIELD_TYPES);
export type CustomFieldType = z.infer<typeof customFieldTypeSchema>;
export const fieldOptionSchema = z.object({ id: z.uuid(), label: z.string(), color: statusColourSchema, retired: z.boolean() });
export type FieldOption = z.infer<typeof fieldOptionSchema>;
// An organisation's field definition (decision 19).
export const customFieldSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: customFieldTypeSchema,
  options: z.array(fieldOptionSchema),
  version: z.int().check(z.positive()),
  retiredAt: z.nullable(z.iso.datetime()),
});
export type CustomField = z.infer<typeof customFieldSchema>;
// A field switched on in a project, as issues show it (decision 24): options include retired ones, flagged; typeIds null for every type.
export const projectFieldSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: customFieldTypeSchema,
  options: z.array(fieldOptionSchema),
  required: z.boolean(),
  typeIds: z.nullable(z.array(z.uuid())),
});
export type ProjectField = z.infer<typeof projectFieldSchema>;

export const projectSchema = z.object({
  id: z.uuid(),
  key: projectKeySchema,
  name: z.string(),
  description: z.nullable(z.string()),
  visibility: visibilitySchema,
  archivedAt: z.nullable(z.iso.datetime()), // added
});
export const projectDetailSchema = z.extend(projectSchema, {
  types: z.array(issueTypeSchema),
  statuses: z.array(statusSchema),
  transitions: z.array(transitionSchema),
  fields: z.array(projectFieldSchema), // added
  configVersion: z.int().check(z.positive()), // added
  role: projectRoleSchema,
});

// packages/contracts/src/issues.ts (added or changed)
// A stored custom value; its shape per field type is the API's to check (decision 21).
export const customValueSchema = z.union([
  z.string().check(z.maxLength(2000), storable()),
  z.number(),
  z.boolean(),
  z.array(z.string()).check(z.maxLength(20)),
]);
export type CustomValue = z.infer<typeof customValueSchema>;
// Field ids to values, null clears; at most 50 at once. Unlike the `id` of settings.ts, the keys are not lower-cased here (a record's key schema checks, it does not rewrite keys): IssueService.update lower-cases them and refuses a key repeated after that (Task 12).
export const customValuesPatchSchema = z
  .record(z.uuid(), z.nullable(customValueSchema))
  .check(z.refine((values) => Object.keys(values).length <= 50, { message: 'too_big' }));
export const updateIssueSchema = z.extend(z.partial(z.omit(createIssueSchema, { id: true })), {
  version: versionSchema,
  customValues: z.optional(customValuesPatchSchema), // added
});
// issueSchema gains:
//   customValues: z.record(z.uuid(), customValueSchema),
// historyChangeSchema gains:
//   fieldName: z.optional(z.string()), // the current name of a custom field, for a change whose field is a field id

// packages/contracts/src/mcp.ts (changed)
export const getProjectSchemaOutput = z.omit(projectDetailSchema, { role: true, configVersion: true });
```

```ts
// packages/contracts/src/settings.ts (new file, whole)
import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { versionSchema } from './issues.js';
import {
  customFieldSchema,
  customFieldTypeSchema,
  projectDescriptionSchema,
  projectDetailSchema,
  projectNameSchema,
  statusCategorySchema,
  statusColourSchema,
  storable,
  typeIconSchema,
  typeLevelSchema,
  visibilitySchema,
} from './projects.js';

// Ids in a body are compared with the lower-case ids the database answers.
const id = z.uuid().check(z.toLowerCase());
// A status, type, resolution or option name (decision 12).
export const configNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(50), storable());
export const fieldNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(60), storable());
export const resolutionsSchema = z.array(configNameSchema).check(z.maxLength(20));

// Every settings command sends the configuration version it was based on (decision 3).
export const versionedSchema = z.strictObject({ version: versionSchema });
export type Versioned = z.infer<typeof versionedSchema>;

export const updateProjectSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(projectNameSchema),
  description: z.optional(projectDescriptionSchema), // '' clears it
  visibility: z.optional(visibilitySchema),
});
export type UpdateProject = z.infer<typeof updateProjectSchema>;

export const addTypeSchema = z.strictObject({
  version: versionSchema,
  name: configNameSchema,
  icon: typeIconSchema,
  level: typeLevelSchema,
});
export type AddType = z.infer<typeof addTypeSchema>;
export const changeTypeSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(configNameSchema),
  icon: z.optional(typeIconSchema),
  level: z.optional(typeLevelSchema),
});
export type ChangeType = z.infer<typeof changeTypeSchema>;

export const addStatusSchema = z.strictObject({
  version: versionSchema,
  name: configNameSchema,
  category: statusCategorySchema,
  color: statusColourSchema,
  resolutions: z.optional(resolutionsSchema),
});
export type AddStatus = z.infer<typeof addStatusSchema>;
export const changeStatusSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(configNameSchema),
  category: z.optional(statusCategorySchema),
  color: z.optional(statusColourSchema),
  resolutions: z.optional(resolutionsSchema), // the whole list
});
export type ChangeStatus = z.infer<typeof changeStatusSchema>;

// Retiring a status or type (decision 7): where its issues go, and for a status with resolutions which one.
export const retireSchema = z.strictObject({
  version: versionSchema,
  moveTo: z.optional(id),
  resolution: z.optional(configNameSchema),
});
export type Retire = z.infer<typeof retireSchema>;
// The whole active order (decision 13).
export const reorderSchema = z.strictObject({
  version: versionSchema,
  ids: z.array(id).check(z.minLength(1), z.maxLength(100)),
});
export type Reorder = z.infer<typeof reorderSchema>;

// Per target status: reachable from any status, or from these (decision 11). Every active status once.
export const workflowTargetSchema = z.strictObject({
  toStatusId: id,
  from: z.union([z.literal('any'), z.array(id).check(z.maxLength(100))]),
});
export type WorkflowTarget = z.infer<typeof workflowTargetSchema>;
export const workflowSchema = z.strictObject({
  version: versionSchema,
  targets: z.array(workflowTargetSchema).check(z.minLength(1), z.maxLength(100)),
});
export type Workflow = z.infer<typeof workflowSchema>;

// A project's switch for one organisation field (decision 20).
export const setProjectFieldSchema = z.strictObject({
  version: versionSchema,
  enabled: z.boolean(),
  required: z.boolean(),
  typeIds: z.nullable(z.array(id).check(z.minLength(1), z.maxLength(50))),
});
export type SetProjectField = z.infer<typeof setProjectFieldSchema>;
export const fieldSwitchSchema = z.object({
  field: customFieldSchema,
  enabled: z.boolean(),
  required: z.boolean(),
  typeIds: z.nullable(z.array(z.uuid())),
});
export type FieldSwitch = z.infer<typeof fieldSwitchSchema>;

// What the settings screens read, and what every settings command answers (decision 25).
export const projectSettingsSchema = z.object({
  project: projectDetailSchema,
  inUse: z.object({ statuses: z.array(z.uuid()), types: z.array(z.uuid()) }),
  fields: z.array(fieldSwitchSchema),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

// The organisation's field definitions (decision 19).
export const newOptionSchema = z.strictObject({ label: configNameSchema, color: statusColourSchema });
export const optionChangeSchema = z.strictObject({
  id: z.optional(id), // absent: a new option
  label: configNameSchema,
  color: statusColourSchema,
  retired: z.boolean(),
});
export const createFieldSchema = z.strictObject({
  name: fieldNameSchema,
  type: customFieldTypeSchema,
  options: z.optional(z.array(newOptionSchema).check(z.maxLength(50))),
});
export type CreateField = z.infer<typeof createFieldSchema>;
export const changeFieldSchema = z.strictObject({
  version: versionSchema,
  name: z.optional(fieldNameSchema),
  options: z.optional(z.array(optionChangeSchema).check(z.maxLength(50))), // every option the field has, in the new order
});
export type ChangeField = z.infer<typeof changeFieldSchema>;
export const customFieldListSchema = z.array(customFieldSchema);

// The changes list (decision 27). Names are looked up when it is read; a subject that is gone reads null.
export const CONFIG_ACTIONS = [
  'project_created',
  'project_updated',
  'project_visibility_changed',
  'project_archived',
  'project_unarchived',
  'issue_type_added',
  'issue_type_changed',
  'issue_type_retired',
  'issue_types_reordered',
  'status_added',
  'status_changed',
  'status_retired',
  'statuses_reordered',
  'workflow_changed',
  'project_field_changed',
] as const;
export const configActionSchema = z.enum(CONFIG_ACTIONS);
export type ConfigAction = z.infer<typeof configActionSchema>;
export const configChangeSchema = z.object({
  id: z.string(),
  occurredAt: z.iso.datetime(),
  actor: z.nullable(personRefSchema),
  action: configActionSchema,
  subject: z.nullable(z.string()), // the type, status or field it is about, as named now
  movedTo: z.nullable(z.string()), // where a retire moved the issues, as named now
  fields: z.array(z.string()), // which parts changed: name, description, icon, level, color, category, resolutions, enabled, required, typeIds
  from: z.nullable(visibilitySchema),
  to: z.nullable(visibilitySchema),
  enabled: z.nullable(z.boolean()),
});
export type ConfigChange = z.infer<typeof configChangeSchema>;
export const configChangePageSchema = z.object({
  items: z.array(configChangeSchema),
  nextCursor: z.nullable(z.string()),
});
export type ConfigChangePage = z.infer<typeof configChangePageSchema>;
```

`index.ts` exports every name above (schemas and types).

- [ ] **Step 1: Write the failing specs**

`packages/contracts/src/settings.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  changeFieldSchema,
  customValuesPatchSchema,
  reorderSchema,
  retireSchema,
  setProjectFieldSchema,
  updateIssueSchema,
  updateProjectSchema,
  workflowSchema,
} from './index.js';

const ID = '019aa0c0-0000-7000-8000-000000000001';
const codes = (result: { success: boolean; error?: { issues: { code: string; path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => [issue.path.join('.'), issue.code]) ?? [];

describe('settings contracts', () => {
  it('trims a project name and refuses an empty one', () => {
    expect(updateProjectSchema.parse({ version: 3, name: '  Fleet  ' })).toEqual({ version: 3, name: 'Fleet' });
    expect(codes(updateProjectSchema.safeParse({ version: 3, name: '  ' }))).toEqual([['name', 'too_small']]);
  });
  it('refuses a body without a version, and any unknown key', () => {
    expect(codes(retireSchema.safeParse({ moveTo: ID }))).toEqual([['version', 'invalid_type']]);
    expect(codes(reorderSchema.safeParse({ version: 1, ids: [ID], extra: 1 }))).toEqual([['', 'unrecognized_keys']]);
  });
  it('lower-cases ids', () => {
    expect(reorderSchema.parse({ version: 1, ids: [ID.toUpperCase()] }).ids).toEqual([ID]);
  });
  it("takes a workflow target from 'any' or from a list", () => {
    expect(workflowSchema.parse({ version: 1, targets: [{ toStatusId: ID, from: 'any' }] }).targets[0]?.from).toBe('any');
    expect(workflowSchema.parse({ version: 1, targets: [{ toStatusId: ID, from: [] }] }).targets[0]?.from).toEqual([]);
    expect(workflowSchema.safeParse({ version: 1, targets: [{ toStatusId: ID, from: 'all' }] }).success).toBe(false);
  });
  it('takes null typeIds for every type and refuses an empty list', () => {
    expect(setProjectFieldSchema.safeParse({ version: 1, enabled: true, required: false, typeIds: null }).success).toBe(true);
    expect(setProjectFieldSchema.safeParse({ version: 1, enabled: true, required: false, typeIds: [] }).success).toBe(false);
  });
  it('takes options with or without an id, and needs retired on each', () => {
    expect(changeFieldSchema.safeParse({ version: 1, options: [{ label: 'Northwind', color: 'st-review', retired: false }] }).success).toBe(true);
    expect(changeFieldSchema.safeParse({ version: 1, options: [{ label: 'Northwind', color: 'st-review' }] }).success).toBe(false);
    expect(changeFieldSchema.safeParse({ version: 1, options: [{ label: 'Northwind', color: '#00f', retired: false }] }).success).toBe(false);
  });
  it('takes custom values by field id, null to clear, at most 50', () => {
    expect(updateIssueSchema.parse({ version: 2, customValues: { [ID]: null } }).customValues).toEqual({ [ID]: null });
    expect(updateIssueSchema.safeParse({ version: 2, customValues: { 'not-an-id': 'x' } }).success).toBe(false);
    expect(updateIssueSchema.safeParse({ version: 2, customValues: { [ID]: Number.POSITIVE_INFINITY } }).success).toBe(false);
    const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`019aa0c0-0000-7000-8000-${String(i).padStart(12, '0')}`, 'x']));
    expect(customValuesPatchSchema.safeParse(many).success).toBe(false);
  });
});
```

`projects.spec.ts`: its project list item fixture gains `archivedAt: null`; a case `parses a project detail with its fields and configuration version` (one field of type select with a retired option).

Every other fixture flip is mechanical: Step 2 lists them.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/contracts test`
Expected: FAIL (no `settings.ts`, no `customValues`).

Then, after Step 3's contract changes and before the producers and fixtures: `pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/web exec tsc --noEmit -p tsconfig.app.json && pnpm --filter @wilco/web exec tsc --noEmit -p tsconfig.spec.json` lists every producer and fixture that misses a key: that list is the rest of this task (expected: `project.service.ts` `create`, `list`, `getSchema`; `issue.service.ts` `load`; `text.ts` `schemaLines`; `issues/testing.ts`, `people/testing.ts`, `projects/*.spec.ts`, `shell/*.spec.ts`, `connect/*.spec.ts` fixtures of projects and issues).

- [ ] **Step 3: Implement**

Contracts as in Interfaces. Producers, with today's data only:
- `ProjectService.create` answers `{ ...inserted, visibility, archivedAt: null }`.
- `ProjectService.list` selects `p.archived_at` and maps `archivedAt: row.archived_at?.toISOString() ?? null`.
- `ProjectService.getSchema` selects `description, archived_at, config_version` in the description read it already makes, and answers `archivedAt`, `configVersion`, `fields: []`. (Task 5 moves this into `detailOf`, filters retired rows and reads `fields` from `custom_field_project`, empty until Task 11 lets a project switch one on.)
- `IssueService.load` answers `customValues: {}` (Task 12 fills it).
- `text.ts` `schemaLines(project: Omit<ProjectDetail, 'role' | 'configVersion'>)`: the parameter type only. `tools.ts` does not change: `getProjectSchemaOutput.parse` already strips `configVersion` (a `z.object` drops unknown keys), and `schemaLines(detail)` type-checks against the narrower parameter.
- Fixtures: add `archivedAt: null` to every `Project`/`ProjectListItem`/`ProjectDetail` fixture, `configVersion: 1` and `fields: []` to every `ProjectDetail`, `customValues: {}` to every `Issue`. API e2e files that compare a whole project or issue body (`toEqual`) gain the keys; those that use `toMatchObject` do not change.

Edge cases this task pins: a name of spaces; a body without a version; an unknown key; upper-case ids; `'any'` against `[]` against a word; `typeIds` null against `[]`; an option without `retired`; a colour that is not a token; a custom value of Infinity, a key that is not a uuid, 51 keys.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/contracts test && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass; no behaviour changed (the API answers the new keys with today's values).

Browser check: no UI change. On the dev stack the project list, an issue list and an issue page load as before (the parse of the new keys works).

- [ ] **Step 5: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/src/projects/project.service.ts`, `apps/api/src/issues/issue.service.ts`, `apps/api/src/mcp/text.ts`, the fixtures and e2e files changed. Suggested message: `feat(contracts): settings, custom fields and values, archived projects`.

Then the controller creates the web group's worktree `wilco-m7-web` on `feat/m7-web`, branched from `feat/m7-api` (decision 1, "Groups"); the API group stays in `wilco-m7`.

---

## API group (Tasks 4 to 15)

Runs in the worktree on `feat/m7-api`. No file under `apps/web`, `e2e/` or `packages/contracts`.

### Task 4: Who may define fields, and the audit vocabulary

**Files:**
- Modify: `apps/api/src/access/ability.ts` (+ `ability.spec.ts`), `apps/api/src/access/ability-matrix.spec.ts`, `apps/api/test/support/access-matrix.ts`, `apps/api/src/audit/audit-log.service.ts` (+ `audit-log.service.spec.ts`), `apps/api/test/access-agreement.e2e-spec.ts` (only if it iterates `CHECKS`)

**Interfaces:**
- Consumes: `defineAbilityFor`, `TOKEN_KEEPS`, `AuditDetails`, `AUDIT_DETAIL_KEYS`, `MATRIX`, `CHECKS`.
- Produces: the action `defineFields` on `Organisation` (Owner, Admin; never a token); the check `'fields define'` in the matrix; the audit actions of decision 26 with their detail keys; the target type `'custom_field'`.

- [ ] **Step 1: Write the failing tests**

`ability.spec.ts` (added):

```ts
it.each([
  ['an Owner', 'Owner', true],
  ['an Admin', 'Admin', true],
  ['a Member', 'Member', false],
] as const)('lets %s define fields: %s', (_name, role, expected) => {
  const ability = defineAbilityFor(sessionCaller('u-1'), [{ scopeType: 'organisation', scopeId: 'org-1', role }]);
  expect(allowed(ability, 'defineFields', subject('Organisation', { id: 'org-1' }))).toBe(expected);
});
it('never lets a token define fields, whatever its owner may do', () => {
  const ability = defineAbilityFor(tokenCaller('u-1', 'issues:write', null), [{ scopeType: 'organisation', scopeId: 'org-1', role: 'Owner' }]);
  expect(allowed(ability, 'defineFields', subject('Organisation', { id: 'org-1' }))).toBe(false);
});
```

(`sessionCaller` and `tokenCaller` are the spec file's own helpers; if they are named differently, use them under their names.)

`access-matrix.ts`: `Check` gains `'fields define'`, `CHECKS` ends with it, and each row's `allowed` gains `'fields define': (org === 'Owner' || org === 'Admin') && credential === 'session'` (organisation-wide: the visibility and the binding do not matter). `ability-matrix.spec.ts`'s `ask` gains `case 'fields define': return allowed(ability, 'defineFields', subject('Organisation', { id: 'org-1' }));`. The row count stays 288.

`audit-log.service.spec.ts` "lists the keys each action may carry": its expected table gains the rows below.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test -- ability audit-log`
Expected: FAIL: `defineFields` is not an action (a type error in the spec, or false for the Owner); the key table differs.

- [ ] **Step 3: Implement**

```diff
--- a/apps/api/src/access/ability.ts
+++ b/apps/api/src/access/ability.ts
@@
   | [
-      'read' | 'updateSettings' | 'nameOwner',
+      'read' | 'updateSettings' | 'nameOwner' | 'defineFields',
       'Organisation' | (OrganisationSubject & ForcedSubject<'Organisation'>),
     ]
@@
   if (role === 'Owner') {
-    can(['read', 'updateSettings', 'nameOwner'], 'Organisation');
+    can(['read', 'updateSettings', 'nameOwner', 'defineFields'], 'Organisation');
@@
   } else if (role === 'Admin') {
-    can('read', 'Organisation');
+    // Custom field definitions are the organisation's, managed by Owners and Admins (spec 9, decision 18). Organisation settings stay with Owners.
+    can(['read', 'defineFields'], 'Organisation');
```

`TOKEN_KEEPS` is unchanged: it keeps only `read` on `Organisation`, so a token drops `defineFields`.

`audit-log.service.ts`:

```ts
// AuditDetails, added (decision 26). Ids and fixed words only: never a name, a description, a label or a resolution.
type ChangedFields = ('name' | 'description' | 'icon' | 'level' | 'color' | 'category' | 'resolutions' | 'options')[];
  project_updated: { fields?: ChangedFields };
  project_visibility_changed: { from?: Visibility; to?: Visibility };
  project_archived: Record<string, never>;
  project_unarchived: Record<string, never>;
  issue_type_added: { typeId?: string };
  issue_type_changed: { typeId?: string; fields?: ChangedFields };
  issue_type_retired: { typeId?: string; movedTo?: string | null; issuesMoved?: number };
  issue_types_reordered: Record<string, never>;
  status_added: { statusId?: string };
  status_changed: { statusId?: string; fields?: ChangedFields };
  status_retired: { statusId?: string; movedTo?: string | null; issuesMoved?: number };
  statuses_reordered: Record<string, never>;
  workflow_changed: { statusIds?: string[] };
  project_field_changed: { fieldId?: string; enabled?: boolean; required?: boolean; typeIds?: string[] | null };
  custom_field_created: { type?: CustomFieldType };
  custom_field_changed: { fields?: ChangedFields; optionIds?: string[] };
  custom_field_retired: Record<string, never>;
  custom_field_restored: Record<string, never>;

// AUDIT_DETAIL_KEYS, added
  project_updated: ['fields'],
  project_visibility_changed: ['from', 'to'],
  project_archived: [],
  project_unarchived: [],
  issue_type_added: ['typeId'],
  issue_type_changed: ['typeId', 'fields'],
  issue_type_retired: ['typeId', 'movedTo', 'issuesMoved'],
  issue_types_reordered: [],
  status_added: ['statusId'],
  status_changed: ['statusId', 'fields'],
  status_retired: ['statusId', 'movedTo', 'issuesMoved'],
  statuses_reordered: [],
  workflow_changed: ['statusIds'],
  project_field_changed: ['fieldId', 'enabled', 'required', 'typeIds'],
  custom_field_created: ['type'],
  custom_field_changed: ['fields', 'optionIds'],
  custom_field_retired: [],
  custom_field_restored: [],

// target
  target?: { type: 'user' | 'project' | 'token' | 'issue' | 'custom_field'; id: string };
```

The detail keys are optional so a refusal can record the action with only what it knows (`{}` for a refused retire whose body named no destination, decision 26).

If `access-agreement.e2e-spec.ts` iterates `CHECKS` against SQL, it skips `'fields define'` (no SQL twin: no row is filtered by it); say so in a comment there.

Edge cases this task pins: Owner and Admin define fields, a Member does not, no token does whatever its scope and owner; `updateSettings` stays the Owner's alone (an existing case); an audit entry with a key outside its row still throws.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e access-agreement && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/access/**`, `apps/api/src/audit/**`, `apps/api/test/support/access-matrix.ts`, `apps/api/test/access-agreement.e2e-spec.ts` if changed. Suggested message: `feat(api): Owners and Admins define fields; the audit actions of project configuration`.

---

### Task 5: One lock for settings and issue commands, archived projects read-only, one snapshot for the schema

**Files:**
- Create: `apps/api/src/projects/config-command.ts`, `apps/api/src/projects/project-detail.ts`, `apps/api/test/project-lock.e2e-spec.ts`
- Modify: `apps/api/src/projects/project.service.ts` (`getSchema` through `detailOf`; `readRole` moves to `project-detail.ts`), `apps/api/src/issues/issue.service.ts` (the project lock in `update` and `transition`, `archived_at` in all three commands, retired rows left out)

**Interfaces:**
- Consumes: `visibleProjectIds`, `readableProject`, `projectNotFound`, `liveBindings`, `defineAbilityFor`, `allowed`, `projectRoleOf`, `drifted`, `AuditLogService.refusals`, `Denied`, `byCaller`, `organisationId`, `apiError`.
- Produces:

```ts
// projects/project-detail.ts
export function readRole(access: Access, project: ProjectSubject): ProjectRole; // moved from project.service.ts, unchanged
export function toCustomField(row: CustomFieldRow): CustomField;
export function detailOf(db: Kysely<DB>, access: Access, projectId: string): Promise<ProjectDetail>;
export function settingsOf(db: Kysely<DB>, access: Access, projectId: string): Promise<ProjectSettings>;
export function snapshot<T>(db: Kysely<DB>, read: (trx: Transaction<DB>) => Promise<T>): Promise<T>; // repeatable read, read only

// projects/config-command.ts
export type ConfigProject = { id: string; key: string; visibility: Visibility; archivedAt: Date | null; configVersion: number };
export type ConfigWork = (trx: Transaction<DB>, project: ConfigProject, access: Access) => Promise<boolean>;
export const settingsError: { archived; notArchived; versionConflict(version); lastInCategory; lastStandardType; statusInUse; typeInUse; tooMany(what); statusNotFound; typeNotFound; fieldNotFound };
export function configCommand(
  db: Kysely<DB>,
  audit: AuditLogService,
  access: Access,
  key: string,
  options: { version: number; refused: Pick<AuditEntry, 'action' | 'details'>; archived?: 'refuse' | 'only' },
  work: ConfigWork,
): Promise<ProjectSettings>;
```

- [ ] **Step 1: Write the failing test**

`apps/api/test/project-lock.e2e-spec.ts`:

```ts
import { issueSchema, projectDetailSchema } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { TEST_MIGRATION_URL, connect, rows, untilWaiting } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('the project lock between settings and issue commands', () => {
  let f: Fleet;
  const as = () => client(f.app, f.anna);
  // A settings command in flight, played by hand: it holds the project row FOR UPDATE until `release` commits what `during` did.
  async function holdingProject(during: (trx: Kysely<unknown>) => Promise<unknown>, request: () => PromiseLike<{ status: number; body: { code?: string } }>) {
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = 'FLT' for update`.execute(trx);
      // supertest sends only once something calls then(): Promise.resolve does, now.
      const answer = Promise.resolve(request());
      await untilWaiting(1);
      await during(trx);
      await trx.commit().execute();
      return await answer;
    } finally {
      await db.destroy();
    }
  }

  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f.app.close());

  it('makes an edit wait for a settings command that holds the project, and see what it committed', async () => {
    const issue = await createIssue(f, { title: 'Sync stalls when the clock changes' });
    const answer = await holdingProject(
      (trx) => sql`update issue_type set retired_at = now() where id = ${f.type('Bug').id}`.execute(trx),
      () => as().patch(`/issues/${issue.key}`, { version: 1, typeId: f.type('Bug').id }),
    );
    // It waited, then read the type as retired: an unknown type, nothing written.
    expect(answer.status).toBe(422);
    await rows(sql`update issue_type set retired_at = null where id = ${f.type('Bug').id}`);
  });
  it('makes a move wait the same way', async () => {
    const issue = await createIssue(f, { title: 'Export drops the last row' });
    const answer = await holdingProject(
      (trx) => sql`delete from workflow_transition where to_status_id = ${f.status('In QA').id}`.execute(trx),
      () => as().post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: f.status('In QA').id }),
    );
    expect(answer.status).toBe(422);
    expect(answer.body.code).toBe('transition_not_allowed');
    await rows(sql`insert into workflow_transition (project_id, from_status_id, to_status_id, name) values (${f.fleet.id}, null, ${f.status('In QA').id}, 'In QA')`);
  });
  it('refuses an issue write that waited for the archive, and writes nothing', async () => {
    const issue = await createIssue(f, { title: 'Map tiles flicker' });
    const answer = await holdingProject(
      (trx) => sql`update project set archived_at = now() where key = 'FLT'`.execute(trx),
      () => as().patch(`/issues/${issue.key}`, { version: 1, title: 'Map tiles flicker at night' }),
    );
    expect([answer.status, answer.body.code]).toEqual([409, 'project_archived']);
    await expect(as().post('/projects/FLT/issues', { title: 'One more' })).resolves.toMatchObject({ status: 409 });
    await expect(as().post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: f.status('Done').id })).resolves.toMatchObject({ status: 409 });
    expect(issueSchema.parse((await as().get(`/issues/${issue.key}`).expect(200)).body).title).toBe('Map tiles flicker');
    await rows(sql`update project set archived_at = null where key = 'FLT'`);
  });
  it('lets two issue commands of one project run side by side', async () => {
    const [a, b] = [await createIssue(f, { title: 'One' }), await createIssue(f, { title: 'Two' })];
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      // An issue command in flight holds the project FOR KEY SHARE: another issue command does not wait for it.
      await sql`select id from project where key = 'FLT' for key share`.execute(trx);
      await as().patch(`/issues/${a.key}`, { version: 1, title: 'One, renamed' }).expect(200);
      await as().post(`/issues/${b.key}/transition`, { version: 1, toStatusId: f.status('In progress').id }).expect(200);
      await as().post('/projects/FLT/issues', { title: 'Three' }).expect(201);
    } finally {
      await trx.rollback().execute();
      await db.destroy();
    }
  });
  it('answers active types and statuses only, with the configuration version and the archived time', async () => {
    await rows(sql`update status set retired_at = now() where id = ${f.status('Reopened').id}`);
    const detail = projectDetailSchema.parse((await as().get('/projects/FLT').expect(200)).body);
    expect(detail.statuses.map((s) => s.name)).not.toContain('Reopened');
    expect(detail).toMatchObject({ configVersion: 1, archivedAt: null, fields: [] });
    await rows(sql`update status set retired_at = null where id = ${f.status('Reopened').id}`);
  });
  it('never makes a new issue in a retired status or type', async () => {
    await rows(sql`update status set retired_at = now() where id = ${f.status('To do').id}`);
    await rows(sql`update issue_type set retired_at = now() where id = ${f.type('Task').id}`);
    try {
      const issue = issueSchema.parse((await as().post('/projects/FLT/issues', { title: 'Default check' }).expect(201)).body);
      // The next to-do status (Reopened) and the next standard type (Bug), by position.
      expect([issue.status.name, issue.type.name]).toEqual(['Reopened', 'Bug']);
    } finally {
      await rows(sql`update status set retired_at = null where id = ${f.status('To do').id}`);
      await rows(sql`update issue_type set retired_at = null where id = ${f.type('Task').id}`);
    }
  });
});
```

`holdingProject`'s release waits on `untilWaiting(1)`: the request has reached the lock. (The "settings command waits for an issue command in flight" direction needs a settings route and is in Task 6.)

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-lock`
Expected: FAIL: the edit and the move do not wait (`untilWaiting(1)` times out, because `update` and `transition` take no project lock); the archived writes answer 200; the retired Reopened is still listed (`configVersion` and `archivedAt` already pass, Task 3 added them); a new issue lands in the retired To do.

- [ ] **Step 3: Implement**

`apps/api/src/projects/project-detail.ts` (new):

```ts
import { subject } from '@casl/ability';
import type {
  CustomField,
  CustomFieldType,
  FieldOption,
  IssueType,
  ProjectDetail,
  ProjectRole,
  ProjectSettings,
  StatusCategory,
  Visibility,
} from '@wilco/contracts';
import type { Kysely, Transaction } from 'kysely';
import { allowed, projectRoleOf, type ProjectSubject } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { drifted } from '../access/visible-projects.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';

// The caller's role in a project the SQL filter let through. The ability refusing it, or no role, means the SQL and the rules have drifted: fail loudly, never drop or show the row (M6 decision 25).
export function readRole(access: Access, project: ProjectSubject): ProjectRole {
  const role = projectRoleOf(access.bindings, project);
  if (role === null || !allowed(access.ability, 'read', subject('Project', { ...project })))
    throw drifted('project', project.id);
  return role;
}

export type CustomFieldRow = {
  id: string;
  name: string;
  type: string;
  options: unknown;
  version: number;
  retired_at: Date | null;
};
export const toCustomField = (row: CustomFieldRow): CustomField => ({
  id: row.id,
  name: row.name,
  type: row.type as CustomFieldType,
  options: row.options as FieldOption[], // written only by CustomFieldService, in this shape
  version: row.version,
  retiredAt: row.retired_at?.toISOString() ?? null,
});

// Reads in one snapshot (decision 5): a settings command committing between two of them can never mix two configurations into one answer.
export function snapshot<T>(db: Kysely<DB>, read: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
  return db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only').execute(read);
}

// A project's configuration in whatever transaction `db` is: active types and statuses by position, transitions by the position of their target, the fields switched on in the organisation's order (decisions 6, 24).
export async function detailOf(db: Kysely<DB>, access: Access, projectId: string): Promise<ProjectDetail> {
  const project = await db
    .selectFrom('project')
    .select(['id', 'key', 'name', 'description', 'visibility', 'archived_at', 'config_version'])
    .where('id', '=', projectId)
    .executeTakeFirstOrThrow();
  const visibility = project.visibility as Visibility;
  const [types, statuses, transitions, fields] = await Promise.all([
    db
      .selectFrom('issue_type')
      .select(['id', 'name', 'icon', 'level'])
      .where('project_id', '=', projectId)
      .where('retired_at', 'is', null)
      .orderBy('position')
      .orderBy('id')
      .execute(),
    db
      .selectFrom('status')
      .select(['id', 'name', 'category', 'color', 'resolutions'])
      .where('project_id', '=', projectId)
      .where('retired_at', 'is', null)
      .orderBy('position')
      .orderBy('id')
      .execute(),
    db
      .selectFrom('workflow_transition as t')
      .innerJoin('status as target', 'target.id', 't.to_status_id')
      .select(['t.id', 't.name', 't.from_status_id', 't.to_status_id'])
      .where('t.project_id', '=', projectId)
      .where('target.retired_at', 'is', null)
      .orderBy('target.position')
      .orderBy('t.id')
      .execute(),
    db
      .selectFrom('custom_field_project as s')
      .innerJoin('custom_field as f', 'f.id', 's.field_id')
      .select(['f.id', 'f.name', 'f.type', 'f.options', 's.required', 's.type_ids'])
      .where('s.project_id', '=', projectId)
      .where('s.enabled', '=', true)
      .where('f.retired_at', 'is', null)
      .orderBy('f.position')
      .orderBy('f.id')
      .execute(),
  ]);
  return {
    id: project.id,
    key: project.key,
    name: project.name,
    description: project.description,
    visibility,
    archivedAt: project.archived_at?.toISOString() ?? null,
    configVersion: project.config_version,
    role: readRole(access, { id: project.id, visibility }),
    types: types.map((type) => ({ ...type, level: type.level as IssueType['level'] })),
    statuses: statuses.map((status) => ({ ...status, category: status.category as StatusCategory })),
    transitions: transitions.map((t) => ({ id: t.id, name: t.name, fromStatusId: t.from_status_id, toStatusId: t.to_status_id })),
    fields: fields.map((field) => ({
      id: field.id,
      name: field.name,
      type: field.type as CustomFieldType,
      options: field.options as FieldOption[],
      required: field.required,
      typeIds: field.type_ids,
    })),
  };
}

// What the settings screens read and every settings command answers (decision 25). ponytail: the in-use reads walk the project's live issues through issue_project_list; add an index on (status_id) where deleted_at is null when measured slow (decision 35).
export async function settingsOf(db: Kysely<DB>, access: Access, projectId: string): Promise<ProjectSettings> {
  const project = await detailOf(db, access, projectId);
  const orgId = await organisationId(db);
  const [statuses, types, switches] = await Promise.all([
    db.selectFrom('issue').select('status_id').distinct().where('project_id', '=', projectId).where('deleted_at', 'is', null).execute(),
    db.selectFrom('issue').select('type_id').distinct().where('project_id', '=', projectId).where('deleted_at', 'is', null).execute(),
    db
      .selectFrom('custom_field as f')
      .leftJoin('custom_field_project as s', (join) => join.onRef('s.field_id', '=', 'f.id').on('s.project_id', '=', projectId))
      .select(['f.id', 'f.name', 'f.type', 'f.options', 'f.version', 'f.retired_at', 's.enabled', 's.required', 's.type_ids'])
      .where('f.org_id', '=', orgId)
      .where('f.retired_at', 'is', null)
      .orderBy('f.position')
      .orderBy('f.id')
      .execute(),
  ]);
  return {
    project,
    inUse: { statuses: statuses.map((row) => row.status_id), types: types.map((row) => row.type_id) },
    fields: switches.map((row) => ({
      field: toCustomField(row),
      enabled: row.enabled ?? false,
      required: row.required ?? false,
      typeIds: row.type_ids ?? null,
    })),
  };
}
```

`apps/api/src/projects/config-command.ts` (new):

```ts
import { subject } from '@casl/ability';
import { PROJECT_KEY, type ProjectSettings, type Visibility } from '@wilco/contracts';
import type { Kysely, Transaction } from 'kysely';
import { allowed, defineAbilityFor } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import { projectNotFound, visibleProjectIds } from '../access/visible-projects.js';
import { type AuditEntry, type AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { settingsOf } from './project-detail.js';

export type ConfigProject = { id: string; key: string; visibility: Visibility; archivedAt: Date | null; configVersion: number };
// Answers whether it changed anything: a command that changed nothing bumps nothing (decision 3). `access` is rebuilt from the caller's live bindings.
export type ConfigWork = (trx: Transaction<DB>, project: ConfigProject, access: Access) => Promise<boolean>;

export const settingsError = {
  archived: () => apiError(409, 'project_archived', 'This project is archived.'),
  notArchived: () => apiError(409, 'project_not_archived', 'This project is not archived.'),
  versionConflict: (version: number) =>
    apiError(409, 'version_conflict', 'This configuration has changed since you loaded it.', { version }),
  lastInCategory: () => apiError(409, 'last_status_in_category', 'A project keeps at least one status in each category.'),
  lastStandardType: () => apiError(409, 'last_standard_type', 'A project keeps at least one standard issue type.'),
  statusInUse: () => apiError(409, 'status_in_use', 'Issues use this status.'),
  typeInUse: () => apiError(409, 'type_in_use', 'Issues use this issue type.'),
  tooMany: (what: 'statuses' | 'issue types') => apiError(409, 'too_many', `A project has at most 100 ${what}.`),
  statusNotFound: () => apiError(404, 'status_not_found', 'Status not found'),
  typeNotFound: () => apiError(404, 'type_not_found', 'Issue type not found'),
  fieldNotFound: () => apiError(404, 'field_not_found', 'Field not found'),
};

// Runs one settings command (decision 4), as ProjectMembersService.command runs a member command: the organisation row for share (a role change in flight commits first), the project row FOR UPDATE by an explicit select (it conflicts with the FOR KEY SHARE every issue command takes first, so no issue command runs between this command's reads and its commit; an UPDATE alone would take only FOR NO KEY UPDATE, which does not), the caller's bindings as they are now and an ability built from them; a caller who cannot read the project gets 404, one who reads it without administer a 403 whose entry `refusals` records after the rollback; an archived project 409 unless the command is unarchive (`archived: 'only'`); a stale version 409 with the current one. Then the work, the bump, and the settings read in this transaction.
export function configCommand(
  db: Kysely<DB>,
  audit: AuditLogService,
  access: Access,
  key: string,
  options: { version: number; refused: Pick<AuditEntry, 'action' | 'details'>; archived?: 'refuse' | 'only' },
  work: ConfigWork,
): Promise<ProjectSettings> {
  if (!PROJECT_KEY.test(key)) return Promise.reject(projectNotFound());
  return audit.refusals(() =>
    db.transaction().execute(async (trx) => {
      await trx.selectFrom('organisation').select('id').forShare().executeTakeFirstOrThrow();
      const row = await trx
        .selectFrom('project')
        .select(['id', 'key', 'visibility', 'archived_at', 'config_version'])
        .where('key', '=', key)
        .where('id', 'in', visibleProjectIds(trx, access))
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw projectNotFound();
      const project: ConfigProject = {
        id: row.id,
        key: row.key,
        visibility: row.visibility as Visibility,
        archivedAt: row.archived_at,
        configVersion: row.config_version,
      };
      const live = await liveBindings(trx, access.caller.userId, project.id);
      const ability = defineAbilityFor(access.caller, live);
      const now: Access = { caller: access.caller, bindings: live, ability };
      const tagged = () => subject('Project', { id: project.id, visibility: project.visibility });
      if (!allowed(ability, 'read', tagged())) throw projectNotFound();
      if (!allowed(ability, 'administer', tagged()))
        throw new Denied({
          ...options.refused,
          outcome: 'denied',
          ...byCaller(access.caller),
          target: { type: 'project', id: project.id },
        } as AuditEntry);
      const archived = project.archivedAt !== null;
      if ((options.archived ?? 'refuse') === 'refuse' && archived) throw settingsError.archived();
      if (options.archived === 'only' && !archived) throw settingsError.notArchived();
      if (options.version !== project.configVersion) throw settingsError.versionConflict(project.configVersion);
      if (await work(trx, project, now))
        await trx
          .updateTable('project')
          .set((eb) => ({ config_version: eb('config_version', '+', 1) }))
          .where('id', '=', project.id)
          .execute();
      return settingsOf(trx, now, project.id);
    }),
  );
}
```

(Check `Access`'s exact shape in `access/access.ts`: it is `{ caller, ability, bindings }`; if it carries more, spread `access` first.)

`project.service.ts`: `getSchema` becomes

```ts
  async getSchema(access: Access, key: string): Promise<ProjectDetail> {
    const found = await readableProject(this.db, access, key);
    return snapshot(this.db, (trx) => detailOf(trx, access, found.id));
  }
```

and `readRole` is imported from `./project-detail.js` (its local copy goes; `list` keeps calling it).

`issue.service.ts`:

```ts
// refuse gains (one definition of the body: imported from projects/config-command.ts, not written twice)
  archived: settingsError.archived,

// module function, beside findAssignee
// The project row of an issue command, FOR KEY SHARE, taken before the issue row (decision 4): a settings command holds it FOR UPDATE, so the two never interleave; issue commands do not wait for each other here. Hidden or missing: undefined.
const lockProject = (trx: Kysely<DB>, access: Access, projectKey: string) =>
  trx
    .selectFrom('project')
    .select(['id', 'archived_at'])
    .where('key', '=', projectKey)
    .where('id', 'in', visibleProjectIds(trx, access))
    .forKeyShare()
    .executeTakeFirst();
```

In `update` and `transition`, the first statement of the transaction becomes `const project = await lockProject(trx, access, parsed.projectKey); if (!project) throw refuse.issueNotFound();`, the issue query gains `.where('issue.project_id', '=', project.id)`, and right after the `Denied` check: `if (project.archived_at !== null) throw refuse.archived();` (after the ability, so a Viewer's refusal is still recorded as before; before the version, so a stale version on an archived project says archived). In `create`, the existing `for no key update` select reads `['id', 'archived_at']`, and the same archived check runs **after** the `input.id` repeat branch (after `stillActive` and after the lookup that answers an already-created issue with `created: false`): an MCP `create_issue` that committed just before the archive and is retried with its id gets its issue back, not 409. Add the case `answers a retried create with its issue after the project was archived` to `project-lock.e2e-spec.ts` (create with an `id` through `POST /projects/FLT/issues`, the path MCP's retry takes too; archive by hand; the same call again answers the same issue, as the repeat answers today, not 409).

Retired rows: `create`'s type lookup and default type and status, `update`'s type lookup, and `transition`'s target add `.where('retired_at', 'is', null)` (`status.retired_at` in the target query). `load()`'s transitions query adds `.where('target.retired_at', 'is', null)`. `search` is unchanged (a retired status holds only deleted issues once Task 8 moves the rest; see decision 7).

Edge cases this task pins: an edit and a move that waited see the configuration committed meanwhile; three issue commands run beside a held `FOR KEY SHARE`; every issue command refused on an archived project, after waiting or not; retired rows out of the schema and the defaults; a project with all of its to-do statuses retired cannot exist (Task 8 keeps one), so `executeTakeFirstOrThrow` on the default stays.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api test && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `issues-*`, `access-races` and `mcp-*` unchanged (they never held the project lock by hand; if `access-races.e2e-spec.ts` counts waiting backends with `untilWaiting(n)` and a write now waits at the project instead of the issue row, the count is the same: one backend per waiting request; `WRITE_WAITING` matches a backend holding a lock on `issue`, which an update now reaches only after the project: report any case that changes).

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/projects/{config-command.ts,project-detail.ts,project.service.ts}`, `apps/api/src/issues/issue.service.ts`, `apps/api/test/project-lock.e2e-spec.ts`. Suggested message: `feat(api): settings and issue commands share the project lock; archived projects are read-only`.

---

### Task 6: Settings read, general settings, visibility, archive

**Files:**
- Create: `apps/api/src/projects/project-settings.service.ts`, `apps/api/test/project-settings.e2e-spec.ts`
- Modify: `apps/api/src/projects/projects.controller.ts`, `apps/api/src/app.module.ts`, `apps/api/test/support/fleet.ts` (a `settings(who?)` helper answering `ProjectSettings`, and `version()` reading `configVersion`)

**Interfaces:**
- Consumes: `configCommand`, `settingsError`, `settingsOf`, `snapshot`, `readableProject`, `AuditLogService`, `byCaller`, the contracts `updateProjectSchema`, `versionedSchema`, `projectSettingsSchema`.
- Produces:

```ts
@Injectable()
export class ProjectSettingsService {
  read(access: Access, key: string): Promise<ProjectSettings>;                       // anyone who reads the project
  update(access: Access, key: string, body: UpdateProject): Promise<ProjectSettings>; // name, description, visibility
  archive(access: Access, key: string, version: number): Promise<ProjectSettings>;
  unarchive(access: Access, key: string, version: number): Promise<ProjectSettings>;
}
// routes (ProjectsController): GET /projects/:key/settings, PATCH /projects/:key, POST /projects/:key/archive, POST /projects/:key/unarchive
```

- [ ] **Step 1: Write the failing test**

```ts
import { projectSettingsSchema, type ProjectSettings } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { TEST_MIGRATION_URL, auditRows, connect, untilWaiting } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe('project settings: read, general, visibility, archive', () => {
  let f: Fleet;
  let tom: Person; // organisation Member, no binding
  const as = (who: Person) => client(f.app, who);
  const settings = async (who: Person = f.anna): Promise<ProjectSettings> =>
    projectSettingsSchema.parse((await as(who).get('/projects/FLT/settings').expect(200)).body);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
  });
  afterAll(() => f.app.close());

  it('reads the settings for any reader: no fields yet, nothing in use', async () => {
    const read = await settings(f.piotr);
    expect(read.project).toMatchObject({ key: 'FLT', configVersion: 1, archivedAt: null, role: 'Member' });
    expect(read.inUse).toEqual({ statuses: [], types: [] });
    expect(read.fields).toEqual([]);
  });
  it('renames and describes the project, bumps the version once and records which fields changed', async () => {
    const before = (await auditRows()).length;
    const answer = projectSettingsSchema.parse(
      (await as(f.anna).patch('/projects/FLT', { version: 1, name: '  Fleet app ', description: 'Tablets for drivers' }).expect(200)).body,
    );
    expect(answer.project).toMatchObject({ name: 'Fleet app', description: 'Tablets for drivers', configVersion: 2 });
    const entries = (await auditRows()).slice(before);
    expect(entries.map((e) => [e.action, e.outcome, e.target_type, e.target_id, e.details])).toEqual([
      ['project_updated', 'success', 'project', f.fleet.id, { fields: ['name', 'description'] }],
    ]);
  });
  it('writes nothing for the same values again', async () => {
    const before = (await auditRows()).length;
    const answer = projectSettingsSchema.parse((await as(f.anna).patch('/projects/FLT', { version: 2, name: 'Fleet app' }).expect(200)).body);
    expect(answer.project.configVersion).toBe(2);
    expect((await auditRows()).length).toBe(before);
  });
  it('clears the description with an empty one', async () => {
    const answer = projectSettingsSchema.parse((await as(f.anna).patch('/projects/FLT', { version: 2, description: '' }).expect(200)).body);
    expect(answer.project.description).toBeNull();
  });
  it('refuses an edit based on an old version and says which is current', async () => {
    const refused = await as(f.anna).patch('/projects/FLT', { version: 1, name: 'Old' }).expect(409);
    expect(refused.body).toEqual({ statusCode: 409, code: 'version_conflict', message: 'This configuration has changed since you loaded it.', version: 3 });
  });
  it('lets only one of two changes from the same version through', async () => {
    const results = await Promise.all([
      as(f.anna).patch('/projects/FLT', { version: 3, name: 'Fleet A' }),
      as(f.anna).patch('/projects/FLT', { version: 3, name: 'Fleet B' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it('refuses a reader without administer with 403 and records it', async () => {
    const before = (await auditRows()).length;
    const refused = await as(f.piotr).patch('/projects/FLT', { version: 4, name: 'Mine' }).expect(403);
    expect(refused.body.code).toBe('forbidden');
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome, e.actor_id])).toEqual([
      ['project_updated', 'denied', f.piotr.userId],
    ]);
  });
  it('answers a hidden project like a missing one on every settings route, and records nothing', async () => {
    await as(f.anna).post('/projects', { key: 'SEC', name: 'Secret', template: 'simple', visibility: 'private' }).expect(201);
    const before = (await auditRows()).length;
    for (const [method, path] of [
      ['get', '/projects/SEC/settings'],
      ['patch', '/projects/SEC'],
      ['post', '/projects/SEC/archive'],
      ['post', '/projects/SEC/unarchive'],
    ] as const) {
      const send = (p: string) => (method === 'get' ? as(tom).get(p) : as(tom)[method](p, { version: 1 }));
      const hidden = await send(path);
      const missing = await send(path.replace('SEC', 'NOPE'));
      expect([hidden.status, hidden.body]).toEqual([404, missing.body]);
    }
    expect((await auditRows()).length).toBe(before);
  });
  it('makes the project private and back, recording from and to, and Tom stops and starts reading it', async () => {
    await as(tom).get('/projects/FLT').expect(200);
    const version = (await settings()).project.configVersion;
    await as(f.anna).patch('/projects/FLT', { version, visibility: 'private' }).expect(200);
    await as(tom).get('/projects/FLT').expect(404);
    await as(f.anna).patch('/projects/FLT', { version: version + 1, visibility: 'organisation' }).expect(200);
    await as(tom).get('/projects/FLT').expect(200);
    expect((await auditRows('project_visibility_changed')).map((e) => e.details)).toEqual([
      { from: 'organisation', to: 'private' },
      { from: 'private', to: 'organisation' },
    ]);
  });
  it('archives: read-only for settings and issues, readable, then unarchives', async () => {
    let version = (await settings()).project.configVersion;
    const archived = projectSettingsSchema.parse((await as(f.anna).post('/projects/FLT/archive', { version }).expect(200)).body);
    expect(archived.project.archivedAt).not.toBeNull();
    version = archived.project.configVersion;
    expect((await as(f.anna).patch('/projects/FLT', { version, name: 'X' }).expect(409)).body.code).toBe('project_archived');
    expect((await as(f.anna).post('/projects/FLT/archive', { version }).expect(409)).body.code).toBe('project_archived');
    await as(f.piotr).get('/projects/FLT/settings').expect(200);
    const back = projectSettingsSchema.parse((await as(f.anna).post('/projects/FLT/unarchive', { version }).expect(200)).body);
    expect(back.project.archivedAt).toBeNull();
    expect((await as(f.anna).post('/projects/FLT/unarchive', { version: back.project.configVersion }).expect(409)).body.code).toBe('project_not_archived');
    expect((await auditRows()).filter((e) => e.action.startsWith('project_') && e.action.endsWith('archived')).map((e) => e.action)).toEqual([
      'project_archived',
      'project_unarchived',
    ]);
  });
  it('keeps member commands working on an archived project', async () => {
    const { configVersion } = (await settings()).project;
    await as(f.anna).post('/projects/FLT/archive', { version: configVersion }).expect(200);
    await as(f.anna).put(`/projects/FLT/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna).post('/projects/FLT/unarchive', { version: configVersion + 1 }).expect(200);
  });
  it('makes a settings command wait for an issue command in flight', async () => {
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = 'FLT' for key share`.execute(trx);
      const { configVersion } = (await settings()).project;
      const change = as(f.anna).patch('/projects/FLT', { version: configVersion, name: 'Fleet' }).then((r) => r.status);
      await untilWaiting(1);
      await trx.commit().execute();
      expect(await change).toBe(200);
    } finally {
      await db.destroy();
    }
  });
  it.each([
    ['an empty name', { name: '  ' }, { name: 'too_small' }],
    ['a description of 201 characters', { description: 'x'.repeat(201) }, { description: 'too_big' }],
    ['an unknown visibility', { visibility: 'public' }, { visibility: 'invalid_value' }],
    ['a key', { key: 'FLX' }, { key: 'unrecognized_keys' }],
  ])('refuses %s', async (_name, body, fields) => {
    const { configVersion } = (await settings()).project;
    const refused = await as(f.anna).patch('/projects/FLT', { version: configVersion, ...body }).expect(422);
    expect(refused.body.fields).toEqual(fields);
  });
});
```

(`unrecognized_keys` is reported by `ZodPipe` under the key name or under `''`: use what `projects.e2e-spec.ts` asserts for `createProjectSchema` today.)

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-settings`
Expected: FAIL: the routes answer 404.

- [ ] **Step 3: Implement**

```ts
@Injectable()
export class ProjectSettingsService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  async read(access: Access, key: string): Promise<ProjectSettings> {
    const project = await readableProject(this.db, access, key);
    return snapshot(this.db, (trx) => settingsOf(trx, access, project.id));
  }

  // Name and description write one entry naming what changed; visibility writes its own (decision 26).
  update(access: Access, key: string, body: UpdateProject): Promise<ProjectSettings> {
    return configCommand(this.db, this.audit, access, key, { version: body.version, refused: { action: 'project_updated', details: {} } }, async (trx, project) => {
      const stored = await trx.selectFrom('project').select(['name', 'description', 'visibility']).where('id', '=', project.id).executeTakeFirstOrThrow();
      const description = body.description === undefined ? undefined : body.description || null;
      const fields: ('name' | 'description')[] = [];
      if (body.name !== undefined && body.name !== stored.name) fields.push('name');
      if (description !== undefined && description !== stored.description) fields.push('description');
      const visibility = body.visibility !== undefined && body.visibility !== stored.visibility ? body.visibility : undefined;
      if (fields.length === 0 && visibility === undefined) return false;
      await trx
        .updateTable('project')
        .set({
          ...(fields.includes('name') ? { name: body.name } : {}),
          ...(fields.includes('description') ? { description } : {}),
          ...(visibility ? { visibility } : {}),
        })
        .where('id', '=', project.id)
        .execute();
      const by = { outcome: 'success' as const, ...byCaller(access.caller), target: { type: 'project' as const, id: project.id } };
      if (fields.length > 0) await this.audit.record({ action: 'project_updated', details: { fields }, ...by }, trx);
      if (visibility)
        await this.audit.record({ action: 'project_visibility_changed', details: { from: stored.visibility as Visibility, to: visibility }, ...by }, trx);
      return true;
    });
  }

  archive(access: Access, key: string, version: number): Promise<ProjectSettings> {
    return this.archiving(access, key, version, true);
  }
  unarchive(access: Access, key: string, version: number): Promise<ProjectSettings> {
    return this.archiving(access, key, version, false);
  }

  private archiving(access: Access, key: string, version: number, archive: boolean): Promise<ProjectSettings> {
    const action = archive ? 'project_archived' : 'project_unarchived';
    return configCommand(this.db, this.audit, access, key, { version, refused: { action, details: {} }, archived: archive ? 'refuse' : 'only' }, async (trx, project) => {
      await trx.updateTable('project').set({ archived_at: archive ? sql<Date>`now()` : null }).where('id', '=', project.id).execute();
      await this.audit.record({ action, outcome: 'success', ...byCaller(access.caller), target: { type: 'project', id: project.id }, details: {} }, trx);
      return true;
    });
  }
}
```

Controller (`ProjectsController` gains the service in its constructor):

```ts
  // constructor gains: private readonly projectSettings: ProjectSettingsService
  @Get(':key/settings')
  readSettings(@CurrentAccess() access: Access, @Param('key') key: string): Promise<ProjectSettings> {
    return this.projectSettings.read(access, key);
  }
  @Patch(':key')
  update(@CurrentAccess() access: Access, @Param('key') key: string, @Body(new ZodPipe(updateProjectSchema)) body: UpdateProject): Promise<ProjectSettings> {
    return this.projectSettings.update(access, key, body);
  }
  @Post(':key/archive')
  @HttpCode(200)
  archive(@CurrentAccess() access: Access, @Param('key') key: string, @Body(new ZodPipe(versionedSchema)) body: Versioned): Promise<ProjectSettings> {
    return this.projectSettings.archive(access, key, body.version);
  }
  @Post(':key/unarchive')
  @HttpCode(200)
  unarchive(@CurrentAccess() access: Access, @Param('key') key: string, @Body(new ZodPipe(versionedSchema)) body: Versioned): Promise<ProjectSettings> {
    return this.projectSettings.unarchive(access, key, body.version);
  }
```

(`Patch` joins the `@nestjs/common` import. Use the controller's existing method names if one already is `update`.) Register `ProjectSettingsService` in `AppModule.providers`.

Edge cases this task pins: the same values again (no bump, no entry); an empty description clears; a stale version; two changes from one version; a Member refused and recorded; a hidden project identical to a missing one on four routes, unrecorded; visibility both ways with the reader's access following; archive and unarchive with their refusals; member commands on an archived project; a settings command waiting for an issue command; bad bodies.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/projects/**`, `apps/api/src/app.module.ts`, `apps/api/test/project-settings.e2e-spec.ts`, `apps/api/test/support/fleet.ts`. Suggested message: `feat(api): project settings: read, name, description, visibility, archive`.

---

### Task 7: Issue types: add, change, reorder, retire with the issues moved

**Files:**
- Create: `apps/api/src/projects/project-workflow.service.ts`, `apps/api/test/project-types.e2e-spec.ts`
- Modify: `apps/api/src/issues/issue.service.ts` (`retypeAll`), `apps/api/src/projects/projects.controller.ts`, `apps/api/src/app.module.ts`

**Interfaces:**
- Consumes: `configCommand`, `settingsError`, `validationFailed`, `IssueService`, `actorColumns`, the contracts `addTypeSchema`, `changeTypeSchema`, `reorderSchema`, `retireSchema`.
- Produces:

```ts
// IssueService (src/issues/, the one write path)
// Moves every live issue of `fromTypeId` to `to`, in the caller's transaction, with one field_changed row each under the caller's request; answers how many moved.
retypeAll(trx: Transaction<DB>, caller: Caller, projectId: string, from: { id: string; name: string }, to: { id: string; name: string }): Promise<number>;

@Injectable()
export class ProjectWorkflowService {
  addType(access: Access, key: string, body: AddType): Promise<ProjectSettings>;
  changeType(access: Access, key: string, typeId: string, body: ChangeType): Promise<ProjectSettings>;
  reorderTypes(access: Access, key: string, body: Reorder): Promise<ProjectSettings>;
  retireType(access: Access, key: string, typeId: string, body: Retire): Promise<ProjectSettings>;
}
// routes: POST /projects/:key/types, PATCH /projects/:key/types/:typeId, PUT /projects/:key/types/order, POST /projects/:key/types/:typeId/retire
```

- [ ] **Step 1: Write the failing test**

```ts
import { issueSchema, projectSettingsSchema, type ProjectSettings } from '@wilco/contracts';
import { auditRows, eventRows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

describe('issue types in project settings', () => {
  let f: Fleet;
  let current: ProjectSettings;
  const as = () => client(f.app, f.anna);
  const parsed = (body: unknown) => (current = projectSettingsSchema.parse(body));
  const version = () => current.project.configVersion;
  const typeId = (name: string) => current.project.types.find((t) => t.name === name)?.id ?? '';

  beforeAll(async () => {
    f = await startFleet();
    parsed((await as().get('/projects/FLT/settings').expect(200)).body);
  });
  afterAll(() => f.app.close());

  it('adds a type at the end and records it', async () => {
    parsed((await as().post('/projects/FLT/types', { version: version(), name: 'Story', icon: 'task', level: 'standard' }).expect(200)).body);
    expect(current.project.types.map((t) => t.name)).toEqual(['Task', 'Bug', 'Epic', 'Story']);
    expect((await auditRows('issue_type_added')).map((e) => e.details)).toEqual([{ typeId: typeId('Story') }]);
  });
  it('refuses a name another active type has, in any case', async () => {
    const refused = await as().post('/projects/FLT/types', { version: version(), name: 'story', icon: 'bug', level: 'standard' }).expect(422);
    expect(refused.body.fields).toEqual({ name: 'taken' });
  });
  it('renames and changes the icon, recording which fields changed, and keeps the old name in history', async () => {
    const issue = await createIssue(f, { title: 'Crash on resume', typeId: typeId('Bug') });
    await as().patch(`/issues/${issue.key}`, { version: 1, typeId: typeId('Story') }).expect(200);
    parsed((await as().patch(`/projects/FLT/types/${typeId('Story')}`, { version: version(), name: 'User story', icon: 'epic' }).expect(200)).body);
    expect((await auditRows('issue_type_changed')).at(-1)?.details).toEqual({ typeId: typeId('User story'), fields: ['name', 'icon'] });
    const [, change] = await eventRows(issue.id);
    expect([change?.old_display, change?.new_display]).toEqual(['Bug', 'Story']);
  });
  it('reorders with the whole active list, and refuses anything else', async () => {
    const ids = ['Bug', 'Task', 'Epic', 'User story'].map(typeId);
    parsed((await as().put('/projects/FLT/types/order', { version: version(), ids }).expect(200)).body);
    expect(current.project.types.map((t) => t.name)).toEqual(['Bug', 'Task', 'Epic', 'User story']);
    expect((await as().put('/projects/FLT/types/order', { version: version(), ids: ids.slice(1) }).expect(422)).body.fields).toEqual({ ids: 'invalid_value' });
  });
  it('makes the first standard type the default for new issues', async () => {
    const issue = issueSchema.parse((await as().post('/projects/FLT/issues', { title: 'Default type' }).expect(201)).body);
    expect(issue.type.name).toBe('Bug');
  });
  it('refuses to retire a type in use without a destination, to itself, or into a type of the other level', async () => {
    expect((await as().post(`/projects/FLT/types/${typeId('Bug')}/retire`, { version: version() }).expect(422)).body.fields).toEqual({ moveTo: 'required' });
    expect((await as().post(`/projects/FLT/types/${typeId('Bug')}/retire`, { version: version(), moveTo: typeId('Bug') }).expect(422)).body.fields).toEqual({ moveTo: 'invalid_value' });
    expect((await as().post(`/projects/FLT/types/${typeId('Bug')}/retire`, { version: version(), moveTo: typeId('Epic') }).expect(422)).body.fields).toEqual({ moveTo: 'invalid_value' });
  });
  it('refuses a level change while issues use the type', async () => {
    expect((await as().patch(`/projects/FLT/types/${typeId('Bug')}`, { version: version(), level: 'epic' }).expect(409)).body.code).toBe('type_in_use');
  });
  it('refuses a 101st active type', …); // 96 more added in a loop: the next is 409 too_many
  it('retires a type, moves its issues with a history row each under the request of its audit entry', async () => {
    const issue = await createIssue(f, { title: 'Wrong totals', typeId: typeId('Bug') });
    parsed((await as().post(`/projects/FLT/types/${typeId('Bug')}/retire`, { version: version(), moveTo: typeId('Task') }).expect(200)).body);
    expect(current.project.types.map((t) => t.name)).toEqual(['Task', 'Epic', 'User story']);
    const moved = issueSchema.parse((await as().get(`/issues/${issue.key}`).expect(200)).body);
    expect([moved.type.name, moved.version]).toEqual(['Task', 2]);
    const [entry] = (await auditRows('issue_type_retired')).slice(-1);
    const row = (await eventRows(issue.id)).at(-1);
    expect(row).toMatchObject({ kind: 'field_changed', field_key: 'type', old_display: 'Bug', new_display: 'Task', meta: { reason: 'type_retired' }, request_id: entry?.request_id });
    expect(entry?.details).toMatchObject({ movedTo: typeId('Task') });
    expect((entry?.details as { issuesMoved: number }).issuesMoved).toBeGreaterThanOrEqual(1);
  });
  it('retires a type nobody uses without a destination', async () => {
    parsed((await as().post('/projects/FLT/types', { version: version(), name: 'Spike', icon: 'task', level: 'standard' }).expect(200)).body);
    parsed((await as().post(`/projects/FLT/types/${typeId('Spike')}/retire`, { version: version() }).expect(200)).body);
    expect((await auditRows('issue_type_retired')).at(-1)?.details).toMatchObject({ movedTo: null, issuesMoved: 0 });
  });
  it('keeps one standard type: the last cannot be retired or made an epic', async () => {
    parsed((await as().post(`/projects/FLT/types/${typeId('User story')}/retire`, { version: version(), moveTo: typeId('Task') }).expect(200)).body);
    expect((await as().post(`/projects/FLT/types/${typeId('Task')}/retire`, { version: version(), moveTo: typeId('Epic') }).expect(409)).body.code).toBe('last_standard_type');
    expect((await as().patch(`/projects/FLT/types/${typeId('Task')}`, { version: version(), level: 'epic' }).expect(409)).body.code).toBe('last_standard_type');
  });
  it('answers 404 for a type of another project or a retired one', async () => {
    const bugId = f.type('Bug').id; // retired above
    expect((await as().patch(`/projects/FLT/types/${bugId}`, { version: version(), name: 'Back' }).expect(404)).body.code).toBe('type_not_found');
    await as().patch('/projects/FLT/types/not-a-uuid', { version: version(), name: 'X' }).expect(400);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-types`
Expected: FAIL: the routes answer 404.

- [ ] **Step 3: Implement**

`IssueService.retypeAll` (in `issue.service.ts`; the write-path scan allows it there):

```ts
  // Decision 7: every live issue of a retired type moves to `to`, version + 1, with one field_changed row each under the caller's request, which the settings command's audit entry shares. ponytail: one statement over every issue of the type; batch if measured slow.
  async retypeAll(trx: Transaction<DB>, caller: Caller, projectId: string, from: { id: string; name: string }, to: { id: string; name: string }): Promise<number> {
    const actor = actorColumns(caller);
    const { rows } = await sql<{ moved: number }>`
      with moved as (
        update issue set type_id = ${to.id}, version = version + 1, updated_at = now()
        where project_id = ${projectId} and type_id = ${from.id} and deleted_at is null
        returning id
      ), written as (
        insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, credential_kind, credential_id, client_name, request_id, kind, field_key, old_value, new_value, old_display, new_display, meta)
        select id, ${projectId}, ${actor.actor_kind}, ${actor.actor_id}, ${actor.via}, ${actor.credential_kind}, ${actor.credential_id}, ${actor.client_name}, ${actor.request_id},
          'field_changed', 'type', to_jsonb(${from.id}::text), to_jsonb(${to.id}::text), ${from.name}, ${to.name}, '{"reason":"type_retired"}'::jsonb
        from moved
      )
      select count(*)::int as moved from moved
    `.execute(trx);
    return rows[0]?.moved ?? 0;
  }
```

(`to_jsonb(text)` writes the same JSON string `json(id)` writes for an edit; a data-modifying CTE runs to completion whether or not the main query reads it. The issue rows need no lock of their own: every issue command waits at the project row this command holds `FOR UPDATE`.)

`ProjectWorkflowService` (new; types part):

```ts
@Injectable()
export class ProjectWorkflowService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
    private readonly issues: IssueService,
  ) {}

  addType(access: Access, key: string, body: AddType): Promise<ProjectSettings> {
    return this.command(access, key, body.version, 'issue_type_added', {}, async (trx, project, record) => {
      if ((await activeCount(trx, 'issue_type', project.id)) >= 100) throw settingsError.tooMany('issue types');
      await this.nameFree(trx, 'issue_type', project.id, body.name);
      const position = await nextPosition(trx, 'issue_type', project.id);
      const { id } = await trx.insertInto('issue_type').values({ project_id: project.id, name: body.name, icon: body.icon, level: body.level, position }).returning('id').executeTakeFirstOrThrow();
      await record({ action: 'issue_type_added', details: { typeId: id } });
      return true;
    });
  }

  changeType(access: Access, key: string, typeId: string, body: ChangeType): Promise<ProjectSettings> {
    return this.command(access, key, body.version, 'issue_type_changed', { typeId }, async (trx, project, record) => {
      const type = await activeType(trx, project.id, typeId);
      const fields: ('name' | 'icon' | 'level')[] = [];
      if (body.name !== undefined && body.name !== type.name) fields.push('name');
      if (body.icon !== undefined && body.icon !== type.icon) fields.push('icon');
      if (body.level !== undefined && body.level !== type.level) fields.push('level');
      if (fields.length === 0) return false;
      if (fields.includes('name') && body.name !== undefined && body.name.toLowerCase() !== type.name.toLowerCase()) await this.nameFree(trx, 'issue_type', project.id, body.name);
      if (fields.includes('level') && type.level === 'standard') await keepsStandardType(trx, project.id, typeId);
      // A level change turns every issue of the type into an epic or back, with no history row: only while no live issue uses it, as a status's category (decision 9).
      if (fields.includes('level') && (await inUse(trx, 'type_id', project.id, typeId))) throw settingsError.typeInUse();
      await trx.updateTable('issue_type').set({ ...(fields.includes('name') ? { name: body.name } : {}), ...(fields.includes('icon') ? { icon: body.icon } : {}), ...(fields.includes('level') ? { level: body.level } : {}) }).where('id', '=', typeId).execute();
      await record({ action: 'issue_type_changed', details: { typeId, fields } });
      return true;
    });
  }

  reorderTypes(access: Access, key: string, body: Reorder): Promise<ProjectSettings> {
    return this.command(access, key, body.version, 'issue_types_reordered', {}, async (trx, project, record) => {
      if (!(await reorder(trx, 'issue_type', project.id, body.ids))) return false;
      await record({ action: 'issue_types_reordered', details: {} });
      return true;
    });
  }

  retireType(access: Access, key: string, typeId: string, body: Retire): Promise<ProjectSettings> {
    return this.command(access, key, body.version, 'issue_type_retired', { typeId }, async (trx, project, record, access) => {
      const type = await activeType(trx, project.id, typeId);
      if (type.level === 'standard') await keepsStandardType(trx, project.id, typeId);
      if (body.resolution !== undefined) throw validationFailed({ resolution: 'unrecognized_keys' });
      const used = await inUse(trx, 'type_id', project.id, typeId);
      let to: { id: string; name: string } | null = null;
      if (body.moveTo !== undefined) {
        if (body.moveTo === typeId) throw validationFailed({ moveTo: 'invalid_value' });
        to = await activeType(trx, project.id, body.moveTo).catch(() => {
          throw validationFailed({ moveTo: 'unknown' });
        });
        // Moving into a type of the other level would silently turn the issues into epics, or epics into standard issues.
        if (to.level !== type.level) throw validationFailed({ moveTo: 'invalid_value' });
      } else if (used) throw validationFailed({ moveTo: 'required' });
      const issuesMoved = used && to ? await this.issues.retypeAll(trx, access.caller, project.id, type, to) : 0;
      await trx.updateTable('issue_type').set({ retired_at: sql<Date>`now()` }).where('id', '=', typeId).execute();
      await record({ action: 'issue_type_retired', details: { typeId, movedTo: to?.id ?? null, issuesMoved } });
      // Field switches shown for the retired type follow its issues to `to` (or drop it when nothing moved); a list left empty switches the field off, its values kept (decision 20). Each changed switch writes its own project_field_changed entry.
      const switches = await trx.selectFrom('custom_field_project').select(['field_id', 'enabled', 'required', 'type_ids']).where('project_id', '=', project.id).where(sql<SqlBool>`${typeId}::uuid = any(type_ids)`).execute();
      for (const s of switches) {
        const rest = (s.type_ids ?? []).filter((id) => id !== typeId);
        const next = to && !rest.includes(to.id) ? [...rest, to.id] : rest;
        const typeIds = next.length > 0 ? next : null;
        const enabled = next.length > 0 && s.enabled;
        await trx.updateTable('custom_field_project').set({ type_ids: typeIds, enabled }).where('project_id', '=', project.id).where('field_id', '=', s.field_id).execute();
        await record({ action: 'project_field_changed', details: { fieldId: s.field_id, enabled, required: s.required, typeIds } });
      }
      return true;
    });
  }

  // configCommand plus the audit entry of this command: `record` writes it in the transaction with the caller and the project as target.
  private command(
    access: Access,
    key: string,
    version: number,
    action: AuditEntry['action'],
    details: AuditEntry['details'],
    work: (trx: Transaction<DB>, project: ConfigProject, record: (entry: Pick<AuditEntry, 'action' | 'details'>) => Promise<void>, access: Access) => Promise<boolean>,
  ): Promise<ProjectSettings> {
    return configCommand(this.db, this.audit, access, key, { version, refused: { action, details } as Pick<AuditEntry, 'action' | 'details'> }, (trx, project, now) =>
      work(
        trx,
        project,
        (entry) => this.audit.record({ ...entry, outcome: 'success', ...byCaller(access.caller), target: { type: 'project', id: project.id } } as AuditEntry, trx),
        now,
      ),
    );
  }

  // 422 name taken among the project's active rows, in any case (decision 12). The partial unique index is the backstop.
  private async nameFree(trx: Transaction<DB>, table: 'issue_type' | 'status', projectId: string, name: string): Promise<void> {
    const clash = await trx.selectFrom(table).select('id').where('project_id', '=', projectId).where('retired_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`).executeTakeFirst();
    if (clash) throw validationFailed({ name: 'taken' });
  }
}

// Module helpers (types; Task 8 adds the status twins beside them)
const activeType = async (trx: Kysely<DB>, projectId: string, typeId: string) => {
  const type = await trx.selectFrom('issue_type').select(['id', 'name', 'icon', 'level']).where('project_id', '=', projectId).where('id', '=', typeId).where('retired_at', 'is', null).executeTakeFirst();
  if (!type) throw settingsError.typeNotFound();
  return type;
};
const keepsStandardType = async (trx: Kysely<DB>, projectId: string, typeId: string) => {
  const other = await trx.selectFrom('issue_type').select('id').where('project_id', '=', projectId).where('retired_at', 'is', null).where('level', '=', 'standard').where('id', '!=', typeId).executeTakeFirst();
  if (!other) throw settingsError.lastStandardType();
};
const inUse = async (trx: Kysely<DB>, column: 'type_id' | 'status_id', projectId: string, id: string) =>
  (await trx.selectFrom('issue').select('id').where('project_id', '=', projectId).where(column, '=', id).where('deleted_at', 'is', null).limit(1).executeTakeFirst()) !== undefined;
const activeCount = async (trx: Kysely<DB>, table: 'issue_type' | 'status', projectId: string) =>
  (await trx.selectFrom(table).select(sql<number>`count(*)::int`.as('n')).where('project_id', '=', projectId).where('retired_at', 'is', null).executeTakeFirstOrThrow()).n;
const nextPosition = async (trx: Kysely<DB>, table: 'issue_type' | 'status', projectId: string) =>
  (await trx.selectFrom(table).select(sql<number>`coalesce(max(position), -1) + 1`.as('next')).where('project_id', '=', projectId).executeTakeFirstOrThrow()).next;
// Rewrites the positions of the active rows from `ids`, which must be exactly them (decision 13); false when the order is the same.
async function reorder(trx: Kysely<DB>, table: 'issue_type' | 'status', projectId: string, ids: readonly string[]): Promise<boolean> {
  const active = await trx.selectFrom(table).select('id').where('project_id', '=', projectId).where('retired_at', 'is', null).orderBy('position').orderBy('id').execute();
  const same = new Set(ids).size === ids.length && ids.length === active.length && active.every((row) => ids.includes(row.id));
  if (!same) throw validationFailed({ ids: 'invalid_value' });
  if (active.every((row, index) => row.id === ids[index])) return false;
  await sql`update ${sql.table(table)} t set position = o.position - 1 from unnest(${[...ids]}::uuid[]) with ordinality as o(id, position) where t.id = o.id and t.project_id = ${projectId}`.execute(trx);
  return true;
}
```

`write-path.spec.ts` does not match `reorder`'s statement: its SQL rule needs the words `issue` or `issue_event` right after `update`, and its Kysely rule a quoted name inside `sql.table(`; `table` is typed `'issue_type' | 'status'`. If the scan flags it anyway, write the two literal statements (`update issue_type …`, `update status …`) instead of weakening the scan.

Routes (`ProjectsController`, the service injected as `workflow`): `@Post(':key/types')` (200, `addTypeSchema`), `@Patch(':key/types/:typeId')` (`uuidParam`, `changeTypeSchema`), `@Put(':key/types/order')` (`reorderSchema`), `@Post(':key/types/:typeId/retire')` (200, `uuidParam`, `retireSchema`). Nest matches `PUT :key/types/order` before nothing else on PUT, so no clash with `:typeId`. Register `ProjectWorkflowService` in `AppModule`.

Edge cases this task pins: add at the end; a taken name in any case; renaming a type to its own name in another case (allowed: same row); rename keeps old history names; reorder with a missing, an extra or a repeated id; the default type follows the order; retire without destination when in use, to itself, to a retired or foreign type (`moveTo: 'unknown'`), to a type of the other level (`moveTo: 'invalid_value'`); a level change while in use (409 `type_in_use`); the 101st type (409 `too_many`; written last in the file, since it fills the project); retire unused; the last standard type by retire and by level; a retired or foreign path id 404; a malformed id 400. A retired type's name can be added again (Task 2 pins the index; here the `nameFree` lookup ignores retired rows).

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api test -- write-path && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass; `write-path.spec.ts` finds the new writes under `src/issues/` and none elsewhere.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/projects/**`, `apps/api/src/issues/issue.service.ts`, `apps/api/src/app.module.ts`, `apps/api/test/project-types.e2e-spec.ts`. Suggested message: `feat(api): issue types in project settings, retired with their issues moved`.

---

### Task 8: Statuses and resolutions: add, change, reorder, retire with the issues moved

**Files:**
- Create: `apps/api/test/project-statuses.e2e-spec.ts`
- Modify: `apps/api/src/projects/project-workflow.service.ts`, `apps/api/src/issues/issue.service.ts` (`moveAllToStatus`), `apps/api/src/projects/projects.controller.ts`

**Interfaces:**
- Consumes: Task 7's `command`, `nameFree`, `reorder`, `nextPosition`, `inUse`; the contracts `addStatusSchema`, `changeStatusSchema`, `reorderSchema`, `retireSchema`.
- Produces:

```ts
// IssueService
// Moves every live issue in `from` to `to` (decision 7): resolution as a transition sets it, resolved_at set on entering done, cleared on leaving it, kept between done statuses; one transitioned row each (meta reason status_retired) and a field_changed resolution row where the resolution changes, under the caller's request.
moveAllToStatus(
  trx: Transaction<DB>,
  caller: Caller,
  projectId: string,
  from: { id: string; name: string; category: StatusCategory },
  to: { id: string; name: string; category: StatusCategory },
  resolution: string | null,
): Promise<number>;

// ProjectWorkflowService
addStatus(access, key, body: AddStatus): Promise<ProjectSettings>;      // at the end, reachable from any status
changeStatus(access, key, statusId, body: ChangeStatus): Promise<ProjectSettings>;
reorderStatuses(access, key, body: Reorder): Promise<ProjectSettings>;
retireStatus(access, key, statusId, body: Retire): Promise<ProjectSettings>;
// routes: POST /projects/:key/statuses, PATCH /projects/:key/statuses/:statusId, PUT /projects/:key/statuses/order, POST /projects/:key/statuses/:statusId/retire
```

- [ ] **Step 1: Write the failing test**

The file follows Task 7's shape (`current`, `parsed`, `version()`, a `statusId(name)` twin of `typeId`; imports Task 7's plus `sql` from `kysely`, `generateKeyBetween` from `fractional-indexing` (already an API dependency) and `connect`, `one`, `untilWaiting`, `TEST_MIGRATION_URL` from `./support/db.js`; if `IssueService` orders ranks by another expression than `rank collate "C"`, the race case reads the top rank the same way). Cases written as `…` are written by the implementer to the title, with the assertion its title states. The cases, with the key assertions:

```ts
  it('adds a status at the end, reachable from any status', async () => {
    expect((await as().post('/projects/FLT/statuses', { version: version(), name: 'Blocked', category: 'in_progress', color: 'st-done' }).expect(422)).body.fields).toEqual({ color: 'invalid_value' });
    parsed((await as().post('/projects/FLT/statuses', { version: version(), name: 'Blocked', category: 'in_progress', color: 'st-readyqa' }).expect(200)).body);
    expect(current.project.statuses.at(-1)).toMatchObject({ name: 'Blocked', category: 'in_progress', color: 'st-readyqa', resolutions: [] });
    expect(current.project.transitions.filter((t) => t.toStatusId === statusId('Blocked'))).toEqual([
      expect.objectContaining({ fromStatusId: null, name: 'Blocked' }),
    ]);
  });
  it('keeps resolutions on done statuses only, each once, at most 20', async () => {
    const add = (body: object) => as().post('/projects/FLT/statuses', { version: version(), name: 'Parked', category: 'todo', color: 'st-todo', ...body });
    expect((await add({ resolutions: ['Later'] }).expect(422)).body.fields).toEqual({ resolutions: 'invalid_value' });
    const closed = statusId('Closed');
    expect((await as().patch(`/projects/FLT/statuses/${closed}`, { version: version(), resolutions: ['Duplicate', 'duplicate'] }).expect(422)).body.fields).toEqual({ resolutions: 'taken' });
    parsed((await as().patch(`/projects/FLT/statuses/${closed}`, { version: version(), resolutions: ["Won't do", 'Duplicate', 'Cannot reproduce'] }).expect(200)).body);
    expect((await auditRows('status_changed')).at(-1)?.details).toEqual({ statusId: closed, fields: ['resolutions'] });
  });
  it('renames a status, keeps its transitions named after it, and old history keeps the old name', async () => {
    const issue = await createIssue(f, { title: 'Battery drains overnight' });
    await as().post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: statusId('In QA') }).expect(200);
    parsed((await as().patch(`/projects/FLT/statuses/${statusId('In QA')}`, { version: version(), name: 'Testing' }).expect(200)).body);
    expect(current.project.transitions.find((t) => t.toStatusId === statusId('Testing'))?.name).toBe('Testing');
    expect((await eventRows(issue.id)).at(-1)?.new_display).toBe('In QA');
  });
  it('refuses a category change while issues use the status, and allows it when none do', async () => {
    expect((await as().patch(`/projects/FLT/statuses/${statusId('Testing')}`, { version: version(), category: 'done' }).expect(409)).body.code).toBe('status_in_use');
    parsed((await as().patch(`/projects/FLT/statuses/${statusId('Blocked')}`, { version: version(), category: 'todo' }).expect(200)).body);
    // Its colour did not fit the new category: it took the category's first (decision 14).
    expect(current.project.statuses.find((s) => s.name === 'Blocked')?.color).toBe('st-todo');
    expect((await auditRows('status_changed')).at(-1)?.details).toEqual({ statusId: statusId('Blocked'), fields: ['color', 'category'] });
  });
  it('clears the resolutions of a done status that leaves done', async () => {
    parsed((await as().post('/projects/FLT/statuses', { version: version(), name: 'Rejected', category: 'done', color: 'st-closed', resolutions: ['Out of scope'] }).expect(200)).body);
    parsed((await as().patch(`/projects/FLT/statuses/${statusId('Rejected')}`, { version: version(), category: 'in_progress' }).expect(200)).body);
    expect(current.project.statuses.find((s) => s.name === 'Rejected')?.resolutions).toEqual([]);
  });
  it('keeps one active status in each category', async () => {
    // Simple: one per category. A project made from it cannot lose any of its three by retire or by category.
    await as().post('/projects', { key: 'SIM', name: 'Simple', template: 'simple' }).expect(201);
    const sim = projectSettingsSchema.parse((await as().get('/projects/SIM/settings').expect(200)).body);
    const [todo, progress] = sim.project.statuses;
    expect((await as().post(`/projects/SIM/statuses/${todo?.id}/retire`, { version: sim.project.configVersion }).expect(409)).body.code).toBe('last_status_in_category');
    expect((await as().patch(`/projects/SIM/statuses/${progress?.id}`, { version: sim.project.configVersion, category: 'todo' }).expect(409)).body.code).toBe('last_status_in_category');
  });
  it('retires a status, moving its issues to a done status with the resolution chosen, a history row each under one request', async () => {
    const a = await createIssue(f, { title: 'Sync stalls' });
    await as().post(`/issues/${a.key}/transition`, { version: 1, toStatusId: statusId('Testing') }).expect(200);
    expect((await as().post(`/projects/FLT/statuses/${statusId('Testing')}/retire`, { version: version(), moveTo: statusId('Closed') }).expect(422)).body.fields).toEqual({ resolution: 'required' });
    expect((await as().post(`/projects/FLT/statuses/${statusId('Testing')}/retire`, { version: version(), moveTo: statusId('Closed'), resolution: 'Fixed' }).expect(422)).body.fields).toEqual({ resolution: 'invalid_value' });
    parsed((await as().post(`/projects/FLT/statuses/${statusId('Testing')}/retire`, { version: version(), moveTo: statusId('Closed'), resolution: 'Duplicate' }).expect(200)).body);
    const moved = issueSchema.parse((await as().get(`/issues/${a.key}`).expect(200)).body);
    expect(moved).toMatchObject({ status: { name: 'Closed' }, resolution: 'Duplicate', version: 3 });
    expect(moved.resolvedAt).not.toBeNull();
    const [entry] = (await auditRows('status_retired')).slice(-1);
    const rowsOfA = (await eventRows(a.id)).slice(-2);
    expect(rowsOfA.map((r) => [r.kind, r.field_key, r.old_display, r.new_display, r.request_id])).toEqual([
      ['transitioned', 'status', 'Testing', 'Closed', entry?.request_id],
      ['field_changed', 'resolution', null, 'Duplicate', entry?.request_id],
    ]);
    expect(rowsOfA[0]?.meta).toEqual({ reason: 'status_retired' });
    // Its transitions went with it.
    expect(current.project.transitions.some((t) => t.toStatusId === statusId('Testing') || t.fromStatusId === statusId('Testing'))).toBe(false);
  });
  it('clears the resolution and the resolved time of issues moved out of done to an open status', async () => {
    // Rejected is open now; Done is done without resolutions: an issue in Done moved to In progress loses resolvedAt.
    const b = await createIssue(f, { title: 'Wrong totals' });
    await as().post(`/issues/${b.key}/transition`, { version: 1, toStatusId: statusId('Done') }).expect(200);
    parsed((await as().post('/projects/FLT/statuses', { version: version(), name: 'Shipped', category: 'done', color: 'st-done' }).expect(200)).body);
    parsed((await as().post(`/projects/FLT/statuses/${statusId('Done')}/retire`, { version: version(), moveTo: statusId('In progress') }).expect(200)).body);
    expect(issueSchema.parse((await as().get(`/issues/${b.key}`).expect(200)).body)).toMatchObject({ status: { name: 'In progress' }, resolution: null, resolvedAt: null });
  });
  it('moves every issue that was in the status when it is retired, also one created while the retire waited', async () => {
    // A create holds the project FOR NO KEY UPDATE; the retire waits for it, then moves the new issue too.
    // A valid rank after the project's highest ('zz' is not a valid fractional-indexing key: every later create would throw on it).
    const top = await one(sql<{ rank: string }>`select rank from issue where project_id = ${f.fleet.id} order by rank collate "C" desc limit 1`);
    const rank = generateKeyBetween(top.rank, null);
    const db = connect(TEST_MIGRATION_URL);
    const trx = await db.startTransaction().execute();
    try {
      await sql`select id from project where key = 'FLT' for no key update`.execute(trx);
      const retire = as().post(`/projects/FLT/statuses/${statusId('Reopened')}/retire`, { version: version(), moveTo: statusId('To do') }).then((r) => r);
      await untilWaiting(1);
      await sql`insert into issue (project_id, number, type_id, status_id, title, reporter_id, rank) select ${f.fleet.id}, next_issue_number, ${f.type('Task').id}, ${statusId('Reopened')}, 'Made while waiting', ${f.anna.userId}, ${rank} from project where key = 'FLT'`.execute(trx);
      await sql`update project set next_issue_number = next_issue_number + 1 where key = 'FLT'`.execute(trx);
      await trx.commit().execute();
      parsed((await retire).body);
    } finally {
      await db.destroy();
    }
    expect((await one(sql<{ n: number }>`select count(*)::int as n from issue where status_id = ${f.status('Reopened').id} and deleted_at is null`)).n).toBe(0);
  });
  it('reorders statuses and the default for new issues follows the first to-do status', …);
  it('refuses a retire into a retired status, into itself, without a destination when in use', …);
  it('answers 404 for a status of another project', …);
```

(The hand-made issue in the race case has no `created` history row: it plays a create that committed; only its status matters here.)

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-statuses`
Expected: FAIL: the routes answer 404.

- [ ] **Step 3: Implement**

`IssueService.moveAllToStatus`:

```ts
  async moveAllToStatus(trx: Transaction<DB>, caller: Caller, projectId: string, from: { id: string; name: string; category: StatusCategory }, to: { id: string; name: string; category: StatusCategory }, resolution: string | null): Promise<number> {
    const actor = actorColumns(caller);
    const toDone = to.category === 'done';
    // M3 decision 11: set on entering done, cleared on leaving it, untouched between two done statuses.
    const resolvedAt = toDone ? (from.category === 'done' ? sql`resolved_at` : sql`now()`) : sql`null`;
    const { rows } = await sql<{ moved: number }>`
      with old as (
        select id, resolution from issue
        where project_id = ${projectId} and status_id = ${from.id} and deleted_at is null
      ), moved as (
        update issue i set status_id = ${to.id}, resolution = ${resolution}, resolved_at = ${resolvedAt}, version = i.version + 1, updated_at = now()
        from old where i.id = old.id
        returning i.id, old.resolution as old_resolution, i.resolution as new_resolution
      ), status_rows as (
        insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, credential_kind, credential_id, client_name, request_id, kind, field_key, old_value, new_value, old_display, new_display, meta)
        select id, ${projectId}, ${actor.actor_kind}, ${actor.actor_id}, ${actor.via}, ${actor.credential_kind}, ${actor.credential_id}, ${actor.client_name}, ${actor.request_id},
          'transitioned', 'status', to_jsonb(${from.id}::text), to_jsonb(${to.id}::text), ${from.name}, ${to.name}, '{"reason":"status_retired"}'::jsonb
        from moved
      ), resolution_rows as (
        insert into issue_event (issue_id, project_id, actor_kind, actor_id, via, credential_kind, credential_id, client_name, request_id, kind, field_key, old_value, new_value, old_display, new_display)
        select id, ${projectId}, ${actor.actor_kind}, ${actor.actor_id}, ${actor.via}, ${actor.credential_kind}, ${actor.credential_id}, ${actor.client_name}, ${actor.request_id},
          'field_changed', 'resolution', to_jsonb(old_resolution), to_jsonb(new_resolution), old_resolution, new_resolution
        from moved where old_resolution is distinct from new_resolution
      )
      select count(*)::int as moved from moved
    `.execute(trx);
    return rows[0]?.moved ?? 0;
  }
```

Row order inside one entry: the two inserts run in one statement, so their `id` order is not guaranteed; the history read orders an entry's rows by `id` and the web words each row on its own, so the order does not change what a person reads. If the e2e assertion on `slice(-2)` meets the opposite order, assert on the set instead and say so (both rows share `request_id` and `occurred_at`, which is what makes them one entry, M3 decision 30).

`ProjectWorkflowService` (statuses), with the twins `activeStatus(trx, projectId, statusId)` (id, name, category, resolutions; 404 `status_not_found`) and `keepsCategory(trx, projectId, statusId, category)` (another active status of that category, else 409 `last_status_in_category`):

- `addStatus`: at most 100 active statuses (409 `too_many`, decision 13); `nameFree(…'status'…)`; the colour one of `STATUS_COLOURS_BY_CATEGORY[category]`, else 422 `{ color: 'invalid_value' }`; resolutions checked by `checkResolutions(category, list)`: non-empty on a category other than done → 422 `{ resolutions: 'invalid_value' }`; two equal in any case → 422 `{ resolutions: 'taken' }`; insert at `nextPosition`; insert one transition `{ from_status_id: null, to_status_id: id, name: body.name }` (decision 11); audit `status_added { statusId }`.
- `changeStatus`: collects `fields` among `name, color, category, resolutions` that differ (resolutions compared as arrays). Name: `nameFree` unless only the case changed; then `update workflow_transition set name = $name where to_status_id = $id`. Category: `inUse(trx, 'status_id', …)` → 409 `status_in_use`; leaving a category → `keepsCategory(trx, projectId, statusId, old category)`; leaving done sets `resolutions = '{}'` (and a `resolutions` sent non-empty with a category other than done is 422 as above). Colour: the resulting colour must be one of `STATUS_COLOURS_BY_CATEGORY[resulting category]` (a sent one that does not fit is 422 `{ color: 'invalid_value' }`; a stored one that does not fit the new category, with none sent, becomes that category's first, decision 14). Resolutions: `checkResolutions(new category, list)`. Every column is written in **one** `UPDATE` (category, colour and `resolutions = '{}'` together): two statements would trip the `status_resolutions` check between them when a done status leaves done. Audit `status_changed { statusId, fields }`.
- `reorderStatuses`: `reorder(trx, 'status', …)`; audit `statuses_reordered`.
- `retireStatus`: `activeStatus`; `keepsCategory(… its category)`; `used = inUse(...)`; `moveTo` absent and used → 422 `{ moveTo: 'required' }`; `moveTo === statusId` → `{ moveTo: 'invalid_value' }`; target not an active status of the project → `{ moveTo: 'unknown' }`; target with resolutions: `resolution` absent → `{ resolution: 'required' }`, not on its list (exact, as stored) → `{ resolution: 'invalid_value' }`; target without resolutions and a `resolution` sent → `{ resolution: 'invalid_value' }`; `resolution` sent without `moveTo` → `{ resolution: 'invalid_value' }`. Then `issuesMoved = used ? await this.issues.moveAllToStatus(...) : 0`; `delete from workflow_transition where project_id = $p and (from_status_id = $id or to_status_id = $id)`; `update status set retired_at = now()`; audit `status_retired { statusId, movedTo, issuesMoved }`.

Routes: `@Post(':key/statuses')`, `@Patch(':key/statuses/:statusId')`, `@Put(':key/statuses/order')`, `@Post(':key/statuses/:statusId/retire')`, each 200 with `ProjectSettings`, `uuidParam` on ids.

Edge cases this task pins: resolutions on an open status, twice in any case, 21 (the contract's 20); leaving done clears them; a rename's transition names; old history keeps the old name; category while in use, and the last in a category by retire and by category; retire into done with and without a resolution, with a wrong one, into an open status from done (resolution and resolved time cleared), between two done statuses (resolved time kept: assert in a case of its own); the transitions to and from a retired status removed; a create that committed while the retire waited is moved too; a retired target; a status of another project (404).

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api test -- write-path && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/projects/**`, `apps/api/src/issues/issue.service.ts`, `apps/api/test/project-statuses.e2e-spec.ts`. Suggested message: `feat(api): statuses and resolutions in project settings, retired with their issues moved`.

---

### Task 9: The workflow

**Files:**
- Create: `apps/api/test/project-workflow.e2e-spec.ts`
- Modify: `apps/api/src/projects/project-workflow.service.ts` (`setWorkflow`), `apps/api/src/projects/projects.controller.ts`, `apps/api/test/issues-transition.e2e-spec.ts` (only its hand-made narrowing, if Task 0 found it, moves onto the route; its assertions stay)

**Interfaces:**
- Consumes: Task 7's `command`; `workflowSchema`.
- Produces: `setWorkflow(access, key, body: Workflow): Promise<ProjectSettings>`; route `PUT /projects/:key/workflow`.

- [ ] **Step 1: Write the failing test**

Cases (Task 7's shape):

```ts
  const every = () => current.project.statuses.map((s) => ({ toStatusId: s.id, from: 'any' as const }));
  it('narrows one target to explicit sources, and issues follow it', async () => {
    const targets = every().map((t) => (t.toStatusId === statusId('In QA') ? { toStatusId: t.toStatusId, from: [statusId('Ready for QA')] } : t));
    parsed((await as().put('/projects/FLT/workflow', { version: version(), targets }).expect(200)).body);
    expect(current.project.transitions.filter((t) => t.toStatusId === statusId('In QA')).map((t) => t.fromStatusId)).toEqual([statusId('Ready for QA')]);
    const issue = await createIssue(f, { title: 'Pinch zoom lags' });
    expect((await as().post(`/issues/${issue.key}/transition`, { version: 1, toStatusId: statusId('In QA') }).expect(422)).body.code).toBe('transition_not_allowed');
    expect(issueSchema.parse((await as().get(`/issues/${issue.key}`).expect(200)).body).transitions.map((t) => t.name)).not.toContain('In QA');
    expect((await auditRows('workflow_changed')).map((e) => e.details)).toEqual([{ statusIds: [statusId('In QA')] }]);
  });
  it('allows a target nothing reaches', async () => {
    const targets = every().map((t) => (t.toStatusId === statusId('Ready for QA') ? { toStatusId: t.toStatusId, from: [] } : t));
    parsed((await as().put('/projects/FLT/workflow', { version: version(), targets }).expect(200)).body);
    expect(current.project.transitions.some((t) => t.toStatusId === statusId('Ready for QA'))).toBe(false);
  });
  it('writes nothing for the same workflow again', …);
  it.each([
    ['a status left out', (t: Target[]) => t.slice(1), { targets: 'invalid_value' }],
    ['a status twice', (t: Target[]) => [...t, t[0]], { targets: 'invalid_value' }],
    ['a status of another project', (t: Target[]) => [...t.slice(1), { toStatusId: OTHER, from: 'any' }], { targets: 'invalid_value' }],
    ['a source that is not a status of the project', (t: Target[]) => [{ ...t[0], from: [OTHER] }, ...t.slice(1)], { targets: 'invalid_value' }],
    ['a move from a status to itself', (t: Target[]) => [{ ...t[0], from: [t[0].toStatusId] }, ...t.slice(1)], { targets: 'invalid_value' }],
    ['a source twice', (t: Target[]) => [{ ...t[0], from: [statusId('Done'), statusId('Done')] }, ...t.slice(1)], { targets: 'invalid_value' }],
  ])('refuses %s', …);
  it('restores every move with every target from any status', …);
```

(`OTHER` is a status id of SIM, made in `beforeAll` as in Task 8.)

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-workflow`
Expected: FAIL: the route answers 404.

- [ ] **Step 3: Implement**

```ts
  setWorkflow(access: Access, key: string, body: Workflow): Promise<ProjectSettings> {
    return this.command(access, key, body.version, 'workflow_changed', {}, async (trx, project, record) => {
      const statuses = await trx.selectFrom('status').select(['id', 'name']).where('project_id', '=', project.id).where('retired_at', 'is', null).execute();
      const names = new Map(statuses.map((s) => [s.id, s.name]));
      const targets = body.targets.map((t) => t.toStatusId);
      const valid =
        new Set(targets).size === targets.length &&
        targets.length === names.size &&
        targets.every((id) => names.has(id)) &&
        body.targets.every((t) => t.from === 'any' || (new Set(t.from).size === t.from.length && t.from.every((from) => names.has(from) && from !== t.toStatusId)));
      if (!valid) throw validationFailed({ targets: 'invalid_value' });
      const wanted = body.targets.flatMap((t) => (t.from === 'any' ? [[null, t.toStatusId] as const] : t.from.map((from) => [from, t.toStatusId] as const)));
      const stored = await trx.selectFrom('workflow_transition').select(['from_status_id', 'to_status_id']).where('project_id', '=', project.id).execute();
      const asKey = (from: string | null, to: string) => `${from ?? 'any'}>${to}`;
      const before = new Set(stored.map((row) => asKey(row.from_status_id, row.to_status_id)));
      if (before.size === wanted.length && wanted.every(([from, to]) => before.has(asKey(from, to)))) return false;
      await trx.deleteFrom('workflow_transition').where('project_id', '=', project.id).execute();
      if (wanted.length > 0)
        await trx.insertInto('workflow_transition').values(wanted.map(([from, to]) => ({ project_id: project.id, from_status_id: from, to_status_id: to, name: names.get(to) ?? '' }))).execute();
      // Which targets changed, by id (an audit row names no status).
      const after = new Set(wanted.map(([from, to]) => asKey(from, to)));
      const statusIds = targets.filter((to) => [...before].some((k) => k.endsWith(`>${to}`) && !after.has(k)) || [...after].some((k) => k.endsWith(`>${to}`) && !before.has(k)));
      await record({ action: 'workflow_changed', details: { statusIds } });
      return true;
    });
  }
```

Route: `@Put(':key/workflow')` with `workflowSchema`.

Edge cases this task pins: narrowed target, unreachable target, same workflow again, the six invalid bodies, back to every move; an issue's `transitions` follow at once (read after the command).

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass; `issues-transition.e2e-spec.ts` passes with its narrowing made through the route, or unchanged.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/projects/**`, `apps/api/test/project-workflow.e2e-spec.ts`, `apps/api/test/issues-transition.e2e-spec.ts` if changed. Suggested message: `feat(api): edit a project's workflow per target status`.

---

### Task 10: The organisation's custom field definitions

**Files:**
- Create: `apps/api/src/fields/custom-field.service.ts`, `apps/api/src/fields/fields.controller.ts`, `apps/api/test/custom-fields.e2e-spec.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:**
- Consumes: `liveBindings`, `defineAbilityFor`, `allowed`, `Denied`, `refusals`, `byCaller`, `organisationId`, `toCustomField`, `settingsError.fieldNotFound`, `validationFailed`; the contracts `createFieldSchema`, `changeFieldSchema`, `versionedSchema`, `customFieldListSchema`.
- Produces:

```ts
@Injectable()
export class CustomFieldService {
  list(access: Access): Promise<CustomField[]>;                         // every role: active first by position, then retired by name
  create(access: Access, body: CreateField): Promise<CustomField>;
  change(access: Access, fieldId: string, body: ChangeField): Promise<CustomField>;
  retire(access: Access, fieldId: string, version: number): Promise<CustomField>;
  restore(access: Access, fieldId: string, version: number): Promise<CustomField>;
}
// routes (FieldsController, 'fields'): GET /fields, POST /fields (201), PATCH /fields/:fieldId, POST /fields/:fieldId/retire, POST /fields/:fieldId/restore
```

- [ ] **Step 1: Write the failing test**

```ts
import { customFieldListSchema, customFieldSchema, type CustomField } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { TEST_APP_URL, auditRows, rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe('custom field definitions', () => {
  let f: Fleet;
  let jan: Person; // organisation Admin
  let customer: CustomField;
  const as = (who: Person) => client(f.app, who);

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId} and scope_type = 'organisation'`);
  });
  afterAll(() => f.app.close());

  it('lets an Admin create a select field, with server-made option ids, and records its type only', async () => {
    customer = customFieldSchema.parse(
      (await as(jan).post('/fields', { name: ' Customer ', type: 'select', options: [{ label: 'Northwind', color: 'st-review' }, { label: 'Contoso Ltd', color: 'st-inqa' }] }).expect(201)).body,
    );
    expect(customer).toMatchObject({ name: 'Customer', type: 'select', version: 1, retiredAt: null });
    expect(customer.options.map((o) => [o.label, o.retired])).toEqual([['Northwind', false], ['Contoso Ltd', false]]);
    expect((await auditRows('custom_field_created')).map((e) => [e.target_type, e.target_id, e.details])).toEqual([['custom_field', customer.id, { type: 'select' }]]);
  });
  it('refuses a Member with 403 and records it, and lets every role list', async () => {
    const before = (await auditRows()).length;
    await as(f.piotr).post('/fields', { name: 'Due', type: 'date' }).expect(403);
    expect((await auditRows()).slice(before).map((e) => [e.action, e.outcome])).toEqual([['custom_field_created', 'denied']]);
    expect(customFieldListSchema.parse((await as(f.piotr).get('/fields').expect(200)).body).map((x) => x.name)).toEqual(['Customer']);
  });
  it('refuses a name another active field has, in any case, and options on a field without them', async () => {
    expect((await as(jan).post('/fields', { name: 'customer', type: 'text' }).expect(422)).body.fields).toEqual({ name: 'taken' });
    expect((await as(jan).post('/fields', { name: 'Due', type: 'date', options: [{ label: 'x', color: 'st-todo' }] }).expect(422)).body.fields).toEqual({ options: 'invalid_value' });
  });
  it('renames options in place, adds one, retires one, and keeps every id', async () => {
    const [northwind, contoso] = customer.options;
    customer = customFieldSchema.parse(
      (await as(jan).patch(`/fields/${customer.id}`, {
        version: 1,
        options: [
          { id: contoso?.id, label: 'Contoso', color: 'st-inqa', retired: false },
          { id: northwind?.id, label: 'Northwind', color: 'st-review', retired: true },
          { label: 'Tailspin', color: 'st-done', retired: false },
        ],
      }).expect(200)).body,
    );
    expect(customer.options.map((o) => [o.label, o.retired])).toEqual([['Contoso', false], ['Northwind', true], ['Tailspin', false]]);
    expect(customer.options.slice(0, 2).map((o) => o.id)).toEqual([contoso?.id, northwind?.id]);
    expect(customer.version).toBe(2);
    expect((await auditRows('custom_field_changed')).at(-1)?.details).toEqual({ fields: ['options'], optionIds: [northwind?.id, customer.options[2]?.id] });
  });
  it('never deletes an option, and refuses two active options with one label', async () => {
    const keep = customer.options.slice(1).map((o) => ({ id: o.id, label: o.label, color: o.color, retired: o.retired }));
    expect((await as(jan).patch(`/fields/${customer.id}`, { version: 2, options: keep }).expect(422)).body.fields).toEqual({ options: 'invalid_value' });
    const twice = customer.options.map((o) => ({ id: o.id, label: 'Same', color: o.color, retired: false }));
    expect((await as(jan).patch(`/fields/${customer.id}`, { version: 2, options: twice }).expect(422)).body.fields).toEqual({ options: 'taken' });
  });
  it('refuses to change a field\'s type, through the API and in SQL', async () => {
    expect((await as(jan).patch(`/fields/${customer.id}`, { version: 2, type: 'text' }).expect(422)).body.fields).toEqual({ type: 'unrecognized_keys' });
    await expect(rows(sql`update custom_field set type = 'text' where id = ${customer.id}`, TEST_APP_URL)).rejects.toThrow(/permission denied/);
  });
  it('retires and restores, and a retired name can be used again', async () => {
    customer = customFieldSchema.parse((await as(jan).post(`/fields/${customer.id}/retire`, { version: 2 }).expect(200)).body);
    expect(customer.retiredAt).not.toBeNull();
    const again = customFieldSchema.parse((await as(jan).post('/fields', { name: 'Customer', type: 'text' }).expect(201)).body);
    expect((await as(jan).post(`/fields/${customer.id}/restore`, { version: 3 }).expect(422)).body.fields).toEqual({ name: 'taken' });
    await as(jan).post(`/fields/${again.id}/retire`, { version: 1 }).expect(200);
    customer = customFieldSchema.parse((await as(jan).post(`/fields/${customer.id}/restore`, { version: 3 }).expect(200)).body);
    expect(customer.retiredAt).toBeNull();
  });
  it('writes nothing for the same options again', …); // the stored options sent back as they are: version and audit count unchanged
  it('refuses a stale version with the current one, and answers 404 for an unknown field', …);
  it('lists retired fields after the active ones', …);
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e custom-fields`
Expected: FAIL: `/fields` answers 404.

- [ ] **Step 3: Implement**

```ts
@Injectable()
export class CustomFieldService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  async list(access: Access): Promise<CustomField[]> {
    if (!highestRole(access.bindings)) return []; // nobody without an organisation role reaches a route; defensive
    const rows = await this.db.selectFrom('custom_field').select(FIELD_COLUMNS).where('org_id', '=', await organisationId(this.db))
      .orderBy(sql`retired_at is not null`).orderBy('position').orderBy('name').orderBy('id').execute();
    return rows.map(toCustomField);
  }

  create(access: Access, body: CreateField): Promise<CustomField> {
    return this.command(access, null, null, { action: 'custom_field_created', details: { type: body.type } }, async (trx, orgId) => {
      const options = body.options ?? [];
      if (options.length > 0 && !SELECTS.has(body.type)) throw validationFailed({ options: 'invalid_value' });
      await nameFree(trx, orgId, body.name, null);
      checkLabels(options);
      const position = (await trx.selectFrom('custom_field').select(sql<number>`coalesce(max(position), -1) + 1`.as('next')).where('org_id', '=', orgId).executeTakeFirstOrThrow()).next;
      const made = await trx
        .insertInto('custom_field')
        .values({
          org_id: orgId,
          name: body.name,
          type: body.type,
          options: JSON.stringify(await Promise.all(options.map(async (o) => ({ id: await newId(trx), label: o.label, color: o.color, retired: false })))),
          position,
          created_by: access.caller.userId,
        })
        .returning(FIELD_COLUMNS)
        .executeTakeFirstOrThrow();
      return { field: made, details: { type: body.type } };
    });
  }

  change(access: Access, fieldId: string, body: ChangeField): Promise<CustomField> {
    return this.command(access, fieldId, body.version, { action: 'custom_field_changed', details: {} }, async (trx, orgId, field) => {
      if (!field) throw settingsError.fieldNotFound();
      const fields: ('name' | 'options')[] = [];
      if (body.name !== undefined && body.name !== field.name) {
        if (field.retired_at === null && body.name.toLowerCase() !== field.name.toLowerCase()) await nameFree(trx, orgId, body.name, field.id);
        fields.push('name');
      }
      let options = field.options as FieldOption[];
      let optionIds: string[] = [];
      if (body.options !== undefined) {
        if (!SELECTS.has(field.type)) throw validationFailed({ options: 'invalid_value' });
        // Every stored option exactly once (decision 19): never deleted, only retired.
        const sent = body.options.flatMap((o) => (o.id ? [o.id] : []));
        if (new Set(sent).size !== sent.length || sent.length !== options.length || !options.every((o) => sent.includes(o.id)))
          throw validationFailed({ options: 'invalid_value' });
        checkLabels(body.options.filter((o) => !o.retired));
        // Compared option by option: jsonb does not keep key order, so the stored objects never stringify like the sent ones (decision 3: the same options again write nothing).
        const same =
          body.options.length === options.length &&
          body.options.every((o, index) => {
            const stored = options[index];
            return stored !== undefined && o.id === stored.id && o.label === stored.label && o.color === stored.color && o.retired === stored.retired;
          });
        if (!same) {
          const before = new Map(options.map((o) => [o.id, o.retired]));
          options = await Promise.all(body.options.map(async (o) => ({ id: o.id ?? (await newId(trx)), label: o.label, color: o.color, retired: o.retired })));
          // Ids only (decision 26): the options added, retired or restored; a rename or recolour is in fields alone.
          optionIds = options.filter((o) => before.get(o.id) !== o.retired).map((o) => o.id);
          fields.push('options');
        }
      }
      if (fields.length === 0) return { field, details: null };
      const changed = await trx
        .updateTable('custom_field')
        .set((eb) => ({ ...(fields.includes('name') ? { name: body.name } : {}), options: JSON.stringify(options), version: eb('version', '+', 1) }))
        .where('id', '=', field.id)
        .returning(FIELD_COLUMNS)
        .executeTakeFirstOrThrow();
      return { field: changed, details: { fields, ...(fields.includes('options') ? { optionIds } : {}) } };
    });
  }

  retire(access: Access, fieldId: string, version: number): Promise<CustomField> {
    return this.retiring(access, fieldId, version, true);
  }
  restore(access: Access, fieldId: string, version: number): Promise<CustomField> {
    return this.retiring(access, fieldId, version, false);
  }

  private retiring(access: Access, fieldId: string, version: number, retire: boolean): Promise<CustomField> {
    const action = retire ? 'custom_field_retired' : 'custom_field_restored';
    return this.command(access, fieldId, version, { action, details: {} }, async (trx, orgId, field) => {
      if (!field) throw settingsError.fieldNotFound();
      if ((field.retired_at !== null) === retire) return { field, details: null }; // already so: nothing written
      if (!retire) await nameFree(trx, orgId, field.name, field.id);
      const changed = await trx.updateTable('custom_field').set((eb) => ({ retired_at: retire ? sql<Date>`now()` : null, version: eb('version', '+', 1) })).where('id', '=', field.id).returning(FIELD_COLUMNS).executeTakeFirstOrThrow();
      return { field: changed, details: {} };
    });
  }

  // One field command (decision 18, Global Constraints' lock order): the organisation row for share, the caller's live bindings and an ability from them, defineFields or a recorded 403, then the field row FOR UPDATE and its version. `work` answers the row to send and the details of the success entry, or null details for "nothing changed" (no entry, no bump).
  private command(
    access: Access,
    fieldId: string | null,
    version: number | null,
    refused: Pick<AuditEntry, 'action' | 'details'>,
    work: (trx: Transaction<DB>, orgId: string, field: FieldRow | undefined) => Promise<{ field: FieldRow; details: AuditEntry['details'] | null }>,
  ): Promise<CustomField> {
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // The organisation row only for share: field commands do not wait for each other here. Two creates, renames or a restore racing a create can both pass nameFree; the second then meets custom_field_active_name, mapped to 422 taken below. Two creates may read the same max(position): harmless, the order is (position, id).
        const org = await trx.selectFrom('organisation').select('id').forShare().executeTakeFirstOrThrow();
        const live = await liveBindings(trx, access.caller.userId);
        const ability = defineAbilityFor(access.caller, live);
        if (!allowed(ability, 'defineFields', subject('Organisation', { id: org.id })))
          throw new Denied({ ...refused, outcome: 'denied', ...byCaller(access.caller), ...(fieldId ? { target: { type: 'custom_field', id: fieldId } } : {}) } as AuditEntry);
        const field = fieldId === null ? undefined : await trx.selectFrom('custom_field').select(FIELD_COLUMNS).where('id', '=', fieldId).where('org_id', '=', org.id).forUpdate().executeTakeFirst();
        if (fieldId !== null && !field) throw settingsError.fieldNotFound();
        if (field && version !== null && version !== field.version) throw apiError(409, 'version_conflict', 'This field has changed since you loaded it.', { version: field.version });
        const done = await work(trx, org.id, field);
        if (done.details !== null)
          await this.audit.record({ action: refused.action, outcome: 'success', ...byCaller(access.caller), target: { type: 'custom_field', id: done.field.id }, details: done.details } as AuditEntry, trx);
        return toCustomField(done.field);
      }).catch((error: unknown) => {
        // The unique index is the backstop of nameFree under a race (above): the same answer nameFree gives.
        if (isUniqueViolation(error, 'custom_field_active_name')) throw validationFailed({ name: 'taken' });
        throw error;
      }),
    );
  }
}

const isUniqueViolation = (error: unknown, constraint: string) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505' && (error as { constraint?: unknown }).constraint === constraint;
const SELECTS = new Set(['select', 'multi_select']);
const FIELD_COLUMNS = ['id', 'name', 'type', 'options', 'version', 'retired_at'] as const;
type FieldRow = Selectable<Pick<DB['custom_field'], (typeof FIELD_COLUMNS)[number]>>;
// The database makes the ids (Node has no UUIDv7).
const newId = async (trx: Kysely<DB>) => (await sql<{ id: string }>`select uuidv7() as id`.execute(trx)).rows[0]?.id ?? '';
const nameFree = async (trx: Kysely<DB>, orgId: string, name: string, self: string | null) => {
  const clash = await trx.selectFrom('custom_field').select('id').where('org_id', '=', orgId).where('retired_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`).$if(self !== null, (q) => q.where('id', '!=', self ?? '')).executeTakeFirst();
  if (clash) throw validationFailed({ name: 'taken' });
};
const checkLabels = (options: readonly { label: string }[]) => {
  const lower = options.map((o) => o.label.toLowerCase());
  if (new Set(lower).size !== lower.length) throw validationFailed({ options: 'taken' });
};
```

The field's version conflict message differs from the project's ("This field has changed since you loaded it."), the code is the same. `FieldsController` at `@Controller('fields')`: `@Get()` list, `@Post()` create (201 by default), `@Patch(':fieldId')` (`uuidParam`, `changeFieldSchema`), `@Post(':fieldId/retire')` and `@Post(':fieldId/restore')` (200, `versionedSchema`). Register the controller and the service in `AppModule`.

Edge cases this task pins: an Admin creates, a Member is refused and recorded, every role lists; trimmed name; a taken name in any case, also on restore; options on a text field; ids made by the server and kept on rename and reorder; an option left out; two active labels the same in any case (a retired one may share a label with an active one); the type immutable through the contract and in SQL; retire and restore, both twice (the second writes nothing); a stale version; an unknown field 404.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/fields/**`, `apps/api/src/app.module.ts`, `apps/api/test/custom-fields.e2e-spec.ts`. Suggested message: `feat(api): the organisation's custom field definitions`.

---

### Task 11: A project switches fields on and off

**Files:**
- Create: `apps/api/test/project-fields.e2e-spec.ts`
- Modify: `apps/api/src/projects/project-settings.service.ts` (`setField`), `apps/api/src/projects/projects.controller.ts`

**Interfaces:**
- Consumes: `configCommand`, `settingsError.fieldNotFound`, `setProjectFieldSchema`.
- Produces: `setField(access, key, fieldId, body: SetProjectField): Promise<ProjectSettings>`; route `PUT /projects/:key/fields/:fieldId`.

- [ ] **Step 1: Write the failing test**

Cases:

```ts
  it('switches a field on for every type and lists it in the project detail', async () => {
    parsed((await as(f.anna).put(`/projects/FLT/fields/${customer.id}`, { version: version(), enabled: true, required: false, typeIds: null }).expect(200)).body);
    expect(current.fields.find((s) => s.field.id === customer.id)).toMatchObject({ enabled: true, required: false, typeIds: null });
    expect(projectDetailSchema.parse((await as(f.piotr).get('/projects/FLT').expect(200)).body).fields.map((x) => x.name)).toEqual(['Customer']);
    expect((await auditRows('project_field_changed')).map((e) => [e.target_id, e.details])).toEqual([[f.fleet.id, { fieldId: customer.id, enabled: true, required: false, typeIds: null }]]);
  });
  it('shows it for chosen types and makes it required', …); // typeIds [Bug], required true; detail shows typeIds
  it('refuses types of another project or retired ones, and required on a checkbox', …); // { typeIds: 'unknown' }, { required: 'invalid_value' }
  it('keeps the values of a field switched off and shows them again when it is switched on', …); // Task 12 adds the values half: here only the switch row stays with enabled false
  it('refuses a retired field and an unknown one with 404', …);
  it('moves a switch shown for a retired type to the type its issues went to, and switches it off when no type is left', …); // Customer for Bug: retire Bug into Task → typeIds [Task], an entry; Due for Spike only, Spike unused and retired → enabled false, typeIds null, an entry; the stored switch sent back unchanged answers 200
  it('writes nothing for the same switch again', …);
  it('refuses a Member with 403 and records it', …);
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-fields`
Expected: FAIL: the route answers 404.

- [ ] **Step 3: Implement**

```ts
  setField(access: Access, key: string, fieldId: string, body: SetProjectField): Promise<ProjectSettings> {
    return configCommand(this.db, this.audit, access, key, { version: body.version, refused: { action: 'project_field_changed', details: { fieldId } } }, async (trx, project) => {
      // Last in the lock order: the field row, for share, so a retire in flight commits first (Global Constraints).
      const field = await trx.selectFrom('custom_field').select(['id', 'type']).where('id', '=', fieldId).where('org_id', '=', await organisationId(trx)).where('retired_at', 'is', null).forShare().executeTakeFirst();
      if (!field) throw settingsError.fieldNotFound();
      if (body.required && field.type === 'checkbox') throw validationFailed({ required: 'invalid_value' });
      const typeIds = body.typeIds === null ? null : [...new Set(body.typeIds)];
      if (typeIds !== null) {
        const found = await trx.selectFrom('issue_type').select('id').where('project_id', '=', project.id).where('retired_at', 'is', null).where(sql<boolean>`id = any(${typeIds}::uuid[])`).execute();
        if (found.length !== typeIds.length) throw validationFailed({ typeIds: 'unknown' });
      }
      const stored = await trx.selectFrom('custom_field_project').select(['enabled', 'required', 'type_ids']).where('project_id', '=', project.id).where('field_id', '=', fieldId).executeTakeFirst();
      const same = stored ? stored.enabled === body.enabled && stored.required === body.required && JSON.stringify(stored.type_ids) === JSON.stringify(typeIds) : !body.enabled && !body.required && typeIds === null;
      if (same) return false;
      await trx.insertInto('custom_field_project').values({ project_id: project.id, field_id: fieldId, enabled: body.enabled, required: body.required, type_ids: typeIds })
        .onConflict((c) => c.columns(['project_id', 'field_id']).doUpdateSet({ enabled: body.enabled, required: body.required, type_ids: typeIds })).execute();
      await this.audit.record({ action: 'project_field_changed', outcome: 'success', ...byCaller(access.caller), target: { type: 'project', id: project.id }, details: { fieldId, enabled: body.enabled, required: body.required, typeIds } }, trx);
      return true;
    });
  }
```

`ON CONFLICT DO UPDATE` needs the `UPDATE` grant on the columns it sets (`enabled, required, type_ids`: granted in 0007). A stored `type_ids` never names a retired type: Task 7's `retireType` rewrites the switches that name it (decision 20), so a stored switch sent back unchanged always passes the active-type check.

Route: `@Put(':key/fields/:fieldId')`, `uuidParam`, `setProjectFieldSchema`.

Edge cases this task pins: on for every type, for chosen types, required; repeated type ids collapse; a type of another project or retired (`typeIds: 'unknown'`); required checkbox; a retired or unknown field (404); the same switch again; a Member refused; switching off keeps the row (`enabled: false`).

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/projects/**`, `apps/api/test/project-fields.e2e-spec.ts`. Suggested message: `feat(api): a project switches organisation fields on, per type, required or not`.

---

### Task 12: Custom values on issues, with their history

**Files:**
- Create: `apps/api/src/fields/custom-values.ts` (+ `custom-values.spec.ts`), `apps/api/test/custom-values.e2e-spec.ts`
- Modify: `apps/api/src/issues/issue.service.ts` (`update` writes `customValues`; `load` answers them; `history` adds `fieldName` and people of user fields)

**Interfaces:**
- Consumes: `findAssignee`, `ProjectField`, `CustomValue`, `validationFailed`.
- Produces:

```ts
// fields/custom-values.ts: the per-type rules of decision 21, pure (no database). A user field's id is checked by the caller with findAssignee.
export type ValueCheck = { ok: true; value: CustomValue | null } | { ok: false; code: 'invalid_value' };
export function checkValue(field: Pick<ProjectField, 'type' | 'options'>, sent: CustomValue | null, stored?: CustomValue | null): ValueCheck; // null, '', [] answer { ok: true, value: null }; option ids already in `stored` pass even when retired
export function lowerIds(type: CustomFieldType, value: CustomValue | null): CustomValue | null; // ids of select, multi-select and user values lower-cased, the rest as sent
export function isEmpty(value: CustomValue | null | undefined): boolean;
export function displayOf(field: Pick<ProjectField, 'type' | 'options'>, value: CustomValue | null | undefined): string | null; // decision 23
export function sameValue(a: CustomValue | null | undefined, b: CustomValue | null | undefined): boolean;
```

- [ ] **Step 1: Write the failing tests**

`custom-values.spec.ts` (unit, whole):

```ts
import { describe, expect, it } from 'vitest';
import { checkValue, displayOf, lowerIds, sameValue } from './custom-values.js';

import type { CustomValue, FieldOption, ProjectField } from '@wilco/contracts';

type Field = Pick<ProjectField, 'type' | 'options'>;
const option = (id: string, label: string, retired = false): FieldOption => ({ id, label, color: 'st-review', retired });
const A = '019aa0c0-0000-7000-8000-00000000000a';
const B = '019aa0c0-0000-7000-8000-00000000000b';
const R = '019aa0c0-0000-7000-8000-00000000000c';
const select: Field = { type: 'select', options: [option(A, 'Northwind'), option(B, 'Contoso'), option(R, 'Fabrikam', true)] };
const multi: Field = { ...select, type: 'multi_select' };
const plain = (type: 'text' | 'number' | 'date' | 'checkbox' | 'user'): Field => ({ type, options: [] });
// Plain typed tables, not `as const`: a readonly tuple is not assignable to CustomValue (string[]), which only the API typecheck would catch.

describe('custom values', () => {
  it.each([
    ['text', plain('text'), '  Release in May ', 'Release in May'],
    ['text, empty clears', plain('text'), '   ', null],
    ['number', plain('number'), 6.5, 6.5],
    ['number, negative', plain('number'), -2, -2],
    ['date', plain('date'), '2026-12-12', '2026-12-12'],
    ['date, 29 February of a leap year', plain('date'), '2028-02-29', '2028-02-29'],
    ['checkbox', plain('checkbox'), false, false],
    ['select', select, A, A],
    ['multi-select, order kept', multi, [B, A], [B, A]],
    ['multi-select, empty clears', multi, [], null],
    ['user, an id (the caller checks the person)', plain('user'), A, A],
    ['any type, null clears', select, null, null],
  ] satisfies [string, Field, CustomValue | null, CustomValue | null][])('takes %s', (_name, field, sent, value) => {
    expect(checkValue(field, sent)).toEqual({ ok: true, value });
  });
  it.each([
    ['text over 2,000 characters', plain('text'), 'x'.repeat(2001)],
    ['a number as text', plain('number'), '6'],
    ['a number too large', plain('number'), 1e16],
    ['a date that does not exist', plain('date'), '2026-02-30'],
    ['a date with a time', plain('date'), '2026-12-12T10:00:00Z'],
    ['a checkbox as text', plain('checkbox'), 'yes'],
    ['an option of no field', select, '019aa0c0-0000-7000-8000-0000000000ff'],
    ['a retired option, newly chosen', select, R],
    ['several values for a select', select, [A]],
    ['an option twice', multi, [A, A]],
    ['21 options', multi, Array.from({ length: 21 }, () => A)],
    ['a user that is not an id', plain('user'), 'Piotr'],
  ] satisfies [string, Field, CustomValue][])('refuses %s', (_name, field, sent) => {
    expect(checkValue(field, sent)).toEqual({ ok: false, code: 'invalid_value' });
  });
  it('lets a retired option already stored stay beside a new active one, and refuses a retired one newly added', () => {
    expect(checkValue(multi, [R, A], [R])).toEqual({ ok: true, value: [R, A] });
    expect(checkValue(multi, [R, A], [A])).toEqual({ ok: false, code: 'invalid_value' });
  });
  it('lower-cases ids before they are compared', () => {
    expect(lowerIds('multi_select', [R.toUpperCase()])).toEqual([R]);
    expect(lowerIds('text', 'ABC')).toBe('ABC');
  });
  it('words values for history: labels for options, text for the rest, nothing for checkbox and people', () => {
    expect(displayOf(select, R)).toBe('Fabrikam');
    expect(displayOf(multi, [B, A])).toBe('Contoso, Northwind');
    expect(displayOf(plain('number'), 6.5)).toBe('6.5');
    expect(displayOf(plain('checkbox'), true)).toBeNull();
    expect(displayOf(plain('user'), A)).toBeNull();
    expect(displayOf(select, null)).toBeNull();
  });
  it('compares arrays by their items', () => {
    expect(sameValue([A, B], [A, B])).toBe(true);
    expect(sameValue([A, B], [B, A])).toBe(false);
    expect(sameValue(undefined, null)).toBe(true);
  });
});
```

`custom-values.e2e-spec.ts` (Anna defines Customer (select with a retired option), Due (date), Reviewer (user), Needs design (checkbox), Release note (text), Platforms (multi-select: iOS, Android, Web) and switches them on in FLT; Customer required for Bug only, Release note for Task only). Cases:

```ts
  it('sets values, one history row per field in the organisation order, with frozen labels', async () => {
    const issue = await createIssue(f, { title: 'Sync stalls', typeId: f.type('Bug').id });
    const saved = issueSchema.parse((await as().patch(`/issues/${issue.key}`, { version: 1, title: 'Sync stalls at night', customValues: { [due.id]: '2026-12-12', [customer.id]: northwind } }).expect(200)).body);
    expect(saved.customValues).toEqual({ [customer.id]: northwind, [due.id]: '2026-12-12' });
    const rows = (await eventRows(issue.id)).slice(-3);
    expect(rows.map((r) => [r.field_key, r.new_value, r.new_display])).toEqual([
      ['title', 'Sync stalls at night', 'Sync stalls at night'],
      [customer.id, northwind, 'Northwind'],
      [due.id, '2026-12-12', '2026-12-12'],
    ]);
  });
  it('shows a custom change in history with the field\'s current name, and the reviewer\'s name for a user field', …);
  it('refuses a field that is off, retired, of another type or unknown', …); // { 'customValues.<id>': 'unknown' }
  it('refuses a value that does not fit, and a reviewer who cannot read the project', …); // invalid_value; a private project and Tom
  it('refuses clearing a required field, and never asks for it on a save that does not touch it', …);
  it('never refuses a stored value on a save that does not change it: a retired option, a reviewer who lost access', …); // also the stored option id sent back in upper case
  it('adds an active option to a multi-select that holds a retired one', …); // Platforms holds [iOS, Web], iOS is then retired; sending [iOS, Web, Android]: 200, iOS kept
  it('keeps the values of a field switched off and shows them again when it is switched on', …); // Task 11's half: customValues loses the key, comes back
  it('writes nothing for the same values again', …); // version stays
  it('clears a value with null and writes the old one in history', …);
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test -- custom-values && pnpm --filter @wilco/api test:e2e custom-values`
Expected: FAIL: no module; `customValues` is ignored by the service.

- [ ] **Step 3: Implement**

`fields/custom-values.ts`:

```ts
import type { CustomFieldType, CustomValue, ProjectField } from '@wilco/contracts';

type Field = Pick<ProjectField, 'type' | 'options'>;
export type ValueCheck = { ok: true; value: CustomValue | null } | { ok: false; code: 'invalid_value' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ok = (value: CustomValue | null): ValueCheck => ({ ok: true, value });
const bad: ValueCheck = { ok: false, code: 'invalid_value' };

export const isEmpty = (value: CustomValue | null | undefined): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

export function lowerIds(type: CustomFieldType, value: CustomValue | null): CustomValue | null {
  if ((type === 'select' || type === 'user') && typeof value === 'string') return value.toLowerCase();
  if (type === 'multi_select' && Array.isArray(value)) return value.map((id) => id.toLowerCase());
  return value;
}

// The rules of decision 21. The caller has already lower-cased ids and compared with the stored value: a value it did not change never comes here. An option id the issue already holds passes even when retired (a multi-select keeps a retired option beside a new one; spec 5: a retired option is never dropped as a side effect).
export function checkValue(field: Field, sent: CustomValue | null, stored: CustomValue | null = null): ValueCheck {
  if (sent === null) return ok(null);
  const held = Array.isArray(stored) ? stored : typeof stored === 'string' ? [stored] : [];
  const active = new Set([...field.options.filter((o) => !o.retired).map((o) => o.id), ...held.filter((id) => field.options.some((o) => o.id === id))]);
  switch (field.type) {
    case 'text': {
      if (typeof sent !== 'string') return bad;
      const text = sent.trim();
      return text === '' ? ok(null) : text.length <= 2000 ? ok(text) : bad;
    }
    case 'number':
      return typeof sent === 'number' && Number.isFinite(sent) && Math.abs(sent) <= 1e15 ? ok(sent) : bad;
    case 'date': {
      const parts = typeof sent === 'string' ? DATE.exec(sent) : null;
      if (!parts) return bad;
      const [, y, m, d] = parts.map(Number) as [number, number, number, number];
      const date = new Date(Date.UTC(y, m - 1, d));
      return y >= 1 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? ok(sent) : bad;
    }
    case 'checkbox':
      return typeof sent === 'boolean' ? ok(sent) : bad;
    case 'select':
      return typeof sent === 'string' && active.has(sent.toLowerCase()) ? ok(sent.toLowerCase()) : bad;
    case 'multi_select': {
      if (!Array.isArray(sent)) return bad;
      if (sent.length === 0) return ok(null);
      const ids = sent.map((id) => id.toLowerCase());
      return ids.length <= 20 && new Set(ids).size === ids.length && ids.every((id) => active.has(id)) ? ok(ids) : bad;
    }
    case 'user':
      return typeof sent === 'string' && UUID.test(sent) ? ok(sent.toLowerCase()) : bad;
  }
}

// What history freezes for a value (decision 23).
export function displayOf(field: Field, value: CustomValue | null | undefined): string | null {
  if (isEmpty(value) || value === undefined || value === null) return null;
  const label = (id: string) => field.options.find((o) => o.id === id)?.label ?? id;
  switch (field.type) {
    case 'select':
      return typeof value === 'string' ? label(value) : null;
    case 'multi_select':
      return Array.isArray(value) ? value.map(label).join(', ') : null;
    case 'checkbox':
    case 'user':
      return null;
    default:
      return String(value);
  }
}

export const sameValue = (a: CustomValue | null | undefined, b: CustomValue | null | undefined): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
```

`IssueService.update`, after the built-in changes and before the write:

```ts
        // Custom values (decisions 21 to 23): the project's switched-on fields for this issue's type, read for share last in the lock order; only sent values that differ are checked.
        // Record keys are not lower-cased by the contract (z.record keys are checked, not transformed): lower-cased here, and a key repeated after that is refused rather than silently keeping the last.
        const entries = input.customValues === undefined ? [] : Object.entries(input.customValues).map(([id, value]) => [id.toLowerCase(), value] as const);
        if (new Set(entries.map(([id]) => id)).size !== entries.length) throw validationFailed({ customValues: 'invalid_value' });
        const patch = Object.fromEntries(entries);
        const fieldIds = Object.keys(patch);
        const fields = fieldIds.length === 0 ? [] : await trx
          .selectFrom('custom_field_project as s')
          .innerJoin('custom_field as f', 'f.id', 's.field_id')
          .select(['f.id', 'f.type', 'f.options', 'f.position', 's.required', 's.type_ids'])
          .where('s.project_id', '=', current.project_id)
          .where('s.enabled', '=', true)
          .where('f.retired_at', 'is', null)
          .where(sql<SqlBool>`f.id = any(${fieldIds}::uuid[])`)
          .where(sql<SqlBool>`(s.type_ids is null or ${set.type_id ?? current.type_id}::uuid = any(s.type_ids))`)
          .orderBy('f.position')
          .orderBy('f.id')
          .forShare('f')
          .execute();
        const stored = (current.custom_values ?? {}) as Record<string, CustomValue>;
        const customFields: Record<string, string> = {};
        for (const id of fieldIds) if (!fields.some((field) => field.id === id)) customFields[`customValues.${id}`] = 'unknown';
        const values: Record<string, CustomValue | null> = {};
        for (const field of fields) {
          const sent = lowerIds(field.type as CustomFieldType, patch[field.id] ?? null);
          if (sameValue(sent, stored[field.id])) continue;
          const checked = checkValue({ type: field.type as CustomFieldType, options: field.options as FieldOption[] }, sent, stored[field.id] ?? null);
          if (!checked.ok) customFields[`customValues.${field.id}`] = checked.code;
          else if (checked.value === null && field.required) customFields[`customValues.${field.id}`] = 'required';
          else if (field.type === 'user' && checked.value !== null && !(await findAssignee(trx, checked.value as string, current.project_id)))
            customFields[`customValues.${field.id}`] = 'invalid_value';
          else if (!sameValue(checked.value, stored[field.id])) values[field.id] = checked.value;
        }
        if (Object.keys(customFields).length > 0) throw validationFailed(customFields);
        for (const field of fields) {
          if (!(field.id in values)) continue;
          const shape = { type: field.type as CustomFieldType, options: field.options as FieldOption[] };
          change(field.id, [stored[field.id] ?? null, values[field.id]], [displayOf(shape, stored[field.id]), displayOf(shape, values[field.id])]);
        }
        const removed = Object.entries(values).filter(([, value]) => value === null).map(([id]) => id);
        const added = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null));
        // A RawBuilder is not assignable to an Updateable property: keep it beside `set` and apply it through `.set((eb) => ({ ...set, custom_values: customValuesSql }))` in the existing update (or cast once, saying why).
        const customValuesSql = Object.keys(values).length > 0 ? sql<unknown>`(custom_values || ${JSON.stringify(added)}::jsonb) - ${removed}::text[]` : undefined;
```

(`current` gains `issue.custom_values` in its select. The field errors and the built-in `fields` errors are merged into one `validationFailed` when both exist: build `customFields` into the existing `fields` object. A `forShare('f')` on a join locks only the field rows, `custom_field`, last in the lock order. The user field's `findAssignee` runs only for a new value.)

`load()`: selects `issue.custom_values` and `issue.type_id`, and reads the project's shown fields (`custom_field_project` join `custom_field`, enabled, not retired, `type_ids` null or containing the type); `customValues` keeps only their keys.

`history()`: for rows whose `field_key` is a uuid (`UUID.test`), look up `custom_field` (id, name, type) for those ids in one query; the change gains `fieldName`; for a `user` field, `oldId`/`newId` are the values and the displays are the people's names looked up as for the assignee (add them to `people`).

Edge cases this task pins: every row of the unit tables; a field off, retired, of another type, unknown; a reviewer outside a private project; required cleared by null, `''` and `[]`; a save that does not send the required field; a stored retired option kept on a title edit and on a save that sends it unchanged; switching off hides the value and switching on brings it back; the same values again (no row, no version); clear with null; field order in history; one `validation_failed` naming built-in and custom fields together; a stored id sent back in upper case (skipped as unchanged); a multi-select holding a retired option to which an active one is added (taken); one field id sent twice in different case (422 `{ customValues: 'invalid_value' }`).

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass; `issues-update.e2e-spec.ts` unchanged.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/fields/custom-values.ts`, `custom-values.spec.ts`, `apps/api/src/issues/issue.service.ts`, `apps/api/test/custom-values.e2e-spec.ts`. Suggested message: `feat(api): custom values on issues, checked per field type, with history`.

---

### Task 13: MCP: fields in the schema, values on issues, archived projects

**Files:**
- Modify: `apps/api/src/mcp/tools.ts`, `apps/api/src/mcp/text.ts` (+ `text.spec.ts`), `apps/api/src/projects/project.service.ts` (`list` gains `includeArchived`), `apps/api/src/issues/issue.service.ts` (`search` leaves archived projects out unless a project is named), `apps/api/test/mcp-read.e2e-spec.ts`, `apps/api/test/mcp-search.e2e-spec.ts`, `apps/api/test/mcp-write.e2e-spec.ts`

**Interfaces:**
- Consumes: `schemaLines`, `issueLines` (as named in `text.ts`), `oneLine`, `ProjectDetail.fields`, `Issue.customValues`.
- Produces: `schemaLines` prints `Fields:` and one line per field ("Customer (select: Northwind, Contoso; required for Bug)", "Due (date)", retired options left out) and "Archived." when it is; `get_issue`'s text prints one line per value by field name ("Customer: Northwind", "Needs design: yes", "Reviewer: Piotr", "Platforms: iOS, Web"); `list_projects` without archived projects; `search_issues` without archived projects unless `project` is given.

- [ ] **Step 1: Write the failing tests**

- `text.spec.ts`: `prints a project's fields with their options and where they are required`, `leaves retired options out of the schema`, `prints Archived. for an archived project`, `prints each custom value of an issue by its field's name, a retired option as its label with (retired)`, `keeps a field name or label on one line` (a label with a newline is printed through `oneLine`, as M5's blocker fix requires for stored text).
- `mcp-read.e2e-spec.ts`: `describes a project with its fields`, `shows an issue's custom values`, `leaves configVersion out of the schema`.
- `mcp-search.e2e-spec.ts`: `leaves archived projects out of list_projects and of search_issues across projects, and reads one by name`.
- `mcp-write.e2e-spec.ts`: `answers project_archived for a write in an archived project`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test -- text && pnpm --filter @wilco/api test:e2e mcp-read mcp-search mcp-write`
Expected: FAIL.

- [ ] **Step 3: Implement**

`ProjectService.list(access, options: { includeArchived: boolean } = { includeArchived: true })`: the REST route keeps every project (the web splits them, decision 17); `list_projects` passes `false` (`and p.archived_at is null`). `IssueService.search`: when `project` is undefined, `.where('project.archived_at', 'is', null)`. The text helpers read `customValues` against `fields` of the issue's project: `get_issue` loads the project detail it already needs for names (or `getSchema` once per call). People of user fields are named by a new `IssueService.peopleNames(ids: string[]): Promise<Map<string, string>>` (`select id, name from "user" where id = any($ids::uuid[])`, an empty list matching nothing), the rule `load` follows for the assignee: a stored person is named whether or not they are disabled or still read the project (they were checked when the value was set; decision 21). An id with no row prints "Someone". The tool descriptions gain one sentence each where the behaviour shows: `get_project_schema` "… and the project's fields."; `list_projects` "Archived projects are left out."; `search_issues` "Archived projects are searched only when named.". Field values are not settable here (decision 28): no input schema changes.

Edge cases this task pins: no fields (no `Fields:` line), a field with no options, a retired option on an issue, a long label (`oneLine`), an archived project named in `search_issues`, a write refused on an archived project with its code.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `mcp-security.e2e-spec.ts` and `mcp-eras.e2e-spec.ts` unchanged.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/mcp/**`, `apps/api/src/projects/project.service.ts`, `apps/api/src/issues/issue.service.ts`, the three e2e files. Suggested message: `feat(api): fields and custom values over MCP; archived projects left out of lists`.

---

### Task 14: The changes list of a project's settings

**Files:**
- Create: `apps/api/test/project-changes.e2e-spec.ts`
- Modify: `apps/api/src/projects/project-settings.service.ts` (`changes`), `apps/api/src/projects/projects.controller.ts`

**Interfaces:**
- Consumes: `readableProject`, `CONFIG_ACTIONS`, `configChangePageSchema`, `httpsImage`.
- Produces: `changes(access, key, cursor?: string): Promise<ConfigChangePage>`; route `GET /projects/:key/changes?cursor=` (`cursor` optional, 1 to 100 characters, a malformed one 400 `invalid_cursor`).

- [ ] **Step 1: Write the failing test**

Cases:

```ts
  it('lists the project\'s configuration changes newest first, with names looked up now', async () => {
    // Anna renames Bug to Defect, retires In QA into Done, switches Customer on; Piotr's refused rename is not listed.
    const page = configChangePageSchema.parse((await as(f.piotr).get('/projects/FLT/changes').expect(200)).body);
    expect(page.items.map((c) => [c.action, c.actor?.name, c.subject, c.movedTo, c.fields, c.enabled])).toEqual([
      ['project_field_changed', 'Anna K.', 'Customer', null, [], true],
      ['status_retired', 'Anna K.', 'In QA', 'Done', [], null],
      ['issue_type_changed', 'Anna K.', 'Defect', null, ['name'], null],
      ['project_created', 'Anna K.', null, null, [], null],
    ]);
    expect(page.nextCursor).toBeNull();
  });
  it('pages 30 at a time with a cursor', …); // 31 renames: first page 30 and a cursor, second page the rest
  it('shows no refusal and no member change', …);
  it('answers a hidden project like a missing one, and refuses a malformed cursor', …); // 404 identical; 400 invalid_cursor for 'abc' and for a cursor that is not base64url of one id. A well-formed cursor of another project's entry is not refused: it is a bare audit id, and the query stays filtered by this project, so it leaks nothing.
  it('reads visibility changes with from and to', …);
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-changes`
Expected: FAIL: the route answers 404.

- [ ] **Step 3: Implement**

```ts
  async changes(access: Access, key: string, cursor?: string): Promise<ConfigChangePage> {
    const after = cursor === undefined ? undefined : decodeChangesCursor(cursor); // base64url of [id], id a bigint as text; anything else 400 invalid_cursor
    const project = await readableProject(this.db, access, key);
    const rows = await this.db
      .selectFrom('audit_log as a')
      .leftJoin('user as actor', 'actor.id', 'a.actor_id')
      .select(['a.id', 'a.occurred_at', 'a.action', 'a.details', 'actor.id as actor_id', 'actor.name as actor_name', 'actor.image as actor_image'])
      .where('a.target_type', '=', 'project')
      .where('a.target_id', '=', project.id)
      .where('a.outcome', '=', 'success')
      .where(sql<SqlBool>`a.action = any(${[...CONFIG_ACTIONS]}::text[])`)
      .$if(after !== undefined, (q) => q.where(sql<SqlBool>`a.id < ${after}::bigint`))
      .orderBy('a.id', 'desc')
      .limit(CHANGES_PAGE + 1)
      .execute();
    const page = rows.slice(0, CHANGES_PAGE);
    // Names now (decision 27), in three lookups for the page: statuses and types by id (retired ones too), fields by id.
    const ids = (k: string) => page.flatMap((row) => { const v = (row.details as Record<string, unknown>)[k]; return typeof v === 'string' ? [v] : []; });
    const statusIds = [...ids('statusId'), ...page.filter((r) => r.action === 'status_retired').flatMap((r) => { const v = (r.details as { movedTo?: unknown }).movedTo; return typeof v === 'string' ? [v] : []; })];
    const typeIds = [...ids('typeId'), ...page.filter((r) => r.action === 'issue_type_retired').flatMap((r) => { const v = (r.details as { movedTo?: unknown }).movedTo; return typeof v === 'string' ? [v] : []; })];
    const [statuses, types, fields] = await Promise.all([
      namesOf(this.db, 'status', statusIds),
      namesOf(this.db, 'issue_type', typeIds),
      namesOf(this.db, 'custom_field', ids('fieldId')),
    ]);
    return {
      items: page.map((row) => toChange(row, { statuses, types, fields })),
      nextCursor: rows.length > CHANGES_PAGE ? encodeChangesCursor(page.at(-1)?.id ?? '') : null,
    };
  }
```

with `CHANGES_PAGE = 30`, `namesOf(db, table, ids)` answering a `Map<id, name>` through `id = any($ids::uuid[])` (an empty list matches nothing, M6 decision 15), and `toChange` mapping: `subject` from `statusId`/`typeId`/`fieldId`, `movedTo` from the action's own table, `fields` from `details.fields` or `[]`, `from`/`to` from visibility entries or null, `enabled` from field entries or null, `actor` a `PersonRef` with `httpsImage`. The cursor codec reuses the shape of `IssueService`'s (`z.tuple([z.string().regex(/^[1-9][0-9]{0,18}$/)])`). Route `@Get(':key/changes')` with a `z.strictObject({ cursor: z.string().min(1).max(100).optional() })` query.

Edge cases this task pins: names looked up now (a renamed type shows its new name), a retired status still named, a subject that does not exist any more reads null, refusals and member entries left out, 30 a page, a malformed cursor, a hidden project.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass.

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/projects/**`, `apps/api/test/project-changes.e2e-spec.ts`. Suggested message: `feat(api): the changes list of a project's settings`.

---

### Task 15: The sweep: leaks, refusals, races

**Files:**
- Create: `apps/api/test/configuration-leaks.e2e-spec.ts`
- Modify: `apps/api/test/access-races.e2e-spec.ts` (two races added)

**Interfaces:**
- Consumes: everything above.
- Produces: no source change unless a case fails; a failing case is fixed in the task that owns the code, named in the report.

- [ ] **Step 1: Write the tests**

`configuration-leaks.e2e-spec.ts`: a private project SEC (Anna), Tom an organisation Member without a binding, Piotr a Viewer of SEC.
- `answers exactly like a missing key` over every new route (`GET settings`, `PATCH /projects/:key`, `archive`, `unarchive`, types (four), statuses (four), workflow, fields switch, changes), each with a valid body for SEC and for NOPE: identical status and body, nothing recorded.
- `refuses a Viewer 403 on every settings command and records each refusal once, with its action`.
- `answers a status, type or field id of another project like a missing one` (404 codes of decision 30).
- `lets no token reach a settings route` (a token's bearer header on `/api/v1/projects/FLT/settings` answers 401 `unauthenticated` as every REST route does for a token: REST is session only).
- `keeps an archived project readable and every write refused` across REST issue commands, settings and MCP (one each).

`access-races.e2e-spec.ts`:
- `retires a status while a move into it waits, and the move is refused` (hold the project `FOR UPDATE` by hand, start the transition, retire inside the held transaction by hand, commit: `transition_not_allowed`).
- `runs a status retire and an issue create of the same project one after the other, and the issue lands in an active status` (both through the API at once; whichever commits first, the issue's status is active afterwards).
- `answers 422 taken, never 500, to two creates of one field name at once` (two `POST /fields { name: 'Customer' }` in `Promise.all`: one 201, one 422 `{ name: 'taken' }`; run it five times, since the race is not forced).

- [ ] **Step 2: Run them**

Run: `pnpm --filter @wilco/api test:e2e configuration-leaks access-races`
Expected: PASS if Tasks 4 to 14 hold; a failure is a defect in its task.

- [ ] **Step 3: Checkpoint**

Files: the two test files (and any fix, with its task named). Suggested message: `test(api): leaks, refusals and races of project configuration`.

---

## Web group (Tasks 16 to 26)

Runs in the worktree `wilco-m7-web` on `feat/m7-web`, after Task 1's mockups and Task 3's contracts; the parts in `issues/` wait for wave C as "Groups" says. Only `apps/web/**`, `scripts/ui-boundaries.test.mjs`, `scripts/tokens.test.mjs`, `e2e/styleguide/**`. Specs fake the network with `fakeServer` (`api/testing.ts`) and sign in through a stubbed `SessionClient` (`ANNA` Owner, `PIOTR` Member), as milestone 6's web tasks do. The settings fixtures live in `settings/testing.ts`: `FLEET_SETTINGS: ProjectSettings` (the software template's types and statuses with ids, every transition from any status, `inUse` with To do and Task, `fields` with Customer (select, one retired option), Due (date), Reviewer (user), Needs design (checkbox), all switched off), `customer`, `due`, `reviewer`, `needsDesign`, and `settingsAs(role)`.

**Depth.** The pure functions are given whole with their specs (`workflow-draft.ts`, `change-sentence.ts`, `issues/custom-value.ts`), and the store's request code; components are written by the implementer from the interfaces, the spec names (each spec asserts what its title says), the mockup frames and the edge cases, as milestone 6's web tasks were.

**As built in Tasks 16 to 18 (read before Tasks 19 to 26; the listings below are left as planned, these lines win where they differ).** (1) `ui/atoms/switch.ts` is `app-switch`, a component around a native `button role="switch"` (the selector rule wants element selectors, and a component keeps its look out of the global styles): `checked`, `busy`, `disabled` (aria-disabled, still focusable), `labelledBy` (an id), `toggled`; inside `app-form-field` the label names it and the hint describes it. (2) `app-swatch-group` is generic: `options: SwatchOption<T>[]` (`{ value, label }`), `value`, `glyph: 'status' | 'type' | null`, `disabled`, `chosen`; `colourOptions(colours?)` makes the palette options with `STATUS_LOOK_NAMES`. (3) `app-reorder-list` drags with the browser's own drag from the handle (no `@angular/cdk/drag-drop`: about 1.6 kB of rxjs schedulers would join the initial bundle), has an `ng-template[appReorderRowEnd]` for what follows the Move buttons and `editing` (a row's id whose Move buttons give way to an in-place editor). (4) No `settings.routes.ts` and no `loadChildren` (it costs about 6 kB of the initial bundle, measured): the sections are inline `children` of `projects/:key/settings` in `app.routes.ts`, each `loadComponent`, and a section with a draft is guarded by `canDeactivate: [leaveDraft]`, which calls the section's own `canLeave()` (`askToLeave(dialog, dirty)` in `settings/unsaved.ts`); `HasDraft` is `{ dirty(); canLeave() }`. The initial bundle has about 0.3 kB left under the 396 kB warning: each later section's child route line costs about 0.1 kB. (5) `openRemoveDialog(dialog, data): Promise<void>` keeps the dialog open while the removal runs: `data.remove(choice)` answers null (done or already said) or the sentence to show under the choice; `inUse` and `targets` are functions, read again after a refusal. (6) Shared refusal words are in `settings/refusals.ts` (`CONFLICT`, `refusalText`). (7) `appButton` gained `unavailable` (aria-disabled, focusable) and `describedBy`; `app-form-field` gained `counter` and `readonly`; `ConfirmRequest` gained `cancel`; `app-chip` gained `tone="quiet"`. (8) The settings nav lists only the sections built so far; each section task adds its line in `settings-page.ts` and its child route.

**As built in Tasks 19 to 21 (read before Tasks 22 to 26; these lines win where the listings differ).** (1) Initial bundle: zod left `main` (the session client loads `@wilco/contracts/access` with `import()` beside its request, the status page is lazy), 395.80 kB to 358.32 kB, about 37 kB under the 396 kB warning; `scripts/initial-bundle.mjs` now also fails when zod (`$ZodType`) is in `main`. (2) The mockups win over this plan's Task 19 wording: the category changes from the row's More menu ("Make Done a to-do status"), not a select; the colour is the status glyph as a button (`settings/status-colour.ts`, a non-modal panel through CDK's connected overlay) offering only the category's swatches; one `app-reorder-list` per category (`framed` false) under its heading in one card, a move stays in its category and the whole order is sent; the resolutions editor (`app-resolutions-editor`: `name`, `value`, `busy`, `error`, `save`, `cancelled`) is fields with Move up, Move down and Remove, "Add a resolution", Save and Cancel, shown in the row's new `ng-template[appReorderRowBelow]` (across the content and the buttons' column); the chips and "Edit resolutions" or "No resolutions. Add resolutions" sit there too. (3) `app-disclosure` gained a `toggleText` slot (words with a glyph in the toggle) and `described` (the summary describes the toggle while closed): the transition list's closed targets are heard with their sources and warning that way, not through `heading`. (4) `app-status-flow` gained `arrows`; `app-switch` gained `describedBy`; `appCheckbox` gained `unavailable`; `appButton` gained the public `--button-width` (square icon buttons); `app-icon` gained `arrow-right`, `fields` and the size 36; a read-only `input[appInput]` has the canvas fill and the hairline ring (settings-general frame 02; the secret text area keeps its look). (5) Every section holds every control while any command of it runs (deviation 12 of Tasks 16 to 18), the fields section included, though settings-fields frame 03 keeps other rows usable. (6) The nav lists General, Issue types, Statuses, Workflow and Fields; Changes adds its line with Task 23. The fields empty state links "Create fields" to `/settings/fields`, which Task 22 builds.

### Task 16: Switch, Reorderable list, Colour swatch group

**Files:**
- Create: `apps/web/src/app/ui/atoms/switch.ts` (+ `.spec.ts`), `apps/web/src/app/ui/molecules/reorder-list.ts` (+ `.spec.ts`), `apps/web/src/app/ui/molecules/swatch-group.ts` (+ `.spec.ts`), `apps/web/src/app/styleguide/settings-controls.ts`
- Modify: `apps/web/src/app/ui/atoms/status-glyph.ts` (`STATUS_LOOK_NAMES`), the styleguide page (a "Settings controls" section), `e2e/styleguide/styleguide.spec.ts` and `keyboard-and-narrow.spec.ts` (the new stops), `scripts/tokens.test.mjs` (contrast pairs of the switch, if any new)

**Frames:** `settings-controls-*` (Switch: off, on, focus, disabled with reason, busy; Reorderable list row: idle, hover, handle focused, dragging, Move up/Move down, first and last rows; Colour swatch group: the eight swatches, chosen, focus, disabled); `settings-types-*` frame 4 and `settings-statuses-*` frame 8 (the reorder motion).

**Interfaces:**
- Consumes: design system 5.5 rows Switch, Reorderable list, Colour swatch group; `announcePolitely`; `@angular/cdk/drag-drop` (`CdkDropList`, `CdkDrag`, `CdkDragHandle`, `moveItemInArray`); `StatusGlyph`; `appButton`; the reorder motion of design system 4.2; `settings-controls-*` frames.
- Produces:

```ts
// ui/atoms/status-glyph.ts
export const STATUS_LOOK_NAMES: Readonly<Record<StatusColour, string>>; // decision 37, $localize'd

// ui/atoms/switch.ts: a toggle whose label names the setting, never the state. One-way: it shows `checked` and asks for the other state through `toggled`; it never changes its own state, so a refused save leaves it showing what is stored (decision 31: never optimistic).
@Directive({ selector: 'button[appSwitch]', host: { role: 'switch', type: 'button', '[attr.aria-checked]': 'checked()', '(click)': 'ask()', class: 'wl-switch' } })
export class Switch {
  readonly checked = input(false);
  readonly busy = input(false); // aria-busy and aria-disabled, clicks swallowed as the button atom does, focus kept
  readonly toggled = output<boolean>(); // the state asked for
}

// ui/molecules/reorder-list.ts: rows the page renders through a template; drag by the handle or Move up / Move down; every move announced once the answer is in
export interface ReorderRowContext<T> { $implicit: T; index: number; first: boolean; last: boolean }
@Directive({ selector: 'ng-template[appReorderRow]' })
export class ReorderRowTemplate<T> {
  readonly of = input.required<readonly T[]>({ alias: 'appReorderRowOf' }); // only types the context
  static ngTemplateContextGuard<T>(_dir: ReorderRowTemplate<T>, ctx: unknown): ctx is ReorderRowContext<T> { return true; }
}
@Component({ selector: 'app-reorder-list' })
export class ReorderList<T> {
  readonly items = input.required<readonly T[]>();         // the stored order
  readonly label = input.required<string>();               // the list's name ("Issue types")
  readonly nameOf = input.required<(item: T) => string>(); // for "Move Bug up", "Bug moved to position 2"
  readonly idOf = input.required<(item: T) => string>();   // view-transition-name: row-<id>
  readonly disabled = input(false);                        // read-only: no handle, no buttons
  readonly busy = input(false);                            // a move is with the server: controls stay in place with aria-disabled, clicks ignored, focus kept
  readonly moved = output<{ from: number; to: number }>();
}

// ui/molecules/swatch-group.ts: a radio group over palette tokens, each a glyph and its words. One-way as the switch: the checked radio always follows `value`.
@Component({ selector: 'app-swatch-group' })
export class SwatchGroup {
  readonly legend = input.required<string>();
  readonly value = input.required<StatusColour>();
  readonly colours = input<readonly StatusColour[]>(STATUS_COLOURS); // a status offers only its category's (decision 14)
  readonly disabled = input(false);
  readonly chosen = output<StatusColour>();
}
```

**Pending order (decision 31's one display exception).** A move shows at once and is settled by the answer: on Move up/down or a drop the list sets a local `pending` order inside `document.startViewTransition` (when available and motion is allowed), so the row slides once; the rows render `pending ?? items`. The page sends the command and sets `busy` while it runs. When `busy` goes back to false the list settles: if `items` now equals `pending`, it clears `pending` with no visual change and announces "Bug moved to position 2"; otherwise (refused, conflict, failed) it clears `pending` inside a view transition, so the row slides back, and announces "Bug was not moved." Nothing is announced at the emit. Focus stays on the button that was pressed; when that button disappears (the row reached the first or last position, so it has no Move up or Move down), focus goes to the row's other Move button. The drag handle is pointer-only (`tabindex="-1"`, `aria-hidden="true"`): Move up and Move down are the keyboard path, and they are always visible (not only on hover or focus), so touch and low-vision users see them at 390 px.

- [ ] **Step 1: Write the failing specs**

- `switch.spec.ts`: `is a switch named by its label, with aria-checked`, `asks for the other state on click, Space and Enter, and does not change itself`, `keeps its state, its focus and swallows clicks while busy`, `shows its focus ring`.
- `reorder-list.spec.ts`: `renders each item through the row template with its index`, `moves an item up and down with its buttons and emits from and to`, `has no Move up on the first row and no Move down on the last`, `shows the pending order at once and announces "Bug moved to position 2" only once the answer has the same order`, `slides back and announces "Bug was not moved." when the answer keeps the old order`, `keeps the controls in place with aria-disabled while busy and ignores their clicks`, `keeps focus on the pressed button after a move`, `moves focus to the row's other Move button when the pressed one is gone (first or last position)`, `drops a drag with from and to` (calls the `cdkDropListDropped` handler directly; jsdom has no pointer drag), `keeps the drag handle out of the tab order and hidden from assistive technology`, `skips the view transition under reduced motion` (`document.startViewTransition` not called when `matchMedia('(prefers-reduced-motion: reduce)')` matches), `shows no handle and no buttons when disabled`.
- `swatch-group.spec.ts`: `is one radio group named by its legend`, `names every colour by its glyph and words`, `offers only the colours it is given`, `moves and chooses with the arrow keys`, `draws the chosen one checked and ringed`, `keeps the old colour checked when a choice is not taken up` (`value` unchanged after `chosen`), `is read-only when disabled`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/ui/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To 5.5 and `settings-controls-*`. The switch is `button[appSwitch]` on the `appButton` geometry with a track and thumb drawn in CSS from tokens (`--select-dot` on, `--strip-track` off, as the checkbox), its label outside (`<label>` cannot label a button: the page names it with `aria-labelledby` or wraps it in `app-form-field`; the spec shows both). The reorder list renders `ul` with `cdkDropList` (`cdkDropListLockAxis="y"`) and `li` with `cdkDrag`, the handle is a pointer-only `span` (`cdkDragHandle`, icon, `aria-hidden`) plus "Move Bug up" / "Move Bug down" `appButton="ghost" size="sm"` buttons, always visible; each row has `view-transition-name: row-<id>` (design system 4.2 "reorder"); the pending order, the settling, the announcements and focus as "Pending order" above. Added and removed rows use design system 4.2's enter and exit motion, instant under reduced motion. The swatch group is a `fieldset` with a `legend`, native radios styled as swatches (the radio pattern of `app-radio-tiles`), each with `app-status-glyph` and `STATUS_LOOK_NAMES[token]`; on `change` it emits `chosen` and puts every radio's `checked` back to `value()` (a native radio checks itself; the group must not). Add every state to the styleguide; the styleguide e2e scans an open drag state and each part with axe in both themes and walks their stops.

Edge cases this task pins: one item (no buttons), two items, a 50-character name wrapping in a row at 390 px, a move while a previous move's answer is pending (controls `aria-disabled` through `busy`, focus kept), reduced motion, forced colours (the switch keeps an outline, the chosen swatch a border), the eight swatches at 390 px wrapping in two rows.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && node scripts/ui-boundaries.test.mjs && pnpm --filter @wilco/web build && pnpm --filter @wilco/e2e exec playwright test --project styleguide && pnpm --filter @wilco/e2e typecheck && pnpm run format:check`
Expected: all pass, no budget warning; state the initial bundle before and after (the parts are not imported by an eager page: unchanged).

Browser check: `/styleguide` on `ng serve`, light and dark, 1280 and 390, side by side with `settings-controls-*.png`; the keyboard alone through each part (Space on the switch, Move up/down then focus stays, arrows in the swatches); VoiceOver names the styleguide's switch "Customer required, switch, off"; reduced motion on: the move is instant.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/ui/**`, `apps/web/src/app/styleguide/**`, `e2e/styleguide/**`, `scripts/tokens.test.mjs`. Suggested message: `feat(web): switch, reorderable list and colour swatch group`.

---

### Task 17a: The settings store, nav, save bar and leave guard

Task 17 is two sessions: 17a builds the store and the three small organisms every section uses, 17b the page, the routes and General on them.

**Files:**
- Create: `apps/web/src/app/settings/settings.store.ts` (+ `.spec.ts`), `settings-nav.ts` (+ `.spec.ts`), `unsaved.ts` (+ `.spec.ts`), `testing.ts`, `apps/web/src/app/ui/molecules/save-bar.ts` (+ `.spec.ts`)
- Modify: `scripts/ui-boundaries.test.mjs` (`settings` in `FEATURES`), the styleguide (the save bar in "Settings controls", through `styleguide/settings-controls.ts`; the nav is feature-local and is not in the styleguide, decision 32)

**Frames:** `settings-controls-*` (Save bar: dirty, busy, saved; Settings nav: current, hover, focus, at 390); `settings-general-*` frames 3, 4, 5 (the save bar in place), 14 (the nav at 390).

**Interfaces (17a produces the store, nav, save bar and guard; 17b the routes):**
- Consumes: `ApiClient`, `trackPending`, `projectSettingsSchema`, `PROJECT_KEY`, `ConfirmDialog`, `appButton`, `appLink`, `announcePolitely`.
- Produces:

```ts
// settings/settings.store.ts
export type SettingsOutcome =
  | { ok: true }
  | { ok: false; reason: 'conflict' | 'gone' | 'forbidden' | 'failed' }
  | { ok: false; reason: 'refused'; code: string }                         // a rule: last_status_in_category, status_in_use, project_archived, …
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> };
@Injectable()
export class SettingsStore {
  readonly state: Signal<'loading' | 'ready' | 'failed' | 'missing'>;
  readonly settings: Signal<ProjectSettings | null>;
  readonly project: Signal<ProjectDetail | null>;
  readonly editable: Signal<boolean>;            // role Admin and not archived (decision 36)
  readonly busy: Signal<ReadonlySet<string>>;    // 'general', 'type:<id>', 'status:<id>', 'workflow', 'field:<id>', 'add-type', …
  load(key: string): Promise<void>;
  // One settings command with the version shown; the answer replaces the settings (decision 25). Never optimistic.
  send(busyKey: string, method: 'post' | 'patch' | 'put', path: string, body: object): Promise<SettingsOutcome>;
}

// settings/settings-nav.ts
@Component({ selector: 'app-settings-nav' })
export class SettingsNav { readonly items = input.required<readonly { label: string; link: string[] }[]>(); readonly label = input.required<string>(); }

// ui/molecules/save-bar.ts: shown while dirty, and after a save until the next edit (saved). After a save it stays in place with Save aria-disabled and "Saved" beside it, so focus stays on Save and the confirmation is seen; Discard is hidden then.
@Component({ selector: 'app-save-bar' })
export class SaveBar { readonly dirty = input.required<boolean>(); readonly busy = input(false); readonly saved = input(false); readonly save = output<void>(); readonly discard = output<void>(); }

// settings/unsaved.ts
export interface HasDraft { dirty(): boolean }
export const unsavedChanges: CanDeactivateFn<HasDraft>; // asks "Leave without saving?" through ConfirmDialog when dirty
export function warnBeforeUnload(dirty: Signal<boolean>): void; // adds and removes a beforeunload listener with DestroyRef

// settings/settings.routes.ts: children of /projects/:key/settings
export const SETTINGS_ROUTES: Routes; // '' General, 'types', 'statuses', 'workflow', 'fields', 'changes' (loadComponent each), canDeactivate [unsavedChanges] on General and Workflow
```

The store's `send`:

```ts
  send(busyKey: string, method: 'post' | 'patch' | 'put', path: string, body: object): Promise<SettingsOutcome> {
    const shown = this.answer();
    if (this.status() !== 'ready' || !shown || this.running().has(busyKey)) return Promise.resolve({ ok: false, reason: 'failed' });
    const key = this.key;
    this.mark(busyKey, true);
    return trackPending(this.tasks, async () => {
      try {
        const answer = await this.api[method](`/projects/${encodeURIComponent(key)}${path}`, { ...body, version: shown.project.configVersion }, projectSettingsSchema);
        if (key !== this.key) return { ok: false, reason: 'failed' };
        if (answer.ok) {
          this.run++; // a load still on its way is older than this answer
          this.answer.set(answer.data);
          return { ok: true };
        }
        const { status, error } = answer;
        if (status === 422 && error.code === 'validation_failed') return { ok: false, reason: 'invalid', fields: error.fields ?? {} };
        if (status === 409 && error.code === 'version_conflict') return this.reloaded('conflict');
        if (status === 409) return this.reloaded('refused', error.code);
        if (status === 403) return this.reloaded('forbidden');
        if (status === 404 && error.code === 'project_not_found') {
          this.status.set('missing');
          return { ok: false, reason: 'gone' };
        }
        if (status === 404) return this.reloaded('gone'); // a status, type or field that is gone
        return { ok: false, reason: 'failed' };
      } finally {
        this.mark(busyKey, false);
      }
    });
  }
```

(`reloaded(reason, code?)` awaits `load(this.key)` and answers the outcome; `mark` is `MembersStore.mark`'s twin.)

- [ ] **Step 1: Write the failing specs**

- `settings.store.spec.ts`: `loads the settings`, `answers missing without a request for a key that cannot exist`, `answers missing for a 404`, `sends the version shown and replaces the settings with the answer`, `reads the settings again after a version conflict and answers conflict`, `answers refused with the code for a rule and reads again`, `answers invalid with the fields for a 422 without reading again`, `keeps a key busy while its command runs and refuses a second one`, `drops a late load after a command's answer`, `is editable only for a project Admin of a project that is not archived`.
- `settings-nav.spec.ts`: `is a nav named by its label`, `marks the current section with aria-current="page"`, `becomes a list above the content at 390 px` (class from the split breakpoint, asserted by class).
- `save-bar.spec.ts`: `appears when dirty, as a region named "Unsaved changes"`, `saves and discards`, `shows Save busy`, `stays after a save with Save aria-disabled, focus kept on Save, and "Saved" said inline, politely`, `goes when neither dirty nor saved`.
- `unsaved.spec.ts`: `lets a clean page go`, `asks before leaving a dirty page and stays on No`, `warns the browser before unload while dirty`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/settings/**'`
Expected: FAIL (no files).

- [ ] **Step 3: Implement**

The store to the listing above and `MembersStore`'s patterns (`run` counter, `mark`, `trackPending`, no toasts, no router); `load(key)` answers `missing` without a request when the key fails `PROJECT_KEY`. The nav is a `nav` with `aria-label` and links with `routerLinkActive` setting `aria-current="page"` (`ariaCurrentWhenActive="page"`), a list above the content below the split breakpoint. The save bar is a `role="region"` named "Unsaved changes", sticky at the bottom of the form column, Save (`appButton="ink"`, `busy`) and Discard (`line`), "Saved" as the inline confirmation of design system 4.2 (a new element per save, said politely), kept after a save as its Interfaces comment says; it enters and leaves with design system 4.2's motion, instant under reduced motion. The guard asks "Leave without saving?" / "Your changes to these settings are not saved." / "Leave" (danger) through `ConfirmDialog`. `testing.ts` holds the fixtures named at the start of the web group.

Edge cases this task pins: a second command on a busy key; a late load after a command's answer; a key that cannot exist; the guard on a clean and a dirty page; the save bar's Saved said once per save; the nav at 390 px.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && node scripts/ui-boundaries.test.mjs && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, no budget warning; the initial bundle unchanged.

Browser check: `/styleguide` "Settings controls": the save bar against `settings-controls-*.png`, light and dark, 1280 and 390, keyboard only (the nav is seen in Task 17b's check).

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/settings/**`, `apps/web/src/app/ui/molecules/save-bar.*`, `apps/web/src/app/styleguide/**`, `scripts/ui-boundaries.test.mjs`. Suggested message: `feat(web): settings store, nav, save bar and leave guard`.

---

### Task 17b: The settings shell, its routes, General and the Settings link

**Files:**
- Create: `apps/web/src/app/settings/settings-page.ts`, `.html` (+ `.spec.ts`), `general-section.ts`, `.html` (+ `.spec.ts`), `settings.routes.ts`
- Modify: `apps/web/src/app/app.routes.ts` (+ `app.config.spec.ts`), `apps/web/src/styles/tokens.css` and `scripts/tokens.test.mjs` only if the nav column needs a new width token; gated on wave C ("Groups"), as a last step after the merge of `main`: `apps/web/src/app/issues/issue-list-page.html` (+ `.spec.ts`) (the "Settings" link)

**Frames:** `settings-general-*` frames 1 to 14 (the shell, General idle, dirty, saving, saved, validation, conflict, the visibility confirm, the danger zone, the archive confirm, archived, read-only, loading/failed/missing, 390).

**Interfaces:**
- Consumes: Task 17a's store, nav, save bar and guard; `PageHeader`, `PageState`, `Split`, `ProjectTile`, `FormField`, `appInput`, `RadioTiles`, `ConfirmDialog`, `ToastService`.
- Produces: `SettingsPage` (provides `SettingsStore`), `GeneralSection` (`HasDraft`), `SETTINGS_ROUTES` (as in 17a's Interfaces), the route `/projects/:key/settings` (lazy, `signedIn`, title `FLT settings – wilco`).

- [ ] **Step 1: Write the failing specs**

- `settings-page.spec.ts`: `shows the project in the header and the nav`, `shows loading, failed with Try again, and missing states`, `shows the archived banner with Unarchive for an Admin, without it for a Member`, `shows "Only project Admins can change these settings." to a Member`, `unarchives through the store and says so` (done toast "Fleet is no longer archived.").
- `general-section.spec.ts`: `fills the form from the settings`, `shows the key read-only with "Keys cannot change yet."`, `shows the save bar once something changes and hides it on Discard`, `sends only what changed, with the version`, `says Saved after a save`, `shows the server's field errors under their fields and focuses the first`, `keeps the draft and says so when somebody else saved first`, `after a conflict sends only the fields the person edited, never an untouched visibility or description from before the reload`, `reseeds untouched fields from every answer`, `asks before making the project private, with who loses access`, `asks before making the project visible to the organisation`, `disables Archive while there are unsaved changes, with its reason`, `archives after its confirm, in the danger tone`, `is read-only for a Member and for an archived project`, `counts the description's characters as "38 of 200"`.
- `app.config.spec.ts`: `/projects/:key/settings` lazy and guarded, with its children.
- `issue-list-page.spec.ts` (gated on wave C): `links to the project's settings for everyone who reads the project`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/{settings,issues}/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `settings-general-*`. `SettingsPage` provides `SettingsStore`, reads `:key` with `input()` (component input binding), loads on change, renders `app-page-header` (tile, name, "Settings"), the archived banner (`role="status"` sentence and, for an Admin, Unarchive through `send('unarchive', 'post', '/unarchive', {})`; it enters with design system 4.2's motion), then the page's own two-column grid as Task 1 settles it (decision 32 and General frames 1 and 14): `app-settings-nav` in the first column, first in the DOM, and `app-split` in the second with the `router-outlet` as `[main]` and the "What settings change" note as `[aside]`; below the split breakpoint the grid becomes one column, so the nav sits above the content and the note below it. The nav column's width is a token (an existing one, or a new one in `tokens.css` with its line in `scripts/tokens.test.mjs`). Title resolver: `FLT settings – wilco`. Sections inject `SettingsStore` from the shell. General keeps a draft (`name`, `description`, `visibility`) in signals and a `touched` set of the fields the person edited; on every new settings (an answer or a reload) each untouched field is reseeded from them, touched ones are kept; `dirty` is "a touched field differs from the settings shown"; Save sends `send('general', 'patch', '', changes)` with only the touched fields that differ (never an untouched one, so a reload after a conflict cannot carry an old visibility back); a change of `visibility` asks first in both directions (decision 16's dialog words, default tone), and after a successful save `touched` is cleared. Archive is disabled while the draft is dirty, with "Save or discard your changes first."; archiving asks in the danger tone and sends `send('archive', 'post', '/archive', {})`. Outcomes: `conflict` keeps the touched fields, reseeds the rest, and shows the conflict sentence (decision 31) through the page's toast; `invalid` maps `fields.name` (`too_small` "Enter a name.", `too_big` "At most 100 characters."), `fields.description` (`too_big` "At most 200 characters."); `refused` `project_archived` reloads (the banner shows); `forbidden` reloads (the controls go). After the wave C merge ("Groups"), the issue list header gains `<a appLink [routerLink]="['/projects', key(), 'settings']" i18n>Settings</a>` for everyone who reads the project (beside Members if present; decision 29).

Edge cases this task pins: a 10-character key in the header; a Polish name wrapping; a description of exactly 200; Discard after a conflict; leaving with a draft (route change and reload); a Member's read-only view; an archived project; the shell at 390 (nav above, save bar full width); a late load after a save; focus after Save (stays on Save, which the save bar keeps in place, aria-disabled, beside "Saved"), after Discard (the first field).

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && node scripts/ui-boundaries.test.mjs && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, no budget warning; the initial bundle unchanged (the routes are lazy).

Browser check (after the API group is merged, decision 1): `/projects/FLT/settings` as Anna: rename, Discard, rename and Save ("Saved"), make private (dialog), back, archive and unarchive; a second tab saves first and the first sees the conflict with the draft kept; Piotr's read-only view; light and dark, 1280 and 390, keyboard only; side by side with `settings-general-*.png`; the built app on port 3000 (CSP).

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/settings/**`, `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.config.spec.ts`, `apps/web/src/app/issues/issue-list-page.*`. Suggested message: `feat(web): project settings shell and General`.

---

### Task 18: Issue types section and the remove dialog

**Files:**
- Create: `apps/web/src/app/settings/types-section.ts`, `.html` (+ `.spec.ts`), `remove-dialog.ts` (+ `.spec.ts`)

**Frames:** `settings-types-*` frames 1 (the list), 2 (rename in place and its error), 3 (the add row), 4 (a move and its announcement), 5 (remove with issues), 6 (remove without issues), 7 (the last standard type), 8 (read-only), 9 (390).

**Interfaces:**
- Consumes: `SettingsStore.send`, `ReorderList`, `TypeIcon`, `Chip`, `FormField`, `appInput`, `Select`, `appMenuPanel`/`appMenuItem`, `Dialog` (CDK) with the confirm dialog's look (`dialog.css`), `settings-types-*` frames.
- Produces:

```ts
// settings/remove-dialog.ts: "Remove Bug?" with the move choice when issues use it (decision 7), opened through the CDK Dialog
export type RemoveChoice = { moveTo?: string; resolution?: string };
export interface RemoveDialogData {
  heading: string;                       // "Remove Bug?"
  inUse: boolean;                        // "Issues use Bug. Choose the type they move to." / "No issue uses Bug."
  kind: 'type' | 'status';
  name: string;
  targets: readonly { id: string; name: string; glyph: string; resolutions: readonly string[] }[];
}
export function openRemoveDialog(dialog: Dialog, data: RemoveDialogData): Promise<RemoveChoice | null>; // null: cancelled (as built: Promise<void> with data.remove, see "As built in Tasks 16 to 18")
```

- [ ] **Step 1: Write the failing specs**

- `types-section.spec.ts`: `lists the active types in order with icon, name and level`, `marks the first standard type "Default for new issues"`, `adds a type at the end with name, icon and level`, `says "A type named Bug exists." for a taken name and keeps what was typed`, `renames in the row with Save and Cancel; Escape cancels; focus returns to the row's "More for Bug" button`, `changes the level from the row's menu, and disables it with "Issues use this issue type." while issues use it`, `moves a type up and sends the whole order`, `removes an unused type after its dialog`, `asks where the issues go when the type is in use and sends moveTo`, `disables Remove of the last standard type with its reason`, `is read-only for a Member and for an archived project`, `keeps the row busy while its command runs`.
- `remove-dialog.spec.ts`: `says "No issue uses Bug." and removes without a choice`, `asks for a destination when issues use it and disables Remove until one is chosen`, `asks for a resolution when the chosen status has a list`, `answers null on Cancel and on Escape`, `starts on Cancel` (focus).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/settings/{types-section,remove-dialog}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `settings-types-*`. Paths: add `send('add-type', 'post', '/types', { name, icon, level })`; rename and level `send('type:<id>', 'patch', '/types/<id>', …)`; order `send('types-order', 'put', '/types/order', { ids })`; remove `send('type:<id>', 'post', '/types/<id>/retire', choice)`. `inUse` comes from `settings.inUse.types`. Outcome words: `invalid` `name: taken` "A type named <name> exists."; `refused` `last_standard_type` "A project keeps at least one standard issue type.", `type_in_use` "Issues use Bug, so its level cannot change. To change it, add a type of the level you want and remove Bug, moving its issues there.", `too_many` "A project has at most 100 issue types."; the remove dialog offers only targets of the same level (decision 7); `invalid` `moveTo` (the dialog was answered with a type that went meanwhile) "That type is gone. Choose another."; `conflict` as decision 31.

Edge cases this task pins: one type; a 50-character name; three types named alike in different case (refused); a type removed by somebody else meanwhile (`gone` reloads); a reorder answered after a newer load; 390 px rows; keyboard: every row control reachable, the dialog's select and Remove.

- [ ] **Step 4: Run the tests**

Run: as Task 17 Step 4.

Browser check: `/projects/FLT/settings/types`: add Story, rename it, move it up with the keyboard and with the mouse, remove Bug with issues into Task, remove an unused type, the last standard type's disabled Remove; light and dark, 1280 and 390; side by side with `settings-types-*.png`; reduced motion on and off; the built app.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/settings/**`. Suggested message: `feat(web): issue types in project settings`.

---

### Task 19: Statuses section and resolutions

**Files:**
- Create: `apps/web/src/app/settings/statuses-section.ts`, `.html` (+ `.spec.ts`), `resolutions-editor.ts` (+ `.spec.ts`)

**Frames:** `settings-statuses-*` frames 1 (grouped list, the default line), 2 (the swatch group open), 3 (the category select, and disabled with its reason), 4 (resolutions of a done status and their editor), 5 (the add row), 6 (remove with issues, with the resolution select), 7 (last in its category), 8 (reorder motion), 9 (read-only), 10 (390).

**Interfaces:**
- Consumes: Task 18's dialog, `ReorderList`, `SwatchGroup`, `StatusGlyph`, `Select`, `Chip`, `FormField`, `settings-statuses-*` frames.
- Produces:

```ts
// settings/resolutions-editor.ts: a done status's list (decision 10)
@Component({ selector: 'app-resolutions-editor' })
export class ResolutionsEditor {
  readonly value = input.required<readonly string[]>();
  readonly disabled = input(false);
  readonly save = output<readonly string[]>(); // the whole list
}
```

- [ ] **Step 1: Write the failing specs**

- `statuses-section.spec.ts`: `groups the statuses under To do, In progress and Done in their order`, `says "New issues start in To do."`, `adds a status with name, category and colour`, `changes a colour through the swatch group`, `changes the category, and disables it while issues use the status with its reason`, `removes a status with issues after choosing where they go and, for Closed, which resolution`, `disables Remove of the last status of a category with its reason`, `moves a status and sends the whole order`, `renames in the row, says "A status named In QA exists." for a taken name, and returns focus to the row's More button`, `offers only the colours of the status's category`, `is read-only for a Member`.
- `resolutions-editor.spec.ts`: `lists the resolutions as chips`, `adds, renames, removes and moves one, and saves the whole list`, `says "Each resolution once." for two in any case`, `allows at most 20` (Add disabled with its reason), `is read-only when disabled`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/settings/{statuses-section,resolutions-editor}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `settings-statuses-*`. Paths: `/statuses`, `/statuses/<id>`, `/statuses/order`, `/statuses/<id>/retire`. The category groups are headings over one `app-reorder-list` per category, or one list with category labels (as Task 1 draws); the order sent is always the whole active order. The swatch group offers only `STATUS_COLOURS_BY_CATEGORY[category]` (decision 14), the add row's too; a category change sends no colour (the server takes the new category's first). After a rename's Save or Cancel, focus goes back to the row's "More for <name>" button (Task 18 the same). Outcome words: `refused` `status_in_use` (decision 9's sentence), `last_status_in_category` (decision 8's), `too_many` "A project has at most 100 statuses.", `invalid` `name: taken` "A status named <name> exists.", `resolutions: taken` "Each resolution once.", `resolutions: invalid_value` "Only done statuses take resolutions.".

Edge cases this task pins: a status with a 50-character name; Closed's three resolutions and a fourth; a status leaving done (its resolutions gone after the answer); the swatch group at 390 px; the remove dialog with a target that has resolutions; a category change refused because an issue arrived meanwhile (`refused` → reload → the select is disabled now).

- [ ] **Step 4: Run the tests**

Run: as Task 17 Step 4.

Browser check: `/projects/FLT/settings/statuses`: add Blocked, recolour it, move it, rename In QA, edit Closed's resolutions, remove Ready for QA with issues into In QA; the reorder motion and its reduced-motion form; light and dark, 1280 and 390; side by side with `settings-statuses-*.png`; the built app.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/settings/**`. Suggested message: `feat(web): statuses and resolutions in project settings`.

---

### Task 20: Workflow section

**Files:**
- Create: `apps/web/src/app/settings/workflow-draft.ts` (+ `.spec.ts`), `transition-list.ts` (+ `.spec.ts`), `workflow-section.ts`, `.html` (+ `.spec.ts`)

**Frames:** `settings-workflow-*` frames 1 (the Transition list per target), 2 (one target narrowed), 3 (the unreachable warning), 4 (save bar, Allow every move and its confirm), 5 (the status flow summary), 6 (read-only), 7 (390).

**Interfaces:**
- Consumes: `Disclosure`, `Checkbox`, `StatusGlyph`, `StatusFlow`, `SaveBar`, `unsavedChanges`, `settings-workflow-*` frames.
- Produces: `workflow-draft.ts` (whole, below); `app-transition-list` (`statuses`, `draft = model<WorkflowDraft>()`, `disabled`); `WorkflowSection` (`HasDraft`).

```ts
// settings/workflow-draft.ts
import type { Status, Transition, WorkflowTarget } from '@wilco/contracts';

// Per target status: from any status, or from these (decision 11).
export type Sources = 'any' | ReadonlySet<string>;
export type WorkflowDraft = ReadonlyMap<string, Sources>;

// The stored rows as a draft: a target with a `from null` row is 'any' (explicit rows beside it, which only data from before milestone 7 can have, are dropped: 'any' already allows them); otherwise its explicit sources; a target with no row, none.
export function draftOf(statuses: readonly Pick<Status, 'id'>[], transitions: readonly Transition[]): WorkflowDraft {
  const draft = new Map<string, Sources>();
  for (const status of statuses) {
    const rows = transitions.filter((t) => t.toStatusId === status.id);
    draft.set(status.id, rows.some((t) => t.fromStatusId === null) ? 'any' : new Set(rows.flatMap((t) => (t.fromStatusId === null ? [] : [t.fromStatusId]))));
  }
  return draft;
}

// The body's targets, in the statuses' order, every status once.
export function targetsOf(statuses: readonly Pick<Status, 'id'>[], draft: WorkflowDraft): WorkflowTarget[] {
  return statuses.map((status) => {
    const sources = draft.get(status.id) ?? new Set<string>();
    return { toStatusId: status.id, from: sources === 'any' ? 'any' : statuses.filter((s) => sources.has(s.id) && s.id !== status.id).map((s) => s.id) };
  });
}

export function sameDraft(a: WorkflowDraft, b: WorkflowDraft): boolean {
  if (a.size !== b.size) return false;
  for (const [id, sources] of a) {
    const other = b.get(id);
    if (other === undefined) return false;
    if (sources === 'any' || other === 'any') {
      if (sources !== other) return false;
      continue;
    }
    if (sources.size !== other.size || [...sources].some((s) => !other.has(s))) return false;
  }
  return true;
}

// The statuses nothing moves into (the screen warns, decision 11).
export function unreachable(draft: WorkflowDraft): string[] {
  return [...draft].flatMap(([id, sources]) => (sources !== 'any' && sources.size === 0 ? [id] : []));
}

// "Allow every move".
export function everyMove(statuses: readonly Pick<Status, 'id'>[]): WorkflowDraft {
  return new Map(statuses.map((s) => [s.id, 'any' as const]));
}

// One target's sources changed: 'any' toggled, or one source checked or unchecked (never itself).
export function withSources(draft: WorkflowDraft, target: string, sources: Sources): WorkflowDraft {
  const next = new Map(draft);
  next.set(target, sources === 'any' ? 'any' : new Set([...sources].filter((s) => s !== target)));
  return next;
}

// After a reload (a conflict, or any answer while the draft is dirty): the targets the person changed against `base` (the stored workflow the draft was made from) keep their sources, minus statuses that are gone; every other target, and every new status, takes `theirs` (the reloaded stored workflow). So Save never undoes another Admin's change to a target the person did not touch (decision 31).
export function rebase(statuses: readonly Pick<Status, 'id'>[], base: WorkflowDraft, mine: WorkflowDraft, theirs: WorkflowDraft): WorkflowDraft {
  const live = new Set(statuses.map((s) => s.id));
  const next = new Map<string, Sources>();
  for (const status of statuses) {
    const own = mine.get(status.id);
    const was = base.get(status.id);
    const changed = own !== undefined && was !== undefined && !sameDraft(new Map([[status.id, own]]), new Map([[status.id, was]]));
    if (changed) next.set(status.id, own === 'any' ? 'any' : new Set([...own].filter((s) => live.has(s) && s !== status.id)));
    else next.set(status.id, theirs.get(status.id) ?? 'any');
  }
  return next;
}
```

`workflow-draft.spec.ts` (whole):

```ts
import { describe, expect, it } from 'vitest';
import { draftOf, everyMove, rebase, sameDraft, targetsOf, unreachable, withSources } from './workflow-draft';

const [A, B, C] = ['a0000000-0000-7000-8000-000000000001', 'b0000000-0000-7000-8000-000000000002', 'c0000000-0000-7000-8000-000000000003'];
const statuses = [{ id: A }, { id: B }, { id: C }];
const row = (from: string | null, to: string) => ({ id: `${from}>${to}`, name: to, fromStatusId: from, toStatusId: to });

describe('the workflow draft', () => {
  it('reads from-any rows as any, explicit rows as sets, and no row as none', () => {
    const draft = draftOf(statuses, [row(null, A), row(A, B), row(C, B)]);
    expect(draft.get(A)).toBe('any');
    expect([...(draft.get(B) as Set<string>)]).toEqual([A, C]);
    expect([...(draft.get(C) as Set<string>)]).toEqual([]);
  });
  it('drops explicit rows beside a from-any row', () => {
    expect(draftOf(statuses, [row(null, B), row(A, B)]).get(B)).toBe('any');
  });
  it('makes one target per status in order, never from itself', () => {
    const draft = withSources(everyMove(statuses), B, new Set([B, C, A]));
    expect(targetsOf(statuses, draft)).toEqual([
      { toStatusId: A, from: 'any' },
      { toStatusId: B, from: [A, C] },
      { toStatusId: C, from: 'any' },
    ]);
  });
  it('finds the statuses nothing moves into', () => {
    expect(unreachable(withSources(everyMove(statuses), C, new Set()))).toEqual([C]);
  });
  it('rebases: keeps the targets the person changed, takes the rest from the reload, drops gone sources', () => {
    const base = everyMove(statuses);
    const mine = withSources(base, B, new Set([A, C]));
    const theirs = withSources(everyMove(statuses), C, new Set([A]));
    const next = rebase([{ id: A }, { id: B }], base, mine, theirs);
    expect(next.get(A)).toBe('any');
    expect([...(next.get(B) as Set<string>)]).toEqual([A]); // C is gone
    expect(next.has(C)).toBe(false);
    expect(rebase(statuses, base, mine, theirs).get(C)).toEqual(new Set([A])); // their narrowing of C kept
  });
  it('compares drafts by their sources', () => {
    expect(sameDraft(everyMove(statuses), everyMove(statuses))).toBe(true);
    expect(sameDraft(everyMove(statuses), withSources(everyMove(statuses), A, new Set([B])))).toBe(false);
    expect(sameDraft(withSources(everyMove(statuses), A, new Set([B, C])), withSources(everyMove(statuses), A, new Set([C, B])))).toBe(true);
  });
});
```

- [ ] **Step 1: Write the failing specs**

`workflow-draft.spec.ts` above; `transition-list.spec.ts`: `is one fieldset per status named "Can reach In QA from"`, `checks Any status and hides the sources`, `unchecks Any status and shows every other status checked`, `checks and unchecks a source`, `never offers a status as its own source`, `summarises a closed disclosure ("From any status", "From In progress, Code review")`, `warns "Nothing moves into Ready for QA."`, `is read-only as lists of text when disabled`; `workflow-section.spec.ts`: `starts from the stored workflow`, `shows the save bar once changed and sends every target once`, `restores every move after its confirm`, `keeps the targets the person changed after a conflict and takes every other target from the reload`, `asks before leaving with changes`, `is read-only for a Member`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/settings/{workflow-draft,transition-list,workflow-section}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `settings-workflow-*`. Unchecking "Any status" starts from every other status checked (the same moves as before, now explicit), so a person narrows by unchecking. Save sends `send('workflow', 'put', '/workflow', { targets: targetsOf(statuses, draft) })`. The `app-status-flow` summary sits above the list. A closed disclosure's accessible name includes its summary and its warning ("Can reach Ready for QA from: nothing. Nothing moves into Ready for QA."), so a screen reader hears them without opening it: `Disclosure`'s single `heading` string is built from the three parts.

Edge cases this task pins: a project with one status per category (three fieldsets); a target narrowed to nothing (the warning); every target any (the summary "From any status" everywhere); a status added by somebody else meanwhile (conflict, reload, `rebase`: the new status takes its stored sources, removed ones dropped, the targets the person changed kept, every other target as reloaded); a target another Admin narrowed while this person edited a different one (kept narrowed after the rebase); 390 px. The section keeps `base` (the draft of the settings it was last seeded from) beside the draft, and on every new settings while dirty sets `draft = rebase(statuses, base, draft, draftOf(new))` and `base = draftOf(new)`; while clean it reseeds both.

- [ ] **Step 4: Run the tests**

Run: as Task 17 Step 4.

Browser check: `/projects/FLT/settings/workflow`: narrow In QA to Ready for QA, save, check on an issue that the status menu no longer offers In QA from To do; make Ready for QA unreachable (warning); Allow every move; light and dark, 1280 and 390, keyboard only; side by side with `settings-workflow-*.png`; the built app.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/settings/**`. Suggested message: `feat(web): the workflow editor, per target status`.

---

### Task 21: Project fields section

**Files:**
- Create: `apps/web/src/app/settings/fields-section.ts`, `.html` (+ `.spec.ts`)

**Frames:** `settings-fields-*` frames 1 (every field with its switches and types), 2 (switched off), 3 (empty, both variants), 4 (busy row), 5 (read-only), 6 (390).

**Interfaces:**
- Consumes: `Switch`, `RadioTiles` or radios, `Checkbox`, `TypeIcon`, `EmptyState`, `SessionStore.can('defineFields', 'Organisation')`, `settings-fields-*` frames.
- Produces: `FieldsSection`.

- [ ] **Step 1: Write the failing specs**

`fields-section.spec.ts`: `lists every organisation field with its type in words`, `switches a field on for every type and sends it`, `chooses types with checkboxes and sends typeIds`, `makes a field required with its switch`, `offers no Required for a checkbox field and says why`, `says "Off. Values on issues are kept." for a field switched off`, `shows the empty state with "Create fields" for an Owner or Admin and without it for a project Admin who is an organisation Member`, `keeps the row busy while its command runs`, `is read-only for a Member`, `names every control after its field ("Show Customer in Fleet", "Customer required", the "Show for" group and each type checkbox)`, `leaves a switch showing the stored state when the server refuses the change`, `describes Required as "Asked when someone clears it. Existing issues are not blocked."`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/settings/fields-section.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `settings-fields-*`. Each change sends the field's whole switch: `send('field:<id>', 'put', '/fields/<id>', { enabled, required, typeIds })`. Choosing "Chosen types" with none checked keeps the last saved switch and shows "Choose at least one type." (nothing sent). Switches are bound one way (`[checked]` from the settings, `(toggled)` sends), so a refused or failed command leaves them showing what is stored. Every control is named after its field through `aria-labelledby` on the row's name plus its own words: "Show Customer in Fleet", "Customer required", the "Show Customer for" radio group and "Show Customer for Bug" checkboxes (WCAG 2.4.6, 4.1.2). The Required switch carries the description "Asked when someone clears it. Existing issues are not blocked." (decision 22). Type words: "Text", "Number", "Date", "Checkbox", "Select", "Multi-select", "Person".

Edge cases this task pins: a 60-character field name; a field with all types chosen (sent as the list, not null: the person chose them); a type removed meanwhile (`invalid` `typeIds: unknown` → reload); 390 px.

- [ ] **Step 4: Run the tests**

Run: as Task 17 Step 4.

Browser check: `/projects/FLT/settings/fields` with the fields of the custom fields flow; on, chosen types, required, off; light and dark, 1280 and 390; side by side with `settings-fields-*.png`; the built app.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/settings/**`. Suggested message: `feat(web): fields in project settings`.

---

### Task 22: The organisation's fields page

**Files:**
- Create: `apps/web/src/app/settings/fields.store.ts` (+ `.spec.ts`), `org-fields-page.ts`, `.html` (+ `.spec.ts`), `field-form.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/app.routes.ts` (+ `app.config.spec.ts`), `apps/web/src/app/shell/user-menu.*` (+ spec) ("Custom fields" for Owners and Admins)

**Frames:** `settings-org-fields-*` frames 1 (the list for an Owner), 2 (the create form with the options editor), 3 (the edit form with a retired option), 4 (the retire confirm), 5 (Retired fields), 6 (empty), 7 (Member view), 8 (errors), 9 (390).

**Interfaces:**
- Consumes: `customFieldListSchema`, `customFieldSchema`, `createFieldSchema`/`changeFieldSchema` shapes, `ReorderList`, `SwatchGroup` (in the option row for an option's colour, never in a menu), `Disclosure`, `ConfirmDialog`, `FormField`, `Select`, `Chip`, `SessionStore.can('defineFields', 'Organisation')`, `settings-org-fields-*` frames.
- Produces:

```ts
export type FieldOutcome = { ok: true } | { ok: false; reason: 'conflict' | 'forbidden' | 'gone' | 'failed' } | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> };
@Injectable()
export class FieldsStore {
  readonly state: Signal<'loading' | 'ready' | 'failed'>;
  readonly fields: Signal<readonly CustomField[]>;
  load(): Promise<void>;
  create(body: CreateField): Promise<FieldOutcome>;
  change(id: string, body: Omit<ChangeField, 'version'>): Promise<FieldOutcome>; // the version of the field shown
  retire(id: string): Promise<FieldOutcome>;
  restore(id: string): Promise<FieldOutcome>;
}
// field-form.ts: create (name, type, options) and edit (name, options; the type as text with "The type cannot change after the field is created.")
@Component({ selector: 'app-field-form' })
export class FieldForm { readonly field = input<CustomField | null>(null); readonly busy = input(false); readonly errors = input<Readonly<Record<string, string>>>({}); readonly submit = output<CreateField | Omit<ChangeField, 'version'>>(); readonly cancel = output<void>(); }
// route: /settings/fields (lazy, signedIn), title "Custom fields – wilco"
```

- [ ] **Step 1: Write the failing specs**

- `fields.store.spec.ts`: `loads the fields`, `creates and puts the answer in order`, `sends the field's version and replaces it with the answer`, `reads again after a conflict`, `answers invalid with the fields`.
- `field-form.spec.ts`: `offers the seven types in words`, `shows the options editor only for select types`, `adds, renames, recolours, moves and retires options, keeping their ids`, `never removes a stored option` (an option with an id has Retire, not Remove; a new one without id has Remove), `shows a retired option struck through with "Retired" and Restore`, `says "Each option once." and "A field named Customer exists."`, `shows the type as text when editing, with its note`.
- `org-fields-page.spec.ts`: `lists active fields with their type and options`, `creates a field`, `edits a field`, `retires after its confirm and lists it under Retired fields`, `restores`, `shows the empty state with Create field`, `is read-only for a Member`, `shows loading and failed states`.
- `user-menu.spec.ts`: `links to Custom fields for an Owner or Admin only`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/{settings,shell}/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `settings-org-fields-*`. The store mirrors `SettingsStore` (one busy key per field, never optimistic). The create form opens in place above the list (a card), the edit form in place of the row. The options editor uses `app-reorder-list` with a row template (label field, the colour as a compact `app-swatch-group` inside the row, Retire/Restore or Remove). (As built: the options editor draws Move up and Move down in each row and no drag grip, as the settings-org-fields frames draw it, so it does not use `app-reorder-list`; the move names and sentences come from `settings/row-moves.ts`, which the resolutions editor shares.) The colour is never a radio group inside a CDK menu: `cdkMenu` carries `role="menu"`, and radios inside it give the arrow keys two meanings and fail axe's `aria-required-children`. "Create field" is the screen's one accent action.

Edge cases this task pins: 50 options (Add disabled, "At most 50 options, retired ones included."); a 60-character name; a retired field restored when its name is taken meanwhile (`invalid` `name: taken`); a Member's view; 390 px.

- [ ] **Step 4: Run the tests**

Run: as Task 17 Step 4.

Browser check: `/settings/fields` as Anna: create Customer with three options, rename one, retire one, retire and restore the field; as Piotr read-only; light and dark, 1280 and 390, keyboard only; side by side with `settings-org-fields-*.png`; the built app.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/settings/**`, `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.config.spec.ts`, `apps/web/src/app/shell/user-menu.*`. Suggested message: `feat(web): the organisation's fields`.

---

### Task 23: The changes section

**Files:**
- Create: `apps/web/src/app/settings/change-sentence.ts` (+ `.spec.ts`), `changes-section.ts`, `.html` (+ `.spec.ts`)

**Frames:** `settings-changes-*` frames 1 (the list and Show earlier changes), 2 (empty, loading, failed), 3 (390).

**Interfaces:**
- Consumes: `configChangePageSchema`, `Face`, `DatePipe` (`EEE d MMM, HH:mm`, as the activity; `EEE d MMM y, HH:mm` for an entry outside the current year), `settings-changes-*` frames.
- Produces: `changeSentence` (whole, below), `ChangesSection` (loads `GET /projects/:key/changes` itself through `ApiClient` in a small section store or in `SettingsStore.changes(cursor)`: the latter, one store per page).

```ts
// settings/change-sentence.ts: what one entry says after the actor's name (decision 27). Names are the ones the list was read with.
import type { ConfigChange } from '@wilco/contracts';

const PARTS: Readonly<Record<string, string>> = {
  name: $localize`name`,
  description: $localize`description`,
  icon: $localize`icon`,
  level: $localize`level`,
  color: $localize`colour`,
  category: $localize`category`,
  resolutions: $localize`resolutions`,
};
// "name and colour", "category, colour, and resolutions": a list in the page's language (the mockups report's ruling C1-I16; as built, the locale is the third parameter).
const parts = (fields: readonly string[], locale: string) =>
  new Intl.ListFormat(locale, { type: 'conjunction' }).format(fields.map((field) => PARTS[field] ?? field));
// The subject with its kind, or a whole phrase when it no longer exists (never "the status one that no longer exists").
const theType = (change: ConfigChange) =>
  change.subject === null ? $localize`an issue type that no longer exists` : $localize`the issue type ${change.subject}:name:`;
const theStatus = (change: ConfigChange) =>
  change.subject === null ? $localize`a status that no longer exists` : $localize`the status ${change.subject}:name:`;
const theField = (change: ConfigChange) =>
  change.subject === null ? $localize`a field that no longer exists` : $localize`the field ${change.subject}:name:`;

export function changeSentence(change: ConfigChange, projectName: string, locale: string): string {
  switch (change.action) {
    case 'project_created':
      return $localize`created ${projectName}:project:`;
    case 'project_updated':
      return $localize`changed the project's ${parts(change.fields, locale)}:parts:`;
    case 'project_visibility_changed':
      return change.to === 'private' ? $localize`made ${projectName}:project: private` : $localize`made ${projectName}:project: visible to everyone in the organisation`;
    case 'project_archived':
      return $localize`archived ${projectName}:project:`;
    case 'project_unarchived':
      return $localize`unarchived ${projectName}:project:`;
    case 'issue_type_added':
      return $localize`added ${theType(change)}:type:`;
    case 'issue_type_changed':
      return $localize`changed the ${parts(change.fields, locale)}:parts: of ${theType(change)}:type:`;
    case 'issue_type_retired':
      return change.movedTo === null
        ? $localize`removed ${theType(change)}:type:`
        : $localize`removed ${theType(change)}:type: and moved its issues to ${change.movedTo}:target:`;
    case 'issue_types_reordered':
      return $localize`reordered the issue types`;
    case 'status_added':
      return $localize`added ${theStatus(change)}:status:`;
    case 'status_changed':
      return $localize`changed the ${parts(change.fields, locale)}:parts: of ${theStatus(change)}:status:`;
    case 'status_retired':
      return change.movedTo === null
        ? $localize`removed ${theStatus(change)}:status:`
        : $localize`removed ${theStatus(change)}:status: and moved its issues to ${change.movedTo}:target:`;
    case 'statuses_reordered':
      return $localize`reordered the statuses`;
    case 'workflow_changed':
      return $localize`changed the workflow`;
    case 'project_field_changed':
      return change.enabled ? $localize`showed ${theField(change)}:field:` : $localize`hid ${theField(change)}:field:`;
  }
}
```

(`project_field_changed` entries that changed only `required` or the types read "showed the field Customer" again: the details do not say which part changed; `ponytail:` add the changed parts to its details when a person finds the sentence too vague.)

- [ ] **Step 1: Write the failing specs**

`change-sentence.spec.ts`: one case per action, with `subject` null once ("removed a status that no longer exists"), `fields` with two parts ("changed the name and colour of the status Blocked", ruling C1-I16); `changes-section.spec.ts`: `lists entries newest first with face, sentence and time`, `adds the year to the time of an entry outside the current year`, `shows earlier changes without a number and appends them`, `shows a new project's list with its creation entry alone` (there is no empty list: `project_created` targets the project and is listed), `shows loading and failed with Try again`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/settings/{change-sentence,changes-section}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `settings-changes-*`. `SettingsStore.changes(cursor?)` answers `ConfigChangePage | null` (null on failure), under `trackPending`. The section reloads its first page after any command the store answered `ok` (a signal of the settings' `configVersion`).

Edge cases this task pins: 30 entries then Show earlier changes; an actor deleted from the list (`actor` null: "Somebody"); a long subject name; 390 px.

- [ ] **Step 4: Run the tests**

Run: as Task 17 Step 4.

Browser check: after Tasks 17 to 21's checks, `/projects/FLT/settings/changes` shows them all; light and dark, 1280 and 390; side by side with `settings-changes-*.png`.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/settings/**`. Suggested message: `feat(web): the changes list of project settings`.

---

### Task 24: Archived projects outside settings

**Files:**
- Modify: `apps/web/src/app/projects/project-list.*`, `project-list-page.*` (+ specs) (the "Archived" disclosure), `apps/web/src/app/shell/project-switcher.*` (+ spec) (archived left out); gated on wave C ("Groups"), after the merge of `main`: `apps/web/src/app/issues/issue-list-page.*`, `issue-page.*` and wave C's container or `project-role.ts` (+ specs) (the banner; quick-add and edit controls hidden when archived). The `projects/` and `shell/` half runs and is checkpointed first; the `issues/` half is a second checkpoint.

**Frames:** `settings-issue-fields-*` frames 7 (the archived banner on the issue page and the issue list) and 8 (the project list's Archived disclosure, closed and open), and 9 (390) for both.

**Interfaces:**
- Consumes: `ProjectListItem.archivedAt`, `ProjectDetail.archivedAt`, `Disclosure`, `settings-issue-fields-*` frames 7 and 8.
- Produces: a shared feature-local banner in each of `issues/` and `projects/` is not needed: the banner is one sentence and one link, written in each page with the same classes (`ponytail:` a `ui/` "notice" molecule when a third page needs it).

- [ ] **Step 1: Write the failing specs**

- `project-list-page.spec.ts`: `lists archived projects after the others under a closed "Archived" disclosure`, `shows no Archived disclosure when none is archived`.
- `project-switcher.spec.ts`: `leaves archived projects out`.
- `issue-list-page.spec.ts`: `shows "Fleet is archived. It is read-only." and no quick-add for an archived project`, `links "Unarchive in settings" to the settings for an Admin`.
- `issue-page.spec.ts` (or wave C's container spec): `shows the archived banner and no edit controls on an issue of an archived project`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/{projects,shell,issues}/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To frames 7 and 8. On the issue pages (after the wave C merge) "archived" makes `canUpdate`/`canMove`/`mayAdd` false in the one place wave C computes them from the project's role, which also reads `archivedAt`, so the rail and the header render read-only. The banner's action is a link labelled "Unarchive in settings" to `/projects/:key/settings` (General), where the command lives.

Edge cases this task pins: every project archived (the main list's empty state shows, then the disclosure); an archived project opened by URL from the switcher's history; 390 px.

- [ ] **Step 4: Run the tests**

Run: as Task 17 Step 4.

Browser check: archive Harbour; the project list, switcher, issue list and an issue page of HRB; light and dark, 1280 and 390; side by side with frames 7 and 8.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/{projects,shell,issues}/**`. Suggested message: `feat(web): archived projects read-only and set apart`.

---

### Task 25: Custom fields in the Details rail (after wave C)

Gated on wave C as "Groups" says: starts after the controller has merged `main` (with wave C) into `feat/m7-web`.

**Files:**
- Create: `apps/web/src/app/issues/custom-value.ts` (+ `.spec.ts`), `custom-field-property.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/issues/details-rail.*` (+ spec) (the fields after Labels, before Created), `activity-list.*` (+ spec) (wording of custom changes), the issue editor or store (wave C's `IssueEditor.pick` already sends any `Omit<UpdateIssue, 'version'>`: `customValues` goes through it unchanged)

**Frames:** `settings-issue-fields-*` frames 1 (every type with a value), 2 (every type empty, a required one marked), 3 (the select picker, a retired value), 4 (date, number, text, checkbox editing), 5 (the refused save), 6 (read-only), 9 (390).

**Interfaces:**
- Consumes: `ProjectDetail.fields`, `Issue.customValues`, `HistoryChange.fieldName`, wave C's `Select` with `look="property"` and its option template, `PersonLabel`, `Chip`, `Switch`, `appInput`, `IssueStore.people` (assignable people: the user field offers the same), `settings-issue-fields-*` frames 1 to 6.
- Produces: `custom-value.ts` (whole, below); `app-custom-field-property` (`field`, `value`, `people`, `canEdit`, `error`; output `changed(CustomValue | null)`).

```ts
// issues/custom-value.ts
import type { CustomValue, ProjectField } from '@wilco/contracts';

// The fields this issue shows (decision 24): switched on, for its type, in the organisation's order.
export function fieldsFor(fields: readonly ProjectField[], typeId: string): ProjectField[] {
  return fields.filter((field) => field.typeIds === null || field.typeIds.includes(typeId));
}

// A value in words for the rail's trigger and the activity; null when empty. A retired option keeps its label and says so.
export function valueWords(field: ProjectField, value: CustomValue | null | undefined, personName: (id: string) => string | null): string | null {
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return null;
  const option = (id: string) => {
    const found = field.options.find((o) => o.id === id);
    if (!found) return $localize`Unknown option`;
    return found.retired ? $localize`${found.label}:label: (retired)` : found.label;
  };
  switch (field.type) {
    case 'select':
      return typeof value === 'string' ? option(value) : null;
    case 'multi_select':
      return Array.isArray(value) ? value.map(option).join(', ') : null;
    case 'checkbox':
      return value === true ? $localize`Yes` : $localize`No`;
    case 'user':
      return typeof value === 'string' ? (personName(value) ?? $localize`Someone`) : null;
    case 'date':
      return typeof value === 'string' ? value : null; // the rail formats it with DatePipe 'd MMM y'
    default:
      return String(value);
  }
}

// A number as typed: digits, an optional minus, a decimal point or comma; a comma before exactly three digits is a thousands separator ("1,000") and refused, never read as 1. Hex and exponents are refused too.
const NUMBER = /^-?\d+(?:\.\d+|,(?!\d{3}$)\d+)?$/;

// What a text or number input becomes: null for empty, a number for a number field (anything else refused as 'invalid').
export function valueFromInput(field: Pick<ProjectField, 'type'>, typed: string): CustomValue | null | 'invalid' {
  const text = typed.trim();
  if (text === '') return null;
  if (field.type === 'number') {
    if (!NUMBER.test(text)) return 'invalid';
    const number = Number(text.replace(',', '.'));
    return Number.isFinite(number) ? number : 'invalid';
  }
  return text;
}
```

- [ ] **Step 1: Write the failing specs**

- `custom-value.spec.ts`: `shows a field for every type or for its types only`, `words each type's value and an empty one as null`, `marks a retired option "(retired)"`, `words a checkbox Yes and No`, `reads a number with a comma or a point and refuses text`.
- `custom-field-property.spec.ts`: `names its control after the field and the value ("Customer: Northwind")`, `clears a value with the picker's Clear item, and a text, number or date by emptying it`, `offers active options only, with their colour dots, in a property select`, `sets a date with a native date input in the property look`, `sets a number and text in place: Enter saves, Escape cancels`, `toggles a checkbox field with a switch named by the field`, `picks a person from the project's people`, `marks an empty required field "Required"`, `shows the error under the row after a refused save ("Choose a value for Customer; it is required.")`, `is plain text when it cannot be edited`.
- `details-rail.spec.ts`: `shows the project's fields for the issue's type after Labels`, `sends customValues for one field through changed`.
- `activity-list.spec.ts`: `words a custom field change with the field's name ("set Customer to Northwind", "changed Due from 12 Dec to 19 Dec", "cleared Reviewer")`, `uses "a field" when the field has no name any more`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/*.spec.ts'` (as built: a `**` glob hands the components' `.html` files to the builder, which fails on them)
Expected: FAIL.

- [ ] **Step 3: Implement**

To frames 1 to 6, on wave C's rail rows (28 px; the term column is 112 px when the issue shows custom fields, `--rail-label: 112px`, the mockups report's ruling C1-I18, and 96 px without them). A select and a multi-select use `app-select` `look="property"` (multi-select: the `app-filter-menu` checkbox items, as the filters use, with chips in the trigger); a person uses the assignee picker's options and template; text and number turn into an `input[appInput]` in place on Enter or a click; date is `input[type=date][appInput]`; checkbox is `button[appSwitch]` (one way, named by the field). Every picker of a field that has a value ends with a "Clear" item (select, multi-select, person), and text, number and date clear by emptying the input; a cleared value is sent as `null`. A refused save maps `fields['customValues.<id>']` (as built, the sentences say what to do, the mockups report's ruling C2-I6: `required` "Choose a value for <Field>; it is required." ("Enter a value for …" for a text or number, "Choose a date for …" for a date: the mockup's "Choose a customer" would need the field's name in lower case, which no language rule gives for an invented name), `invalid_value` "Enter a date, like 12 Dec 2026.", "Enter a number, like 6." or "This value does not fit <Field>. Choose another.", `unknown` reloads the issue: the field went). The save goes through the editor's `pick({ customValues: { [id]: value } })`, so ordering, optimistic display and rollback are wave C's.

Edge cases this task pins: no fields (nothing drawn); every type empty; a retired option stored; a person no longer assignable stored (shown, not offered); a 2,000-character text (ellipsized, full text in the name); a field shown for Bug only, on a Task (hidden) and after a type change to Bug (shown); 390 px; read-only.

- [ ] **Step 4: Run the tests**

Run: as Task 17 Step 4, plus `pnpm --filter @wilco/e2e exec playwright test` (the existing flows unchanged).

Browser check: an FLT issue with every field type; set, change, clear each with the keyboard; a required field refused; light and dark, 1280 and 390; side by side with `settings-issue-fields-*.png`; the built app.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/**`. Suggested message: `feat(web): custom fields in the issue's Details rail`.

---

### Task 26: The styleguide and the boundaries

**Files:**
- Modify: `apps/web/src/app/styleguide/settings-controls.ts` (the four `ui/` parts of this milestone in every state of `settings-controls-*`, with invented data), `e2e/styleguide/styleguide.spec.ts`, `keyboard-and-narrow.spec.ts`

- [ ] **Step 1: Add and run**

The styleguide imports `ui/` only (decision 32; `styleguide` is in `FEATURES` and has no allowance): Switch, Reorderable list, Colour swatch group and Save bar, each in every state of Task 1's `settings-controls-*` frames, scanned with axe in both themes, walked by the keyboard spec, checked at 390. The feature-local organisms (Settings nav, Transition list, remove dialog, resolutions editor, field form) are not in the styleguide: their specs, Task 27's axe scans of every settings section and dialog, and the browser checks cover them.

Run: `pnpm --filter @wilco/e2e exec playwright test --project styleguide && pnpm --filter @wilco/e2e typecheck && node scripts/ui-boundaries.test.mjs && pnpm run format:check`
Expected: all pass.

- [ ] **Step 2: Checkpoint**

Files: `apps/web/src/app/styleguide/**`, `e2e/styleguide/**`. Suggested message: `test(web): settings parts in the styleguide`.

---

## Joint tasks (after both groups)

### Task 27: Browser flows with axe, and the browser checks of the web group

**Files:**
- Create: `e2e/flows/project-settings.spec.ts`, `e2e/flows/custom-fields.spec.ts`

- [ ] **Step 1: Write the flows**

Each with a run-unique project key (`F` + clock, as the existing flows) and Anna K. signing in with the development form.

`project-settings.spec.ts`: creates a project from the software template; on its settings renames it (Save, "Saved"); adds the status "Blocked" (in progress, Pink: the swatch group offers only the in-progress colours), moves it up with the keyboard ("Move Blocked up"); narrows In QA to "from Ready for QA" in the workflow and saves; creates an issue, opens it, and finds In QA missing from the status menu; removes Code review with the issue in it after moving the issue there (the dialog: destination In progress); finds the issue in In progress and "moved this from Code review to In progress" in its activity; archives the project (confirm), finds the issue list read-only with the banner, unarchives; axe on every settings section and the dialog, light and dark; at 390 × 844 `scrollWidth <= 390` on every section.

`custom-fields.spec.ts`: on `/settings/fields` creates "Customer" (select: Northwind, Contoso) and "Due" (date); in the project's settings switches both on, Customer shown for Bug alone and required (required is one setting for every type a field is shown for, decision 20); on a Bug sets Customer to Northwind and Due; clears Customer and sees "Choose a value for Customer; it is required." (Task 25 as built); retires the option Northwind on `/settings/fields` and finds "Northwind (retired)" on the issue, not offered in its picker; switches Due off in the project and finds it gone from the rail, then on again with its value back; axe on the fields page and the rail with a picker open, light and dark.

(As built in Task 27: the plan's literal "Customer" and "Due" cannot work on the kept development database, because field definitions belong to the whole organisation, names are unique among active fields and nothing deletes a field: the flow names them after the run ("Customer 3L706") and retires them in a `finally`, as the connect flow revokes its token, so no other flow and no later run meets them; it also opens the rail at 390 px and checks it fits. `project-settings.spec.ts` is four tests, each on its own project made through the API (keys `P`, `Q`, `R`, `S` and the clock), so a failure in one leaves the others' data alone and none needs more than the 60 s timeout: General with the rename, Changes, archiving (the issue list's banner, the project list's Archived disclosure) and unarchiving; issue types, statuses (Blocked in progress, Pink, moved up), Closed's resolutions and Code review removed with its issue moved; the workflow; every section at 390 px with axe. Every settings command is awaited on its answer, since none is optimistic.)

- [ ] **Step 2: Run them**

Run: `pnpm run e2e`
Expected: the existing flows pass unchanged and the two new flows pass.

- [ ] **Step 3: The web group's browser checks**

The controller runs every web task's "Browser check" on the merged tree (the API group is in now), on the dev server and on port 3000, light and dark, 1280 and 390, keyboard only, reduced motion on, side by side with the mockup PNGs, and saves the shots in the ledger folder. Each difference from a mockup is fixed in its task's files or recorded as an app-designed state for the owner.

- [ ] **Step 4: Checkpoint**

Files: `e2e/flows/**`. Suggested message: `test(e2e): project settings and custom fields in the browser, with axe`.

---

### Task 28: README, spec and design system

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`, `docs/design/design-system.md`

- [ ] **Step 1: Write**

- README: the settings and fields screens in the feature list; Known limits: tokens limited to a project that went private are kept and read nothing (decision 16); custom values are not set over MCP yet (decision 28); a required field is enforced when a save clears it, not on create (decision 22); retired statuses and types cannot be restored (decision 6).
- Spec: section 7 `custom_field` `options` instead of `config` (decision 19), `config_version` and `retired_at` in the table list; section 8 the configuration actions of decision 26; section 9 the Admin row ("custom fields" now built), the `defineFields` action; section 10 `get_project_schema` lists fields, archived projects left out of lists; section 11 "Not drawn yet" loses project settings, the address list gains decision 29's addresses; section 17 milestone 7 says "mockups drawn first and built by default (owner, 2026-11-21)"; section 18 the proposals decided by default (one workflow per project, resolutions on done statuses, the rules for changing configuration in use).
- Design system: 5.5 rows Switch, Reorderable list, Colour swatch group built (M7), Save bar built in `ui/molecules`, Settings nav and Transition list built as feature-local organisms in `settings/` (the nav needs the router, which `ui/` may not import) (the Transition list per target status, **amending** its row, decision 11); 5.1 `STATUS_LOOK_NAMES`; 11 row B5 with the mockup files and "built"; the app-designed states left for the owner.

- [ ] **Step 2: Checkpoint**

Files: `README.md`, the spec, the design system. Suggested message: `docs: project configuration in the README, spec and design system`.

---

### Task 29: As built (controller)

The controller appends an "As built" section to this plan: what each task changed against its plan, the defaults of the owner questions as they stand (decisions 6, 16, 21, 22, 28), the mockup choices of Task 1, the bundle sizes, the test counts before and after (contracts, API unit, API e2e, web, Playwright), the merge of the two groups, and what is left for the owner (the app-designed states with their shots). Then the controller sends the owner the before and after screenshots of the settings screens at 1280 and 390, light and dark, one paragraph on the owner questions, and the list of Task 1's open choices as taken (h1 or crumb, the nav at 390 as a list or a select, the nav column's width, decision 37's colour names), since the spec's owner approval of the settings mockup was replaced by decision 2.

## Done for this milestone

- A project Admin changes name, description, visibility, archive, issue types, statuses, resolutions, the workflow and the project's fields on `/projects/<key>/settings`; an Owner or Admin defines fields on `/settings/fields`; the issue page shows and edits the project's fields.
- Every rule of spec 5's "Changing configuration that issues already use" holds and is pinned by an e2e test; the minimums of decision 8 hold.
- Every settings change writes its `audit_log` entry in its transaction, every issue a retire moves has its `issue_event` row under the same request, and the changes list shows them.
- Settings and issue commands never interleave (Task 5, Task 8, Task 15); two Admins from one version: one wins, one is told.
- Every screen matches its `settings-*` mockup in light and dark, at 1280 and 390, with the keyboard alone; axe clean in the flows and the styleguide.
- `pnpm run ci` green on the merged tree; no new dependency; the initial bundle under its budget.

## Not in this milestone

Saved templates (phase 2, spec 16); key changes and aliases (phase 3); restoring a retired status or type (decision 6); custom values over MCP and at create (decisions 21, 28); filtering issues by custom fields across projects (with a GIN index, when filters grow); per-project field order; an organisation-wide audit view (phase 3); WIP limits per status (docs/ideas.md); team conventions as a settings section (docs/ideas.md); restoring a deleted issue into a retired status (the delete milestone decides where it goes).

## As built (2026-11-23)

Where the code departs from this plan or settled what it left open, taken from the reports of groups m7a, m7b and m7c (API), m7w-a to m7w-d (web), `m7-mockups-report.md` and the API integration int1, all in `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/`. The dated "As built in Tasks ..." paragraphs above stay as written and win over the listings; this section summarises them and adds what they do not say. The plan above is not rewritten. Commits: the plan `0b98940`; the mockups `f6e720a` (52 `settings-*` files); API part 1 (Tasks 0, 2 to 5 with their fixes) `a36c3e0`; part 2 (Tasks 6 to 9) `5f150ca`, `1139620`, fix round `344278a`; part 3 (Tasks 10 to 15, fixes inside) `978966f`; the integration on `feat/api-integration`: M4 `6518e9b`, M7 `831ce4e`, part A `f2d23c1`, `4b6b48e`, fixes `26d3ab1`, `eb0cad4`, `0f2bff2`, merged at `90594d3`; web part 1 `cb89e0f`; the bundle remedy `cb5857f`; part 2 `1daee0d`, `dc3a32e`; part 3 `b91f159`, `f8378c2`; part B's API merged into the web branch `21c09bf`; part 4 `d7e6717`; documents `bbb3f8a`. `feat/m7-web` reached `main` by fast-forward.

### Departures and rulings

- The owner's message of 2026-11-21 ("just work until the app has the full flow of backlog, boards, configuration") replaced the mockup-approval gate of Task 1 and Task 29: the `settings-*` mockups were drawn and built with this plan's default answers, and no owner approval of any mockup is recorded. The screenshots and Task 1's choices below are still owed to the owner.
- Migration as built: `0008_project_configuration`, not `0007_project_configuration` as this plan says throughout. Milestone 4's `0007_project_importing` reached the integration first; the rename was made in `831ce4e`. Part A became `0009_order_and_sprints` and part B `0010_board_visits`. int1 added `importing_since` to 0008's update grant on `project`.
- Placement: no `wilco-m7-web` worktree from `feat/m7-api`. The API went through `feat/api-integration` into `main` (`90594d3`); `feat/m7-web` was cut from `main` there, after wave C had merged, so there was no wave C gate merge. Part B's API was merged into the web branch before Tasks 26 to 28.
- Owner decisions 6, 16, 21/28 and 22 were built with their defaults and spec section 18 lists them as open: no restoring a retired status or type (6); no token revoked when a project goes private (16); no custom values at create or over MCP (21, 28); "required" refused only when cleared (22, the narrow reading).
- Task 1 choices taken: crumb plus h1 ("‹ Fleet FLT" over "Settings"); the nav at 390 a list of pills, not a select; `--settings-nav-width: 200px` inside `--page-wide`; decision 37's six colour names kept, `st-todo` "Grey dashed ring" and `st-closed` "Grey cross"; the rail label column 112 px; section headings `h2.h3`; the category moved into More. The drag handle is pointer-only (Task 16), which the mockups report asked to confirm with the owner.
- Task 2 fix round: the insert grant on `custom_field` names its columns; `custom_field_options` refuses non-object elements.
- Task 5: `IssueService.create` decides read and create under the project lock on the locked visibility (a `visibleProjectIds` filter in a locked select keeps its pre-wait snapshot); `getSchema` runs `readableProject` inside its snapshot.
- Task 6: one `lockVisibleProject` helper in `access/visible-projects.ts`; `liveBindings` answers 403 to a caller disabled while waiting; no `stillActive` in `configCommand` (REST is session-only). All path ids are lower-cased in `uuidParam` (`1139620`), so a retire into itself is refused whatever the case.
- Task 7: field switches follow the destination only when issues moved; the activity's `to` is `issuesMoved > 0 ? to : null` (decision 20 over the listing at Task 7).
- Tasks 8 and 9: history is one sorted insert; `nameFree` compares with PostgreSQL `lower()`; a stored mix of null and explicit workflow sources counts as a change.
- Tasks 10 to 15: option ids from one `generate_series`; `typeIds` stored sorted; `checkValue` treats `null`, `''` and `[]` alike and dates in years 0001 to 0099 are accepted; `create_issue` also prints custom values; the cursor codec moved to `src/http/cursor.ts`; the hidden-versus-missing sweep is `configuration-leaks.e2e-spec.ts` over 15 routes.
- Integration with milestone 4 (int1): while a project is importing, 409 `project_importing` answers retiring a status or type, archiving, and changing a status's category or resolutions or a type's level; the import maps onto active rows only and refuses archived projects; the import takes the project lock before the person and the bindings (`26d3ab1`); the role guard refuses DELETE on `custom_field` and `custom_field_project` (`eb0cad4`).
- Web part 1: the remove dialog preselects no destination (frame 05 preselects Task) and treats a gone destination as 422 (frame 08: 404); "New issues get the type Task."; the Settings link is a line button; one `DialogCard` for every confirm, and under 640 px every confirm stacks its actions full width with the action on top; the toast rises above the save bar (`--toast-lift`); a section change inside the page runs no page transition.
- Web part 2: a colour chosen with the arrow keys is sent at once; every control of a section is held while any command runs (frame 13 keeps other rows usable); lists use `Intl.ListFormat`.
- Web part 3: Markdown nesting is bounded (256 block, 64 inline levels), which ended the `markdown-view` flake; `app-banner` is a `ui/` molecule; a comma before exactly three digits is refused in numbers; a half-deleted date is invalid, never a clear; a multi-select's value is sent in option order.
- Web part 4: `.claude` was added to `.prettierignore`, because a local settings file appeared in the repository folder (git-ignored globally); the connect flow waits on the `POST /tokens` answer; the custom fields flow cleans up leftover `Customer`/`Due` fields.
- Initial bundle: 389.23 kB through the API work, 394.51 kB at the web start, 395.80 kB after part 1, 358.90 kB after the remedy `cb5857f` and part 2, 361.03 kB final (warning 396 kB, error 420 kB).

### How it was verified

Each group had an implementer, an engineering reviewer, a second reviewer (security for the API groups, design for the web groups) and a fixer working test-first. API on real PostgreSQL (`wilco_test_m7`, then `wilco_test_int`); the security reviewers probed hidden-equals-missing, CSRF, bearer tokens, cross-project ids and races. Web in Chrome only (Playwright, channel chrome) against the built image with the Content-Security-Policy, light and dark, 1280 and 390 px, reduced motion, keyboard walks and axe-core 4.14.1 on WCAG 2.2 AA tags; writes were answered or aborted in the browser until Task 27's flows, the first to write through the real API.

Final CI (`m7w-d-fix-report.md`): contracts 84, API unit 737 in 27 files, API e2e 1314 in 70 files, web 1497 in 141 files, Playwright 58, token and boundary tests 50. Before: contracts 38, API unit 544, API e2e 817, web about 1120, Playwright 52 before Tasks 26 and 27.

### Not verified

- Safari and Firefox (Chrome only), a screen reader (VoiceOver or NVDA: axe and keyboard walks only), touch input, real Google sign-in (the development sign-in only), two real people against the real API at once (concurrency is pinned by e2e races, not by two browsers), and the MCP smoke checklist with real assistant clients (`docs/release/mcp-smoke.md` still says "not run yet").
- The m7b and m7c engineering reviewers ran no database test; the m7w-a engineering reviewer ran neither Playwright nor the full CI.
- `m7w-c-fix-report.md` left its CI and final-shots sections as placeholders and `shots/m7w-c-final/` is empty; its CI is attested only by m7w-d's baseline run (web 1493 in 141 files). Intermediate commits were not built one by one.
- What Stay leaves behind in the 401 leave dialog; the "Nothing moves into ..." warning on screen; the session client's chunk-failure path; some frames (org fields 06, 09, 10; changes 02; issue fields 14, 16 to 18) checked against captions only; about 60 of 332 mockup crops read.
- Whether `place`'s per-issue recheck records its refusal (int1).
- Seen failing intermittently: about-2 s 500s on `GET /projects/FLT` and in `issues-create` (m7a, m7b), `access-races` once, `placeholder-users` once (int1). The cause, a TCP self-connect on `[::1]:54320`, was found later (`flake-investigation.md`) and fixed by `cf23e10` (test addresses use 127.0.0.1), merged at `a365c34`. `result-summary.spec.ts:44` failed 1 in 10 loaded runs and is left open.

### Carried forward

- Owner: the screenshots of the settings screens at 1280 and 390, light and dark, and Task 1's choices as taken; decisions 6, 16, 21/28, 22; the app-designed states of design-system section 10 "Milestone 7" (40 % drag row, busy switch thumb, held sentences, swatch hover veil), still not drawn; `.claude` in `.prettierignore`.
- API: `PUT /workflow` with 60 statuses all-to-all is 141,866 bytes and hits the 100 kB body limit (413); `PATCH /issues` can set an epic-level type on a standard issue; `config_version` has no guard against going down; table-wide grants (issue UPDATE, project INSERT, organisation DELETE) for a later migration; `__proto__` in `customValues`, trimming before the 2,000 cap, line breaks in names; `get_issue` reads `getSchema` second, so a visibility change between them answers `project_not_found`; switching a field off hides it but history keeps its values.
- Web: toast ids; WCAG 2.5.3 switch names ("Show Customer in Fleet"); activity dates in ISO while the rail says "12 Dec 2026"; draft loss on `/settings/fields`; a person value "Someone" and the checkbox history value need contract changes; rows 56 px at 390 against about 64 in frame 16.
- Development database leftovers: archived project `AWS5O1NE` and retired field `Customer ZZZZZ`.

## Check log

Three checks (engineering, data, UX; reports in `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/m7-plan-check-{eng,data,ux}.md`) were verified against `main` at `feab6b8` and the main tree before this plan was changed.

**Fixed (verified):**
- Blocker, placement: the main tree is on `feat/wave-c` with wave C's uncommitted `issues/` edits (`git worktree list`, the session's status). Tasks 0 to 3 and the API group now run in the worktree `wilco-m7` made from `main`, the web group in `wilco-m7-web`; nothing of M7 touches the main tree (Global Constraints, "Groups").
- Blocker, stale draft after a conflict (data blocker, UX important 2): General sends only touched fields and reseeds the rest; Workflow rebases on the reload (`rebase` in `workflow-draft.ts`, with specs); visibility asks in both directions (decisions 16, 31; Tasks 17b, 20).
- Styleguide boundary: `styleguide` is in `FEATURES` with no allowance and `people-controls.ts` imports only `ui/`; `@angular/router` is denied in `ui/`. Save bar moved to `ui/molecules`; Settings nav and Transition list stay in `settings/` and leave the styleguide (decision 32, Tasks 17a, 26, 28).
- Wave C conflicts: wave C's plan rewrites `issue-page.*`, `issue-list-page.*`, `issue.store.*`; Task 17b's link, Task 24's `issues/` half and Task 25 are gated on wave C, and the controller owns the merge and its conflicts ("Groups").
- Task 8 rank `'zz'`: `fractional-indexing@4.0.0` reads head `z` as a 27-character integer part and throws `invalid order key`; the race case now inserts `generateKeyBetween(top, null)`.
- Retired types in field switches: `retireType` rewrites switches to the destination type or switches the field off (decision 20, Task 7, a Task 11 case).
- Type level: a level change while in use is 409 `type_in_use`, `moveTo` must have the same level (decision 7, Task 7).
- Create retry on an archived project: the archived check runs after the `input.id` repeat branch (Task 5, with a case).
- Field name race: a unique violation on `custom_field_active_name` answers 422 `taken` (Task 10, a Task 15 race case).
- Multi-select with a retired option held: `checkValue` takes the stored value; ids lower-cased before comparing; a key repeated after lower-casing is refused (Task 12, unit and e2e cases).
- Status colour and glyph: `StatusGlyph` draws its shape from the token (verified in `status-glyph.html`); `STATUS_COLOURS_BY_CATEGORY` in Task 3, checked by the service, offered by the screens (decision 14, Tasks 8, 19).
- Web: save bar kept after a save with focus on Save; settings page grid (nav column, then `Split`); `busy` input and pending order with settle, announcement after the answer, focus to the other Move button; one-way Switch and Swatch group; controls named after their field; option colour in the row, not in a CDK menu (`role="menu"`); missing mockup frames added; Settings link for every reader; "Custom fields"; "Unarchive in settings"; Archive disabled while dirty; Move buttons always visible, handle pointer-only; year in old change times; Changes sentences match the data; dark PNGs at 390.
- Minors: `schemaLines` parameter type in Task 3 (verified: `tools.ts` already parses through `getProjectSchemaOutput`); Task 6 controller names and `Patch` import; `as const` tables; the `custom_values` RawBuilder; people names for MCP; `SelectOptionTemplate` (not on `main`) replaced by an explicit context guard; "No changes yet." (never shown: `project_created` targets the project) replaced; `project_archived` defined once; caps of 100 statuses and types (409 `too_many`); retired options count toward 50, documented; audit details gain `statusIds` and `optionIds`; `config_version` and organisation fields documented; Task 14 cursor case retitled; one `UPDATE` in `changeStatus`; the 0007 index comment.

**Not taken, with the reason:**
- Locking the organisation row `FOR NO KEY UPDATE` in field commands (eng and data option): it conflicts with the `FOR SHARE` every settings and member command takes on that row, so defining a field would queue behind all of them; mapping the unique violation gives the same answer with no new lock. Duplicate positions from two creates are harmless (order is position, then id).
- One `version_conflict` definition for issues, settings and fields: the messages name their subject on purpose ("This issue …", "This configuration …", "This field …"); only `project_archived` was a true duplicate.
- `z.toLowerCase()` on the record keys of `customValuesPatchSchema`: a record's key schema checks keys, it does not rewrite them, so the contract cannot lower-case them; the comment now says the service does.
- `required` and type names in `configChangeSchema` (UX minor 4): the mockup sentences now follow the data ("showed the field Customer"); the `ponytail:` note in Task 23 stays.
- Calling fields and options "removed" like types and statuses (UX minor 9): they differ (fields and options can be restored, types and statuses cannot); the organisation fields lead says so instead.
- Added and removed status pairs in `workflow_changed` (data minor): the ids of the targets that changed are enough to find the move in the changes list; the pairs would duplicate the stored workflow.
