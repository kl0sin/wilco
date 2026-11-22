# wilco Milestone 6 (Project access, people and filters) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Projects have roles and can be private: an organisation Owner or Admin administers every project, an organisation Member works in every organisation project and in the private ones they were given a role in, and a project Admin manages its members on `/projects/<key>/members`. Owners and Admins manage people on `/people` (roles, disabling, enabling), and the issue list filters by status, type, assignee, priority, label and text, with the filter state in the URL. No consumer, REST or MCP, ever shows a private project, its issues, its people or a count of them to someone who cannot read it.

**Architecture:** Migration `0006_project_access` adds a check on project roles in the existing `role_binding` and two indexes (members by project, and the issue list's order). `defineAbilityFor` adds one positive rule per project role level an explicit binding reaches, so "the highest role wins" is the union of the rules; `visibleProjectIds` becomes their exact SQL twin, built from the same bindings snapshot, every id list bound as one array; `readersOf` answers who can read given projects for the assignee check, a project's people and `find_users`; `readableProject` is the one lookup every project route starts with. Writes recheck the caller's organisation and project binding `for share` in a fixed lock order, refusals for lack of a role are recorded through one shared `Denied` pattern, and member commands lock the project row and rebuild the caller's ability under the lock. `IssueService.search` becomes the one filtered query for the issue list (rank order) and `search_issues` (updated order). The web gains the people screen, the members screen and the filter bar, built from design-system parts after their Beacon mockups; per-project rights reach the browser as a `role` field on the project, never as project ids in `/me`.

**Tech Stack:** everything from milestones 1 to 5 and the design system's wave A, unchanged. No new dependency.

**Spec:** `docs/superpowers/specs/2026-11-19-wilco-design.md` (sections 5 to 11, 14, 15, 17 including "Milestones" item 6 and "Other screens in phase 1", 18). Design: `docs/design/design-system.md` (sections 4.2, 5, 6.4, 9 and 11 rows B1, B3, B4) and the mockups in `docs/design/beacon/`.

**What this plan rests on:** `.superpowers/research/m6/decisions.md` (binding; its 54 entries are cited as "decision N", and where this plan departs from one, "Decisions made in this plan" says so and why), `.superpowers/research/m6/access-facts.md` (R1: the access model, its CASL spike), `.superpowers/research/m6/people-facts.md` (R2: the people screen) and `.superpowers/research/m6/filters-facts.md` (R3: filters in the URL). Where those three and the decisions disagree, the decisions win. Carried-forward items come from the M3 ledger (`.superpowers/sdd/2026-11-20-wilco-m3-issues-with-history/progress.md`), the M5 fix reports and the wave A ledger (`.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/`). `.superpowers/` is not tracked by git: the controller makes sure the folder is present in the tree the implementer works in.

**Depth of the web tasks.** The API tasks carry complete, compiled listings. The web tasks (10 to 16) carry the interfaces, the pure functions in full (`filters.ts`, `row-actions.ts`, with their specs), the `ApiClient` code, every spec by name and what it asserts, and the flows step by step, as milestone 5's web tasks 15 to 20 did; the components, stores and Playwright files are written by the implementer from those, because the shared controls they build on (milestone 5's web tasks) have not landed and their exact APIs are confirmed only by Task 0 and Task 10.

**Two trees.** Milestone 5's API is complete in the worktree `wilco-m5` (branch `feat/m5-tokens-and-mcp`) and is merged before this milestone starts; the web is on `feat/a-design-system-and-pages`, where the design system's wave A (group G4: project list, sign-in and new project in Beacon, with `openIssueCount` removed from the contract) is being built as this plan is written. Every API listing below is written against `wilco-m5` at `2facde2` with the wave A change to `projects.ts` (no `openIssueCount`) applied; every web interface against `wilco` at `2fcd1e8` plus the design system's steps 10 to 12 contracts. Task 0 reports every difference before Task 1 starts.

Checked for this plan on 2026-11-20 (Node 24.22.3, TypeScript 6.0.3 with the three strict flags, `@casl/ability` 7.1.3, Kysely 0.29.9, `zod` 4.6.7), in an APFS clone of `wilco-m5` outside the repository (`m6-spikes/plan-check/repo` in the session scratchpad), with every API listing of Tasks 1 to 8 applied:

- `tsc --noEmit` over `apps/api` (sources and every e2e file listed whole) reports only the errors the tasks name as flips (`issues-read.e2e-spec.ts` calling the removed `IssueService.list`, the `org()` helper of `visible-projects.e2e-spec.ts` typed with the old `CallerBinding['role']`); `oxlint --type-aware src/ test/` passes with no warning; `prettier --check` passes on `apps/api/src`, `apps/api/test` and `packages/contracts/src` of the clone.
- `vitest run` (API unit): Task 3's `still-active.spec.ts` (8 cases) and its `refusals` case pass; the 288 rows of the ability matrix (Task 2) pass on CASL 7.1.3, token narrowing by intersection included; the seven older `ability.spec.ts` cases Task 2 lists as flips fail as expected (Admin into private projects); `audit-log.service.spec.ts` "lists the keys each action may carry" fails as expected until Task 3 updates it; the full API unit suite then counts 543 tests: 535 pass and 8 fail, exactly those flips.
- `packages/contracts`: `issueListQuery` parses one value as a string and several as an array (the transform `[v].flat()`), refuses `[]`, 21 values, `status[]`, `priority=urgent`, `limit=0`, `limit=abc`, `text` twice and a NUL, lower-cases an upper-case uuid, defaults `limit` to 50 (`z._default` over `z.coerce.number()` in `zod/mini`); `userListItemSchema` takes an item without `email`. The web's `parseFilters`, `filterParams`, `filtersKey`, `hasFilters` (Task 15) and `rowActions` (Task 13), compiled and run there against the contracts: 13 cases pass.
- Found while checking, and fixed in the listings: `readersOf` over an empty set of projects answered every Owner and Admin (the Owner/Admin branch did not require a project in the set), which would have let `find_users` of a token limited to nothing list them; the branch now requires one (Task 2 pins it). The labels query's tie-break between two spellings is `collate "C"`, so it does not depend on the database's collation.

