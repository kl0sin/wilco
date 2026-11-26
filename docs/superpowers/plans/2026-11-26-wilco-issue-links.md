# wilco links between issues: implementation plan (2026-11-26)

**Design:** `docs/superpowers/specs/2026-11-26-wilco-issue-links-design.md` (final; variant A, a "Linked issues" section between Description and Activity, chosen by the owner on 2026-11-26). Its sections are cited by name ("Data", "API", "The order of checks", "MCP and personal tokens", "Permissions and visibility", "Loops and blocking", "The page", "The board card and the rows", "Architecture in the web app", "Verification") and its tables are not repeated where a citation is enough; what a developer has to type (SQL, contracts, signatures) is written out here, copied from the design where the design has it, so nobody builds from memory of the design. Where this plan and the design differ, the design wins, except for the points under "Calls made while writing", which settle what the design leaves open or what the code forces; any other difference the developer finds is reported, not decided. **Working prototype:** `/path/to/wilco/.superpowers/prototypes/issue-links/index.html`, `notes.md` and `shots/` beside it (variant A and the board's "one line" frames are the ones built). `.superpowers/` exists only in the main checkout, so these paths are absolute.

**Branch and worktrees:** `feat/issue-links`, in the worktree `/path/to/wilco-composer`. That worktree sits today at 982134c, 19 commits behind `main` (it has no `apps/api/src/issues/undo.service.ts`); before delivery 1 the controller moves the branch to `main` (c31d155 or later), and the code paths and lines in this plan are `main`'s at c31d155. Three deliveries, built in order, one at a time, by one developer after another. Each delivery is built in this worktree on a branch cut from `main` after the previous merge, so each review sees one delivery's diff (the branch names are the controller's call). Each then goes: its new flow files run on the real stack and fixed until green; one review against the merge bar written below for it; one fix pass; the new flow files once more; one full CI run (`pnpm run ci`); a fast-forward merge into `main` by the controller. The merge bar of each delivery is fixed here, before its review starts; a finding outside its bar is a follow-up item, not a reason to hold the merge. No delivery is split during its review. Each delivery leaves the app working and worth having on its own.

**Global constraints:** the conventions of `/path/to/wilco/.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/constraints.md`, `implementer-protocol.md` and `reviewer-protocol.md` (Node through nvm, specs first with the failing run kept for the report, prettier on changed files, no commits by the developer, prose never hard-wrapped, invented data only: Dispatch DSP, Depot floor DPF, Anna K., Piotr, Jan S.; the existing fixtures `apps/api/test/support/fleet.ts`, `apps/api/test/support/comments.ts`, `apps/web/src/app/issues/testing.ts`, `session/testing.ts` and `api/testing.ts` are reused as code); every behaviour pinned by today's specs and flows stays unless a task below lists the expectation it changes; tokens only; light and dark; 390 px; reduced motion; forced colours by the built rules; axe in flows with no rule switched off; budgets (initial bundle warning 396 kB, error 420 kB; `anyComponentStyle` 4 kB is an error); `$localize` or `i18n` for every string, reusing sentences that exist; the breakpoints are only `(width < 640px)` and `(width < 900px)` (`scripts/tokens.test.mjs`), plus `(pointer: coarse)` and `(hover: none)`. **Allowed edits of documents:** `README.md` in delivery 1 (the MCP tools sentence) and delivery 3 (one paragraph on links); `docs/design/design-system.md` in deliveries 2 and 3; in delivery 3 only, the product specification `docs/superpowers/specs/2026-11-19-wilco-design.md` at the lines the design's build order names (the roles table's "Later: … link", the board's chips paragraph, the MCP phase 2 row, the link kinds of history); nothing else under `docs/superpowers/specs/`, the links design included.

**Commands the deliveries use.** API unit specs: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && pnpm --filter @wilco/api test -- src/issues/link` (change the path). API end-to-end against PostgreSQL: `pnpm --filter @wilco/api test:e2e -- test/links.e2e-spec.ts` (change the file; the suite migrates `wilco_test` itself; use `127.0.0.1`, never `localhost`, in any database address a test builds). Generated database types after the migration: `DATABASE_URL=<the wilco_test address scripts/ci.sh uses> pnpm --filter @wilco/api db:types` (CI runs `db:types:verify`). Contracts: `pnpm --filter @wilco/contracts test`. Web unit specs: `pnpm --filter @wilco/web exec ng test --watch=false --include='src/app/issues/link-*.spec.ts'` (jsdom: no layout; what CSS produces is checked in the styleguide project or a flow). Styleguide: `pnpm --filter @wilco/e2e exec playwright test --project styleguide`. One flow file on the real stack (the API, the web and PostgreSQL as a person uses them, port 3100, database `wilco_e2e`): `scripts/e2e.sh flows/issue-links.spec.ts` (decision 3). All flows: `scripts/e2e.sh`. Bundle: `pnpm --filter @wilco/web run build` then `node scripts/initial-bundle.mjs apps/web/dist/web/browser`. Everything: `pnpm run ci`. Only one job on this machine runs the full CI or browser automation at a time; the developer asks the controller before starting either.

## Why three deliveries

The design's build order has three steps and this plan keeps them. Each is a whole story a reviewer can judge against one question, and each leaves something a person can use:

1. **The API, MCP and Activity's words.** After it, assistants (over MCP, with a personal token) and signed-in callers of `/api/v1` read, link and unlink issues with every rule of the design; the board answer carries `blockedBy`; `get_issue` and the brief name links and open blockers; a link made through the API or MCP shows on the issue page in Activity on both issues ("Anna K. linked this issue: blocked by DSP-212"). No control on the page or the board yet. Review question: can a link reveal a hidden issue, be made or removed by someone who may not, close a loop, double up, or leave history on one end only?
2. **The section on the issue page.** After it, people read, link and unlink from the issue page, with L, the picker, Undo in the toast and the command menu's verb. Review question: does the section look like the prototype's A and its rows exactly like the lists' rows, and is every path reachable by keyboard and screen reader?
3. **The blocked chip on the board.** After it, a board card waiting on an open blocker says so on its one chip line, with its popover, and the documents say what was built. Review question: does any card grow, any chip run past its card, or the card's description lose a word?

The task that started this plan sketched the third delivery as "the chip on board cards and rows with the command menu verb". The design decides otherwise and wins: the rows of the issue list and the backlog show nothing about links in this version (`issueListItemSchema` does not change; design "The board card and the rows", "Rows of the lists and the backlog"), and the command menu's verb belongs to the issue page, so it ships in delivery 2 with the picker it opens.

Delivery 1 is not API only: `historyChangeSchema.kind` gains the two link kinds, and the web's Activity parses that contract, so the first link made over MCP would fail the issue page's parse unless the web's Activity row and the board's fixtures change in the same delivery (design "API", "Changed contracts"). That web part is small and is reviewed with delivery 1.

Between merges 1 and 2, links exist only through the API and MCP and show only in Activity; between merges 2 and 3 the board does not draw `blockedBy`. Both are accepted: `main` is not released between deliveries.

| Delivery | What a person can do after it | Size (estimate) | Review time (estimate) |
|---|---|---|---|
| 1 | assistants and `/api/v1` callers link, unlink and read links; Activity shows links on both issues; the brief names blockers | L, about 2,900 lines changed, two thirds of them tests (the comments plan's delivery 1 was about 2,900) | 2.5 to 3 hours |
| 2 | read, link and unlink on the issue page, L, the picker, Undo, the command menu's verb | L, about 2,400 lines, half of them specs and flows | 2 hours plus the browser comparison |
| 3 | see a blocked card on the board and its blockers in a popover | M, about 1,200 lines, half of them specs and flows | 1 to 1.5 hours plus the browser comparison |

## Calls made while writing

Each is binding for the deliveries below; the design leaves it open, or the code forces it.

1. **The base is `main`.** See "Branch and worktrees". The design was read on `main` at c31d155; the worktree's own HEAD predates the project-wide Undo the design builds on.
2. **The migration number is set at rebase.** The developer writes `0013_issue_links`. Other work (the `feat/delete-issue` worktree, `/path/to/wilco-labels`) may take 0013 first; before review the controller rebases on `main` and, if 0013 is taken, renames the file, its `factories` key in `migrations/index.ts` and the migration named in the header of `apps/api/test/grants.e2e-spec.ts` to the next free number. If that other work builds deletion of issues, the deleted-end cases of tasks 1.6 and 1.7 run through its command instead of SQL, and nothing else changes.
3. **One flow file runs on the real stack by name.** `scripts/e2e.sh` ends with `pnpm --filter @wilco/e2e run e2e` and passes nothing on, so a single file cannot be run on the stack today. Delivery 1 changes that last line to `pnpm --filter @wilco/e2e run e2e -- "$@"`; with no argument it runs every flow as before. The first step of task 1.10 checks that the argument reaches Playwright (a run naming one existing flow file runs that file only); if pnpm passes the `--` on, the line drops it. The plan's other changes under `scripts/` are the bundle marker and its test (decision 13) and the styleguide's list in `scripts/ui-boundaries.test.mjs` (decision 23); each is listed in the task that makes it.
4. **The order at the end of each delivery:** new flow files on the real stack until green, then the review, then the fix pass, then those flow files again, then one full CI, then the merge. The design runs the flows "before the full CI"; running them before the review too means the reviewer never spends time on a difference a run would have shown.
5. **`mayRead` moves as the design says, and imports `stillMay`.** `mayRead(access, locked, notFound)` moves unchanged from `apps/api/src/issues/comment.service.ts` (lines 33 to 42, with its `Locked` type) to `apps/api/src/access/may-read.ts`. It imports `stillMay` from `../issues/sprint-settle.js`, the first import from `issues/` into `access/`; the API's lint (`apps/api/.oxlintrc.json`) has no rule on import direction, so nothing refuses it. Moving `stillMay` as well would touch every planning path for no gain; it stays.
6. **The list row reader is shared, as it is.** `listRows(db)` (a Kysely builder rooted at `issue`, joined to type, status and assignee) and `toListItem(row, projectKey)` (private in `apps/api/src/issues/issue.service.ts`, lines 1390 to 1451, with the `ListRow` type) move unchanged to a new `apps/api/src/issues/list-rows.ts` and are exported; `IssueService` imports them. Neither selects the project's key nor `resolved_at`, and `IssueListItem` has no `resolvedAt`, so every link read builds on the builder: `listRows(db).innerJoin('project', 'project.id', 'issue.project_id').innerJoin('issue_link as l', …).select(['project.key as project_key', 'issue.resolved_at', 'l.id as link_id', 'l.kind', 'l.from_issue_id', 'l.created_at as linked_at'])`, then `toListItem(row, row.project_key)` picked down to the contract's fields. "Done" in the API's order and in the blockers is `resolved_at is not null`, the selected column, as the issue list's own index reads it; nothing sorts on a field of `IssueListItem`. A linked issue and a blocker are thereby built where a list row is built (design: "joined to the other end through the list's row reader"). `issues-read.e2e-spec.ts` and `issue-search.e2e-spec.ts` pass unchanged.
7. **Tokens reach links over MCP only**, as comments decision 22 found: `/api/v1` takes a session and refuses a bearer token (`access/auth.guard.ts`), and every session request is `via: 'web'`. So the design's "over REST and MCP alike" and "for sessions and both token scopes" hold as: sessions through `/api/v1`, tokens through MCP, and the token rows of the matrix asserted at the service level, where a token's `Access` is valid, with `accessOf` rewritten as the comments matrix rewrites it (the organisation binding's `scopeId`, `caller.userId`, the inserted token's id). Parity compares one person's session over `/api/v1` with the same person's token over MCP.
8. **The both-ends matrix: every `MATRIX` row against five fixed places, its answers taken from the matrix's own hand-written table.** `MATRIX` (`apps/api/test/support/access-matrix.ts`, 4 organisation roles × 2 visibilities × 4 bindings × 9 credentials = 288 rows) gives the caller and this end: the row's own project, `PROJECT`, with the row's visibility and binding, as `accessOf` builds it. The other end is one of five places with fixed ids: **same** (an issue of `PROJECT` itself); **member** (an organisation project with the id `OTHER`, where the row's person gets a Member binding); **viewer** (an organisation project with a fixed id of its own, a Viewer binding); **private** (a private project, no binding); **archived** (an archived organisation project, a Member binding). The places' bindings are appended to the list `accessOf` answers (none for `none` organisation-role rows beyond these). **Expected answers are never computed from CASL or SQL**, which the service itself runs; they come from the hand-written `allowed` of `MATRIX` rows, as `comments-matrix.e2e-spec.ts`'s `expected(r)` takes them. For this end: the row's own `allowed['issue read']` and `allowed['issue update']`. For the other end: the `allowed` of the `MATRIX` row with the same organisation role, the place's visibility and binding (the row's own for **same**; `organisation`/`Member` for **member** and **archived**; `organisation`/`Viewer` for **viewer**; `private`/`none` for **private**), and the credential mapped to what the token's limit says of that place: `session`, `… unlimited` and `… empty` unchanged; `… this` (limited to `PROJECT`) stays `this` at **same** and becomes `… other` at the four other places; `… other` (limited to `OTHER`) becomes `… this` at **member** only and stays `other` everywhere else, **same** included. The two answers are then mapped through the order of checks: no read on this end, 404 `issue_not_found`; no read on the other, 404 (`issue_not_found` for a link, `link_not_found` for a remove); read on both without update on both, 403; update on both and **archived**, 409 (decision 9's cases apart). Size: link from both ends (the link made on A naming B, and on B naming A) for every row and place, 288 × 5 × 2 = 2,880 calls; list and remove from this end only, 288 × 5 × 2 = 2,880 calls; plus one both-ends case for each of the four refusals (404 this end, 404 other end, 403, 409) for remove and list. About 5,800 service calls, each seeding its own issues or link; the real count and its runtime go in the report, and if the runtime passes two minutes the developer reports it rather than cutting rows.
9. **The order of checks wins over the matrix's "Either project archived" row.** The ability (403) comes before the archive (409), and the pair's existing link comes before the archive too (design "The order of checks", steps 5 to 7). So a Viewer in an archived project gets 403, not 409; a repeat of the exact live link answers 200 even when a project was archived since; another wording on a linked pair in an archived project answers 409 `already_linked`. The specs pin exactly that.
10. **Queries are counted with one helper, at the service level.** No spec counts queries today. Task 1.6 adds `countQueries<T>(work: () => Promise<T>): Promise<{ result: T; queries: string[] }>` to `apps/api/test/support/db.ts`: it spies on `pg.Client.prototype.query` with `vi.spyOn` for the duration of `work` and answers the SQL texts sent, with bound parameters stripped (the text only, never the values) and transaction statements (`begin`, `commit`, `rollback`, `set local …`) left out. It is only ever wrapped around a service called directly with an `Access` (`BoardService.read`, `LinkService.remove`), never around a supertest request, whose auth guard and fire-and-forget session `touch` (`support/db.ts`, line 92) would add queries of their own. The design's "one query per page" (the board) and "the same single query" (remove of a hidden id) are asserted with it.
11. **The loop walk's timeout is caught outside the transaction, and the spec cancels for real.** `set local statement_timeout = '2s'` cancels the walk with SQLSTATE `57014`, which aborts the transaction; no statement can follow it. So `LinkService.add` wraps `this.db.transaction().execute(...)` in a catch that turns a `57014` into `linkLoopUnchecked()` only when a flag set just before the walk and cleared just after it is still set; any other `57014` is rethrown as it came (a 500). The walk is its own method, `reach`, so a spec can make PostgreSQL itself cancel it:
   ```ts
   const cancel = async (trx: Kysely<DB>) => {
     await sql`set local statement_timeout = '10ms'`.execute(trx);
     await sql`select pg_sleep(1)`.execute(trx);
   };
   vi.spyOn(LinkService.prototype, 'reach').mockImplementation(async (trx) => { await cancel(trx); return []; });
   ```
   That aborts the real transaction, so an implementation that catches `57014` inside it and goes on to insert fails with "current transaction is aborted" (a 500), not the 422. A second case, also a `blocks` link (so the walk runs, sets its flag and must clear it), lets `reach` run for real and runs `cancel` from a stub of `LinkService.prototype.drawLink` (the method that draws the answer's link after the insert, task 1.7), and expects a 500 and nothing written, so a flag left set after the walk is caught. The cap is exercised for real (10,001 issues reached through `generate_series`).
12. **The project list comes from the issue store, not `ProjectsStore`.** The design marks results and Remove from `ProjectsStore`, but `scripts/ui-boundaries.test.mjs` refuses any import from `issues/` into `projects/` ("a feature never imports another feature"; that exact import is one of its listed refusal cases), and today only `shell/` reads that store. So `IssueStore` reads `GET /projects` with `projectListSchema` itself, through `ApiClient` (an app service features may import), into `projects = signal<ProjectListItem[] | null>(null)`: right after the links answer, when any link's other end is in another project (so Remove on those rows does not wait for the picker), otherwise the first time the picker opens; again (not once per session) after a 403 or 409 `project_archived` on a link or remove whose other end is in another project. A failed read leaves it null and fails nothing. While it is null, the picker shows results with the marks the page knows without it (this issue, already linked) and no project marks, and the server's answer on Enter is the check, as it is for a longer loop; once it is there, results are marked and those of unknown projects dropped, as designed. Remove on a row whose other end is in another project is drawn only once the list holds that project and `mayWork` passes for it; on a same-project row it follows the page's project.
13. **The links section has its own bundle marker, and its test learns it.** `scripts/initial-bundle.mjs` gains `LINKS_MARKER = 'wl-links-section'` (the section's host class), checked like `COMMAND_MARKER`, so "nothing enters the initial bundle" is a CI check, not a reading of sizes. The script refuses a marker found in no chunk (its loop at line 27), so the marker is added in task 2.6, with the section that carries it, and `scripts/initial-bundle.test.mjs` changes with it: `LINKS_MARKER` joins `LAZY` and the chunk string of every existing case (each builds its chunks from the four current markers and would otherwise answer "is in no chunk"), and two cases join: "fails when the links section is in main" and "fails when the links marker is in no chunk".
14. **The board's `blockedBy` lands in delivery 1 with empty fixtures, the chip in delivery 3, and only the board read carries it.** The contract and the API change together (delivery 1); the web's fixtures (`issues/testing.ts` `boardCard`, `styleguide/board-parts.ts`) gain `blockedBy: []` then; nothing draws it until delivery 3. `openBlockers` runs in `BoardService.readIn` only: the move's answer (`boardMovedSchema`) and Undo's (`undoneSchema`) pick `key`, `status`, `resolution` and `lastChange` from the card and carry no `blockedBy`, so the move path (`board.service.ts`, line 302) and `undo.service.ts`'s `cardSignals` call gain nothing. The web board keeps its chips true after a move by decision 27.
15. **Activity's link row is a change row of the built kind, localised in its template.** In delivery 1 `ActivityList` (`apps/web/src/app/issues/activity-list.ts` and `.html`) words `link_added` and `link_removed` as every change row is worded today: whole sentences in the template's `@switch`, each an `<ng-container i18n>` with the key as an element placeholder (`a[appLink]` to `/issues/<key>`, the title as its `title`), then the channel. Ten sentences, one per verb and wording ("linked this issue: blocked by DSP-212", "linked this issue: blocks DSP-212", … "removed a link: relates to DSP-212"), so no wording is lower-cased in code and each language words the whole sentence. `issues/link-words.ts` is created in delivery 2 (task 2.2), where the page's words first need it. `foldOrderMoves` treats a link entry as any change that is not an order move.
16. **`unlink_issues` answers `link_not_found` for a hidden, deleted or made-up `other`**, as the design says; an `other` that is a malformed key is the input schema's refusal (`issueKeyInput`), as for every tool.
17. **No Undo key, and the board's toast pattern exactly.** The toast is `ToastService.show(text, 'done', undefined, { label, run })` (`apps/web/src/app/toasts/toast.service.ts`), withdrawn with `withdraw()`; no timer, no key (design, Open 9).
18. **The audit detail names the other issue by id.** `AuditDetails` (`apps/api/src/audit/audit-log.service.ts`, beside `comment_added` at line 40) gains `issue_linked: { key: string; otherId: string; as: LinkAs }` and `issue_unlinked: { key: string; linkId: string }`; `AUDIT_DETAIL_KEYS` (line 121) gains `issue_linked: ['key', 'otherId', 'as']` and `issue_unlinked: ['key', 'linkId']`.
19. **`linkAsSchema` lives in `issues.ts`.** The design puts it in `links.ts`, but `historyChangeSchema` in `issues.ts` needs it and `links.ts` imports `issueListItemSchema` from `issues.ts`; defining it in `links.ts` would make the two modules import each other. So `linkAsSchema` and `LinkAs` are defined in `issues.ts` and re-exported from `links.ts`; every name the design gives is exported from `@wilco/contracts` as designed.
20. **Two small additions to the design's API.** `GET /issues/:key/links` answers `Cache-Control: no-store`, as `GET /issues/:key/activity` and `GET /comments/:id` do, since what it holds depends on the reader's visibility at that moment. `link_issues`' structured result carries `created: boolean` beside the link, so an assistant can tell the 200 repeat from a new link without parsing text, as REST tells them by status.
21. **The get_issue text and the brief.** `issueText` takes the links as a new last parameter and prints the "Links:" block or "No links." only when it is given; `get_issue` always gives it. The brief prints its "Blocked by:" and "Other links:" lines only when there are links of that kind, so an issue with none reads as today (the design: "or nothing when there are none"). So `text.spec.ts`'s existing `issueText` and `briefText` cases pass unchanged, and only whole-text comparisons of `get_issue` in the end-to-end specs change (task 1.8 lists them).
22. **The "Blocked by" contrast is computed now; the composer's move is measured.** From `tokens.css`: `--chip-danger-text` on `--card` is 7.03:1 in light (`#ae173b` on `#ffffff`) and 9.47:1 in dark (`#ffb3c1` on `#18213a`); on the chip's own fill 6.16:1 and 8.23:1. Both clear 4.5:1, so the design's measurement leaves no open stop: task 2.8 keeps one regression check of those ratios read from the computed styles, and a failure there means a token changed. How far the composer moves on an issue with no links is measured in task 2.8 and written to the report.
23. **What the styleguide may show, and a picker without a client.** The styleguide imports only the feature files on `STYLEGUIDE_SHOWS` (`scripts/ui-boundaries.test.mjs`), which excludes "a client that calls the API". So `LinkPicker` is presentational: it takes `results` and `searching` as inputs and emits `query`; the search (the command menu's numbers, the debounce, the exact key's `GET /issues/:key`, stale answers dropped) lives in a new `issues/link-search.ts`, an `@Injectable()` the page provides, holding `results` and `searching` as signals. `issues/links-section.ts`, `issues/link-row.ts` and `issues/link-picker.ts` join `STYLEGUIDE_SHOWS` in the tasks that create them (2.4 to 2.6), and `issues/blocked-chip.ts` in task 3.2; `link-search.ts` never does. Each is a listed edit of that script.
24. **The wording pills' chosen look is shared, without the group's ring.** The prototype draws the pills with no ring around the group (its `.rel` labels; only its `.seg` has one), and a ring there would be a box inside the card. So the group does not wear `.wl-segmented`. Instead `segmented.css` gains a ringless group class, `.wl-choice`, and `.wl-choice .wl-btn:has(input:checked)` joins the selector list of its chosen rule and of its forced-colours rule, so the chosen pill and every chosen segment are one rule. `.wl-choice .wl-btn` takes `--button-pad-block: 0` as the segments do. This is a listed edit of a shared molecule: `segmented.spec.ts`, the styleguide's segmented samples and every flow that shows a segmented control pass unchanged.
25. **"+N" gives way on the board only.** `LabelChips` and `fitLabels` also draw the issue list's rows (`issue-row.ts`, line 57). So "+N" hiding when it has no room is an opt-in: `fitLabels` gains a last parameter `giveWay = false`, and `LabelChips` an input `giveWay` (default `false`) that only `BoardCardView` sets. The issue list's rows keep "+N" as today, and an `issue-row.spec.ts` case pins it.
26. **The stuck sentence is described from outside the chip.** Today `ids.chips` sits on the `app-chip` host, which wraps both the visible `aria-hidden` span and the sr-only "Stuck: …" sentence (`board-card.html`, lines 31 to 50). Hiding that host for the hidden form would leave the description resting on how browsers treat a hidden subtree. So the sr-only sentence moves out of `app-chip` to a sibling span that carries `ids.chips`, in all three forms; `app-chip` keeps only the visible part, and the hidden form does not render it at all. The description's text is unchanged. One existing case changes where it looks, not what it expects: `board-card.spec.ts`'s "shows the stuck chip with its words and name" (lines 158 to 166) reads the sr-only sentence inside `app-chip` and now reads it from the sibling span named by `ids.chips`, with the same words (an expected edit of delivery 3). The styleguide spec asserts the card link's accessible description in the whole, short and hidden forms with Playwright's `toHaveAccessibleDescription`.
27. **A move keeps the board's blocked chips true without a read.** The move and Undo answers carry no `blockedBy` (decision 14), and a successful move does not read the board today: `enqueue`'s success branch (`board.store.ts`, around line 370), which a move and an Undo both pass through, paints `answered(applied(base, move), key, answer)`, and `show` replays the same `answered` over the saved moves after every read. So two changes, each in its place:
   - `answered` (around line 481, a pure patch of the board): when the answer's status is in the done category, it also drops that key from every card's `blockedBy` and empties the moved card's own. Being pure, it stays right when `show` replays it over a fresh read.
   - `enqueue`'s success branch: when the card's status in `this.base` (the server's last view, before the move is applied) was in the done category and the answer's is not, it calls `void this.reload()` after painting, since only the server knows which blockers that issue now shows or meets.
   A move between open statuses reads nothing and changes no chip.
28. **The lattice proves its answer, and its time is reported.** The design asks the 25-layer lattice to answer "within 50 ms". A wall-clock assertion that tight is flaky in CI, and a time alone would pass a walk that was skipped or one that hit the cap. So the spec asserts the answer (task 1.7) and a loose bound (under 1 s); the measured time goes in the report, and a time over 50 ms is a review finding against the design, not a CI failure.
29. **Remove's lock answers by end.** In Remove step 3, `lockVisibleProject` answering undefined for the request's own issue's project is 404 `issue_not_found`, and for the other end's project 404 `link_not_found`, the same body step 2 gives a hidden other end, so a project made private while a remove waited answers exactly as a made-up id.
30. **The blocked chip in forced colours follows the built chips.** Forced colours remove every `box-shadow`, so every chip's ring goes in that mode today and none has a forced-colours rule of its own (`chip.ts`). The danger chip loses its fill the same way and reads as the others: "Blocked by DSP-212" in `CanvasText` with its glyph in `currentColor`. No edge is added to it alone; task 3.4 asserts the text and glyph are visible there and the popover keeps the menu panel's built edge.

## Invariants every delivery keeps

A reviewer refuses a delivery that breaks any of these, whatever else it does.

1. **No leak of a hidden end.** For a reader who cannot see an issue, nothing anywhere says its key, title, status or that a link to it exists: the section, Activity, `GET /history`, `GET /activity`, the board's chip, its popover, the card's last change, the changed mark, the picker, a refusal's body or its timing, an audit detail, MCP text or structured results. A hidden key, a deleted one and a made-up one answer the same 404 body; nothing hidden is recorded as refused.
2. **Both ends or neither.** Every link and every remove writes exactly two events, one on each issue, with one request id and the link's id, and no key, title or wording in any event or audit row. A repeat that changes nothing writes nothing.
3. **A link never touches an issue.** No change to `issue.version` or `issue.updated_at` of either end, no lock an issue save waits for; a description save never 409s and a drop's Undo is never refused because of a link.
4. **Nothing is hard-deleted.** A removed link keeps its row with `removed_at` and `removed_by`, the database refuses any change of a removed row and any change of a live row's kind, ends, creator or creation time, for every role.
5. **No loop of "blocks" through issues the caller can see is accepted; every reader stands a loop.** Nothing walks more than one step except the loop check, which visits each issue once and is capped.
6. **History's other readers answer as before for anything that is not a link.** Board cards' last change, ticks and changed mark, the project list's activity and actors, and the Undo guard leave link events out; `GET /history` gains link entries and nothing else changes in it.
7. **Nothing in the main chunk.** No link, editor or command menu code enters the initial bundle; `node scripts/initial-bundle.mjs` passes with its markers (`LINKS_MARKER` from delivery 2); the initial bundle's size before and after is in each delivery's report.
8. **Consistency between views.** A link row is the lists' row molecule and differs from the issue list's row only as the design states; Activity's link entries are change rows; the section is Activity's spacing, lead and card; no box inside a box; orange only on the find field's caret.
9. **Tokens only, 390 px, both themes, reduced motion, forced colours, axe clean,** and every new string localised.

## Existing code to reuse (do not re-implement)

| Need | Reuse | Path |
|---|---|---|
| Caller columns of an event | `actorColumns(caller)` | `apps/api/src/issues/history-rows.ts` |
| Project lock with visibility | `lockVisibleProject(trx, access, key, 'key share')` | `apps/api/src/access/visible-projects.ts` |
| Live caller over several projects | `stillActive(trx, access, [projectA, projectB])` (takes a list already) | `apps/api/src/access/still-active.ts` |
| Read on the locked row, as the caller's 404 | `mayRead` (moved, decision 5), `stillMay` | `apps/api/src/access/may-read.ts`, `issues/sprint-settle.ts` |
| Visible projects in SQL; drift | `visibleProjectIds(db, access)`, `drifted(...)` | `apps/api/src/access/visible-projects.ts` |
| Ability checks | `allowed(ability, action, subject('Issue', row))` | `apps/api/src/access/ability.ts` |
| Recorded refusals | `this.audit.refusals(...)`, `Denied`, `byCaller` | `apps/api/src/audit/audit-log.service.ts` (as `comment.service.ts` uses them) |
| Error bodies | `apiError`, `validationFailed`, `forbidden`, `isApiError`, `settingsError.archived` | `apps/api/src/http/api-error.ts`, `projects/config-command.ts` |
| Issue read with visibility | `IssueService.get(access, key, db?)` | `apps/api/src/issues/issue.service.ts` |
| List rows | `listRows`, `toListItem` (moved, decision 6) | `apps/api/src/issues/list-rows.ts` |
| History pages | `history`, `activity`, `activityPageQuery`, `changeEntries` (both gain `db` and `access`, task 1.6) | `apps/api/src/issues/issue.service.ts` |
| Board signals | `cardSignals` | `apps/api/src/issues/board-cards.ts` |
| Body validation | `ZodPipe` | `apps/api/src/http/zod.pipe.ts` |
| MCP plumbing and text | `registerTools`, `callAccess`, `runTool`, `withJsonSchema`, `READ`, `WRITE`, `oneLine`, `historyLines`, `briefText`, `NEXT` | `apps/api/src/mcp/tools.ts`, `tool-result.ts`, `text.ts`, `json-schema.ts` |
| API test support | `startFleet`, `createIssue`, `uuidv7`, `ownerAccess`, `client`, `rows`, `holdingProject`, `untilWaiting`, `tokenFor`, `mcpClient`, `callTool`, `MATRIX`, `rowName`, `accessOf` | `apps/api/test/support/*.ts` |
| Role on the page | `mayWork(project)` | `apps/web/src/app/session/project-role.ts` |
| Projects the person sees | `GET /projects` with `projectListSchema`, read by `IssueStore` (decision 12; `ProjectsStore` is another feature's and may not be imported) | `packages/contracts/src/projects.ts`, `apps/web/src/app/api/api-client.ts` |
| Rows | `.wl-list`, `.wl-row`, `a[appListRow]` | `apps/web/src/app/ui/molecules/list.css`, `list-row.ts` |
| Row cells | `app-status-glyph`, `app-issue-key`, `app-person-label`, `app-icon`, `app-key-cap` | `apps/web/src/app/ui/atoms/` |
| Card | `.wl-card` | `apps/web/src/app/ui/molecules/card.css` |
| Chosen-segment look and its forced-colours rule | `.wl-segmented`'s rules, joined by `.wl-choice` (decision 24) | `apps/web/src/app/ui/molecules/segmented.css` |
| Panel edge in forced colours | `.wl-menu-panel`'s outline | `apps/web/src/app/ui/atoms/menu.css` |
| Field look with the caret alone | the command panel's field | `apps/web/src/app/ui/molecules/command-panel.css` |
| Search and recent issues | `readRecentIssues`; the command menu's search (`/issues?text=…&limit=`), its debounce and its exact-key lookup | `apps/web/src/app/commands/recent-issues.ts`, `shell/command-menu.ts` (lines 85 to 87, and the search at lines 572 to 613), `shell/command-rows.ts` (line 81) |
| Single-key guard | `opensOnKey(event, openDialogs, 'l')` | `apps/web/src/app/issues/new-issue.ts` |
| Key caps | `shortcutCaps`, `shortcutAria` | `apps/web/src/app/ui/atoms/shortcut.ts` |
| Toast with Undo | `ToastService.show(text, 'done', undefined, { label, run })`, `withdraw()` | `apps/web/src/app/toasts/toast.service.ts`; the pattern in `issues/board-page.ts` (`withdrawUndo`, line 492) |
| Live region, focus | `announcePolitely`, `refocusAfterRender` | `ui/atoms/announce.ts`, `ui/atoms/refocus.ts` |
| Page verbs | `issueCommands` and its `open` verbs | `apps/web/src/app/issues/issue-commands.ts` |
| Chips | `Chip` (`ChipTone`), `LabelChips`, `fitLabels`, its popover | `apps/web/src/app/ui/atoms/chip.ts`, `issues/label-chips.ts` |
| Pending requests | `trackPending` | `apps/web/src/app/api/pending.ts` |
| Flow helpers | `checkAccessibility`, `moving`, `createIssue`, `expectIssueList` | `e2e/accessibility.ts`, `e2e/motion.ts`, `e2e/issues.ts` |

## Delivery 1: the API, MCP and Activity's words

Goal: links exist in the database and over REST and MCP with every rule of "Data", "API", "The order of checks", "MCP and personal tokens", "Permissions and visibility" and "Loops and blocking"; history and Activity read them on both ends; the board answer carries `blockedBy`; the web's Activity words a link. No control on the page or the board.

**Task 1.1: contracts.** Spec first: `packages/contracts/src/links.spec.ts`, and additions to the specs of `issues.ts`, `boards.ts` and `mcp.ts`.
- `issues.ts` (decision 19), before `historyChangeSchema`:
  ```ts
  export const linkAsSchema = z.enum(['blocked_by', 'blocks', 'duplicates', 'duplicated_by', 'relates']);
  export type LinkAs = z.infer<typeof linkAsSchema>;
  ```
  and `historyChangeSchema` (line 121) becomes:
  ```ts
  export const historyChangeSchema = z.object({
    kind: z.enum(['created', 'field_changed', 'transitioned', 'link_added', 'link_removed']),
    // ...the existing keys, unchanged...
    link: z.optional(z.object({ as: linkAsSchema, issue: z.object({ key: z.string(), title: z.string() }) })), // set on the two link kinds only
  });
  ```
- New `packages/contracts/src/links.ts`, exported from `index.ts`:
  ```ts
  import * as z from 'zod/mini';
  import { ISSUE_KEY, issueListItemSchema, linkAsSchema } from './issues.js';
  export { linkAsSchema, type LinkAs } from './issues.js';

  // The other end, drawn as a list row draws an issue.
  export const linkedIssueSchema = z.pick(issueListItemSchema, {
    id: true, key: true, title: true, type: true, status: true, assignee: true,
  });
  export const issueLinkSchema = z.object({
    id: z.uuid(),
    as: linkAsSchema,          // from the issue the request named
    issue: linkedIssueSchema,  // the other end
  });
  export type IssueLink = z.infer<typeof issueLinkSchema>;
  export const issueLinksSchema = z.object({ items: z.array(issueLinkSchema) });
  export type IssueLinks = z.infer<typeof issueLinksSchema>;

  // Trimmed and upper-cased as `issueKeyInput` is.
  export const createLinkSchema = z.strictObject({
    as: linkAsSchema,
    other: z.string().check(z.trim(), z.toUpperCase(), z.regex(ISSUE_KEY)),
  });
  export type CreateLink = z.infer<typeof createLinkSchema>;

  // An open blocker on a board card.
  export const blockerSchema = z.pick(issueListItemSchema, { key: true, title: true, status: true, assignee: true });
  export type Blocker = z.infer<typeof blockerSchema>;
  ```
- `boards.ts`: `boardCardSchema` (line 35) gains `blockedBy: z.array(blockerSchema)`: the card's open blockers the reader can see, oldest link first, empty for a done card.
- `mcp.ts`: `getIssueOutput` (line 203) gains `links: z.array(issueLinkSchema)`; and
  ```ts
  export const linkIssuesInput = z.strictObject({ key: issueKeyInput, as: linkAsSchema, other: issueKeyInput });
  export const unlinkIssuesInput = z.strictObject({ key: issueKeyInput, other: issueKeyInput });
  export const linkIssuesOutput = z.object({ link: issueLinkSchema, created: z.boolean() }); // decision 20
  export const unlinkIssuesOutput = z.object({ removed: z.boolean() });
  ```
Cases: `createLinkSchema` trims and upper-cases `other` and refuses `dsp 1`, `DSP-0`, an unknown `as` and an extra key; each wording round-trips; `historyChangeSchema` round-trips both link kinds with `link` and still parses the three old kinds without it; `boardCardSchema` with `blockedBy` empty and with two blockers; `getIssueOutput` with links; `linkAsSchema` is the same object from `issues.ts` and `links.ts`.

**Task 1.2: the migration.** New `apps/api/src/db/migrations/0013_issue_links.ts` (decision 2), exporting `issueLinks(appRole: string): Migration` on the pattern of `0012_issue_comments.ts`, added to `factories` in `migrations/index.ts`. Statements, in order, each one `sql` statement executed in turn, with `<app>` as `sql.ref(appRole)` and the design's bullets under "Data" as one-line code comments:

```sql
create table issue_link (
  id uuid primary key default uuidv7(),
  kind text not null check (kind in ('blocks', 'duplicates', 'relates')),
  from_issue_id uuid not null references issue(id),
  to_issue_id uuid not null references issue(id),
  created_by uuid not null references "user"(id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references "user"(id),
  check (from_issue_id <> to_issue_id),
  check ((removed_at is null) = (removed_by is null))
);

-- one live link between two issues, whatever its kind and direction
create unique index issue_link_pair on issue_link
  (least(from_issue_id, to_issue_id), greatest(from_issue_id, to_issue_id)) where removed_at is null;
-- an issue's links from either end, and the board's blockers by the blocked issue
create index issue_link_from on issue_link (from_issue_id) where removed_at is null;
create index issue_link_to on issue_link (to_issue_id) where removed_at is null;

-- what a link is never changes, and a removed link is final (Undo links anew); this holds for the owner role too
create function reject_link_change() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'A link''s kind and ends never change, and a removed link cannot be changed.';
end $$;
create trigger issue_link_fixed before update on issue_link
  for each row when (
    old.removed_at is not null
    or (new.kind, new.from_issue_id, new.to_issue_id, new.created_by, new.created_at)
       is distinct from (old.kind, old.from_issue_id, old.to_issue_id, old.created_by, old.created_at)
  ) execute function reject_link_change();

alter table issue_event add column link_id uuid references issue_link(id);
alter table issue_event add constraint issue_event_link_kind
  check ((kind in ('link_added', 'link_removed')) = (link_id is not null));
create index issue_event_link on issue_event (link_id) where link_id is not null;

-- a link event is written on one of the link's two issues, never a third
create function check_link_event_issue() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if not exists (select from public.issue_link l where l.id = new.link_id
                 and new.issue_id in (l.from_issue_id, l.to_issue_id)) then
    raise exception 'A link event belongs to one of the link''s issues.';
  end if;
  return new;
end $$;
create trigger issue_event_link_issue before insert on issue_event
  for each row when (new.link_id is not null) execute function check_link_event_issue();

revoke insert, update, delete, truncate on issue_link from <app>;
grant insert (id, kind, from_issue_id, to_issue_id, created_by) on issue_link to <app>;
grant update (removed_at, removed_by) on issue_link to <app>;
grant insert (link_id) on issue_event to <app>;
```

The check and the foreign key are added in place, not `not valid` (design "The events": the migrator runs in one transaction). Then regenerate `apps/api/src/db/db.types.ts` with `db:types` (`IssueLink`, `IssueEvent.link_id`); never by hand.

**Task 1.3: grants, the role guard and the write path.** Spec first:
- `apps/api/test/grants.e2e-spec.ts` gains the design's `issue_link` entry (under "Grants for the application role") and `'link_id'` in `issue_event`'s `INSERT` list, in sorted place; the header names 0013.
- `apps/api/src/db/role-guard.ts`: `'issue_link'` joins the tables the role may not delete from (beside `'issue_comment'`, line 46), and the guard refuses a role with UPDATE on any of `issue_link`'s `kind`, `from_issue_id`, `to_issue_id`, `created_by`, `created_at`, with the message shape `board_visit`'s owner columns use. `apps/api/test/role-guard.e2e-spec.ts` gains both cases.
- `apps/api/src/issues/write-path.spec.ts`: `issue_link` joins the scan, with its two examples each way (`insertInto('issue_link')`, `update issue_link set removed_at`), so every write of a link stays under `src/issues`.

**Task 1.4: the database's own guarantees.** Spec first: `apps/api/test/links-schema.e2e-spec.ts`, against the migrated test database, writing with the owner role where the app role cannot (as `comments-schema.e2e-spec.ts` does). Cases: a self link is refused; a second live link on the same pair is refused in the same direction and kind, in the opposite direction, and with another kind; after a remove the pair can be linked anew; `removed_at` without `removed_by` (and the reverse) is refused; any update of a removed row is refused with "A link's kind and ends never change, and a removed link cannot be changed.", with the owner role too, for each column; on a live row a change of `kind`, either end, `created_by` or `created_at` is refused with the owner role; an `issue_event` row of kind `link_added` without `link_id` and a `field_changed` row with one are refused; a link event on a third issue is refused by `check_link_event_issue` ("A link event belongs to one of the link's issues."); the app role cannot `delete from issue_link` nor update its kind, ends or creator, and still cannot update or delete `issue_event`.

**Task 1.5: other readers leave link events out.** Spec first: `apps/api/test/links-elsewhere.e2e-spec.ts`, on the pattern of `comments-elsewhere.e2e-spec.ts` (other events seeded on earlier days with `seedChangeAt`, Anna's board visit stamped after them, the links written today by Jan S., who has never acted in the project, one link to an issue of a private project Anna cannot see). A seed helper joins `apps/api/test/support/comments.ts`'s neighbour, a new `apps/api/test/support/links.ts`:

```ts
/** Inserts a live link and its two `link_added` events (and, with `removedBy`, the remove and its two `link_removed` events) as `LinkService` writes them, with the owner connection. Answers the link's id. */
export async function seedLink(
  fromIssueId: string,
  toIssueId: string,
  kind: 'blocks' | 'duplicates' | 'relates',
  actorId: string,
  how?: { removedBy?: string; requestId?: string },
): Promise<string>;
```

Add `and e.link_id is null` beside the comment conditions in `apps/api/src/issues/board-cards.ts` (`cardSignals`, lines 87, 95 and 103), in `apps/api/src/projects/project.service.ts` (a `notLink` fragment beside `notComment`, line 147, used in the same three places), and `.where('link_id', 'is', null)` beside `.where('comment_id', 'is', null)` in `apps/api/src/issues/undo.service.ts` (lines 113 and 221), amending the comment above `later` to say link events are written under `FOR KEY SHARE` only and are left out, so they never order a move. Cases, each field asserted on its own against the answer read before the links: the card's `last`, `ticks` and `changed` for Anna; the project list's `activity`, `lastChangeAt`, order and `recentActors`. `apps/api/test/undo.e2e-spec.ts` gains "a link added to the card after a drop does not refuse its Undo", with the other end in a private project the undoer cannot see.

**Task 1.6: the reads: links, history, Activity and the board.** Spec first: `apps/api/test/links-read.e2e-spec.ts`, `apps/api/test/links-history.e2e-spec.ts`, `apps/api/test/board-blockers.e2e-spec.ts`, and a unit case in a new `apps/api/src/issues/link-rows.spec.ts`. Every link these specs need is seeded with `seedLink` (task 1.5), since the writes arrive in task 1.7, as the comments plan read its stream before it wrote a comment.
- `issues/list-rows.ts`: decision 6.
- `apps/api/test/support/db.ts`: `countQueries` (decision 10).
- New `apps/api/src/issues/link-rows.ts`:
  ```ts
  /** Read-time condition for `history` and `activityPageQuery`: a link event only when its other end is visible and not deleted. `event` is the alias of issue_event in the query. */
  export function visibleLinkEvent(db: Kysely<DB>, access: Access, event: 'e' | 'issue_event'): RawBuilder<SqlBool>;
  /** For the link events of a page: the link row and its other end's current key and title, `as` derived from the row's kind and which end the event's issue is. Throws `drifted('issue', id)` on a link event it does not find. */
  export async function fillLinks(db: Kysely<DB>, access: Access, events: readonly { link_id: string; issue_id: string }[]): Promise<Map<string, { as: LinkAs; issue: { key: string; title: string } }>>;
  /** "The board's blockers": one query for a page of cards, the open visible blockers by card, oldest link first. */
  export async function openBlockers(db: Kysely<DB>, access: Access, cardIds: readonly string[]): Promise<Map<string, Blocker[]>>;
  /** The wording read from one end of a stored row. */
  export function wordingFrom(kind: 'blocks' | 'duplicates' | 'relates', fromEnd: boolean): LinkAs;
  ```
  `visibleLinkEvent` is, with `visibleProjectIds(db, access)` in place of the list:
  ```sql
  and (e.link_id is null or exists (
    select from issue_link l
    join issue o on o.id = case when l.from_issue_id = e.issue_id then l.to_issue_id else l.from_issue_id end
    where l.id = e.link_id
      and o.deleted_at is null
      and o.project_id in (<visibleProjectIds>)
  ))
  ```
  `fillLinks` reads `issue_link` by `id = any($ids::uuid[])` with the same join to the other end and its project's key, in one query. `openBlockers` is the list row's builder joined to the link, never raw SQL over `issue.*` (decision 6):
  ```ts
  listRows(db)
    .innerJoin('project', 'project.id', 'issue.project_id')
    .innerJoin('issue_link as l', 'l.from_issue_id', 'issue.id')
    .select(['l.to_issue_id as card', 'project.key as project_key'])
    .where('l.kind', '=', 'blocks')
    .where('l.removed_at', 'is', null)
    .where('l.to_issue_id', 'in', cardIds)
    .where('issue.deleted_at', 'is', null)
    .where('issue.resolved_at', 'is', null)
    .where('issue.project_id', 'in', visibleProjectIds(db, access))
    .orderBy('l.to_issue_id').orderBy('l.created_at').orderBy('l.id')
  ```
  then `toListItem(row, row.project_key)` picked to `blockerSchema`'s fields, with `allowed(read)` on each blocker row (`drifted` on a refusal). An empty `cardIds` answers an empty map without a query.
- `IssueService.history` (line 959) and `activity` (line 994): each runs in one `repeatable read`, read-only transaction (`this.db.transaction().setIsolationLevel('repeatable read').setAccessMode('read only')`, as `BoardService.read` does at lines 72 to 76), passing the transaction to `this.get`, the page query, `changeEntries`, `readComments` and `fillLinks`. The signatures this needs, written out:
  ```ts
  export function activityPageQuery(
    db: Kysely<DB>, access: Access, issueId: string, show: ActivityShow,
    bounds: { after?: readonly [string, string]; from?: readonly [string, string] }, limit: number,
  ); // was (issueId, show, bounds, limit): db and access feed visibleLinkEvent
  private async changeEntries(db: Kysely<DB>, access: Access, page: readonly { request_id: string; time: string }[], issueId: string): Promise<HistoryEntry[]>; // was (page, issueId) on this.db
  ```
  `history`'s ordering query and `activityPageQuery` (line 1322) gain `visibleLinkEvent`; `changeEntries` (line 1057) reads through its `db` argument and fills `link` on link rows through `fillLinks(db, access, …)`. Under `show=comments` link events are already absent (they are not `commented`). `apps/api/test/comments-activity.e2e-spec.ts` calls `activityPageQuery` at lines 402 and 403 to `EXPLAIN` the stream query; those two calls gain the database and an owner `Access` as their first arguments, and the spec's assertion that the plan names `issue_event_issue` must still hold with the added `EXISTS` (an expected edit of delivery 1).
- `BoardService.readIn` (`board.service.ts`, line 158): `openBlockers` beside `cardSignals`, merged into each card's `blockedBy`; done cards get `[]` without being asked about. The move path and Undo do not call it (decision 14).
- New `apps/api/src/issues/link.service.ts` with `list` only in this task (the class and its other methods in task 1.7):
  ```ts
  /** The live links whose other end the reader may see and is not deleted, in the page's order. `db` may be a read transaction. */
  list(access: Access, issueKey: string, db?: Kysely<DB>): Promise<IssueLink[]>;
  ```
  It reads as the design's "Read" says: `this.issues.get(access, key, db)`, then one query of the issue's live links: `listRows(db)` for the other end, joined to `project` for its key and to `issue_link` on either end (decision 6), selecting `issue.resolved_at`, filtered by `issue.deleted_at is null` and `issue.project_id in visibleProjectIds(db, access)`, `allowed(read)` on every other end (`drifted('issue', id)` on a refusal), sorted in the page's order: by wording (`blocked_by`, `blocks`, `duplicates`, `duplicated_by`, `relates`), open before done (the selected `resolved_at` null first), then the link's `created_at`, `id`.
- New `apps/api/src/issues/links.controller.ts`, registered in `apps/api/src/app.module.ts` beside `CommentsController` with `LinkService` among its providers, with its read route: `@Get('issues/:key/links') list(access, key, @Res({ passthrough: true }) res): Promise<IssueLinks>`, `Cache-Control: no-store` (decision 20).
- Cases: every wording read back from both ends (blocked by on one, blocks on the other; duplicates and duplicated by; relates on both) in `GET /links`, `GET /history` and `GET /activity`; the page's order with open and done ends; the other end's key is its current key after its project's key is renamed (by SQL); a link to a hidden end, a deleted end and a removed link absent from `GET /links`; a link to a hidden end absent from history and activity pages under every filter, with pages of 50 still full (60 change entries and 20 links to hidden issues among them); a deleted end (by SQL) hides the link from every read of the other issue and its board, and a restore (by SQL) brings it back unchanged; `fillLinks` on an id it cannot find throws (unit, with a fake `db`); `blockedBy` lists open visible blockers oldest first, none for a done blocker, none for a done card, a reopened blocker blocks again, an open blocker in an archived project still blocks, a blocker in a private project the reader cannot see is absent, one query for the blockers per page of cards (`countQueries` around `BoardService.read` called with an `Access`: exactly one captured SQL text names `issue_link`, on a board with no blocked card, with one and with twenty); an `EXPLAIN (format json)` of the blockers query names `issue_link_to`, run after seeding 5,000 links among 2,000 issues with the owner role and `ANALYZE issue_link, issue` (so the planner sees a table worth an index, not a handful of rows it would scan); a loop in the table (seeded) does not hang `GET /links` or the board; the issue list, the backlog and `search_issues` answer byte for byte as before; `Cache-Control: no-store` on `GET /links`.

**Task 1.7: the writes: `LinkService.add`, `remove` and `removeBetween`.** Spec first: `apps/api/test/links.e2e-spec.ts`, `links-matrix.e2e-spec.ts`, `links-leaks.e2e-spec.ts`, `links-loops.e2e-spec.ts`, `links-races.e2e-spec.ts`, and the audit table in `apps/api/src/audit/audit-log.service.spec.ts`.
- `audit/audit-log.service.ts`: decision 18; `audit-log.service.spec.ts`'s key table gains the two actions.
- `access/may-read.ts`: decision 5; `comment.service.ts` imports it and its specs pass unchanged.
- New `apps/api/src/issues/link.service.ts`:
  ```ts
  export const linkNotFound = () => apiError(404, 'link_not_found', 'Link not found');
  const alreadyLinked = (as: LinkAs) => apiError(409, 'already_linked', 'These issues are already linked.', { as });
  const linkReplaced = (link: IssueLink) => apiError(409, 'link_replaced', 'These issues were linked again meanwhile.', { link });
  const linkLoop = (path: string[]) => apiError(422, 'link_loop', 'This link would make a loop of blockers.', { path });
  const linkLoopUnchecked = () => apiError(422, 'link_loop_unchecked', 'This chain of blockers is too long to check; the link was not made.');
  export const LOOP_REACH = 10_000;

  @Injectable()
  export class LinkService {
    constructor(@Inject(KYSELY) db: Kysely<DB>, audit: AuditLogService, issues: IssueService);
    list(access: Access, issueKey: string, db?: Kysely<DB>): Promise<IssueLink[]>; // task 1.6
    /** 201 with the new link, or `created: false` with the live one when that exact link already exists. */
    add(access: Access, issueKey: string, input: CreateLink): Promise<{ link: IssueLink; created: boolean }>;
    /** By id (REST). Nothing written when already removed and the pair has no live link. */
    remove(access: Access, issueKey: string, id: string): Promise<void>;
    /** By pair (MCP `unlink_issues`): `removed: false` when two visible issues are not linked. */
    removeBetween(access: Access, issueKey: string, otherKey: string): Promise<{ removed: boolean; was?: IssueLink }>;
    /** The loop walk of "Loops and blocking": the ids reached from `blocked`, at most LOOP_REACH + 1. Its own method so a spec can cancel it for real (decision 11). */
    reach(trx: Kysely<DB>, access: Access, blocker: string, blocked: string): Promise<string[]>;
    /** One link as `GET /links` draws it from `issueId`'s side, read in `trx`: the answer of `add`, the `was` of `removeBetween` and the `link` of `link_replaced`. */
    drawLink(trx: Kysely<DB>, access: Access, issueId: string, linkId: string): Promise<IssueLink>;
  }
  ```
  Each write runs in `this.audit.refusals(() => this.db.transaction().execute(...))` and follows "The order of checks" step for step, Link steps 1 to 9 and Remove steps 1 to 8, with this SQL. The insert of step 9:
  ```sql
  insert into issue_link (id, kind, from_issue_id, to_issue_id, created_by)
  values ($id, $kind, $from, $to, $caller)
  on conflict (least(from_issue_id, to_issue_id), greatest(from_issue_id, to_issue_id)) where removed_at is null
  do nothing
  returning id
  ```
  The loop lock of step 8, for `blocks` only: `select pg_advisory_xact_lock(hashtextextended('wilco.issue_link.blocks', 0))`. Then, after the pair's re-read, `set local statement_timeout = '2s'` and `reach`, the walk, with `$x` the new link's blocker, `$y` the issue it blocks and `visibleProjectIds(trx, access)` in place of the list:
  ```sql
  with recursive reached (id) as (
    select $y::uuid
    union
    select l.to_issue_id
    from reached r
    join issue_link l on l.from_issue_id = r.id and l.kind = 'blocks' and l.removed_at is null
    join issue o on o.id = l.to_issue_id and o.deleted_at is null and o.project_id in (<visibleProjectIds>)
    where r.id <> $x
  )
  select id from reached limit 10001
  ```
  More than `LOOP_REACH` rows: `linkLoopUnchecked()`. `$x` not among them: the link passes. The path is rebuilt by a breadth-first walk over one more query (the live visible "blocks" links among the reached ids), one parent per issue, and answered as keys from the blocked end of the new link to its blocker. Refusals for the role: `Denied` with action `issue_linked`, `target: { type: 'issue', id }`, `details: { key, otherId, as }`, or `issue_unlinked` with `{ key, linkId }`. Events: two rows per command, as "The events" says, `actorColumns(caller)`, the issue's own `issue_id` and `project_id`, `kind`, `link_id`, nothing else. `removeBetween` resolves `other` as `add` does, with `linkNotFound()` for a hidden, deleted or made-up key (decision 16), then finds the live link of the pair and runs `remove`'s steps 3 to 8 on it in the same transaction. Remove step 2 reads the link by id **and** with the path's issue as one of its ends; step 3's undefined lock answers by end (decision 29).
- `links.controller.ts` gains the write routes:
  ```ts
  @Post('issues/:key/links')           add(access, key, @Body(new ZodPipe(createLinkSchema)) body, res): Promise<IssueLink> // 201, or 200 for the exact live link
  @Delete('issues/:key/links/:id') @HttpCode(204) remove(access, key, id): Promise<void>
  ```
- **The permissions matrix on both ends** (`links-matrix.e2e-spec.ts`, at the service level as `comments-matrix.e2e-spec.ts` works; decisions 7 and 8). Fixtures in `beforeAll` with the owner role: one person per `MATRIX` row, bound as the comments matrix binds them in `PROJECT`, plus the bindings of decision 8 in the **member**, **viewer** and **archived** places (fixed ids, **member** being `OTHER`); a token row for each token credential. Each case builds its `Access` from `accessOf`, appends the place's bindings, and rewrites `scopeId`, `userId` and the token id as the comments matrix does; each write case seeds its own fresh issues or links with `seedLink`, so no case depends on order. The expected answer of each case comes from the `MATRIX` rows' hand-written `allowed`, looked up as decision 8 says, never from the service's own CASL or SQL; a helper `placeRow(r, place): Row` does the lookup and its own small table of cases (the credential mapping at each place) runs first. The table below is what that mapping gives, from either end:

  | Caller, for the pair (this end, other end) | List on this end | Link | Remove |
  |---|---|---|---|
  | cannot read this end | 404 `issue_not_found` | 404 `issue_not_found` | 404 `issue_not_found` |
  | reads this end, not the other | 200, the link absent | 404 `issue_not_found`, body identical to a made-up key's | 404 `link_not_found`, body identical to a made-up id's |
  | Viewer of either end, reads both | 200 | 403, one audit row | 403, one audit row |
  | `update` on both ends (Member of both, project Admin, organisation Owner or Admin) | 200 | 201 | 204, whoever made it |
  | `update` on both, either project archived | 200 | 409 `project_archived` (200 for the exact live link, decision 9) | 409 `project_archived` |
  | Viewer of either end, either archived | 200 | 403 (decision 9) | 403 |
  | token `issues:read` | 200 | 403 | 403 |
  | token `issues:write`, both ends inside its limit | as its owner | as its owner | as its owner |
  | token `issues:write`, the other end outside its limit | 200, the link absent | 404 `issue_not_found` | 404 `link_not_found` |

  Permitted: the answer, exactly two new events (one per issue, same request id, `link_id` set). Refused for lack of read: the 404, no event, no audit row. Refused with read: 403 `forbidden`, no event, exactly one `audit_log` row with the action, the request's issue as target and only the listed keys, the other issue by id. A sanity check ends `beforeAll`: an organisation Member's session `Access`, built the same way, links two issues of the organisation project, so a matrix wrong everywhere cannot pass on its 403s.
- **Leaks** (`links-leaks.e2e-spec.ts`; its MCP cases join in task 1.8; the reads' own leak cases are task 1.6's): an outsider of a private project, after a link from a visible issue to a hidden one is made through `POST` by someone who sees both, finds no row in `GET /links`, no entry in `GET /history` or `GET /activity` of the visible issue, no blocker on the board card and no changed mark; `POST` with a hidden well-formed `other` answers a body byte-identical to a made-up key's, and a hidden, made-up or malformed path `:key` one 404; a hidden `other` that **is already linked** to the visible issue (seeded with `seedLink`), named by `POST`, by `link_issues` (task 1.8) and by `unlink_issues`, answers the made-up key's body and writes no audit row, so neither step 4 (self) nor step 6 (the pair's link) can run before both ends are known visible; `DELETE /issues/A/links/<id of a live B–C link>`, all three visible to the caller, answers 404 `link_not_found` and leaves B–C live, so remove step 2's "with that issue as one of its ends" is pinned; `DELETE` with the hidden link's id answers a made-up id's body after the same queries (`countQueries` around `LinkService.remove` called directly with the outsider's `Access`, decision 10: the same SQL texts, parameters stripped, in the same order), which also catches a step 2 that drops its visibility filter and leaves step 3 to answer; the other end's project made private while a link and a remove wait on its lock (`holdingProject`, `untilWaiting`) answers the made-up key's body; a role lowered to Viewer in the other project while a link waits answers 403 and writes nothing; `issue_event` and `audit_log` searched (`e::text like '%<key>%'`, `'%<title>%'`) for the other issue's key and title find nothing after a link, a remove and every refusal; linking to a deleted issue is 404; a remove of a link whose other end is deleted is 404 `link_not_found`.
- **Loops** (`links-loops.e2e-spec.ts`), each refusal asserting the exact `path`, keys in order from the new link's blocked end to its blocker:
  - the direct loop answers 409 `already_linked`;
  - a chain of three (A blocks B, B blocks C; then C blocks A) answers 422 `link_loop` with `[A, B, C]`;
  - a chain of six closed by its last link answers 422 with all six keys in order, so a walk that stops after a few steps fails;
  - two routes from the blocked end to the blocker, both visible, answer the shorter;
  - two routes, the shorter through an issue the caller cannot see: the answer is the longer, visible route, and its `path` holds no hidden key;
  - a chain through a deleted issue, and one only through an issue the caller cannot see, are not refused (201);
  - a redundant link that closes no loop is accepted: with A blocks B and B blocks C, linking A blocks C answers 201, so a walk that ignores direction (refusing whenever two issues are connected at all) fails;
  - two concurrent links that together close a loop (both held on the advisory lock's predecessor with `untilWaiting`) give one 201 and one 422;
  - the 25-layer lattice (layers 1 to 25 of two issues each, each issue blocking both issues of the next layer, so 50 issues and 96 links): a new link from an unrelated issue blocking a top-layer issue walks the 49 issues it reaches (itself and the 24 layers under it) and answers 201; a link closing it, a bottom-layer issue blocking a top-layer issue, answers 422 `link_loop` (never `link_loop_unchecked`) with a 25-key path, one issue per layer; both under 1 s, and both times in the report (decision 28);
  - a reach of 10,001 issues (a chain built with `generate_series` and the owner role) answers 422 `link_loop_unchecked` with no path;
  - the real cancellation of decision 11 answers the same 422, never 500, with nothing written; the same cancellation outside the walk (the `drawLink` stub) answers 500 with nothing written.
- **Races and repeats** (`links-races.e2e-spec.ts`): two identical `POST`s forced to interleave on the project lock make one link, one 201 and one 200, no 500; a link racing a remove of the same pair makes it anew (201) or answers 200 with the link still live afterwards, never a 500 and never two live rows; opposite "blocks" links on one pair at once answer one 201 and one 409; a `DELETE` of a removed id answers 204 when the pair is unlinked and 409 `link_replaced` with the live link when it was linked again.
- **The rest** (`links.e2e-spec.ts`, through the routes with sessions): every wording stores the design's row (the table under "Data") and reads back from both ends; the same pair twice in either direction and any kind; a different wording on a linked pair is 409 with the existing wording from the request's side; self is 422 `validation_failed` with `fields.other` `self`, after visibility; a malformed `other` is 422 from the pipe; the events (two, one per issue, same `request_id` and `via: 'web'`, `client_name` null, values null, `meta = '{}'`); nothing for a repeat; after linking and removing, both issues' `version` and `updated_at` are as before and a `PATCH` of the description with the version read before succeeds; an archived project's links are listed; a retried link after an archive gets its 200 (decision 9); `Cache-Control: no-store` is absent from the writes.

**Task 1.8: MCP.** Spec first: `apps/api/test/mcp-links.e2e-spec.ts`, and additions to `apps/api/src/mcp/text.spec.ts`, `tool-result.spec.ts` and `tools.spec.ts`.
- Wiring: `LinkService` is injected in `McpHandler`'s constructor (`apps/api/src/mcp/mcp.handler.ts`, lines 69 to 74, beside `comments: CommentService`) and joins the services object `tools.ts` types (line 87) as `links: LinkService`; `LinkService` is already among `app.module.ts`'s providers (task 1.6), where `McpHandler` is provided (line 69), so no module changes.
- `mcp/text.ts`: `linkLines(links: readonly IssueLink[]): string`, the "Links:" block grouped as the page groups them, one line each ("Blocked by: DSP-212 Keep the active route when the app goes to the background (In progress)"), or "No links."; titles through `oneLine`. `issueText(issue, description, custom = NO_CUSTOM, links?: readonly IssueLink[])` (today's three parameters kept, `links` last) gains it after the fields when `links` is given (decision 21). `historyLines` words link entries "linked this issue: blocked by DSP-212" and "removed a link: blocked by DSP-212". `briefText(issue, history, comments, links: readonly IssueLink[] = [])` gains, after the fields, "Blocked by:" with the open blockers (key, title, status, assignee) when there are any, and "Other links:" with the rest, one line each. Its callers all go through `briefOf` (`tools.ts`, lines 723 to 728), which alone changes: it takes `links: LinkService` and reads `links.list(access, issue.key)` beside the history and the comments.
- `mcp/tool-result.ts`, `NEXT` gains:
  ```ts
  link_not_found: () => 'Check the keys, or call get_issue for its links.',
  already_linked: () => 'Call unlink_issues first to change how they are linked.',
  link_loop: () => 'The chain of blockers in path already leads back; link the other way or not at all.',
  link_loop_unchecked: () => 'The chain of blockers is too long to check; link fewer issues by blocks.',
  ```
  (`link_replaced` cannot reach MCP: `unlink_issues` removes by pair.)
- `mcp/tools.ts`: `get_issue` reads `links.list` and adds `links` to its structured result and text; inside the `issues:write` block, `link_issues` (`{ ...WRITE, idempotentHint: true }`, calls `links.add`, text "DSP-214 is now blocked by DPF-41." or "Already linked: DSP-214 is blocked by DPF-41.") and `unlink_issues` (`{ ...WRITE, idempotentHint: true, destructiveHint: false }`, calls `links.removeBetween`, text "DSP-214 is no longer blocked by DPF-41." or "DSP-214 and DPF-41 are not linked."). Each tool's description says what a wording means from `key`'s side, with one example. `get_board`'s structured cards carry `blockedBy` through `boardCardSchema`; its text is unchanged.
- **Existing specs this task is expected to change, and only these:** `apps/api/test/mcp-eras.e2e-spec.ts` (`WRITE_TOOLS` gains `link_issues` and `unlink_issues`, sorted); `apps/api/test/mcp-security.e2e-spec.ts` (a read token is refused both); `apps/api/src/mcp/tools.spec.ts` (the tool list); `apps/api/test/mcp-read.e2e-spec.ts` (its one whole-text comparison of `get_issue`, line 176, gains the "No links." line after the fields; the others in `mcp-search` and `mcp-planning` read slices or `toContain` and pass); `apps/api/src/mcp/text.spec.ts` (only its hand-built board card near line 717 gains `blockedBy: []`; its `issueText` and `briefText` cases pass unchanged by decision 21). `mcp-start.e2e-spec.ts` (lines 159, 204, 319) passes unchanged, its issues having no links. The report lists every changed expectation with its reason; any other is a finding.
- Cases: parity (decision 7): for link, a repeat, remove, a refused link of a Viewer and a link to a hidden issue, Piotr's session over `/api/v1` and Piotr's `issues:write` token over MCP give the same outcome and the same events, `via` `'web'` against `'mcp'` with the client name; an outsider's token gets one text and one structured body from `link_issues` and `unlink_issues` for a hidden, a deleted and a made-up `other`; a token limited to one project finds links to the other absent from `get_issue`, the brief and `get_issue_history`, and a blocker in the other project absent from `get_board`'s structured cards (`blockedBy` empty on the card it blocks); a read token is not offered the two write tools (`tools/list`); `unlink_issues` on an unlinked visible pair answers `{ removed: false }`; the four hints; `get_issue` and the brief name links and open blockers and nothing hidden.

**Task 1.9: the web reads link entries.** Spec first: additions to `apps/web/src/app/issues/activity-list.spec.ts` and `activity-fold.spec.ts`.
- `ActivityList` (`activity-list.html`, in the change line's `@switch`, decision 15) draws a link change as "<b>Anna K.</b> linked this issue: blocked by DSP-212": a `@case` for each of the two kinds, inside it a `@switch (change.link.as)` of five whole sentences, each `<ng-container i18n>` with the key as an element placeholder; the sentence in `--text2`, the key `a[appLink]` to `/issues/<key>` in `--text` at `--fw-ui` with the title as `title`, then the channel; a link entry never folds with order moves.
- `issues/testing.ts` (`boardCard`, line 221) and `styleguide/board-parts.ts`: `blockedBy: []` (decision 14).
- Cases: each of the ten sentences, and both ends of one link (one "blocked by", the other "blocks"); the key's link and title; the fold kept apart by a link entry.
- **Existing code this task changes for the contract, and only this:** `issues/testing.ts` (`boardCard`) and `styleguide/board-parts.ts`, the only places of the web that write a board card by hand (every web spec builds cards through `boardCard()`). Any changed expectation is a finding.

**Task 1.10: the flow and the script.** First `scripts/e2e.sh` (decision 3), checked by running `scripts/e2e.sh flows/issue-history.spec.ts` and seeing that only that file ran. Then the new `e2e/flows/issue-links.spec.ts`, its own project as the other flows make one: Anna links DSP-214 "blocked by" DSP-212 through `page.request.post('/api/v1/issues/DSP-214/links', …)`; the issue pages of both show the Activity row from their side ("blocked by DSP-212", "blocks DSP-214"), the key's link opens the other issue; a link made over MCP with a token (as `connect.spec.ts` does) shows "over MCP" with the client; the board of Dispatch still loads; axe on the Activity card in light and dark at 1440 and 390. It runs on the real stack (`scripts/e2e.sh flows/issue-links.spec.ts`) before the review.

**i18n:** the ten Activity sentences of task 1.9, each whole with the key as a placeholder: "linked this issue: blocked by {key}", "… blocks {key}", "… duplicates {key}", "… is duplicated by {key}", "… relates to {key}", and the same five after "removed a link:". The MCP text is English and not localised, as all of it is. **README:** the MCP sentence at line 29 gains `link_issues` and `unlink_issues`, and says `get_issue` and the brief name an issue's links.

**Delivery 1 merge bar.** It merges when the new flow file passed on the real stack, `pnpm run ci` is green on the branch (with `db:types:verify`, the grants test, and every existing spec unchanged apart from the expected edits: the grants, role guard and write-path specs of task 1.3, `undo.e2e-spec.ts`'s new case of task 1.5, `comments-activity.e2e-spec.ts`'s two `activityPageQuery` calls of task 1.6, `audit-log.service.spec.ts`'s key table of task 1.7, and the lists of tasks 1.8 and 1.9), the specs of tasks 1.1 to 1.10 are written and pass, the lattice times, the `EXPLAIN`, and the matrix's case count and runtime are in the report, and the one review finds none of these:
- the existence, key, title or status of an issue the caller cannot see answered by any route, tool, status, body or difference in the queries run (a leak of a hidden end's existence or content);
- a link or an unlink allowed outside the matrix, a refusal not recorded, or a hidden one recorded;
- a loop of "blocks" through visible issues accepted, or a `path` holding a hidden key;
- two live links on one pair, or a 500 on any input or race of the specs above;
- history dishonest or one-sided: an event on one end only, a wording wrong from either end, a key or title stored in an event or an audit row, an event for a repeat;
- a removed link that the database lets anyone change, or a role that can hard-delete a link or change its kind or ends;
- a link that changes either issue's version or `updated_at`, a description save refused because of a link, or a drop's Undo refused because of one;
- a change in what board cards' last change, ticks and changed mark, the project list, the issue list, the backlog or `search_issues` answer;
- the issue page failing to parse an issue with link entries, or a visible defect of the Activity link row at 1440 or 390 in either theme;
- anything new in the main chunk.

## Delivery 2: the section on the issue page

Goal: everything of "The page" and "Architecture in the web app" for the issue page: the section with its heading, lead, card, groups and rows, the picker, L, linking, removing, Undo, the read-only views, announcements, focus, 390, reduced motion and forced colours, and the command menu's verb.

**Task 2.1: the search's numbers, shared.** Spec first: additions to `apps/web/src/app/commands/recent-issues.spec.ts`. `SEARCH_DEBOUNCE_MS` and `SEARCH_LIMIT` (`shell/command-menu.ts`, lines 85 and 87) and `RECENT_SHOWN` (`shell/command-rows.ts`, line 81) move to `commands/recent-issues.ts` and are exported; the command menu imports them. The command menu's specs and `e2e/flows/command-menu.spec.ts` pass unchanged.

**Task 2.2: `link-words.ts`.** Spec first: `issues/link-words.spec.ts` (each sentence with its keys and wording filled). New `apps/web/src/app/issues/link-words.ts`: `LINK_GROUPS: Record<LinkAs, string>` ("Blocked by", "Blocks", "Duplicates", "Duplicated by", "Relates to"), `LINK_ORDER: readonly LinkAs[]`, the five pill words, and the design's sentences under "Linking", "Removing", "Undo", "Announcements" and the picker's reasons and note line, each a function of the keys and wording it names, all `$localize`, with ICU only where a number would show (none in this delivery). Where a sentence names a wording inside it ("DSP-212 is already linked: blocks.", "Already linked: blocks"), the whole sentence is one message per wording, as Activity's are (decision 15), never a lower-cased label. The archived sentences come in two forms, with the project's name ("Depot floor is archived: its issues cannot be linked.") and without one ("Its project is archived: its issues cannot be linked."), for task 2.3's rule.

**Task 2.3: the store.** Spec first: additions to `apps/web/src/app/issues/issue.store.spec.ts` (with `fakeServer` from `api/testing.ts`). In `issues/issue.store.ts`:
- `links = signal<IssueLink[]>([])`, read with `issueLinksSchema` at `/issues/<key>/links` in the load's `Promise.all` beside the project, the activity and the people; `links.set([])` in `load()`'s reset; a failed read fails the page as a failed Activity does.
- `projects = signal<ProjectListItem[] | null>(null)` and `loadProjects(): Promise<void>`, `GET /projects` with `projectListSchema` (decision 12): read after the links when any other end's key names another project, else by the page the first time the picker opens, and again after a 403 or `archived` on a link or remove whose other end is in another project; reset to null in `load()`'s reset; a failure leaves it null.
- `pending = signal<ReadonlySet<string>>(new Set())`: the ids of rows shown back by an Undo and inert until its answer.
- The design's `LinkRefusal`, `LinkOutcome` and `UnlinkOutcome` types (under "Architecture in the web app"), exported, and:
  ```ts
  /** POST; on success the link is put where the order puts it (last among the open, or the done, rows of its group) and Activity is read again. */
  addLink(as: LinkAs, key: string): Promise<LinkOutcome>;
  /** DELETE; on success the row leaves `links` and Activity is read again; `link_replaced` puts the answer's link in place of the row; `link_not_found` drops it. */
  removeLink(link: IssueLink): Promise<UnlinkOutcome>;
  /** Undo of a remove: `link` (as removed, old id) goes back into `links` at once, where the order puts a new link, with its id in `pending`; then `addLink(link.as, link.issue.key)`. On success the answer's link replaces it (new id) and leaves `pending`; on a refusal the row leaves `links` and `pending`; on `failed` it leaves both too, and the page offers the same Undo again. */
  undoRemove(link: IssueLink): Promise<LinkOutcome>;
  ```
  Codes: 409 `already_linked` with `as`, 422 `link_loop` with `path`, 422 `link_loop_unchecked`, 404 to `not_found` (`link_not_found` on remove), 403 to `forbidden`, 409 `project_archived` to `archived`, 409 `link_replaced` with `link`, anything else and a network failure to `failed`, an answer for another issue (the store's `run` counter) to `dropped`. A 403 or `archived` reads the page's project again, as `enqueue` does, so `mayWork` follows, and the project list again when the other end is in another project. A remove answered 404 `issue_not_found` (this issue made private or deleted since) reads the page again, whose missing state then shows as for any read that finds the issue gone, and answers `dropped`, so the page says nothing more; it is never mapped to "That link is no longer there.". Every call resolves, never rejects, and runs under `trackPending`.
- `archivedName(otherKey: string): string | null` for the archived sentences (it takes the other end's key, since a refused link has no link yet): the page's own project's name when it is the archived one, else the other end's project's name from `projects()` (by the key's project part) when it is held there, else null, and the sentence without a name is used.
- Cases: links in the load and its reset; the project list read with a cross-project link, not read without one, and read again after a cross-project 403 and `archived`; each outcome of each call; the patch's place in each group (open and done parts); `undoRemove`'s row back before the answer with its old id in `pending`, swapped for the answer's link, and gone on a refusal; a remove's `issue_not_found` reading the page; each branch of `archivedName`; Activity re-read once per success and never on a refusal; a 200 repeat leaves one row; a stale answer dropped; the page's issue not read again after a link.

**Task 2.4: `LinkRow`.** Spec first: `issues/link-row.spec.ts`. New `issues/link-row.ts`, an attribute component `li[appLinkRow]` on the `li.wl-row` of `list.css`, from `IssueRow`'s atoms (design "A row" and "Remove"):

```ts
@Component({ selector: 'li[appLinkRow]', ... })
export class LinkRow {
  readonly link = input.required<IssueLink>();
  readonly canRemove = input(false);
  /** Inert until the answer of an Undo gives the row its new id. */
  readonly pending = input(false);
  readonly remove = output<IssueLink>();
  focusRemove(): void;
}
```

Cells: `app-status-glyph` (14), `app-issue-key size="sm"`, the title on one line (`--fw-medium`, `--text3` when done), `app-person-label` (face 20, "Unassigned" with the empty face), and Remove (`appButton="ghost"`, 28 px, `close` icon, named "Remove the link to DSP-212", opacity 0 until the row is hovered or the button has focus, always under `(hover: none)`, `z-index: var(--z-content)`, `aria-disabled` while `pending`). The key and title sit in `a[appListRow]` stretched over the row, named by them and described by the status and the assignee. Cases: the cells; the name and the description; the done title; the list molecule's classes on the `li` (`wl-row`) and the link; Remove only with `canRemove`, its name, `aria-disabled` while pending and no `remove` emitted then. `issues/link-row.ts` joins `STYLEGUIDE_SHOWS` in `scripts/ui-boundaries.test.mjs` (decision 23).

**Task 2.5: `LinkSearch` and `LinkPicker`.** Spec first: `issues/link-search.spec.ts` (with `fakeServer` from `api/testing.ts`) and `issues/link-picker.spec.ts` (no server: it is given its results). Decision 23 splits the design's picker in two.

New `issues/link-search.ts`, the search, provided by `IssuePage`:

```ts
@Injectable()
export class LinkSearch {
  /** null with nothing typed (the picker shows the recent issues); [] for an empty answer. */
  readonly results: Signal<readonly IssueListItem[] | null>;
  readonly searching: Signal<boolean>;
  /** The field's text: from two characters, `/issues?text=…&limit=${SEARCH_LIMIT}` `SEARCH_DEBOUNCE_MS` after the last call, and the exact key's `GET /issues/:key` when the text is a whole key, its answer first; stale answers dropped. */
  query(text: string): void;
  clear(): void;
}
```

New `issues/link-picker.ts` (design "The picker", items 1 to 5, and the keys after them), presentational:

```ts
@Component({ selector: 'app-link-picker', ... })
export class LinkPicker {
  readonly issue = input.required<{ id: string; key: string }>();
  readonly links = input.required<readonly IssueLink[]>();
  /** IssueStore.projects(), null until it answers (decision 12). */
  readonly projects = input.required<readonly ProjectListItem[] | null>();
  /** readRecentIssues(person), the first RECENT_SHOWN, given by the page. */
  readonly recent = input.required<readonly RecentIssue[]>();
  /** LinkSearch.results(): null shows `recent`. */
  readonly results = input<readonly IssueListItem[] | null>(null);
  /** LinkSearch.searching(): Enter waits for the answer and acts on its first option. */
  readonly searching = input(false);
  readonly busy = input(false);
  /** A refusal of the last Enter, worded by the page, for the note line. */
  readonly note = input<string | null>(null);
  readonly wording = model<LinkAs>('blocked_by');
  readonly query = output<string>();
  readonly pick = output<{ as: LinkAs; key: string }>();
  readonly close = output();
  focusField(): void;
}
```

The wording pills are a `fieldset.wl-choice`, each pill a `label` holding its visually hidden radio. `appButton` selects only `button` and `a`, so the label wears the button look's classes directly (`class="wl-btn wl-btn--ghost wl-btn--sm"`, what the directive's host binding would put there) and none of its behaviour, which a radio does not need; no ring around the group (decision 24). The radio's focus shows on its label (`:has(input:focus-visible)` with `--focus-ring`). Marks and reasons are as the design lists them, with decision 12 while `projects` is null. `issues/link-picker.ts` joins `STYLEGUIDE_SHOWS`; `link-search.ts` does not (decision 23). `segmented.css` gains `.wl-choice` in this task (decision 24).

Cases of `LinkSearch`: nothing asked under two characters; the debounce; the exact key's answer first among many that start alike; a stale answer dropped; `clear()`. Cases of `LinkPicker`: the recent list of 4 with nothing typed; `query` emitted on each input; a result of a project not in the list dropped, and kept unmarked while the list is null; each reason ("This issue", "Already linked: blocks", "Its project is archived", "You can only read it") with `aria-disabled` and after the linkable ones; ↓ ↑ wrapping, Enter, a click; Enter while `searching` acting on the first option of the answer once it arrives; Enter on a refused option puts "DSP-214: this issue." in the note and emits nothing; Escape clears the text, then closes; the radios one tab stop, arrows move the choice, the last choice kept for the next opening; the chosen wording's radio checked (its look is the styleguide's to measure); the field's name, placeholder and combobox attributes; `aria-busy` on the list while busy, and Enter and clicks ignored then.

**Task 2.6: `LinksSection`.** Spec first: `issues/links-section.spec.ts`. New `issues/links-section.ts` (design "Where", "The heading row", "The lead, with no links", "The card", "The groups"), host class `wl-links-section`:

```ts
@Component({ selector: 'app-links-section', host: { class: 'wl-links-section' }, ... })
export class LinksSection {
  readonly issue = input.required<{ id: string; key: string }>();
  readonly links = input.required<readonly IssueLink[]>();
  /** mayWork(this issue's project). */
  readonly canLink = input.required<boolean>();
  /** IssueStore.projects() (decision 12). */
  readonly projects = input.required<readonly ProjectListItem[] | null>();
  /** Passed through to the picker (task 2.5). */
  readonly recent = input.required<readonly RecentIssue[]>();
  readonly results = input<readonly IssueListItem[] | null>(null);
  readonly searching = input(false);
  readonly open = input(false);
  readonly busy = input(false);
  readonly note = input<string | null>(null);
  /** Rows shown back by an Undo, inert until their answer. */
  readonly pending = input<ReadonlySet<string>>(new Set());
  readonly toggle = output();
  readonly query = output<string>();
  readonly link = output<{ as: LinkAs; key: string }>();
  readonly remove = output<IssueLink>();
  focusButton(): void;
  focusField(): void;
  focusRemove(linkId: string): void;
}
```

Nothing is drawn when `!canLink && links().length === 0`. The card's one grid and subgrid as the design writes it (`grid-template-columns: 14px auto minmax(0, 1fr) auto var(--links-remove, 28px)`, `--links-remove: 0px` when no row may be removed, the assignee track 0 under 640), `--entries-inset` declared on the card. The groups' lists sit in one `.wl-card`, so the list molecule's corners must not round inside it: `.wl-list` carries `border-radius: var(--radius-card)` and `.wl-row:first-child` and `:last-child` inherit it, so a second group's first row would round its hover and focus ring mid-card. The section's styles set `border-radius: 0` on every `ul.wl-list` of the card, then the top corners on the first group's list and the bottom corners on the last group's list (none on the last when the picker is open under it), so only the card's own corners are round. Each row's `canRemove` is `canLink` and `mayWork` of the other end's project (by the key's project part in `projects`, decision 12). `issues/links-section.ts` joins `STYLEGUIDE_SHOWS` (decision 23). `scripts/initial-bundle.mjs` gains `LINKS_MARKER` and `scripts/initial-bundle.test.mjs` its cases (decision 13) in this task, with the section that carries it. Its styles stay under the 4 kB component budget (the rows' look comes from `list.css`; the pills' chosen look from `segmented.css`'s `.wl-choice`, decision 24). Cases: the groups and their order; open before done, then oldest first; "Blocked by" in `--chip-danger-text` while one is open and `--text3` when all are done (by class); the empty lead and no card; the card under the lead when the picker opens with no links; nothing for a Viewer with none; heading and rows, no button and no Remove for a Viewer with links; no Remove on a row whose other end is archived or read-only; the button's words, cap and `aria-expanded`/`aria-controls` closed and open; no number anywhere in the section's text.

**Task 2.7: the page.** Spec first: additions to `issues/issue-page.spec.ts` and `issues/issue-page-commands.spec.ts`.
- `issues/issue-page.html`: `app-links-section` between `app-description-card` and `app-activity-section`, bound to `store.links()`, `canUpdate()`, `store.projects()`, `store.pending()`, `LinkSearch`'s `results()` and `searching()`, the recent issues and the page's picker state; its `query` goes to `LinkSearch.query`.
- `issues/issue-page.ts` provides `LinkSearch` and owns: L through `opensOnKey(event, this.dialogs.openDialogs.length, 'l')` as `description-card.ts` (line 191) owns E, opening the picker (and `store.loadProjects()` when the list is null, decision 12) or moving focus to its field; linking, with the design's sentences for success (announced) and each refusal (in the note line; a failure as the toast "The link was not added. Try again."), an archived refusal named by `store.archivedName` (task 2.3); removing, with the row's fade under full motion, focus moved on, Activity re-read by the store, and the toast "Removed the link to DSP-212." with Undo (decision 17); any later link or remove on the page calls `withdraw()`, and focus held on the toast's Undo goes to "Link an issue"; Undo through `store.undoRemove(link)`, the row back at once and inert until the answer (the store holds it, task 2.3), focus on its Remove, its outcomes worded as the design's "Undo" paragraph writes them; the read-only turn on a lost right. Every sentence comes from `link-words.ts` (task 2.2).
- `issues/issue-commands.ts`: the verb "Link DSP-214 to an issue…" (`id: 'link'`, icon `link`, keys `L`, synonyms "blocks, blocked, duplicate, relates, dependency"), an `open` verb calling a new `handlers.link()` that opens the picker and scrolls the section into view, only when `canUpdate` and not while the picker is open (a new `linking` in `IssueCommandSources`).
- Cases: L and its guard (in a field, with a modifier, repeated, a dialog open, in the closed comment composer); each line of the design's "Focus after each action"; each announcement once; each refusal's words and where they show; the toast's words, Undo back at once with Remove inert until the answer, a refused Undo and a not-saved Undo offering Undo again; the withdrawal on a later change with focus off the toast; `link_replaced` and `link_not_found` on remove, and a remove's `issue_not_found` showing the missing page; an archived refusal named by this project, by the other end's, and without a name; a Viewer's L does nothing; the verb present, absent while open and for a Viewer.

**Task 2.8: the styleguide.** `apps/web/src/app/styleguide/issue-parts.ts` gains, under a new `<h3 i18n>`, the design's list (under "Architecture in the web app", "The styleguide") for the issue page: the section with an open and a done blocker, a cross-project row, a duplicate, a relates and a row whose other end is archived; with many links; empty for a Member; the Viewer's view; the picker open with linkable and refused results and with each refusal in the note line; a row's Remove at rest, on hover and on touch; and an issue list row (`app-issue-row`) beside a link row for comparison. A new `e2e/styleguide/links.spec.ts`, test first, at 1280 and 390, light and dark: the link row's height, padding, divider inset, hover background and focus ring equal the issue list row's in the same sample; keys line up across groups and with the picker's results (equal left edges); the section's gaps (28 under the description, Activity 36 under the section, the card 12 under the heading, 16 under the lead) and how far the composer moves on an issue with no links, written to the report (decision 22); the contrast of the "Blocked by" label on the card, read from the computed colours, at least 7.0:1 in light and 9.4:1 in dark (the token's own ratios, decision 22: a regression check); in a card of three groups, the first row of the middle group shows square corners on its hover background and focus ring (computed `border-radius` 0), and only the card's outer corners are round; the pills' group has no ring (`box-shadow` none on `.wl-choice`) and the chosen pill's fill is the chosen segment's (`--select-dot`), equal to the Activity filter's chosen toggle in the same sample; under `forcedColors: 'active'` the chosen wording pill's background differs from the others'; no horizontal scroll at 390 and the pills wrap under the legend. `e2e/styleguide/styleguide.spec.ts` and `keyboard-and-narrow.spec.ts` list the new section where they list sections. The styleguide imports only `links-section.ts`, `link-row.ts` and `link-picker.ts` of the feature (decision 23), with invented results given as inputs, so it makes no request.

**Task 2.9: flows.** `e2e/flows/issue-links.spec.ts` gains, at 1440 and at 390 × 844 with touch, on Dispatch and Depot floor (a second project, Piotr a Member of both, Jan S. a Viewer of Dispatch): link with L and the keyboard only, each wording, and with the pointer; a cross-project link (DSP-214 blocked by DPF-41); an exact key found among many that start alike (DSP-21 among DSP-210 to DSP-219); the refusals: already linked, a three-step loop with its path, a read-only project's result, an archived project's result; remove with focus moving on, then Undo, the row back and Activity on both issues saying "removed a link" then "linked"; the Viewer's view with and without links; an archived project's view; the command menu's verb opening the picker; no horizontal scroll at 390; axe in light and dark on the section with links, the open picker with refused results, the Viewer's view and 390; reduced motion: no running animation longer than 1 ms (`moving`). It runs on the real stack (`scripts/e2e.sh flows/issue-links.spec.ts`) before the review.

**Task 2.10: documents.** `docs/design/design-system.md`: the inventory gains `LinksSection`, `LinkRow` and `LinkPicker`, the list molecule's entry names the link row as its one stated variant (status first, assignee named, no type, priority, size or labels), and the segmented control's entry names `.wl-choice`, the ringless group of choices that shares the chosen look (decision 24).

**i18n:** new: "Linked issues", "Link an issue", "Done linking", "What this issue waits for, blocks or repeats.", "This issue" (the legend and the reason), the five group labels ("Blocked by", "Blocks", "Duplicates", "Duplicated by", "Relates to"), the five pill words ("is blocked by", "blocks", "relates to", "duplicates", "is duplicated by"), "Find an issue to link", "Find an issue by key or title", "Issues", "Nothing matches “${text}”.", "Already linked: …" and "${key} is already linked: …." as one whole message per wording (five each), "Its project is archived", "You can only read it", the note and toast sentences of "Linking", "Removing" and "Undo" (the archived ones with and without the project's name), "Remove the link to ${key}", "Link ${key} to an issue…" and its synonyms. Reused: "Undo", "Dismiss", the key cap words.

**Delivery 2 merge bar.** It merges when the flow file passed on the real stack, `pnpm run ci` is green (budgets, the markers with `LINKS_MARKER`, the initial bundle's size before and after and the issue chunk's growth in the report, every component style under 4 kB), the specs and flows of tasks 2.1 to 2.9 pass, every existing spec passes unchanged apart from the expected edits (`scripts/initial-bundle.test.mjs`'s cases of task 2.6; `STYLEGUIDE_SHOWS` in `scripts/ui-boundaries.test.mjs`, three entries; the section lists of `styleguide.spec.ts` and `keyboard-and-narrow.spec.ts`), the command menu's specs and flows and `segmented.spec.ts` pass unchanged after tasks 2.1 and 2.5, and the one review finds none of these:
- a hidden end shown, hinted at or counted in the section, the picker or a refusal's words; a stale answer of another issue shown;
- a Link or a Remove offered to someone who may not (a Viewer, an archived project, a row whose other end is archived or read-only);
- a duplicate row after a double press, a retry or an Undo;
- a broken keyboard path: L, the button, the radios, the field and its list, Enter, Escape twice, Remove, the toast's Undo, the command menu's verb; or focus lost to the body after any action of "Focus after each action";
- an accessibility lock-out: an action reachable only by pointer, an unnamed control, an announcement missing or said twice, an axe finding;
- a visible defect at 1440 or 390, light or dark, against the prototype's A frames and against the issue list's row (height, padding, divider, hover, focus ring), a box inside the card (a ring around the pills, a group's list rounding its corners mid-card), a count anywhere, orange anywhere but the caret, the "Blocked by" label below its token's ratio;
- anything new in the main chunk.

## Delivery 3: the blocked chip on the board

Goal: everything of "The board card and the rows" for the board: the `danger` tone, the blocked chip with its glyph and popover, the stuck chip's three forms, the one-line rule, the card's `ids.blocked` sentence; then the documents.

**Task 3.1: the `danger` tone and the "+N" rule.** Spec first: additions to `apps/web/src/app/ui/atoms/chip.spec.ts`, `issues/label-chips.spec.ts` and `issues/issue-row.spec.ts`. `ChipTone` (`ui/atoms/chip.ts`, line 3) gains `'danger'`: `--chip-danger-bg` fill, `--chip-danger-text` text, no ring, 22 px, 12/16 semibold, padded 7 px at the start and `--space-8` at the end, `--space-6` between, the hover filter of the design in light and dark; no forced-colours rule of its own, as no chip has one (decision 30). `fitLabels` (`issues/label-chips.ts`, line 26) gains a last parameter `giveWay = false`; with it, "+N" is hidden when it does not fit either, so the labels can give way entirely. `LabelChips` gains `giveWay = input(false)`, passed to `fitLabels`; only the board card sets it (decision 25). Its existing cases pass. Cases: the tone's attribute; `fitLabels` with no room for "+N", with and without `giveWay`; an issue list row (`IssueRow`) with no room still showing "+N".

**Task 3.2: `BlockedChip`.** Spec first: `issues/blocked-chip.spec.ts`. New `issues/blocked-chip.ts`, in the board's chunk:

```ts
@Component({ selector: 'app-blocked-chip', ... })
export class BlockedChip {
  readonly blockers = input.required<readonly Blocker[]>();
}
```

The chip (`app-chip tone="danger"`, `aria-hidden="true"`, `tabindex="-1"`, `data-lifts` so a press that travels is the card's drag), the inline glyph (`M2 8h7.2 M6.6 5.2 9.4 8l-2.8 2.8 M12.8 3v10`, stroke 1.8, round caps, 12 px), "Blocked by", the first blocker's key in the mono face and " +1" (ICU) when there are more; a click or a tap opens the popover with the label popover's look and positions (`.wl-menu-panel`, `MENU_POSITIONS_START` then `MENU_POSITIONS`, 300 px at most): the heading "Blocked by", each open blocker as a link (status glyph, key, title on two lines at most, "In progress, Anna K."), then "A blocker stops showing here once it is done."; Escape or a press outside closes it. `issues/blocked-chip.ts` joins `STYLEGUIDE_SHOWS` (decision 23); it makes no request. Cases: the words with one and with three blockers; hidden from screen readers and out of the tab order; the popover's contents and links; Escape and outside press.

**Task 3.3: the card's one line, and the board store after a move.** Spec first: additions to `issues/board-card.spec.ts` and `issues/board.store.spec.ts`. In `issues/board-card.ts` and `.html`:
- The chip line shows when the card has blockers, is stuck or has labels; the blocked chip first, then the stuck chip, then `app-label-chips` with `giveWay` set (decision 25).
- The stuck sentence (decision 26): the sr-only "Stuck: …" span moves out of `app-chip` to a sibling span that carries `ids.chips`; `app-chip tone="warn"` keeps only the visible, `aria-hidden` part. Its three forms (design "The stuck chip's forms"): whole; short ("4 days here", a new ICU message, with `title` the whole sentence); hidden (the `app-chip` not rendered; the sr-only span and `ids.chips` kept). `BoardCardView` measures the line and the two chips with a `ResizeObserver` and on fonts loaded, as `LabelChips` does (line 280), and chooses the form by the design's "The one-line rule".
- A new sr-only span `ids.blocked`, "Blocked by DSP-212, Keep the active route when the app goes to the background, In progress." (each open blocker, semicolons between), in the link's description after the last change and before the stuck sentence (the list at line 81: key row, last change, blocked, stuck, labels, mark).
- `issues/board.store.ts`, decision 27: in `answered`, when the answer's status is in the done category, the answered key leaves every card's `blockedBy` and the moved card's own `blockedBy` is emptied; in `enqueue`'s success branch, when the card was done in `this.base` and the answer's status is not, `void this.reload()` after the paint.
- Cases of the card: stuck whole when there is room; stuck short with its title; labels behind "+N"; labels gone; stuck hidden with its sr-only sentence kept; the description's text unchanged from today for a stuck card with no blockers; the description's order with `ids.blocked`; no blocked chip and no `ids.blocked` for a card with no blockers. Cases of the store: a blocker moved to Done leaves the chips of the two cards it blocked, and the blocked card moved to Done loses its own, without a request; a card dragged out of Done, and one put back out of Done by an Undo, read the board once; a move between open statuses reads nothing.

**Task 3.4: the styleguide.** `apps/web/src/app/styleguide/board-parts.ts` gains cards with a blocked chip alone, with stuck short, with labels behind "+N", the worst card (two blockers, stuck, labels: no room for "+N"), a long key with "+9" where the stuck chip hides, and the popover open; each in light and dark. A new `e2e/styleguide/board-chips.spec.ts`, test first, at 1280 and 390: in a 314 px column every card's chip line is one line and no chip's right edge passes the card's inner edge; a blocked card is as tall as the same card unblocked; the chip's text on its fill measures at least 6.1:1 in light and 8.2:1 in dark (the tokens' own ratios, decision 22); the card link's accessible description (`toHaveAccessibleDescription`) holds the blockers' sentence and the whole stuck sentence in the whole, the short and the hidden forms alike (decision 26); under `forcedColors: 'active'` the blocked chip's text and glyph are visible (their colour differs from the canvas behind them) and the open popover keeps the menu panel's outline (decision 30).

**Task 3.5: flows.** `e2e/flows/board.spec.ts` gains, at 1440 and at 390 × 844 with touch: after DSP-214 is linked "blocked by" DSP-212 (through the API), DSP-214's card shows the chip and its sentence in the card link's description; the popover by click and by tap, a blocker's link opening its issue; DSP-212 dragged to Done on the board, DSP-214's chip gone at once, with no reload and no new board request (decision 27); DSP-212 dragged back out of Done, the chip back after the board's read; a card with two blockers and three labels keeps one chip line, its labels behind "+N" or gone; the worst card (also stuck) is measured in the styleguide spec of task 3.4 only, since a stuck card needs about ten earlier stays of history that the flows' stack cannot write (`board.spec.ts` has no stuck card today); no horizontal scroll at 390; axe in light and dark on a board with blocked cards and the popover open; reduced motion with the popover open: no running animation longer than 1 ms (`moving`). It runs on the real stack (`scripts/e2e.sh flows/board.spec.ts`) before the review.

**Task 3.6: documents.** `docs/design/design-system.md`: `BlockedChip` in the inventory, the chip's `danger` tone in 5.2, the stuck chip's forms and the one-line rule beside the label chips' rule, with `giveWay` as the board card's opt-in. `README.md`: one paragraph on links (on the issue page with L, the picker and Undo; the blocked chip on the board; over MCP with `link_issues` and `unlink_issues`). The product specification `docs/superpowers/specs/2026-11-19-wilco-design.md`: the roles table's Member row (line 317) moves "link" out of "Later"; the board's chips paragraph (lines 438 and 440) says what the blocked chip is and how it shares the line; the MCP phase 2 row (line 360) names `unlink_issues` beside `link_issues`; history (near line 246) says `link_added` and `link_removed` are written on both issues with the link's id only.

**i18n:** new: "Blocked by" (the chip and the popover heading reuse delivery 2's group label from `link-words.ts`), "+${n}" for the chip (ICU), the short stuck form "${days} days here" (ICU, plural), the popover's note "A blocker stops showing here once it is done.", the `ids.blocked` sentence. Reused: the stuck chip's whole sentence, the status and person words.

**Delivery 3 merge bar.** It merges when the board flow file passed on the real stack, `pnpm run ci` is green (budgets, the markers, the board chunk's growth in the report), the specs and flows of tasks 3.1 to 3.5 pass, every existing board, board store, label chip, issue row and stuck chip spec passes with only the cases tasks 3.1 and 3.3 add, the other expected edits being `issues/blocked-chip.ts` in `STYLEGUIDE_SHOWS` and where `board-card.spec.ts`'s stuck chip case finds the sr-only sentence (decision 26, same words), and the one review finds none of these:
- a blocker the viewer cannot see shown or hinted at on a card, in the popover or in the card's description;
- a card that grows because it is blocked, or a chip that runs past its card, at any width the styleguide spec measures;
- a word lost from the card's description (the stuck sentence, the labels, the blockers) when a chip is shortened or hidden;
- a done blocker still shown as blocking, on the next read or right after it is dragged to Done on the same board;
- "+N" changed on the issue list's rows;
- a broken keyboard path or an accessibility lock-out: the chip taking focus, a screen reader hearing the chip and its sentence twice, an axe finding;
- a visible defect at 1440 or 390, light or dark, against the prototype's board frames ("one line" default), orange on the chip, the chip under 4.5:1;
- anything new in the main chunk.

## Review checklist

For the one reviewer of each delivery, who did not build it. The reviewer works through the list of that delivery, reports each item as passed or with its finding, and sorts findings into "blocks the merge" (it is on the delivery's merge bar) and "follow-up" (it is not). The fix pass takes only the blocking findings and any follow-up the controller chooses; a second review is not held.

**Delivery 1 (the API, MCP and Activity's words), content that could leak or be lost:**
- Read `link.service.ts` against "The order of checks" line by line, Link steps 1 to 9 and Remove steps 1 to 8: every 404 before any 403, nothing hidden reaching `Denied`, `mayRead` translating `project_not_found` to the caller's own 404, the pair's link before the archive, the loop lock before the re-read and the walk.
- With two people and a private project, compare byte for byte the bodies of a hidden key, a made-up key and a malformed key as `other` and as `:key`, and of a hidden link id, a made-up id and a malformed id, on `GET`, `POST`, `DELETE`, `link_issues` and `unlink_issues`; check the leak spec's query comparison for remove.
- With a token limited to one project over MCP, the same for the tools; a bearer token on `/api/v1` is still refused.
- Search `select * from issue_event` and `select * from audit_log` (owner role) for the other issue's key and title after a link, a remove and a refused link.
- Read the migration: the pair index, the two checks, the trigger's `when` on `issue_link`, the event check, foreign key and trigger, the grants; the grants test's expected object; the role guard's two refusals.
- Check `history` and `activity` read in one snapshot with `visibleLinkEvent` on the ordering query, and that `fillLinks` derives the wording from the row and the event's issue, never from stored text.
- Check board cards, the project list and `undo.service.ts` carry `link_id is null` in every place they carry the comment condition, and the Undo spec's hidden-end case.
- Check the walk: `union` without a path column, the outer limit, the timeout set just before it, the catch outside the transaction with the walk's flag (decision 11), the path rebuilt through visible issues only; check the timeout specs cancel in PostgreSQL itself, not with a thrown object; read the lattice times.
- Check the matrix spec walks every `MATRIX` row against the five places, link from both ends, takes every expected answer from `MATRIX`'s hand-written `allowed` through `placeRow` (never from CASL or `visibleProjectIds`), maps the token limits per place as decision 8 says, rewrites `scopeId`, the person and the token id, asserts the audit row count for each 403, and pins decision 9's cases; read its case count and runtime.
- Check `remove` step 2 reads the link with the path's issue as one of its ends, and the leak spec's case of a B–C link deleted through A.
- Check MCP: a read token's `tools/list`, the annotations, the hints, `unlink_issues`' `{ removed: false }`, and that `get_issue`, the brief and `get_issue_history` hold nothing hidden.
- Open an issue with link entries in the running app at 1440 and 390, light and dark: the Activity row against its neighbours.

**Delivery 2 (the section):**
- Compare in Chrome, side by side with the prototype (`?v=a&view=issue&links=few`, `links=none`, `links=many`, `role=viewer`, `panel=1`) at 1440 and 390, light and dark: the heading row and its cap, the lead, the card, the groups and the blocked colour, the rows, Remove at rest, on hover and on touch, the picker under its divider, the pills, the field, the results and their reasons, the note line, the hints. Differences must each be one the design lists under "Calls made while writing" or one of this plan's calls.
- Compare a link row with an issue list row in the styleguide: height, padding, divider inset, hover, focus ring; the one stated difference only.
- Keyboard: L from the page, the radios (one stop), the field, ↓ ↑, Enter, Escape twice, Tab to each Remove, the toast's Undo, the command menu's verb; focus after each action against the design's list.
- Screen reader (VoiceOver): the row's name and description, the combobox and its options with their reasons, the announcements once each, the toast.
- Roles: a Viewer with and without links, an archived project, a row whose other end is in a project the person only reads.
- Forced colours: the chosen pill, the dividers, the focus ring.
- A card of three groups: hover and focus the first row of the middle group; its corners are square.
- Boundaries: nothing under `issues/` imports `projects/`; `link-search.ts` is the only new file that calls the API, and it is not on `STYLEGUIDE_SHOWS`.
- Bundle: `LINKS_MARKER` absent from the main chunk; the initial bundle unchanged within 0.5 kB.

**Delivery 3 (the board chip):**
- Compare the board with the prototype's board frames (`?view=board&chip=line`) at 1440 and 390, light and dark: the chip, its glyph, the stuck chip short, the labels behind "+N", the worst card, the popover.
- Resize the board's column and the window: no card grows, no chip passes its card.
- VoiceOver on a blocked, stuck, labelled card: the description says the blockers, the stuck sentence and the labels once each, in the design's order.
- Drag a blocker to Done: the chip goes at once, with no reload; drag it back: the chip returns after the board's read. Link a blocker in a private project, then read the board as someone outside it: nothing.
- The issue list with a row of many labels: "+N" as before.
- Forced colours: the blocked chip's words and glyph, the popover's edge.
- Read the documents' changes against what was built.

## Open for the owner

The design's thirteen questions (its "Open for the owner" 1 to 13) are open and this plan builds each conservative choice as the design names it; a change is a later plan. Nothing here has to be settled before delivery 1 starts. This plan adds one question of its own, which matters only from delivery 2: decision 12 shows the picker's results unmarked while the project list is still loading or failed, and lets the server refuse on Enter; the alternative is the design's literal rule, dropping every result whose project the page does not hold, which leaves the picker empty until the list answers. Its other calls settle mechanics (the base, the migration number, script and test edits, where shared code lives, how specs count queries, cancel the walk and take their expectations, how the board keeps its chips true after a move) or follow what is built (the ringless pills, "+N" kept on the issue list, the chip in forced colours as every chip is) and change nothing the design shows a person.

## Not in this plan

What the design lists under "Non-goals" and "Later", and every question under its "Open for the owner":
- Link counts anywhere; a dependency graph or chain view.
- Blocked on the backlog's and the issue list's rows, in `search_issues`, and a "Blocked" filter.
- The blocker naming what it blocks on its card (Open 5).
- Automation on links: closing a duplicate, a note when the last blocker is done, the brief's "Ready check".
- Linking from the command menu's own steps and from the New issue dialog.
- "Show all" for many links (Open 11).
- A per-component loop lock.
- Links to pull requests and other things outside wilco; kinds beyond blocks, duplicates and relates; several links between the same two issues; editing a link's wording in place.
- Live updates while a page is open.
- Epics, parents and "Grouped by Epic", which the owner raised in the same message and which are their own design.
- Undo with a key or a timer (Open 9); a link counting as an update (Open 6); a link counting as activity on cards or the project list (Open 8).
