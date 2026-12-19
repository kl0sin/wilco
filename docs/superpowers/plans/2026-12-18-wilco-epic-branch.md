# The epic's branch: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An epic whose branch wilco finds (by the epic's key in a branch name, per repository) or that a person sets by hand gets one row in its Code card, and that row opens a page `/issues/:key/branch` saying what of the epic is in `main`, only in the branch, on its way and not in yet, what needs whose action, and the history cut by each merge into `main`.

**Architecture:** One migration adds `epic_branch` (a branch set by hand) and `code_branch_commit.first_push` (GitHub's `distinct`); the webhook writes both. One read, `epicBranch(db, epicId)` in `apps/api/src/code/epic-branch.ts`, built from pure rule functions over rows, answers `codeEpicBranchSchema`; the API answers data and the web builds every word and the share in one pure module, `apps/web/src/app/code/epic-branch-words.ts`. The page is a lazy route; the row and the ⋯ menu live in the existing Code section.

**Tech Stack:** NestJS, Kysely on PostgreSQL 18, Angular 22 (zoneless, signals), Tailwind 4 with the `tw` prefix, @angular/cdk, zod/mini contracts, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-wilco-epic-branch-design.md`. Read it whole before Task 1: "What the person sees" holds the words, "How the page decides" the rules, "What wilco knows" what the page says when data is missing. The look is the approved prototype H5: `/Users/m.klosinski/_Projects/wilco/.superpowers/prototypes/epic-branch/` (`app.js`: `readPage`, `needRows`, `needsBlock`, `stretches`, `stateWords`, `spine`, `looseFold`, `branchShare`, `gRow`, `setBranch`; `epic.css`: the `.h5` rules and `.s-gut`, `.vn`, `.vc`, `.share5`, `.bar5`, `.ok5`, `.chip5`, `.p5`). Serve it with `python3 -m http.server 4400 --bind 127.0.0.1` from `/Users/m.klosinski/_Projects/wilco/.superpowers/prototypes/` if `http://127.0.0.1:4400/` does not answer, and open `http://127.0.0.1:4400/epic-branch/app.html?s=bp&opt=H5&st=mid|multi|two|ready|merged&theme=light|dark`, the epic page's row `?s=epic&opt=H5&st=mid`, the menu and form `?s=epic&opt=H5&st=menu` and `&st=set`. Shots: `/Users/m.klosinski/_Projects/wilco/.superpowers/sdd/epic-branch/shots/r5-H5-*`.

## Global Constraints

- Branch `feat/epic-branch` in `../wilco-epic-branch`, from `main` once `docs/epic-branch-design` (this plan and the design) has reached `main`. Owner's words for every builder, reviewer and fixer, verbatim: "Tak, agenci powinni móc robić git commit na gałęziach funkcji." Commit on this branch only, `git add` by explicit path, subject at most 70 characters (`feat(api): …`, `feat(web): …`, `test(e2e): …`, `docs: …`), body paragraphs on one line, no `Co-Authored-By`, no mention of an assistant. Never push, never touch `main`, never merge.
- Never use port 3000, port 3130 or the database `wilco`. The test database is `wilco_test_eb` (the statements of `scripts/land.sh:59` with that name), dropped when done; addresses use `127.0.0.1`. Flows and the styleguide run on slot `j` (never `a`: 3100 is taken; never `d` or `e`); check the ledger's tail and `git worktree list` first and take another free letter if `j` is in use.
- Commands, through the queue (a background run is finished only when `python3 scripts/heavy.py --await <log> 540` prints DONE; await again on PENDING):
  - API unit: `python3 scripts/heavy.py --light --log /tmp/eb.log -- sh -c 'cd apps/api && pnpm exec vitest run <file>'`
  - API e2e: `python3 scripts/heavy.py --light --log /tmp/eb.log -- sh -c 'cd apps/api && TEST_DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/wilco_test_eb TEST_MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco_test_eb pnpm exec vitest run --config ./vitest.config.e2e.ts test/<file>'`
  - one web spec: `python3 scripts/heavy.py --light --log /tmp/eb.log -- sh -c 'cd apps/web && pnpm exec ng test --watch=false --include <file>'`
  - one flow file: `python3 scripts/heavy.py --log /tmp/eb-flow.log -- env WILCO_E2E_SLOT=j WILCO_E2E_CHANNEL=chrome pnpm run e2e flows/epic-branch.spec.ts --project chromium chromium-shared`
  - the styleguide's code category: `python3 scripts/heavy.py --log /tmp/eb-sg.log -- env WILCO_E2E_SLOT=j WILCO_E2E_CHANNEL=chrome pnpm run e2e styleguide/code/ --project styleguide`
  - before each commit: `pnpm run format:check`, `node --test scripts/*.test.mjs`, typecheck and lint of every package touched (`pnpm --filter @wilco/<api|web|contracts|e2e> run typecheck`, `… run lint`); after a contracts change, `pnpm --filter @wilco/contracts run build` first and the web's typecheck too. Never a whole suite, never the whole styleguide.
- Migration number 0043; if `main` has moved past it, take the next free number and rename everywhere. `db.types.ts` regenerated and committed.
- A new web file family goes into all three maps (`apps/web/src/app/styleguide/covers.json`, `e2e/flows/covers.json`, `docs/guide/covers.json`) or `node --test scripts/*.test.mjs` fails; the new route has `data: { help: 'plan/follow-an-epics-branch' }`; the page is a lazy chunk (the bundle check fails if it enters main).
- The owner's decisions the delivery keeps, verbatim from the brief: "On the epic page: nothing new except ONE row inside the Code card, "The epic's branch · <branch> · Last into main: #158 Thu" (one line per repository), shown only when the epic has a branch. No empty box ever. "Issues in this epic" unchanged." "The row opens a page of its own (not a modal: the owner chose the page so a link can be sent and Back works), e.g. `/issues/DSP-180/branch`, with the app's crumbs "Dispatch › Issues › DSP-180 › The epic's branch" and a tab title naming the epic." The page, verbatim from the brief: "The page, top to bottom: the head (branch per repository, its pull request into main or "Last into main: … by …", a share line "44% in main · 22% only in the branch · 33% not in yet" with 0% parts hidden, main in ink); "Needs action" (the branch's own PR into main first, then on the way: open or draft PRs into the branch with who they wait for; "Has a branch, no pull request yet" with the branch and last commit; "Closed without merging"; "No code yet" only when nothing names the issue; faces only here, beside the person who must act; "✓ Ready to go into main: nothing holds #152 back." / "✓ Everything is in main. Nothing needs action."); "History, newest first" (lanes named main (ink) and the epic's branch (the epic's colour); stretches headed by each merge into main ("Into main with #158 · Thu by Piotr") and "Since #158, not in main yet" / "In the branch, waiting to go into main with #152"; rows key, title, one short state ("#145 into the branch on 16 Dec", "Pushed to the branch, no pull request · a91c3e2"); an issue merged straight into main on its own line "Straight into main with #139 · 14 Dec by Olek B." marked "Skipped the epic's branch"; "Branch started from main · 7 Dec"); folded "Commits that name no issue", each "in main with #158" or "only in the branch". Times as the app's relative words. A merge of main back into the branch is not drawn." Faces only in Needs action, beside the person who must act; `main` in ink, the epic's branch in the epic's colour; a merge of `main` back into the branch is not drawn; "When none is found, the Code card's ⋯ menu offers "Set the epic's branch…" (a repository and a branch)"; anyone who may edit the epic may set it (the controller's default).
- Words exactly as the design's "What the person sees"; times only through `relativeTime` / `sentenceTime` (`apps/web/src/app/ui/format/relative-time.ts`); every visible string `$localize` or `i18n`.
- The repo's UI rules (`CLAUDE.md` "UI rules", `docs/design/design-system.md` section 9): one page header, the wide page width, use the width at 1920, no box in a box, no orange on this page (the ready line is ink with a check), no counts that grow (the share is a share), motion by the app's page enter only, targets at least 24 × 24 px, nothing scrolls sideways at 390 px, axe WCAG 2.2 AA in light and dark. Each task with a screen ends with the `ui-check` skill at 1440, 1920 and 390, light and dark, beside the prototype, screenshots in `/Users/m.klosinski/_Projects/wilco/.superpowers/sdd/epic-branch/shots/build/`, and says what was not checked.
- Invented data only: Dispatch (DSP), epic DSP-180 "Driver app works offline in tunnels and car parks" and its children, repositories `dispatch-team/dispatch-web` and `dispatch-team/dispatch-api` (`DISPATCH_WEB`, `DISPATCH_API` in the GitHub helpers), people Anna K., Piotr, Jan S., Tom R., Maja W., Olek B. at `example.com`. Flows stamp their project with `stampNow()`.

## Review Focus

1. A merge of `main` back into the epic's branch (a push with `main`'s commits `distinct: false` and a merge commit "Merge branch 'main' into feature/dsp-180-…") adds nothing to "Commits that name no issue" and moves no child: a child that skipped the branch with #139 stays "Skipped the epic's branch", never "Pushed to the branch". Pinned in Task 2.
2. A child merged into the branch one second before the branch's pull request into `main` merged is under "Into main with #158", one merged one second after is under "Since #158, not in main yet" (merged_at against merged_at, never authored_at). Pinned in Task 2.
3. An epic with a branch in one repository and a child whose only code is a pull request merged straight into `main` in the other repository: no Needs action row, no History row, the child counts as not in yet; no error. Pinned in Task 2.
4. Opening `/issues/DSP-180/branch` for an epic with no branch, a standard issue, a deleted epic, or a key the reader may not read: each lands on `/issues/<key>` with replaced history (Back does not loop), where the issue page shows the issue, its deleted state or not found as today. Pinned in Task 5.
5. A 60-character branch name and a 120-character child title at 390 px: the head's branch line and the Needs action row wrap whole, nothing scrolls sideways, the lane gutter keeps its 40 px. Pinned in Task 5.