Since then (the plan check, 2026-11-20): every API listing of Tasks 1 to 8 and the inline fragments for existing API spec files (all but two, named at the end) were applied together and run on a scratch PostgreSQL 18, the whole API e2e suite included, in the state after Task 8 (each task's own intermediate run was not repeated); what was run and what was not is in "Checked against the code" at the end of this plan. Still not run, each pinned by a named test or step: every web spec and the Playwright flows (no Angular test run); whether Angular writes query keys in the order of the `queryParams` object (decision 42, verified in Task 15 Step 1). The inline fragments use those files' own helpers as they were at `2facde2`; if Task 0 reports a helper renamed, adapt the fragment, not the assertion. Where a listing and a library disagree, stop and report instead of bending either.

## Global Constraints

- **Commits.** Each task ends with a checkpoint that lists the files and a suggested message. The implementer leaves the tree ready and does not commit; the controller commits on the milestone branch. No `Co-Authored-By` lines and no mention of AI in commit messages. Never push, never merge, never commit on `main`.
- Never hard-wrap prose in any file (README, comments, messages, docs). One paragraph is one line.
- Nothing from a real company goes into the repository: no names, keys, data or branding. Examples use the invented project "Fleet" (FLT), the domains `example.com`, `example.org` and `example.net`, and the invented people Anna K., Piotr, Jan S. and Tom R.
- No `license` field and no `LICENSE` file.
- Node `>=24.15.0`. In this environment start every shell command that runs `node`, `pnpm`, `ng` or `playwright` with `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&`.
- pnpm `12.4.1`. TypeScript `6.0.3` everywhere with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. The API is ESM: relative imports end in `.js`.
- Exact pins, no `^` or `~`. **No new dependency** in any package; no existing version changes. If a task seems to need one, stop and report.
- Every task leaves the tree formatted (`pnpm exec prettier --write` on the files it created or changed) and `pnpm run ci` green.
- **Diffs in this plan** are unified and whitespace-insensitive (`diff -u -w` against `wilco-m5`, or against the web tree named in the task): apply the hunks a task names, then run `prettier --write`, which restores the indentation they leave out. Listings marked "new file" are exact in content.
- The running API connects only as the application role. All times are `timestamptz` from the database clock.
- **One write path**, as in M3 and M5: only `apps/api/src/issues/` writes `issue` and `issue_event`; only `apps/api/src/tokens/` and `MembershipService.disable` write `api_token` (Task 5's revocation goes through `TokenService.revokeLimitedTo`, so `write-path.spec.ts` stays as it is). `role_binding` is written by `MembershipService` (organisation scope), `ProjectService.create` (the creator's binding) and `ProjectMembersService` (project scope) only.
- **Lock order.** A transaction that locks rows of one person takes them in this order: the `user` row, then their `api_token` rows, then their `role_binding` rows, after the command's own scope lock (the organisation row `for no key update` for role changes, disables and enables; for member commands the organisation row `for share`, then the project row; the issue or project row for issue commands). Nothing takes a project or issue row and then the organisation row. `stillActive` reads in that order; `ProjectMembersService.remove` revokes tokens before it deletes the binding; `MembershipService.disable` updates the user, then the tokens. Task 5 pins the member removal against a write in flight and against a role change in flight.
- **Enumeration rule** (decision 23): a project or issue the caller cannot read answers exactly like one that does not exist (`project_not_found`, `issue_not_found`, 404) and is never recorded; one they can read but lack the right for answers 403 `forbidden` and is recorded with `outcome: 'denied'`. No consumer counts or names a project the caller cannot read.
- **Arrays, never `in ()`** (decision 15): every list of ids or names is bound as one array (`= any(${list}::uuid[])`, `in (select … from unnest(${list}::text[]))`); an empty list matches nothing.
- **History is append-only**, as in M3: no test cleans `issue_event`, `audit_log` or `api_token` rows; a test file starts from `freshDatabase()`.
- Tests run against the real PostgreSQL from `docker compose up -d --wait db`, in `wilco_test`, one file at a time. Do not touch the development database, port 3000 or port 54320's other databases.
- Schemas in `@wilco/contracts` use `zod/mini` only. Services ask the ability only through `allowed(ability, action, subject(...))` (`ability-usage.spec.ts`).
- Web: every user-facing string is wrapped for translation; colours, lengths, durations, weights and z-indexes only from tokens (design system principle 1, the token test); every part follows its design-system contract and the reviewer checklist of section 9; no feature imports another feature's folder, no molecule imports another molecule (`scripts/ui-boundaries.test.mjs`); every store request runs inside `PendingTasks`; no store injects `ToastService` or `Router` (design system 7.2). The initial bundle stays under its error budget: `/people` and `/projects/:key/members` are lazy.
- **Browser check.** Every task says how its UI is verified in a real browser, or says "no UI". A web task is not done until the page was seen working in Chrome at 1280 and 390 px wide, in light and dark, with the keyboard alone, against the dev server and then the built app served by the API (the Content-Security-Policy applies only there), and compared side by side with its mockup PNG.
- Local ports: API 3000, web dev server 4200, PostgreSQL 54320, styleguide e2e 4300.

## Review Focus

Each line names a condition the spec implies and the tests that pin it.

1. A private project leaks: its row, key, name, issues, labels, people, members or history reach someone without a role in it, through REST or MCP, or a hidden key answers differently from a missing one, or a probe is recorded. (Task 8 `answers exactly like a missing key` over thirteen routes, `keeps the project list free of the hidden row, its people and any count of it`, `hides SEC from list_projects, search_issues, get_issue and its history`; Task 6 `answers the labels … and nothing for a hidden project`)
2. CASL and SQL disagree on who reads what. (Task 2 the 288-row matrix in `ability-matrix.spec.ts` and the same table against `visibleProjectIds` and `readersOf` in `access-agreement.e2e-spec.ts`; the invariant `drifted` turns any disagreement in a list into a 500 instead of a short page or a leak)
3. A token does more than its owner, or more than its limit: a limit naming a project the owner lost, or an empty limit, reads anything. (Task 2 the token rows of the matrix, `[]` included, `narrowForToken` by intersection, and `visible-projects.e2e-spec.ts`'s empty limit in SQL; Task 8 `answers a token limited to a project its owner lost, and one limited to no existing project, like no project at all`: an empty limit cannot reach the database, whose check and the contract refuse it)
4. A role lost while a write waits does not stop it, or a removal deadlocks with a write in flight, or decides "ends access" from a role a change in flight is replacing. (Task 8 `refuses a web write whose project binding is lowered while it waits`, `refuses every write of an MCP batch after the owner lost the project`; Task 5 `waits for a write of the person that holds their token and binding, then removes without a deadlock`, `runs two Admins removing each other one after the other`, `waits for an organisation role change in flight, and revokes by the role it committed`)
5. A Viewer changes an issue, or a refusal is not recorded. (Task 8 `refuses a Viewer 403 on every issue command and records each refusal once`; Task 5 `refuses a reader without administer with 403 and records it`)
6. An assignee, a project person or a `find_users` answer names someone who cannot read the project, or an email reaches a Member. (Task 8 `refuses an assignee who cannot read the project like an unknown person`, `finds through find_users only people who read a project the token reads`, `answers GET /users without email keys to a Member`; Task 5 `shows emails to organisation Owners and Admins only`)
7. A filter changes the list's order, a cursor names a refused row, or a value is echoed or reaches SQL unbound. (Task 6 `keeps the list order with or without filters`, `refuses … with 400, never echoing the value`, `pages through a filtered list with a cursor that does not carry the filter`)
8. The web shows a control the server refuses or hides one it allows, or loses the filters on reload or Back. (Task 13 `rowActions` per row of R2 table 3.1; Tasks 12 to 14 the controls per project role; Task 15 `parseFilters`/`filterParams`; Task 16 the three browser flows)

Also pinned: the last active Owner's own role select disabled with its reason (Task 13); removing the last explicit project Admin allowed (Task 5); a binding removal revoking only the tokens limited to the lost project (Task 5); a token whose owner has no organisation role answering the same 401 as a dead one (Task 8); 21 values of one filter key, a bracketed key, a NUL (Task 6); a label with a comma (Task 6); quick-add while filters hide the new issue (Task 15); a well-formed filter value that names nothing shown "(not found)" (Task 15).

## Decisions made in this plan

Each is binding for the tasks below. Departures from the decisions file are marked **Departure**.

1. **Order.** The migration, then the access core (rules, SQL twin, readers, the matrix) that every later task reads, then writes and their refusals, then projects with roles and visibility, members, the shared search with filters, the people API, and the leakage and race tests over all of it. The web starts after the controller's mockups (Task 9) and the shared controls (Task 10), then the project role in the web, the people screen, the members screen, filters, the flows, the documents.
2. **The issue page reads `role` from the project detail it already loads. Departure (small) from decision 6**, which adds `projectRole` to `Issue` and rejects "loading the project detail on the issue page (a second request for one field)": `IssueStore.load` already requests `GET /projects/:key` for the workflow (`issues/issue.store.ts`), so `ProjectDetail.role` costs no request, and `Issue` (which MCP tools return through `issueSchema`) does not change.
3. **MCP does not show `role`.** `getProjectSchemaOutput` becomes `projectDetailSchema` without `role`: the role is computed from the owner's bindings, not narrowed by the token, so a read token of a project Admin would read "Admin". `list_projects` already maps its fields one by one. `visibility` is shown (it is the project's).
4. **One lookup for project routes.** `readableProject(db, access, key)` in `access/visible-projects.ts` replaces the copies in `IssueService` (private), `ProjectService.getSchema` and `IssueService.create` (which used `visibleProjectIds` without the read check). It answers `{ id, key, name, visibility }` or the one 404. The M3 minor "`list` duplicates the project lookup" closes with it. Consequence: `IssueService.create` for a project the caller sees through bindings but whose ability refuses read now answers 404, not 403 (only reachable by calling the service with mismatched halves; `issues-read.e2e-spec.ts` flips, Task 3).
5. **`drifted(what, id)`** is the one error for decision 25: thrown where a row passed `visibleProjectIds` and then failed `allowed(… 'read' …)`, in `IssueService.search` and `ProjectService.list`/`getSchema` (through `readRole`). It is a plain `Error`, so Nest answers 500 and logs it.
6. **`Denied` and `refusals` move to `audit/audit-log.service.ts`.** `Denied` (a refusal carrying its audit entry out of a transaction) was private to `membership.service.ts`; `AuditLogService.refusals(work)` writes the entry after the rollback and answers 403. `MembershipService.change`, the issue commands (decision 31) and the member commands use it. `IssueService` injects `AuditLogService` for this.
7. **Audit entries of this milestone.** `issue_created`, `issue_updated`, `issue_transitioned` (denied only, `details: { key }`, target the issue, the project for create); `project_member_added { projectId, role }`, `project_member_role_changed { projectId, from, to }` (a refused add is recorded as `project_member_added`, so `from` is never null), `project_member_removed { projectId, role, tokensRevoked? }` (`role` null on a refused removal of someone without a binding), target the person; `project_created` gains `visibility`. Target type `issue` is added. No migration: `action` and `target_type` are free text.
8. **`stillActive(trx, access, projectId?)`** takes `Pick<Access, 'caller' | 'bindings'>` (it needs the snapshot to compare) and the project of the write; `liveBindings(trx, userId, projectId?)` reads the same rows for member commands; `lostRights(snapshot, now, projectId)` is the pure comparison, unit-tested. `ProjectService.create` and `TokenService.create` pass no project.
9. **Member routes live in a new `ProjectMembersService`** (`projects/project-members.service.ts`), beside `ProjectService`, with the routes on `ProjectsController`. A person's organisation role stays in `MembershipService`.
10. **The removal decides "ends access" from data, not from the ability**: an organisation Member (or a person with no organisation role) losing their binding in a private project. Organisation Owners and Admins, and anyone in an organisation project, keep reading, and nothing is revoked.
11. **`GET /projects/:key/people` takes `?query=`** (part of the name, decision 20), answers `PersonRef[]` by name, unpaged; the web never sends `query` (it loads the list once and filters in the browser), the route keeps it for MCP-like clients and tests. **`readersOf` over an empty set answers nobody**, Owners and Admins included (found in the plan check).
12. **Where the web parts live.** `people/` is a new feature (people screen and members screen: both are about who may do what; the members screen is reached from the issue list by a link, never an import). `issues/filters.ts` holds the pure filter functions. New `ui/` parts: `app-filter-menu` (molecule), `app-filter-pill` (molecule), `app-result-summary` (atom); the role badge is `app-chip` with the role name (no `role` tone, R2 4.3): **Departure (small)** from design system 5.5's "`app-chip tone="role"`".
13. **No molecule builds on a molecule** (design system 6.4, the boundary test). 5.5 has the filter pill building on the face stack and the multi-select menu: instead the pill renders `app-face` atoms for its faces and takes the menu as a `TemplateRef` input (`menu`), which the page gets from its `app-filter-menu` and passes in; the page composes the two. The people row and the member row, which hold a select and a menu, are feature-local organisms in `people/`.
14. **Select with search, and what the rows need of a select.** The members screen's "Add person" needs a single choice over many people with a search field (decision 40). The select menu (M5 Task 16 contract) gains `searchable = input(false)`: a text field, a sibling before the `role="listbox"` element and never inside it, that filters the options by name; arrow keys move from it into the listbox. The people and member rows also need three inputs M5's contract lacks: `label` (the trigger's name when no form field names it: "Role of Piotr"), `busy` (`aria-busy`, the old label kept while a change runs) and `placeholder` (shown when `value` matches no option, so `Select<string | null>` starts empty for "Add person"); and M5's `disabled` is pinned as `aria-disabled="true"` on a trigger that stays focusable, refuses to open and is described by `disabledReason` (decision 39). These extend the M5 contract: the controller tells milestone 5's web tasks if they have not landed.
15. **Shared controls.** Decision 51: whichever milestone builds first. If milestone 5's web Tasks 15 and 16 have landed when Task 10 starts, Task 10 only adds what this milestone needs (`searchable`, `label`, `busy` and `placeholder` on the select and its pinned `disabled`, decision 14; the menu directives; the default tone of the confirm dialog if missing); otherwise it builds `ConfirmDialog`, the danger tone and `Select` to the M5 plan's contracts (M5 Task 15 and Task 16 Interfaces), so milestone 5's web tasks then reuse them.
16. **`ApiClient` gains `put` and `delete`.** `delete(path)` answers `ApiResult<null>` through a parser that accepts the empty body of a 204; nothing else in `ApiClient` changes.
17. **Browser flows are three files** (`e2e/flows/people.spec.ts`, `private-project.spec.ts`, `filters.spec.ts`), each with run-unique people (`jan.<run>@example.com`) or keys, because `scripts/e2e.sh` keeps the database between runs: no flow changes Anna K.'s role or a person another run uses, so the last-Owner state stays as it is. `pnpm run e2e` then reports the existing passes plus three.
18. **Mockup names.** `people-light/dark`, `people-members-light/dark`, `filters-light/dark` (each with a 390 px PNG of the light file), the amended `new-project-light/dark` and `controls-light/dark`, as decisions 51 to 53 name them.
19. **Departure (small) from decision 32: an organisation demotion revokes no token.** Decision 32 revokes a person's tokens limited to a project when a removal "or demotion" ends their read access. Only the member removal revokes here. Lowering an organisation Owner or Admin to Member ends their access to every private project they hold no binding in, and their tokens limited to those projects stay live: they read nothing (bindings are read on every request and the limit is intersected with them), and they read again if the person is raised back. Revoking on demotion is a query over every private project at each role change, for a token that is already inert. A member removal and a role change no longer race on this: member commands take the organisation row `for share` first (Global Constraints), so a removal reads the role the change committed. Named in the README's Known limits (Task 17). **Owner question:** keep this, or revoke on demotion (a `revokeLimitedTo` over the private projects without a binding, counted in `user_role_changed.tokensRevoked`).
20. **Copy for a project Admin lowering or removing themselves** (adds to decision 40): "Make yourself a Member of Secret?" / "You will no longer be able to manage its members." (danger tone; the Viewer variant names Viewer), and after any change of their own the members screen reads the project again so its controls follow the new role. **Amended (M6 web A review, E-I2):** an organisation Owner or Admin who lowers their own binding is not asked: they keep administering every project through their organisation role, so the warning would be false; they get only the done toast. The question is asked only when the caller's organisation role is Member, as "ends access" for a removal is decided (decision 10 of this plan).

## File Structure

```
apps/api/
  src/db/migrations/0006_project_access.ts      the project role check, role_binding_by_project, issue_project_list
  src/db/migrations/index.ts                     (changed)
  src/db/db.types.ts                             (regenerated; no change expected: no new column)
  src/access/ability.ts                          (changed) project bindings, administer, projectRoleOf, toBinding, bindingRank, narrowing by intersection
  src/access/ability-matrix.spec.ts              the 288-row matrix against CASL
  src/access/visible-projects.ts                 (changed) the SQL twin, readableProject, readersOf, projectIdIs, drifted
  src/access/still-active.ts                     (changed) liveBindings, lostRights, stillActive(trx, access, projectId?)
  src/access/session.controller.ts               (changed) /me without project-id rules
  src/audit/audit-log.service.ts                 (changed) Denied, refusals, the new actions and target type
  src/people/membership.service.ts               (changed) bindingsOf both kinds, list(access) emails, find through readersOf, Denied moved out
  src/people/users.controller.ts                 (changed) list(access)
  src/projects/project.service.ts                (changed) create with visibility and the creator's binding, role and visibility in list and detail, people
  src/projects/project-members.service.ts        list, put, remove
  src/projects/projects.controller.ts            (changed) people and the three member routes
  src/issues/issue.service.ts                    (changed) shared search with lists and two orders, labels, 403 audits, assignee readers
  src/issues/issues.controller.ts                (changed) the filter query, labels
  src/mcp/tools.ts, src/mcp/text.ts (+ .spec.ts) (changed) search through the shared search; the schema without role
  src/tokens/token.service.ts                    (changed) authenticate needs an organisation role; revokeLimitedTo; stillActive(trx, access)
  src/app.module.ts                              (changed) ProjectMembersService
  test/support/access-matrix.ts                  the matrix table and accessOf
  test/support/http.ts                           (changed) put and delete
  test/*.e2e-spec.ts                             project-access-schema, access-agreement, project-members, issue-filters, access-leaks, access-races; changes to projects, people, me, mcp-http, mcp-read, mcp-eras, token-auth, issues-read, issues-create, issues-update, visible-projects (project-list checked, unchanged)
packages/contracts/src/
  projects.ts, access.ts, mcp.ts, index.ts       (changed) roles, visibility, members, people, labels, the user list's optional email, the filter query
apps/web/src/app/
  api/api-client.ts (+ .spec.ts)                 (changed) put, delete
  ui/atoms/menu.ts (+ .spec.ts)                  appMenuPanel, appMenuItem, MENU_POSITIONS (the third user extracts them)
  ui/atoms/result-summary.ts (+ .spec.ts)        app-result-summary
  ui/molecules/select.ts (+ .spec.ts)            (changed, or built per M5 Task 16) searchable, label, busy, placeholder
  ui/molecules/confirm-dialog.ts, button and link danger tone   (built per M5 Task 15 if missing)
  ui/molecules/filter-menu.ts (+ .spec.ts)       app-filter-menu
  ui/molecules/filter-pill.ts (+ .spec.ts)       app-filter-pill
  shell/user-menu.*, shell/project-switcher.*, issues/issue-page.html   (changed) use the menu directives
  shell/top-bar.*                                (changed) "People" in the nav
  styleguide/…                                   (changed) a section per new part
  issues/issue-page.ts, issue.store.ts (+ specs) (changed) rights from the project's role; assignees from the project's people
  issues/issue-list-page.*, issue-list.store.ts (+ specs)   (changed) role, private line, Members link, filters, refresh
  issues/filters.ts (+ .spec.ts)                 parseFilters, filterParams, filtersKey, hasFilters, matches, summary
  issues/filter-bar.ts, .html (+ .spec.ts)       the bar (organism): pills, menus, text field, Clear filters
  projects/create-project-form.*                 (changed) "Who sees it" tiles
  people/row-actions.ts (+ .spec.ts)             rowActions
  people/people.store.ts, people-page.*, person-row.ts (+ specs)   /people
  people/members.store.ts, members-page.*, member-row.ts (+ specs) /projects/:key/members
  app.routes.ts (+ app.config.spec.ts)           (changed) /people, /projects/:key/members
e2e/flows/people.spec.ts, private-project.spec.ts, filters.spec.ts
scripts/ui-boundaries.test.mjs                   (changed) `people` in FEATURES
docs/design/beacon/people-*, people-members-*, filters-*, new-project-* (amended), controls-* (amended)   (controller, Task 9)
docs/design/design-system.md                     (changed) 5.1, 5.2, 5.5, 6.4, 11 B1, B3, B4
README.md, docs/superpowers/specs/2026-11-19-wilco-design.md   (changed)
```

### Queries, their indexes and their leakage tests

| Query | Index it reads | Leakage test |
|---|---|---|
| `visibleProjectIds` (every read) | `project` primary key; the binding ids come from the snapshot, not a join | Task 2 agreement (288 rows); Task 8 thirteen routes |
| issue list and `search_issues` (`IssueService.search`) | `issue_project_list (project_id, (resolved_at is not null), rank) where deleted_at is null` (rank order); MCP's updated order sorts the visible rows, as in M5 (`ponytail:` in the migration) | Task 6 hidden project with filters; Task 8 list with filters, `search_issues` with and without `project` |
| labels | the project's live rows: a seq scan or `issue_project_list`, by the planner's estimate (measured 17 ms over 100k issues in one project, about the same either way); one pass per request | Task 6, Task 8 |
| `readersOf` (assignee, people, `find_users`) | `role_binding` unique `(principal_type, principal_id, scope_type, scope_id)` for the binding probe; `role_binding_by_project` | Task 2 agreement; Task 8 assignee and `find_users` |
| members `GET`, `PUT`, `DELETE` | `role_binding_by_project` | Task 4; Task 8 |
| project people | as `readersOf` | Task 6; Task 8 |
| `GET /users` | `role_binding` unique, as in M2 | Task 8 (Member without email) |
| token revocation on removal | `api_token_user (user_id, created_at desc)` | Task 4 |
| project list | as in wave A (`issue_event_project`, `issue_assignee_open`, `issue_deleted`) | Task 8 (no row, no count, no recent actor of the hidden project) |

---

## Tasks

The API is built from the bottom up: each task consumes only what the tasks before it produced. Test files given whole leave no import out; fragments for existing spec files use that file's own helpers. In the API listings `Person` is `{ cookie: string; userId: string }` and `client(app, who)` sends requests under `/api/v1` with that person's cookie and wilco's Origin (Task 5 adds `put` and `delete`; until then a task that needs them uses supertest directly). `startFleet()` gives a fresh database, Anna K. (Owner), Piotr (Member) and Fleet (FLT, organisation-visible, created by Anna).

### Task 0: Reconcile with the code as built

This plan was written against `wilco-m5` at `2facde2` (API) and `wilco` at `2fcd1e8` plus its uncommitted wave A work (web). Before anything else, the implementer compares what the merged tree has with what the Consumes lines below assume. This task changes no code and no plan text: it writes a report the controller uses to correct Consumes lines before dispatching Task 1.

**Files:**
- Read only: `apps/api/src/access/**`, `apps/api/src/audit/audit-log.service.ts`, `apps/api/src/people/**`, `apps/api/src/projects/**`, `apps/api/src/issues/**`, `apps/api/src/mcp/tools.ts`, `apps/api/src/mcp/text.ts`, `apps/api/src/tokens/token.service.ts`, `apps/api/src/db/migrations/**`, `apps/api/test/support/**`, the e2e files Tasks 2 to 8 change, `packages/contracts/src/**`, `apps/web/src/app/**`, `docs/design/design-system.md` (5, 6.4, 10, 11), `docs/design/beacon/`, `scripts/ui-boundaries.test.mjs`, `e2e/**`.
- Create: nothing in the repository. The report goes to the controller.

- [ ] **Step 1: Compare and report**

One line per name: what this plan assumes, what the code has, "same" or the difference.

| Name | Assumed |
|---|---|
| merge state | `feat/m5-tokens-and-mcp` is merged into the milestone branch; migrations `0001` to `0005`; the next free number is `0006` |
| `CallerBinding`, `highestRole`, `defineAbilityFor`, `narrowForToken`, `allowed`, `AppAbilities` (`access/ability.ts`) | as at `2facde2`: organisation bindings only, Admin limited to `visibility: 'organisation'`, `narrowForToken` dropping a rule already conditioned on the limit key |
| `visibleProjectIds(db, access)` | `access: Pick<Access, 'caller' \| 'bindings'>`, a token limit as `where('project.id', 'in', [...])` |
| `stillActive(trx, caller)` | `access/still-active.ts`; callers: `IssueService.create`, `update`, `transition`, `ProjectService.create`, `TokenService.create` |
| `Denied` | module-private class in `people/membership.service.ts`; `MembershipService.change` catches it |
| `AuditDetails`, `AUDIT_DETAIL_KEYS`, target types | target `'user' \| 'project' \| 'token'`; `project_created: { key, template? }` |
| `MembershipService.bindingsOf`, `list()`, `find(access, query, limit)` | organisation scope only; `list` takes no argument; `find` filters `people()` by name or whole email |
| `IssueService` | `list(access, key, cursor, limit)`, `search(access, filter, cursor)` with single-value `IssueFilter`, private `readableProject`, module `findAssignee(trx, userId)`, constructor `(db)` only |
| `ProjectService.list`, `getSchema`, `create` | `list` filters rows by the ability after the query; the main tree's uncommitted change removes `openIssueCount` (wave A G4): say whether it is committed and merged |
| `TokenService.authenticate` | joins `user` only; the `/mcp` handler answers 403 `no_organisation_role` for an owner without a role (`mcp-http.e2e-spec.ts` "answers a token whose owner lost every role with 403") |
| `SessionController.me` | filters out `Token` rules only |
| contracts | `projectSchema` without `visibility`; `projectListItemSchema` with or without `openIssueCount` (say which); `projectDetailSchema` without `role`; `userListItemSchema` extends `personSchema` (email required); `searchIssuesInput` with module-private `nameInput`, `personInput`, `cursorInput`; `getProjectSchemaOutput = projectDetailSchema` |
| test support | `client(app, who)` with `get`, `post`, `patch` only; `startFleet`, `createIssue`, `tokenFor`, `mcpClient`, `callTool`, `mcpPost`, `LIST_TOOLS`, `connect`, `rows`, `one`, `auditRows`, `eventRows`, `freshDatabase`, `TEST_APP_URL`, `TEST_MIGRATION_URL` |
| web `ApiClient` | `get`, `post`, `patch`; never throws |
| web `SessionStore.can` | three bare-type issue checks: `issue-page.ts` `canUpdate`, `canMove`; `issue-list-page.ts` `mayAdd`; `project-list-page.ts` `mayCreate` stays |
| web `IssueStore.people` | `UserListItem[]` from `GET /users`, disabled people dropped |
| web `IssueListStore` | `load(key)` fetches detail and first page together; `more()`; `add(title)` inserts before the first done row |
| web `ui/` | which of these exist: `ConfirmDialog`, danger tone on `appButton` and `appLink`, `Select` (`app-select`), `Checkbox`, `Disclosure` (milestone 5 web Tasks 15 and 16); menu directives (none expected); `RadioTiles`, `CreateProjectForm` (wave A step 12); the top bar nav with "Projects" (step 10) |
| `scripts/ui-boundaries.test.mjs` | `FEATURES` without `people` (and with `connect` if milestone 5's web has landed) |
| mockups | `controls-light/dark` exist (drawn for milestone 5); no `people-*`, `people-members-*`, `filters-*` |
| e2e | `flows/issue-history.spec.ts`, `flows/page-transition.spec.ts`, `flows/connect.spec.ts` if landed; `checkAccessibility(page, name)` |

Also list every test file that Tasks 2 to 8 name as a flip and whether its lines still match (found by reading every `apps/api/test` file at `2facde2` for statements on `role_binding` keyed by the person alone, projects created through the API before a visibility or role change, and hand-built `Access` values; confirmed by the plan check's full run, 14 failures with no flip applied and 0 with all of them): `ability.spec.ts` (seven cases, Task 2), `audit-log.service.spec.ts` (the key list, Task 3), `visible-projects.e2e-spec.ts` (two rows: `'an Admin'` and `'a Member who is also an Admin'`, both `['FLT', 'OPS']`, Task 2), `issues-read.e2e-spec.ts` ("checks the ability on the row", Task 3; `service.list(...)` in it and in "answers a project key that cannot exist", Task 6), `projects.e2e-spec.ts` (`visibility: 'unrecognized_keys'`, Task 4; lines 153 to 155, Piotr raised to Admin, creates LAB, lowered back by `update role_binding … where principal_id = …`: from Task 4 he holds LAB's creator binding, which keeps him reading LAB once "hides a private project from a Member" makes it private, Task 4), `mcp-read.e2e-spec.ts` ("describes a project, its key in any case" in both eras parses with `projectDetailSchema`, which requires `role` from Task 4), `token-auth.e2e-spec.ts` ("finds only a live token of an active person" expects one binding, Anna has FLT's creator binding from Task 4; "answers a token whose owner lost every role with no bindings", `null` from Task 7), `mcp-eras.e2e-spec.ts` ("takes rights away on the next call once the owner is demoted": Anna creates SEC, so from Task 4 her creator binding keeps her reading it as a Member), `mcp-http.e2e-spec.ts` (the 403 for an owner without a role, Task 7), `people.e2e-spec.ts` ("lists everyone for any member" calls as Tom and expects `email`, Task 7), `packages/contracts/src/projects.spec.ts` (the list item fixture, Task 4). Checked and expected to pass unchanged: `issues-read.e2e-spec.ts` "waits for a disable that is being written" (`ownerAccess(f.piotr.userId)`: `stillActive` reads the `user` row first, waits for the disable and refuses it), `project-list.e2e-spec.ts` (its fixtures are matched partially), `me.e2e-spec.ts`, `mcp-search`, `mcp-write` and `mcp-security`.

Edge cases: a name that moved since (wave A moves files as this plan is written) is reported with its new path. Browser check: no UI.

- [ ] **Step 2: Checkpoint**

No files. The controller fixes the Consumes lines from the report before dispatching Task 1, renumbers the migration if `0006` is taken, and holds Tasks 10 to 16 until Task 9's mockups are seen and wave A step 12 has landed.

---

### Task 1: Migration `0006_project_access`

**Files:**
- Create: `apps/api/src/db/migrations/0006_project_access.ts`, `apps/api/test/project-access-schema.e2e-spec.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/db.types.ts` (regenerated; expected unchanged)

**Interfaces:**
- Consumes: the migration pattern of `0004_project_description.ts` (a factory returning `Migration`, statements run in order inside the migrator's one transaction), `freshDatabase`, `rows`, `one`, `TEST_APP_URL`.
- Produces: the constraint `role_binding_project_role`, the indexes `role_binding_by_project` and `issue_project_list` (decisions 7 and 45). No table, no column, no grant (the application role's rights on `role_binding` come from `0001`'s default privileges), no backfill (decision 8).

- [ ] **Step 1: Write the failing test**

```ts
import { sql } from 'kysely';
import { TEST_APP_URL, freshDatabase, one, rows } from './support/db.js';

describe('migration 0006_project_access', () => {
  let anna: { id: string };
  let fleet: { id: string };
  const bind = (scope: 'organisation' | 'project', scopeId: string, role: string, url?: string) =>
    rows(
      sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
        select o.id, 'user', ${anna.id}::uuid, ${scope}, ${scopeId}::uuid, ${role} from organisation o returning id`,
      url,
    );

  beforeAll(async () => {
    await freshDatabase();
    anna = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
    fleet = await one(
      sql<{ id: string }>`insert into project (org_id, key, name, created_by)
        select o.id, 'FLT', 'Fleet', ${anna.id}::uuid from organisation o returning id`,
    );
  });

  it.each(['Admin', 'Member', 'Viewer'])(
    'takes the project role %s, as the application role too',
    async (role) => {
      const [binding] = await bind('project', fleet.id, role, TEST_APP_URL);
      expect(binding).toBeDefined();
      await rows(sql`delete from role_binding where scope_type = 'project'`);
    },
  );
  it.each([
    ['an organisation role in a project', 'Owner'],
    ['an unknown role', 'Auditor'],
    ['a role in another case', 'viewer'],
  ])('refuses %s', async (_name, role) => {
    await expect(bind('project', fleet.id, role)).rejects.toThrow(
      /violates check constraint "role_binding_project_role"/,
    );
  });
  it('still refuses a project role for the organisation', async () => {
    const { id: org } = await one(sql<{ id: string }>`select id from organisation`);
    await expect(bind('organisation', org, 'Viewer')).rejects.toThrow(/violates check constraint/);
  });
  it('keeps one binding per person and project', async () => {
    await bind('project', fleet.id, 'Member');
    await expect(bind('project', fleet.id, 'Admin')).rejects.toThrow(/duplicate key/);
  });
  it('has the two indexes the members and the issue list read through', async () => {
    const indexes = await rows(
      sql<{
        indexdef: string;
      }>`select indexdef from pg_indexes where indexname in ('role_binding_by_project', 'issue_project_list') order by indexname`,
    );
    expect(indexes.map((index) => index.indexdef)).toEqual([
      'CREATE INDEX issue_project_list ON public.issue USING btree (project_id, ((resolved_at IS NOT NULL)), rank) WHERE (deleted_at IS NULL)',
      "CREATE INDEX role_binding_by_project ON public.role_binding USING btree (scope_id) WHERE (scope_type = 'project'::text)",
    ]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-access-schema`
Expected: FAIL: the bindings with `Owner`, `Auditor` and `viewer` are taken; the indexes are missing.

- [ ] **Step 3: Implement**

New file:

```ts
import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';

// Project roles and the issue list's order (milestone 6). No new table or column: `role_binding` already allows the project scope (0002) and `project.visibility` exists (0003); the application role's grants come from 0001's default privileges. No backfill of bindings (decision 8).
export function projectAccess(): Migration {
  return {
    async up(db) {
      const statements = [
        // The three project roles, as organisation bindings are checked since 0002.
        sql`alter table role_binding add constraint role_binding_project_role check (scope_type <> 'project' or role in ('Admin', 'Member', 'Viewer'))`,
        // A project's members (the members screen, readersOf, the removal's checks). No foreign key: scope_id is polymorphic, and projects are archived, never deleted.
        sql`create index role_binding_by_project on role_binding (scope_id) where scope_type = 'project'`,
        // The issue list's order, with or without filters: the expression and the row comparison of IssueService.search, so the planner walks it and stops after a page.
        // ponytail: no index for the filters yet. Add, when measured slow: issue (project_id, assignee_id) where deleted_at is null (a rare assignee); a pg_trgm GIN index on title (text that matches little); issue (project_id, updated_at desc, id desc) where deleted_at is null (search_issues in one project).
        sql`create index issue_project_list on issue (project_id, (resolved_at is not null), rank) where deleted_at is null`,
      ];
      for (const statement of statements) await statement.execute(db);
    },
  };
}
```

```diff
--- a/apps/api/src/db/migrations/index.ts
+++ b/apps/api/src/db/migrations/index.ts
@@ -4,6 +4,7 @@
 import { projectsAndIssues } from './0003_projects_and_issues.js';
 import { projectDescription } from './0004_project_description.js';
 import { apiTokens } from './0005_api_tokens.js';
+import { projectAccess } from './0006_project_access.js';
 
 // A new migration is a new file plus one entry here. Names sort in the order they run.
 const factories: Record<string, (appRole: string) => Migration> = {
@@ -12,6 +13,7 @@
   '0003_projects_and_issues': projectsAndIssues,
   '0004_project_description': projectDescription,
   '0005_api_tokens': apiTokens,
+  '0006_project_access': projectAccess,
 };
 
 export const MIGRATION_NAMES: readonly string[] = Object.keys(factories).sort();
```

Regenerate the types against `wilco_test` as `scripts/ci.sh` does (build the API, drop and recreate `public`, `node apps/api/dist/migrate-cli.js` with `MIGRATION_DATABASE_URL` set to the test migration URL, then `DATABASE_URL=<test migration url> pnpm --filter @wilco/api db:types`); `git diff apps/api/src/db/db.types.ts` should be empty.

Edge cases this task pins: the three project roles and no other (an organisation role in a project scope, an unknown role, a role in another case), organisation bindings still checked as before, one binding per person and project (the existing unique), the two index definitions exactly. The role guard (`db/role-guard.ts`) does not change: `role_binding` is not history.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api build && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `migrate.e2e-spec.ts` included (it reads the migration names from the code).

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/db/**`, `apps/api/test/project-access-schema.e2e-spec.ts`. Suggested message: `feat(api): check project roles and index members and the issue list`.

---

### Task 2: Project roles in the rules and in SQL, one table for both

**Files:**
- Create: `apps/api/src/access/ability-matrix.spec.ts`, `apps/api/test/support/access-matrix.ts`, `apps/api/test/access-agreement.e2e-spec.ts`
- Modify: `apps/api/src/access/ability.ts` (+ `ability.spec.ts`), `apps/api/src/access/visible-projects.ts` (+ `test/visible-projects.e2e-spec.ts`), `apps/api/src/access/session.controller.ts` (+ `test/me.e2e-spec.ts`), `apps/api/src/people/membership.service.ts` (`bindingsOf` only), `packages/contracts/src/projects.ts` and `index.ts` (the two enums only)

**Interfaces:**
- Consumes: `defineAbilityFor`, `narrowForToken`, `highestRole`, `allowed`, `visibleProjectIds`, `Access`, `Caller`, `TokenCredential`, `apiError`, `PROJECT_KEY`, the `subject` import of `@casl/ability`, `organisationRoleSchema`.
- Produces in `@wilco/contracts` (`projects.ts`, exported from `index.ts`):

```ts
export const projectRoleSchema = z.enum(['Viewer', 'Member', 'Admin']);
export type ProjectRole = z.infer<typeof projectRoleSchema>;
export const visibilitySchema = z.enum(['organisation', 'private']);
export type Visibility = z.infer<typeof visibilitySchema>;
```

- Produces in `access/ability.ts`: `CallerBinding` as a union of organisation and project bindings; `toBinding(row)`; `bindingRank(binding)`; `highestRole(bindings)` over organisation bindings only; `projectRoleOf(bindings, project): ProjectRole | null`; the `administer` action on `Project`; `narrowForToken` intersecting a rule's `$in` with the limit (decision 16).
- Produces in `access/visible-projects.ts`: `type ProjectIds`, `visibleProjectIds` (the exact twin of Project `read`, decision 14), `projectIdIs(db, id)`, `readableProject(db, access, key)`, `readersOf(db, projects)`, `drifted(what, id)`.
- Produces: `MembershipService.bindingsOf(userId)` answering both kinds; `GET /me` without rules conditioned on `id` or `projectId` (decision 6).

- [ ] **Step 1: Write the failing tests**

The table, shared by the unit spec and the e2e (new file):

```ts
import type { CallerBinding } from '../../src/access/ability.js';
import type { Caller } from '../../src/access/caller.js';

// The ability matrix of decision 48: every organisation role × project visibility × explicit project binding × credential, with what each may do, written as the spec states it, not as ability.ts computes it. `ability.spec.ts` checks CASL against it and `access-agreement.e2e-spec.ts` checks the SQL (`visibleProjectIds`, `readersOf`). A combination worth pinning is a line added here.

export type OrgRole = 'Owner' | 'Admin' | 'Member' | 'none';
export type Visibility = 'organisation' | 'private';
export type Bound = 'none' | 'Viewer' | 'Member' | 'Admin';
// A session, or a token of either scope that is unlimited, limited to this project, to another one, or to none at all (a list emptied by hand, decision 27).
export type Credential =
  'session' | `${'issues:read' | 'issues:write'} ${'unlimited' | 'this' | 'other' | 'empty'}`;
export type Check =
  | 'project read'
  | 'project administer'
  | 'issue read'
  | 'issue create'
  | 'issue update'
  | 'issue transition';
export type Row = {
  org: OrgRole;
  visibility: Visibility;
  bound: Bound;
  credential: Credential;
  // The effective project role (spec section 9, decision 3), null when the person cannot read the project.
  role: 'Viewer' | 'Member' | 'Admin' | null;
  allowed: Record<Check, boolean>;
};

export const CHECKS: readonly Check[] = [
  'project read',
  'project administer',
  'issue read',
  'issue create',
  'issue update',
  'issue transition',
];
const LEVEL = { none: 0, Viewer: 1, Member: 2, Admin: 3 } as const;
const ROLE = [null, 'Viewer', 'Member', 'Admin'] as const;

// Highest wins: an Owner or Admin is project Admin everywhere; a Member is project Member in an organisation project, and their binding counts where it is higher; no organisation role, nothing.
function level(org: OrgRole, visibility: Visibility, bound: Bound): 0 | 1 | 2 | 3 {
  if (org === 'none') return 0;
  if (org === 'Owner' || org === 'Admin') return 3;
  return Math.max(visibility === 'organisation' ? 2 : 0, LEVEL[bound]) as 0 | 1 | 2 | 3;
}

function row(org: OrgRole, visibility: Visibility, bound: Bound, credential: Credential): Row {
  const effective = level(org, visibility, bound);
  const [scope, limit] = credential === 'session' ? [null, 'unlimited'] : credential.split(' ');
  // A token never does more than its owner and never administers; its limit only takes away.
  const inside = limit === 'unlimited' || limit === 'this';
  const reads = effective >= 1 && inside;
  const writes = effective >= 2 && inside && scope !== 'issues:read';
  return {
    org,
    visibility,
    bound,
    credential,
    role: ROLE[effective],
    allowed: {
      'project read': reads,
      'project administer': effective === 3 && scope === null,
      'issue read': reads,
      'issue create': writes,
      'issue update': writes,
      'issue transition': writes,
    },
  };
}

const ORGS: readonly OrgRole[] = ['Owner', 'Admin', 'Member', 'none'];
const VISIBILITIES: readonly Visibility[] = ['organisation', 'private'];
const BOUNDS: readonly Bound[] = ['none', 'Viewer', 'Member', 'Admin'];
const CREDENTIALS: readonly Credential[] = [
  'session',
  ...(['issues:read', 'issues:write'] as const).flatMap((scope) =>
    (['unlimited', 'this', 'other', 'empty'] as const).map((limit) => `${scope} ${limit}` as const),
  ),
];

export const MATRIX: readonly Row[] = ORGS.flatMap((org) =>
  VISIBILITIES.flatMap((visibility) =>
    BOUNDS.flatMap((bound) =>
      CREDENTIALS.map((credential) => row(org, visibility, bound, credential)),
    ),
  ),
);

export const rowName = (r: Row): string =>
  `${r.org} organisation role, ${r.visibility} project, bound ${r.bound}, ${r.credential}`;

const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
export const PROJECT = '019aa0c0-0000-7000-8000-0000000000e1';
export const OTHER = '019aa0c0-0000-7000-8000-0000000000e2';
const session: Caller = {
  userId: '019aa0c0-0000-7000-8000-000000000001',
  credential: { kind: 'session', id: '019aa0c0-0000-7000-8000-0000000000b0' },
  via: 'web',
  ip: null,
  userAgent: null,
  requestId: '019aa0c0-0000-7000-8000-0000000000c0',
  clientName: null,
};

// The caller and bindings a row describes, bound to `project` (and `other` for a token limited elsewhere): the same input for CASL and for SQL.
export function accessOf(
  r: Row,
  project = PROJECT,
  other = OTHER,
): { caller: Caller; bindings: CallerBinding[] } {
  const bindings: CallerBinding[] = [
    ...(r.org === 'none'
      ? []
      : [{ scopeType: 'organisation' as const, scopeId: ORG, role: r.org }]),
    ...(r.bound === 'none'
      ? []
      : [{ scopeType: 'project' as const, scopeId: project, role: r.bound }]),
  ];
  if (r.credential === 'session') return { caller: session, bindings };
  const [scope, limit] = r.credential.split(' ') as ['issues:read' | 'issues:write', string];
  const projectIds = { unlimited: null, this: [project], other: [other], empty: [] }[limit] ?? null;
  return {
    caller: {
      ...session,
      via: 'mcp',
      credential: { kind: 'token', id: '019aa0c0-0000-7000-8000-0000000000d0', scope, projectIds },
    },
    bindings,
  };
}
```

```ts
import { subject } from '@casl/ability';
import {
  accessOf,
  CHECKS,
  type Check,
  MATRIX,
  PROJECT,
  type Row,
  rowName,
} from '../../test/support/access-matrix.js';
import { allowed, type AppAbility, defineAbilityFor, projectRoleOf } from './ability.js';

const ask = (ability: AppAbility, check: Check, visibility: Row['visibility']): boolean => {
  const project = subject('Project', { id: PROJECT, visibility });
  const issue = subject('Issue', { id: 'i-1', projectId: PROJECT, projectVisibility: visibility });
  switch (check) {
    case 'project read':
      return allowed(ability, 'read', project);
    case 'project administer':
      return allowed(ability, 'administer', project);
    case 'issue read':
      return allowed(ability, 'read', issue);
    case 'issue create':
      return allowed(ability, 'create', issue);
    case 'issue update':
      return allowed(ability, 'update', issue);
    case 'issue transition':
      return allowed(ability, 'transition', issue);
  }
};

describe('the ability matrix (decision 48)', () => {
  it.each(MATRIX.map((r) => [rowName(r), r] as const))('%s', (_name, r) => {
    const { caller, bindings } = accessOf(r);
    const ability = defineAbilityFor(caller, bindings);
    expect(
      Object.fromEntries(CHECKS.map((check) => [check, ask(ability, check, r.visibility)])),
    ).toEqual(r.allowed);
    if (r.credential === 'session')
      expect(projectRoleOf(bindings, { id: PROJECT, visibility: r.visibility })).toBe(r.role);
  });
  it('holds every combination: 4 roles × 2 visibilities × 4 bindings × 9 credentials', () => {
    expect(MATRIX).toHaveLength(288);
  });
});
```

```ts
import { sql, type Kysely } from 'kysely';
import { readersOf, projectIdIs, visibleProjectIds } from '../src/access/visible-projects.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { TEST_APP_URL, freshDatabase, one, rows } from './support/db.js';
import { accessOf, type Bound, MATRIX, type OrgRole, rowName } from './support/access-matrix.js';

// Decision 48: the SQL says what the rules say, row for row. ability-matrix.spec.ts checks CASL against the same table.
describe('visibleProjectIds and readersOf agree with the ability matrix', () => {
  let db: Kysely<DB>;
  const ids: Record<string, string> = {};
  // One person per organisation role and binding, bound the same way in FLT (organisation) and SEC (private).
  const people = new Map<string, string>();
  const personKey = (org: OrgRole, bound: Bound) => `${org}/${bound}`;

  beforeAll(async () => {
    await freshDatabase();
    const creator = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email) values ('Anna K.', 'anna@example.com') returning id`,
    );
    for (const [key, visibility] of [
      ['FLT', 'organisation'],
      ['SEC', 'private'],
      ['OPS', 'organisation'],
    ] as const)
      ids[key] = (
        await one(
          sql<{ id: string }>`insert into project (org_id, key, name, visibility, created_by)
            select o.id, ${key}, ${key}, ${visibility}, ${creator.id}::uuid from organisation o returning id`,
        )
      ).id;
    for (const org of ['Owner', 'Admin', 'Member', 'none'] as const)
      for (const bound of ['none', 'Viewer', 'Member', 'Admin'] as const) {
        const { id } = await one(
          sql<{
            id: string;
          }>`insert into "user" (name, email) values (${`${org} ${bound}`}, ${`${org}.${bound}@example.com`.toLowerCase()}) returning id`,
        );
        people.set(personKey(org, bound), id);
        if (org !== 'none')
          await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
            select o.id, 'user', ${id}::uuid, 'organisation', o.id, ${org} from organisation o`);
        if (bound !== 'none')
          for (const project of [ids.FLT, ids.SEC])
            await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
              select o.id, 'user', ${id}::uuid, 'project', ${project}::uuid, ${bound} from organisation o`);
      }
    // A disabled Owner reads nothing through readersOf.
    const { id: gone } = await one(
      sql<{
        id: string;
      }>`insert into "user" (name, email, disabled_at) values ('Tom R.', 'tom@example.com', now()) returning id`,
    );
    people.set('disabled', gone);
    await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
      select o.id, 'user', ${gone}::uuid, 'organisation', o.id, 'Owner' from organisation o`);
    db = createDb<DB>(TEST_APP_URL);
  });
  afterAll(() => db.destroy());

  it.each(MATRIX.map((r) => [rowName(r), r] as const))(
    'visibleProjectIds: %s',
    async (_name, r) => {
      const project = r.visibility === 'organisation' ? ids.FLT! : ids.SEC!;
      const access = accessOf(r, project, ids.OPS!);
      const visible = await db
        .selectFrom('project')
        .select('id')
        .where('id', '=', project)
        .where('id', 'in', visibleProjectIds(db, access))
        .execute();
      expect(visible.length === 1).toBe(r.allowed['project read']);
    },
  );
  it.each(['organisation', 'private'] as const)(
    'readersOf a %s project is everyone the matrix lets read it with a session, and nobody disabled',
    async (visibility) => {
      const project = visibility === 'organisation' ? ids.FLT! : ids.SEC!;
      const readers = new Set(
        (await readersOf(db, projectIdIs(db, project)).execute()).map((row) => row.id),
      );
      const expected = MATRIX.filter(
        (r) =>
          r.visibility === visibility && r.credential === 'session' && r.allowed['project read'],
      ).map((r) => people.get(personKey(r.org, r.bound)));
      // Anna, the creator in this file, holds no binding and so reads nothing.
      const byId = (a: string | undefined, b: string | undefined) =>
        (a ?? '').localeCompare(b ?? '');
      expect([...readers].sort(byId)).toEqual([...new Set(expected)].sort(byId));
      expect(readers.has(people.get('disabled')!)).toBe(false);
    },
  );
  it('readersOf several projects is the union, and of none is nobody', async () => {
    const union = await readersOf(db, db.selectFrom('project').select('project.id')).execute();
    const flt = await readersOf(db, projectIdIs(db, ids.FLT!)).execute();
    const sec = await readersOf(db, projectIdIs(db, ids.SEC!)).execute();
    expect(new Set(union.map((r) => r.id))).toEqual(new Set([...flt, ...sec].map((r) => r.id)));
    const none = await readersOf(
      db,
      db
        .selectFrom('project')
        .select('project.id')
        .where(sql<boolean>`false`),
    ).execute();
    // Not even an Owner: find_users of a token limited to nothing finds nobody (decision 28).
    expect(none).toEqual([]);
  });
});
```

In `ability.spec.ts`, the helper `org` takes an `OrganisationRole` (`import type { OrganisationRole } from '@wilco/contracts';`), and these cases flip, each rewritten to the matrix's answer (run in the plan check: the unit suite then passes, 542 tests):

- "Admin cannot read a private project" becomes `['Admin reads a private project', [org('Admin')], (a) => a.can('read', P.secret()), true]`, its comment "Spec section 9: an organisation Admin is project Admin everywhere, private projects included (milestone 6)."
- The four "lets a Member or an Admin %s issues only where the organisation sees the project" become "lets a Member %s issues only where the organisation sees the project, and an Admin everywhere": the Admin's line expects `[true, true]`.
- "refuses the %s role a row that misses its visibility or carries the wrong type" becomes one case for the Member only (`it('refuses the Member role …', () => { const ability = defineAbilityFor(caller, [org('Member')]); … })`, the three `false` unchanged): an Admin's project and issue rules carry no condition now, so every half of it is `true` for an Admin. Pin that instead, at the end of the case: `expect(defineAbilityFor(caller, [org('Admin')]).can('read', subject('Issue', { id: 'i', projectId: 'p', projectVisibility: 'private' as const }))).toBe(true);`.
- "gives mixed bindings the rules of the highest role only" expects `[true, true, true, true]` for `[org('Member'), org('Admin')]` (an Admin's rules: private projects readable and writable).

Add:

```ts
describe('project bindings (milestone 6)', () => {
  const issueIn = (projectId: string) =>
    subject('Issue', { id: 'i', projectId, projectVisibility: 'private' as const });
  const bound = (role: 'Viewer' | 'Member' | 'Admin', scopeId = 'p-a'): CallerBinding => ({
    scopeType: 'project',
    scopeId,
    role,
  });
  const token = (projectIds: string[]): Caller => ({
    ...caller,
    via: 'mcp',
    credential: { kind: 'token', id: 't', scope: 'issues:write', projectIds },
  });
  it('narrows a project rule to the intersection of its projects and the token limit, and drops an empty one', () => {
    const bindings = [org('Member'), bound('Member')];
    expect([
      defineAbilityFor(token(['p-a', 'p-b']), bindings).can('update', issueIn('p-a')),
      defineAbilityFor(token(['p-b']), bindings).can('read', issueIn('p-a')),
      defineAbilityFor(token([]), bindings).can('read', issueIn('p-a')),
      defineAbilityFor(token([]), bindings).can(
        'read',
        subject('Project', { id: 'p-z', visibility: 'organisation' as const }),
      ),
    ]).toEqual([true, false, false, false]);
  });
  it('gives an Owner, an Admin and a Member with an Admin binding administer, and nobody else', () => {
    const secret = subject('Project', { id: 'p-a', visibility: 'private' as const });
    expect([
      defineAbilityFor(caller, [org('Owner')]).can('administer', secret),
      defineAbilityFor(caller, [org('Admin')]).can('administer', secret),
      defineAbilityFor(caller, [org('Member'), bound('Admin')]).can('administer', secret),
      defineAbilityFor(caller, [org('Member'), bound('Member')]).can('administer', secret),
      defineAbilityFor(caller, [bound('Admin')]).can('administer', secret),
    ]).toEqual([true, true, true, false, false]);
  });
  it('never gives a token administer, even of a project its owner administers', () => {
    const secret = subject('Project', { id: 'p-a', visibility: 'private' as const });
    expect(defineAbilityFor(token(['p-a']), [org('Owner')]).can('administer', secret)).toBe(false);
  });
});
```

(These use `.can` directly: `ability.spec.ts` is exempt in `ability-usage.spec.ts`; the matrix spec is not, and asks through `allowed`. The fail-closed branch of `narrowForToken`, a condition on the limit key that is not a plain `$in` list, cannot be reached by the rules as built and has no test; it stays, commented, for a later rule written another way, and Task 18 records it as unreachable.)

In `visible-projects.e2e-spec.ts`: `org` and `limited` take an `OrganisationRole` (`import type { OrganisationRole } from '@wilco/contracts';`; `CallerBinding['role']` is now both kinds of role); the rows `'an Admin'` and `'a Member who is also an Admin'` flip to `['FLT', 'OPS', 'SEC']` (decision 3); in "limits the visible projects to the token's list", add `expect(await visible(limited('Owner', []))).toEqual([]); // an empty limit is no project (decision 27)`. The `it.each` table is built before `beforeAll` inserts SEC, so the bound Member is its own case, at the end of the describe:

```ts
it('gives a Member bound as Viewer in the private SEC the organisation projects and SEC', async () => {
  const { id: secId } = await one(sql<{ id: string }>`select id from project where key = 'SEC'`);
  const bindings: CallerBinding[] = [org('Member'), { scopeType: 'project', scopeId: secId, role: 'Viewer' }];
  const visible = await db
    .selectFrom('project')
    .select('key')
    .where('id', 'in', visibleProjectIds(db, { caller, bindings }))
    .orderBy('key')
    .execute();
  expect(visible.map((project) => project.key)).toEqual(['FLT', 'OPS', 'SEC']);
});
```

In `me.e2e-spec.ts` (it uses `request` and its own `me(cookie)`, and imports `one` beside `freshDatabase` and `rows`), at the end of the describe "who am I". An Owner's rules never carry an `id` or `projectId` condition, so the case signs in Piotr, a Member, and binds him in a private project by hand; it pins the filter of `SessionController.me` against a later change rather than failing first (before Task 2 `bindingsOf` reads no project binding):

```ts
it('sends no rule that names a project to a Member who holds a project binding', async () => {
  const piotr = await signInAs(app, 'piotr@example.com', 'Piotr');
  const { id } = await one(
    sql<{ id: string }>`insert into project (org_id, key, name, visibility, created_by)
      select o.id, 'SEC', 'Secret', 'private', ${piotr.userId}::uuid from organisation o returning id`,
  );
  await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role)
    select o.id, 'user', ${piotr.userId}::uuid, 'project', ${id}::uuid, 'Viewer' from organisation o`);
  const body = meSchema.parse((await me(piotr.cookie).expect(200)).body);
  expect(JSON.stringify(body.rules)).not.toContain(id);
  expect(body.rules.some((rule) => Object.keys(rule.conditions ?? {}).some((key) => key === 'id' || key === 'projectId'))).toBe(false);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/api test ability; pnpm --filter @wilco/api test:e2e access-agreement visible-projects me` (the API reads `@wilco/contracts` from its `dist`: without the build the new enums are missing)
Expected: FAIL: `projectRoleOf`, `administer` and `readersOf` do not exist; a Member's binding grants nothing; an Admin reads no private project.

- [ ] **Step 3: Implement**

`access/ability.ts`, the whole file:

```ts
import {
  AbilityBuilder,
  createMongoAbility,
  type ForcedSubject,
  type MongoAbility,
  type RawRuleOf,
} from '@casl/ability';
import {
  organisationRoleSchema,
  projectRoleSchema,
  type OrganisationRole,
  type ProjectRole,
} from '@wilco/contracts';
import type { Caller, TokenCredential, TokenScope } from './caller.js';

// A role a person holds: for the whole organisation, or for one project (milestone 6).
export type CallerBinding =
  | { scopeType: 'organisation'; scopeId: string; role: OrganisationRole }
  | { scopeType: 'project'; scopeId: string; role: ProjectRole };
export type OrganisationSubject = { id: string };
export type UserSubject = { id: string; orgRole: OrganisationRole | null };
export type ProjectSubject = { id: string; visibility: 'organisation' | 'private' };
export type IssueSubject = {
  id: string;
  projectId: string;
  projectVisibility: 'organisation' | 'private';
};
export type TokenSubject = { id: string; userId: string };
export type AppAbilities =
  | [
      'read' | 'updateSettings' | 'nameOwner',
      'Organisation' | (OrganisationSubject & ForcedSubject<'Organisation'>),
    ]
  | ['read' | 'updateRole' | 'disable', 'User' | (UserSubject & ForcedSubject<'User'>)]
  | ['read' | 'create' | 'administer', 'Project' | (ProjectSubject & ForcedSubject<'Project'>)]
  | ['read' | 'create' | 'update' | 'transition', 'Issue' | (IssueSubject & ForcedSubject<'Issue'>)]
  | ['read' | 'create' | 'revoke', 'Token' | (TokenSubject & ForcedSubject<'Token'>)];
export type AppAbility = MongoAbility<AppAbilities>;

const ORGANISATION_RANK: Record<OrganisationRole, number> = { Member: 1, Admin: 2, Owner: 3 };
const PROJECT_RANK: Record<ProjectRole, number> = { Viewer: 1, Member: 2, Admin: 3 };

// How high a binding reaches within its own kind: compares an organisation role with an organisation role, a project role with a project role.
export function bindingRank(binding: CallerBinding): number {
  return binding.scopeType === 'organisation'
    ? ORGANISATION_RANK[binding.role]
    : PROJECT_RANK[binding.role];
}

// A `role_binding` row as a binding, each kind parsed with its own enum: a role the contract does not know throws, so no ability is ever built from it.
export function toBinding(row: {
  scope_type: string;
  scope_id: string;
  role: string;
}): CallerBinding {
  if (row.scope_type === 'organisation')
    return {
      scopeType: 'organisation',
      scopeId: row.scope_id,
      role: organisationRoleSchema.parse(row.role),
    };
  if (row.scope_type === 'project')
    return { scopeType: 'project', scopeId: row.scope_id, role: projectRoleSchema.parse(row.role) };
  throw new Error(`A role binding has the scope type ${row.scope_type}.`);
}

// The highest organisation role; project bindings never count here.
export function highestRole(bindings: readonly CallerBinding[]): OrganisationRole | undefined {
  let role: OrganisationRole | undefined;
  for (const b of bindings)
    if (
      b.scopeType === 'organisation' &&
      (!role || ORGANISATION_RANK[b.role] > ORGANISATION_RANK[role])
    )
      role = b.role;
  return role;
}

// An organisation Owner or Admin: project Admin everywhere, and the people who see emails (decisions 3, 35).
export function administersAll(bindings: readonly CallerBinding[]): boolean {
  const role = highestRole(bindings);
  return role === 'Owner' || role === 'Admin';
}

// The projects bound explicitly at `level` or higher.
function boundAtLeast(bindings: readonly CallerBinding[], level: ProjectRole): string[] {
  return bindings.flatMap((b) =>
    b.scopeType === 'project' && PROJECT_RANK[b.role] >= PROJECT_RANK[level] ? [b.scopeId] : [],
  );
}

// The caller's one effective role in a project: the highest of what the organisation role gives and the explicit binding (spec section 9, decision 3), or null when they cannot read it. `defineAbilityFor` says the same in rules and `visibleProjectIds` in SQL: change all three together.
export function projectRoleOf(
  bindings: readonly CallerBinding[],
  project: ProjectSubject,
): ProjectRole | null {
  if (!highestRole(bindings)) return null;
  if (administersAll(bindings)) return 'Admin';
  let best: ProjectRole | null = project.visibility === 'organisation' ? 'Member' : null;
  for (const b of bindings)
    if (
      b.scopeType === 'project' &&
      b.scopeId === project.id &&
      (!best || PROJECT_RANK[b.role] > PROJECT_RANK[best])
    )
      best = b.role;
  return best;
}

// What the caller may do with the organisation, its people, projects and issues.
//
// Services check, through `allowed()` below, a row from the database tagged with `subject('User', row)`, never a bare type: `ability.can('updateRole', 'User')` ignores conditions and is true for an Admin, although Admins may not change Owners. Never set `__caslSubjectType__` by hand or build a subject from a request body: since @casl/ability 7.1.1 a hand-set tag makes `can()` throw, which is a server error, not a refusal. Since 7.1.3 an object's own `constructor` property is ignored, so only `subject()` decides the type.
//
// Promoting someone to Owner needs `updateRole` on the target User and `nameOwner` on the Organisation.
//
// Project roles (milestone 6): an Owner or Admin is project Admin everywhere; a Member is project Member in every organisation project, plus what their explicit bindings give. Only positive rules, one per level a binding reaches, so their union is "the highest wins" (decision 5); a `cannot` would break that.
//
// Every person with a role manages their own personal tokens. A token caller gets its owner's rules narrowed by `narrowForToken` below, before the ability is created: actions are listed explicitly, with no `manage` and no `all`, so that narrowing can keep only what the token's scope allows.
export function defineAbilityFor(caller: Caller, bindings: readonly CallerBinding[]): AppAbility {
  const { can, cannot, rules } = new AbilityBuilder<AppAbility>(createMongoAbility);

  // Rules for the highest organisation role only: rules of several bindings would let an Admin's `cannot` override an Owner's `can`, because later rules win.
  const role = highestRole(bindings);

  if (role === 'Owner') {
    can(['read', 'updateSettings', 'nameOwner'], 'Organisation');
    can(['read', 'updateRole', 'disable'], 'User');
    can(['read', 'create', 'administer'], 'Project');
    can(['read', 'create', 'update', 'transition'], 'Issue');
  } else if (role === 'Admin') {
    can('read', 'Organisation');
    can(['read', 'updateRole', 'disable'], 'User');
    cannot(['updateRole', 'disable'], 'User', { orgRole: 'Owner' }).because(
      'Only an Owner can change an Owner',
    );
    // Project Admin in every project, private ones included (spec section 9).
    can(['read', 'create', 'administer'], 'Project');
    can(['read', 'create', 'update', 'transition'], 'Issue');
  } else if (role === 'Member') {
    can('read', 'Organisation');
    can('read', 'User');
    // `visibleProjectIds` in visible-projects.ts says the same in SQL: change both together.
    can('read', 'Project', { visibility: 'organisation' });
    can(['read', 'create', 'update', 'transition'], 'Issue', {
      projectVisibility: 'organisation',
    });
    const viewer = boundAtLeast(bindings, 'Viewer');
    const member = boundAtLeast(bindings, 'Member');
    const admin = boundAtLeast(bindings, 'Admin');
    if (viewer.length > 0) {
      can('read', 'Project', { id: { $in: viewer } });
      can('read', 'Issue', { projectId: { $in: viewer } });
    }
    if (member.length > 0)
      can(['create', 'update', 'transition'], 'Issue', { projectId: { $in: member } });
    if (admin.length > 0) can('administer', 'Project', { id: { $in: admin } });
  }
  if (role) can(['read', 'create', 'revoke'], 'Token', { userId: caller.userId });

  const { credential } = caller;
  return createMongoAbility<AppAbility>(
    credential.kind === 'token' ? narrowForToken(rules, credential) : rules,
  );
}

// What a token keeps of its owner's rules: reading, and with issues:write the three issue commands. Nothing else, so a token never administers anything (`administer` and the Token subject included).
const TOKEN_KEEPS: Record<TokenScope, Readonly<Record<string, readonly string[]>>> = {
  'issues:read': { Organisation: ['read'], User: ['read'], Project: ['read'], Issue: ['read'] },
  'issues:write': {
    Organisation: ['read'],
    User: ['read'],
    Project: ['read'],
    Issue: ['read', 'create', 'update', 'transition'],
  },
};

// The field a project limit conditions on, per subject.
const LIMIT_KEY: Readonly<Record<string, string>> = { Issue: 'projectId', Project: 'id' };

// The owner's rules as a token may use them, inside its project limit when it has one: limit ∩ the rule's own projects (decision 16). `visibleProjectIds` says the same limit in SQL: change both together.
function narrowForToken(
  rules: readonly RawRuleOf<AppAbility>[],
  token: TokenCredential,
): RawRuleOf<AppAbility>[] {
  const keeps = TOKEN_KEEPS[token.scope];
  return rules.flatMap((rule): RawRuleOf<AppAbility>[] => {
    if (rule.inverted) return [rule]; // a `cannot` only takes away
    const subjectType = rule.subject as string; // every rule built above names one subject
    const actions = [rule.action].flat().filter((action) => keeps[subjectType]?.includes(action));
    if (actions.length === 0) return [];
    const limit = token.projectIds;
    const key = LIMIT_KEY[subjectType];
    if (limit === null || key === undefined)
      return [{ ...rule, action: actions } as RawRuleOf<AppAbility>];
    const own = (rule.conditions as Record<string, unknown> | undefined)?.[key];
    let ids: readonly string[] = limit;
    if (own !== undefined) {
      // Only `{ $in: [...] }`, the shape the rules above write, is intersected; any other condition on the key fails closed (CASL 7.1.3 has no working $and).
      const listed = isInList(own) ? own.$in : null;
      if (listed === null) return [];
      ids = listed.filter((id) => limit.includes(id));
      if (ids.length === 0) return [];
    }
    const conditions = { ...rule.conditions, [key]: { $in: [...ids] } };
    return [{ ...rule, action: actions, conditions } as RawRuleOf<AppAbility>];
  });
}

function isInList(condition: unknown): condition is { $in: string[] } {
  if (typeof condition !== 'object' || condition === null) return false;
  const keys = Object.keys(condition);
  const list = (condition as { $in?: unknown }).$in;
  return (
    keys.length === 1 &&
    keys[0] === '$in' &&
    Array.isArray(list) &&
    list.every((id) => typeof id === 'string')
  );
}

// Each action paired with the tagged row of its subject, never the bare type name.
type TaggedCheck = AppAbilities extends infer T
  ? T extends [infer Action, infer Subject]
    ? [action: Action, subject: Exclude<Subject, string>]
    : never
  : never;

// The only way services and the guard ask the ability: the subject must be a row tagged with `subject(...)`, so the bare-type mistake above does not compile. `AppAbility` still accepts a bare type only because CASL's own type does, and the spec pins that trap; `ability-usage.spec.ts` fails on any `.can(` or `.cannot(` outside these files.
export function allowed(ability: AppAbility, ...check: TaggedCheck): boolean {
  return ability.can(...check);
}
```

`access/visible-projects.ts`, the whole file:

```ts
import { subject } from '@casl/ability';
import { PROJECT_KEY } from '@wilco/contracts';
import { sql, type Kysely, type SelectQueryBuilder, type SqlBool } from 'kysely';
import type { DB } from '../db/db.types.js';
import { apiError } from '../http/api-error.js';
import { allowed, highestRole, type ProjectSubject } from './ability.js';
import type { Access } from './access.js';

// A subquery of project ids, for `where('…project_id', 'in', ids)`.
export type ProjectIds = SelectQueryBuilder<DB, 'project', { id: string }>;

// Ids of the projects the caller may read, as a subquery: `where('issue.project_id', 'in', visibleProjectIds(db, access))`. The exact SQL twin of the `read` rule on `Project` in ability.ts (decision 14): everything for an Owner or Admin; for a Member the organisation's projects and those they hold a binding in; nothing without an organisation role (never everything). A token with a project limit sees only those of its projects, as `narrowForToken` says. The binding ids come from `access.bindings`, the snapshot the ability was built from, so the two agree row for row. Every list is bound as one array (`= any($1::uuid[])`), so an empty one matches nothing and never builds `in ()` (decision 15). `db` may be a transaction. Change ability.ts and this file together.
export function visibleProjectIds(
  db: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
): ProjectIds {
  const { credential } = access.caller;
  const all = db.selectFrom('project').select('project.id');
  const query =
    credential.kind === 'token' && credential.projectIds !== null
      ? all.where(sql<SqlBool>`project.id = any(${[...credential.projectIds]}::uuid[])`)
      : all;
  const role = highestRole(access.bindings);
  if (role === 'Owner' || role === 'Admin') return query;
  if (role === 'Member') {
    const bound = access.bindings.flatMap((b) => (b.scopeType === 'project' ? [b.scopeId] : []));
    return query.where((eb) =>
      eb.or([
        eb('project.visibility', '=', 'organisation'),
        sql<SqlBool>`project.id = any(${bound}::uuid[])`,
      ]),
    );
  }
  return query.where(sql<SqlBool>`false`);
}

// A row the SQL filter let through that the read rule refuses: the two have drifted, so the caller fails loudly (a 500, logged) instead of dropping the row, which shortened pages and let a cursor name a refused row, or showing it (decision 25).
export function drifted(what: 'project' | 'issue', id: string): Error {
  return new Error(`visibleProjectIds and the read rule disagree on ${what} ${id}.`);
}

// One project, as a `ProjectIds` subquery.
export function projectIdIs(db: Kysely<DB>, id: string): ProjectIds {
  return db.selectFrom('project').select('project.id').where('project.id', '=', id);
}

// The one answer for a project that is hidden, missing or cannot exist (decision 23).
export const projectNotFound = () => apiError(404, 'project_not_found', 'Project not found');

// A project the caller may read, by key; a malformed, unknown or hidden key is the same 404 (decision 23). The one lookup every project-scoped route starts with.
export async function readableProject(
  db: Kysely<DB>,
  access: Access,
  key: string,
): Promise<{ id: string; key: string; name: string; visibility: ProjectSubject['visibility'] }> {
  if (!PROJECT_KEY.test(key)) throw projectNotFound(); // a key that cannot exist, a NUL included, never reaches the database
  const project = await db
    .selectFrom('project')
    .select(['id', 'key', 'name', 'visibility'])
    .where('key', '=', key)
    .where('id', 'in', visibleProjectIds(db, access))
    .executeTakeFirst();
  const visibility = project?.visibility as ProjectSubject['visibility'] | undefined;
  if (
    !project ||
    !visibility ||
    !allowed(access.ability, 'read', subject('Project', { id: project.id, visibility }))
  )
    throw projectNotFound();
  return { ...project, visibility };
}

// The active internal people with an organisation role who can read at least one of `projects` (decision 19): Owners and Admins; Members when one of them is organisation-visible; anyone with a binding in one. The same rule as `projectRoleOf`, in SQL. Serves the assignee check, a project's people and `find_users`. Callers add their own filter, order and limit.
export function readersOf(db: Kysely<DB>, projects: ProjectIds) {
  return db
    .selectFrom('user')
    .innerJoin('role_binding as org', (join) =>
      join
        .onRef('org.principal_id', '=', 'user.id')
        .on('org.principal_type', '=', 'user')
        .on('org.scope_type', '=', 'organisation'),
    )
    .select(['user.id', 'user.name', 'user.image', 'org.role'])
    .where('user.kind', '=', 'internal')
    .where('user.disabled_at', 'is', null)
    .where((eb) =>
      eb.or([
        // An Owner or Admin reads every project, but only of a set that holds one: with no project asked about, nobody is a reader.
        eb.and([
          eb('org.role', 'in', ['Owner', 'Admin']),
          eb.exists(
            eb.selectFrom('project as asked').select('asked.id').where('asked.id', 'in', projects),
          ),
        ]),
        eb.exists(
          eb
            .selectFrom('project as open')
            .select('open.id')
            .where('open.visibility', '=', 'organisation')
            .where('open.id', 'in', projects),
        ),
        eb.exists(
          eb
            .selectFrom('role_binding as bound')
            .select('bound.id')
            .whereRef('bound.principal_id', '=', 'user.id')
            .where('bound.principal_type', '=', 'user')
            .where('bound.scope_type', '=', 'project')
            .where('bound.scope_id', 'in', projects),
        ),
      ]),
    );
}
```

`SessionController.me`:

```diff
--- a/apps/api/src/access/session.controller.ts
+++ b/apps/api/src/access/session.controller.ts
@@ -14,11 +14,15 @@
     return { google: this.config.google !== undefined, dev: this.config.devSignIn };
   }
 
-  // The rules go to the browser: they name actions, types and roles, never a person. The Token rules are left out, since their condition is the person's id; the web never asks about tokens, because everyone may manage their own.
+  // The rules go to the browser: they name actions, types and roles, never a person or a project. The Token rules are left out, since their condition is the person's id (the web never asks about tokens: everyone may manage their own), and so are the rules of project bindings, whose conditions list project ids (decision 6): the web reads a project's `role` instead.
   @Get('me')
   me(@Req() request: IncomingMessage): Me {
     const { user, organisationRole, ability } = signedIn(request);
-    const rules = ability.rules.filter((rule) => ![rule.subject].flat().includes('Token'));
+    const rules = ability.rules.filter(
+      (rule) =>
+        ![rule.subject].flat().includes('Token') &&
+        !Object.keys(rule.conditions ?? {}).some((key) => key === 'id' || key === 'projectId'),
+    );
     return { user, organisationRole, rules: rules as Me['rules'] };
   }
 }
```

`MembershipService.bindingsOf` reads every binding of the person and maps it with `toBinding` (import it from `../access/ability.js`); its comment becomes "The person's organisation and project bindings. A role the contract does not know throws, so the guard never builds an ability from it.":

```ts
async bindingsOf(userId: string): Promise<CallerBinding[]> {
  const bindings = await this.db
    .selectFrom('role_binding')
    .select(['scope_type', 'scope_id', 'role'])
    .where('principal_type', '=', 'user')
    .where('principal_id', '=', userId)
    .execute();
  return bindings.map(toBinding);
}
```

The `/mcp` middleware and the guard keep calling `highestRole(found.bindings)` for "has an organisation role": it reads organisation bindings only now. Nothing else in the services changes in this task: `visibleProjectIds` keeps its signature, and `readableProject`, `readersOf` and `drifted` get their callers in Tasks 3, 4 and 6.

Edge cases this task pins: every combination of decision 48 (288 rows, tokens unlimited, limited to the project, to another, to `[]`), the intersection and the empty intersection of a token limit with a binding list, a Viewer binding on an organisation project changing nothing for a Member (decision 4), project bindings of a person without an organisation role ignored (decision 3), `readersOf` excluding a disabled Owner, answering nobody for an empty set of projects, and the union over several; an empty token limit in SQL; a Member's project binding adding a private project in SQL; `/me` naming no project to a Member with a project binding; an Admin's issue rule asking nothing of the row.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass. The M5 token tests (`ability.spec.ts` "tokens", `mcp-*.e2e-spec.ts`) pass unchanged: no rule conditions on `projectId` or `id` for a person without project bindings, so narrowing gives the M5 rules.

Browser check: no UI change (`/me` sends what it sent before for a person without project bindings).

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/access/**`, `apps/api/src/people/membership.service.ts`, `apps/api/test/support/access-matrix.ts`, `apps/api/test/{access-agreement,visible-projects,me}.e2e-spec.ts`, `packages/contracts/src/{projects,index}.ts`. Suggested message: `feat(api): project roles in the rules and their twin in SQL, checked by one table`.

---

### Task 3: Writes recheck the bindings, refusals are recorded, assignees must read the project

**Files:**
- Create: `apps/api/src/access/still-active.spec.ts`
- Modify: `apps/api/src/access/still-active.ts`, `apps/api/src/audit/audit-log.service.ts` (+ `.spec.ts`), `apps/api/src/people/membership.service.ts` (`Denied` moves out), `apps/api/src/issues/issue.service.ts` (the three commands), `apps/api/src/projects/project.service.ts` and `apps/api/src/tokens/token.service.ts` (the `stillActive` call), `apps/api/test/issues-read.e2e-spec.ts`, `apps/api/test/issues-create.e2e-spec.ts`, `apps/api/test/issues-update.e2e-spec.ts`

**Interfaces:**
- Consumes: `toBinding`, `bindingRank`, `readableProject`, `readersOf`, `projectIdIs` (Task 2), `forbidden`, `AuditLogService.record`, `byCaller`.
- Produces in `access/still-active.ts`: `liveBindings(trx, userId, projectId?)`, `lostRights(snapshot, now, projectId?)`, `stillActive(trx, access, projectId?)` (decision 8 of this plan).
- Produces in `audit/audit-log.service.ts`: `class Denied`, `AuditLogService.refusals(work)`, the actions and target type of decision 7 of this plan.
- Produces: `IssueService` injects `AuditLogService`; `create` starts from `readableProject` and records a refused create; `update` and `transition` throw `Denied` inside their transaction, wrapped in `refusals`; `findAssignee(trx, userId, projectId)` through `readersOf` (decision 24).

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/access/still-active.spec.ts (new file)
import type { CallerBinding } from './ability.js';
import { lostRights } from './still-active.js';

const org = (role: 'Owner' | 'Admin' | 'Member'): CallerBinding => ({ scopeType: 'organisation', scopeId: 'o', role });
const in_ = (scopeId: string, role: 'Viewer' | 'Member' | 'Admin'): CallerBinding => ({ scopeType: 'project', scopeId, role });

describe('lostRights', () => {
  it.each<[string, CallerBinding[], CallerBinding[], boolean]>([
    ['nothing changed', [org('Member'), in_('p', 'Member')], [org('Member'), in_('p', 'Member')], false],
    ['the organisation role was lowered', [org('Admin')], [org('Member')], true],
    ['the organisation role is gone', [org('Member')], [], true],
    ['the binding here was lowered', [org('Member'), in_('p', 'Member')], [org('Member'), in_('p', 'Viewer')], true],
    ['the binding here is gone', [org('Member'), in_('p', 'Member')], [org('Member')], true],
    ['a raise', [org('Member'), in_('p', 'Viewer')], [org('Owner'), in_('p', 'Admin')], false],
    ['a binding added', [org('Member')], [org('Member'), in_('p', 'Viewer')], false],
  ])('%s', (_name, before, now, lost) => {
    expect(lostRights(before, now, 'p')).toBe(lost);
  });
  it('ignores a change in another project', () => {
    expect(lostRights([org('Member'), in_('q', 'Admin')], [org('Member')], 'p')).toBe(false);
  });
});
```

In `audit-log.service.spec.ts`, the expected key list gains `issue_created: ['key']`, `issue_updated: ['key']`, `issue_transitioned: ['key']`, `project_member_added: ['projectId', 'role']`, `project_member_role_changed: ['projectId', 'from', 'to']`, `project_member_removed: ['projectId', 'role', 'tokensRevoked']` and `project_created: ['key', 'template', 'visibility']`; import `Denied` beside `AuditLogService`, and add:

```ts
it('records a Denied refusal after the work failed, and answers 403', async () => {
  const recorded: AuditEntry[] = [];
  const service = Object.assign(Object.create(AuditLogService.prototype) as AuditLogService, {
    record: async (entry: AuditEntry) => void recorded.push(entry),
  });
  const entry: AuditEntry = { action: 'issue_updated', outcome: 'denied', actor: { kind: 'user', userId: 'u', credential: null }, origin: { via: 'web', ip: null, userAgent: null, requestId: 'r', clientName: null }, target: { type: 'issue', id: 'i' }, details: { key: 'FLT-1' } };
  await expect(service.refusals(() => Promise.reject(new Denied(entry)))).rejects.toMatchObject({ status: 403 });
  await expect(service.refusals(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
  expect(recorded).toEqual([entry]);
});
```

In `issues-read.e2e-spec.ts`, "waits for a disable that is being written, then refuses every command" keeps `ownerAccess(f.piotr.userId)` and passes unchanged (run in the plan check): `stillActive` reads the `user` row `for share` first, so it waits on the disable's lock and then refuses the disabled row before it compares any binding. Do not give it the stored Member bindings: the Member's ability refuses `ProjectService.create` before any transaction (403 at once, no wait) and the create on a private project answers 404. In "checks the ability on the row, not only what the caller can see": the create now answers `projectMissing` (decision 4 of this plan: `readableProject` asks the ability), the update and the transition keep `forbidden` (stillActive refuses first: the live organisation role is lower than the snapshot's Owner, and its refusal is not a recorded `Denied`, so `written()` stays equal).

In `issues-create.e2e-spec.ts`, add:

```ts
it('refuses an assignee who cannot read the project, as it refuses an unknown person', async () => {
  const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
  await client(f.app, f.anna).post('/projects', { key: 'SEC', name: 'Secret', template: 'simple' }).expect(201);
  await rows(sql`update project set visibility = 'private' where key = 'SEC'`); // Task 4 adds the field to the create body
  const stranger = await client(f.app, f.anna).post('/projects/SEC/issues', { title: 'x', assigneeId: tom.userId }).expect(422);
  const unknown = await client(f.app, f.anna).post('/projects/SEC/issues', { title: 'x', assigneeId: '019aa0c0-0000-7000-8000-00000000dead' }).expect(422);
  expect(stranger.body).toEqual(unknown.body);
});
```

(with the file's own `f`, `rows`, `sql` and `signInAs` imports).

In `issues-update.e2e-spec.ts` (import `sql` from `kysely` and `rows` beside `eventRows`), at the end of the describe; it pins `differs()` as built and passes before this task too:

```ts
it('keeps a stored assignee who can no longer read the project on a save that leaves the assignee alone', async () => {
  const issue = await createIssue(f, { title: 'Kept assignee', assigneeId: f.piotr.userId });
  // Piotr, an organisation Member without a binding, no longer reads FLT.
  await rows(sql`update project set visibility = 'private' where key = 'FLT'`);
  try {
    await patch(issue.key, { version: issue.version, title: 'Kept assignee, renamed' }).expect(200);
  } finally {
    await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
  }
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test still-active audit-log; pnpm --filter @wilco/api test:e2e issues-read issues-create issues-update`
Expected: FAIL: `lostRights`, `Denied` and `refusals` do not exist where imported; the mismatched create answers 403; Tom can be assigned in a private project.

- [ ] **Step 3: Implement**

`access/still-active.ts`, the whole file:

```ts
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/db.types.js';
import { forbidden } from '../http/api-error.js';
import { bindingRank, type CallerBinding, toBinding } from './ability.js';
import type { Access } from './access.js';

// The person's organisation binding and, with `projectId`, their binding in that project, as they are now, read `for share`; none when the person is disabled. In the lock order of Global Constraints: the `user` row, then (in `stillActive`) the token row, then these.
export async function liveBindings(
  trx: Kysely<DB>,
  userId: string,
  projectId?: string,
): Promise<CallerBinding[]> {
  const active = await trx
    .selectFrom('user')
    .select(sql<number>`1`.as('one'))
    .where('id', '=', userId)
    .where('disabled_at', 'is', null)
    .forShare()
    .executeTakeFirst();
  if (!active) return [];
  return (await bindingRows(trx, userId, projectId)).map(toBinding);
}

const bindingRows = (trx: Kysely<DB>, userId: string, projectId: string | undefined) =>
  trx
    .selectFrom('role_binding')
    .select(['scope_type', 'scope_id', 'role'])
    .where('principal_type', '=', 'user')
    .where('principal_id', '=', userId)
    .where((eb) =>
      eb.or([
        eb('scope_type', '=', 'organisation'),
        ...(projectId === undefined
          ? []
          : [eb.and([eb('scope_type', '=', 'project'), eb('scope_id', '=', projectId)])]),
      ]),
    )
    .forShare()
    .execute();

// Whether a binding of the snapshot that matters here (the organisation one, and the one in `projectId`) is gone or lower now. A raise, or a change in another project, is no loss: the write then runs on the snapshot's smaller rights.
export function lostRights(
  snapshot: readonly CallerBinding[],
  now: readonly CallerBinding[],
  projectId?: string,
): boolean {
  return snapshot.some((before) => {
    if (before.scopeType === 'project' && before.scopeId !== projectId) return false;
    const after = now.find((b) => b.scopeType === before.scopeType && b.scopeId === before.scopeId);
    return !after || bindingRank(after) < bindingRank(before);
  });
}

// Every command calls this in its transaction, after locking its own row. The ability is the guard's (or the /mcp middleware's): a caller disabled since then, a token revoked or expired since then, or a binding lost or lowered since then (decision 21) is stopped here with nothing written. `for share` waits for a disable, a revoke or a role change that is being written and then reads it, so none can commit between this read and the command's own commit. Reads in the lock order of Global Constraints: user, token, bindings.
export async function stillActive(
  trx: Kysely<DB>,
  access: Pick<Access, 'caller' | 'bindings'>,
  projectId?: string,
): Promise<void> {
  const { caller } = access;
  const active = await trx
    .selectFrom('user')
    .select(sql<number>`1`.as('one'))
    .where('id', '=', caller.userId)
    .where('disabled_at', 'is', null)
    .forShare()
    .executeTakeFirst();
  if (!active) throw forbidden();
  if (caller.credential.kind === 'token') {
    const live = await trx
      .selectFrom('api_token')
      .select(sql<number>`1`.as('one'))
      .where('id', '=', caller.credential.id)
      .where('user_id', '=', caller.userId)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', sql<Date>`now()`)
      .forShare()
      .executeTakeFirst();
    if (!live) throw forbidden();
  }
  const now = (await bindingRows(trx, caller.userId, projectId)).map(toBinding);
  if (lostRights(access.bindings, now, projectId)) throw forbidden();
}
```

`audit/audit-log.service.ts`:

```diff
--- a/apps/api/src/audit/audit-log.service.ts
+++ b/apps/api/src/audit/audit-log.service.ts
@@ -1,7 +1,14 @@
 import { Inject, Injectable } from '@nestjs/common';
-import type { OrganisationRole, TemplateName, TokenScope } from '@wilco/contracts';
+import type {
+  OrganisationRole,
+  ProjectRole,
+  TemplateName,
+  TokenScope,
+  Visibility,
+} from '@wilco/contracts';
 import type { Kysely } from 'kysely';
 import type { Caller, RequestOrigin } from '../access/caller.js';
+import { forbidden } from '../http/api-error.js';
 import { KYSELY } from '../db/db.module.js';
 import type { DB } from '../db/db.types.js';
 import { organisationId } from '../db/organisation.js';
@@ -18,7 +25,15 @@
   user_role_changed: { from: OrganisationRole | null; to: OrganisationRole };
   user_disabled: { tokensRevoked: number };
   user_enabled: Record<string, never>;
-  project_created: { key: string; template?: TemplateName };
+  project_created: { key: string; template?: TemplateName; visibility?: Visibility };
+  // Refusals of issue commands for lack of a role (decision 31); successes are in issue_event.
+  issue_created: { key: string };
+  issue_updated: { key: string };
+  issue_transitioned: { key: string };
+  // A project's explicit bindings (decision 40). `role` is null on a refused removal of someone without a binding.
+  project_member_added: { projectId: string; role: ProjectRole };
+  project_member_role_changed: { projectId: string; from: ProjectRole; to: ProjectRole };
+  project_member_removed: { projectId: string; role: ProjectRole | null; tokensRevoked?: number };
   // A token's name is never recorded: a person may write anything into it.
   token_created: { scope: TokenScope; projectIds: string[] | null; expiresAt: string };
   token_revoked: { reason: 'by_owner' };
@@ -34,7 +49,7 @@
     credential: Caller['credential'] | null;
   };
   origin: RequestOrigin;
-  target?: { type: 'user' | 'project' | 'token'; id: string };
+  target?: { type: 'user' | 'project' | 'token' | 'issue'; id: string };
   details?: AuditDetails[A];
 };
 export type AuditEntry = { [A in AuditAction]: AuditEntryOf<A> }[AuditAction];
@@ -47,11 +62,24 @@
   user_role_changed: ['from', 'to'],
   user_disabled: ['tokensRevoked'],
   user_enabled: [],
-  project_created: ['key', 'template'],
+  project_created: ['key', 'template', 'visibility'],
+  issue_created: ['key'],
+  issue_updated: ['key'],
+  issue_transitioned: ['key'],
+  project_member_added: ['projectId', 'role'],
+  project_member_role_changed: ['projectId', 'from', 'to'],
+  project_member_removed: ['projectId', 'role', 'tokensRevoked'],
   token_created: ['scope', 'projectIds', 'expiresAt'],
   token_revoked: ['reason'],
 };
 
+// A refusal for lack of permission inside a transaction. It carries its audit entry out, so `refusals` writes it after the rollback has released the locks.
+export class Denied extends Error {
+  constructor(readonly entry: AuditEntry) {
+    super('Denied');
+  }
+}
+
 export function byCaller(caller: Caller): Pick<AuditEntry, 'actor' | 'origin'> {
   const { userId, credential, ...origin } = caller;
   return { actor: { kind: 'user', userId, credential }, origin };
@@ -61,6 +89,17 @@
 export class AuditLogService {
   constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}
 
+  // Runs a command whose transaction may throw `Denied`: the transaction has rolled back and released its locks by then, so the entry is written on the plain connection, kept although the change was not, and the answer is 403 `forbidden`.
+  async refusals<T>(work: () => Promise<T>): Promise<T> {
+    try {
+      return await work();
+    } catch (error) {
+      if (!(error instanceof Denied)) throw error;
+      await this.record(error.entry);
+      throw forbidden();
+    }
+  }
+
   // Pass the transaction as `executor` when there is one, so the entry stands or falls with the change it records.
   async record(entry: AuditEntry, executor: Kysely<DB> = this.db): Promise<void> {
     const allowedKeys = AUDIT_DETAIL_KEYS[entry.action];
```

`people/membership.service.ts`, this task's part (taken from the plan check's tree; Task 2 added `toBinding` and `bindingsOf` by prose, and Task 7's diff of the same file holds only Task 7's lines, starting from the file as Tasks 2 and 3 leave it):

```diff
--- a/apps/api/src/people/membership.service.ts
+++ b/apps/api/src/people/membership.service.ts
@@ -1,11 +1,5 @@
 import { subject } from '@casl/ability';
-import {
-  ConflictException,
-  ForbiddenException,
-  Inject,
-  Injectable,
-  NotFoundException,
-} from '@nestjs/common';
+import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
 import { organisationRoleSchema, type OrganisationRole, type UserListItem } from '@wilco/contracts';
 import { type Kysely, sql, type Transaction } from 'kysely';
 import {
@@ -16,7 +10,7 @@
 } from '../access/ability.js';
 import type { Access } from '../access/access.js';
 import type { Caller, RequestOrigin } from '../access/caller.js';
-import { type AuditEntry, AuditLogService, byCaller } from '../audit/audit-log.service.js';
+import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
 import { isOwnerEmail } from '../auth/domain-rule.js';
 import { CONFIG, type Config } from '../config/config.js';
 import { KYSELY } from '../db/db.module.js';
@@ -60,22 +58,9 @@
 const userSubject = (person: PersonRow) =>
   subject('User', { id: person.id, orgRole: organisationRoleSchema.parse(person.role) });
 
-// A refusal for lack of permission. It carries its audit entry out of the transaction, so the entry is written after the rollback has released the organisation lock.
-class Denied extends Error {
-  constructor(readonly entry: AuditEntry) {
-    super('Denied');
-  }
-}
-
 const refuse = {
   notFound: () =>
     new NotFoundException({ statusCode: 404, code: 'not_found', message: 'Not found' }),
-  forbidden: () =>
-    new ForbiddenException({
-      statusCode: 403,
-      code: 'forbidden',
-      message: 'You are not allowed to do this.',
-    }),
   self: () =>
     new ConflictException({
       statusCode: 409,
@@ -341,8 +326,9 @@
       ability: AppAbility,
     ) => Promise<void>,
   ): Promise<UserListItem> {
-    try {
-      return await this.db.transaction().execute(async (trx) => {
+    // A refusal is written after the rollback has released the organisation lock, so no second connection writes while it is held.
+    return this.audit.refusals(() =>
+      this.db.transaction().execute(async (trx) => {
         const { id: orgId } = await lockOrganisation(trx);
         const self = await people(trx).where('user.id', '=', caller.userId).executeTakeFirst();
         const bindings: CallerBinding[] =
@@ -359,14 +345,9 @@
         if (!person) throw refuse.notFound();
         await work(trx, orgId, person, defineAbilityFor(caller, bindings));
         return toItem(await people(trx).where('user.id', '=', userId).executeTakeFirstOrThrow());
-      });
-    } catch (error) {
-      if (!(error instanceof Denied)) throw error;
-      // The transaction has rolled back and released its lock: only now is the entry written, on the plain connection, so the refusal is kept although the change was not, and no second connection writes while the lock is held.
-      await this.audit.record(error.entry);
-      throw refuse.forbidden();
+      }),
+    );
   }
-  }
 
   // Whether the person is an Owner who is not disabled and no other such Owner exists, so that demoting or disabling them would leave the organisation without one.
   private async isLastActiveOwner(trx: Transaction<DB>, person: PersonRow): Promise<boolean> {
```

`ForbiddenException` and `type AuditEntry` have no other use in the file, so lint stays clean.

`issues/issue.service.ts`, hunks 2 (imports: in this task only `projectIdIs`, `readableProject`, `readersOf`, `visibleProjectIds`, and `AuditLogService`, `byCaller`, `Denied`; `drifted` arrives with its use in Task 6; `PROJECT_KEY` and `type ProjectSubject` stay imported until Task 6 removes the private `readableProject`, which still uses both), 4 (constructor and `create`'s project lookup and recorded refusal), 5 and 6 (`stillActive(trx, access, project.id)`, `findAssignee(trx, input.assigneeId, project.id)`), 7, 8, 9, 11 (`update`), 12, 13, 15 (`transition`) and 20 (`findAssignee`) of:

```diff
--- a/apps/api/src/issues/issue.service.ts
+++ b/apps/api/src/issues/issue.service.ts
@@ -27,11 +27,18 @@
   sql,
 } from 'kysely';
 import * as z from 'zod';
-import { allowed, type IssueSubject, type ProjectSubject } from '../access/ability.js';
+import { allowed, type IssueSubject } from '../access/ability.js';
 import type { Access } from '../access/access.js';
 import type { Caller } from '../access/caller.js';
 import { stillActive } from '../access/still-active.js';
-import { visibleProjectIds } from '../access/visible-projects.js';
+import {
+  drifted,
+  projectIdIs,
+  readableProject,
+  readersOf,
+  visibleProjectIds,
+} from '../access/visible-projects.js';
+import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
 import { KYSELY } from '../db/db.module.js';
 import { containsPattern, prefixPattern } from '../db/like.js';
 import type { DB } from '../db/db.types.js';
@@ -96,31 +112,36 @@
 // The only writer of `issue` and `issue_event`: every command checks permission, applies the change and writes its history in one transaction.
 @Injectable()
 export class IssueService {
-  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}
+  constructor(
+    @Inject(KYSELY) private readonly db: Kysely<DB>,
+    private readonly audit: AuditLogService,
+  ) {}
 
   async create(
     access: Access,
     projectKey: string,
     input: CreateIssue,
   ): Promise<{ issue: Issue; created: boolean }> {
-    if (!PROJECT_KEY.test(projectKey)) throw refuse.projectNotFound(); // a key that cannot exist, a NUL included, never reaches the database
     const { caller } = access;
-    const project = await this.db
-      .selectFrom('project')
-      .select(['id', 'visibility'])
-      .where('key', '=', projectKey)
-      .where('id', 'in', visibleProjectIds(this.db, access))
-      .executeTakeFirst();
-    if (!project) throw refuse.projectNotFound();
-    const projectVisibility = project.visibility as Visibility;
+    // Hidden or missing: 404, not recorded. Readable without the right (a Viewer): 403, recorded (decision 23).
+    const project = await readableProject(this.db, access, projectKey);
+    const projectVisibility = project.visibility;
     if (
       !allowed(
         access.ability,
         'create',
         subject('Issue', { id: input.id ?? 'new', projectId: project.id, projectVisibility }),
       )
-    )
+    ) {
+      await this.audit.record({
+        action: 'issue_created',
+        outcome: 'denied',
+        ...byCaller(caller),
+        target: { type: 'project', id: project.id },
+        details: { key: project.key },
+      });
       throw refuse.forbidden();
+    }
 
     return this.db.transaction().execute(async (trx) => {
       // Every create in the project waits for the one before it: the number, the rank and the repeat check rely on it.
@@ -130,7 +151,7 @@
         .where('id', '=', project.id)
         .forNoKeyUpdate()
         .executeTakeFirstOrThrow();
-      await stillActive(trx, caller);
+      await stillActive(trx, access, project.id);
 
       if (input.id !== undefined) {
         // Not through `visibleProjectIds`, on purpose: an id used in any project is a clash, and the 409 says nothing about where.
@@ -164,7 +185,7 @@
               .where('project_id', '=', project.id)
               .where('id', '=', input.typeId)
               .executeTakeFirst(),
-        input.assigneeId == null ? undefined : findAssignee(trx, input.assigneeId),
+        input.assigneeId == null ? undefined : findAssignee(trx, input.assigneeId, project.id),
       ]);
       const fields: Record<string, string> = {};
       if (input.typeId !== undefined && !type) fields.typeId = 'unknown';
@@ -253,7 +274,9 @@
     const { caller } = access;
     const parsed = parseIssueKey(issueKey);
     if (!parsed) throw refuse.issueNotFound();
-    return this.db.transaction().execute(async (trx) => {
+    const key = `${parsed.projectKey}-${parsed.number}`;
+    return this.audit.refusals(() =>
+      this.db.transaction().execute(async (trx) => {
       const current = await trx
         .selectFrom('issue')
         .innerJoin('project', 'project.id', 'issue.project_id')
@@ -278,14 +301,20 @@
         .forNoKeyUpdate('issue')
         .executeTakeFirst();
       if (!current) throw refuse.issueNotFound();
-      await stillActive(trx, caller);
+        await stillActive(trx, access, current.project_id);
       const issueSubject = {
         id: current.id,
         projectId: current.project_id,
         projectVisibility: current.visibility as Visibility,
       };
       if (!allowed(access.ability, 'update', subject('Issue', issueSubject)))
-        throw refuse.forbidden();
+          throw new Denied({
+            action: 'issue_updated',
+            outcome: 'denied',
+            ...byCaller(caller),
+            target: { type: 'issue', id: current.id },
+            details: { key },
+          });
       if (input.version !== current.version) throw refuse.versionConflict(current.version);
 
       const differs = <T>(sent: T | undefined, stored: T): sent is T =>
@@ -310,7 +339,7 @@
               .where('id', '=', newType)
               .executeTakeFirst()
           : undefined,
-        newAssignee == null ? undefined : findAssignee(trx, newAssignee),
+          newAssignee == null ? undefined : findAssignee(trx, newAssignee, current.project_id),
       ]);
       const fields: Record<string, string> = {};
       if (newType !== undefined && !type) fields.typeId = 'unknown';
@@ -391,7 +428,8 @@
       const loaded = await this.load(trx, idIs(current.id));
       if (!loaded) throw new Error('The issue just updated cannot be read back.');
       return loaded.issue;
-    });
+      }),
+    );
   }
 
   // Moves the issue to a status the workflow reaches from its current one, with the resolution that status asks for, when `version` is still the stored one.
@@ -399,7 +437,9 @@
     const { caller } = access;
     const parsed = parseIssueKey(issueKey);
     if (!parsed) throw refuse.issueNotFound();
-    return this.db.transaction().execute(async (trx) => {
+    const key = `${parsed.projectKey}-${parsed.number}`;
+    return this.audit.refusals(() =>
+      this.db.transaction().execute(async (trx) => {
       const current = await trx
         .selectFrom('issue')
         .innerJoin('project', 'project.id', 'issue.project_id')
@@ -419,14 +459,20 @@
         .forNoKeyUpdate('issue')
         .executeTakeFirst();
       if (!current) throw refuse.issueNotFound();
-      await stillActive(trx, caller);
+        await stillActive(trx, access, current.project_id);
       const issueSubject = {
         id: current.id,
         projectId: current.project_id,
         projectVisibility: current.visibility as Visibility,
       };
       if (!allowed(access.ability, 'transition', subject('Issue', issueSubject)))
-        throw refuse.forbidden();
+          throw new Denied({
+            action: 'issue_transitioned',
+            outcome: 'denied',
+            ...byCaller(caller),
+            target: { type: 'issue', id: current.id },
+            details: { key },
+          });
       if (input.version !== current.version) throw refuse.versionConflict(current.version);
       if (input.toStatusId === current.status_id) throw refuse.sameStatus();
       const from = await trx
@@ -511,7 +561,8 @@
       const loaded = await this.load(trx, idIs(current.id));
       if (!loaded) throw new Error('The issue just moved cannot be read back.');
       return loaded.issue;
-    });
+      }),
+    );
   }
 
   // A key that is malformed, unknown, deleted, in a project the caller cannot see, or refused on the ability is not found.
@@ -1055,18 +1106,9 @@
   request_id: caller.requestId,
 });
 
-// Someone who can be assigned: an active person of the organisation.
-function findAssignee(trx: Kysely<DB>, userId: string) {
-  return trx
-    .selectFrom('user')
-    .innerJoin('role_binding', (join) =>
-      join
-        .onRef('role_binding.principal_id', '=', 'user.id')
-        .on('role_binding.principal_type', '=', 'user')
-        .on('role_binding.scope_type', '=', 'organisation'),
-    )
-    .select('user.id')
+// Someone who can be assigned in the project: an active person who can read it (decision 24). Anyone else answers like an unknown id.
+function findAssignee(trx: Kysely<DB>, userId: string, projectId: string) {
+  return readersOf(trx, projectIdIs(trx, projectId))
     .where('user.id', '=', userId)
-    .where('user.disabled_at', 'is', null)
     .executeTakeFirst();
 }
```

`ProjectService.create` and `TokenService.create`: `await stillActive(trx, caller)` becomes `await stillActive(trx, access)`.

Edge cases this task pins: each kind of loss and non-loss (`lostRights`), the refusal recorded once and after the rollback, a non-`Denied` error passing through untouched, an assignee who cannot read the project refused with the same body as an unknown id (decision 24), a stored assignee who lost access not refused on a save that does not touch the assignee (`differs()` as built; Step 1's `issues-update.e2e-spec.ts` case, which pins and does not fail first). Known and accepted: `lostRights` compares explicit bindings, not effective roles, so an Owner or Admin whose explicit project binding (a creator's, decision 9) is removed while their write waits is refused once although their effective role is still Admin; this matches decision 21's wording, the race is rare and a retry passes. Task 18 records it.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, the M3 and M5 races included (`mcp-security` "waits for a revoke that is being written", `issues-read` "waits for a disable").

Browser check: no UI change.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/access/still-active*.ts`, `apps/api/src/audit/**`, `apps/api/src/people/membership.service.ts`, `apps/api/src/issues/issue.service.ts`, `apps/api/src/projects/project.service.ts`, `apps/api/src/tokens/token.service.ts`, `apps/api/test/issues-{read,create,update}.e2e-spec.ts`. Suggested message: `feat(api): recheck bindings on every write, record refused issue commands, assign readers only`.

---

### Task 4: Projects with a role, a visibility and their creator's binding, and a project's people

**Files:**
- Modify: `packages/contracts/src/projects.ts`, `index.ts`, `mcp.ts` (the schema output without `role`) (+ `projects.spec.ts`), `apps/api/src/projects/project.service.ts`, `apps/api/src/projects/projects.controller.ts` (the people route), `apps/api/src/mcp/text.ts` (+ `text.spec.ts`), `apps/api/test/projects.e2e-spec.ts`, `apps/api/test/mcp-read.e2e-spec.ts`, `apps/api/test/token-auth.e2e-spec.ts`, `apps/api/test/mcp-eras.e2e-spec.ts`, the web fixtures of Step 4

**Interfaces:**
- Consumes: `projectRoleOf`, `readableProject`, `readersOf`, `projectIdIs`, `drifted`, `visibleProjectIds` (Task 2), `stillActive(trx, access)` (Task 3), `containsPattern`, `httpsImage`.
- Produces in `@wilco/contracts`: `visibility` on `projectSchema` (so on `Project`, `ProjectListItem`, `ProjectDetail`), `visibility` optional on `createProjectSchema`, `role: ProjectRole` on `ProjectListItem` and `ProjectDetail`, and the member, people and labels schemas Tasks 5 and 6 answer with (`projectMemberSchema`, `projectMemberListSchema`, `setProjectMemberSchema`, `projectPeopleSchema`, `LABELS_CAP`, `projectLabelsSchema`), exported from `index.ts`; `getProjectSchemaOutput` without `role` (decision 3 of this plan).
- Produces: `ProjectService.create` honouring `visibility` and inserting the creator's Admin binding (decisions 9, 10); `list` and `getSchema` answering `visibility` and `role`, failing loudly on drift (decision 5 of this plan); `ProjectService.people(access, key, query?)` and `GET /api/v1/projects/:key/people?query=` (decision 20, decision 11 of this plan).

- [ ] **Step 1: Write the failing tests**

In `projects.e2e-spec.ts`, the case that expected `{ visibility: 'unrecognized_keys' }` for `visibility: 'private'` becomes `{ visibility: 'invalid_value' }` for `visibility: 'secret'`; the create assertion `{ visibility: 'organisation', next_issue_number: 1, created_by: anna.userId }` stays (the default). The file shares one database across its cases in order, and "lists what the caller can see" and "hides a private project from a Member" assert exact key lists, so append these cases at the end of the describe, after "wants a session, and an origin for a change" (import `projectPeopleSchema` beside the other schemas):

```ts
it('creates a private project with the creator as its explicit Admin, and records the visibility', async () => {
  const created = await client(app, anna).post('/projects', { key: 'SEC', name: 'Secret', template: 'simple', visibility: 'private' }).expect(201);
  expect(created.body).toMatchObject({ key: 'SEC', visibility: 'private' });
  expect(await rows(sql`select role from role_binding where scope_type = 'project' and scope_id = ${created.body.id}::uuid and principal_id = ${anna.userId}`)).toEqual([{ role: 'Admin' }]);
  expect((await auditRows('project_created')).at(-1)?.details).toEqual({ key: 'SEC', template: 'simple', visibility: 'private' });
});
it('answers each caller their own role, and the visibility', async () => {
  const detail = (who: Person) => client(app, who).get('/projects/FLT').expect(200).then((r) => projectDetailSchema.parse(r.body));
  expect([(await detail(anna)).role, (await detail(piotr)).role, (await detail(piotr)).visibility]).toEqual(['Admin', 'Member', 'organisation']);
  const list = projectListSchema.parse((await client(app, piotr).get('/projects').expect(200)).body);
  expect(list.map((p) => [p.key, p.role, p.visibility])).toContainEqual(['FLT', 'Member', 'organisation']);
});
it('shows a Member a private project with the role of their binding', async () => {
  const sec = (await client(app, anna).post('/projects', { key: 'LAB2', name: 'Lab', template: 'simple', visibility: 'private' }).expect(201)).body.id;
  await rows(sql`insert into role_binding (org_id, principal_type, principal_id, scope_type, scope_id, role) select o.id, 'user', ${piotr.userId}::uuid, 'project', ${sec}::uuid, 'Viewer' from organisation o`);
  expect(projectDetailSchema.parse((await client(app, piotr).get('/projects/LAB2').expect(200)).body).role).toBe('Viewer');
});
```

(with the file's `app`, `anna`, `piotr` and `Person` names; the M3 case "hides a private project from a Member as if it did not exist" stays as it is).

In `projects.e2e-spec.ts`, lines 153 to 155 raise Piotr to Admin, let him create LAB, and lower him back with `update role_binding set role = … where principal_id = …`. From this task he holds LAB's creator binding, and any binding makes him a reader of LAB once the later case makes it private. Add `and scope_type = 'organisation'` to both updates (so the second does not turn his LAB binding into a Member one) and remove the binding after them:

```ts
await rows(sql`update role_binding set role = 'Admin' where principal_id = ${piotr.userId} and scope_type = 'organisation'`);
await create(piotr, { key: 'LAB', name: 'Lab', template: 'simple' }).expect(201);
await rows(sql`update role_binding set role = 'Member' where principal_id = ${piotr.userId} and scope_type = 'organisation'`);
// LAB's creator binding (decision 9) would keep Piotr reading LAB once a later case makes it private: he must be a plain Member there.
await rows(sql`delete from role_binding where principal_id = ${piotr.userId} and scope_type = 'project'`);
```

`project-list.e2e-spec.ts` passes unchanged (its items are matched partially; checked); add `visibility: 'organisation'` and `role` (`'Admin'` for Anna, `'Member'` for Piotr) to one expected item to pin them.

In `token-auth.e2e-spec.ts`, "finds only a live token of an active person": `startFleet()` creates FLT through the API, so Anna also holds FLT's creator binding; the expected `bindings` becomes `expect.arrayContaining([expect.objectContaining({ scopeType: 'organisation', role: 'Owner' })])`.

In `mcp-eras.e2e-spec.ts`, "takes rights away on the next call once the owner is demoted": Jan (already made an Owner at the start of the case) creates SEC and its issue, `client(f.app, jan).post('/projects', …)` and `client(f.app, jan).post('/projects/SEC/issues', …)`, with the comment "Jan creates SEC, so its creator's binding (milestone 6) is his: Anna reads it only as an Owner."; the rest stays.

Add `issue-filters.e2e-spec.ts`'s people case here, at the end of `projects.e2e-spec.ts` with the others:

```ts
it('answers the people who can read a project, by name and without email', async () => {
  const people = await client(app, piotr).get('/projects/FLT/people').expect(200);
  for (const person of people.body as object[]) expect(Object.keys(person).sort()).toEqual(['id', 'image', 'name']);
  expect(projectPeopleSchema.parse(people.body).map((p) => p.name)).toEqual(['Anna K.', 'Piotr']);
  expect(projectPeopleSchema.parse((await client(app, piotr).get('/projects/FLT/people?query=pio').expect(200)).body).map((p) => p.name)).toEqual(['Piotr']);
  await client(app, piotr).get('/projects/FLT/people?q=x').expect(400);
});
```

In `mcp-read.e2e-spec.ts`, "describes a project, its key in any case" (both eras) parses with `projectDetailSchema`, which requires `role` from this task and throws: import `getProjectSchemaOutput` instead of `projectDetailSchema`, then

```ts
expect(Object.keys(result.structured ?? {})).not.toContain('role');
expect(getProjectSchemaOutput.parse(result.structured)).toMatchObject({
  visibility: 'organisation',
  key: 'FLT',
  types: [{ name: 'Task' }, { name: 'Bug' }, { name: 'Epic' }],
});
```

In `packages/contracts/src/projects.spec.ts`, the fixtures of `projectListItemSchema` and `projectDetailSchema` gain `visibility` and `role`; add a case that `createProjectSchema` takes a missing visibility and refuses `'secret'`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/contracts test; pnpm --filter @wilco/api test:e2e projects project-list mcp-read token-auth mcp-eras`
Expected: FAIL: `visibility` is an unknown key, no `role`, no people route.

- [ ] **Step 3: Implement**

`packages/contracts/src/projects.ts`, hunks 2 to 5 (hunk 1 was Task 2's):

```diff
--- a/packages/contracts/src/projects.ts
+++ b/packages/contracts/src/projects.ts
@@ -20,6 +28,8 @@
   template: templateNameSchema,
   // One sentence under the name. The API stores an empty one as null.
   description: z.optional(z.string().check(z.trim(), z.maxLength(200), storable())),
+  // Chosen once, here; changing it is project settings (milestone 7). The API takes a missing one as `organisation`.
+  visibility: z.optional(visibilitySchema),
 });
 export type CreateProject = z.infer<typeof createProjectSchema>;
 
@@ -28,6 +38,7 @@
   key: projectKeySchema,
   name: z.string(),
   description: z.nullable(z.string()),
+  visibility: visibilitySchema,
 });
 export type Project = z.infer<typeof projectSchema>;
 
