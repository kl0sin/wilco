# Solved when the fix ships Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. On wilco each delivery is one build, one review and one fix: one builder runs every task of one delivery below, in order, on that delivery's own branch.

**Goal:** A customer hears "solved" once, when the release holding the fix reaches them; until then the portal says "Fixed, on its way". For a week after it the customer can still write; the team sees who waits since when, what follows what, which customers a release will tell, and can say "Nothing to answer".

**Architecture:** One function answers "its fix" for every read and the telling (`fixOf` in `apps/api/src/code/release-scope.ts`). One function tells (`tellRequests` in `apps/api/src/service/request-hooks.ts`), called at Done, at both kinds of ship and by a minute pass beside the late pass. "Told for the current Done" is `service_request.told_at >= issue.resolved_at`, so nothing clears a stamp; "the customer waits on a done request" is `waiting_since` set **and** a customer message newer than `resolved_at`. Everything else reads these.

**Tech Stack:** NestJS + Kysely on PostgreSQL 18 (API), zod/mini (contracts), Angular 22 signals (web), the CLI in `packages/cli`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-wilco-cs-solved-when-shipped-design.md`. Its section "Settled after the builder check" wins over earlier lines. Its two open questions are built as recommended: a closed (won't-do) request gets the week too; "Nothing to answer" only on Done requests.

## How the four deliveries run

| Delivery | Branch | Worktree | Branch from | E2E slot | API test database |
| --- | --- | --- | --- | --- | --- |
| 1. The wait and follow-ups | `feat/cs-wait` | `../wilco-cs-wait` | `main` | `u` | `wilco_cs_wait` |
| 2. Solved when the fix ships | `feat/cs-shipped` | `../wilco-cs-shipped` | `main` after delivery 1 landed | `v` | `wilco_cs_shipped` |
| 3. The release knows its customers | `feat/cs-release` | `../wilco-cs-release` | `main` after delivery 2 landed | `x` | `wilco_cs_release` |
| 4. A week to answer | `feat/cs-week` | `../wilco-cs-week` | `main` after delivery 2 landed | `y` | `wilco_cs_week` |

3 and 4 may run side by side; each leaves the product whole. Delivery 2 holds the only migration: its number is the next free one when it lands (`0045` today; rename it and `test/migrate.e2e-spec.ts` if another landed first).

**Checks, the same shape in every task** (CLAUDE.md "Checks" and "The queue"; `<s>` the slot, `<db>` the database of the table, created as `scripts/land.sh` creates `wilco_test_ctl` and dropped when the delivery is done):

- Every change: `pnpm run format:check`, `node --test scripts/*.test.mjs`, `pnpm --filter @wilco/<api|web|contracts|e2e> run typecheck` and `… run lint` for the packages touched. After any change in `packages/contracts`: `pnpm --filter @wilco/contracts run build`.
- API unit: `python3 scripts/heavy.py --light --log /tmp/<s>-unit.log -- sh -c 'cd apps/api && pnpm exec vitest run src/<file>.spec.ts'`.
- API e2e: `python3 scripts/heavy.py --light --log /tmp/<s>-e2e.log -- sh -c 'cd apps/api && TEST_DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/<db> TEST_MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/<db> pnpm exec vitest run --config ./vitest.config.e2e.ts test/<file>.e2e-spec.ts'`.
- Web unit: `python3 scripts/heavy.py --light --log /tmp/<s>-web.log -- sh -c 'cd apps/web && pnpm exec ng test --watch=false --include src/app/<file>.spec.ts'`.
- CLI: `python3 scripts/heavy.py --light --log /tmp/<s>-cli.log -- sh -c 'cd packages/cli && pnpm exec vitest run src/<file>.spec.ts'`.
- A flow: `python3 scripts/heavy.py --log /tmp/<s>-flow.log -- env WILCO_E2E_SLOT=<s> WILCO_E2E_CHANNEL=chrome pnpm run e2e flows/<file>.spec.ts --project chromium chromium-shared`.
- A styleguide category: `python3 scripts/heavy.py --log /tmp/<s>-sg.log -- env WILCO_E2E_SLOT=<s> WILCO_E2E_CHANNEL=chrome pnpm run e2e styleguide/<category>/ --project styleguide`.
- A contract field that is required breaks the fixtures that build it: `IssueRequest` in `apps/web/src/app/styleguide/request-parts.ts`, `issues/request-line.spec.ts`, `issues/activity-section.spec.ts`, `issues/details-rail.spec.ts`; `QueueRow` in `issues/requests-page.spec.ts`; `PortalRequest` in `support/testing.ts`; `CodeRelease` in `code/testing.ts` and `packages/contracts/src/code.spec.ts`. The task that adds the field updates them, so typecheck stays green after every task.
- A new flow file is added to `e2e/flows/covers.json` under the source keys of the screens it passes, so `scripts/affected.mjs` picks it at landing. The new flows plan releases by hand and seed no GitHub connection, so they stay out of `chromium-shared`.
- Wait on a background run with `python3 scripts/heavy.py --await /tmp/<s>-<x>.log 540` until it prints DONE. Never a whole suite, never the whole styleguide.
- **A screen changed** ends with the `ui-check` skill at 1440, 1920 and 390, light and dark, axe in both, beside the prototype `.superpowers/prototypes/cs-loops/` option B (in the main checkout only; its pictures `shots/b-<step>-<who>-<width>-<theme>.png`, `who`: `lena` the portal, `mail`, `mq` Maja's queue, `mr` Maja's request page, `jan` the Move panel, `anna` the settings at step 1, the release page at 2 and 4, the Ship dialog at 3). Pictures go to `.superpowers/sdd/cs-loops/shots/`; say what was and was not looked at.

**Every delivery** (on top of its own constraints): data in tests, fixtures and pictures is invented (Dispatch DSP, Depot floor DPF; Anna K., Maja W., Jan S., Lena P. and Kasia W. at `example.com`-style addresses); every visible string `$localize`/`i18n`; product copy names people, never "she" or "her"; no counts that grow with data (customers are names); orange only on "Ship 1.1" and the portal's Send; no box in a box; motion only through the app's existing toast and dialog. Commits: subject at most 70 characters in the repo's style, each body paragraph one line, no co-author line. Each delivery that changes an earlier design's rule adds a dated line there pointing to this design.

---

## Delivery 1: The wait and follow-ups

Branch `feat/cs-wait` in `../wilco-cs-wait`, from `main`; e2e slot `u`; API test database `wilco_cs_wait`. No migration. After it Maja sees who waits since when and what follows what; answered questions leave the next release.

### Global Constraints

- The queue's waiting chip: "Waiting 1 h" beside the due time, only once the first reply is in (before it, "Reply due in …" says the same); without targets, as today (one "Waiting", never two). Its tip and accessible name: "Waiting 1 h, since Lena P.’s message at 07:50". The queue's order does not change.
- The request page's targets line gains the wait once the first reply is in: "Replied in 1 h 25 min, target 4 h · Waiting 1 h, since Lena P.’s message at 07:50 · Solve by Thu 24 Dec, 08:40".
- Follow-ups, one quiet line with the link glyph under the customer line: "Follows request 10, DSP-54 “Wrong depot on van WX 4420”, solved Tue 15 Dec." and "Followed by request 12, DSP-57 “Wrong depot is back on van WX 4420”." (several joined with "and"); a key and title only when the reader sees that project, else "request 12" alone. Not in Linked issues.
- The queue note under the title: "Follows DSP-54, solved Tue 15 Dec" ("Follows request 10" when the reader cannot see that project; ", solved …" only once the earlier one is solved).
- A Done issue that carries a `service_request` joins the by-Done fact set only when code names it: a `code_issue_link` to a pull request with `merged_at` set, or to a commit that is on its repository's default branch (`code_repository.default_branch`) or has reached an environment (`issue_environment`). A branch alone, or a commit on an unmerged branch, does not. Stored (planned) rows and `cutSet` are unchanged.
- Under the release page's Issues card, in a project with Customer Service on (`customerService` of the project), one quiet line: "A customer’s request joins a release only when code names it or someone plans it. The work that fixes it joins as before."

### Review Focus

1. A Done request whose only code is an unmerged feature branch, next to one with a merged pull request: the first stays out of the next release's list, its Ship and its draft notes; the second is in. Test in Task 1.2.
2. A request following one in a project the reader cannot read: no key and no title anywhere (page, queue, MCP). Tests in Tasks 1.1 and 1.3.
3. The oldest unanswered message was deleted, or its author left the company: the wait still shows, with the name of the message that now opens it, or without a name ("Waiting 1 h"). Test in Task 1.1.
4. A request without targets after the first reply: exactly one "Waiting …" on the row and on the page. Tests in Tasks 1.4 and 1.5.
5. Two follow-ups of one request: "Followed by request 12 and request 13", ordered by number. Test in Task 1.4.

### Task 1.1: The wait and follow-ups in the API

**Files:**
- Modify: `packages/contracts/src/requests.ts` (`issueRequestSchema`), `packages/contracts/src/service.ts` (`queueRowSchema`), `apps/api/src/service/request-reads.ts`, `apps/api/src/service/queue.service.ts`
- Test: `apps/api/test/request-queue.e2e-spec.ts`, `apps/api/test/request-marks.e2e-spec.ts`, `packages/contracts/src/*.spec.ts` only if a fixture breaks

**Interfaces:**
- Produces, in `issueRequestSchema`: `waitingBy: z.nullable(z.string())` (the name of the author of the oldest unanswered customer message; the requester when the waiting message is the request itself; null when neither can be read); `follows: z.nullable(z.object({ number: z.int(), key: z.nullable(z.string()), title: z.nullable(z.string()), solvedAt: z.nullable(at) }))` (key and title only for a reader of that project; `solvedAt` the earlier issue's `resolved_at` while it is done without a resolution; delivery 2 switches it to `told_at`); `followedBy: z.array(z.object({ number: z.int(), key: z.nullable(z.string()), title: z.nullable(z.string()) }))`, ordered by number, deleted issues left out.
- Produces, in `queueRowSchema`: `waitingSince: z.nullable(at)`, `waitingBy: z.nullable(z.string())`, `replied: z.boolean()` (first reply in), `note: z.nullable(z.discriminatedUnion('kind', [z.object({ kind: z.literal('follows'), number: z.int(), key: z.nullable(z.string()), solvedAt: z.nullable(at) })]))`. Delivery 2 adds the `wrote` and `fixed` kinds.
- Produces in `request-reads.ts`: `waitingByName(request: string): RawBuilder<string | null>`, the one SQL that names the waiting message's author over a `service_request` alias (customer comments, public, not deleted, whose `commented` event is at or after `waiting_since`, oldest first; else the requester when `waiting_since` is the request's `created_at`). The queue and `issueRequest` both use it.

- [ ] **Step 1: Write the failing e2e cases.** In `request-queue.e2e-spec.ts`: "says since when and whose message a request waits once the first reply is in, and notes the request it follows" — Lena raises, Piotr replies, Marek writes; the row has `replied: true`, `waitingSince` equal to the row's `waiting_since`, `waitingBy: 'Marek D.'`; a second request raised with `follows: 1` has `note: { kind: 'follows', number: 1, key: 'DSP-<n>', solvedAt: null }`, and `solvedAt` set once request 1 is Done. In `request-marks.e2e-spec.ts`, next to "names the request it follows…": "names the requests that follow it, and the earlier one's title, by key only to a reader of that project" — Jan (reads DSP, not DPF) gets `key: null, title: null` for a DPF follow-up; Anna gets both; `followedBy` lists two in number order. And "names the waiting message's author, and nobody once that message is deleted with no other waiting".
- [ ] **Step 2: Run both specs** (API e2e, `<db>` `wilco_cs_wait`). Expected: FAIL on the missing fields.
- [ ] **Step 3: Implement.** Contracts first (rebuild them). `issueRequest` selects `waitingByName('req')`, the earlier issue's title and `solvedAt`, and reads `followedBy` with one query on `service_request.follows_issue_id = issueId`, visibility through `visibleProjectIds` as `follows_visible` is today. `QueueService.read` selects `waiting_since`, `first_replied_at is not null as replied`, `waitingByName('r')` and the follows note (the earlier request's number, its key when `readableProject`'s reader sees its project, its `resolved_at` while done without a resolution).
- [ ] **Step 4: Run both specs.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): A request says who waits since when and what it follows`.

### Task 1.2: A request joins a release by code or by plan

**Files:**
- Modify: `apps/api/src/code/release-scope.ts` (`doneSet`), `docs/superpowers/specs/2026-12-02-wilco-code-and-releases-design.md` ("By Done"), `docs/superpowers/specs/2026-12-03-wilco-release-planning-design.md` ("Joining by fact stays computed until Ship or Cut")
- Test: `apps/api/test/releases.e2e-spec.ts`

**Interfaces:**
- Produces: `codeNamesIssue(issue: string): RawBuilder<boolean>` in `release-scope.ts`, the SQL of "code names it" over an issue alias (the rule in Global Constraints). `doneSet` adds `where not exists (service_request) or codeNamesIssue('i')`. `takingOf`, `factSetOf`, `scopeOf` and `issueEnvironmentsOf` read `doneSet`, so Ship, the release page, the draft notes and Details' Release row follow with no change of their own.

- [ ] **Step 1: Write the failing e2e case** in `releases.e2e-spec.ts`: "keeps a Done request out of the next release until a merged pull request or a commit on the default branch names it; a plan puts it in" — a by-Done project with a connection (`seedConnection`), a company and four requests (`seedCustomer`, `seedRequest` from `test/support/customers.ts`) all Done: one with no code, one whose branch only names it (`pushEvent` to `feature/…`), one named by a merged pull request (`pullRequestEvent`), one planned into `next`. Expect `GET /projects/:key/releases/next` to list the last two only, and Ship to write `cut` rows for the merged one and keep the planned one's row.
- [ ] **Step 2: Run it.** Expected: FAIL (all four listed).
- [ ] **Step 3: Implement** `codeNamesIssue` and the `doneSet` condition. Add the dated pointer line to each of the two designs ("2026-12-21: a Done customer's request joins only when code names it; see the solved-when-shipped design").
- [ ] **Step 4: Run** `releases.e2e-spec.ts` and `releases-races.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): A customer's request joins a release only by code or plan`.

### Task 1.3: get_issue's waiting and follow lines, and the CLI

**Files:**
- Modify: `packages/contracts/src/mcp.ts` (`mcpIssue.request`), `apps/api/src/mcp/tools.ts` (the `request` mapping near line 267), `apps/api/src/mcp/text.ts` (`requestLines`), `packages/cli/src/commands.ts` (`issue view`)
- Test: `apps/api/src/mcp/text.spec.ts`, `apps/api/test/mcp-requests.e2e-spec.ts`, `packages/cli/src/groups.spec.ts` ("what the commands print")

**Interfaces:**
- Consumes: Task 1.1's `IssueRequest` fields.
- Produces, in `mcpIssue.request`: `waitingBy`, `follows: z.nullable(z.object({ number, key: z.nullable(mcpKey) }))`, `followedBy: z.array(same)`, and `said: z.array(z.string())`, the request's own lines of the text (`requestLines` without the data warning and the locked line), for a client that prints only this part, as `note` is today. Later deliveries add lines to `said` by adding them to `requestLines`.

- [ ] **Step 1: Write the failing tests.** `text.spec.ts`, new case "says since whose message a request waits, and what it follows and what follows it": `requestLines` of a fixture issue gives, after the due line, "Waits for the team since Lena P.’s message of 2026-12-21 07:50 UTC." (only with `firstRepliedAt` set and `waitingSince` set), "Follows request 10 (DSP-54)." and "Followed by request 12 (DSP-57) and request 13." (no key for a hidden one). `mcp-requests.e2e-spec.ts`: "names the follow-ups both ways in get_issue, by key only to a reader of that project". `groups.spec.ts`: `issue view` of a request prints the `said` lines under the table.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the lines in `requestLines`, the structured fields and `said`, and `issue view`'s block (each `said` line wrapped to the width, after the table).
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(mcp): get_issue says who waits and the follow-ups both ways`.

### Task 1.4: The request page's wait and follow-ups

**Files:**
- Modify: `apps/web/src/app/issues/request-line.ts`, `apps/web/src/app/styleguide/request-parts.ts` (a follow-up and a waiting request)
- Test: `apps/web/src/app/issues/request-line.spec.ts`; styleguide `issue`; flow `flows/request-reply.spec.ts`

**Interfaces:**
- Consumes: Task 1.1's `waitingBy`, `follows`, `followedBy`.
- Produces: `followWords(request: IssueRequest, locale: string): { follows: string | null; followedBy: string | null }` (parts with keys rendered as links by the template), and `targetParts` gains the waiting part.

- [ ] **Step 1: Write the failing specs** in `request-line.spec.ts`: "adds the wait after the first reply, with whose message and when" (`targetParts` gives the three parts of the Global Constraints example, the middle one "Waiting 1 h, since Lena P.’s message at 07:50", tone null); "keeps one waiting part without targets"; "says the request it follows and those that follow it, a key a link only for a readable project" (two followers joined with "and"; a hidden one "request 13").
- [ ] **Step 2: Run the spec.** Expected: FAIL.
- [ ] **Step 3: Implement** in `targetParts` (a part after "Replied in …" when `firstRepliedAt`, `waitingSince` and the request is not finished; reuse `requestTimeWords` for the duration) and the follow line (the link glyph, `appLink` on readable keys to `/issues/<key>`).
- [ ] **Step 4: Run** the spec, styleguide `issue`, and the flow `request-reply.spec.ts`, after adding one check there that a follow-up shows "Follows request …". Expected: PASS.
- [ ] **Step 5: `ui-check`** the request page (pictures `b-1-mr-*`).
- [ ] **Step 6: Commit** `feat(web): The request page says the wait and its follow-ups`.

### Task 1.5: The queue's waiting chip and note, and the release page's line

**Files:**
- Modify: `apps/web/src/app/issues/requests-page.ts`, `apps/web/src/app/code/release-page.html`, `apps/web/src/app/code/release-page.ts`
- Test: `apps/web/src/app/issues/requests-page.spec.ts`, `apps/web/src/app/code/release-page.spec.ts`; flows `flows/customer-requests.spec.ts`, `flows/releases.spec.ts`

**Interfaces:**
- Consumes: Task 1.1's `QueueRow` fields; the project's `customerService` from `ProjectsStore`.

- [ ] **Step 1: Write the failing specs.** `requests-page.spec.ts`: "shows Waiting beside the due time once the first reply is in, with whose message in its name" (chip text "Waiting 1 h", accessible name and title "Waiting 1 h, since Lena P.’s message at 07:50"; no chip when `replied` is false or the clock is already a waiting one); "notes the request it follows under the title" ("Follows DSP-54, solved Tue 15 Dec", "Follows request 10"). `release-page.spec.ts`: "says under Issues how a customer's request joins, only with Customer Service on".
- [ ] **Step 2: Run both.** Expected: FAIL.
- [ ] **Step 3: Implement** the chip (the existing `app-request-time` look in plain tone) beside the due cell's time, the note as one quiet line in the title cell, and the release page line under `app-release-issues`. At 390 the note sits under the title, then the chips, as the row stacks today.
- [ ] **Step 4: Run** both specs and the flows `customer-requests.spec.ts` and `releases.spec.ts`, after adding to the first a check of the chip and the note. Expected: PASS.
- [ ] **Step 5: `ui-check`** the queue and a release page (pictures `b-1-mq-*`, `b-2-anna-*`).
- [ ] **Step 6: Commit** `feat(web): The queue says the wait and the request a row follows`.

---

## Delivery 2: Solved when the fix ships

Branch `feat/cs-shipped` in `../wilco-cs-shipped`, from `main` once delivery 1 landed; e2e slot `v`; API test database `wilco_cs_shipped`. After it Lena sees "Fixed, on its way" and gets one mail at the ship; Maja sees every held request in the queue.

### Global Constraints

- **Its fix**: the request R and every issue that blocks R through a live `blocks` link (`issue_link.kind = 'blocks'`, `removed_at` null, `to_issue_id` R; the blocker is `from_issue_id`), deleted issues left out; blockers may be in other projects; R's project's setting decides.
- An issue of its fix is **out** once a shipped release holds it, or (its project by environments) once it reached the last environment. Else **on its way** when a release not shipped holds it (a stored row in a planned or open release, or it is in its project's next release by fact, `factSetOf`), or (by environments) it reached an environment other than the last. Else it **holds nothing**.
- **Told for its current Done**: `told_at is not null and told_at >= resolved_at`. **Held**: in the done category, no resolution, project setting `ships`, not told for its current Done, and an issue of its fix on its way.
- **The customer waits on a done request** (settled 1): `waiting_since` set and a public customer comment whose `commented` event is newer than `resolved_at`. `portalState`, the queue SQL and `openRequest` use this one condition. A message after Done whose request already had an older `waiting_since` starts the wait at the new message.
- `portalState`: not done → `team_replied` / `with_team` as today; done and the customer waits → `with_team`; else `closed` with a resolution; `solved` when told for its current Done; else `fixed`.
- Telling happens in three places only: entering done (both sites), a ship (both kinds, in its transaction, with the release), and the minute pass (a hold that ended without a ship, told once it lasted 10 minutes, `hold_ended_at`). A held request moved to a won't-do status is told at once, as closed (settled 3). The stamp is written for a request that is not live; no mail then. An archived project tells nobody.
- A release or blocker the reader cannot read is never named, by key, version or project: the hidden part reads "work in another project" (settled 4). The portal never names a release, a target, an environment or an issue of the fix.
- Copy, verbatim:
  - Setting section "Tell the customer it is solved", after Response targets, lead "A request is solved for the team when it is Done. The customer hears it when the fix reaches them."; radio **When its fix ships** (default): "While the request or an issue that blocks it is in a release not shipped yet, the portal says “Fixed, on its way”. The email goes when that release ships. With nothing in a release, at Done."; radio **When it is Done**: "The email goes when the request is Done, whatever its fix."; help "Choose “When it is Done” if Dispatch does not ship releases in wilco: with “When its fix ships”, a release nobody ships keeps its customers waiting."; while the draft is Done and the stored value ships: "Requests fixed and not out yet hear it is solved within 10 minutes of saving."
  - Portal: pill "Fixed, on its way" (glyph the prototype's `pGlyph('fixed')` in `app.js`: a ring and its tick in `--st-done`); above the reply box "The team fixed it on Tue 22 Dec. It reaches you with the next update. We email you then." (day `fixedAt`); the 409 `request_solved` message "This request is finished. Raise a new request."
  - Mail when a ship told it: "Your request 14, “Route export leaves out the last stop”, is solved. The fix is in today’s update."
  - Team words: "Fixed, not out yet" (`requestStateWords`). Queue group "Fixed, not out yet", lead "Done, with a fix not shipped yet. The customer hears it is solved when the fix ships.", last column "Goes out": "Goes out with 1.1, Thu 24 Dec", "Goes out with 1.1", "Goes out with 1.1 and 1.2", "Goes out with Depot floor 2.0", "Its fix is on dev". Notes: "Wrote while its fix is on its way: “…”", "Wrote after it was solved: “…”", "Wrote after it was closed: “…”", "Fixed by DSP-55, Done Tue" ("Done Tue" when nothing blocks it). Foot "A message after “solved” brings a request back here for a week after it was solved. Solved requests leave this list. The issue list’s From customers finds them." (its first sentence lands with delivery 4; here the foot keeps today's words.)
  - Hear line (mail glyph): "Lena P. hears it is solved when its fix ships. DSP-55 is in 1.1, target Thu 24 Dec."; "Lena P. hears it is solved when it is Done."; "Lena P. hears it is solved when 1.1 ships, Thu 24 Dec. Until then the portal says “Fixed, on its way”."; "Lena P. heard it is solved Thu 16:00, when 1.1 shipped."; "Lena P. heard it is solved Tue 14:40."; hidden "Lena P. hears when work in another project ships."; nobody to mail "No one at Northwind gets the email." Names are `emailed`, joined by `namesWords`.
  - Move panel (mail glyph, above the note): "Lena P. hears request 14 is solved when 1.1 ships, the release with its fix DSP-55 (target Thu 24 Dec). Until then the portal says “Fixed, on its way”." with the link "Dispatch’s setting" (`/projects/<key>/settings/service`); "Lena P. gets an email now that request 14 is solved."; to a won't-do status "… that request 14 is closed.".
  - Activity: "Anna K. shipped 1.1. Lena P. got the email that it is solved." (a `request_told` row with its release), "Lena P. got the email that it is solved." without one, "… that it is closed." for a closed one, "Nobody got the email that it is solved." with nobody to mail.
  - MCP: `requestLines` first line "Fixed, not out yet: Lena P. hears it is solved when 1.1 ships." or "Solved: Lena P. was told 2026-12-24 15:00 UTC, with 1.1."; `transition_issue` adds "Lena P. hears request 14 is solved when 1.1 ships." or "Lena P. gets an email that request 14 is solved."; history "Lena P. got the email that it is solved, when 1.1 shipped" (the entry's actor prints before it).

### Review Focus

1. An Undo of a reopen, or a restore, brings back the earlier `resolved_at`: no second mail, state Solved again. Test in Task 2.3.
2. A held request moved from Done to a won't-do status: the "closed" mail goes with that move (both hooks fire today only when entering done from outside it). Test in Task 2.3.
3. A slip: a take-out undone, a link put back or a blocker restored within 10 minutes tells nobody; past 10 minutes the pass tells once. Test in Task 2.3.
4. A customer writes while held, then the ship tells: the request stays under "Waiting for the team" with its quote, and the portal reads "With the team"; it never vanishes until someone answers. Test in Task 2.4.
5. A blocker in a project the reader cannot read: the queue, the hear line, the Move panel, `IssueRequest.fix` and `get_issue` say "work in another project" and no key or release name; the portal names nothing. Tests in Tasks 2.4 and 2.5.

### Task 2.1: The data

**Files:**
- Create: `apps/api/src/db/migrations/0045_request_told.ts`, `apps/api/test/request-told-schema.e2e-spec.ts`
- Modify: `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/db.types.ts` (regenerate with `pnpm --filter @wilco/api run db:types` against a migrated test database), `apps/api/test/migrate.e2e-spec.ts` (the last name and both lists), `packages/contracts/src/requests.ts`, `packages/contracts/src/service.ts`, `packages/contracts/src/portal.ts`, `packages/contracts/src/issues.ts` (`historyChangeSchema`), `apps/api/src/service/project-service.service.ts` (`update`, `answer`)
- Test: `apps/api/test/customer-service-settings.e2e-spec.ts`

**Interfaces:**
- Produces, in SQL: `project_service.solved_when text not null default 'ships' check (solved_when in ('ships', 'done'))`; `service_request.told_at timestamptz`, `told_release_id uuid references code_release(id)`, `hold_ended_at timestamptz`; `issue_event_kind_check` plus `request_told` and `request_settled`; column grants for the app role on the new columns as 0040 writes them (`update (solved_when)` on `project_service`; `update (told_at, told_release_id, hold_ended_at)` on `service_request`). Backfill: `told_at = issue.resolved_at` for every request whose issue is in the done category.
- Produces, in contracts: `solvedWhenSchema = z.enum(['ships', 'done'])`; `portalStateSchema` gains `'fixed'`; `fixReleaseSchema = z.union([z.object({ name: z.string(), target: z.nullable(isoDate), project: z.nullable(z.string()) }), z.object({ hidden: z.literal(true) })])` (`project`: the other project's name, null in R's own); `issueRequestSchema` gains `done: z.boolean()`, `toldAt: z.nullable(at)`, `toldWith: z.nullable(fixReleaseSchema)`, `solvedWhen: solvedWhenSchema`, `fix: z.array(z.union([z.object({ key: z.string(), self: z.boolean(), release: z.nullable(fixReleaseSchema), environment: z.nullable(z.string()) }), z.object({ hidden: z.literal(true) })]))` (its on-its-way issues as if R were Done); `queueRowSchema` gains `done: z.boolean()`, `goesOut: z.nullable(z.object({ releases: z.array(fixReleaseSchema), environment: z.nullable(z.string()) }))`, and `note` gains `{ kind: 'wrote', after: z.enum(['fixed', 'solved', 'closed']), text: z.string() }` and `{ kind: 'fixed', by: z.array(z.string()), hidden: z.boolean(), doneAt: at }`; `queueSchema` gains `fixed: z.array(queueRowSchema)`; `projectServiceSchema.solvedWhen` and `updateProjectServiceSchema.solvedWhen: z.optional(solvedWhenSchema)`; `portalRequestSchema` gains `fixedAt: z.nullable(at)` and `closed: z.boolean()` (a resolution, so the foot says Solved or Closed whatever the state word); `historyChangeSchema.kind` gains `'request_told'` and `'request_settled'`, and `told: z.optional(z.object({ release: z.nullable(z.string()), people: z.array(z.string()), closed: z.boolean() }))`.
- Produces: `ProjectServiceService.update` writes `solvedWhen` as one more field of the same `customer_service_changed` entry; `answer` reads it (`ships` without a row).

- [ ] **Step 1: Write the failing schema spec** `request-told-schema.e2e-spec.ts`, on the pattern of `epics-schema.e2e-spec.ts` (migrate to the migration before this one, seed with the owner role, migrate to the latest): "stamps every done request told at its Done, leaves open ones untold, and gives every project When its fix ships" (one done request: `told_at = resolved_at`, `told_release_id` null; one open: `told_at` null; `project_service.solved_when = 'ships'`), and "refuses a solved_when other than ships or done". In `customer-service-settings.e2e-spec.ts`: "reads When its fix ships by default and saves When it is Done as one change" (a Member is refused, as for the targets).
- [ ] **Step 2: Run both.** Expected: FAIL.
- [ ] **Step 3: Implement** the migration, register it, regenerate `db.types.ts`, update `migrate.e2e-spec.ts`, write the contracts and rebuild them. Fill the new contract fields with their empty values where the API builds these answers today (`state` keeps today's rule until Task 2.4), so typecheck passes.
- [ ] **Step 4: Run** `request-told-schema.e2e-spec.ts`, `customer-service-settings.e2e-spec.ts` and `migrate.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): Requests keep when their customer was told`.

### Task 2.2: The fix rule

**Files:**
- Modify: `apps/api/src/code/release-scope.ts`
- Test: `apps/api/src/code/release-scope.spec.ts`

**Interfaces:**
- Produces: `type FixFact = { stored: { shipped: boolean } | null; inNextByFact: boolean; environment: 'none' | 'before_last' | 'last' }`; `fixStateOf(fact: FixFact): 'on_its_way' | 'out' | 'nothing'` (out: a shipped stored row or the last environment; on its way: an unshipped stored row, the next release by fact, or an environment before the last; else nothing).
- Produces: `type FixIssue = { requestId: string; issueId: string; projectId: string; key: string; self: boolean; done: boolean; state: 'on_its_way' | 'out' | 'nothing'; release: { id: string; name: string; target: string | null; projectId: string; projectName: string } | null; environment: string | null }`; `fixOf(db: Kysely<DB>, requestIds: readonly string[], asIfDone?: boolean): Promise<Map<string, FixIssue[]>>` (`asIfDone`: R counts as Done for its project's by-Done fact set, the Move panel's and `IssueRequest.fix`'s question; `environment`: the furthest one reached, by environments, while only an environment holds it).
- Produces: `requestsFixedBy(db: Kysely<DB>, issueIds: readonly string[]): Promise<string[]>`, the request issue ids R with R in `issueIds` or a live `blocks` link from one of them to R, not deleted.

- [ ] **Step 1: Write the failing unit cases** in `release-scope.spec.ts`, `describe('a request’s fix')`: "is out once a shipped release holds it, or the last environment has it"; "is on its way in a planned or open release, in the next release by fact, or on an environment before the last"; "holds nothing in no release and on no environment, or taken out" (`fixStateOf` over each `FixFact`).
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** `fixStateOf`, then `fixOf` (the candidates; per project its mode with `modeOfProject` and its next release; stored rows with their release's `shipped_at`; by-Done fact membership through `doneSet` restricted to the ids, R through `joinsByFact` plus `codeNamesIssue` when `asIfDone`; by environments `issue_environment` against the project's last environment) and `requestsFixedBy`. `fixOf` is the one place the rule lives: every later read and the telling call it.
- [ ] **Step 4: Run it.** Expected: PASS. `fixOf` is proven end to end in Task 2.3.
- [ ] **Step 5: Commit** `feat(api): One rule says when a request's fix is out`.

### Task 2.3: Telling

**Files:**
- Modify: `apps/api/src/service/request-hooks.ts`, `apps/api/src/issues/transition-step.ts:147`, `apps/api/src/issues/issue.service.ts:734` and `changeEntries` (near line 1670), `apps/api/src/issues/request-events.ts`, `apps/api/src/code/releases.service.ts` (`ship`), `apps/api/src/code/arrivals.ts` (`ship`), `apps/api/src/service/late-watch.ts`, `apps/api/src/mail/mail-texts.ts` (`solvedMail`); the `request_late` exclusions that read "last change" (`service/queue.service.ts` `last_at`, `issues/board-cards.ts` three places, `issues/board.service.ts:233`, `projects/project.service.ts:406`) leave out `request_told` and `request_settled` too; history (`issue.service.ts:1403`) and the activity stream (`issue.service.ts:2012`) show them. `docs/superpowers/specs/2026-12-16-wilco-customer-service-design.md` ("Email" › "Who gets them", "The state in words"): dated pointer lines.
- Create: `apps/api/test/requests-told.e2e-spec.ts`
- Test: `apps/api/src/mail/mail-texts.spec.ts`, `apps/api/test/request-replies.e2e-spec.ts` (must still pass unchanged)

**Interfaces:**
- Consumes: `fixOf`, `requestsFixedBy` (Task 2.2).
- Produces: `type Told = { issueId: string; number: number; company: string; people: string[]; closed: boolean }`; `tellRequests(trx: Kysely<DB>, issueIds: readonly string[], release: { id: string; name: string } | null, by: Caller | null): Promise<Told[]>`: locks the `service_request` rows `for no key update`; for each in the done category, not deleted, not told for its current Done, in a project not archived: tells when it is closed, its project says `done` (no `project_service` row reads `ships`), or no issue of its fix is on its way; telling sets `told_at = now()`, `told_release_id`, `hold_ended_at = null`, writes the history row and, while live (`requestLive`'s rule) and `mailSite.ready`, queues the mail to `emailedAbout`'s people. It does not start from `liveRequests`, whose joins drop the requests that must still be stamped.
- Produces: `writeToldEvent(trx, { issueId: string; projectId: string; release: { id: string; name: string } | null; people: string[]; closed: boolean; by: Caller | null })` in `issues/request-events.ts` (kind `request_told`, `new_value` the release id, `new_display` its name, `meta { people, closed }`, `actorColumns(by)` or `systemColumns`).
- Produces: `changeEntries` fills `HistoryChange.told` on a `request_told` row: `people` and `closed` from `meta`, `release` the row's `new_display` only when the reader may read that release's project (the release id is `new_value`), else null (settled 4).
- Produces: `LateWatch.holds(now: Date = new Date()): Promise<number>`, the second pass, run after `run()` each minute: rows claimed `for no key update skip locked`; a request that would be told stamps `hold_ended_at = coalesce(hold_ended_at, now)` and is told by `tellRequests` once `hold_ended_at <= now - 10 min`; one whose fix is on its way again gets `hold_ended_at = null`. Answers how many it told.
- Produces: `solvedMail({ …, update: boolean })` adds "The fix is in today’s update." when `update`.
- Call sites: `afterEnteredDone` keeps its solve counting for live requests and ends with `tellRequests(trx, issueIds, null, null)` for all of them; `transition-step.ts:147` and `issue.service.ts:734` call `tellRequests(trx, ids, null, null)` for a move between two done statuses (settled 3); `ReleasesService.ship()` by Done, after step 3, `tellRequests(trx, await requestsFixedBy(trx, taking), { id, name: next.name }, access.caller)`; `arrivals.ts` `ship()`, after `shipped_at`, the same with the release's stored issue ids and `by` null.

- [ ] **Step 1: Write the failing tests.** `mail-texts.spec.ts`: "words a solve that came with an update". `requests-told.e2e-spec.ts` (on `startDesk`; a blocker issue linked `blocks` to the request and planned into `next`; the release named `rc-north` so no other string contains it), each its own `it`:
  - "holds a request Done while its blocker waits in the next release, and mails once at the ship, with the release": no `solved` mail at Done, `told_at` null; Ship: one mail per recipient with "The fix is in today’s update.", `told_release_id` the release's id, one `request_told` row naming it with Anna as actor.
  - "tells at the second of two ships when its fix is in two releases".
  - "tells at Done when nothing holds it, and with the setting When it is Done".
  - "tells a held request moved to a won’t-do status at once, as closed".
  - "tells by the pass 10 minutes after a take-out, an unlink, a deleted blocker and the setting switched to Done, and never when the take-out is undone within them" (`watch.holds(new Date(Date.now() + 11 * 60_000))`, after a first `holds()` at now).
  - "tells nobody in an archived project until it is unarchived".
  - "sends nothing again on an Undo of a reopen or a restore".
  - "stamps a request told without a mail while its company has no access".
  - "names the release in a request_told history row only to a reader of its project" (a DPF blocker shipped with DPF's release: Jan's history of the DSP request has `told.release` null, Anna's the name).
  - "holds by environments until production has the fix, and tells when the release ships there" (the push pattern of `releases.e2e-spec.ts`'s environment cases).
- [ ] **Step 2: Run both.** Expected: FAIL.
- [ ] **Step 3: Implement** in the order of Interfaces, then add the dated pointer lines to the CS design.
- [ ] **Step 4: Run** `requests-told.e2e-spec.ts`, `request-replies.e2e-spec.ts`, `request-late.e2e-spec.ts`, `releases.e2e-spec.ts`, `releases-races.e2e-spec.ts`, `issues-transition.e2e-spec.ts`, `mail-texts.spec.ts`, `src/issues/write-path.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): A request is told solved when its fix ships`.

### Task 2.4: The reads and the setting

**Files:**
- Modify: `apps/api/src/service/request-clock.ts` (`portalState`), `apps/api/src/service/request-reads.ts` (`markOf`, `MarkColumns`, `issueRequest`), `apps/api/src/issues/list-rows.ts`, `apps/api/src/service/portal-mappers.ts`, `apps/api/src/service/portal.service.ts` (`liveRequest`, `openRequest`, `requests`), `apps/api/src/service/queue.service.ts`, `apps/api/src/service/request-hooks.ts` (`afterCustomerMessage`)
- Test: `apps/api/src/service/request-clock.spec.ts`, `apps/api/test/requests-told.e2e-spec.ts`, `apps/api/test/request-queue.e2e-spec.ts`, `apps/api/test/portal-read.e2e-spec.ts`, `apps/api/test/portal-write.e2e-spec.ts`

**Interfaces:**
- Consumes: `fixOf` (Task 2.2), the contracts (Task 2.1).
- Produces: `portalState(r: { category: StatusCategory; resolution: string | null; waitingSince: Date | null; told: boolean; wroteAfterDone: boolean }): PortalState`; in `request-reads.ts` `requestTold(req = 'req', issue = 'issue'): RawBuilder<boolean>` and `wroteAfterDone(req = 'req', issue = 'issue'): RawBuilder<boolean>`, the two SQL conditions of Global Constraints; `MarkColumns` gains `req_told` and `req_wrote_after_done`.
- Produces: `toPortalRequest` answers `fixedAt` (`resolved_at` while done, without a resolution and not told, whatever the state word), `finishedAt` (`told_at` while told for its current Done, else null) and `closed`. `openRequest` lets a reply or a file through while the issue is not done or not told for its current Done; otherwise 409 `request_solved` "This request is finished. Raise a new request."
- Produces: `afterCustomerMessage` sets `waiting_since` to now when it is null or older than the issue's `resolved_at`, else keeps it.
- Produces: the queue's three groups: `waiting` (open requests waiting, and done requests whose customer waits, `done: true`, with the `wrote` note: `after` `fixed` when the newest customer message is not after `told_at`, else `solved` or `closed`; `text` that message's plain text through `markdownText`, cut at a whole word to at most 80 characters with "…"), `fixed` (held requests not waiting, oldest Done first, `note` `fixed`, `goesOut`), `replied` (as today). Note precedence: `wrote`, then `follows`, then `fixed`. `follows.solvedAt` becomes the earlier request's `told_at` while it is told for its current Done and has no resolution.
- Produces: `issueRequest` fills `done`, `toldAt`, `toldWith`, `solvedWhen` and `fix` (`fixOf(…, true)`, hidden parts as `{ hidden: true }`, `visibleProjectIds` deciding).

- [ ] **Step 1: Write the failing tests.** `request-clock.spec.ts`: "says fixed while done and not told, solved once told, closed with a resolution, and with the team while a message after Done waits". `requests-told.e2e-spec.ts`: "answers the portal with no release name, target, environment or key of its fix" (`JSON.stringify` of the request and the list contains no `rc-north`, no blocker key, no environment name; `state: 'fixed'`, `fixedAt` set, `finishedAt` null; after Ship `solved` and `finishedAt` the tell's time); "lets the customer write while held, keeps the request in Waiting for the team through the ship, and refuses after the tell" (the reply is 201 while held; the queue row has `note.kind 'wrote'`, `after 'fixed'`; after Ship the portal says `with_team` and the row stays; a second reply is 409 `request_solved` with the new message); "lists a held request under Fixed, not out yet with what holds it, naming only what the reader sees" (Jan sees `goesOut.releases [{ hidden: true }]` for a DPF blocker's release, Anna sees its name and `project: 'Depot floor'`). `portal-read.e2e-spec.ts` "says solved and closed in words, and since when" and `portal-write.e2e-spec.ts` "refuses a reply on a solved request…" keep passing with the new message.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** in the order of Interfaces. The queue reads its three groups in one SQL with `fixOf` over the candidates of `fixed` (done, untold, no resolution, setting `ships`, not waiting), keeping only those on their way.
- [ ] **Step 4: Run** the specs of Step 1 and `request-marks.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): Every read says fixed, held and who waits after Done`.

### Task 2.5: MCP and the CLI

**Files:**
- Modify: `packages/contracts/src/mcp.ts` (`mcpIssue.request` gains `state`, `toldAt`, `toldWith: z.nullable(z.string())`; `writeIssueOutput` gains `hears: z.optional(z.string())`), `apps/api/src/mcp/text.ts` (`requestLines`, `changeWords`), `apps/api/src/mcp/tools.ts` (`get_issue`'s mapping, `transition_issue`), `packages/cli/src/commands.ts` (`issue move`)
- Test: `apps/api/src/mcp/text.spec.ts`, `apps/api/test/mcp-requests.e2e-spec.ts`, `packages/cli/src/commands.spec.ts` ("move")

**Interfaces:**
- Consumes: Task 2.4's `IssueRequest`.
- Produces: `hearSentence(request: IssueRequest, key: string): string | null` in `mcp/text.ts`, `transition_issue`'s added sentence and `hears` (null on a team issue or a move not into done); `toldWith` in `mcpIssue` is the release name, null when hidden or told at Done.

- [ ] **Step 1: Write the failing tests.** `text.spec.ts`: "says a held request first, and a solved one with when and its release" (the two `requestLines` first lines of Global Constraints; the hidden release "Fixed, not out yet: Lena P. hears when work in another project ships."); "words a request_told change" (`changeWords`). `mcp-requests.e2e-spec.ts`: "says who hears when a move puts a request in done, and never names a release the token cannot read". `commands.spec.ts` › move: `issue move` prints `hears` after "Moved …".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(mcp): Assistants see fixed and told, and who hears at a move`.

### Task 2.6: The portal says "Fixed, on its way"

**Files:**
- Modify: `apps/web/src/app/support/state-words.ts` (`stateWords`, the glyph), `apps/web/src/app/support/request-page.ts`, `apps/web/src/app/styleguide/support-parts.ts`
- Test: `apps/web/src/app/support/request-pages.spec.ts`, `apps/web/src/app/support/dashboard-page.spec.ts`; styleguide `support`; flow `flows/support-portal.spec.ts`

**Interfaces:**
- Consumes: `PortalRequest.fixedAt`, `finishedAt`, `closed`, `state: 'fixed'`.
- Produces: the page's foot reads the stamps, not the state word: the reply box while `finishedAt` is null, the fixed sentence above it while `fixedAt` is set (also while the pill reads "With the team"); today's finished foot once `finishedAt` is set, its words Solved or Closed from `closed`. `finished()` stays the dashboard's Open filter (fixed is Open).

- [ ] **Step 1: Write the failing specs.** `request-pages.spec.ts`: "a held request reads Fixed, on its way, with the fixed sentence above the reply box"; "keeps the fixed sentence while the customer's message waits, the pill With the team"; "a request written on while held and then shipped says Solved, not Closed, under the pill With the team". `dashboard-page.spec.ts`: "lists a fixed request under Open".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**; the glyph's `fixed` case in the state's own colour, never orange; add the state to the support styleguide's row of states.
- [ ] **Step 4: Run** both specs, styleguide `support`, and the flow `support-portal.spec.ts`. Expected: PASS.
- [ ] **Step 5: `ui-check`** the portal request page and dashboard (pictures `b-2-lena-*`, `b-3-lena-*`).
- [ ] **Step 6: Commit** `feat(web): The portal says a fix is on its way`.

### Task 2.7: The setting and the team's words

**Files:**
- Modify: `apps/web/src/app/settings/service-section.ts`, `apps/web/src/app/ui/format/request-time.ts` (`requestStateWords` gets its own `fixed` and `closed` cases), `apps/web/src/app/styleguide/service-settings-parts.ts`, `apps/web/src/app/styleguide/request-atoms.ts`
- Test: `apps/web/src/app/settings/service-section.spec.ts`, `apps/web/src/app/ui/format/request-time.spec.ts`; styleguide `settings`, `foundations`; flow `flows/customer-service-settings.spec.ts`

- [ ] **Step 1: Write the failing specs.** `service-section.spec.ts`: "offers Tell the customer it is solved after Response targets, one radio group, saved in the same PATCH" (body `{ version, solvedWhen: 'done' }`); "says the 10 minutes line only while the draft is When it is Done and the stored value is When its fix ships"; "a Member reads the choice, disabled". `request-time.spec.ts`: "says Fixed, not out yet".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the section `cs-solved` (`aria-labelledby`, the radio directive `input[type=radio][appRadio]` in two labelled rows, arrows move), its draft in `changes()` and `save()`.
- [ ] **Step 4: Run** both specs, styleguide `settings` and `foundations`, and the flow `customer-service-settings.spec.ts` after adding a step that switches the setting and sees the 10-minutes line. Expected: PASS.
- [ ] **Step 5: `ui-check`** Customer Service settings, the right stack at 1440 and 1920 (pictures `b-1-anna-*`).
- [ ] **Step 6: Commit** `feat(web): A project chooses when the customer hears solved`.

### Task 2.8: The queue, the request page, the Move panel and Activity

**Files:**
- Modify: `apps/web/src/app/issues/requests-page.ts`, `apps/web/src/app/issues/request-line.ts` (`targetParts` reads `request.done` instead of the state word, and shows the wait on a done request whose customer waits, state `with_team`; the hear line), `apps/web/src/app/issues/move-panel.ts`, `apps/web/src/app/issues/move-panel.html`, `apps/web/src/app/issues/issue-work.ts`, `apps/web/src/app/issues/issue-work.html`, `apps/web/src/app/issues/activity-list.html`, `apps/web/src/app/styleguide/request-parts.ts`, `apps/web/src/app/styleguide/issue-parts.ts`; `docs/guide/issues/answer-a-customer.md`, `docs/guide/admin/run-customer-service.md`
- Create: `e2e/flows/solved-when-shipped.spec.ts`
- Test: `apps/web/src/app/issues/requests-page.spec.ts`, `request-line.spec.ts`, `move-panel.spec.ts`, `activity-list.spec.ts`; styleguide `issue`; flows `flows/solved-when-shipped.spec.ts`, `flows/customer-requests.spec.ts`, `flows/request-reply.spec.ts`

**Interfaces:**
- Consumes: `Queue.fixed`, `QueueRow.note`, `goesOut`, `done`; `IssueRequest.done`, `toldAt`, `toldWith`, `solvedWhen`, `fix`, `emailed`; `HistoryChange.told`.
- Produces: `hearWords(request: IssueRequest, now: Date, locale: string): string | null` in `request-line.ts` (null on a request that is not live); `moveHearWords(request: IssueRequest, closed: boolean): string | null`; `MovePanel` input `hear = input<{ text: string; setting: { label: string; link: readonly string[] } | null } | null>(null)`, drawn with the mail glyph above the note; `setting` is "Dispatch’s setting" and `['/projects', key, 'settings', 'service']` on the held sentence only.

- [ ] **Step 1: Write the failing specs.** `requests-page.spec.ts`: "draws Fixed, not out yet between the two groups, absent when empty, with Goes out" (each `goesOut` wording of Global Constraints; a hidden release "Goes out with work in another project"); "notes a row by the first that applies: wrote, follows, fixed"; "a done waiting row shows Waiting <time> in its due cell from `waitingSince`, never Replied <date>, first reply or not". `request-line.spec.ts`: "says when the customer hears, by the setting and the stamps" (each hear sentence); "keeps the solve target from reading late on a fixed request" (`done: true`, state `fixed`: no "Solve … late"); "on a done request whose customer waits, says Solved in 3 days, target 5 days · Waiting 1 h, since Lena P.’s message at 08:15". `move-panel.spec.ts`: "says who hears and when above the note, with the setting's link". `activity-list.spec.ts`: "says a request_told row with and without its release, and with nobody to mail".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**; `issue-work` passes `moveHearWords(request, target.resolutions.length > 0)` to each `app-move-panel` on a request.
- [ ] **Step 4: Write the flow** `solved-when-shipped.spec.ts` with `stampNow()` names, at 1440 and 390, light and dark: Lena raises a request; Jan links a blocker planned into the next release, sees the Move panel's line and moves the request to Done; the portal says "Fixed, on its way"; the queue lists it under "Fixed, not out yet"; Anna ships; the portal says Solved and Activity "… got the email that it is solved.". Use the existing helpers (`e2e/customer-service.ts`, `e2e/customers.ts`, `e2e/stamp.ts`).
- [ ] **Step 5: Run** the specs, styleguide `issue`, and the three flows. Expected: PASS.
- [ ] **Step 6: Update the guide** pages named in Files (held, the setting, the queue group); their pictures wait for the docs pass.
- [ ] **Step 7: `ui-check`** the queue, the request page and the Move panel (pictures `b-2-mq-*`, `b-2-mr-*`, `b-2-jan-*`, `b-3-mr-*`).
- [ ] **Step 8: Commit** `feat(web): The team sees held requests and who hears when`.

---

## Delivery 3: The release knows its customers

Branch `feat/cs-release` in `../wilco-cs-release`, from `main` once delivery 2 landed; e2e slot `x`; API test database `wilco_cs_release`. After it Anna sees who waits for 1.1 and who Ship tells.

### Global Constraints

- "Customers waiting for it", between Description and Issues, on a planned or open release, absent when empty. Lead: "Requests whose fix is in 1.1. Each customer hears it is solved when 1.1 ships." (by environments "… when 1.1 reaches production"). One card of rows in the release rows' look: the company mark, the request's key, its title (a link), under it "Request 14 · fixed by DSP-55" ("Request 14" when the request itself is in it); at the right one of "Lena P. hears it is solved at the ship", "Also waits for 1.2", "Its fix is in progress", "Its fix is Done; the request is not Done yet", "Lena P. hears it when DSP-42 is Done" (its project says When it is Done), "No one at Northwind gets the email". The rows: requests not told yet whose fix has an issue in this release.
- "Customers it reached" on a shipped release: lead "Requests whose fix went out with 1.1.", the requests told with it (`told_release_id`), "Lena P. heard it is solved Thu 16:00".
- A request in a project the reader cannot read is never listed; when any is left out the card's last line says "Customers of requests you cannot see wait for it too." ("… it reached customers of requests you cannot see too.").
- The Ship dialog (by Done; also from the command menu's "Ship 1.1…"), after its unfinished part: "They hear their request is solved", rows of the requests whose hold this ship ends (company mark, key, the people who get the mail, "Request 14, Route export leaves out the last stop"), then "One email each, with a link to their request."; "Customers whose fix is also in a later release hear it when that one ships." when one waits for another release; "Customers of requests you cannot see hear it too." when any is hidden. Absent when nobody hears. Cancel keeps first focus; Ship stays in ink. The Cut dialog does not change.
- Details' Release row on a request in no release: "None · its fix, DSP-55, is in 1.1" (hidden: "None · its fix is in work in another project").
- MCP: `get_release` adds "Customers waiting for it:" (or "Customers it reached:") and one line per request "DSP-42, request 14 of Northwind Logistics: Lena P. hears it is solved at the ship.", then the hidden line; `ship_release`'s description says shipping emails the customers whose fix it holds, and its answer adds "Told that their request is solved: Lena P. (request 14 of Northwind Logistics, DSP-42)."
- Names, never counts. Rows stack at 390 (mark and key, title, facts, then the right-hand words).

### Review Focus

1. A fix in 1.1 and 1.2: 1.1 says "Also waits for 1.2", its Ship dialog does not list the request, and 1.2's ship tells it. Test in Task 3.1.
2. A DPF release holding a blocker of a DSP request: DPF's page lists the DSP request for a reader of both, and only the hidden line for a reader of DPF alone. Test in Task 3.1.
3. A shipped release keeps "Customers it reached" after a request reopened and was told again with another release (`told_release_id` moved): it is no longer listed under the first. Test in Task 3.1.
4. A request whose people all left the company: "No one at Northwind gets the email", and the Ship dialog lists it with nobody named. Test in Task 3.3.
5. The Ship dialog with only hidden customers: the hidden line alone under its heading, no empty rows. Test in Task 3.3.

### Task 3.1: The release's customers in the API

**Files:**
- Modify: `packages/contracts/src/code.ts` (`codeReleaseSchema`), `apps/api/src/code/releases.service.ts` (`releaseOf`, `ship`), fixtures that build a `CodeRelease` (`packages/contracts/src/code.spec.ts`, `apps/web/src/app/code/testing.ts`)
- Test: `apps/api/test/release-customers.e2e-spec.ts` (create), `apps/api/test/releases-leaks.e2e-spec.ts`

**Interfaces:**
- Consumes: `fixOf`, `requestsFixedBy` (delivery 2), `Told` from `tellRequests`.
- Produces: `codeReleaseCustomerSchema = z.strictObject({ key: issueKey, title: z.string(), number: z.int(), company: z.strictObject({ name: z.string(), mark: z.string() }), people: z.array(z.string()), fixedBy: z.array(issueKey), self: z.boolean(), hears: z.enum(['ship', 'later', 'fix_open', 'request_open', 'at_done', 'nobody', 'told']), later: z.nullable(z.string()), toldAt: z.nullable(dbDateTime) })`; `codeReleaseSchema` gains `customers: z.array(codeReleaseCustomerSchema)` and `customersHidden: z.boolean()`. `hears`, the first that applies: `told` (shipped release), `at_done`, `fix_open` (an issue of its fix in this release not done), `request_open`, `later` (`later` the other release's name, null when hidden), `nobody` (no one to mail), `ship`. `fixedBy` lists the readable issues of its fix in this release, R left out.
- Produces: `ReleasesService.ship()` answers `told: { key: string; number: number; company: string; people: string[] }[]` and `toldHidden: boolean`, from `tellRequests`' answer filtered by the caller's `visibleProjectIds`.

- [ ] **Step 1: Write the failing e2e cases** in `release-customers.e2e-spec.ts` (on `startDesk` with DSP and DPF): "lists the customers waiting for the next release with what each waits for"; "says Also waits for 1.2 for a fix in two releases, and the second ship tells it"; "lists a DSP request on DPF's release for a reader of both, and only says hidden ones exist to a reader of DPF"; "lists who a shipped release reached, by told_release_id"; "answers Ship with who was told, naming no hidden request". `releases-leaks.e2e-spec.ts`: a reader of DPF alone reads no DSP key, title or company in `customers`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**; fix the `CodeRelease` fixtures with `customers: []`, `customersHidden: false`.
- [ ] **Step 4: Run** both specs and `releases.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): A release names the customers waiting for it`.

### Task 3.2: get_release, ship_release and the CLI

**Files:**
- Modify: `packages/contracts/src/mcp.ts` (`getReleaseOutput.customers: z.array(z.object({ key: mcpKey, number: z.int(), company: z.string(), line: z.string() }))`, `customersHidden: z.boolean()`, `shipReleaseOutput.told: z.array(z.object({ key: mcpKey, number: z.int(), company: z.string(), people: z.array(z.string()) }))`), `apps/api/src/mcp/release-tools.ts`, `apps/api/src/mcp/text.ts` (`releaseLines`), `packages/cli/src/groups.ts` (`release view`, `release ship`)
- Test: `apps/api/src/mcp/text.spec.ts` ("releases in the text"), `apps/api/test/mcp-requests.e2e-spec.ts`, `packages/cli/src/groups.spec.ts` ("what the commands print")

- [ ] **Step 1: Write the failing tests.** `text.spec.ts`: "lists the customers waiting for a release, and the hidden line". `mcp-requests.e2e-spec.ts`: "ship_release names who was told, and get_release who waits". `groups.spec.ts`: `release view` prints the customers' `line`s under "Customers waiting for it"; `release ship` prints the told line.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**, the words of Global Constraints.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(mcp): Releases and Ship say which customers they tell`.

### Task 3.3: The release page, the Ship dialog and Details

**Files:**
- Modify: `apps/web/src/app/code/release-page.html`, `release-page.ts`, `release-rows.css` (only if the rows' look needs a part), `apps/web/src/app/code/ship-dialog.ts`, `apps/web/src/app/issues/details-rail.html`, `details-rail.ts`, `apps/web/src/app/styleguide/code-parts.ts`; `docs/guide/plan/plan-and-ship-a-release.md`
- Create: `e2e/flows/release-customers.spec.ts`
- Test: `apps/web/src/app/code/release-page.spec.ts`, `apps/web/src/app/code/releases-page.spec.ts` (the Ship dialog), `apps/web/src/app/issues/details-rail.spec.ts`; styleguide `code`; flows `flows/release-customers.spec.ts`, `flows/releases.spec.ts`

- [ ] **Step 1: Write the failing specs.** `release-page.spec.ts`: "lists Customers waiting for it between Description and Issues, each with what it waits for, absent when empty"; "a shipped release lists Customers it reached"; "says the hidden line, and no count". `releases-page.spec.ts`: "the Ship dialog says who hears, the later-release line and the hidden line, and nothing when nobody hears; Cancel keeps first focus"; "a customer with nobody to mail is listed with nobody named". `details-rail.spec.ts`: "says None · its fix, DSP-55, is in 1.1 on a request in no release".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**; the card in the release rows' look, one card spanning the main column as Issues does.
- [ ] **Step 4: Write the flow** `release-customers.spec.ts` with `stampNow()` names, at 1440 and 390, light and dark: two requests fixed by issues of the next release, one also waiting for a later release; the page lists both with their words; the Ship dialog lists only the first; after Ship the page reads "Customers it reached".
- [ ] **Step 5: Run** the specs, styleguide `code`, and both flows. Expected: PASS.
- [ ] **Step 6: Update** the guide page named in Files.
- [ ] **Step 7: `ui-check`** the release page (planned and shipped), the Ship dialog and Details' Release row (pictures `b-2-anna-*` the planned page, `b-3-anna-*` the Ship dialog, `b-3-anna-*-shipped` the shipped page).
- [ ] **Step 8: Commit** `feat(web): The release page and Ship say which customers hear`.

---

## Delivery 4: A week to answer

Branch `feat/cs-week` in `../wilco-cs-week`, from `main` once delivery 2 landed; e2e slot `y`; API test database `wilco_cs_week`. After it Lena can answer a solved or closed request for a week; Maja replies, reopens or says "Nothing to answer".

### Global Constraints

- The week is 168 hours from `told_at`. A customer may reply or send a file while the request is not done, while it is held, or until `told_at + 7 days`; otherwise 409 `request_solved` "This request is finished. Raise a new request." A closed (won't-do) request gets the week too.
- `PortalRequest` gains `writeUntil` (`told_at` + 7 days while that is ahead and told for its current Done) and `withUpdate` (`told_release_id` set).
- Portal copy: "Solved Thu 24 Dec. The fix came with that day’s update." when a ship told it, else the finished words as today; the box line "Still something wrong? Tell us here until Thu 31 Dec. The team gets it back."; closed: "Closed Thu 24 Dec." and "Questions about it? Tell us here until Thu 31 Dec."; written after and not answered: the pill "With the team", the box line "The team has your message. You can write here until Thu 31 Dec."; after the week today's foot ("Need more help with this? Raise a new request", no box). View as customer: the same, without the box.
- Mail last line: "Still something wrong? Answer on the request until Thu 31 Dec." (closed: "Questions about it? Answer on the request until Thu 31 Dec."), the day in the request's project's time zone (`project_service.time_zone`, else the organisation's zone).
- Queue: "Nothing to answer", a quiet button at the end of a row under "Waiting for the team" whose request is done; after it focus goes to the next row's title, or to the group's heading when it was the last. Toast "Nothing to answer on DSP-46." with Undo. The foot line gains its first sentence: "A message after “solved” brings a request back here for a week after it was solved."
- Request page hear line, written after "solved": "Lena P. wrote after it was solved and can write until Thu 31 Dec." then **Reply to Lena P.** (the composer opens in Reply mode, focused), **Reopen** (opens the status menu), **Nothing to answer**, in that order; the buttons wrap under the sentence at 390.
- `POST /api/v1/issues/:key/request/nothing-to-answer` (whoever may reply to the customer: `update` on the issue and a live request): clears `waiting_since`, writes a `request_settled` row holding the cleared time, sends nothing, writes no comment; 409 `nothing_waits` unless a done request's customer waits. `DELETE` on the same address puts the wait back from the newest `request_settled` row; 409 `moved_meanwhile` (the planning refusal, `undo.service.ts`) when a transition or a public comment came after that row.
- Activity "Maja W. marked it: nothing to answer"; history the same words after the actor. Neither is a For you act.
- For you: a customer's message on a done request reads "wrote after it was solved" ("… after it was closed"; "wrote while its fix is on its way" when written while held) where it says "wrote" today, in the web and `get_for_you`.
- MCP `requestLines`: "Lena P. wrote after it was solved; it waits for the team since 2026-12-28 07:15 UTC." first while that holds; the solved line gains ", and can write on it until 2026-12-31 15:00 UTC" while the week runs. No tool writes "Nothing to answer".

### Review Focus

1. A write on day 6 is taken and on day 8 refused, with both `told_at` and `resolved_at` moved back (moving `told_at` alone makes the request held). Test in Task 4.1.
2. "Nothing to answer", then a team reply, then Undo: 409 `moved_meanwhile`, the wait stays cleared. Test in Task 4.2.
3. The week ends with the customer's message unanswered: it stays under "Waiting for the team", the box is gone, a team reply sends the "replied" mail and does not reopen the box. Test in Task 4.1.
4. Reopened within the week and Done again: told anew, a second "solved" mail, a new week. Test in Task 4.1.
5. "Nothing to answer" on an open request, or twice: 409 `nothing_waits`, nothing written. Test in Task 4.2.

### Task 4.1: The week in the API and the mail

**Files:**
- Modify: `packages/contracts/src/portal.ts`, `packages/contracts/src/requests.ts` (`issueRequestSchema.writeUntil: z.nullable(at)`), `apps/api/src/service/portal.service.ts` (`openRequest`), `apps/api/src/service/portal-mappers.ts`, `apps/api/src/service/request-reads.ts`, `apps/api/src/mail/mail-texts.ts`, `apps/api/src/service/request-hooks.ts` (`tellRequests` passes the last day); `docs/superpowers/specs/2026-12-16-wilco-customer-service-design.md` ("A solved request": dated pointer line)
- Test: `apps/api/src/mail/mail-texts.spec.ts`, `apps/api/test/requests-told.e2e-spec.ts`

**Interfaces:**
- Produces: `solvedMail({ …, until: string })` ends with the last line of Global Constraints; `writeUntilOf(toldAt: Date | null, told: boolean, now: Date): Date | null` in `request-reads.ts`, used by the portal mapper, `issueRequest` and `openRequest`.

- [ ] **Step 1: Write the failing tests.** `mail-texts.spec.ts`: "ends a solve and a close with until when to answer". `requests-told.e2e-spec.ts`: "takes a reply on day 6 and refuses it on day 8"; "gives a closed request its week"; "keeps an unanswered message in the queue after the week, and a team reply does not reopen the box"; "tells again and opens a new week when reopened and Done again".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**; the dated pointer line in the CS design.
- [ ] **Step 4: Run them** and `portal-write.e2e-spec.ts`, `portal-files.e2e-spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): A customer can answer a solved request for a week`.

### Task 4.2: Nothing to answer

**Files:**
- Modify: `apps/api/src/service/project-service.controller.ts` (a `RequestSettleController` at `issues/:key/request`), `apps/api/src/service/queue.service.ts` (`settle`, `unsettle`), `apps/api/src/app.module.ts`, `apps/api/src/issues/request-events.ts`, `packages/contracts/src/issues.ts` (`historyChangeSchema.undo: z.optional(z.boolean())`, set on `request_settled` only), `apps/api/src/issues/issue.service.ts` (`changeEntries` fills `undo` from `meta`), `apps/api/src/mcp/text.ts` (`changeWords`)
- Test: `apps/api/test/request-queue.e2e-spec.ts`, `apps/api/src/mcp/text.spec.ts`

**Interfaces:**
- Produces: `QueueService.settle(access: Access, key: string): Promise<void>` and `unsettle(access: Access, key: string): Promise<void>` (both 204), in one transaction locking the request row; `writeSettledEvent(trx, { issueId: string; projectId: string; cleared: Date; undo: boolean; caller: Caller })` (kind `request_settled`, `old_value` the cleared time, `meta { undo }`; an Undo row reads "took back “nothing to answer”").

- [ ] **Step 1: Write the failing cases** in `request-queue.e2e-spec.ts`: "clears a done request's wait with no mail and no comment, and its Undo puts it back"; "refuses nothing_waits on an open request and on one already settled"; "refuses the Undo with moved_meanwhile after a team reply"; "refuses a Member who may not reply, and a request that is no longer live"; "shows both rows in the history, the second with `undo: true`". `text.spec.ts`: "words a request_settled change and its Undo".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them**, and `portal-separation.e2e-spec.ts` (the new routes are refused to a portal cookie). Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): The team can say a customer's message needs no answer`.

### Task 4.3: For you, get_issue and the CLI

**Files:**
- Modify: `packages/contracts/src/for-you.ts` (`forYouActSchema.after: z.optional(z.enum(['fixed', 'solved', 'closed']))`), `apps/api/src/for-you/classify.ts`, `apps/api/src/for-you/for-you-rows.ts`, `apps/api/src/mcp/text.ts` (`forYouPhrase`, `requestLines`), `packages/contracts/src/mcp.ts` (`mcpIssue.request.writeUntil`), `apps/api/src/mcp/tools.ts`, `apps/web/src/app/session/for-you-words.ts`
- Test: `apps/api/test/for-you-read.e2e-spec.ts`, `apps/api/src/mcp/text.spec.ts`, `apps/web/src/app/session/for-you-words.spec.ts`

**Interfaces:**
- Produces: `after` on a `commented` act by the portal whose event is newer than the issue's current `resolved_at`: `solved` or `closed` when the message came at or after `told_at` of its current Done, else `fixed`.

- [ ] **Step 1: Write the failing tests.** `for-you-read.e2e-spec.ts`: "says a customer wrote after it was solved, or while its fix was on its way". `text.spec.ts`: "says a request written on after solved first, and until when a solved one takes a message". `for-you-words.spec.ts`: "says wrote after it was solved, after it was closed, and while its fix is on its way".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `get_issue_history` and `wilco issue history` print the new rows through `changeWords` with no further change; `issue view` prints the new lines through `said`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): For you and assistants say a customer wrote after solved`.

### Task 4.4: The portal's week

**Files:**
- Modify: `apps/web/src/app/support/request-page.ts`, `apps/web/src/app/styleguide/support-parts.ts`
- Test: `apps/web/src/app/support/request-pages.spec.ts`; styleguide `support`; flow `flows/support-portal.spec.ts`

**Interfaces:**
- Consumes: `PortalRequest.writeUntil`, `withUpdate`, `closed`.
- Produces: the foot by the stamps: box while `finishedAt` is null (with the fixed sentence while `fixedAt`) or while `writeUntil` is set (with the week's words); else today's finished foot.

- [ ] **Step 1: Write the failing specs** in `request-pages.spec.ts`: "a solved request keeps its box for the week, says the update and the last day"; "a closed one asks for questions until its last day"; "after writing, the pill is With the team and the box says the team has the message"; "after the week, Raise a new request and no box"; "the preview shows the same words without the box".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the spec, styleguide `support` and the flow `support-portal.spec.ts`. Expected: PASS.
- [ ] **Step 5: `ui-check`** the portal request page in its four states (pictures `b-3-lena-*`, `b-4-lena-*`).
- [ ] **Step 6: Commit** `feat(web): The portal takes a message for a week after solved`.

### Task 4.5: Nothing to answer on the team's screens

**Files:**
- Modify: `apps/web/src/app/issues/requests-page.ts`, `apps/web/src/app/issues/requests.store.ts`, `apps/web/src/app/issues/request-line.ts`, `apps/web/src/app/issues/issue-work.ts`, `apps/web/src/app/issues/issue-work.html`, `apps/web/src/app/issues/issue-header.ts` (opens its status control's menu on request), `apps/web/src/app/issues/activity-list.html`, `apps/web/src/app/styleguide/request-parts.ts`; `docs/guide/issues/answer-a-customer.md`
- Create: `e2e/flows/answer-after-solved.spec.ts`
- Test: `apps/web/src/app/issues/requests-page.spec.ts`, `request-line.spec.ts`, `activity-list.spec.ts`; styleguide `issue`; flows `flows/answer-after-solved.spec.ts`, `flows/customer-requests.spec.ts`

**Interfaces:**
- Consumes: `POST`/`DELETE /issues/:key/request/nothing-to-answer`; `QueueRow.done`; `IssueRequest.writeUntil`.
- Produces: `RequestsStore.settle(key: string): Promise<boolean>` and `unsettle(key: string): Promise<boolean>`; `RequestLine` outputs `reply`, `reopen`, `settle`; `issue-work` answers them with `composeMode('reply', true)`, the header's status menu, and the same settle with its toast.

- [ ] **Step 1: Write the failing specs.** `requests-page.spec.ts`: "offers Nothing to answer only on a done waiting row, says it in a toast with Undo, and moves focus to the next title or the heading"; "says the foot's week sentence". `request-line.spec.ts`: "after a message after solved, says until when and offers Reply, Reopen and Nothing to answer in that order". `activity-list.spec.ts`: "says marked it: nothing to answer, and its Undo as took back “nothing to answer”".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**; the button quiet (`appButton="quiet"`), at least 24 × 24, wrapping to its own line beside the chips at 390.
- [ ] **Step 4: Write the flow** `answer-after-solved.spec.ts` with `stampNow()` names, at 1440 and 390, light and dark: a request solved at Done; Lena writes "Thank you"; the queue shows it under Waiting with "Wrote after it was solved"; Maja presses Nothing to answer and Undo, then again; Lena writes again; Maja replies from the hear line's Reply.
- [ ] **Step 5: Run** the specs, styleguide `issue` and both flows. Expected: PASS.
- [ ] **Step 6: Update** the guide page named in Files.
- [ ] **Step 7: `ui-check`** the queue and the request page (pictures `b-4-mq-*`, `b-4-mr-*`).
- [ ] **Step 8: Commit** `feat(web): The team answers, reopens or settles a message after solved`.