---

### Task 1: The data: a branch set by hand and the commits first pushed

**Files:**
- Create: `apps/api/src/db/migrations/0043_epic_branch.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/db.types.ts` (regenerated), `apps/api/src/code/github-payloads.ts` (`pushPayload` commits gain `distinct: z.boolean().default(true)`), `apps/api/src/code/webhook.ts` (`push`), `apps/api/test/support/github.ts` and `e2e/github.ts` (`pushEvent` commits take `distinct?: boolean`, sent as given, default true)
- Test: `apps/api/test/epic-branch.e2e-spec.ts` (new; Tasks 2 and 3 add to it)

**Interfaces:**
- Produces: table `epic_branch (issue_id uuid references issue on delete cascade, repository_id uuid references code_repository, branch text check (length between 1 and 255), set_by uuid references "user", set_at timestamptz not null default now(), primary key (issue_id, repository_id))`, the app role granted select, insert, update, delete; column `code_branch_commit.first_push boolean` (null for earlier rows). In `push`, a branch counts as kept like an environment's when `exists (select 1 from epic_branch where repository_id = $repo and branch = $name)`; every `code_branch_commit` row written from the payload carries `first_push = commit.distinct` (the environment's extra `after` row: null).

- [ ] **Step 1: Failing tests** in `epic-branch.e2e-spec.ts`: `'a push records which commits were first pushed'` (a push to `feature/dsp-180-offline` with two commits `distinct: true` and one `distinct: false`: their `code_branch_commit.first_push` rows are `true, true, false`); `'a branch set by hand keeps every commit from then on'` (insert an `epic_branch` row for `release/offline-sync` in dispatch-web, push two commits naming no issue to it: both are in `code_commit` and `code_branch_commit`; the same push to `release/other` keeps none).
- [ ] **Step 2: Run** the e2e file. Expected: FAIL (no column, no table).
- [ ] **Step 3: Implement** the migration (0001's grant pattern), regenerate `db.types.ts`, the payload field, the webhook's kept condition and the `first_push` array in the `code_branch_commit` insert's `unnest`.
- [ ] **Step 4: Run** the e2e file and `test/code.e2e-spec.ts` (the push path is shared). Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): Keep a set epic branch's commits and which came first`.