@@ -37,14 +48,14 @@
 
 // No total that grows with the data: only the caller's open issues are counted, and only up to ASSIGNED_CAP (the web shows 99+ for it).
 export const projectListItemSchema = z.extend(projectSchema, {
-  // deprecated: removed when the web project list is rewritten (wave A web task)
-  openIssueCount: count(),
   assignedToMe: count().check(z.maximum(ASSIGNED_CAP)),
   // History rows per UTC day, oldest first; the last entry is today.
   activity: z.array(count()).check(z.length(ACTIVITY_DAYS)),
   lastChangeAt: z.nullable(z.iso.datetime()),
   // Distinct people who wrote history in the last 30 days, most recent first.
   recentActors: z.array(personRefSchema).check(z.maxLength(3)),
+  // The caller's effective role here, so the web can hide what the server would refuse.
+  role: projectRoleSchema,
 });
 export type ProjectListItem = z.infer<typeof projectListItemSchema>;
 export const projectListSchema = z.array(projectListItemSchema);
@@ -80,5 +91,24 @@
   types: z.array(issueTypeSchema),
   statuses: z.array(statusSchema),
   transitions: z.array(transitionSchema),
+  role: projectRoleSchema,
 });
 export type ProjectDetail = z.infer<typeof projectDetailSchema>;
+
+// A project's explicit role bindings (decision 40). `email` only for an organisation Owner or Admin (decision 35).
+export const projectMemberSchema = z.object({
+  person: personRefSchema,
+  email: z.optional(z.email()),
+  role: projectRoleSchema,
+  disabledAt: z.nullable(z.iso.datetime()),
+});
+export type ProjectMember = z.infer<typeof projectMemberSchema>;
+export const projectMemberListSchema = z.array(projectMemberSchema);
+export const setProjectMemberSchema = z.strictObject({ role: projectRoleSchema });
+export type SetProjectMember = z.infer<typeof setProjectMemberSchema>;
+
+// The people who can read a project, for its assignee picker and filter (decision 20).
+export const projectPeopleSchema = z.array(personRefSchema);
+// The distinct labels of a project's live issues, in their most common spelling, sorted, at most LABELS_CAP (decision 46).
+export const LABELS_CAP = 200;
+export const projectLabelsSchema = z.array(z.string()).check(z.maxLength(LABELS_CAP));
```

Hunk 4 also removes `openIssueCount`: skip that line if wave A's G4 already removed it (Task 0 says). `index.ts` exports the new names (`LABELS_CAP`, `projectLabelsSchema`, `projectMemberListSchema`, `projectMemberSchema`, `projectPeopleSchema`, `setProjectMemberSchema`, `ProjectMember`, `SetProjectMember`), hunks 1 and 2 of:

```diff
--- a/packages/contracts/src/index.ts
+++ b/packages/contracts/src/index.ts
@@ -22,6 +22,7 @@
 export {
   ACTIVITY_DAYS,
   ASSIGNED_CAP,
+  LABELS_CAP,
   PROJECT_KEY,
   createProjectSchema,
   issueTypeSchema,
@@ -29,21 +30,32 @@
   projectKeySchema,
   projectListItemSchema,
   projectListSchema,
+  projectLabelsSchema,
+  projectMemberListSchema,
+  projectMemberSchema,
+  projectPeopleSchema,
+  projectRoleSchema,
   projectSchema,
+  setProjectMemberSchema,
   statusCategorySchema,
   statusSchema,
   storable,
   templateNameSchema,
   transitionSchema,
+  visibilitySchema,
   type CreateProject,
   type IssueType,
   type Project,
   type ProjectDetail,
   type ProjectListItem,
+  type ProjectMember,
+  type ProjectRole,
+  type SetProjectMember,
   type Status,
   type StatusCategory,
   type TemplateName,
   type Transition,
+  type Visibility,
 } from './projects.js';
 export {
   ISSUE_KEY,
```

`packages/contracts/src/mcp.ts`, hunk 3:

```diff
--- a/packages/contracts/src/mcp.ts
+++ b/packages/contracts/src/mcp.ts
@@ -85,7 +120,8 @@
     z.object({ key: z.string(), name: z.string(), description: z.nullable(z.string()) }),
   ),
 });
-export const getProjectSchemaOutput = projectDetailSchema;
+// The caller's role is the web's hint; an assistant learns its rights from the tools it is offered.
+export const getProjectSchemaOutput = z.omit(projectDetailSchema, { role: true });
 export const searchIssuesOutput = z.object({
   issues: z.array(issueListItemSchema),
   nextCursor: z.nullable(z.string()),
```

`apps/api/src/mcp/text.ts` (and the fixture of `text.spec.ts` becomes `Omit<ProjectDetail, 'role'>` with `visibility: 'organisation'`):

```diff
--- a/apps/api/src/mcp/text.ts
+++ b/apps/api/src/mcp/text.ts
@@ -76,7 +76,7 @@
 }
 
 // A project's schema as the model reads it: types, statuses with their category and resolutions, moves, priorities and sizes.
-export function schemaLines(project: ProjectDetail): string {
+export function schemaLines(project: Omit<ProjectDetail, 'role'>): string {
   const names = new Map(project.statuses.map((status) => [status.id, oneLine(status.name)]));
   const { transitions } = project;
   const anyToAny =
```

`apps/api/src/projects/project.service.ts`:

```diff
--- a/apps/api/src/projects/project.service.ts
+++ b/apps/api/src/projects/project.service.ts
@@ -6,17 +6,24 @@
   type CreateProject,
   type IssueType,
   type PersonRef,
-  PROJECT_KEY,
   type Project,
   type ProjectDetail,
   type ProjectListItem,
+  type ProjectRole,
   type StatusCategory,
 } from '@wilco/contracts';
 import { type Kysely, sql } from 'kysely';
-import { allowed, type ProjectSubject } from '../access/ability.js';
+import { allowed, projectRoleOf, type ProjectSubject } from '../access/ability.js';
 import type { Access } from '../access/access.js';
 import { stillActive } from '../access/still-active.js';
-import { visibleProjectIds } from '../access/visible-projects.js';
+import {
+  drifted,
+  projectIdIs,
+  readableProject,
+  readersOf,
+  visibleProjectIds,
+} from '../access/visible-projects.js';
+import { containsPattern } from '../db/like.js';
 import { AuditLogService, byCaller } from '../audit/audit-log.service.js';
 import { KYSELY } from '../db/db.module.js';
 import type { DB } from '../db/db.types.js';
@@ -29,7 +36,6 @@
   forbidden,
   keyTaken: () =>
     apiError(409, 'project_key_taken', 'This key is already used by another project.'),
-  notFound: () => apiError(404, 'project_not_found', 'Project not found'),
 };
 
 @Injectable()
@@ -39,16 +45,11 @@
     private readonly audit: AuditLogService,
   ) {}
 