### Task 2: The read: `GET /issues/:key/epic-branch`

**Files:**
- Create: `apps/api/src/code/epic-branch.ts` (the rules as pure functions and `epicBranch(db, epicId)`), `apps/api/src/code/epic-branch.spec.ts`
- Modify: `packages/contracts/src/code.ts` (and its exports in `packages/contracts/src/index.ts`), `apps/api/src/code/code.service.ts` (`epicBranch(access, key)`), `apps/api/src/code/code.controller.ts`, `apps/api/test/code-leaks.e2e-spec.ts`
- Test: `apps/api/test/epic-branch.e2e-spec.ts`

**Interfaces:**
- Produces, in `packages/contracts/src/code.ts` under "The epic's branch":
  - `codeEpicStandingSchema = z.enum(['in', 'pushed', 'skipped', 'way', 'branch', 'closed'])`
  - `codeEpicPartSchema`: `{ key, standing, at: dbDateTime, pullRequest: nullable({ number, state: codePullRequestStateSchema, url, waitingFor: array(codeActorSchema) }), commit: nullable({ sha, url }), branchName: nullable(string), inMain: nullable(int) }`
  - `codeEpicRepositorySchema`: `{ repository, branch, found: enum(['key', 'hand']), deleted: boolean, startedAt: nullable(dbDateTime), defaultBranch: string, intoMain: nullable({ number, state: enum(['open', 'draft']), url, openedAt, waitingFor }), merges: array({ number, url, mergedAt, mergedBy: nullable(codeActorSchema) }), parts: array(codeEpicPartSchema), loose: array({ sha, firstLine, author: codeActorSchema, at, url, inMain: nullable(int) }) }`
  - `codeEpicBranchSchema`: `{ connected: boolean, epic: { key, title, color: epicColorSchema, project: { key, name } }, repositories: array(codeEpicRepositorySchema), unbranched: array(string), children: array({ key, title, done: boolean, named: boolean, assignee: nullable(personRefSchema) }) }` (`unbranched`: used repositories with no epic branch; `named`: something in any used repository names the child) with the types `CodeEpicBranch`, `CodeEpicRepository`, `CodeEpicPart`, `CodeEpicStanding`.
- Produces, in `epic-branch.ts`: `standingOf(rows: ChildRows, branch: string, defaultBranch: string): { standing: CodeEpicStanding; at: Date; … } | null` (the design's order 1 to 6; a pull request whose head is the epic's branch or the default branch is never a child's), `mergeThatTook(merges: { number: number; mergedAt: Date }[], at: Date): number | null` (the first merge at or after `at`), `pickBranch(candidates: { name: string; based: number; firstHeard: Date }[]): string | null`, `isMainMerge(firstLine: string, defaultBranch: string): boolean`, `epicBranch(db: Kysely<DB>, epicId: string): Promise<CodeEpicBranch>`.
- Route: `GET /api/v1/issues/:key/epic-branch`, through `readerIssue` as `issue()` is; 404 `issue_not_found` for a standard issue, a deleted issue or an Ideas project's; `connected: false` with empty arrays when the project uses no repository. Names of GitHub people through `actorNames`. Children: live standard issues with `parent_id` the epic, in the epic list's order (reuse the `epic=` list's condition, `apps/api/src/issues/epics.ts` / list rows), `done` from the status category.

- [ ] **Step 1: Failing unit tests** in `epic-branch.spec.ts`: `standingOf` returns `in` over `pushed` over `skipped` over `way` over `branch` over `closed` for each pair; a merged pull request into the default branch plus a commit seen on the epic branch only with `first_push: false` gives `skipped` (Review Focus 1); the epic branch's own merged #158 into `main` whose body names DSP-224 leaves DSP-224 `way`, and an open pull request from `main` into the epic branch naming DSP-227 gives it no part; a commit copying a child-branch commit (same author, first line, author time) is neither `pushed` nor loose; `mergeThatTook([{158, T}], T − 1 s)` is 158, `(…, T + 1 s)` null, `(…, T)` 158 (Review Focus 2); `pickBranch` takes the most based, then the first heard, and returns null for none; `isMainMerge("Merge branch 'main' into feature/dsp-180-offline", 'main')` and `("Merge remote-tracking branch 'origin/main' into x", 'main')` true, `("Merge pull request #146 from dispatch-team/feature/dsp-224", 'main')` false.
- [ ] **Step 2: Failing e2e tests** in `epic-branch.e2e-spec.ts`, deliveries through `test/support/github.ts`, the mid state of the prototype in dispatch-web (DSP-221 to 223 merged into `feature/dsp-180-driver-app-offline`, DSP-224 open waiting for `tom-r`, DSP-225 draft, DSP-226 a commit "DSP-226 Cache the route's map tiles" pushed straight to the branch, DSP-227 nothing, DSP-228 merged straight into `main` with #139, DSP-229 closed): `'the mid state'` asserts each child's `standing`, `intoMain` null, `merges` empty, `loose` the two unnamed commits; `'into main twice'` (#150 then #158 from the branch into `main`) asserts each part's `inMain`; `'a merge of main back in'` (a push of `main`'s commits `distinct: false` and the merge line) leaves `loose` and DSP-228's standing as they were; `'two repositories'` returns both, and a child whose only code is in a repository without an epic branch has no part (Review Focus 3); `'a standard issue is 404'`, `'an epic without repositories is not connected'`.
- [ ] **Step 3: Failing leak test** in `code-leaks.e2e-spec.ts`: `GET /issues/HRB-n/epic-branch` answers Tom R. (no access to Harbour) the same 404 as an unknown key; a Viewer of Harbour reads it.
- [ ] **Step 4: Run** the three. Expected: FAIL.
- [ ] **Step 5: Implement** the contract (build it), the pure rules, `epicBranch` (a few statements over `code_issue_link`, `code_pull_request`, `code_branch_commit`, `code_commit`, `epic_branch`; a pull request's merge commit never counts as a pushed or loose commit, as `issueCode` excludes it), the service method and the route; at most 100 `loose`, newest first.
- [ ] **Step 6: Run** the three, then `test/code.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(api): Read an epic's branch: what is in main, in it, on its way`.

### Task 3: Setting the epic's branch by hand

**Files:**
- Modify: `packages/contracts/src/code.ts`, `apps/api/src/code/code.service.ts`, `apps/api/src/code/code.controller.ts`, `apps/api/src/audit/audit-log.service.ts` (`AuditDetails` and its details-keys entry gain `epic_branch_set: { repositoryId: string; branch: string | null }`), `apps/api/test/code-leaks.e2e-spec.ts`
- Test: `apps/api/test/epic-branch.e2e-spec.ts`

**Interfaces:**
- Produces: `codeEpicBranchSetSchema = { repository: string, branch: nullable(string, 1–255, no whitespace, no '..') }`; `codeEpicBranchChoicesSchema = { repositories: array({ repository, set: nullable(string), offered: array(string) }) }`; `PUT /api/v1/issues/:key/epic-branch` answering `codeEpicBranchSchema`; `GET /api/v1/issues/:key/epic-branch/choices`. `offered`: distinct `base_branch` of the repository's pull requests other than its default branch, newest pull request first, at most 50.
- Rules: `update` on the epic (`ability.ts`), refused as `PATCH /issues/:key` refuses (403; 409 `archived`); 422 `validation_failed` with `repository: 'not_used'` for a repository the project does not use (same answer for one that does not exist) and `branch: 'default_branch'` for the repository's default branch; `branch: null` deletes the row; one audit row per change, none for a no-op.

- [ ] **Step 1: Failing tests:** `'a Member sets and clears the branch'` (PUT `release/offline-sync` in dispatch-web: the read answers it with `found: 'hand'` and the children's pull requests into it; PUT `null`: the found-by-key branch is back; two `epic_branch_set` audit rows); `'the choices'` (pull requests based on `release/offline-sync` and `main`: `offered` is `['release/offline-sync']`, `set` as stored); `'refusals'` (a Viewer 403, an archived project 409, `dispatch-team/harbour-api` 422 `not_used`, `main` 422 `default_branch`, `a b` and `a..b` 422); in `code-leaks.e2e-spec.ts`, PUT and choices on a Harbour epic answer Tom R. 404.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** the contracts (build), the service methods in one transaction with the audit row, the routes.
- [ ] **Step 4: Run** them and `test/epic-branch.e2e-spec.ts` whole. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): Set or clear an epic's branch by hand`.

### Task 4: The words and the store

**Files:**
- Create: `apps/web/src/app/code/epic-branch-words.ts`, `apps/web/src/app/code/epic-branch-words.spec.ts`
- Modify: `apps/web/src/app/code/code.store.ts` (and `code.store.spec.ts`), `apps/web/src/app/code/testing.ts` (a `midEpicBranch()` sample matching the prototype's mid state, and `multi`, `two`, `ready`, `merged`)

**Interfaces:**
- Consumes: `CodeEpicBranch` and the set and choices schemas (Tasks 2, 3).
- Produces, pure functions, each answering what the design's "What the person sees" says, words exactly:
  - `epicShare(b: CodeEpicBranch): { main: number; branch: number; rest: number; words: string }` (the least-advanced rule, done-without-code children left out, the epic share's rounding, 0 % parts left out of `words`: "44% in main · 22% only in the branch · 33% not in yet")
  - `headState(r: CodeEpicRepository, now: Date): string` ("#152 into main · opened 2 hours ago · waiting for Anna K.'s review", "Last into main: #158 merged 22 hours ago by Piotr", "No pull request into main yet")
  - `rowState(r: CodeEpicRepository, now: Date): string` (the epic page's row: "#152 into main, open", "Last into main: #158 yesterday", "Not into main yet")
  - `needs(b: CodeEpicBranch, now: Date): NeedsPart[]` with `NeedsPart = { repository: string | null; rows: NeedsRow[]; closing: 'ready' | 'all-in' | 'none' | null; readyNumber: number | null }` and `NeedsRow = { kind: 'into-main' | 'open' | 'draft' | 'branch' | 'closed' | 'no-code'; key: string | null; number: number | null; title: string; words: string; who: PersonRef | null }`, ordered as the design says; `who` only for an assignee
  - `stretches(r: CodeEpicRepository, b: CodeEpicBranch, now: Date): Stretch[]` with `Stretch = { kind: 'branch' | 'merge' | 'skip' | 'start'; head: string; sub: string | null; rows: { key: string; title: string; state: string; sha: string | null; skip: boolean }[] }`, newest first, skips on their own
  - `looseWhere(c): string` ("in main with #158" / "only in the branch")
- Store: `epicBranch(key): CodeEpicBranch | null | undefined` (signal per key), `loadEpicBranch(key)`, `epicBranchChoices(key)`, `setEpicBranch(key, body): Promise<Answered<CodeEpicBranch>>` (the settings' outcome words), all as pending tasks.

- [ ] **Step 1: Failing tests** in `epic-branch-words.spec.ts` against the samples, with `now` fixed: mid's share words "11% in main · 44% only in the branch · 44% not in yet" (the prototype's numbers for its data); merged hides 0 % parts ("100% in main"); a done child with no code is left out; `needs` for mid lists DSP-224 "Waits for Tom R.'s review" (no `who`), DSP-225 "Draft" with Tom R. as `who`, DSP-229 "Closed without merging", DSP-227 "No code yet: nothing names it" in that order, never DSP-228; ready closes with `ready` and 152; merged with `all-in`; `stretches` for multi gives "Since #158, not in main yet", "Into main with #158", "Into main with #150", "Straight into main with #139", "Branch started from main" in that order, DSP-228 only under the skip; row states "#145 into the branch yesterday", "#143 into the branch on 16 Dec", "Pushed to the branch, no pull request" with `sha` `a91c3e2`; `headState` and `rowState` for each state. In `code.store.spec.ts`: the read, the set's refused outcome with fields.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): The epic's branch in words`.

### Task 5: The page `/issues/:key/branch`

Prototype: `app.html?s=bp&opt=H5&st=mid`, `multi`, `two`, `ready`, `merged`.

**Files:**
- Create: `apps/web/src/app/code/epic-branch-page.ts`, `.html`, `.css`, `epic-branch-page.spec.ts`; samples in `apps/web/src/app/styleguide/code-parts.ts`
- Modify: `apps/web/src/app/app.routes.ts` (`issues/:key/branch` before `issues/:key`, `loadComponent`, `canActivate: [signedIn]`, `data: { help: 'plan/follow-an-epics-branch' }`, title `$localize\`${key}:key: · The epic’s branch – wilco\``), `e2e/styleguide/code/` (the page's parts), the three covers maps (`apps/web/src/app/code/epic-branch`)

**Interfaces:**
- Consumes: Task 4's store and words; `epic.project` (`key`, `name`) for the crumbs, `epic.color` for the lane; the app's page header, crumbs (`wl-crumbs`), face, code glyph, disclosure, list row look and `epic` tag colour tokens.
- Produces: the page as the design's "The page" draws it: the head (crumbs, kicker, h1, branch line per repository, the share bar `main` in `--text` and the branch in the epic's colour), "Needs action", "History, newest first" with the two named lanes in a 40 px gutter (CSS and small SVG joins from the prototype's `epic.css` `.h5` rules, onto the app's tokens), "Commits that name no issue" folded; per repository parts with two; the state column a share of the width at 1920; the list's two-line rows under 640; the page reads again when its tab becomes visible; a skeleton holding the head and two cards while reading; the error state with Try again.

- [ ] **Step 1: Failing tests** in `epic-branch-page.spec.ts`: the crumbs are "Dispatch › Issues › DSP-180 › The epic's branch" with the last `aria-current="page"`; the title; one h1 "The epic's branch"; the mid sample's Needs action rows in order and the face only on assignee rows (no `.face` in the head or History); a child with `named: false` gets "No code yet", one with `named: true` and no part gets no row; the ready line in ink with no orange token; History's headings for multi; the fold closed and its rows "in main with #158" / "only in the branch"; an epic with no repository and any 404 of the read (a standard issue, a deleted epic, an unreadable key) navigate to `/issues/<key>` with `replaceUrl` (Review Focus 4); a 60-character branch and a 120-character title in the samples (Review Focus 5).
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**; the parts in the styleguide's `code` category, light and dark.
- [ ] **Step 4: Run** the spec and the `code` styleguide category (axe light and dark, no sideways scroll at 390, targets). Expected: PASS.
- [ ] **Step 5: `ui-check`** at 1440, 1920 and 390, light and dark, beside the prototype's five states.
- [ ] **Step 6: Commit** `feat(web): The epic's branch, a page of its own`.

### Task 6: The row in the epic's Code card, and setting the branch

Prototype: `app.html?s=epic&opt=H5&st=mid` (the row), `&st=two`, `&st=menu`, `&st=set`.

**Files:**
- Create: `apps/web/src/app/code/epic-branch-form.ts`, `epic-branch-form.spec.ts`
- Modify: `apps/web/src/app/code/code-section.ts`, `.html`, `.css`, `code-section.spec.ts` (inputs `epicBranch = input<CodeEpicBranch | null>(null)`, `canSetBranch = input(false)`; the row, one line per repository; the ⋯ "More for Code" menu with "Set the epic's branch…" in both the full and the empty head), `apps/web/src/app/issues/issue-work.html` and `issue-work.ts` (for an epic of a connected project, read `epicBranch(key)` with the issue's code, pass `canSetBranch` from the `update` right and not archived; the code room holds the row's height once the branch is known, so nothing under it moves), samples in `code-parts.ts`, `e2e/styleguide/code/`

**Interfaces:**
- Consumes: Task 4's `rowState`, store reads and `setEpicBranch`; `unbranched` and each repository's `found` for the menu rule; Task 5's route.
- Produces: the row as a real link to `/issues/:key/branch` (label underlined on hover only, the arrow inside the card), shown only when `epicBranch.repositories` is not empty; the menu shown when `canSetBranch` and (`unbranched` is not empty, or a repository is `found: 'hand'`); the form's words, choices, "Find it by the key", the empty choice line, busy "Saving…", the toast "The epic's branch is <branch> in <repository>", focus to the row after saving and to ⋯ after Cancel, refusals under the form. A standard issue's Code card is unchanged.

- [ ] **Step 1: Failing tests:** `code-section.spec.ts`: no row and no menu for a standard issue; the row's words for mid, two and merged; the row in the empty head; the menu absent for a Viewer and when every repository has a found branch; `epic-branch-form.spec.ts`: the choices, "Find it by the key" sends `branch: null`, the empty line hides Set, the toast and focus, a 422 `default_branch` said under the form; `issue-work` spec: an epic reads `epic-branch` once, a standard issue never.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** them, `issues/issue-page.spec.ts`, and the `code` and `issue` styleguide categories. Expected: PASS.
- [ ] **Step 5: `ui-check`** of the epic page with the row, the menu and the form at 1440, 1920 and 390, light and dark; "Issues in this epic" unchanged beside today's.
- [ ] **Step 6: Commit** `feat(web): The epic's Code card leads to its branch`.

### Task 7: The flow

**Files:**
- Create: `e2e/flows/epic-branch.spec.ts`
- Modify: `e2e/flows/covers.json` (`apps/web/src/app/code/epic-branch` and `apps/api/src/code/epic-branch` gain `epic-branch`)

**Interfaces:**
- Consumes: `e2e/github.ts` (`seedConnection`, `pushEvent`, `pullRequestEvent`, `postWebhook`), `e2e/issues.ts`, `stampNow()`.

- [ ] **Step 1: Write the flow** (a stamped project using `DISPATCH_WEB`, an epic and its children, deliveries giving the mid state): `'the epic leads to its branch and back'` (the row's words, the page's crumbs, Needs action's first row, a child title opens its issue, Back twice lands on the epic with focus on the row); `'a branch set by hand'` (an epic whose branch names no key: the ⋯ menu, the form, the toast, the row appears, the page shows the children's pull requests into it); `'reads well everywhere'` (axe light and dark on the page, 390 without sideways scroll).
- [ ] **Step 2: Run** the flow file. Expected: PASS (the features exist; a failure is a bug in Tasks 1 to 6, fixed there).
- [ ] **Step 3: Commit** `test(e2e): The epic's branch from the epic page and back`.

### Task 8: The guide page

**Files:**
- Create: `docs/guide/plan/follow-an-epics-branch.md`, `docs/guide/images/epic-branch-page.png`
- Modify: `docs/guide/README.md` (under the plan tasks, after "Group work into epics"), `docs/guide/plan/group-work-into-epics.md` and `docs/guide/plan/see-the-code-of-an-issue.md` (one sentence each linking the new page), `e2e/guide/shots/plan.mjs` (the picture), `docs/guide/covers.json`, `docs/guide/words-ok.txt` if the check asks

**Interfaces:**
- Consumes: the built page; the guide's front matter (`title`, `summary`, `for`, `also`).

- [ ] **Step 1: Write the page**: "Follow an epic's branch": who it is for (everyone who can open the epic, once GitHub is connected), how wilco finds the branch (the epic's key in the branch name, `feature/dsp-180-…`), how to set it ("Set the epic's branch…" in the Code card's ⋯ menu; who may), what each part of the page means (the share, Needs action and its lines, History's stretches, "Skipped the epic's branch", "Commits that name no issue"), and the limits in plain words (keys decide what links; reviews are what GitHub last said; merges into `main` without a pull request are not seen; nothing from before the connection).
- [ ] **Step 2: Make the picture** with `e2e/guide/shots/plan.mjs` against a test stack on slot `j` (never port 3000), 1440 light at 2x as the others.
- [ ] **Step 3: Run** `node --test scripts/*.test.mjs` and `pnpm run format:check`. Expected: PASS.
- [ ] **Step 4: Commit** `docs: Follow an epic's branch, in the guide`.