-  // Creates the project and copies its template's rows in one transaction. The ability is checked before the key, so a Member learns nothing about which keys exist.
+  // Creates the project, its creator's explicit Admin binding (decision 9) and its template's rows in one transaction. The ability is checked before the key, so a Member learns nothing about which keys exist.
   async create(access: Access, input: CreateProject): Promise<Project> {
     const { caller } = access;
-    if (
-      !allowed(
-        access.ability,
-        'create',
-        subject('Project', { id: 'new', visibility: 'organisation' }),
-      )
-    ) {
+    const visibility = input.visibility ?? 'organisation';
+    if (!allowed(access.ability, 'create', subject('Project', { id: 'new', visibility }))) {
       await this.audit.record({
         action: 'project_created',
         outcome: 'denied',
@@ -59,21 +60,36 @@
     }
     const template = TEMPLATES[input.template];
     return this.db.transaction().execute(async (trx) => {
-      await stillActive(trx, caller);
+      await stillActive(trx, access);
 
-      const project = await trx
+      const orgId = await organisationId(trx);
+      const inserted = await trx
         .insertInto('project')
         .values({
-          org_id: await organisationId(trx),
+          org_id: orgId,
           key: input.key,
           name: input.name,
           description: input.description || null,
+          visibility,
           created_by: caller.userId,
         })
         .onConflict((conflict) => conflict.columns(['org_id', 'key']).doNothing())
         .returning(['id', 'key', 'name', 'description'])
         .executeTakeFirst();
-      if (!project) throw refuse.keyTaken();
+      if (!inserted) throw refuse.keyTaken();
+      const project = { ...inserted, visibility };
+      await trx
+        .insertInto('role_binding')
+        .values({
+          org_id: orgId,
+          principal_type: 'user',
+          principal_id: caller.userId,
+          scope_type: 'project',
+          scope_id: project.id,
+          role: 'Admin',
+          created_by: caller.userId,
+        })
+        .execute();
 
       await trx
         .insertInto('issue_type')
@@ -113,7 +129,7 @@
           outcome: 'success',
           ...byCaller(caller),
           target: { type: 'project', id: project.id },
-          details: { key: input.key, template: input.template },
+          details: { key: input.key, template: input.template, visibility },
         },
         trx,
       );
@@ -131,7 +147,6 @@
       name: string;
       description: string | null;
       visibility: ProjectSubject['visibility'];
-      openIssueCount: number;
       assignedToMe: number;
       activity: number[];
       lastChangeAt: Date | null;
@@ -139,8 +154,6 @@
     }>`
       with today as (select (now() at time zone 'UTC')::date as day)
       select p.id, p.key, p.name, p.description, p.visibility,
-        (select count(*)::int from issue i
-          where i.project_id = p.id and i.resolved_at is null and i.deleted_at is null) as "openIssueCount",
         (select count(*)::int from (
           select 1 from issue i join status s on s.id = i.status_id
           where i.assignee_id = ${access.caller.userId} and i.project_id = p.id
@@ -167,20 +180,13 @@
       where p.id in (${visibleProjectIds(this.db, access)})
       order by "lastChangeAt" desc nulls last, lower(p.name), p.key
     `.execute(this.db);
-    return rows
-      .filter((row) =>
-        allowed(
-          access.ability,
-          'read',
-          subject('Project', { id: row.id, visibility: row.visibility }),
-        ),
-      )
-      .map((row) => ({
+    return rows.map((row) => ({
         id: row.id,
         key: row.key,
         name: row.name,
         description: row.description,
-        openIssueCount: row.openIssueCount,
+      visibility: row.visibility,
+      role: readRole(access, { id: row.id, visibility: row.visibility }),
         assignedToMe: row.assignedToMe,
         activity: row.activity,
         lastChangeAt: row.lastChangeAt?.toISOString() ?? null,
@@ -192,27 +198,26 @@
       }));
   }
 
+  // The people who can read a readable project (decision 20), by name, for its assignee picker and filter: who the server would accept as assignee. `query` keeps those whose name contains it. No email. ponytail: unpaged, like the people list (about 2,000 people).
+  async people(access: Access, key: string, query?: string): Promise<PersonRef[]> {
+    const project = await readableProject(this.db, access, key);
+    const rows = await readersOf(this.db, projectIdIs(this.db, project.id))
+      .$if(query !== undefined, (q) => q.where('user.name', 'ilike', containsPattern(query ?? '')))
+      .orderBy('user.name')
+      .orderBy('user.id')
+      .execute();
+    return rows.map((row) => ({ id: row.id, name: row.name, image: httpsImage(row.image) }));
+  }
+
   // The project's types and statuses by position, and its transitions by the position of their target. One the caller cannot see answers like one that does not exist.
   async getSchema(access: Access, key: string): Promise<ProjectDetail> {
-    if (!PROJECT_KEY.test(key)) throw refuse.notFound(); // a key that cannot exist, a NUL included, never reaches the database
-    const project = await this.db
+    const found = await readableProject(this.db, access, key);
+    const { description } = await this.db
       .selectFrom('project')
-      .select(['id', 'key', 'name', 'description', 'visibility'])
-      .where('key', '=', key)
-      .where('id', 'in', visibleProjectIds(this.db, access))
-      .executeTakeFirst();
-    if (
-      !project ||
-      !allowed(
-        access.ability,
-        'read',
-        subject('Project', {
-          id: project.id,
-          visibility: project.visibility as ProjectSubject['visibility'],
-        }),
-      )
-    )
-      throw refuse.notFound();
+      .select('description')
+      .where('id', '=', found.id)
+      .executeTakeFirstOrThrow();
+    const project = { ...found, description };
 
     const [types, statuses, transitions] = await Promise.all([
       this.db
@@ -241,6 +246,8 @@
       key: project.key,
       name: project.name,
       description: project.description,
+      visibility: project.visibility,
+      role: readRole(access, project),
       types: types.map((type) => ({ ...type, level: type.level as IssueType['level'] })),
       statuses: statuses.map((status) => ({
         ...status,
@@ -255,3 +262,11 @@
     };
   }
 }
+
+// The caller's role in a project the SQL filter let through. The ability refusing it, or no role, means the SQL and the rules have drifted: fail loudly, never drop or show the row (decision 25).
+function readRole(access: Access, project: ProjectSubject): ProjectRole {
+  const role = projectRoleOf(access.bindings, project);
+  if (role === null || !allowed(access.ability, 'read', subject('Project', { ...project })))
+    throw drifted('project', project.id);
+  return role;
+}
```

`ProjectsController` gains the people route (the whole file as it ends up is in Task 5):

```ts
const peopleQuery = z.strictObject({ query: z.string().trim().min(1).max(100).optional() });

@Get(':key/people')
people(
  @CurrentAccess() access: Access,
  @Param('key') key: string,
  @Query(new ZodPipe(peopleQuery)) query: z.infer<typeof peopleQuery>,
): Promise<PersonRef[]> {
  return this.projects.people(access, key, query.query);
}
```

Edge cases this task pins: a missing visibility is `organisation`, an unknown one 422; a creator who is later lowered or whose project is made private by hand keeps reading it through the creator's binding (the reason `projects`, `token-auth` and `mcp-eras` change); the creator's binding is written in the create's transaction (a refused or clashing create writes none); each caller sees their own role (Owner and Admin `Admin`, a Member `Member` in an organisation project and their binding's role in a private one); a list row the ability refuses after the SQL let it through is a 500, never a dropped row; the people of a project hold no email and no disabled person; `?q=` (an unknown key) 400; the MCP schema without `role`.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm run ci`
Expected: all pass. The web's project fixtures need the new fields from here on, or the contracts' parsers turn them into `ok: false`: every `Project` body (the answer of `POST /projects`) gains `visibility: 'organisation'`, and every `ProjectListItem` and `ProjectDetail` gains `visibility: 'organisation'` and `role: 'Admin'`. Found by `grep -rlE "ProjectListItem|ProjectDetail|projectSchema|projectListSchema|projectDetailSchema|'POST /projects'|'GET /projects" apps/web/src --include='*.spec.ts' --include='testing.ts'` in the web tree as this plan was written: `api/api-client.spec.ts` (the `fleet` body, parsed with `projectSchema`), `projects/projects.store.spec.ts` (the POST body near line 60 and the list), `projects/new-project-page.spec.ts` (the 201 bodies), `projects/project-list.spec.ts` (`FLT`, `OPS`), `projects/project-list-page.spec.ts`, `shell/project-switcher.spec.ts`, `issues/testing.ts` (`FLEET`, which `issue-page.spec.ts`, `issue.store.spec.ts`, `issue-list-page.spec.ts`, `app.spec.ts` and `app.config.spec.ts` use). Run the grep again: wave A may have moved files.

Browser check: no UI change beyond the fixtures (the web ignores the new fields until Task 12).

- [ ] **Step 5: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/src/projects/**`, `apps/api/src/mcp/text*.ts`, `apps/api/test/{projects,project-list,mcp-read,token-auth,mcp-eras}.e2e-spec.ts`, the web fixtures named above. Suggested message: `feat(api): private projects at creation, the creator as Admin, each caller's role, a project's people`.

---

### Task 5: Project members: list, add or change, remove

**Files:**
- Create: `apps/api/src/projects/project-members.service.ts`, `apps/api/test/project-members.e2e-spec.ts`
- Modify: `apps/api/src/projects/projects.controller.ts`, `apps/api/src/app.module.ts`, `apps/api/src/tokens/token.service.ts` (`revokeLimitedTo`), `apps/api/src/people/membership.service.ts` (one comment), `apps/api/test/support/http.ts`

**Interfaces:**
- Consumes: `readableProject`, `visibleProjectIds` (Task 2), `liveBindings` (Task 3), `defineAbilityFor`, `allowed`, `highestRole`, `AuditLogService.refusals`, `Denied`, `byCaller` (Task 3), `validationFailed`, `apiError`, `organisationId`, `httpsImage`, the member schemas (Task 4), `TokenService`.
- Produces: `ProjectMembersService.list(access, key)`, `put(access, key, userId, role)`, `remove(access, key, userId)`; `GET /api/v1/projects/:key/members` (Project `read`), `PUT /api/v1/projects/:key/members/:userId { role }` (Project `administer`, 200 with the member), `DELETE /api/v1/projects/:key/members/:userId` (Project `administer`, 204, also when absent) (decision 40); `TokenService.revokeLimitedTo(trx, userId, projectId): Promise<number>` (decision 32); `client(app, who).put(path, body)` and `.delete(path)` in test support.

- [ ] **Step 1: Write the failing test**

```ts
import { projectMemberListSchema, projectMemberSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, connect, one, rows, TEST_MIGRATION_URL } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { tokenFor } from './support/mcp.js';

describe('project members', () => {
  let f: Fleet;
  let jan: Person; // organisation Admin
  let tom: Person; // organisation Member
  let sec: string; // the private project's id
  const as = (who: Person) => client(f.app, who);
  const members = async (who: Person, key = 'SEC') =>
    projectMemberListSchema
      .parse((await as(who).get(`/projects/${key}/members`).expect(200)).body)
      .map((m) => [m.person.name, m.role]);
  const bindingOf = async (who: Person) =>
    (
      await rows(
        sql<{
          role: string;
        }>`select role from role_binding where principal_id = ${who.userId} and scope_id = ${sec}::uuid`,
      )
    )[0]?.role ?? null;

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await rows(sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId}`);
    sec = (
      await as(f.anna)
        .post('/projects', {
          key: 'SEC',
          name: 'Secret',
          template: 'simple',
          visibility: 'private',
        })
        .expect(201)
    ).body.id;
  });
  afterAll(() => f.app.close());

  it('starts with the creator as the explicit Admin', async () => {
    expect(await members(f.anna)).toEqual([['Anna K.', 'Admin']]);
  });
  it('lets an Admin add, change and keep a member, recording each change once', async () => {
    const before = (await auditRows()).length;
    const added = await as(f.anna)
      .put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Viewer' })
      .expect(200);
    expect(projectMemberSchema.parse(added.body)).toMatchObject({
      person: { name: 'Piotr' },
      role: 'Viewer',
      disabledAt: null,
    });
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200); // the same role: nothing written
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Member' }).expect(200);
    const entries = (await auditRows()).slice(before);
    expect(
      entries.map((e) => [e.action, e.outcome, e.target_type, e.target_id, e.details]),
    ).toEqual([
      [
        'project_member_added',
        'success',
        'user',
        f.piotr.userId,
        { projectId: sec, role: 'Viewer' },
      ],
      [
        'project_member_role_changed',
        'success',
        'user',
        f.piotr.userId,
        { projectId: sec, from: 'Viewer', to: 'Member' },
      ],
    ]);
  });
  it('shows emails to organisation Owners and Admins only', async () => {
    const raw = async (who: Person) =>
      (await as(who).get('/projects/SEC/members').expect(200)).body as object[];
    expect((await raw(jan)).every((m) => 'email' in m)).toBe(true);
    expect((await raw(f.piotr)).some((m) => 'email' in m)).toBe(false);
  });
  it('refuses a reader without administer with 403 and records it; hides the project from a stranger with 404 and records nothing', async () => {
    const before = (await auditRows()).length;
    const refused = await as(f.piotr)
      .put(`/projects/SEC/members/${tom.userId}`, { role: 'Viewer' })
      .expect(403);
    expect(refused.body.code).toBe('forbidden');
    await as(f.piotr).delete(`/projects/SEC/members/${f.anna.userId}`).expect(403);
    const hidden = await as(tom)
      .put(`/projects/SEC/members/${tom.userId}`, { role: 'Admin' })
      .expect(404);
    const missing = await as(tom)
      .put(`/projects/NOPE/members/${tom.userId}`, { role: 'Admin' })
      .expect(404);
    expect(hidden.body).toEqual(missing.body);
    await as(tom).get('/projects/SEC/members').expect(404);
    const entries = (await auditRows()).slice(before);
    expect(entries.map((e) => [e.action, e.outcome, e.actor_id, e.details])).toEqual([
      ['project_member_added', 'denied', f.piotr.userId, { projectId: sec, role: 'Viewer' }],
      ['project_member_removed', 'denied', f.piotr.userId, { projectId: sec, role: 'Admin' }],
    ]);
    expect(await bindingOf(tom)).toBeNull();
  });
  it('lets an organisation Admin administer a private project without a binding', async () => {
    await as(jan).put(`/projects/SEC/members/${tom.userId}`, { role: 'Viewer' }).expect(200);
    await as(jan).delete(`/projects/SEC/members/${tom.userId}`).expect(204);
    await as(jan).delete(`/projects/SEC/members/${tom.userId}`).expect(204); // nothing left: still 204
  });
  it.each([['an unknown id', '019aa0c0-0000-7000-8000-00000000dead']])(
    'answers 422 userId unknown for %s',
    async (_name, id) => {
      const response = await as(f.anna)
        .put(`/projects/SEC/members/${id}`, { role: 'Viewer' })
        .expect(422);
      expect(response.body.fields).toEqual({ userId: 'unknown' });
    },
  );
  it('answers 422 for a person without an organisation role, the same as an unknown one', async () => {
    const ada = await signInAs(f.app, 'ada@example.com', 'Ada');
    await rows(sql`delete from role_binding where principal_id = ${ada.userId}`);
    const response = await as(f.anna)
      .put(`/projects/SEC/members/${ada.userId}`, { role: 'Viewer' })
      .expect(422);
    expect(response.body.fields).toEqual({ userId: 'unknown' });
  });
  it('answers 422 for a disabled person, the same as an unknown one', async () => {
    await rows(sql`update "user" set disabled_at = now() where id = ${tom.userId}`);
    try {
      const response = await as(f.anna)
        .put(`/projects/SEC/members/${tom.userId}`, { role: 'Viewer' })
        .expect(422);
      expect(response.body.fields).toEqual({ userId: 'unknown' });
    } finally {
      await rows(sql`update "user" set disabled_at = null where id = ${tom.userId}`);
    }
  });
  it('refuses a role that is not a project role, and an id that is not a uuid', async () => {
    expect(
      (await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Owner' }).expect(422))
        .body.fields,
    ).toEqual({ role: 'invalid_value' });
    await as(f.anna).put('/projects/SEC/members/not-a-uuid', { role: 'Viewer' }).expect(400);
  });
  it('allows removing the last explicit Admin: organisation Owners and Admins still administer it', async () => {
    await as(f.anna).delete(`/projects/SEC/members/${f.anna.userId}`).expect(204);
    await as(f.anna).put(`/projects/SEC/members/${f.anna.userId}`, { role: 'Admin' }).expect(200);
  });
  it('revokes the tokens limited to the project when a removal ends access, and only those', async () => {
    await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Member' }).expect(200);
    const limited = await tokenFor(f.app, tom, { scope: 'issues:write', projectIds: [sec] });
    const both = await tokenFor(f.app, tom, { projectIds: [sec, f.fleet.id] });
    const open = await tokenFor(f.app, tom);
    const before = (await auditRows('project_member_removed')).length;
    await as(f.anna).delete(`/projects/SEC/members/${tom.userId}`).expect(204);
    const revoked = await rows(
      sql<{
        id: string;
      }>`select id from api_token where user_id = ${tom.userId} and revoked_at is not null order by id`,
    );
    expect(revoked.map((t) => t.id).sort()).toEqual([limited.token.id, both.token.id].sort());
    expect(revoked.map((t) => t.id)).not.toContain(open.token.id);
    expect((await auditRows('project_member_removed')).slice(before).map((e) => e.details)).toEqual(
      [{ projectId: sec, role: 'Member', tokensRevoked: 2 }],
    );
  });
  it('revokes nothing when the person keeps access (an Admin, or an organisation project)', async () => {
    const janToken = await tokenFor(f.app, jan, { projectIds: [sec] });
    await as(f.anna).put(`/projects/SEC/members/${jan.userId}`, { role: 'Viewer' }).expect(200);
    await as(f.anna).delete(`/projects/SEC/members/${jan.userId}`).expect(204);
    const piotrToken = await tokenFor(f.app, f.piotr, { projectIds: [f.fleet.id] });
    await as(f.anna).put(`/projects/FLT/members/${f.piotr.userId}`, { role: 'Admin' }).expect(200);
    await as(f.anna).delete(`/projects/FLT/members/${f.piotr.userId}`).expect(204);
    expect(
      await rows(
        sql`select 1 from api_token where id in (${janToken.token.id}, ${piotrToken.token.id}) and revoked_at is not null`,
      ),
    ).toEqual([]);
  });
  it('runs two Admins removing each other one after the other: the second is refused', async () => {
    await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Admin' }).expect(200);
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Admin' }).expect(200);
    const [a, b] = await Promise.all([
      as(tom).delete(`/projects/SEC/members/${f.piotr.userId}`),
      as(f.piotr).delete(`/projects/SEC/members/${tom.userId}`),
    ]);
    // The loser can no longer read the private project: 404, not recorded as a refusal.
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([204, 404]);
  });
  it('waits for a write of the person that holds their token and binding, then removes without a deadlock', async () => {
    // A write's stillActive holds the token row, then the binding row, for share. The removal must take the token rows before the binding (Global Constraints), or the two would deadlock.
    await as(f.anna).put(`/projects/SEC/members/${tom.userId}`, { role: 'Member' }).expect(200);
    const token = await tokenFor(f.app, tom, { scope: 'issues:write', projectIds: [sec] });
    const db = connect(TEST_MIGRATION_URL);
    const write = await db.startTransaction().execute();
    try {
      await sql`select 1 from api_token where id = ${token.token.id} for share`.execute(write);
      const removal = as(f.anna)
        .delete(`/projects/SEC/members/${tom.userId}`)
        .then((r) => r.status);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await sql`select 1 from role_binding where principal_id = ${tom.userId} and scope_id = ${sec}::uuid for share`.execute(
        write,
      );
      await write.commit().execute();
      expect(await removal).toBe(204);
    } finally {
      await db.destroy();
    }
    expect(await bindingOf(tom)).toBeNull();
    expect(
      (
        await one(
          sql<{
            revoked: boolean;
          }>`select revoked_at is not null as revoked from api_token where id = ${token.token.id}`,
        )
      ).revoked,
    ).toBe(true);
  });
  it('waits for an organisation role change in flight, and revokes by the role it committed', async () => {
    // Jan, an organisation Admin with a binding in SEC, is demoted to Member while an Admin removes that binding. The removal waits on the organisation row, then reads Member: the removal ends his access, so his token limited to SEC is revoked.
    await as(f.anna).put(`/projects/SEC/members/${jan.userId}`, { role: 'Viewer' }).expect(200);
    const token = await tokenFor(f.app, jan, { projectIds: [sec] });
    const db = connect(TEST_MIGRATION_URL);
    const change = await db.startTransaction().execute();
    try {
      await sql`select id from organisation for no key update`.execute(change);
      await sql`update role_binding set role = 'Member' where principal_id = ${jan.userId} and scope_type = 'organisation'`.execute(
        change,
      );
      const removal = as(f.anna)
        .delete(`/projects/SEC/members/${jan.userId}`)
        .then((r) => r.status);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await change.commit().execute();
      expect(await removal).toBe(204);
    } finally {
      await db.destroy();
      await rows(
        sql`update role_binding set role = 'Admin' where principal_id = ${jan.userId} and scope_type = 'organisation'`,
      );
    }
    expect(
      (
        await one(
          sql<{
            revoked: boolean;
          }>`select revoked_at is not null as revoked from api_token where id = ${token.token.id}`,
        )
      ).revoked,
    ).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/api test:e2e project-members`
Expected: FAIL: the member routes answer 404 (no route), `put` is not a function of `client`.

- [ ] **Step 3: Implement**

`apps/api/test/support/http.ts`:

```diff
--- a/apps/api/test/support/http.ts
+++ b/apps/api/test/support/http.ts
@@ -13,7 +13,7 @@
 
 // Sends to `/api/v1` + `path` as the person, from wilco's own origin.
 export function client(app: INestApplication, who: Person) {
-  const send = (method: 'get' | 'post' | 'patch', path: string) =>
+  const send = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string) =>
     request(app.getHttpServer())
       [method](`/api/v1${path}`)
       .set('Cookie', who.cookie)
@@ -22,6 +22,8 @@
     get: (path: string): request.Test => send('get', path),
     post: (path: string, body?: object): request.Test => send('post', path).send(body),
     patch: (path: string, body?: object): request.Test => send('patch', path).send(body),
+    put: (path: string, body?: object): request.Test => send('put', path).send(body),
+    delete: (path: string): request.Test => send('delete', path),
   };
 }
 
```

New file:

```ts
import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  PROJECT_KEY,
  type ProjectMember,
  type ProjectRole,
  projectRoleSchema,
} from '@wilco/contracts';
import type { Kysely, Transaction } from 'kysely';
import {
  administersAll,
  allowed,
  defineAbilityFor,
  type ProjectSubject,
} from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import { projectNotFound, readableProject, visibleProjectIds } from '../access/visible-projects.js';
import { type AuditEntry, AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { validationFailed } from '../http/api-error.js';
import { httpsImage } from '../people/https-image.js';
import { TokenService } from '../tokens/token.service.js';

type LockedProject = { id: string; key: string; visibility: ProjectSubject['visibility'] };

// The explicit project bindings and their rows, with only the columns the contract lists.
const members = (db: Kysely<DB>, projectId: string) =>
  db
    .selectFrom('role_binding as b')
    .innerJoin('user', 'user.id', 'b.principal_id')
    .select(['user.id', 'user.name', 'user.image', 'user.email', 'user.disabled_at', 'b.role'])
    .where('b.principal_type', '=', 'user')
    .where('b.scope_type', '=', 'project')
    .where('b.scope_id', '=', projectId)
    .where('user.kind', '=', 'internal');
type MemberRow = Awaited<ReturnType<ReturnType<typeof members>['executeTakeFirstOrThrow']>>;

// `withEmail` only for an organisation Owner or Admin (decision 35).
const toMember = (row: MemberRow, withEmail: boolean): ProjectMember => ({
  person: { id: row.id, name: row.name, image: httpsImage(row.image) },
  ...(withEmail ? { email: row.email } : {}),
  role: projectRoleSchema.parse(row.role),
  disabledAt: row.disabled_at?.toISOString() ?? null,
});

// A project's explicit role bindings (decision 40): who has one, add or change one, remove one. Session only (tokens never administer). Hidden or missing projects are 404 and never recorded; a reader without `administer` is 403 and recorded (decision 23).
@Injectable()
export class ProjectMembersService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
    private readonly tokens: TokenService,
  ) {}

  // By name. ponytail: unpaged; a project has tens of explicit members, not thousands.
  async list(access: Access, key: string): Promise<ProjectMember[]> {
    const project = await readableProject(this.db, access, key);
    const rows = await members(this.db, project.id)
      .orderBy('user.name')
      .orderBy('user.id')
      .execute();
    return rows.map((row) => toMember(row, administersAll(access.bindings)));
  }

  // Adds the person with the role, or changes their role; the same role again writes nothing. The person must be internal, active and hold an organisation role (422 `userId: unknown` otherwise, the same for an id that does not exist).
  put(access: Access, key: string, userId: string, role: ProjectRole): Promise<ProjectMember> {
    // What the entry says, refused or done.
    const change = (
      from: ProjectRole | null,
      project: LockedProject,
    ): Pick<AuditEntry, 'action' | 'details'> =>
      from === null
        ? { action: 'project_member_added', details: { projectId: project.id, role } }
        : {
            action: 'project_member_role_changed',
            details: { projectId: project.id, from, to: role },
          };
    return this.command(access, key, userId, change, async (trx, project, from) => {
      const person = await trx
        .selectFrom('user')
        .innerJoin('role_binding as org', (join) =>
          join
            .onRef('org.principal_id', '=', 'user.id')
            .on('org.principal_type', '=', 'user')
            .on('org.scope_type', '=', 'organisation'),
        )
        .select('user.id')
        .where('user.id', '=', userId)
        .where('user.kind', '=', 'internal')
        .where('user.disabled_at', 'is', null)
        .executeTakeFirst();
      if (!person) throw validationFailed({ userId: 'unknown' });
      if (from !== role) {
        if (from === null)
          await trx
            .insertInto('role_binding')
            .values({
              org_id: await organisationId(trx),
              principal_type: 'user',
              principal_id: userId,
              scope_type: 'project',
              scope_id: project.id,
              role,
              created_by: access.caller.userId,
            })
            .execute();
        else
          await trx
            .updateTable('role_binding')
            .set({ role })
            .where('principal_type', '=', 'user')
            .where('principal_id', '=', userId)
            .where('scope_type', '=', 'project')
            .where('scope_id', '=', project.id)
            .execute();
        await this.audit.record(
          {
            ...change(from, project),
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'user', id: userId },
          } as AuditEntry,
          trx,
        );
      }
      const row = await members(trx, project.id)
        .where('user.id', '=', userId)
        .executeTakeFirstOrThrow();
      return toMember(row, administersAll(access.bindings));
    });
  }

  // Removes the person's binding; nothing to remove is still 204 and records nothing. When that ends their read access (an organisation Member, a private project), their live tokens limited to this project are revoked in the same transaction (decision 32).
  remove(access: Access, key: string, userId: string): Promise<void> {
    return this.command(
      access,
      key,
      userId,
      (from, project) => ({
        action: 'project_member_removed',
        details: { projectId: project.id, role: from },
      }),
      async (trx, project, from) => {
        if (from === null) return;
        const org = await trx
          .selectFrom('role_binding')
          .select('role')
          .where('principal_type', '=', 'user')
          .where('principal_id', '=', userId)
          .where('scope_type', '=', 'organisation')
          .executeTakeFirst();
        const endsAccess =
          project.visibility === 'private' && org?.role !== 'Owner' && org?.role !== 'Admin';
        // Tokens before the binding: the lock order of Global Constraints (user, token, binding), the order stillActive reads them in, so a write of this person in flight never deadlocks with this removal.
        const tokensRevoked = endsAccess
          ? await this.tokens.revokeLimitedTo(trx, userId, project.id)
          : 0;
        await trx
          .deleteFrom('role_binding')
          .where('principal_type', '=', 'user')
          .where('principal_id', '=', userId)
          .where('scope_type', '=', 'project')
          .where('scope_id', '=', project.id)
          .execute();
        await this.audit.record(
          {
            action: 'project_member_removed',
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'user', id: userId },
            details: { projectId: project.id, role: from, tokensRevoked },
          },
          trx,
        );
      },
    );
  }

  // Runs one member command as `MembershipService.change` runs a role change (decision 22): after the organisation row `for share` (so it never reads an organisation role a change in flight is replacing), it locks the project row, so two commands on one project run one after the other; reads the caller's bindings in this project as they are now, `for share`, and builds the ability from them, never the guard's, so an Admin removed while waiting is refused; then the target's current role. A caller who can no longer read the project gets 404; one who reads it without `administer` a 403 whose entry `refusals` writes after the rollback.
  private command<T>(
    access: Access,
    key: string,
    userId: string,
    refused: (
      from: ProjectRole | null,
      project: LockedProject,
    ) => Pick<AuditEntry, 'action' | 'details'>,
    work: (trx: Transaction<DB>, project: LockedProject, from: ProjectRole | null) => Promise<T>,
  ): Promise<T> {
    if (!PROJECT_KEY.test(key)) return Promise.reject(projectNotFound());
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // The organisation row first, `for share`: a role change or a disable in flight (they hold it `for no key update`) commits before this command reads anyone's organisation role, and two member commands do not wait on each other here.
        await trx.selectFrom('organisation').select('id').forShare().executeTakeFirstOrThrow();
        const row = await trx
          .selectFrom('project')
          .select(['id', 'key', 'visibility'])
          .where('key', '=', key)
          .where('id', 'in', visibleProjectIds(trx, access))
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!row) throw projectNotFound();
        const project: LockedProject = {
          ...row,
          visibility: row.visibility as ProjectSubject['visibility'],
        };
        const ability = defineAbilityFor(
          access.caller,
          await liveBindings(trx, access.caller.userId, project.id),
        );
        const tagged = () => subject('Project', { id: project.id, visibility: project.visibility });
        if (!allowed(ability, 'read', tagged())) throw projectNotFound();
        const current = await trx
          .selectFrom('role_binding')
          .select('role')
          .where('principal_type', '=', 'user')
          .where('principal_id', '=', userId)
          .where('scope_type', '=', 'project')
          .where('scope_id', '=', project.id)
          .executeTakeFirst();
        const from = current ? projectRoleSchema.parse(current.role) : null;
        if (!allowed(ability, 'administer', tagged()))
          throw new Denied({
            ...refused(from, project),
            outcome: 'denied',
            ...byCaller(access.caller),
            target: { type: 'user', id: userId },
          } as AuditEntry);
        return work(trx, project, from);
      }),
    );
  }
}
```

`apps/api/src/projects/projects.controller.ts`, the whole file:

```ts
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import {
  type CreateProject,
  createProjectSchema,
  type PersonRef,
  type Project,
  type ProjectDetail,
  type ProjectListItem,
  type ProjectMember,
  type SetProjectMember,
  setProjectMemberSchema,
} from '@wilco/contracts';
import * as z from 'zod';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { ProjectMembersService } from './project-members.service.js';
import { ProjectService } from './project.service.js';

const userId = new ZodPipe(z.uuid());
const peopleQuery = z.strictObject({ query: z.string().trim().min(1).max(100).optional() });

@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectService,
    private readonly members: ProjectMembersService,
  ) {}

  @Get()
  list(@CurrentAccess() access: Access): Promise<ProjectListItem[]> {
    return this.projects.list(access);
  }

  @Post()
  create(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(createProjectSchema)) body: CreateProject,
  ): Promise<Project> {
    return this.projects.create(access, body);
  }

  @Get(':key')
  get(@CurrentAccess() access: Access, @Param('key') key: string): Promise<ProjectDetail> {
    return this.projects.getSchema(access, key);
  }

  @Get(':key/people')
  people(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(peopleQuery)) query: z.infer<typeof peopleQuery>,
  ): Promise<PersonRef[]> {
    return this.projects.people(access, key, query.query);
  }

  @Get(':key/members')
  listMembers(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
  ): Promise<ProjectMember[]> {
    return this.members.list(access, key);
  }

  @Put(':key/members/:userId')
  putMember(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('userId', userId) id: string,
    @Body(new ZodPipe(setProjectMemberSchema)) body: SetProjectMember,
  ): Promise<ProjectMember> {
    return this.members.put(access, key, id, body.role);
  }

  @Delete(':key/members/:userId')
  @HttpCode(204)
  removeMember(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('userId', userId) id: string,
  ): Promise<void> {
    return this.members.remove(access, key, id);
  }
}
```

```diff
--- a/apps/api/src/app.module.ts
+++ b/apps/api/src/app.module.ts
@@ -15,6 +15,7 @@
 import { UsersController } from './people/users.controller.js';
 import { IssueService } from './issues/issue.service.js';
 import { IssuesController } from './issues/issues.controller.js';
+import { ProjectMembersService } from './projects/project-members.service.js';
 import { ProjectService } from './projects/project.service.js';
 import { ProjectsController } from './projects/projects.controller.js';
 import { TokenService } from './tokens/token.service.js';
@@ -36,6 +37,7 @@
     AuditLogService,
     MembershipService,
     ProjectService,
+    ProjectMembersService,
     IssueService,
     TokenService,
     McpHandler,
```

`TokenService`, hunks 1 and 4 (`SqlBool` and `revokeLimitedTo`):

```diff
--- a/apps/api/src/tokens/token.service.ts
+++ b/apps/api/src/tokens/token.service.ts
@@ -8,7 +8,7 @@
   type TokenList,
   tokenScopeSchema,
 } from '@wilco/contracts';
-import { type Kysely, sql } from 'kysely';
+import { type Kysely, type SqlBool, sql } from 'kysely';
 import { allowed, type CallerBinding, type ProjectSubject } from '../access/ability.js';
 import type { Access } from '../access/access.js';
 import type { TokenScope } from '../access/caller.js';
@@ -232,6 +239,19 @@
         );
       return this.toToken(trx, access, revoked ?? row);
     });
+  }
+
+  // Revokes the person's live tokens whose project limit names the project, inside the caller's transaction, when a binding removal ends their access to it (decision 32). Answers how many.
+  async revokeLimitedTo(trx: Kysely<DB>, userId: string, projectId: string): Promise<number> {
+    const revoked = await trx
+      .updateTable('api_token')
+      .set({ revoked_at: sql<Date>`now()` })
+      .where('user_id', '=', userId)
+      .where('revoked_at', 'is', null)
+      .where('expires_at', '>', sql<Date>`now()`)
+      .where(sql<SqlBool>`${projectId}::uuid = any(project_ids)`)
+      .executeTakeFirst();
+    return Number(revoked.numUpdatedRows);
   }
 
   private async toToken(db: Kysely<DB>, access: Access, row: TokenRow): Promise<Token> {
```

Edge cases this task pins: add, change, the same role again (nothing written), remove, remove when absent (204, nothing recorded), the last explicit Admin removed (decision 12), an unknown, disabled or role-less person (422 `userId: unknown`, one body), a bad role (422) and a bad id (400), a Member reader refused 403 and recorded (decision 23), a stranger refused 404 and not recorded, an organisation Admin administering a private project without a binding (decision 3), emails only for Owners and Admins (decision 35), tokens revoked only when the removal ends access and only those limited to the project (decision 32), two Admins removing each other (the second answers 404: it can no longer read the private project), the lock order against a write in flight (Global Constraints), a removal that waits for an organisation role change in flight and decides "ends access" from the committed role.

In `membership.service.ts`, the comment "Defensive only: every writer of a binding takes the organisation lock first" becomes "every writer of an organisation binding takes the organisation lock first": project bindings are written by `ProjectService.create` and the member commands, which never touch an organisation binding.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, `write-path.spec.ts` unchanged (the revocation is in `tokens/`).

Browser check: no UI.

- [ ] **Step 5: Checkpoint**

Files: `apps/api/src/projects/**`, `apps/api/src/app.module.ts`, `apps/api/src/tokens/token.service.ts`, `apps/api/src/people/membership.service.ts`, `apps/api/test/support/http.ts`, `apps/api/test/project-members.e2e-spec.ts`. Suggested message: `feat(api): project members, with removal revoking the tokens it ends`.

---

### Task 6: One filtered query for the issue list and `search_issues`, and a project's labels

**Files:**
- Create: `apps/api/test/issue-filters.e2e-spec.ts`
- Modify: `packages/contracts/src/mcp.ts`, `index.ts` (+ `mcp.spec.ts`, new), `apps/api/src/issues/issue.service.ts`, `apps/api/src/issues/issues.controller.ts`, `apps/api/src/mcp/tools.ts`, `apps/api/test/issues-read.e2e-spec.ts`

**Interfaces:**
- Consumes: `readableProject`, `drifted`, `visibleProjectIds` (Task 2), the M5 `listRows`, `toListItem`, `encodeCursor`, `decodeListCursor`, `decodeSearchCursor`, `utcMicroseconds`, `containsPattern`, `prefixPattern`, `LABELS_CAP` (Task 4).
- Produces in `@wilco/contracts` (`mcp.ts`): `FILTER_VALUE` (one schema per URL key), `FILTER_TEXT`, `FILTER_VALUES_CAP = 20`, `issueListQuery`, `IssueListQuery` (decisions 42, 43); `searchIssuesInput` reuses the label and text pieces.
- Produces in `issues/issue.service.ts`: `IssueFilter` with lists, `IssueOrder = 'rank' | 'updated'`, `assigneeIds(access, words)`, `search(access, filter, order, cursor, pageSize)` replacing `list` (decision 44), `labels(access, key)` (decision 46).
- Produces: `GET /api/v1/projects/:key/issues?text=&status=&type=&assignee=&priority=&label=&cursor=&limit=`, `GET /api/v1/projects/:key/labels`.

- [ ] **Step 1: Write the failing tests**

```ts
import { issueListSchema, projectLabelsSchema, projectPeopleSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';

describe('filters on the issue list', () => {
  let f: Fleet;
  let tom: Person;
  const keys = async (query: string, who: Person = f.anna) =>
    issueListSchema
      .parse((await client(f.app, who).get(`/projects/FLT/issues${query}`).expect(200)).body)
      .items.map((item) => item.key);

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    // FLT-1 … FLT-6, in rank order.
    await createIssue(f, {
      title: 'Sign-in loop',
      typeId: f.type('Bug').id,
      assigneeId: f.anna.userId,
      priority: 'high',
      labels: ['SSO', 'web'],
    });
    await createIssue(f, {
      title: 'Export to CSV',
      assigneeId: f.piotr.userId,
      priority: 'low',
      labels: ['sso'],
    });
    await createIssue(f, {
      title: 'Map loads slowly',
      typeId: f.type('Bug').id,
      priority: 'highest',
    });
    await createIssue(f, { title: 'Dark mode, finally', labels: ['Web', 'a,b'] });
    await createIssue(f, { title: 'Done already', assigneeId: f.anna.userId });
    await createIssue(f, { title: 'In progress one', assigneeId: f.piotr.userId });
    await client(f.app, f.anna)
      .post('/issues/FLT-5/transition', { version: 1, toStatusId: f.status('Done').id })
      .expect(200);
    await client(f.app, f.anna)
      .post('/issues/FLT-6/transition', { version: 1, toStatusId: f.status('In progress').id })
      .expect(200);
  });
  afterAll(() => f.app.close());

  it('keeps the list order with or without filters: open by rank, then done', async () => {
    expect(await keys('')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-6', 'FLT-5']);
    expect(await keys('?assignee=me')).toEqual(['FLT-1', 'FLT-5']);
  });
  it.each([
    ['one status', '?status=In%20progress', ['FLT-6']],
    [
      'two statuses, in any case, OR',
      '?status=to%20DO&status=Done',
      ['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5'],
    ],
    ['a type', '?type=bug', ['FLT-1', 'FLT-3']],
    ['assignee me', '?assignee=me', ['FLT-1', 'FLT-5']],
    ['assignee none', '?assignee=none', ['FLT-3', 'FLT-4']],
    ['unassigned or Piotr', '?assignee=none&assignee=PIOTR', ['FLT-2', 'FLT-3', 'FLT-4', 'FLT-6']],
    ['two priorities', '?priority=highest&priority=high', ['FLT-1', 'FLT-3']],
    ['a label in another case', '?label=sso', ['FLT-1', 'FLT-2']],
    ['a label with a comma', '?label=a%2Cb', ['FLT-4']],
    ['text in the title', '?text=%20LOOP%20', ['FLT-1']],
    ['the start of a key', '?text=flt-5', ['FLT-5']],
    ['AND across keys', '?type=Bug&priority=high', ['FLT-1']],
    ['a status nobody has', '?status=Archived', []],
    ['a person who does not exist', '?assignee=019aa0c0-0000-7000-8000-00000000dead', []],
  ])('filters by %s', async (_name, query, expected) => {
    const piotr = f.piotr.userId;
    expect(await keys(query.replace('PIOTR', piotr))).toEqual(expected);
  });
  it('takes one value as a string and several as an array (Express 5 simple parser)', async () => {
    expect(await keys('?priority=low')).toEqual(['FLT-2']);
    expect(await keys('?priority=low&priority=highest')).toEqual(['FLT-2', 'FLT-3']);
  });
  it.each([
    ['an unknown key', '?sort=rank'],
    ['a bracketed key', '?status[]=Done'],
    ['an empty value', '?status='],
    ['21 values of one key', `?${Array.from({ length: 21 }, (_, i) => `label=l${i}`).join('&')}`],
    ['an unknown priority', '?priority=urgent'],
    ['an assignee word in capitals', '?assignee=ME'],
    ['text twice', '?text=a&text=b'],
    ['text over 100 characters', `?text=${'x'.repeat(101)}`],
    ['a NUL', '?label=a%00'],
    ['a limit of 0', '?limit=0'],
  ])('refuses %s with 400, never echoing the value', async (_name, query) => {
    const response = await client(f.app, f.anna).get(`/projects/FLT/issues${query}`).expect(400);
    expect(response.body.code).toBe('invalid_request');
    expect(JSON.stringify(response.body)).not.toMatch(/urgent|rank|xxxx|l20/);
  });
  it('pages through a filtered list with a cursor that does not carry the filter', async () => {
    const first = issueListSchema.parse(
      (await client(f.app, f.anna).get('/projects/FLT/issues?status=To%20do&limit=2').expect(200))
        .body,
    );
    expect([first.items.map((i) => i.key), first.nextCursor === null]).toEqual([
      ['FLT-1', 'FLT-2'],
      false,
    ]);
    const second = issueListSchema.parse(
      (
        await client(f.app, f.anna)
          .get(
            `/projects/FLT/issues?status=To%20do&limit=2&cursor=${encodeURIComponent(first.nextCursor!)}`,
          )
          .expect(200)
      ).body,
    );
    expect([second.items.map((i) => i.key), second.nextCursor]).toEqual([['FLT-3', 'FLT-4'], null]);
    // The same position under another filter: rows after it that match, never a leak and never an error.
    expect(await keys(`?type=Bug&cursor=${encodeURIComponent(first.nextCursor!)}`)).toEqual([
      'FLT-3',
    ]);
  });
  it('refuses a search cursor on the list and a list cursor in search_issues order', async () => {
    const searchCursor = Buffer.from(
      JSON.stringify(['2026-11-20T10:00:00.000000Z', '019aa0c0-0000-7000-8000-000000000001']),
    ).toString('base64url');
    expect(
      (await client(f.app, f.anna).get(`/projects/FLT/issues?cursor=${searchCursor}`).expect(400))
        .body.code,
    ).toBe('invalid_cursor');
  });
  it('answers the labels of the project in their most common spelling, sorted, and nothing for a hidden project', async () => {
    expect(
      projectLabelsSchema.parse(
        (await client(f.app, f.anna).get('/projects/FLT/labels').expect(200)).body,
      ),
    ).toEqual(['a,b', 'SSO', 'Web']);
    await rows(sql`update project set visibility = 'private' where key = 'FLT'`);
    try {
      const hidden = await client(f.app, tom).get('/projects/FLT/labels').expect(404);
      const missing = await client(f.app, tom).get('/projects/NOPE/labels').expect(404);
      expect(hidden.body).toEqual(missing.body);
      const filtered = await client(f.app, tom).get('/projects/FLT/issues?status=Done').expect(404);
      expect(filtered.body).toEqual(missing.body);
    } finally {
      await rows(sql`update project set visibility = 'organisation' where key = 'FLT'`);
    }
  });
  it('answers the people who can read the project, without email, filtered by name', async () => {
    const people = await client(f.app, f.piotr).get('/projects/FLT/people').expect(200);
    expect(projectPeopleSchema.parse(people.body).map((p) => p.name)).toEqual([
      'Anna K.',
      'Piotr',
      'Tom R.',
    ]);
    for (const person of people.body as object[])
      expect(Object.keys(person).sort()).toEqual(['id', 'image', 'name']);
    const found = await client(f.app, f.piotr).get('/projects/FLT/people?query=tom').expect(200);
    expect(projectPeopleSchema.parse(found.body).map((p) => p.name)).toEqual(['Tom R.']);
  });
});
```

(Its last case, the project's people with Tom among them, overlaps Task 4's case in `projects.e2e-spec.ts` on purpose: there the file's own people, here a third reader and the name filter. Keep both.)

```ts
// packages/contracts/src/mcp.spec.ts (new file)
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { FILTER_VALUE, issueListQuery } from './mcp.js';

describe('issueListQuery', () => {
  it('takes one value as a string and several as an array, trimmed, with limit 50 by default', () => {
    expect(z.parse(issueListQuery, { status: 'In progress' })).toEqual({ status: ['In progress'], limit: 50 });
    expect(z.parse(issueListQuery, { status: ['In progress', ' Code review '], assignee: ['me', 'none'], limit: '20' })).toEqual({
      status: ['In progress', 'Code review'],
      assignee: ['me', 'none'],
      limit: 20,
    });
  });
  it.each([
    ['an empty list', { status: [] }],
    ['21 values', { status: Array(21).fill('a') }],
    ['a bracketed key', { 'status[]': 'a' }],
    ['an unknown priority', { priority: 'urgent' }],
    ['a limit of 0', { limit: '0' }],
    ['a limit that is not a number', { limit: 'abc' }],
    ['text twice', { text: ['a', 'b'] }],
    ['a NUL', { status: 'a\u0000' }],
  ])('refuses %s', (_name, query) => {
    expect(z.safeParse(issueListQuery, query).success).toBe(false);
  });
  it('lower-cases an id and refuses "ME"', () => {
    expect(z.parse(FILTER_VALUE.assignee, '019AA0C0-0000-7000-8000-000000000001')).toBe('019aa0c0-0000-7000-8000-000000000001');
    expect(z.safeParse(FILTER_VALUE.assignee, 'ME').success).toBe(false);
  });
});
```

In `issues-read.e2e-spec.ts`, `service.list(access, 'FLT', undefined, 50)` becomes `service.search(access, { projectKey: 'FLT' }, 'rank', undefined, 50)` (twice; the case "answers a project key that cannot exist" keeps its 404 for every key). The M5 search tests (`mcp-search.e2e-spec.ts`) stay as they are: the tool keeps its one-value arguments.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/contracts test mcp; pnpm --filter @wilco/api test:e2e issue-filters`
Expected: FAIL: `issueListQuery` does not exist; `?status=` is an unknown key (400) on the list.

- [ ] **Step 3: Implement**

`packages/contracts/src/mcp.ts`, hunks 1 and 2:

```diff
--- a/packages/contracts/src/mcp.ts
+++ b/packages/contracts/src/mcp.ts
@@ -20,7 +20,42 @@
 const nameInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable());
 const cursorInput = z.string().check(z.minLength(1), z.maxLength(200));
 const personInput = z.union([z.literal('me'), z.uuid().check(z.toLowerCase())]);
+const labelInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(50), storable());
+const textInput = z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable());
 
+// One filter value of the issue list, per URL key (decision 42): the web drops a value that fails its schema, the API refuses the request.
+export const FILTER_VALUE = {
+  status: nameInput,
+  type: nameInput,
+  assignee: z.union([personInput, z.literal('none')]),
+  priority: prioritySchema,
+  label: labelInput,
+} as const;
+export const FILTER_TEXT = textInput;
+export const FILTER_VALUES_CAP = 20;
+
+// A repeated query key as Express's `simple` parser hands it over: one value as a string, several as an array (decision 43).
+const repeated = <T extends z.core.SomeType>(value: T) =>
+  z.optional(
+    z.pipe(
+      z.transform((sent: unknown) => [sent].flat()),
+      z.array(value).check(z.minLength(1), z.maxLength(FILTER_VALUES_CAP)),
+    ),
+  );
+
+// `GET /api/v1/projects/:key/issues`: the list's filters, OR within a key, AND across keys (decision 42). Unknown keys are refused.
+export const issueListQuery = z.strictObject({
+  text: z.optional(textInput),
+  status: repeated(FILTER_VALUE.status),
+  type: repeated(FILTER_VALUE.type),
+  assignee: repeated(FILTER_VALUE.assignee),
+  priority: repeated(FILTER_VALUE.priority),
+  label: repeated(FILTER_VALUE.label),
+  cursor: z.optional(cursorInput),
+  limit: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(100)), 50),
+});
+export type IssueListQuery = z.infer<typeof issueListQuery>;
+
 export const listProjectsInput = z.strictObject({});
 export const getProjectSchemaInput = z.strictObject({ project: projectInput });
 export const searchIssuesInput = z.strictObject({
@@ -30,11 +65,11 @@
   assignee: z.optional(z.union([personInput, z.literal('none')])),
   type: z.optional(nameInput),
   priority: z.optional(prioritySchema),
-  label: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(50), storable())),
+  label: z.optional(labelInput),
   parent: z.optional(issueKeyInput),
   // PostgreSQL has no year 0000; the rule reaches the model's JSON Schema as a pattern.
   updatedSince: z.optional(z.iso.datetime().check(z.regex(/^(?!0000)/))),
-  text: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable())),
+  text: z.optional(textInput),
   cursor: z.optional(cursorInput),
 });
 export type SearchIssuesInput = z.infer<typeof searchIssuesInput>;
```

`index.ts`, hunks 3 to 5:

```diff
--- a/packages/contracts/src/index.ts
+++ b/packages/contracts/src/index.ts
@@ -91,6 +103,9 @@
   type TokenScope,
 } from './tokens.js';
 export {
+  FILTER_TEXT,
+  FILTER_VALUE,
+  FILTER_VALUES_CAP,
   createIssueInput,
   findUsersInput,
   findUsersOutput,
@@ -101,6 +116,7 @@
   getProjectSchemaInput,
   getProjectSchemaOutput,
   issueKeyInput,
+  issueListQuery,
   listProjectsInput,
   listProjectsOutput,
   searchIssuesInput,
@@ -108,5 +124,6 @@
   transitionIssueInput,
   updateIssueInput,
   writeIssueOutput,
+  type IssueListQuery,
   type SearchIssuesInput,
 } from './mcp.js';
```

`issues/issue.service.ts`, hunks 1, 3 and 16 to 19 (and `drifted` in the import of Task 3's hunk 2): `IssueFilter`, `IssueOrder`, `assigneeIds`, `search` and `labels` replace `list`, the old `search` and the private `readableProject`:

```diff
--- a/apps/api/src/issues/issue.service.ts
+++ b/apps/api/src/issues/issue.service.ts
@@ -7,7 +7,7 @@
   type Issue,
   type IssueList,
   type IssueListItem,
-  PROJECT_KEY,
+  LABELS_CAP,
   type TransitionIssue,
   type IssueType,
   type Priority,
@@ -70,21 +77,30 @@
 // The answer, and the row `get` checks the ability on.
 type Loaded = { issue: Issue; subject: IssueSubject };
 
-// The filters of `search`, all combined with AND. `| undefined` on every field: the MCP tool hands its parsed arguments over as they are.
+// The filters of `search`: any of a list's values (OR), every field combined with AND (decision 44). An absent list is no filter; the contracts never send an empty one. `| undefined` on every field: callers hand parsed arguments over as they are.
 export type IssueFilter = {
   projectKey?: string | undefined;
-  status?: string | undefined; // a status name, case-insensitive
+  statuses?: readonly string[] | undefined; // status names, case-insensitive
   category?: StatusCategory | undefined;
-  assigneeId?: string | null | undefined; // null: unassigned
-  type?: string | undefined; // a type name, case-insensitive
-  priority?: Priority | undefined;
-  label?: string | undefined;
+  assignees?: readonly (string | null)[] | undefined; // ids; null: unassigned
+  types?: readonly string[] | undefined; // type names, case-insensitive
+  priorities?: readonly Priority[] | undefined;
+  labels?: readonly string[] | undefined; // case-insensitive
   parentKey?: string | undefined;
   updatedSince?: string | undefined;
   text?: string | undefined; // part of the title, or the start of the key
 };
+// `rank`: open issues first, each group by rank, in one project: the issue list's order, so a filter removes rows and never reorders them. `updated`: most recently changed first (MCP). Each has its own cursor shape, so a cursor of the other order is 400 `invalid_cursor`.
+export type IssueOrder = 'rank' | 'updated';
 export const SEARCH_PAGE = 25;
 
+// The assignee words of REST and MCP as the filter's ids: "me" is the caller (a shared link means its viewer), "none" is unassigned (null). The one place that reads them.
+export function assigneeIds(access: Access, words: readonly string[]): (string | null)[] {
+  return words.map((word) =>
+    word === 'none' ? null : word === 'me' ? access.caller.userId : word,
+  );
+}
+
 const isPrimaryKeyClash = (error: unknown): boolean =>
   typeof error === 'object' &&
   error !== null &&
@@ -530,59 +581,42 @@
     return loaded.issue;
   }
 
-  // A page of the project's issues: open ones first, each group by rank.
-  async list(
-    access: Access,
-    projectKey: string,
-    cursor: string | undefined,
-    limit: number,
-  ): Promise<IssueList> {
-    const after = cursor === undefined ? undefined : decodeListCursor(cursor);
-    const project = await this.readableProject(access, projectKey);
-
-    const done = sql<boolean>`(issue.resolved_at is not null)`;
-    const found = await listRows(this.db)
-      .select(['issue.rank', done.as('done')])
-      .where('issue.project_id', '=', project.id)
-      .where('issue.deleted_at', 'is', null)
-      .$if(after !== undefined, (query) =>
-        query.where(sql<SqlBool>`(${done}, issue.rank) > (${after?.[0]}, ${after?.[1]})`),
-      )
-      .orderBy(done)
-      .orderBy('issue.rank')
-      .limit(limit + 1)
-      .execute();
-
-    const page = found.slice(0, limit);
-    const last = page.at(-1);
-    return {
-      items: page.map((row) => toListItem(row, projectKey)),
-      nextCursor: found.length > limit && last ? encodeCursor([last.done, last.rank]) : null,
-    };
-  }
-
-  // Visible, not deleted issues matching every filter, most recently changed first, SEARCH_PAGE a page. A read for the MCP tools, not a write path.
+  // Visible, not deleted issues matching every filter, `pageSize` a page, in `order`: one query for the issue list (REST, `rank`) and `search_issues` (MCP, `updated`), decision 44. The project check runs before any filter, so a filter cannot probe a hidden project. A read, not a write path.
   async search(
     access: Access,
     filter: IssueFilter,
+    order: IssueOrder,
     cursor: string | undefined,
+    pageSize: number,
   ): Promise<IssueList> {
-    const after = cursor === undefined ? undefined : decodeSearchCursor(cursor);
-    const { projectKey, status, category, assigneeId, type, priority, label, parentKey } = filter;
-    const { updatedSince, text } = filter;
+    // Decoded first, as before: a cursor that is not ours is 400 whatever the project.
+    const afterRank =
+      order === 'rank' && cursor !== undefined ? decodeListCursor(cursor) : undefined;
+    const afterTime =
+      order === 'updated' && cursor !== undefined ? decodeSearchCursor(cursor) : undefined;
+    const { projectKey, statuses, category, assignees, types, priorities, labels } = filter;
+    const { parentKey, updatedSince, text } = filter;
+    if (order === 'rank' && projectKey === undefined)
+      throw new Error('The rank order is per project.');
     const project =
-      projectKey === undefined ? undefined : await this.readableProject(access, projectKey);
+      projectKey === undefined ? undefined : await readableProject(this.db, access, projectKey);
     // A parent that cannot exist is a filter that matches nothing, not a lookup that fails.
     const parent = parentKey === undefined ? undefined : parseIssueKey(parentKey);
     if (parent === null) return { items: [], nextCursor: null };
+    const assigned = assignees?.filter((id): id is string => id !== null) ?? [];
+    const unassigned = assignees?.includes(null) ?? false;
 
+    const done = sql<boolean>`(issue.resolved_at is not null)`;
     const time = utcMicroseconds('issue.updated_at');
-    const found = await listRows(this.db)
+    // Every list is one bound array, never `in ()` (decision 15). Names and labels match case-insensitively, lowered in SQL on both sides.
+    const filtered = listRows(this.db)
       .innerJoin('project', 'project.id', 'issue.project_id')
       .select([
         'project.key as project_key',
         'issue.project_id',
         'project.visibility',
+        'issue.rank',
+        done.as('done'),
         time.as('time'),
       ])
       .where('issue.project_id', 'in', visibleProjectIds(this.db, access))
@@ -590,22 +624,28 @@
       .$if(project !== undefined, (query) =>
         query.where('issue.project_id', '=', project?.id ?? ''),
       )
-      // Names and labels are matched case-insensitively, in SQL on both sides.
-      .$if(status !== undefined, (query) =>
-        query.where(sql<SqlBool>`lower(status.name) = lower(${status})`),
+      .$if(statuses !== undefined, (query) =>
+        query.where(
+          sql<SqlBool>`lower(status.name) in (select lower(v) from unnest(${statuses}::text[]) as v)`,
+        ),
       )
       .$if(category !== undefined, (query) => query.where('status.category', '=', category ?? ''))
-      .$if(assigneeId === null, (query) => query.where('issue.assignee_id', 'is', null))
-      .$if(typeof assigneeId === 'string', (query) =>
-        query.where('issue.assignee_id', '=', assigneeId ?? ''),
+      .$if(assignees !== undefined, (query) =>
+        query.where(
+          sql<SqlBool>`(issue.assignee_id = any(${assigned}::uuid[]) or (${unassigned}::boolean and issue.assignee_id is null))`,
+        ),
       )
-      .$if(type !== undefined, (query) =>
-        query.where(sql<SqlBool>`lower(type.name) = lower(${type})`),
+      .$if(types !== undefined, (query) =>
+        query.where(
+          sql<SqlBool>`lower(type.name) in (select lower(v) from unnest(${types}::text[]) as v)`,
+        ),
       )
-      .$if(priority !== undefined, (query) => query.where('issue.priority', '=', priority ?? ''))
-      .$if(label !== undefined, (query) =>
+      .$if(priorities !== undefined, (query) =>
+        query.where(sql<SqlBool>`issue.priority = any(${priorities}::text[])`),
+      )
+      .$if(labels !== undefined, (query) =>
         query.where(
-          sql<SqlBool>`exists (select from unnest(issue.labels) as l(name) where lower(l.name) = lower(${label}))`,
+          sql<SqlBool>`exists (select from unnest(issue.labels) as l(name) where lower(l.name) in (select lower(v) from unnest(${labels}::text[]) as v))`,
         ),
       )
       // The parent must be visible too: a hidden one matches nothing, as a missing one does.
@@ -636,24 +676,33 @@
             ),
           ]),
         ),
+      );
+    // The rank order walks `issue_project_list` (migration 0006): the same expression and the same row comparison, so the planner stops after pageSize + 1 rows.
+    const ordered =
+      order === 'rank'
+        ? filtered
+            .$if(afterRank !== undefined, (query) =>
+              query.where(
+                sql<SqlBool>`(${done}, issue.rank) > (${afterRank?.[0]}, ${afterRank?.[1]})`,
+              ),
       )
-      .$if(after !== undefined, (query) =>
+            .orderBy(done)
+            .orderBy('issue.rank')
+        : filtered
+            .$if(afterTime !== undefined, (query) =>
         query.where(
-          sql<SqlBool>`(issue.updated_at, issue.id) < (${after?.[0]}::timestamptz, ${after?.[1]}::uuid)`,
+                sql<SqlBool>`(issue.updated_at, issue.id) < (${afterTime?.[0]}::timestamptz, ${afterTime?.[1]}::uuid)`,
         ),
       )
       .orderBy('issue.updated_at', 'desc')
-      .orderBy('issue.id', 'desc')
-      .limit(SEARCH_PAGE + 1)
-      .execute();
+            .orderBy('issue.id', 'desc');
+    const found = await ordered.limit(pageSize + 1).execute();
 
-    // The cursor follows the rows read, so a row the ability refuses never shifts a page. It names the last row read even when the ability refused it; today visibleProjectIds and the read rule agree, so that row was never refused. Milestone 6: once project roles can make them differ, move the per-row check into SQL, or the cursor would name a refused issue's id and time.
-    const page = found.slice(0, SEARCH_PAGE);
-    const last = page.at(-1);
-    return {
-      items: page
-        .filter((row) =>
-          allowed(
+    // visibleProjectIds is the read rule in SQL (decision 14), so no row is refused here, pages are never short and the cursor never names a refused row (decisions 25, 26). A refusal means the two drifted: fail loudly.
+    const page = found.slice(0, pageSize);
+    for (const row of page)
+      if (
+        !allowed(
             access.ability,
             'read',
             subject('Issue', {
@@ -661,35 +710,37 @@
               projectId: row.project_id,
               projectVisibility: row.visibility as Visibility,
             }),
-          ),
         )
-        .map((row) => toListItem(row, row.project_key)),
-      nextCursor: found.length > SEARCH_PAGE && last ? encodeCursor([last.time, last.id]) : null,
+      )
+        throw drifted('issue', row.id);
+    const last = page.at(-1);
+    return {
+      items: page.map((row) => toListItem(row, row.project_key)),
+      nextCursor:
+        found.length > pageSize && last
+          ? encodeCursor(order === 'rank' ? [last.done, last.rank] : [last.time, last.id])
+          : null,
     };
   }
 
-  // A project the caller may read, by key; any other key is not found.
-  private async readableProject(access: Access, projectKey: string): Promise<{ id: string }> {
-    if (!PROJECT_KEY.test(projectKey)) throw refuse.projectNotFound();
-    const project = await this.db
-      .selectFrom('project')
-      .select(['id', 'visibility'])
-      .where('key', '=', projectKey)
-      .where('id', 'in', visibleProjectIds(this.db, access))
-      .executeTakeFirst();
-    if (
-      !project ||
-      !allowed(
-        access.ability,
-        'read',
-        subject('Project', {
-          id: project.id,
-          visibility: project.visibility as ProjectSubject['visibility'],
-        }),
-      )
-    )
-      throw refuse.projectNotFound();
-    return project;
+  // The distinct labels of a readable project's live issues, each in its most common spelling, sorted case-insensitively, at most LABELS_CAP (decision 46). ponytail: one pass over the project's live rows through `issue_project_list`; a labels table if it is measured slow.
+  async labels(access: Access, projectKey: string): Promise<string[]> {
+    const project = await readableProject(this.db, access, projectKey);
+    const { rows } = await sql<{ label: string }>`
+      select spelling as label from (
+        select lower(name) as folded, (array_agg(name order by uses desc, name collate "C"))[1] as spelling
+        from (
+          select l.name, count(*) as uses
+          from issue i cross join lateral unnest(i.labels) as l(name)
+          where i.project_id = ${project.id} and i.deleted_at is null
+          group by l.name
+        ) counted
+        group by lower(name)
+      ) labels
+      order by folded, spelling
+      limit ${LABELS_CAP}
+    `.execute(this.db);
+    return rows.map((row) => row.label);
   }
 
   // A page of the issue's history in whole entries (the rows of one command), newest first.
```

`issues/issues.controller.ts`:

```diff
--- a/apps/api/src/issues/issues.controller.ts
+++ b/apps/api/src/issues/issues.controller.ts
@@ -3,6 +3,8 @@
 import {
   type CreateIssue,
   createIssueSchema,
+  type IssueListQuery,
+  issueListQuery,
   type HistoryPage,
   type Issue,
   type IssueList,
@@ -15,12 +17,8 @@
 import type { Access } from '../access/access.js';
 import { CurrentAccess } from '../access/auth.guard.js';
 import { ZodPipe } from '../http/zod.pipe.js';
-import { IssueService } from './issue.service.js';
+import { assigneeIds, IssueService } from './issue.service.js';
 
-const listQuery = z.object({
-  cursor: z.string().optional(),
-  limit: z.coerce.number().int().min(1).max(100).default(50),
-});
 const historyQuery = z.object({ cursor: z.string().optional() });
 
 @Controller()
@@ -44,11 +42,31 @@
   list(
     @CurrentAccess() access: Access,
     @Param('key') key: string,
-    @Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>,
+    @Query(new ZodPipe(issueListQuery)) query: IssueListQuery,
   ): Promise<IssueList> {
-    return this.issues.list(access, key, query.cursor, query.limit);
+    const { text, status, type, assignee, priority, label, cursor, limit } = query;
+    return this.issues.search(
+      access,
+      {
+        projectKey: key,
+        text,
+        statuses: status,
+        types: type,
+        assignees: assignee && assigneeIds(access, assignee),
+        priorities: priority,
+        labels: label,
+      },
+      'rank',
+      cursor,
+      limit,
+    );
   }
 
+  @Get('projects/:key/labels')
+  labels(@CurrentAccess() access: Access, @Param('key') key: string): Promise<string[]> {
+    return this.issues.labels(access, key);
+  }
+
   @Get('issues/:key')
   get(@CurrentAccess() access: Access, @Param('key') key: string): Promise<Issue> {
     return this.issues.get(access, key);
```

`mcp/tools.ts` (the tool keeps its one-value contract and wraps each value in a list; decision 44):

```diff
--- a/apps/api/src/mcp/tools.ts
+++ b/apps/api/src/mcp/tools.ts
@@ -24,7 +24,7 @@
 import { apiError } from '../http/api-error.js';
 import { RATE_LIMITED } from '../http/error-body.js';
 import type { Limiter } from '../http/limiter.js';
-import type { IssueService } from '../issues/issue.service.js';
+import { assigneeIds, type IssueService, SEARCH_PAGE } from '../issues/issue.service.js';
 import type { MembershipService } from '../people/membership.service.js';
 import type { ProjectService } from '../projects/project.service.js';
 import { withJsonSchema } from './json-schema.js';
@@ -169,18 +169,26 @@
       outputSchema: withJsonSchema(searchIssuesOutput),
       annotations: READ,
     },
-    ({ project, assignee, parent, cursor, ...filter }, ctx) =>
+    ({ project, status, assignee, type, priority, label, parent, cursor, ...filter }, ctx) =>
       runTool(async () => {
         const access = callAccess(context, ctx);
+        // The tool keeps its one-value arguments; the shared search takes lists (decision 44).
+        const one = <T>(value: T | undefined) => (value === undefined ? undefined : [value]);
         const list = await issues.search(
           access,
           {
             ...filter,
             projectKey: project,
             parentKey: parent,
-            assigneeId: assignee === 'none' ? null : personId(access, assignee),
+            statuses: one(status),
+            types: one(type),
+            priorities: one(priority),
+            labels: one(label),
+            assignees: assignee === undefined ? undefined : assigneeIds(access, [assignee]),
           },
+          'updated',
           cursor,
+          SEARCH_PAGE,
         );
         return {
           text: issueLines(list),
```

- [ ] **Step 4: Measure the indexes (decision 45)**

In a scratch script outside the repository (never committed), after `pnpm --filter @wilco/api test:e2e` has finished and before the next run (every e2e file starts from `freshDatabase()`, so the seed is thrown away): `freshDatabase()`, one project with 100,000 issues (fractional ranks from `generateKeyBetween`, 5% done, 2% assigned to one rare person, labels on 1%, titles from a word list), `analyze issue`, then `explain (analyze, buffers)` of the four queries `IssueService.search` builds for: no filter (first page and a page from a cursor half way), `assignee=<rare>`, `text=<nothing matches>`, `label=<rare>`, each with `issue_project_list` and after `drop index issue_project_list`. Record the plans and times in the task report. Expected: the first page and a cursor page walk `issue_project_list` and stop after 51 rows (well under 10 ms); the selective filters walk the project's range of the index (the ceiling decision 45 accepts); without the index, every query sorts the project's rows. If a selective filter is over 200 ms, report it with its plan: the `ponytail:` comment in `0006` names the index to add, which is the controller's call. Also run the labels query on the same seed and record its time.

Edge cases this task pins: each filter alone, OR within a key, AND across keys, a name in another case, a label with a comma, `me` and `none`, a value that names nothing (no rows, not an error), the order unchanged by a filter (open by rank, then done), a cursor that does not carry the filter, a cursor of the other order (400), malformed queries (400 `invalid_request`, value never echoed), a hidden project with filters (404, the same body), the labels' most common spelling with a deterministic tie-break, 20 values per key accepted and 21 refused, and Express 5 handing one value as a string and two as an array (decision 43: verified here; if it fails, set `query parser` to `simple` in `app.ts` explicitly and say so in the report).

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm --filter @wilco/contracts test && pnpm --filter @wilco/api test && pnpm --filter @wilco/api test:e2e && pnpm --filter @wilco/api typecheck && pnpm --filter @wilco/api lint && pnpm run format:check`
Expected: all pass, the M5 `mcp-search` and `mcp-security` files unchanged.

Browser check: no UI change (the web list sends no filter yet; its rows and order are unchanged).

- [ ] **Step 6: Checkpoint**

Files: `packages/contracts/src/**`, `apps/api/src/issues/**`, `apps/api/src/mcp/tools.ts`, `apps/api/test/{issue-filters,issues-read}.e2e-spec.ts`. Suggested message: `feat(api): filter the issue list with the query search_issues uses`.

---

### Task 7: People API: emails for Owners and Admins, `find_users` within reach, a role-less token's 401

**Files:**
- Modify: `packages/contracts/src/access.ts`, `apps/api/src/people/membership.service.ts`, `apps/api/src/people/users.controller.ts`, `apps/api/src/tokens/token.service.ts` (`authenticate`), `apps/api/test/people.e2e-spec.ts`, `apps/api/test/mcp-http.e2e-spec.ts`, `apps/api/test/token-auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `highestRole`, `readersOf`, `visibleProjectIds` (Task 2), `organisationRoleSchema`.
- Produces: `userListItemSchema` with `email` optional (`personSchema` unchanged for `/me`); `MembershipService.list(access)` answering emails only to an organisation Owner or Admin (decision 35); `find(access, query, limit)` over `readersOf(visibleProjectIds(access))` (decision 28); `TokenService.authenticate` answering null for an owner without an organisation role (decision 29).

- [ ] **Step 1: Write the failing tests**

In `people.e2e-spec.ts`, "lists everyone for any member" calls as Tom, a Member, and expects `email` among the raw keys: it becomes "lists everyone, with emails for an Owner" and calls as Anna (`beforeEach` gives each case a fresh database, so nothing else changes). Add the Member case after it:

```ts
it('answers a Member the list without email keys', async () => {
  const response = await call(piotr, 'get', '/users').expect(200);
  for (const person of response.body as object[])
    expect(Object.keys(person).sort()).toEqual(['avatar', 'disabledAt', 'id', 'image', 'name', 'organisationRole']);
  expect(userListSchema.parse(response.body)).toHaveLength(4);
});
```

In `mcp-http.e2e-spec.ts`, "answers a token whose owner lost every role with 403" becomes:

```ts
it('answers a token whose owner lost every role like every dead token: 401', async () => {
  const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
  const token = await tokenFor(f.app, tom);
  await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
  const dead = await mcpPost(f.app).set('Authorization', `Bearer ${token.secret}`).send(LIST_TOOLS).expect(401);
  const unknown = await mcpPost(f.app).set('Authorization', `Bearer wilco_${'0'.repeat(64)}`).send(LIST_TOOLS).expect(401);
  expect([dead.body, dead.headers['www-authenticate']]).toEqual([unknown.body, unknown.headers['www-authenticate']]);
});
```

In `token-auth.e2e-spec.ts`, "answers a token whose owner lost every role with no bindings" becomes:

```ts
it('answers nothing for a token whose owner lost every role', async () => {
  const tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
  const token = await plant(tom.userId);
  await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
  expect(await tokens.authenticate(token.secret)).toBeNull();
});
```

`find_users` within a token's projects is pinned end to end by Task 8 (`finds through find_users only people who read a project the token reads`, and a token limited to no existing project finding nobody; `[]` itself is pinned in Task 2); the M5 `find_users` cases in `mcp-read.e2e-spec.ts` stay as they are (every person there reads FLT).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/api test:e2e people mcp-http token-auth`
Expected: FAIL: a Member gets emails; the role-less token answers 403; `authenticate` answers the role-less token's owner.

- [ ] **Step 3: Implement**

```diff
--- a/packages/contracts/src/access.ts
+++ b/packages/contracts/src/access.ts
@@ -39,7 +39,9 @@
 });
 export type Me = z.infer<typeof meSchema>;
 
-export const userListItemSchema = z.extend(personSchema, {
+// `email` only for an organisation Owner or Admin (decision 35); `personSchema` keeps it required for /me.
+export const userListItemSchema = z.extend(z.omit(personSchema, { email: true }), {
+  email: z.optional(z.email()),
   organisationRole: organisationRoleSchema,
   disabledAt: z.nullable(z.iso.datetime()),
 });
```

`people/membership.service.ts`, from the file as Tasks 2 and 3 leave it (the `Denied` and import changes were Task 3's, `bindingsOf` and `toBinding` Task 2's): hunk 1 adds `administersAll`, `readersOf` and `visibleProjectIds` to the imports; the others are `toItem`, `list` and `find`. Checked: Task 3's diff, Task 2's prose and this diff, applied in turn to `wilco-m5`'s file, give the checked tree's file:

```diff
--- a/apps/api/src/people/membership.service.ts
+++ b/apps/api/src/people/membership.service.ts
@@ -8,9 +8,11 @@
   type AppAbility,
   type CallerBinding,
   defineAbilityFor,
+  administersAll,
   toBinding,
 } from '../access/ability.js';
+import { readersOf, visibleProjectIds } from '../access/visible-projects.js';
 import type { Access } from '../access/access.js';
 import type { Caller, RequestOrigin } from '../access/caller.js';
 import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
 import { isOwnerEmail } from '../auth/domain-rule.js';
@@ -46,10 +43,11 @@
     .where('user.kind', '=', 'internal');
 type PersonRow = Awaited<ReturnType<ReturnType<typeof people>['executeTakeFirstOrThrow']>>;
 
-const toItem = (row: PersonRow): UserListItem => ({
+// `withEmail` only for an organisation Owner or Admin (decision 35).
+const toItem = (row: PersonRow, withEmail = true): UserListItem => ({
   id: row.id,
   name: row.name,
-  email: row.email,
+  ...(withEmail ? { email: row.email } : {}),
   image: httpsImage(row.image),
   avatar: row.avatar,
   organisationRole: organisationRoleSchema.parse(row.role),
@@ -193,20 +173,19 @@
     });
   }
 
-  // Internal people, ordered by name.
-  async list(): Promise<UserListItem[]> {
+  // Internal people, ordered by name; emails only to an organisation Owner or Admin (decision 35). ponytail: the whole list in one answer, filtered in the browser; past about 2,000 people add `q` and a cursor (decision 36).
+  async list(access: Access): Promise<UserListItem[]> {
     const rows = await people(this.db).orderBy('user.name').orderBy('user.id').execute();
-    return rows.map(toItem);
+    return rows.map((row) => toItem(row, administersAll(access.bindings)));
   }
 
-  // Active people with a role whose name contains the query, or, when it holds an `@`, whose whole email equals it, in any case: part of an address finds nobody, and the email is never answered (decision 26 of milestone 5). A read: nothing is written.
+  // People who can read a project the caller can read (for a limited token: one of its projects, decision 28) whose name contains the query, or, when it holds an `@`, whose whole email equals it, in any case: part of an address finds nobody, and the email is never answered (decision 26 of milestone 5). A read: nothing is written.
   async find(
     access: Access,
     query: string,
     limit: number,
   ): Promise<{ id: string; name: string }[]> {
-    const rows = await people(this.db)
-      .where('user.disabled_at', 'is', null)
+    const rows = await readersOf(this.db, visibleProjectIds(this.db, access))
       .where((eb) =>
         eb.or([
           eb('user.name', 'ilike', containsPattern(query)),
@@ -220,7 +199,13 @@
       .limit(limit)
       .execute();
     return rows
-      .filter((row) => allowed(access.ability, 'read', userSubject(row)))
+      .filter((row) =>
+        allowed(
+          access.ability,
+          'read',
+          subject('User', { id: row.id, orgRole: organisationRoleSchema.parse(row.role) }),
+        ),
+      )
       .map(({ id, name }) => ({ id, name }));
   }
 
```

```diff
--- a/apps/api/src/people/users.controller.ts
+++ b/apps/api/src/people/users.controller.ts
@@ -1,7 +1,8 @@
 import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
 import { type ChangeRole, changeRoleSchema, type UserListItem } from '@wilco/contracts';
 import * as z from 'zod';
-import { CurrentCaller } from '../access/auth.guard.js';
+import type { Access } from '../access/access.js';
+import { CurrentAccess, CurrentCaller } from '../access/auth.guard.js';
 import type { Caller } from '../access/caller.js';
 import { ZodPipe } from '../http/zod.pipe.js';
 import { MembershipService } from './membership.service.js';
@@ -13,8 +14,8 @@
   constructor(private readonly membership: MembershipService) {}
 
   @Get()
-  list(): Promise<UserListItem[]> {
-    return this.membership.list();
+  list(@CurrentAccess() access: Access): Promise<UserListItem[]> {
+    return this.membership.list(access);
   }
 
   @Patch(':id/role')
```

`TokenService.authenticate`, hunk 2:

```diff
--- a/apps/api/src/tokens/token.service.ts
+++ b/apps/api/src/tokens/token.service.ts
@@ -76,6 +76,13 @@
     const found = await this.db
       .selectFrom('api_token')
       .innerJoin('user', 'user.id', 'api_token.user_id')
+      // A token whose owner has no organisation role is dead too: the same 401 (decision 29).
+      .innerJoin('role_binding as org', (join) =>
+        join
+          .onRef('org.principal_id', '=', 'api_token.user_id')
+          .on('org.principal_type', '=', 'user')
+          .on('org.scope_type', '=', 'organisation'),
+      )
       .select(['api_token.id', 'api_token.user_id', 'api_token.scope', 'api_token.project_ids'])
       .where('api_token.secret_hash', '=', hashToken(secret))
       .where('api_token.revoked_at', 'is', null)
```

The `/mcp` handler's `highestRole` check stays as a second line (decision 29); its 403 branch is now reachable only by a race between `authenticate` and the check, which no test can hold.

Edge cases this task pins: emails for Owners and Admins, none (no key, not `null`) for Members; `find_users` within the token's projects, a token whose limit names no project finding nobody (the matrix's `[]` rows and `readersOf` over no project in Task 2; Task 8 pins a limit naming no existing project end to end), an email still matched only whole (M5's cases unchanged); a role-less token indistinguishable from an unknown one.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/contracts build && pnpm run ci`
Expected: all pass. The web reads `email` only on the issue page's people, which Task 12 replaces; until then `IssueStore` keeps working (it never shows emails).

Browser check: no UI change.

- [ ] **Step 5: Checkpoint**

Files: `packages/contracts/src/access.ts`, `apps/api/src/people/**`, `apps/api/src/tokens/token.service.ts`, `apps/api/test/{people,mcp-http,token-auth}.e2e-spec.ts`. Suggested message: `feat(api): emails for Owners and Admins only, find_users within reach, one 401 for role-less tokens`.

---

### Task 8: Leakage tests per consumer, and roles changing under a write

**Files:**
- Create: `apps/api/test/access-leaks.e2e-spec.ts`, `apps/api/test/access-races.e2e-spec.ts`
- Modify: `apps/api/test/support/db.ts` (`WRITE_WAITING` moves there from `mcp-security.e2e-spec.ts`, which imports it)

**Interfaces:**
- Consumes: everything Tasks 1 to 7 produced; `startFleet`, `createIssue`, `tokenFor`, `mcpClient`, `callTool`, `mcpPost`, `LIST_TOOLS`, `connect`, `TEST_MIGRATION_URL`, `auditRows`, `eventRows`.
- Produces: decision 49's tests, one file for leaks and one for races. No production code: a failure here is fixed in the task that built the consumer, and the fix is reported.

- [ ] **Step 1: Write the tests**

```diff
--- a/apps/api/test/support/db.ts
+++ b/apps/api/test/support/db.ts
@@ -61,6 +61,17 @@
   return result[0];
 }
 
+// A session of this database waiting for a lock while it holds one on `issue`: only a command's transaction does both (it locks the issue row, then stillActive waits on a token or a binding). Sessions of other databases on the same server never match.
+export const WRITE_WAITING = sql<{ one: number }>`
+  select 1 as one from pg_locks waiting
+  where not waiting.granted
+    and exists (
+      select 1 from pg_locks held
+      where held.pid = waiting.pid
+        and held.database = (select oid from pg_database where datname = current_database())
+        and held.relation = 'issue'::regclass
+    )`;
+
 // Every audit entry, or those with that action, oldest first.
 export async function auditRows(action?: string): Promise<Selectable<DB['audit_log']>[]> {
   let query = pooled(TEST_MIGRATION_URL).selectFrom('audit_log').selectAll().orderBy('id');
```

```ts
import { meSchema, projectListSchema, userListSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { auditRows, eventRows, one, rows } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, mcpPost, tokenFor, LIST_TOOLS } from './support/mcp.js';

// Decision 49: every consumer, with a private project SEC that Tom (an organisation Member with no binding) cannot read, against a key that does not exist. Same status, same body, nothing recorded, nothing written.
describe('a private project leaks nowhere', () => {
  let f: Fleet;
  let tom: Person;
  let sec: string;
  const as = (who: Person) => client(f.app, who);
  const written = async () => [(await eventRows()).length, (await auditRows()).length];

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    sec = (
      await as(f.anna)
        .post('/projects', {
          key: 'SEC',
          name: 'Secret',
          template: 'software',
          visibility: 'private',
        })
        .expect(201)
    ).body.id;
    // Piotr reads SEC as a Viewer and has written history there before; Anna works in it.
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Member' }).expect(200);
    await as(f.piotr)
      .post('/projects/SEC/issues', { title: 'Secret plan', labels: ['hush'] })
      .expect(201);
    await as(f.anna).put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Viewer' }).expect(200);
  });
  afterAll(() => f.app.close());

  it.each([
    ['GET', '/projects/SEC', '/projects/NOPE', undefined],
    ['GET', '/projects/SEC/issues', '/projects/NOPE/issues', undefined],
    [
      'GET',
      '/projects/SEC/issues?status=To%20do&assignee=me',
      '/projects/NOPE/issues?status=To%20do&assignee=me',
      undefined,
    ],
    ['GET', '/projects/SEC/labels', '/projects/NOPE/labels', undefined],
    ['GET', '/projects/SEC/people', '/projects/NOPE/people', undefined],
    ['GET', '/projects/SEC/members', '/projects/NOPE/members', undefined],
    ['PUT', '/projects/SEC/members/TOM', '/projects/NOPE/members/TOM', { role: 'Admin' }],
    ['DELETE', '/projects/SEC/members/ANNA', '/projects/NOPE/members/ANNA', undefined],
    ['POST', '/projects/SEC/issues', '/projects/NOPE/issues', { title: 'Sneak in' }],
    ['GET', '/issues/SEC-1', '/issues/NOPE-1', undefined],
    ['GET', '/issues/SEC-1/history', '/issues/NOPE-1/history', undefined],
    ['PATCH', '/issues/SEC-1', '/issues/NOPE-1', { version: 1, title: 'Sneak' }],
    [
      'POST',
      '/issues/SEC-1/transition',
      '/issues/NOPE-1/transition',
      { version: 1, toStatusId: '019aa0c0-0000-7000-8000-000000000001' },
    ],
  ] as const)('%s %s answers exactly like a missing key', async (method, hidden, missing, body) => {
    const fill = (path: string) => path.replace('TOM', tom.userId).replace('ANNA', f.anna.userId);
    const send = (path: string) => {
      const who = as(tom);
      return method === 'GET'
        ? who.get(fill(path))
        : method === 'DELETE'
          ? who.delete(fill(path))
          : who[method === 'PUT' ? 'put' : method === 'PATCH' ? 'patch' : 'post'](fill(path), body);
    };
    const before = await written();
    const [shown, absent] = [await send(hidden), await send(missing)];
    expect([shown.status, shown.body]).toEqual([absent.status, absent.body]);
    expect(shown.status).toBe(404);
    expect(await written()).toEqual(before);
  });
  it('keeps the project list free of the hidden row, its people and any count of it', async () => {
    const list = projectListSchema.parse((await as(tom).get('/projects').expect(200)).body);
    expect(list.map((p) => p.key)).toEqual(['FLT']);
    expect(JSON.stringify(list)).not.toMatch(/SEC|Secret/);
    // Piotr wrote history only in SEC: he must not be a recent actor anywhere Tom looks.
    expect(list.flatMap((p) => p.recentActors.map((a) => a.id))).not.toContain(f.piotr.userId);
  });
  it('sends /me rules that name no project', async () => {
    const me = meSchema.parse((await as(f.piotr).get('/me').expect(200)).body);
    expect(JSON.stringify(me.rules)).not.toContain(sec);
    expect(
      me.rules.some((rule) =>
        Object.keys(rule.conditions ?? {}).some((k) => k === 'id' || k === 'projectId'),
      ),
    ).toBe(false);
  });
  it('answers GET /users without email keys to a Member, with them to an Owner', async () => {
    const forTom = (await as(tom).get('/users').expect(200)).body as object[];
    expect(forTom.every((p) => !('email' in p))).toBe(true);
    expect(userListSchema.parse(forTom)).toHaveLength(3);
    const forAnna = (await as(f.anna).get('/users').expect(200)).body as object[];
    expect(forAnna.every((p) => 'email' in p)).toBe(true);
  });
  it('refuses a Viewer 403 on every issue command and records each refusal once', async () => {
    const before = await auditRows();
    const { version } = await one(
      sql<{
        version: number;
      }>`select version from issue where project_id = ${sec}::uuid and number = 1`,
    );
    await as(f.piotr).post('/projects/SEC/issues', { title: 'Viewer adds' }).expect(403);
    await as(f.piotr).patch('/issues/SEC-1', { version, title: 'Viewer edits' }).expect(403);
    await as(f.piotr)
      .post('/issues/SEC-1/transition', { version, toStatusId: f.status('Done').id })
      .expect(403);
    const issue = await one(
      sql<{ id: string }>`select id from issue where project_id = ${sec}::uuid and number = 1`,
    );
    expect(
      (await auditRows())
        .slice(before.length)
        .map((e) => [e.action, e.outcome, e.target_type, e.target_id, e.details]),
    ).toEqual([
      ['issue_created', 'denied', 'project', sec, { key: 'SEC' }],
      ['issue_updated', 'denied', 'issue', issue.id, { key: 'SEC-1' }],
      ['issue_transitioned', 'denied', 'issue', issue.id, { key: 'SEC-1' }],
    ]);
  });
  it('refuses an assignee who cannot read the project like an unknown person', async () => {
    const issue = await createIssue(f, { title: 'Open work' });
    const unknown = await as(f.anna)
      .patch(`/issues/${issue.key}`, {
        version: issue.version,
        assigneeId: '019aa0c0-0000-7000-8000-00000000dead',
      })
      .expect(422);
    const { version } = await one(
      sql<{
        version: number;
      }>`select version from issue where project_id = ${sec}::uuid and number = 1`,
    );
    const stranger = await as(f.anna)
      .patch('/issues/SEC-1', { version, assigneeId: tom.userId })
      .expect(422);
    expect(stranger.body).toEqual(unknown.body);
    await as(f.anna).patch('/issues/SEC-1', { version, assigneeId: f.piotr.userId }).expect(200); // a Viewer reads it: assignable
  });
  describe('over MCP', () => {
    it('hides SEC from list_projects, search_issues, get_issue and its history', async () => {
      const token = await tokenFor(f.app, tom, { scope: 'issues:write' });
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        const projects = await callTool(mcp, 'list_projects');
        expect(JSON.stringify(projects)).not.toMatch(/SEC|Secret/);
        for (const args of [{}, { project: 'SEC' }, { text: 'Secret' }, { label: 'hush' }]) {
          const found = await callTool(mcp, 'search_issues', args);
          expect(JSON.stringify(found)).not.toMatch(/SEC-1|Secret plan/);
        }
        const [hidden, missing] = [
          await callTool(mcp, 'get_issue', { key: 'SEC-1' }),
          await callTool(mcp, 'get_issue', { key: 'NOPE-1' }),
        ];
        expect(hidden.structured).toEqual(missing.structured);
        const [history, none] = [
          await callTool(mcp, 'get_issue_history', { key: 'SEC-1' }),
          await callTool(mcp, 'get_issue_history', { key: 'NOPE-1' }),
        ];
        expect(history.structured).toEqual(none.structured);
        const [schema, noSchema] = [
          await callTool(mcp, 'get_project_schema', { project: 'SEC' }),
          await callTool(mcp, 'get_project_schema', { project: 'NOPE' }),
        ];
        expect(schema.structured).toEqual(noSchema.structured);
        const [write, noWrite] = [
          await callTool(mcp, 'update_issue', { key: 'SEC-1', version: 1, title: 'Sneak' }),
          await callTool(mcp, 'update_issue', { key: 'NOPE-1', version: 1, title: 'Sneak' }),
        ];
        expect(write.structured).toEqual(noWrite.structured);
      } finally {
        await mcp.close();
      }
    });
    it('finds through find_users only people who read a project the token reads', async () => {
      // Piotr reads FLT (organisation) and SEC; a token of Anna limited to SEC finds Anna and Piotr, not Tom.
      const limited = await tokenFor(f.app, f.anna, { projectIds: [sec] });
      const mcp = await mcpClient(f.app, limited.secret, 'legacy');
      try {
        const names = async (query: string) =>
          (
            ((await callTool(mcp, 'find_users', { query })).structured?.users ?? []) as {
              name: string;
            }[]
          ).map((u) => u.name);
        expect([await names('Tom'), await names('Piotr')]).toEqual([[], ['Piotr']]);
      } finally {
        await mcp.close();
      }
    });
    it('answers a token limited to a project its owner lost, and one limited to no existing project, like no project at all', async () => {
      const piotrs = await tokenFor(f.app, f.piotr, { projectIds: [sec] });
      await as(f.anna).delete(`/projects/SEC/members/${f.piotr.userId}`).expect(204);
      // The removal revoked it (decision 32): the same 401 as every dead token.
      await mcpPost(f.app)
        .set('Authorization', `Bearer ${piotrs.secret}`)
        .send(LIST_TOOLS)
        .expect(401);
      // A limit naming no project (an empty one is refused by the table and the contract; the matrix pins `[]` in memory) is no project, never every project (decision 27).
      const annas = await tokenFor(f.app, f.anna, { projectIds: [sec] });
      await rows(
        sql`update api_token set project_ids = array[gen_random_uuid()] where id = ${annas.token.id}`,
      );
      const mcp = await mcpClient(f.app, annas.secret, 'modern');
      try {
        expect((await callTool(mcp, 'list_projects')).structured).toEqual({ projects: [] });
        expect((await callTool(mcp, 'search_issues', {})).structured).toEqual({
          issues: [],
          nextCursor: null,
        });
        expect((await callTool(mcp, 'find_users', { query: 'a' })).structured).toEqual({
          users: [],
        });
      } finally {
        await mcp.close();
      }
    });
    it('answers a token whose owner has no organisation role with the same 401 as a dead token', async () => {
      const token = await tokenFor(f.app, tom);
      await rows(sql`delete from role_binding where principal_id = ${tom.userId}`);
      const dead = await mcpPost(f.app)
        .set('Authorization', `Bearer ${token.secret}`)
        .send(LIST_TOOLS)
        .expect(401);
      const unknown = await mcpPost(f.app)
        .set('Authorization', `Bearer wilco_${'0'.repeat(64)}`)
        .send(LIST_TOOLS)
        .expect(401);
      expect([dead.body, dead.headers['www-authenticate']]).toEqual([
        unknown.body,
        unknown.headers['www-authenticate'],
      ]);
    });
  });
});
```

```ts
import { sql } from 'kysely';
import { connect, eventRows, one, rows, TEST_MIGRATION_URL, WRITE_WAITING } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { mcpPost, tokenFor } from './support/mcp.js';

// Decision 21: a binding lost while a write waits stops the write; decision 30: in an MCP batch, every write after the loss is refused too.
describe('bindings change under a write', () => {
  let f: Fleet;
  let sec: string;
  const version = async (n: number) =>
    (
      await one(
        sql<{
          version: number;
        }>`select version from issue where project_id = ${sec}::uuid and number = ${n}`,
      )
    ).version;

  beforeAll(async () => {
    f = await startFleet();
    sec = (
      await client(f.app, f.anna)
        .post('/projects', {
          key: 'SEC',
          name: 'Secret',
          template: 'software',
          visibility: 'private',
        })
        .expect(201)
    ).body.id;
    await client(f.app, f.anna)
      .put(`/projects/SEC/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    for (const title of ['One', 'Two'])
      await client(f.app, f.anna).post('/projects/SEC/issues', { title }).expect(201);
    await createIssue(f, { title: 'In Fleet' });
  });
  afterAll(() => f.app.close());

  // Holds `change` uncommitted, starts `write`, waits until the write is blocked on it, commits, and answers what the write answered.
  async function underChange<T>(
    change: ReturnType<typeof sql>,
    write: () => Promise<T>,
  ): Promise<T> {
    const db = connect(TEST_MIGRATION_URL);
    try {
      const trx = await db.startTransaction().execute();
      let settled = false;
      let answer: Promise<T> | undefined;
      try {
        await change.execute(trx);
        answer = write().finally(() => (settled = true));
        for (let tries = 0; tries < 500 && !settled; tries++) {
          if ((await rows(WRITE_WAITING)).length > 0) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      } finally {
        const waited = !settled;
        await trx.commit().execute();
        expect(waited).toBe(true);
      }
      return await answer!;
    } finally {
      await db.destroy();
    }
  }

  it('refuses a web write whose project binding is lowered while it waits, writing nothing', async () => {
    const before = (await eventRows()).length;
    const v = await version(1);
    const response = await underChange(
      sql`update role_binding set role = 'Viewer' where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`,
      () =>
        client(f.app, f.piotr)
          .patch('/issues/SEC-1', { version: v, title: 'Raced' })
          .then((r) => r),
    );
    expect([response.status, response.body.code]).toEqual([403, 'forbidden']);
    expect((await eventRows()).length).toBe(before);
    await rows(
      sql`update role_binding set role = 'Member' where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`,
    );
  });
  it('lets a write through when the change raised the binding', async () => {
    const v = await version(1);
    const raised = await underChange(
      sql`update role_binding set role = 'Admin' where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`,
      () =>
        client(f.app, f.piotr)
          .patch('/issues/SEC-1', { version: v, title: 'Raised meanwhile' })
          .then((r) => r),
    );
    expect(raised.status).toBe(200);
  });
  it('refuses every write of an MCP batch after the owner lost the project', async () => {
    const token = await tokenFor(f.app, f.piotr, { scope: 'issues:write' });
    const before = (await eventRows()).length;
    const [v1, v2] = [await version(1), await version(2)];
    const call = (id: number, key: string, v: number) => ({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name: 'update_issue', arguments: { key, version: v, title: `Batch ${id}` } },
    });
    const response = await underChange(
      sql`delete from role_binding where principal_id = ${f.piotr.userId} and scope_id = ${sec}::uuid`,
      () =>
        mcpPost(f.app)
          .set('Authorization', `Bearer ${token.secret}`)
          .send([call(1, 'SEC-1', v1), call(2, 'SEC-2', v2)])
          .then((r) => r),
    );
    const codes = response.text
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map(
        (line) =>
          (
            JSON.parse(line.slice(6)) as {
              result: { structuredContent?: { error?: { code: string } } };
            }
          ).result.structuredContent?.error?.code,
      );
    // The batch's access is the request's snapshot, so both calls still find the issue; each one's stillActive reads the binding as it is now and refuses.
    expect(codes).toEqual(['forbidden', 'forbidden']);
    expect((await eventRows()).length).toBe(before);
  });
});
```

- [ ] **Step 2: Run them**

Run: `pnpm --filter @wilco/api test:e2e access-leaks access-races`
Expected: pass. Then break one consumer on purpose (make `readableProject` skip its ability check; make `stillActive` ignore `projectId`) and see the right cases fail, and put it back.

- [ ] **Step 3: Run everything**

Run: `pnpm run ci`
Expected: all pass.

Edge cases this task pins: thirteen routes compared hidden against missing with nothing recorded or written; the project list with no row, no count and no recent actor of the hidden project; `/me` naming no project; `GET /users` keys per role; a Viewer's three refused commands each recorded once; the assignee rule; every read tool, `get_project_schema` and a write tool over MCP; `find_users` within a limited token; a token limited to a lost project (revoked by the removal, the same 401) and one limited to no existing project (sees nothing, finds nobody; an empty limit cannot reach the database, `api_token_project_ids_check`); a role-less token's 401; a web write and both calls of an MCP batch refused after a loss committed while they waited, nothing written; a raise while waiting not refusing.

Browser check: no UI.

- [ ] **Step 4: Checkpoint**

Files: `apps/api/test/access-{leaks,races}.e2e-spec.ts`, `apps/api/test/support/db.ts`, `apps/api/test/mcp-security.e2e-spec.ts`. Suggested message: `test(api): a private project leaks nowhere, and a lost role stops the writes waiting on it`.

---

### Task 9: Mockups first (controller)

This task is the controller's, not an implementer's. The API tasks do not wait for it; Tasks 10 to 16 do (design system principle 8, decisions 51 to 53).

**Files:**
- Create (the controller): `docs/design/beacon/people-light.html`, `people-dark.html`, `people-members-light.html`, `people-members-dark.html`, `filters-light.html`, `filters-dark.html`, each with its `.png` at 1280 px, plus `people-390-light.png`, `people-members-390-light.png` and `filters-390-light.png` (the light HTML at a 390 px viewport); drawn in the Beacon style of the existing Gen 2 mockups with the values of `apps/web/src/styles/tokens.css`, in the form of `connect-*` (each HTML a stack of frames on a tinted sheet, each frame captioned with the state it shows; the generator milestone 5's mockups report names, or its equivalent).
- Modify (the controller): `new-project-light.html`, `new-project-dark.html` and their PNGs (the visibility choice), `controls-light.html`, `controls-dark.html` and their PNGs (the states below that milestone 5 did not draw), `docs/design/design-system.md` row B3 (corrected as decision 52 says).

- [ ] **Step 1: Draw**

Invented data only: Anna K. (Owner, "You"), Jan S. (Admin), Piotr (Member), Tom R. (Member, "Disabled 12 Nov"), for wrapping a display name that is plainly not a person's ("Jan S. – test account for the maintenance crew"), `anna@example.com` and so on, Fleet `FLT`, Secret `SEC` (private), `https://wilco.example.com/sign-in`.

`people-*` (decision 52; R2 sections 3 and 4, trimmed by decision 37: no last seen, no history, no activity strip):
1. Owner view, wide: top bar with the nav "Projects" and "People" (current), page header "People", the lead "People from your allowed domains join by signing in at wilco.example.com/sign-in" with "Copy link" and, in a second frame, the inline "Copied"; the search field (pill, search icon, "Find by name or email"); the list (`li.wl-row`, face 32, name, "You" on Anna's row, email under the name, a role select (closed) on active rows, a role badge on Tom's disabled row with "Disabled 12 Nov", a "More for Piotr" button (`…`)); the row menu open on Piotr's row ("Disable Piotr…").
2. Anna as the last active Owner: her own select disabled (`aria-disabled` look: focusable, muted), the reason under it "You are the only active Owner. Make someone else an Owner before you change your role."; her menu without Disable.
3. Jan S. (Admin) looking at Anna (Owner): Anna's role as a badge with "Only an Owner can change an Owner." as visible small text under it (as the last-Owner reason sits under the disabled select), no menu item Disable.
4. Piotr (Member) view: no lead, no emails, every role a badge, no menus, search "Find by name".
5. The role select open on Jan's row (Owner, Admin, Member, the current marked).
6. Search with no result: "Nobody matches "xyz"." with "Clear search"; the summary line "Showing people matching xyz" is not drawn (screen readers only).
7. A row busy while its change runs (the select busy, the old value), the others usable; the done toast "Piotr is now an Admin.".
8. The confirm dialogs: "Disable Piotr?" (danger, the body of decision 39), "Make yourself a Member?" (danger), "Make Jan S. an Owner?" (default tone).
9. 390 px (`people-390-light.png`): each row stacked (face and name; email; role and menu on the next line), the lead's link wrapping, no horizontal scroll.

`people-members-*` (decision 40): `/projects/SEC/members`, crumb "Secret", h1 "Members", the lead "Organisation Owners and Admins can administer every project."; an Admin's view with rows (Anna "Admin" select, Piotr "Viewer" select, Tom R. disabled: his role as a badge with "Disabled 12 Nov", and "Remove" still in his menu), "Remove" in each row's menu; "Add person" as one inline row under the list: a select "Choose a person" (searchable: its field "Find a person" above the options, two people listed, one marked), a role select (Viewer), and an "Add" button; the self-demotion confirm ("Make yourself a Member of Secret?" / "You will no longer be able to manage its members.", danger); the remove confirm ("Remove Piotr from Secret?" / "Piotr will no longer see Secret or its issues. Assistant tokens limited to Secret stop working." / "Remove Piotr", danger) and the self-removal variant ("You will no longer see Secret."); a frame of an organisation project (Fleet) with a Viewer row carrying the note "Members of the organisation can already work in this project."; a Viewer's read-only view (badges, no Add person, no menus); 390 px.

`filters-*` (decision 53; design system B4): the issue list of Fleet with the bar under the header (`section aria-label="Filters"`): the text field first ("Filter by title or key"), then the pills Status, Type, the Assignee group pill (label, the "Me" face toggle, a chevron button), Priority, Label; frames: no filter; several values ("Status: In progress, Code review", "Type: Bug, Story +2" with the full list as its name, the Assignee group with Me and Piotr pressed); the Status menu open with checked items and the status glyphs; the Assignee menu open with its search field, "Me" and "Unassigned" on top, a "(not found)" item; a pill with a "(not found)" value; "Clear filters" shown; the summary line "Showing issues assigned to Anna K." and, in another frame, "Updating…"; the empty result "Nothing matches these filters." with "Clear filters"; the cleared state; the private project's header line "Private. Visible to its members and to organisation Owners and Admins." and the header's "Members" link; 390 px with the bar wrapped, the text field on its own row first. No counts anywhere.

`new-project-*` (decisions 10, 11): a second tile group under the template, legend "Who sees it", tiles "Everyone in the organisation" (checked by default) and "Private" with its help "Visible to its members and to organisation Owners and Admins."; the aside's "Who sees it" paragraph follows the choice.

`controls-*` (decision 51), the states milestone 5 did not draw: the select menu with a search field above the listbox (closed, open, filtered, nothing found), disabled with its reason below, busy; the confirm dialog in the default tone; the menu panel with items (the row "More" menu); the multi-select menu (search field above `CdkMenuItemCheckbox` items, some checked, one "(not found)"); the multi-select menu's search field drawn as a sibling above the menu, not inside it; the filter pill (inactive, active with values, active with a clear button, focus, open), the group pill with face toggles (pressed, not pressed, focus) and its chevron menu button; the result summary line and "Updating…".

- [ ] **Step 2: The owner sees them**

The owner reviews the files in light and dark. Their changes are made in the HTML before any web task starts; if the owner does not answer, the controller reviews them and builds (decision 51's default). Record the date in the checkpoint message.

- [ ] **Step 3: Correct the design system's B3 row**

As decision 52 says: no invite form, pending invite, remove or activity strip; "last active Owner", not "last admin"; rows are `li.wl-row` with controls, never row links; the mockups named above.

Edge cases the mockups must draw: every state listed, long names and Polish words wrapping, a 10-character project key in the crumb, 390 px. Browser check: the owner opens each HTML file in Chrome in light and dark, at 1280 and 390 px.

- [ ] **Step 4: Checkpoint**

Files: `docs/design/beacon/{people,people-members,filters,new-project,controls}-*`, `docs/design/design-system.md`. Suggested message: `docs: Beacon mockups for people, members, filters and their controls`.

---

### Task 10: Shared controls: confirm dialog, danger tone, select with search, menu directives

> **Amended 2026-11-22 (wave C Task 14).** Built in milestone 6's web group A (`m6-web-a`), before wave C, not in wave C Task 3: the menu directives, the search field and the select's `searchable`, `searchLabel`, `label`, `busy` and `placeholder`. Since wave C the issue page's four rail menus (assignee, type, priority, size) are `app-select`s with `look="property"` and an option template (`issues/details-rail.html`), so only the status menu (`issues/status-control.ts`), the filter menus and the shell's menus take `appMenuPanel`/`appMenuItem`; the sentences below that send the directives to the rail's four menus describe the state before wave C.

**Files:**
- Create (only what Task 0 reported missing): `apps/web/src/app/ui/molecules/confirm-dialog.ts` (+ `.spec.ts`), `apps/web/src/app/ui/molecules/select.ts` (+ `.spec.ts`), the danger tone in `ui/atoms/button.ts`, `button.css`, `link.ts`, `link.css` (+ specs), each as milestone 5's plan Tasks 15 and 16 specify them (Interfaces, specs, edge cases), so milestone 5's web tasks reuse them (decision 15 of this plan), with two differences: `'danger'` is added to the existing `ButtonVariant` and `LinkTone` unions, keeping wave A's `'crumb'` link tone (`link.ts` is `'default' | 'quiet' | 'crumb'`; M5's contract predates it), and the select has the inputs of decision 14 of this plan
- Create: `apps/web/src/app/ui/atoms/menu.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/ui/molecules/select.ts` (`searchable`, `label`, `busy`, `placeholder`), `apps/web/src/app/shell/user-menu.*`, `apps/web/src/app/shell/project-switcher.*`, `apps/web/src/app/issues/issue-page.html` (the menu directives: its assignee, type, priority and size menus use `.menu-panel` and `.menu-item` too; `issue-page.spec.ts` unchanged), `apps/web/src/styles/legacy.css`, the styleguide, `e2e/styleguide/styleguide.spec.ts`

**Interfaces:**
- Consumes: milestone 5's plan Task 15 (`ConfirmDialog.confirm({ heading, body, action, tone }): Promise<boolean>`, `ButtonVariant` with `'danger'`, `LinkTone` with `'danger'`) and Task 16 (`Select<T>` with `options`, `value = model.required<T>()`, `disabled`, `disabledReason`), `@angular/cdk/menu`, `@angular/cdk/listbox`, `@angular/cdk/dialog` (CDK 22.3.0), the menu open motion of design system 4.2.
- Produces:

```ts
// ui/atoms/menu.ts: the look and position of every menu panel and item (design system 5.1 "later atoms": the people row menu is the third user after the user menu and the project switcher).
export const MENU_POSITIONS: ConnectedPosition[]; // under the trigger, aligned to its end, above it when there is no room
@Directive({ selector: '[appMenuPanel]', host: { class: 'wl-menu-panel' } })
export class MenuPanel {}
@Directive({ selector: '[appMenuItem]', host: { class: 'wl-menu-item' } })
export class MenuItem {
  readonly tone = input<'default' | 'danger'>('default');
}

// ui/molecules/select.ts: four inputs more (decision 14 of this plan)
readonly searchable = input(false);
// with searchable: a text field (appInput, label "Find", the placeholder the page passes as `searchLabel`), a sibling before the role="listbox" element, never inside it; typing filters the options by label, case-insensitively; ArrowDown moves into the listbox, Escape clears then closes; "No match" when nothing is left.
readonly searchLabel = input<string>();
readonly label = input<string>(); // the trigger's aria-label when no form field names it ("Role of Piotr")
readonly busy = input(false); // aria-busy on the trigger, the old label kept, the listbox does not open
readonly placeholder = input<string>(); // the trigger's text when `value` matches no option (Select<string | null> starts at null)
// M5's `disabled`, pinned: aria-disabled="true" (never the native attribute), the trigger stays in the tab order, refuses to open, and is described by `disabledReason` through aria-describedby.
```

- [ ] **Step 1: Write the failing specs**

- `menu.spec.ts`: `gives a CDK menu the panel look and its items the item look`, `paints a danger item from its token and keeps its text as the name`, `keeps the CDK roles (menu, menuitem) and the keyboard (arrows, Escape returns focus)`.
- `select.spec.ts` (added): `filters the options as the person types and says when nothing is left`, `moves from the field into the listbox with Arrow Down and chooses with Enter`, `clears the field on the first Escape and closes on the second, keeping the value`, `has no search field unless searchable`, `keeps the search field outside the listbox role`, `takes its name from label without a form field`, `is busy with the old label and does not open`, `shows the placeholder while no option has the value`, `keeps a disabled select focusable and explains it` (aria-disabled, no native disabled, Enter and Space do nothing, the reason in aria-describedby).
- `user-menu.spec.ts` and `project-switcher.spec.ts` keep passing unchanged (same roles and names).
- If Task 0 reported them missing: the specs of milestone 5's Tasks 15 and 16 for `ConfirmDialog`, the danger tone and `Select`, and a `confirm-dialog.spec.ts` case `shows the action in the default tone when asked` (milestone 6's role promotions use it).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/{ui,shell}/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To the contracts above and in design system 5.5, with the look of `controls-*.html`. `.menu-panel` and its item rules move from `legacy.css` into `ui/atoms/menu.ts`'s global style (a `styles` file imported once by `styles.css`, as `list.css` is), the user menu, the switcher and the issue page's four rail menus put `appMenuPanel`/`appMenuItem` on their CDK elements instead of the local classes (grep `menu-panel` and `menu-item` in `apps/web/src`: nothing may be left), and `MENU_POSITIONS` replaces their positions. The search field of the select is an `input[appInput]` inside the overlay, a sibling before the listbox, labelled by `searchLabel`; options that do not match are removed from the listbox (not hidden), so `CdkListbox`'s active option and type-ahead see only what is shown. Add each new state to the styleguide; the styleguide e2e opens the searchable select and the menu panel before its axe scan.

Edge cases this task pins: a select with one option, with none matching the search, with a long Polish label wrapping at 390 px, a disabled select with its reason (focusable, does not open), a busy select, a select with no value yet (the placeholder), Escape twice; a danger menu item; the user menu, the switcher and the issue page's menus unchanged for a keyboard and a screen reader and in look; the `crumb` link tone unchanged.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && pnpm --filter @wilco/web build && pnpm --filter @wilco/e2e exec playwright test --project styleguide && pnpm --filter @wilco/e2e typecheck && pnpm run format:check`
Expected: all pass, no budget warning; state the initial bundle size before and after.

Browser check: `/styleguide` on `ng serve` in Chrome, light and dark, 1280 and 390 px, each part against `controls-*.png` side by side; the keyboard alone through every state; reduced motion on; the user menu, the project switcher and the issue page's four rail menus (assignee, type, priority, size) used once with the keyboard and compared with a screenshot taken before the change, to see nothing changed.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/ui/**`, `apps/web/src/app/shell/**`, `apps/web/src/app/issues/issue-page.html`, `apps/web/src/app/styleguide/**`, `apps/web/src/styles/**`, `e2e/styleguide/styleguide.spec.ts`. Suggested message: `feat(web): menu directives and a select with search, and the dialog and danger tone where missing`.

---

### Task 11: Filter menu, filter pill and result summary

**Files:**
- Create: `apps/web/src/app/ui/molecules/filter-menu.ts` (+ `.spec.ts`), `apps/web/src/app/ui/molecules/filter-pill.ts` (+ `.spec.ts`), `apps/web/src/app/ui/atoms/result-summary.ts` (+ `.spec.ts`)
- Modify: the styleguide, `e2e/styleguide/styleguide.spec.ts`

**Interfaces:**
- Consumes: design system 5.5 (Multi-select menu, Filter pill and group pill, Result summary), `CdkMenu`, `CdkMenuItemCheckbox`, `CdkMenuTrigger` (CDK 22.3.0), `MenuPanel`, `MenuItem` (Task 10), `Face`, `Icon`, `ButtonDirective`, `InputDirective`, `announcePolitely`, the `--delay-busy` token.
- Produces:

```ts
// ui/molecules/filter-menu.ts: a multi-select menu; the page passes its template to the pill that opens it (decision 13 of this plan).
export type FilterOption = { value: string; label: string; glyph?: TemplateRef<unknown> };
@Component({ selector: 'app-filter-menu' })
export class FilterMenu {
  readonly label = input.required<string>();          // names the menu ("Status")
  readonly options = input.required<readonly FilterOption[]>();
  readonly values = model<readonly string[]>([]);      // checked values, in the URL's spelling
  readonly searchable = input(false);                  // a field above the menu (assignee, label): a sibling before the role="menu" element in the panel, never inside it
  readonly notFound = input<readonly string[]>([]);    // checked values no option names: listed as "<value> (not found)", unchecking removes them
  readonly menu = viewChild.required<TemplateRef<unknown>>('menu');
}

// ui/molecules/filter-pill.ts: the trigger of a filter menu, or a group with face toggles (assignee).
@Component({ selector: 'app-filter-pill' })
export class FilterPill {
  readonly label = input.required<string>();           // "Status"
  readonly values = input<readonly string[]>([]);      // display names of the active values; the name is "Status: In progress, Code review", the text shows two and "+N"
  readonly menu = input.required<TemplateRef<unknown>>();
  readonly faces = input<readonly { person: PersonRef; pressed: boolean }[]>([]); // a group pill when given
  readonly toggled = output<string>();                 // a face's person id
  readonly cleared = output<void>();                   // the clear button ("Clear status filter"), shown while values is not empty
}

// ui/atoms/result-summary.ts: the visible line says what the list shows; a change is announced politely, once; "Updating…" only after --delay-busy, never announced.
@Component({ selector: 'app-result-summary' })
export class ResultSummary {
  readonly text = input<string | null>(null);
  readonly busy = input(false);
}
```

- [ ] **Step 1: Write the failing specs**

- `filter-menu.spec.ts`: `is a menu of checkbox items named by its label`, `toggles a value with Space and Enter and stays open`, `filters the items by the search field and moves into them with Arrow Down`, `keeps the search field outside the menu role and types into it without moving focus`, `lists a value no option names as "(not found)" and removes it when unchecked`, `closes with Escape and returns focus to the pill`, `has unique ids with two on one page`.
- `filter-pill.spec.ts`: `is a button that opens its menu, named by the label alone when inactive`, `names the active values in full and shows two and "+N"`, `shows a clear button only while active and emits cleared`, `renders a group of pressed face toggles named "Show issues assigned to Anna K." and emits toggled`, `names the group pill's menu button like a pill, with its values` ("Assignee" inactive, "Assignee: Anna K., Piotr" active), `never shows a count`, `cuts a long value with an ellipsis and keeps the full name`.
- `result-summary.spec.ts`: `shows the text and announces a change once`, `says nothing when the text is null`, `shows "Updating…" only after --delay-busy and never announces it`, `announces the same sentence again after it changed and came back`.

Key events carry `keyCode` (CDK reads it), and queries are local helpers on `document`, as milestone 5's Task 15 says.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/ui/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To the contracts and `controls-*.html`, `filters-*.html`. The pill is 32 px (`--control-md`), padding `0 var(--space-12) 0 var(--space-14)`, 13 px at 550 (the board mockups); its value text has a maximum inline size and an ellipsis; the group pill is `role="group"` with `aria-label` the label, face toggles `button[aria-pressed]` with `app-face` size 24 decorative inside and the accessible name "Show issues assigned to <name>"; the chevron button (`aria-haspopup="menu"`) opens the menu (`[cdkMenuTriggerFor]="menu()"`) and is named like a plain pill ("Assignee", or "Assignee: <values>"). The searchable menu's panel is `<div appMenuPanel>` holding `<input appInput aria-label="Find a status|person|label">` and then `<div cdkMenu aria-label="…">`: a textbox is not an allowed child of `role="menu"` (axe `aria-required-children`; `user-menu.html` keeps its alert outside the menu for the same reason). Arrow Down in the field calls the menu's `focusFirstItem()`; typing stays in the field. Stop rule: if CDK's menu takes the field's keys or its focus on open, make the searchable variant a `cdkListbox` with `cdkListboxMultiple` (`aria-multiselectable`, the combobox-and-listbox pattern) instead, keep the plain variant a menu, and report it. Menus open with the menu open motion; nothing moves on a value change.

Edge cases this task pins: no value, one, two, five (+3), a 100-character value, a `(not found)` value, two menus on one page, Escape, the group with no face, with "Me" only, with three, the group's chevron named with its values, typing in the search field with the menu open.

- [ ] **Step 4: Run the tests**

Run: as Task 10 Step 4.
Expected: all pass; the styleguide scan covers an open plain filter menu and an open searchable one.

Browser check: `/styleguide` as in Task 10, against `controls-*.png` and `filters-*.png`; VoiceOver (or NVDA) reads the pill as "Status: In progress, Code review, menu button", the group's chevron as "Assignee: Anna K., menu button", the search field as an edit field, and each item as a checked or unchecked menu item checkbox; typing in the open searchable menu's field with the keyboard alone filters without the focus jumping.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/ui/**`, `apps/web/src/app/styleguide/**`, `e2e/styleguide/styleguide.spec.ts`. Suggested message: `feat(web): filter menu, filter pill and result summary`.

---

### Task 12: Rights from the project's role, private projects in the web

> **Amended 2026-11-22 (wave C Task 14).** Against wave C's split files, as built in milestone 6's web group B: `canUpdate`/`canMove` live in `IssuePage` (the container) and are passed down to the organisms; `IssueEditor.open(key, mayUpdate)` takes the function (a stored description draft reopens only while it is true); the 403 becomes `SaveOutcome` reason `'forbidden'` in `IssueStore.enqueue` (which reads the project again), with its sentence "You can no longer change issues in this project." in `issues/save-messages.ts`; the assignees come from `IssueStore.people` exactly as before, now `PersonRef[]`, which `assigneeOptions` (`issues/property-options.ts`) already takes; the spec routes that were `GET /users` are `GET /projects/FLT/people` in `issue-page.spec.ts`, `issue-editor.spec.ts` and `issue.store.spec.ts` (no `GET /users` is left in them).

**Files:**
- Create: `apps/web/src/app/issues/project-role.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/api/api-client.ts` (+ `.spec.ts`), `apps/web/src/app/issues/issue-page.ts` (+ `.spec.ts`), `apps/web/src/app/issues/issue.store.ts` (+ `.spec.ts`), `apps/web/src/app/issues/issue-list-page.ts`, `.html` (+ `.spec.ts`), `apps/web/src/app/issues/testing.ts`, `apps/web/src/app/projects/create-project-form.ts` (+ `.spec.ts`), `apps/web/src/app/projects/new-project-page.ts` (+ `.spec.ts`)

**Interfaces:**
- Consumes: `ProjectDetail.role`, `ProjectDetail.visibility`, `projectPeopleSchema`, `createProjectSchema` with `visibility` (Task 4), `RadioTiles`, `RadioTile`, `LinkDirective`.
- Produces: `ApiClient.put(path, body, parser)`, `ApiClient.delete(path): Promise<ApiResult<null>>` (decision 16 of this plan); `IssuePage.canUpdate`/`canMove` and `IssueListPage.mayAdd` from the project's role (`mayWork(role)`: Member or Admin, and no project means no), never `SessionStore.can` (decision 6; decision 2 of this plan); both stores reading the project detail again after a 403 `forbidden`, so a role lowered while the page is open takes the controls away (the client refreshes only `/me` on a 403, which no longer carries project rights); `IssueStore.people: PersonRef[]` from `GET /projects/:key/people` (decision 20); on the issue list header, the line "Private. Visible to its members and to organisation Owners and Admins." for a private project (decision 11); the new-project form's "Who sees it" tiles (decision 10). The header's "Members" line button lands in this task, since the members route already exists (see the `IssueListPage` header below).

- [ ] **Step 1: Write the failing specs**

- `api-client.spec.ts`: `sends PUT with a JSON body`, `answers a DELETE's 204 as ok with null data`, `refreshes the session on a 403 forbidden from PUT and DELETE as from the others`.
- `issue-page.spec.ts`: `shows no edit or move controls to a Viewer although the session may update issues elsewhere` (the session `ANNA` rules, the project detail with `role: 'Viewer'`), `shows them to a Member of a private project whose session rules are a Member's` (`PIOTR` rules, `role: 'Member'`).
- `issue-page.spec.ts` (more): `hides the edit controls after a 403 forbidden and says why` (the PATCH answers 403 `forbidden`, the store reads `GET /projects/FLT` again with `role: 'Viewer'`, the controls go, the toast "You can no longer change issues in this project.", the confirmed value is back).
- `issue.store.spec.ts`: `loads the assignees from the project's people, after the issue`, `keeps working with "Unassigned" only when the people could not be loaded`, `reads the project again after a 403 forbidden and puts back the confirmed issue`.
- `issue-list-page.spec.ts`: `offers quick add by the project's role, not the session's rules` (Viewer: no field, "No issues yet."), `says a private project is private, and who sees it`, `removes quick add after a 403 forbidden` (the POST answers 403, the store reads the project again with `role: 'Viewer'`).
- The fake routes: `issue-page.spec.ts` has 23 `'GET /users'` routes and `issue.store.spec.ts` one (`ok(PEOPLE)`), and the fake server answers 404 to any route it does not know (`api/testing.ts`). Every `'GET /users'` route in these two specs becomes `'GET /projects/FLT/people'`, its body `PersonRef`s (`{ id, name, image }`, no disabled people); grep both files for `GET /users` afterwards, nothing may be left.
- `create-project-form.spec.ts`: `asks who sees the project, everyone by default, and sends the choice`, `explains Private`.
- `issues/testing.ts`: `FLEET` gains `visibility: 'organisation'` and `role: 'Admin'` (Task 4 already added them if the fixtures were touched there).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/{api,issues,projects}/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

`ApiClient`:

```ts
put<T>(path: string, body: object, parser: Parser<T>): Promise<ApiResult<T>> {
  return this.send('PUT', path, body, parser);
}

/** A 204 has no body: it is ok with null data. */
delete(path: string): Promise<ApiResult<null>> {
  return this.send('DELETE', path, undefined, NOTHING);
}

// beside NO_BODY:
const NOTHING: Parser<null> = { safeParse: () => ({ success: true, data: null }) };
```

`IssuePage`: `canUpdate = computed(() => mayWork(this.store.project()?.role))` and `canMove` the same; `IssueListPage.mayAdd` likewise. One exported function in `issues/project-role.ts`, used by both pages (both are in `issues/`): `export const mayWork = (role: ProjectRole | undefined): boolean => role === 'Member' || role === 'Admin';`. Neither page injects `SessionStore` any more: the description drafts live in `IssueEditor` (wave C), which keeps it, and the list page injects it again in Task 15 for `assignee=me`.

After a 403 `forbidden` (the role was lowered while the page was open; `ApiClient` has already refreshed `/me`): `IssueStore.enqueue` reads `GET /projects/:key` again into `project`, so `role` and the controls follow, puts back `confirmed`, and the page toasts "You can no longer change issues in this project." instead of "Your change was not saved. Try again."; `IssueListStore.add` reads the project detail again, so quick add goes, and the page keeps its "Only people with access can add issues here." toast.

`IssueStore.load`: the people request moves after the issue (it needs the issue's project key) into the `Promise.all` with the project and the history: `this.api.get(`/projects/${encodeURIComponent(issue.data.projectKey)}/people`, projectPeopleSchema)`; `people` is `PersonRef[]` (the server already leaves out disabled people and people who cannot read the project); `applied()` reads `{ id, name, image }` from it as before.

`IssueListPage` header: under the heading, when `store.project()?.visibility === 'private'`, a `[lead]` line "Private. Visible to its members and to organisation Owners and Admins." with the lock icon and "Private." in the text colour (`filters-*` frame 10). As built in wave C's order, the header's "Members" link landed with this task (the members route already existed): a `line` button of size `md` with the people icon, before the quick add, shown to every reader of the project (`filters-*` frame 10 draws it so, instead of the `appLink` text link first planned for Task 14, which no longer adds it).

`CreateProjectForm`: a second `app-radio-tiles` after the template, `legend` "Who sees it", value `visibility = model<Visibility>('organisation')`, tiles `organisation` ("Everyone in the organisation", "Everyone who signs in can see it and add issues.") and `private` ("Private", "Visible to its members and to organisation Owners and Admins."); `submitted` carries `visibility`. The page's aside "Who sees it" paragraph follows the choice: "Everyone who signs in can see it and add issues." or "Visible to its members and to organisation Owners and Admins. You become its first member, as its Admin, and add others on its Members page." (the words of the approved `new-project-visibility-*` mockup, which replace this task's first draft).

Edge cases this task pins: a Viewer in a private project, a Member whose session rules would allow but whose project role does not (and the reverse: an organisation Member with an Admin binding in a private project sees the controls), a role lowered while the page is open (the first 403 takes the controls away, no second attempt), the people request failing, a 204 with no body, a private project's line, the visibility default.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass, no budget warning.

Browser check: on the dev stack, Anna creates "Secret" as private (the tile, against `new-project-*.png`); Piotr, given Viewer in it with `curl -X PUT` as Anna (the screen arrives in Task 14), sees the issue list without quick add and the issue page without edit controls; with Piotr as Member and the issue page open, Anna lowers him to Viewer with `curl -X PUT`, Piotr saves a title: one 403, the toast, the controls gone; the private line against `filters-*.png`'s header frame; light and dark, 1280 and 390 px, keyboard only.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/{api,issues,projects}/**`. Suggested message: `feat(web): rights from the project's role, private projects at creation, assignees who can read`.

---

### Task 13: The people screen

**Files:**
- Create: `apps/web/src/app/people/row-actions.ts` (+ `.spec.ts`), `apps/web/src/app/people/people.store.ts` (+ `.spec.ts`), `apps/web/src/app/people/people-page.ts`, `.html` (+ `.spec.ts`), `apps/web/src/app/people/person-row.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/app.routes.ts` (+ `app.config.spec.ts`), `apps/web/src/app/shell/top-bar.*` (+ spec), `scripts/ui-boundaries.test.mjs` (`people` in `FEATURES`), `docs/design/design-system.md` 6.4 (the `people` row)

**Interfaces:**
- Consumes: `GET /users`, `PATCH /users/:id/role`, `POST /users/:id/disable|enable` (unchanged, decision 36), `userListSchema`, `userListItemSchema` (email optional, Task 7), `SessionStore` (`person`, `role`, `refresh`), `ConfirmDialog`, `Select`, `MenuPanel`, `MenuItem`, `Chip`, `Face`, `Page`, `PageHeader`, `PageState`, `EmptyState`, `InputDirective`, `ButtonDirective`, `LinkDirective`, `ResultSummary`, `.wl-list`, `ToastService`, `Retry`, `@angular/cdk/clipboard` (`Clipboard`, installed with the CDK).
- Produces: route `/people` (lazy, `signedIn`, title "People – wilco"); "People" in the top bar nav for everyone signed in (decision 38); `rowActions` (decision 38); `PeopleStore` (load, changeRole, disable, enable; outcomes, no toasts); `PeoplePage` (container); `PersonRow` (feature-local organism).

```ts
// people/people.store.ts
export type PersonOutcome =
  | { ok: true; person: UserListItem }
  | { ok: false; reason: 'last_owner' | 'forbidden' | 'gone' | 'failed' };
@Injectable()
export class PeopleStore {
  readonly people: Signal<readonly UserListItem[]>;
  readonly state: Signal<'loading' | 'ready' | 'failed'>;
  readonly busy: Signal<ReadonlySet<string>>; // ids with a change on its way
  load(): Promise<void>;
  changeRole(id: string, role: OrganisationRole): Promise<PersonOutcome>;
  disable(id: string): Promise<PersonOutcome>;
  enable(id: string): Promise<PersonOutcome>;
}
```

- [ ] **Step 1: Write the failing specs**

`people/row-actions.ts` (new file) and its spec, one case per row of R2's table 3.1:

```ts
import type { OrganisationRole, UserListItem } from '@wilco/contracts';

/** What a people row offers its viewer. `roles` empty: the role shows as a badge, with `reason` as visible text under it when there is one. */
export type RowActions = {
  readonly roles: readonly OrganisationRole[];
  /** The select is shown but cannot be used (the last active Owner's own row). */
  readonly locked: boolean;
  readonly reason: string | null;
  readonly disable: boolean;
  readonly enable: boolean;
};

export const LAST_OWNER_REASON = $localize`You are the only active Owner. Make someone else an Owner before you change your role.`;
export const OWNER_ONLY_REASON = $localize`Only an Owner can change an Owner.`;

const NOTHING: RowActions = {
  roles: [],
  locked: false,
  reason: null,
  disable: false,
  enable: false,
};

/** The controls of one row, for a caller with an organisation role. Mirrors ability.ts (`updateRole`, `disable`, `nameOwner`, the Admin's `cannot` on Owners) and MembershipService (`isLastActiveOwner`, no disabling yourself): change both. Only hides controls; the server decides (decision 38). */
export function rowActions(
  caller: { id: string; role: OrganisationRole },
  person: Pick<UserListItem, 'id' | 'organisationRole' | 'disabledAt'>,
  activeOwners: number,
): RowActions {
  if (caller.role === 'Member') return NOTHING;
  const self = person.id === caller.id;
  const disabled = person.disabledAt !== null;
  if (caller.role === 'Admin' && person.organisationRole === 'Owner')
    return { ...NOTHING, reason: OWNER_ONLY_REASON };
  if (disabled) return { ...NOTHING, enable: true };
  const roles: readonly OrganisationRole[] =
    caller.role === 'Owner' ? ['Owner', 'Admin', 'Member'] : ['Admin', 'Member'];
  const lastOwner = person.organisationRole === 'Owner' && activeOwners <= 1;
  if (lastOwner) return { ...NOTHING, roles, locked: true, reason: LAST_OWNER_REASON };
  return { roles, locked: false, reason: null, disable: !self, enable: false };
}
```

```ts
import { LAST_OWNER_REASON, OWNER_ONLY_REASON, rowActions } from './row-actions';

const ANNA = 'a';
const person = (
  id: string,
  organisationRole: 'Owner' | 'Admin' | 'Member',
  disabledAt: string | null = null,
) => ({ id, organisationRole, disabledAt });
const all = ['Owner', 'Admin', 'Member'];

describe('rowActions, one case per row of R2 table 3.1', () => {
  it.each([
    [
      'Owner, an active Member',
      'Owner',
      person('p', 'Member'),
      2,
      { roles: all, locked: false, reason: null, disable: true, enable: false },
    ],
    [
      'Owner, own row, another Owner active',
      'Owner',
      person(ANNA, 'Owner'),
      2,
      { roles: all, locked: false, reason: null, disable: false, enable: false },
    ],
    [
      'Owner, own row, last active Owner',
      'Owner',
      person(ANNA, 'Owner'),
      1,
      { roles: all, locked: true, reason: LAST_OWNER_REASON, disable: false, enable: false },
    ],
    [
      'Owner, a disabled person',
      'Owner',
      person('t', 'Member', '2026-11-12T10:00:00.000Z'),
      1,
      { roles: [], locked: false, reason: null, disable: false, enable: true },
    ],
    [
      'Admin, an active Admin',
      'Admin',
      person('j', 'Admin'),
      1,
      { roles: ['Admin', 'Member'], locked: false, reason: null, disable: true, enable: false },
    ],
    [
      'Admin, own row',
      'Admin',
      person(ANNA, 'Admin'),
      1,
      { roles: ['Admin', 'Member'], locked: false, reason: null, disable: false, enable: false },
    ],
    [
      'Admin, an Owner',
      'Admin',
      person('o', 'Owner'),
      1,
      { roles: [], locked: false, reason: OWNER_ONLY_REASON, disable: false, enable: false },
    ],
    [
      'Admin, a disabled Owner',
      'Admin',
      person('o', 'Owner', '2026-11-12T10:00:00.000Z'),
      1,
      { roles: [], locked: false, reason: OWNER_ONLY_REASON, disable: false, enable: false },
    ],
    [
      'Admin, a disabled Member',
      'Admin',
      person('t', 'Member', '2026-11-12T10:00:00.000Z'),
      1,
      { roles: [], locked: false, reason: null, disable: false, enable: true },
    ],
    [
      'Member, anyone',
      'Member',
      person('p', 'Admin'),
      1,
      { roles: [], locked: false, reason: null, disable: false, enable: false },
    ],
  ] as const)('%s', (_name, role, row, owners, expected) => {
    expect(rowActions({ id: ANNA, role }, row, owners)).toEqual(expected);
  });
});
```

- `people.store.spec.ts`: `loads the people once`, `replaces the row with the server's answer and never changes it before`, `maps 409 last_owner, 403 forbidden and 404 to their reasons, everything else to failed`, `keeps one request per row and lets other rows change meanwhile`, `drops an answer for a list loaded again meanwhile`.
- `person-row.spec.ts`: `names the select "Role of Piotr" and says the role with it`, `shows a badge with its reason as text in the row when the role cannot change` (a description on a chip, a generic element outside the tab order, is read by no screen reader in browse mode), `disables the last Owner's select but keeps it focusable, with the reason in aria-describedby`, `offers "More for Piotr" with Disable or Enable as rowActions says`, `marks "You" and "Disabled 12 Nov" in text`, `is busy while its change runs and keeps the old value`.
- `people-page.spec.ts`: `shows Owners and Admins the lead with Copy link and the emails`, `copies the sign-in address and says "Copied" inline`, `shows Members the list without lead, emails or controls`, `filters by name, and by email for Owners and Admins, and writes ?q= without a history entry`, `says "Nobody matches "xyz"." with Clear search, and announces it through the summary`, `confirms a disable, a promotion to Owner, a demotion of another Owner and a self-demotion with decision 39's words, and nothing else`, `toasts "Piotr is now an Admin." after the server answered`, `reloads the list after 409 last_owner, 404 and 403` (after a 403 the client has already refreshed the session: the page does not ask again), `refreshes the session after a self-demotion` (a 200, so nobody else does), `returns focus to the row's trigger after the dialog`.
- `top-bar.spec.ts`: `shows "People" in the nav for everyone signed in, current on /people`.
- `app.config.spec.ts`: `/people` is lazy, guarded, titled "People – wilco".

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/{people,shell}/**' && node --test scripts/ui-boundaries.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `people-*.png`. One `h1` "People" in `app-page-header`; for Owners and Admins the lead "People from your allowed domains join by signing in at <origin>/sign-in" with "Copy link" (`location.origin + '/sign-in'`, CDK `Clipboard`, the inline "Copied" of milestone 5's copy button if it exists, otherwise an inline status beside the button, `role="status"`); the search `input[appInput][shape=pill]` labelled "Find by name or email" (Members: "Find by name"), filtering on input in the browser (ponytail: about 2,000 people, then `q` and a cursor, decision 36), `?q=` written with `replaceUrl`; a `ul.wl-list` of `li.wl-row` `PersonRow`s labelled by a visually hidden heading; `app-result-summary` says "Showing people matching anna" (never a total), and "Nobody matches "xyz"." when the search leaves nobody, so the empty result is announced too. `PersonRow` takes `person`, `actions: RowActions`, `you: boolean`, `busy: boolean` and emits `role`, `disable`, `enable`; `rowActions` gets `activeOwners` counted from the loaded list. Confirmations through `ConfirmDialog` with decision 39's headings, bodies and actions (danger for disabling and self-demotion); no dialog for Admin and Member changes of someone else and for Enable ("Tom R. can sign in again. Their old assistant tokens stay revoked."). `PersonRow` renders `actions.reason` as visible small text under the badge or the disabled select (`.wl-caption`, `--text3`), the select's `aria-describedby` pointing at it when there is a select. `rowActions` takes `(caller: { id, role }, person, activeOwners)` rather than decision 38's `(callerRole, callerId, person, activeOwnerCount)`: the same inputs, one object for the caller (a small departure in form only). Errors as decision 38 and R2 3.12 say; after a 403 the page reloads its list (`ApiClient` has already refreshed the session); `SessionStore.refresh()` only after a self-demotion, which answers 200. The route is lazy; the nav link "People" gets `peopleCurrent = computed(() => this.path() === '/people' ? 'page' : null)` beside `projectsCurrent` in `top-bar.ts`, bound with `[attr.aria-current]` as "Projects" is.

Edge cases this task pins: every row of R2 3.1, the last active Owner, a self-demotion, a race ending in 409, a 404, a 403, an offline failure keeping the old value, hundreds of rows (a spec with 500 people renders and filters), long names wrapping to two lines, two people with the same name (emails tell them apart for Owners and Admins), a reason heard by a screen reader as text in the row, a search with no result announced, 390 px stacking.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass; the initial bundle unchanged (lazy route) and stated.

Browser check: on the dev stack as Anna and as Piotr (a second browser profile), against `people-*.png` side by side, light and dark, 1280 and 390 px, keyboard only (Tab order per row: role select, then "More for Piotr"), VoiceOver or NVDA on the select, the dialogs, Jan's view of Anna's row (the reason read as text) and a search with no result; then on the built app served by the API (CSP), the copy link working.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/people/**`, `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.config.spec.ts`, `apps/web/src/app/shell/top-bar.*`, `scripts/ui-boundaries.test.mjs`, `docs/design/design-system.md`. Suggested message: `feat(web): the people screen with roles, disabling and enabling`.

---

### Task 14: The members screen

**Files:**
- Create: `apps/web/src/app/people/members.store.ts` (+ `.spec.ts`), `apps/web/src/app/people/members-page.ts`, `.html` (+ `.spec.ts`), `apps/web/src/app/people/member-row.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/app.routes.ts` (+ `app.config.spec.ts`), nothing on the issue list (the header's "Members" line button landed in Task 12)

**Interfaces:**
- Consumes: `GET /projects/:key` (`role`, `visibility`, `name`), `GET`, `PUT`, `DELETE /projects/:key/members[/:userId]`, `GET /users` (the add picker: it must offer people who cannot read the project yet; only `administer` callers reach it, decision 20), `projectMemberListSchema`, `projectMemberSchema`, `projectDetailSchema`, `userListSchema`, `ApiClient.put`, `ApiClient.delete` (Task 12), `Select` with `searchable` (Task 10), `ConfirmDialog`, `MenuPanel`, `MenuItem`, `Chip`, the page parts, `SessionStore.person`.
- Produces: route `/projects/:key/members` (lazy, `signedIn`, title "<KEY> members – wilco"); `MembersStore` (load the project and its members together, put, remove; outcomes); `MembersPage`; `MemberRow`.

- [ ] **Step 1: Write the failing specs**

- `members.store.spec.ts`: `loads the project and its members`, `answers missing for a 404 of either`, `replaces or adds the member with the server's answer`, `removes the row on 204`, `maps 403 to forbidden and 422 to unknown`.
- `member-row.spec.ts`: `names the select "Role of Piotr in Secret"`, `shows a badge to someone who cannot administer`, `offers "Remove" in "More for Piotr"`, `shows decision 4's note on a Viewer row of an organisation project`, `shows a disabled member's role as a badge and still offers Remove`.
- `members-page.spec.ts`: `shows the lead "Organisation Owners and Admins can administer every project."`, `offers Add person and the role selects only with role Admin`, `lists in the add picker the active people who are not members, searchable by name`, `adds through one inline row: a person, a role and Add`, `tells two people of the same name apart with (1) and (2), and names the one added in the toast`, `confirms a removal only when it ends access, with decision 40's words, and "You will no longer see Secret." for yourself`, `confirms lowering yourself with "Make yourself a Member of Secret?"`, `hides the controls after the caller lowers their own role` (the store reads `GET /projects/SEC` again with the list), `goes to the project list with "You are no longer a member of Secret." after removing yourself from a private project`, `shows "Project not found" for a hidden or missing key, and for a key that cannot exist without asking the server`, `reloads after a 403` (the client has already refreshed the session).
- `issue-list-page.spec.ts` (moved from Task 12): `links to the project's members`.
- `app.config.spec.ts`: the route, lazy and guarded.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/people/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `people-members-*.png`. Crumb back to the issue list ("<project name>"), h1 "Members"; the lead; rows by name; for a project Admin (role `Admin`) a role select per row (Admin, Member, Viewer; `label` "Role of Piotr in Secret", `busy` while its change runs), a "More for <name>" menu with "Remove", and "Add person" as one inline row under the list: a searchable `Select<string | null>` with `placeholder` "Choose a person" over `GET /users` without the current members and without disabled people, a role `Select` (Viewer by default) and an "Add" button, disabled until a person is chosen; badges otherwise. A disabled member (`disabledAt` set) shows their role as a badge with "Disabled 12 Nov", never a select (the server refuses a change for someone who is not active, 422 `userId: unknown`), and keeps "Remove" in the menu. Two people of the same name in the picker: options carry the name only (a project Admin who is an organisation Member gets no emails, decision 35), so two equal labels get " (1)", " (2)" in list order, and the done toast "Piotr is now a Viewer of Secret." names the person added; owner question in "Plan check log" (S3). After any PUT or DELETE whose `userId` is the caller's own (`SessionStore.person().id`), the store reads `GET /projects/:key` with the list, so a self-demotion takes the controls away; a self-demotion is confirmed in the danger tone with decision 20 of this plan's words. `MembersStore.load` answers `missing` without a request when the route key fails `PROJECT_KEY` (so `..` never reaches an API path). "Ends access" for the confirmation is computed as the server does (decision 10 of this plan): the project is private and the person is not an organisation Owner or Admin (the members' list answers no organisation role, so the page reads it from `GET /users`, which an Admin has loaded for the picker). After a self-removal that ends access, navigate to `/` with a done toast. Errors: 403 reloads (the client has already refreshed the session); 404 shows the missing state; 422 `userId: unknown` toasts "<name> cannot be added. They may have been disabled." and reloads the picker.

Edge cases this task pins: an organisation project (the note on Viewer rows), a private one, the last explicit Admin removed (allowed), self-removal, a self-demotion (the controls go), a hidden key, a key that cannot exist (no request), a Viewer's read-only view, a person disabled meanwhile, a disabled member (badge, Remove kept), two people of the same name in the picker, 390 px.

- [ ] **Step 4: Run the tests**

Run: as Task 13 Step 4.

Browser check: on the dev stack, Anna opens Members from Secret's issue list, on `/projects/SEC/members` adds Piotr as Viewer, changes him to Member, removes him (confirm), against `people-members-*.png`; a disabled member's row; Piotr's read-only view; Jan made project Admin lowers himself to Member and sees the controls go; light and dark, 1280 and 390 px, keyboard only; the built app (CSP).

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/people/**`, `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.config.spec.ts`, `apps/web/src/app/issues/issue-list-page.*`. Suggested message: `feat(web): the members screen of a project`.

---

### Task 15: Filters on the issue list, in the URL

> **Amended 2026-11-22 (wave C Task 14, and as milestone 6's web group C built it).** Wave C rebuilt the issue list as `IssueListPage` (container) over `IssueList`/`IssueRow` (`issues/issue-list.ts`, `issue-row.ts`), with no status column at 1280. The filter bar (`issues/filter-bar.ts`) and the summary line sit between the page header and `app-issue-list`; rows swap through `IssueList`'s `items` without motion (`stagger` false on a filter change) and the list takes `busy` for `aria-busy`; the empty filtered result is a state of the page, not of `IssueList`: `app-empty-state` without a heading ("Nothing matches these filters.", the quiet mark and Clear filters, filters frames 05 and 08). Where the build departs from the listing below: `summary()` never answers null; without filters it says "Showing all issues." (filters frame 01, so Clear filters is said too), a single label says "Showing issues labelled sso." and the text alone "Showing issues matching “sso”." (frames 05 and 08 compose longer sentences, which cannot be translated whole, so anything more says "matching your filters"); an emptied list keeps the line's sentence and says "Nothing matches these filters." through `ResultSummary`'s new `spoken` input, instead of putting that sentence on the line; the line follows the rows on screen (`IssueListStore.shown`), so it keeps its sentence while a change is on its way; `IssueListStore.add(title, show)` takes the predicate and asks it when the answer comes; `filterPairs` builds both the request's query and the canonical-address check, which compares values, never encoded strings; the store also loads the people and labels once per project (`loadPeople`, `loadLabels`), at once when the address names someone or a label. Angular kept the query keys in insertion order and dropped a null key (checked in a scratch spec, Step 1). Clear filters moves focus to the text field (frame 09). `FilterPill` gained `opened` (the menu opened) and `FilterMenu` renders an option's glyph with the option as its context. After the group's review: Show more pages the rows on screen (`shown`, with their cursor) and asks nothing while a refresh runs; a failed people or labels read is asked again on the next open; every answered filter change is announced once, also when its sentence is the same (`ResultSummary.revision`, given `store.shown()`); a text still waiting for its 250 ms gives way to a change from outside the bar (Clear filters, Back); Clear filters always puts focus in the text field, and an answer that took away the focused control puts it on the h1; a failed refresh keeps the address and the rows, as above, and puts "Try again" on the summary line until a refresh answers; more than one unnamed person reads "several people" (no plural forms in a computed name); pill values follow the project's order; the assignee and label menus have a fixed width, scroll inside themselves and are placed again once their people or labels arrive (`FilterPill.reposition()`).

**Files:**
- Create: `apps/web/src/app/issues/filters.ts` (+ `.spec.ts`), `apps/web/src/app/issues/filter-bar.ts`, `.html` (+ `.spec.ts`)
- Modify: `apps/web/src/app/issues/issue-list.store.ts` (+ `.spec.ts`), `apps/web/src/app/issues/issue-list-page.ts`, `.html` (+ `.spec.ts`)

**Interfaces:**
- Consumes: `FILTER_VALUE`, `FILTER_TEXT`, `FILTER_VALUES_CAP`, `prioritySchema`, `issueListSchema` (Task 6), `projectPeopleSchema`, `projectLabelsSchema` (Task 4), `FilterMenu`, `FilterPill`, `ResultSummary` (Task 11), `ActivatedRoute.queryParamMap`, `Router`, `toSignal`, `PRIORITY_NAMES`, `StatusGlyph`, `TypeIcon`, `PriorityGlyph`.
- Produces: the pure functions below; `IssueListStore.load(key, filters)` (project, first page) and `refresh(filters)` (only the list: keeps the rows, `refreshing` signal, drops older answers by `run`, answers false on failure), `more()` sending the same filters with the cursor, `add(title)` inserting only when `matches(...)` (decision 47); `FilterBar` (feature-local organism: text field, five pills, menus, Clear filters; emits the next `Filters` and whether the change starts a history entry); the page reading the URL only, writing it with `router.navigate([], { relativeTo, queryParams: filterParams(next), replaceUrl })`.

- [ ] **Step 1: Verify the key order, then write the failing specs**

Decision 42's item to verify, first: in a scratch spec, `router.navigate([], { queryParams: { text: 'a', status: ['x'], label: ['b'] } })` then `router.url` is `/?text=a&status=x&label=b` (keys in insertion order), and `queryParams: { status: null }` removes the key. If Angular sorts keys or keeps a null, report it: `filterParams` then builds the URL through `UrlTree` itself.

`issues/filters.ts` (new file):

```ts
import {
  FILTER_TEXT,
  FILTER_VALUE,
  FILTER_VALUES_CAP,
  type IssueListItem,
  type Priority,
  prioritySchema,
} from '@wilco/contracts';

/** The issue list's filters as the URL holds them (decision 42): names for status and type, `me`, `none` or an id for assignee. */
export type Filters = {
  readonly text: string | null;
  readonly status: readonly string[];
  readonly type: readonly string[];
  readonly assignee: readonly string[];
  readonly priority: readonly Priority[];
  readonly label: readonly string[];
};
export type FilterKey = Exclude<keyof Filters, 'text'>;
/** The URL's key order, text first (decision 42). */
export const FILTER_KEYS: readonly FilterKey[] = [
  'status',
  'type',
  'assignee',
  'priority',
  'label',
];
export const NO_FILTERS: Filters = {
  text: null,
  status: [],
  type: [],
  assignee: [],
  priority: [],
  label: [],
};

const LEVEL: Readonly<Record<string, number>> = Object.fromEntries(
  prioritySchema.options.map((priority, index) => [priority, index]),
);
const codePoints = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const folded = (value: string) => value.toLowerCase();
/** The order inside a key, computed from the URL alone, so a rename never reorders a link: priority by level, assignee `me`, `none`, then ids, the rest by lower-cased code points. */
const ORDER: Record<FilterKey, (a: string, b: string) => number> = {
  status: (a, b) => codePoints(folded(a), folded(b)),
  type: (a, b) => codePoints(folded(a), folded(b)),
  label: (a, b) => codePoints(folded(a), folded(b)),
  priority: (a, b) => (LEVEL[a] ?? 0) - (LEVEL[b] ?? 0),
  assignee: (a, b) => {
    const rank = (v: string) => (v === 'me' ? 0 : v === 'none' ? 1 : 2);
    return rank(a) - rank(b) || codePoints(a, b);
  },
};

/** Something with repeated query keys, as Angular's `ParamMap` is. */
export type QueryValues = { getAll(name: string): string[] };

/** The canonical filters of a URL, leniently: a malformed value is dropped, values are trimmed by their schema, deduplicated case-insensitively, sorted by ORDER and capped at FILTER_VALUES_CAP per key. A well-formed value that names nothing is kept (its pill says "(not found)"). Unknown keys are ignored. */
export function parseFilters(params: QueryValues): Filters {
  const values = (key: FilterKey): string[] => {
    const kept = new Map<string, string>();
    for (const raw of params.getAll(key)) {
      const parsed = FILTER_VALUE[key].safeParse(raw);
      if (parsed.success && !kept.has(folded(parsed.data)))
        kept.set(folded(parsed.data), parsed.data);
    }
    return [...kept.values()].sort(ORDER[key]).slice(0, FILTER_VALUES_CAP);
  };
  const text = FILTER_TEXT.safeParse(params.getAll('text')[0] ?? '');
  return {
    text: text.success ? text.data : null,
    status: values('status'),
    type: values('type'),
    assignee: values('assignee'),
    priority: values('priority') as Priority[],
    label: values('label'),
  };
}

/** The query parameters of the filters, in the canonical key order, defaults left out: what `router.navigate([], { queryParams })` writes. A key set to null is removed from the address. */
export function filterParams(filters: Filters): Record<string, string | string[] | null> {
  const params: Record<string, string | string[] | null> = { text: filters.text };
  for (const key of FILTER_KEYS) params[key] = filters[key].length > 0 ? [...filters[key]] : null;
  return params;
}

/** One string per filter set, to tell whether two URLs ask for the same list. */
export const filtersKey = (filters: Filters): string => JSON.stringify(filterParams(filters));

export const hasFilters = (filters: Filters): boolean =>
  filters.text !== null || FILTER_KEYS.some((key) => filters[key].length > 0);

/** Whether an issue the page just created belongs in the filtered list, on the fields a new issue has (labels are empty on create, so a label filter never matches). Mirrors IssueService.search: change both. */
export function matches(issue: IssueListItem, filters: Filters, me: string): boolean {
  const any = (wanted: readonly string[], value: string) =>
    wanted.length === 0 || wanted.some((w) => folded(w) === folded(value));
  const assignee = issue.assignee?.id ?? null;
  const text = filters.text === null ? null : folded(filters.text);
  return (
    any(filters.status, issue.status.name) &&
    any(filters.type, issue.type.name) &&
    (filters.priority.length === 0 || filters.priority.includes(issue.priority)) &&
    filters.label.length === 0 &&
    (filters.assignee.length === 0 ||
      filters.assignee.some((a) =>
        a === 'none' ? assignee === null : (a === 'me' ? me : a) === assignee,
      )) &&
    (text === null ||
      folded(issue.title).includes(text) ||
      issue.key.toLowerCase().startsWith(text))
  );
}

/** The result summary line (decision 47): what the filters show, never a total; null without filters. One active key that names people gets its own sentence. `nameOf` gives a person's name from the people already loaded, or null. */
export function summary(filters: Filters, nameOf: (id: string) => string | null): string | null {
  if (!hasFilters(filters)) return null;
  const only = filters.text === null && FILTER_KEYS.filter((key) => filters[key].length > 0);
  if (only && only.length === 1 && only[0] === 'assignee' && filters.assignee.length === 1) {
    const [who] = filters.assignee;
    if (who === 'me') return $localize`Showing issues assigned to you.`;
    if (who === 'none') return $localize`Showing issues nobody is assigned to.`;
    const name = who === undefined ? null : nameOf(who);
    if (name !== null) return $localize`Showing issues assigned to ${name}:name:.`;
  }
  return $localize`Showing issues matching your filters.`;
}
```

```ts
import { filterParams, filtersKey, hasFilters, NO_FILTERS, parseFilters } from './filters';

const url = (query: string) => {
  const search = new URLSearchParams(query);
  return { getAll: (name: string) => search.getAll(name) };
};
const ANNA = '019aa0c0-0000-7000-8000-000000000001';

describe('parseFilters and filterParams', () => {
  it('reads repeated keys, trims, sorts and deduplicates without project data', () => {
    expect(
      parseFilters(
        url(
          `status=Code%20review&status=%20In%20progress&status=code%20REVIEW&assignee=${ANNA}&assignee=none&assignee=me&priority=low&priority=highest&text=%20sso%20`,
        ),
      ),
    ).toEqual({
      text: 'sso',
      status: ['Code review', 'In progress'],
      type: [],
      assignee: ['me', 'none', ANNA],
      priority: ['highest', 'low'],
      label: [],
    });
  });
  it('drops malformed values and caps each key at 20', () => {
    const many = Array.from({ length: 25 }, (_, i) => `label=l${String(i).padStart(2, '0')}`).join(
      '&',
    );
    const parsed = parseFilters(
      url(
        `priority=urgent&assignee=ME&assignee=not-a-uuid&text=${'x'.repeat(101)}&status=&${many}`,
      ),
    );
    expect([
      parsed.priority,
      parsed.assignee,
      parsed.text,
      parsed.status,
      parsed.label.length,
    ]).toEqual([[], [], null, [], 20]);
  });
  it('round-trips to one canonical address, key order text first, defaults left out', () => {
    const filters = parseFilters(url('label=b&type=Bug&text=a&status=Done'));
    expect(Object.entries(filterParams(filters)).filter(([, v]) => v !== null)).toEqual([
      ['text', 'a'],
      ['status', ['Done']],
      ['type', ['Bug']],
      ['label', ['b']],
    ]);
    expect(filtersKey(parseFilters(url('type=Bug&text=a&status=Done&label=b')))).toBe(
      filtersKey(filters),
    );
    expect([hasFilters(NO_FILTERS), hasFilters(filters)]).toEqual([false, true]);
  });
});
```

Add to `filters.spec.ts`: `matches an issue on status, type, priority, assignee (me, none, an id) and text, and never on a label`; `summary`: null without filters, "Showing issues assigned to you." for `assignee=me` alone, "Showing issues assigned to Anna K." when the name is known, "Showing issues matching your filters." otherwise and for an unknown id.

- `issue-list.store.spec.ts`: `asks the list with the filters as repeated keys`, `keeps the rows while a refresh runs and replaces them when it answers`, `drops an answer older than the latest refresh`, `keeps the old rows and answers false when a refresh fails`, `sends the filters with the cursor on Show more and drops the cursor on a filter change`, `inserts a created issue only when it matches the filters`.
- `filter-bar.spec.ts`: `shows the pills in the URL's key order after the text field`, `names a pill by its values in the project's names, and a missing one "(not found)"`, `pushes one history entry for the first change after a menu opens and replaces for the next`, `debounces the text by 250 ms and pushes on the first change after focus`, `shows Clear filters only with a filter, and pushes when used`, `offers Me and Unassigned on top of the project's people, loaded on first open or at once when the URL names ids`, `reads "Assignee: 1 person" until the people arrive`, `shows "Me" and the selected people as face toggles`.
- `issue-list-page.spec.ts`: `opens with the filters of a pasted URL and rewrites a malformed one with replaceUrl`, `does not reload for an equal canonical filter`, `skips the view transition on a query-only change` (the existing `shouldSkipTransition`), `says "Nothing matches these filters." with Clear filters, and "No issues yet." without filters`, `announces "Nothing matches these filters." when a refresh empties the list`, `announces the summary once after a refresh, never a total`, `says "Updating…" only after --delay-busy`, `toasts "The issues could not be updated. Try again." and keeps the filters and the rows`, `says "Added FLT-12. It is hidden by your filters." when the new issue does not match`, `wraps the bar at 390 px with the text field first`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/**'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To `filters-*.png` and decision 47. The page derives `filters = computed(() => parseFilters(this.params()))` from `toSignal(route.queryParamMap)`, compares by `filtersKey`, and on a key change calls `store.load(key, filters)`, on a filter change only `store.refresh(filters)`; when `filterParams(parseFilters(url))` differs from the address it navigates once with `replaceUrl: true`. The store builds the query with `URLSearchParams` (`append` per value, in `filterParams`'s order). Menus get their options from the loaded `ProjectDetail` (statuses with their glyph, types with their icon), the five priorities with `PRIORITY_NAMES`, the project's people (`GET /projects/:key/people`, decision 46: at once when the URL names an id, else on the Assignee menu's first open) with "Me" and "Unassigned" on top, the project's labels (`GET /projects/:key/labels`, on the Label menu's first open). A status or type the URL names that the project does not have is listed "(not found)"; a person not among the project's people is "(not found)" without a name. One history entry per gesture: the first change after a menu opens pushes (no `replaceUrl`), later toggles while it stays open replace; the text field pushes on its first change after focus and replaces after, debounced 250 ms; Clear filters pushes. The list keeps `aria-label="Issues"`, gets `aria-busy` while refreshing; rows swap without motion; the summary is `app-result-summary`, given ``store.items().length === 0 ? $localize`Nothing matches these filters.` : summary(...)``, so an emptied list is announced as empty. The page reads `session.person()?.id` for `matches(issue, filters, me)` (it kept `SessionStore` in Task 12). Escaping is Angular's: the text is never bound to `innerHTML` or the title. A crafted link can put up to 100 characters of its own text on a pill with "(not found)" (content, never markup): the pill's ellipsis already cuts it, and nothing more is done.

Edge cases this task pins: a pasted URL with every key, malformed values, 25 labels (capped at 20 and rewritten), an unknown key (ignored and dropped from the address), a renamed status ("(not found)"), `assignee=me` meaning the viewer, Back restoring the previous filter set, a reload keeping it, an empty result (announced as empty), a refresh failing, quick add hidden by the filters, two quick changes (the older answer dropped), a crafted "(not found)" value (escaped, cut by the pill's ellipsis), 390 px.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass; the issue list chunk size before and after stated.

Browser check: on the dev stack with Fleet holding twenty issues, against `filters-*.png` side by side, light and dark, 1280 and 390 px; keyboard only (Tab: text field, pills, Clear filters, list; Enter, Space or Arrow Down opens a menu; Escape returns to the pill); VoiceOver or NVDA hears the summary once per change, "Nothing matches these filters." when a change empties the list, and never "Updating…"; Back and Forward step through filter sets; the built app (CSP).

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/**`. Suggested message: `feat(web): filters on the issue list, kept in the URL`.

---

### Task 16: Browser flows with axe

**Files:**
- Create: `e2e/flows/people.spec.ts`, `e2e/flows/private-project.spec.ts`, `e2e/flows/filters.spec.ts`

**Interfaces:**
- Consumes: the M3 flow's sign-in steps, `checkAccessibility(page, name)`, Playwright's `browser` fixture for a second person, the compose stack of `scripts/e2e.sh` (the database is kept between runs: decision 17 of this plan).
- Produces: decision 50's three flows.

- [ ] **Step 1: Write the flows**

A shared helper at the top of each file (no new support file: three lines):

```ts
const run = Date.now().toString(36); // emails and names take it as it is
const tail = run.slice(-6).toUpperCase(); // keys: `S${tail}`, `F${tail}`, within ^[A-Z][A-Z0-9]{1,9}$
async function signIn(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
}
```

`people.spec.ts`: Jan (`jan.${run}@example.com`, "Jan S. <run>") and Piotr (`piotr.${run}@example.com`) sign in once each in their own context, so they exist; Anna signs in and opens People from the nav; `checkAccessibility(page, 'the people list')`; Anna's own select is disabled with its reason only when she is the only active Owner (read the list: assert the reason is in `aria-describedby` exactly when no other row shows an active Owner); she makes Jan an Admin (no dialog; the toast "Jan S. <run> is now an Admin."); opens "More for Piotr <run>", Disable, the dialog (`checkAccessibility(page, 'the disable dialog')`), "Disable Piotr <run>"; the row says "Disabled"; Enable, the toast; Piotr's context then signs in again (the disable ended his sessions) and opens People: the read-only list, no emails (`expect(page.getByText(\`anna@example.com\`)).toHaveCount(0)`), no select; `checkAccessibility(page, 'the people list for a Member')`. In `finally`, Anna's context restores Jan to Member and enables Piotr through the API, so a failed run leaves no Admin behind.

`private-project.spec.ts`: Anna creates "Secret <run>" with key `S${tail}` as Private (the tile); Piotr (`piotr.p.${run}@example.com`, named "Piotr P. <run>": the kept database holds a Piotr from every earlier run) opens `/projects/<key>`: "Project not found"; Anna opens Members from the issue list, Add person, searches "Piotr P. <run>", Viewer, Add; `checkAccessibility(page, 'the members screen')`; Piotr reloads: the issue list without quick add, an issue (created by Anna) without edit controls; Anna removes Piotr (the dialog with "Piotr … will no longer see Secret …", `checkAccessibility`), Piotr reloads: "Project not found".

`filters.spec.ts`: Anna creates a project `F${tail}` from the `software` template (it has "To do", "Done" and the type "Bug"; `simple` has no Bug) and, through `page.request` with wilco's Origin, six issues:

| Title | Type | Assignee | Priority | Labels | Status |
|---|---|---|---|---|---|
| Bug one | Bug | Anna | medium | | To do |
| Bug two | Bug | none | high | | To do |
| Task three | Task | Anna | medium | | To do |
| Task four | Task | none | high | | To do |
| Task five | Task | none | medium | `sso` | To do |
| Task six | Task | Anna | medium | | Done |

then opens `/projects/<key>?type=Bug&assignee=me` pasted; the list shows "Bug one" alone and the summary; toggles Status "To do" in the menu (the URL gains `status=To%20do`), toggles Assignee off; `page.goBack()` restores `assignee=me`; Clear filters: all issues, no query; a filter with no match: "Nothing matches these filters."; reload keeps the filters; `checkAccessibility` with a menu open and on the empty result.

- [ ] **Step 2: Run them**

Run: `pnpm run e2e`
Expected: the earlier flows and the styleguide test pass, plus these three, each axe scan clean in light and dark. Then break one on purpose (expect the Viewer to see quick add) and see it fail, and put it back.

Edge cases this task pins: the flows end to end through the built image (CSP on), a second person in a second context, run-unique people and keys so reruns never collide, cleanup in `finally`, axe on every new state in two themes. Browser check: this task is the browser check, plus watching each flow once headed.

- [ ] **Step 3: Checkpoint**

Files: `e2e/flows/{people,private-project,filters}.spec.ts`. Suggested message: `test(e2e): people, a private project and filters in the URL`.

---

### Task 17: README, spec and design system

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`, `docs/design/design-system.md`

**Interfaces:**
- Consumes: the decisions of this plan and of `decisions.md`, the owner's rulings on its eight owner questions and on this plan's decision 19 and the same-name picker (S3 in the plan check log) (the defaults when none was given).
- Produces: documents that say what exists after milestone 6.

- [ ] **Step 1: README**

One paragraph per line. "What is here today": project roles (Admin, Member, Viewer), private projects chosen at creation, the members screen, the people screen, filters on the issue list in the URL. A section "Who sees what": the organisation roles and project roles, "the highest wins", that organisation Owners and Admins see and administer every project ("Private" hides a project from organisation Members only), that a token never does more than its owner and its project limit. "The audit log": refused issue commands (403) and project member changes are recorded, with the number of tokens a removal revoked. "Known limits": web sessions have no rate limit, so a Viewer's deliberate script can append refused-command entries without bound (decision 31; the fix when needed is a per-person limit); removing a binding ends that access at once and revokes only the person's tokens limited to that project, sessions live on (decision 32); lowering an organisation Owner or Admin to Member revokes no token: their tokens limited to a private project they lost read nothing, and read again if they are raised back (decision 19 of this plan, unless the owner ruled otherwise); the people list is loaded whole (about 2,000 people); visibility cannot be changed after creation until project settings (milestone 7); `assignee=me` in a shared link means its reader. The README's paragraph that sent an Owner to `PATCH /api/v1/users/:id/role` points to the people screen.

- [ ] **Step 2: Spec**

Each paragraph stays one line: section 7 (`role_binding` for projects: the three roles, the index); section 8 (the new audit actions); section 9 (what each project role can do in phase 1, `administer`, Admins in private projects, assignment and `find_users` limited to readers, binding removal, the email rule, the no-role token 401); section 10 (`find_users` within the token's projects); section 11 (the addresses `/people`, `/projects/<key>/members`, the issue list's query keys; People built after its mockup); section 17 ("Milestones" item 6 as built); section 18 (the ten owner questions, the eight of `decisions.md` and this plan's two, with their rulings or defaults).

- [ ] **Step 3: Design system**

5.1: the menu directives built, `app-result-summary` added; 5.2: none; 5.5: Select (searchable), Multi-select menu, Filter pill, Result summary, Dialog, Danger tone marked "built (milestone 6)" or "(milestone 5)" as they were, Role badge as `app-chip` (decision 12 of this plan), the people row and member row as feature-local organisms, the filter pill taking the menu as a template and drawing faces with `app-face` (decision 13 of this plan); 6.4: the `people` row; 11: B3 and B4 as built with their mockup names.

- [ ] **Step 4: Check the formatting**

Run: `pnpm run format:check`
Expected: pass.

Edge cases: the README's sentences match the screens' words (copied from the templates, never typed by hand). Browser check: none beyond following "Who sees what" on the dev stack once.

- [ ] **Step 5: Checkpoint**

Files: `README.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md`, `docs/design/design-system.md`. Suggested message: `docs: project access, people and filters`.

---

### Task 18: As built (controller)

After the last task and the whole-branch review, the controller appends an "As built" section to this plan, in the form of M3's: "Departures and rulings" (where the code departs from this plan or settled what it left open, from the milestone's ledger and the task reports, the plan above not rewritten) and "Carried forward" (what milestone 7 or later inherits). It records at least: the owner's rulings on decisions 10, 11, 31, 32, 35, 37, 40 and 51, on this plan's decision 19 (no revocation on demotion) and on the same-name picker (S3 in the plan check log); that `narrowForToken`'s fail-closed branch is unreachable by the rules as built and untested; that `lostRights` compares explicit bindings, so an Admin losing a creator's binding mid-write is refused once (Task 3); the EXPLAIN numbers of Task 6 Step 4 and any index added; whether Express parsed repeated keys as R3 read it; whether Angular kept the query keys' order; whether milestone 5's web parts had landed or Task 10 built them; the initial bundle size before and after; any test seen failing only intermittently. Carried forward at least: resolutions only on done statuses and the composite FK against moving issues (milestone 7, decision 34); changing visibility and what happens to Members who lose implicit access (milestone 7, decision 10); an Admin listing or revoking other people's tokens (decision 33); a per-person limit on refused commands (decision 31).

Edge cases: none (a record). Browser check: no UI.

Suggested message: `docs: record milestone 6 as built`.

---

## Done for this milestone

- `pnpm run ci` exits 0 and the end-to-end run passes with the three new flows; each flow and the accessibility checks were seen to fail when they should.
- The 288 rows of the ability matrix pass against CASL and against `visibleProjectIds` and `readersOf`; a private project answers like a missing one on every REST route and MCP tool, and appears in no list, count, people list or recent actors of someone without a role in it.
- An organisation Owner or Admin creates a private project, adds Piotr as Viewer on its members screen, Piotr reads it and cannot change it (403, recorded), and after his removal he gets "not found" again and his tokens limited to it no longer work.
- A role lost while a write waits stops the write, in a web request and in every call of an MCP batch; a member removal never deadlocks with a write in flight.
- On `/people` an Owner changes roles, disables and enables people with the confirmations of decision 39; a Member sees the list without emails or controls; the last active Owner's select explains why it cannot change.
- The issue list filters by status, type, assignee, priority, label and text, from and into the URL, Back and reload included, with the summary and the empty result, in the list's own order.
- Every page and part of this milestone was compared on screenshots in light and dark at 1280 and 390 px with its mockup, used with the keyboard alone and a screen reader, and run on the built app without a Content-Security-Policy violation.
- The README, the spec and the design system name what this plan settled.

## Not in this milestone

From decision 54, unchanged: groups as role holders and the read-only Auditor (phase 3); an organisation audit view and person history (phase 3); invitations by email and outside guests; people with a project role but no organisation role; saved filters; the `updated` filter on the web (reserved URL key); filters on the board; changing visibility, project settings and archiving (milestone 7); listing or revoking other people's tokens (decision 33); deleting and restoring issues (phase 2); last seen; a per-person rate limit on refused commands. Also not here: indexes for selective filters beyond `issue_project_list` (named in the migration's `ponytail:` comment, added when Task 6's measurement asks), a labels table, server-side search or paging of people.

## As built (2026-11-22)

Where the code departs from this plan or settled what it left open, taken from the task reports of groups m6a, m6b and m6c (API), m6-web-a, m6-web-b and m6-web-c, and the plan's own amended notes of 2026-11-22 under Tasks 10, 12 and 15. The plan above is not rewritten. Commits: the plan `56f8b33`, `e4ccdea`; the mockups `578bf47`; API Task 1 `a78151d`, Tasks 2 and 3 `47c0bc6`, Tasks 4 and 5 `4125dae`, Tasks 6 to 8 `f31eebe` and fix round `3840321`, merged into the milestone 5 web branch at `e2e1409`; fixture fix `50311e2`; web Tasks 10, 11, 13, 14 `f3d1f58`, `6e590e8`, `9e8e753`, `feab6b8`; Task 12 `ef11b28` (on `feat/wave-c`); Tasks 15 to 17 `7cad843`, `e89f9d2`, `1f8d962`, `35ff35b`.

### Departures and rulings

- The owner ruled on none of decisions 10, 11, 31, 32, 35, 37, 40 and 51, this plan's decision 19 or the same-name picker (S3); each default was built and spec section 18 lists it with its default: visibility chosen at creation only (10); organisation Admins see and administer private projects (11); refused web commands audited without a rate limit, named in Known limits (31); a binding removal revokes only tokens limited to the lost project, no sessions (32); Members see no email (35); no last seen or person history (37); the members screen built (40); the controller builds after its own review when the owner has not answered (51); a demotion revokes no token (19); " (1)", " (2)" after equal names in the picker (S3).
- `narrowForToken`'s fail-closed branch (a condition on the limit key that is not a plain `$in`) cannot be reached by the rules as built and has no test; it stays, commented.
- `lostRights` compares explicit bindings, so an organisation Owner or Admin whose explicit project binding (a creator's) is removed while a write waits is refused once (Task 3, accepted as planned).
- Task 1 fix round: `0006` also narrows the application role's UPDATE on `role_binding` to `(role)` (the plan said no grant); the migration's header says so.
- Task 3 fix round: `stillActive`, `liveBindings` and `lostRights` take a list of projects, and `TokenService.create` rechecks the token's whole limit, because the snapshot let a limit name a project whose binding was just removed. Task 5 reads the target's `user` row `for share` before `revokeLimitedTo`, so a token create in flight commits first and its token is revoked; a race test covers it. `/me` builds its rules from the organisation binding only.
- Task 4: the exact-keys case in `project-list.e2e-spec.ts` gained `role` and `visibility` (the plan said it passes unchanged). `getSchema` answers the one 404 on drift, because `readableProject` refuses before `readRole` runs; only `list` (and, after Task 6, `search` and `find`) fail loudly with `drifted`. Fix round: `?query=%00` on a project's people answered 500, now 400 through `storable()`; the email in a PUT answer follows the caller's live role.
- Task 6 Step 4, PostgreSQL 18 with 100,000 issues in one project (page 50), with and without `issue_project_list`: no filter, first page 0.235 ms against 66.8 ms; cursor half way 0.179 against 27.3; a rare assignee 0.672 against 11.7; a rare label 1.9 against 37.6; text that matches nothing 61.5 against 31.3 (the planner walks the whole range in index order); labels 18.5 against 19.5. Nothing over 200 ms, so no index beyond `issue_project_list`; the migration's `ponytail:` comment names the pg_trgm index for text. Full plans in the ledger's `m6c-filters-explain.txt`.
- Express 5 hands one value as a string and two as an array with no `query parser` setting (R3's reading held, `app.ts` unchanged). Angular kept the query keys in insertion order and dropped a null key (checked in a scratch spec, Task 15 Step 1).
- Task 6 fix round: one `resolveMe` in `issue.service.ts` for the filters and the write tools; `toItem` takes `withEmail` as a required argument. Task 7: `find` throws `drifted('user', …)` on a refused row instead of dropping it. Task 8: `underChange` decides "waited" from a seen `WRITE_WAITING` match.
- Milestone 5's web parts had landed before Task 10 (`d481b63`, `217cca2`); Task 10 built on them the menu directives, `app-search-field` (a new atom, three users) and the select's `searchable`, `searchLabel`, `label`, `busy`, `placeholder` and `emptyLabel`. The issue page kept its legacy menus until wave C. `ApiClient.put` and `delete` were pulled forward from Task 12.
- Task 11: a pill showing "+N" is named "Type: Bug, Story +2 more: Task, Epic", and a face toggle with a word is named by it ("Show issues assigned to Me"), because axe's label-in-name rule refused the plan's names; the group pill is `FilterPill` with `faces`, not the separate component frame 07 proposes; the role badge is `app-chip tone="role"`.
- Task 12: the 403 is the `SaveOutcome` reason `'forbidden'` shown by the page, not a toast from the store (wave C made the store answer outcomes); neither page injects `SessionStore`; the Members link landed here as a `line` button with the people icon shown to every reader; new-project words follow `new-project-visibility-*`; decision 20 amended (an organisation Owner or Admin lowering their own binding is not asked). Fix round: after a `forbidden` refusal an open description stays on screen read-only with Close only, the draft kept in session storage.
- Task 15: summary sentences say "Showing issues matching your filters." beyond one value of one key (the mockup's composed sentences cannot be translated whole), "Showing all issues." without filters; the empty sentence is spoken through `ResultSummary.spoken`; the line follows the rows on screen; no status column (wave C's owner default); frame 04's hollow face, divider and disabled people not built. Fix round: Show more pages the rows on screen; a failed refresh keeps the address and the rows and offers "Try again" on the summary line; two or more unnamed people read "several people"; menus have a fixed width, scroll and are placed again when people or labels arrive.
- Initial bundle: 384.88 kB before Task 10, 387.78 kB after group A, 387.79 kB after Task 12, 398.58 kB after Task 15 (the contracts index pulled `mcp.js` and its zod pieces into `main`), 393.83 kB after wave C's subpath fix (`d1747b2`, warning now 396 kB, error 420 kB).
- Seen failing only intermittently, none reproduced on a rerun: `GET /projects/FLT` answering 500 inside `startFleet` (`mcp-read` modern, `access-races`, `issues-read` with `tokens` in one CI run; the 5xx was not captured because the test logger is off); connection timeouts and a failed `token-auth` hook on the shared test database; one file failing with 6 skipped right after a build; the styleguide split and `wl-enter` cases (now polled).

### Not verified

- Real Google sign-in (every flow and check used the development sign-in), Safari and Firefox (Chrome only), VoiceOver or NVDA (axe and keyboard walks only). The "Done for this milestone" bullet on a screen reader does not hold yet.
- `m6-web-c`'s fix round recorded no CI tail of its own; the last full CI on the tree is the bundle fixer's: contracts 30, API unit 544, API e2e 817 in 37 files, web 1106 in 113 files, token and boundary tests 48, Playwright 51 (flows `connect`, `issue-history`, `page-transition`, `issue-details`, `filters`, `people`, `private-project` and the styleguide).

### Carried forward

- Milestone 7: resolutions only on done statuses and the composite foreign key against moving issues (decision 34); changing visibility and what happens to Members who lose implicit access (decision 10); create rechecking visibility under the lock once visibility can change.
- Later: an Admin listing or revoking other people's tokens (decision 33); a per-person limit on refused commands (decision 31).
- Owner questions with the default that applies: `find_users` confirms a guessed whole email for a Member (default: kept, M5 decision 26); which 200 labels the cap keeps (default: alphabetical); after a failed filter change keep the address with Try again (built) or roll it back; the read-only description after a 403; the header action alignment and 390 order against filters frame 10; a quiet line telling a Viewer why there are no controls; underline the sign-in address in the people lead; the narrow top bar inside a project; the switcher's check mark; the pill's 10 against 12 end padding; the new app-designed words listed in the m6-web-a fix report.
- Controller decisions left open: `getSchema`'s drift answering 404 instead of a loud 500; a static pin on the three `role_binding` writers (`write-path.spec.ts` was frozen); `endsAccess` as a fourth copy of the read rule; printing 5xx errors in e2e runs; a 404 on a write (removed while the page is open) should reload into the missing state; one `reloadProject` once the board reads it a third time.
- Other deferred minors: duplicated person and member row parts; the top bar's hand-written visually hidden rule and `--brand-hidden`; an `--input-radius` token for the search field; menu panes flush with the viewport edge at 390; loading states of the people and members screens; the title "NOPE members – wilco" on a missing project; Clear filters on a project with no issues at all.

## Plan check log

From `.superpowers/research/m6/plan-check-fresh.md` (fresh), `plan-check-api.md` (api) and `plan-check-web-security.md` (web, S, E). Each finding was checked against `wilco-m5` at `2facde2`, the web working tree, or by running the revised fragments (see the next section).

- fresh-1 (blocker): accepted in substance, with api-F1's fix instead of the service-level block: `project_ids = '{}'` breaks `api_token_project_ids_check`; the case now sets `array[gen_random_uuid()]` (run: passes) and is retitled "limited to no existing project"; `[]` stays pinned in memory by the matrix and in SQL by `visible-projects.e2e-spec.ts` (Task 2).
- fresh-2 (blocker): accepted with api-F2's fix (Jan creates SEC), which was run; the extra `delete from role_binding` is not needed.
- fresh-3 (blocker): accepted: the `scope_type = 'organisation'` filter alone leaves LAB's creator binding at Admin; Task 4 also deletes Piotr's project bindings (run: passes).
- fresh-4 (blocker): accepted: an Admin's issue rule has no condition, so the wrong-type half is `true` too; the case is Member only plus one Admin pin (run: unit suite 542 pass).
- fresh-5 (blocker): accepted: the API reads `@wilco/contracts` from `dist`; Task 2's Step 2 and Step 4 build it first.
- fresh-6 (blocker): accepted: the private `readableProject` uses `ProjectSubject` until Task 6.
- fresh-7 (blocker): accepted: the instruction rested on a wrong reason; `ownerAccess` stays and the case passes unchanged (run).
- fresh-8 (blocker): accepted (same as api-F3, first case): `token-auth` added to Task 4 with `expect.arrayContaining`.
- fresh-9 (blocker): accepted (same as api-F4): `getProjectSchemaOutput` in `mcp-read`.
- fresh-10 (blocker): accepted: Task 4 Step 4 names every web fixture a grep finds (including `api-client.spec.ts`, `project-list.spec.ts`, `new-project-page.spec.ts`), and asks for the grep again.
- fresh-11 (blocker): accepted (same as api-F3, second case): `token-auth` added to Task 7, `toBeNull()`.
- fresh-12 (blocker): accepted: "lists everyone" calls as Anna (run: passes with the Member case).
- fresh-13 (should): accepted: Task 4's cases are appended at the end of `projects.e2e-spec.ts`.
- fresh-14 (should): accepted: Task 12 replaces every `'GET /users'` route (23 in `issue-page.spec.ts`, 1 in `issue.store.spec.ts`, not eleven).
- fresh-15 (should): accepted: the `me` case signs in Piotr with a project binding; noted as a pin that does not fail first (run: passes).
- fresh-16 (should): accepted (same as web-W4): the issue page's menus take the directives in Task 10.
- fresh-17 (should): accepted, merged with web-W3: `disabled` pinned as `aria-disabled`, focusable, with a spec.
- fresh-18 (should): accepted as plan decision 19, a marked Departure from decision 32 (same as api-F5, S2); owner question.
- fresh-19 (should): accepted: Task 3 has its own `membership.service.ts` diff, taken from the checked tree and applied to `wilco-m5` with `patch -l` (clean).
- fresh-20 (should): accepted: `issues-update.e2e-spec.ts` in Task 3's Files with a fragment; a pin (run: passes).
- fresh-21 (nit): accepted: the bound Member is its own case (run: passes).
- fresh-22 (nit): accepted: `from: ProjectRole`; `role` of a removal stays nullable (a refused removal of a non-member) and the comment says so (run: typecheck clean).
- fresh-23 (nit): accepted: "and find_users" dropped from the title and Review Focus 1.
- fresh-24 (nit): accepted: the "Members" link moves to Task 14.
- fresh-25 (nit): accepted: `'./row-actions'`.
- fresh-26 (nit): accepted: the form of `rowActions`' arguments is noted in Task 13.
- fresh-27 (nit): accepted: Task 18 records the fail-closed branch as unreachable and untested.
- fresh-28 (nit): accepted (same as web-W11): `peopleCurrent` beside `projectsCurrent`.
- fresh-29 (nit): accepted: the keys are `S`/`F` plus the run's last six characters upper-cased (emails keep `run` as it is); "the disable ended his sessions" (same as E1).
- fresh-30 (nit): accepted: a role-less person case in `project-members` (run: passes).
- fresh-31 (nit): accepted in part: the confusing sentence is replaced; the case stays (it adds Tom and the name filter, and was run).
- fresh-32 (nit): accepted as a note in Task 3 and Task 18; no code change.
- api-F1 (important): accepted, see fresh-1.
- api-F2 (important): accepted, see fresh-2.
- api-F3 (important): accepted, see fresh-8 and fresh-11.
- api-F4 (minor): accepted, see fresh-9.
- api-F5 (owner's call): accepted as option (a), plan decision 19; owner question.
- api-F6 (minor): accepted: Task 0 names both `visible-projects` rows and lists `ownerAccess` and `project-list` as "expected to pass unchanged".
- api-F7 (nit): accepted: the queries table's labels row.
- api-F8 (nit): no change, as the report says (34 ms, under Task 6's 200 ms; the `ponytail:` comment names `pg_trgm`).
- web-W1 (should): accepted: both stores read the project again after a 403 `forbidden`, with specs, an edge case and a browser step in Task 12.
- web-W2 (should): accepted: the search field is a sibling of the menu (Task 11) and of the listbox (Task 10), with a spec, an axe scan of the open searchable menu, and a stop rule (fall back to `cdkListbox` multiple, and report).
- web-W3 (should): accepted: `label`, `busy`, `placeholder` (no type change: `Select<string | null>`), plan decision 14; Add person is one inline row, drawn in Task 9.
- web-W4 (should): accepted, see fresh-16.
- web-W5 (should): accepted: a disabled member shows a badge and keeps Remove; spec and mockup frame.
- web-W6 (should): accepted: the store reads the project after the caller's own change; the copy is plan decision 20.
- web-W7 (should): accepted: the reason is visible text in the row; spec renamed, mockup frame 3 changed.
- web-W8 (should): accepted: the empty result goes through the summary on the issue list and the people search.
- web-W9 (should): accepted: the chevron is named like a pill; spec and screen-reader check.
- web-W10 (should): accepted: `'danger'` is added to the existing unions, `crumb` kept.
- web-W11 (nit): accepted, see fresh-28.
- web-W12 (nit): accepted: no second `/me` after a 403 in Tasks 13 and 14; the explicit refresh stays after a self-demotion (200).
- web-W13 (nit): accepted: both issue pages keep `SessionStore` (Task 12).
- web-W14 (nit): accepted: `MembersStore.load` checks `PROJECT_KEY` before any request.
- web-W15 (nit): accepted as a note and an edge case in Task 15; no cap: the pill's ellipsis already cuts the value and Angular escapes it.
- S1 (should): accepted: member commands take the organisation row `for share` first; Global Constraints' lock order, the `command()` comment and `membership.service.ts`'s comment updated; race test `waits for an organisation role change in flight, and revokes by the role it committed` (run: fails without the line, passes with it; nothing takes a project or issue row and then the organisation row, checked by grep of every row lock in `apps/api/src`).
- S2 (should): accepted, see fresh-18 (option b of the report, the narrower rule, until the owner rules).
- S3 (nit): accepted as the cheapest fix (" (1)", " (2)" on equal labels, the toast naming the person) and raised as an owner question: the other choice widens decision 35.
- E1 (nit): accepted, see fresh-29.
- E2 (nit): accepted: "Piotr P. <run>".
- E3 (nit): accepted: the six issues are a table, from the `software` template.
- E4 (checked): no change.

## Checked against the code (2026-11-20)

Run, in a clone of the plan check's tree (`m6-spikes/revise/repo` in the session scratchpad: `wilco-m5` at `2facde2` with every API listing of Tasks 1 to 8 applied) on the scratch PostgreSQL 18.4 of the plan check (port 55433, database `m6check`), Node 24, with this revision's changes applied: every inline fragment for an existing API spec (`ability.spec.ts`, `audit-log.service.spec.ts`, `visible-projects`, `me`, `issues-read`, `issues-create`, `issues-update`, `projects`, `mcp-read`, `token-auth`, `mcp-eras`, `people`, `mcp-http`, `packages/contracts/src/projects.spec.ts`), the revised `access-leaks` line, the two new `project-members` cases, the organisation lock in `ProjectMembersService.command` and the `AuditDetails` type.

- `pnpm exec vitest run --config vitest.config.e2e.ts --exclude 'test/zz-*'`: `Test Files 37 passed (37)`, `Tests 809 passed (809)` (the plan check had 14 failures with no flip applied).
- `pnpm exec vitest run` (API unit): 542 passed. `packages/contracts` `vitest run`: 17 passed.
- `tsc --noEmit` over `apps/api`: no error. `oxlint --type-aware src/ test/`: no warning outside the scratch `zz-*` spikes. `prettier --check src test`: clean.
- The S1 race case failed before the organisation lock was added (`expected false to be true`) and passed after it, with `access-races` and the rest of `project-members` (18 tests).
- Task 3's `membership.service.ts` diff applied with `patch -l` to `wilco-m5`'s file, cleanly; then Task 2's `bindingsOf` prose and Task 7's trimmed diff, cleanly, giving the checked tree's file (whitespace-normalised). Task 3's `audit-log.service.ts` diff applied to `wilco-m5`'s file gives the checked tree's file.
- The whole-file listings of Tasks 1 to 8 match the run tree after whitespace normalisation (`project-members.service.ts`, `project-members`, `access-leaks`, `access-races`, `issue-filters`, `ability.ts`, `visible-projects.ts`, `still-active.ts`, `access-matrix.ts`, `ability-matrix.spec.ts`, `access-agreement`, `project-access-schema`).
- `prettier --check` on this plan: clean.

Not run: each task's own intermediate "all pass" step (only the state after Task 8 was run); the intermediate-state findings fresh-5 (contracts built before Task 2's tests) and fresh-6 (`ProjectSubject` kept until Task 6) are confirmed by reading the code only; two Task 4 fragments were not applied (the `project-list.e2e-spec.ts` pin of `visibility` and `role`, and the `createProjectSchema` case for a missing visibility and `'secret'`); anything in `apps/web` (no Angular test, no build, no Playwright run): the web changes of this revision (W1 to W15, fresh-10, 14, 16, 17, 24, 25, 28) are read against the code only, and W2's search field beside a `CdkMenu` carries a stop rule because CDK's focus handling there is unverified; the Task 16 flows; the contracts' web-facing fixtures of Task 4 Step 4 (named by grep, not edited); Task 6 Step 4's EXPLAIN (the plan check measured it: `plan-check-api.md`); `db:types` (the plan check found it unchanged). Neither repository was edited apart from this plan; docker, port 3000, port 54320, `wilco_test` and `wilco_test_m5` were not touched.
