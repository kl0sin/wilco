# wilco For you: implementation plan (2026-11-30)

**Design:** `docs/superpowers/specs/2026-11-30-wilco-for-you-design.md` (the owner's decisions of 2026-11-30: take 1, "For you, and on the work"; opening is reading, what a person follows is there for one look, only what still needs them carries over, nothing to tidy; which mentions wait left open and built as the controller's rule (c); the sentence on the work built last; corrected the same day after a builder's check). Its sections are cited by name ("What reaches a person, and what never does", "The sentence on each row", "Every sentence a person reads (for i18n)", "Needs you, On what you follow, and their order", "Last look, opened, carried over, and what bounds the read", "The read, exactly", "Following", "The mark on the sidebar's row", "The page", "Keyboard", "Mentions", "Which mentions wait", "The foot line on the work (built last)", "The API and the contracts", "MCP", "What must not change", "Constraints", "Verification") and its tables are not repeated where a citation is enough; what a developer has to type (sentences, SQL rules, index shapes, routes, sizes) is in the design and is copied from there, never rebuilt from memory. Where this plan and the design differ, the design wins, except for the points under "Calls made while writing", which settle what the design leaves open or what the code forces; any other difference the developer finds is reported, not decided. **Working prototype:** `/path/to/wilco/.superpowers/prototypes/notifications/index.html` with `notes.md` and `research.md` (served at `http://127.0.0.1:4400/notifications/`); the reference is take 1 as Anna K. (Monday, and the next morning), Tom R. (nothing new) and Olek B. (Ideas only), both themes, both motions. Takes 2 and 3 are never a reference. Where the design differs from the prototype on purpose (its "Where the build differs from the prototype he saw"), the design is the reference. `.superpowers/` exists only in the main checkout, so these paths are absolute.

**Branch and worktrees:** the design and this plan are on `docs/for-you`, in the worktree `/path/to/wilco-labels`, cut from `main` at 2cda87d (the main checkout's `int/polish-2` stands on the same commit). Each delivery is built on its own branch cut from `main` after the merges it depends on (the branch names are the controller's call), so each review sees one delivery's diff. Each then goes: its builder runs its own flow files and the whole styleguide project on its own test stack (`WILCO_E2E_SLOT`) and fixes them until green before it reports; one review against the merge bar written below for it; one fix pass; its flow files once more on the slot; one full CI run (`WILCO_E2E_CHANNEL=chrome pnpm run ci`) in the main checkout, alone on the machine; a fast-forward merge into `main` by the controller. The merge bar of each delivery is fixed here, before its review starts; a finding outside its bar is a follow-up item, not a reason to hold the merge. No delivery is split during its review. Each delivery leaves the app working and worth having on its own.

**Preconditions.** Everything this feature builds on is on `main` at 2cda87d: boards with their visits, the backlog, epics, links, comments, Ideas, the issue preview with its docked pane and the board's modal (`issues/issue-work.ts`, `issues/issue-preview.ts`, `commands/preview-gesture.ts`). Nothing else has to merge first. Work merged into `main` while this runs is taken in by each delivery's branch being cut after it; a delivery that meets it rebases, never merges `main` into itself.

**Parallel work and the machine.** One compose stack, plus one slot stack per worktree that runs flows (`WILCO_E2E_SLOT=b`, `c`: port 3110 or 3120 and their own databases `wilco_e2e_b`, `wilco_e2e_c`; `scripts/e2e.sh`). The machine runs **at most two builds at once** (a build: a web build, a styleguide run, a flow file, the API end-to-end suite) and **a full CI alone**, with nothing else running. The API end-to-end suite uses `wilco_test` on 127.0.0.1 and is run by one worktree at a time. "Order and overlap" says which deliveries may overlap; the cap of two builds holds across all of them.

**Global constraints:** the conventions of `/path/to/wilco/.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/constraints.md`, `implementer-protocol.md` and `reviewer-protocol.md` (Node through nvm, specs first with the failing run kept for the report, prettier on changed files, no commits by the developer, prose never hard-wrapped, invented data only: Dispatch DSP, Depot floor DPF, Anna K., Piotr, Jan S., Tom R., Maja W., Olek B., Ewa N.; no real company, person or product name, and no word on how anything was written, in code, tests, fixtures or documents); the existing fixtures `apps/web/src/app/issues/testing.ts`, `session/testing.ts`, `shell/testing.ts`, `api/testing.ts` (`fakeServer`), `ideas/testing.ts`, `ideas/page-testing.ts` and `ideas/row-testing.ts` are reused as code, never copied; every behaviour pinned by today's specs and flows stays unless a task below lists the expectation it changes; tokens only (lengths from scale tokens, no colour literal, no `::ng-deep`, no new colour token); light and dark; 390 px; reduced motion; axe in flows with no rule switched off; budgets (initial bundle warning 396 kB, error 420 kB; `anyComponentStyle` 4 kB is an error); `$localize` or `i18n` for every string, reusing sentences that exist; the media breakpoints are only `(width < 640px)` and `(width < 900px)` (`scripts/tokens.test.mjs`), plus `(pointer: coarse)` and `(hover: none)`; container rules only on the `sheet` container at 640 and 960. `apps/api/src/issues/write-path.spec.ts` unchanged; no new kind or column on `issue_event`. **Allowed edits of documents:** `docs/design/design-system.md` principle 5 in delivery 2a; `README.md`, the design system's component table and the design's "As built" notes in delivery 5; nothing else under `docs/`.

**Commands the deliveries use.** API unit specs: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && pnpm --filter @wilco/api exec vitest run src/for-you`. API end-to-end: `pnpm --filter @wilco/api run test:e2e -- for-you` (the file name filters). Contracts: `pnpm --filter @wilco/contracts exec vitest run src/for-you.spec.ts`. Web unit specs: `pnpm --filter @wilco/web exec ng test --watch=false --include='src/app/for-you/**/*.spec.ts'` (change the path or glob; jsdom: no layout, so what CSS produces is checked in the styleguide project or a flow). Styleguide on a slot: `WILCO_E2E_SLOT=b pnpm --filter @wilco/e2e exec playwright test --project styleguide`. One flow file on a slot: `WILCO_E2E_SLOT=b scripts/e2e.sh flows/for-you.spec.ts`. Bundle: `pnpm --filter @wilco/web run build` then `node scripts/initial-bundle.mjs apps/web/dist/web/browser`. Boundaries, tokens, bundle checks: `pnpm run test:tokens`. Everything: `pnpm run ci`.

## Why eight deliveries

The design's first cut had six deliveries; the builder's check found three of them (2,300, 2,800 and 2,400 lines) to be two reviews each, against the owner's "one build, one review, one fix", so this plan follows the check's split (design call 54). The rule that decides the cut: each delivery is mergeable on its own with a green CI and leaves the product whole; each delivery's read has only the branches whose tables exist (1: assignments, reports, writings, blockers, ideas; 3 adds hand follows and stops; 4c adds mentions, waits and releases).

1. **1. The read, the look and "opened".** After it, nothing a person sees: opening an issue anywhere stamps it, and `GET /me/for-you` answers in its contract, through every visibility rule, within its EXPLAIN target. Review question: does anything reach a person that the design's "never" list or a visibility rule forbids, and is the read bounded?
2. **4a. Mentions in the text.** After it, a mention in the stored form (written by an assistant, or in a pasted text) is drawn with the person's current name, stays one atom in the editor and survives an edit byte for byte; mention rows are written for readers. Review question: is the corpus unchanged to the byte, and do the parser and marked ever disagree?
3. **2a. For you in the shell and its page.** After it, For you is in the sidebar with its mark, and its page says in words what needs the person and what moved on what they follow; a row opens the issue's page. Review question: is it calm (no count, no jump, no flash), and does each row say the true reason?
4. **4b. The @ picker.** After it, @ in the description and in a comment offers the people who can read the issue and names the others. Review question: does the picker ever offer someone who cannot open the issue, or leave a half mention?
5. **2b. The pane on For you.** After it, J and K walk For you with the issue in the docked pane, R answers, and every act turns its row quiet in place. Review question: is it the issue list's pane, and does any row move, jump or leave?
6. **3. Following.** After it, "You follow it: …" stands on every issue and idea in all three holders, with Follow and Stop following, F and Undo; an assistant can ask "what needs me" (`get_for_you`). Review question: is the line the same in the page, the pane and the modal, and does a stop hold?
7. **4c. Mentions reach and wait.** After it, mentions reach For you; a comment mention waits until the person answers or says "Nothing to answer". Review question: does a question in a comment survive being opened, and does the rule live in one place?
8. **5. The foot line and N.** After it, board cards, issue and backlog rows and Ideas rows say what needs the person, and N walks to the next; the documents are written. Review question: is it the same sentence on every view, and only about the person?

Between 1 and 2a nothing of For you is visible. Between 2a and 2b a row goes to the issue's page (no pane). Between 2a and 3 there is no follow line and no hand following. Between 4a and 4b mentions are drawn but cannot be typed in the app. Between 4a and 4c mentions are stored and drawn but do not reach For you. Until 5 nothing appears on boards or rows. All are accepted: `main` is not released between deliveries.

| Delivery | What the owner sees after it | Size (estimate) | Build time (estimate) | Review time (estimate) |
|---|---|---|---|---|
| 1 | nothing; opening an issue stamps it, unseen | M to L, about 1,800 lines (about 700 code and SQL, 1,100 specs and leak cases) | 8 hours | 2 hours plus the EXPLAIN plans |
| 4a | mentions in the stored form drawn with current names, one atom in the editor | M to L, about 1,400 lines (about 500 code, 900 specs, corpus and fixtures) | 7 hours | 2 hours |
| 2a | For you in the sidebar with its mark; the page in words; a row opens the issue's page | M, about 1,500 lines (about 650 code and styles, 850 specs, styleguide and flow) | 7 hours | 2 hours plus the browser comparison |
| 4b | @ in the description and comments | M, about 1,000 lines (about 400 code and styles, 600 specs and flow) | 5 hours | 1.5 hours plus the browser comparison |
| 2b | the pane on For you; J, K, R; rows quiet in place | M, about 1,300 lines (about 500 code, 800 specs and flow) | 6 hours | 2 hours plus the browser comparison |
| 3 | the follow line, F with Undo; `get_for_you` | M, about 1,400 lines (about 600 code and SQL, 800 specs and flows) | 6 hours | 2 hours |
| 4c | mentions in For you, waiting until answered or released | M, about 1,300 lines (about 500 code and SQL, 800 specs and flow) | 6 hours | 2 hours |
| 5 | the foot line on cards and rows, N; the documents | M, about 1,400 lines (about 550 code, 700 specs and flows, 150 documents) | 6 hours | 2 hours plus the browser comparison |

Build time is one developer's time from the branch to a green run of the delivery's own specs, flows and the styleguide on its slot, before review; the full CI run (about 40 minutes, alone on the machine) and the review come on top. About 11,100 lines and 51 hours of build in all.

## Order and overlap

The merges are in the order 1, then 4a (their builds overlap; 1 merges first, so its migration and `for-you-leaks.e2e-spec.ts` are on `main` when 4a rebases), then 2a and 4b (2a first if both are ready), then 2b and 3 (either first), then 4c, then 5 (the owner's decision 4: it merges last). Migrations follow merge order (design call 53): planned `0017_for_you` (1), `0018_issue_mention` (4a), `0019_issue_follow` (3); if 4a has not merged when 1 merges, nothing changes; if a delivery would merge after a higher number than its own, it renames its migration file to the next free number when it rebases for its merge, and nothing else changes. Two builds may run side by side only in these pairs, each in its own worktree with its own slot:

- **1 beside 4a**, from the start. They share `packages/contracts/src/index.ts`'s exports and the migrations' order; 4a owns `COMES_WITH` (only a mention's `source` uses it) and keeps its leak case in its own `mentions.e2e-spec.ts`, so it touches nothing delivery 1 creates, and rebases onto 1 before its review.
- **2a beside 4b**, after 1 (for 2a) and 4a (for 4b). The shell and the new page against the editor's chunk; they share `scripts/initial-bundle.mjs` (two markers) and `scripts/ui-boundaries.test.mjs`.
- **2b beside 3**, after 2a. They meet in `for-you/for-you-page.ts` (F on a focused row, the row's "You stopped following it"): 3 builds its part against the page as 2a left it, and the second to merge adds the few lines that join them and runs the other's flow file with its own.
- **5 beside 4c**, the build only: 5 rebases onto 4c and merges after it (they share `session/for-you-words.ts`).
- **Not side by side:** 2a and 2b (one page, one row), 4a and 4b (one schema, one editor), 3 and 4c (4c reads `issue_follow` and `released_at`), any two flow runs on the same slot, any two API end-to-end runs, and anything beside a full CI.

## Shared with the work around it

**The issue preview** (`plans/2026-11-28-wilco-issue-preview.md`, merged). `app-issue-work` is the one renderer in three holders; delivery 1 adds the seen stamp to it, delivery 3 the follow line to `issue-header.ts` (and so to all three holders, regenerating `issues/issue-page-frozen.spec.ts`'s snapshot in the same diff with the reason, as that plan's call 3 says), delivery 4c the "Nothing to answer" beside a comment. For you's page hosts the pane exactly as `issues/issue-list-page.html` does; no part of the preview changes for it.

**The board's visits** (`issues/board-visits.ts`, `board-since.ts`, `BoardService.visit`). The look and its "since" are copied from them; nothing of them changes. The board's J stays "Next changed"; N (delivery 5) is new beside it.

**Ideas** (merged). `ideas/idea-sections.ts`'s head gains the follow line (3); `ideas/idea-row.ts` gains the foot line (5); `ideas-leaks.e2e-spec.ts` is the model for the leak cases of delivery 1 (design open question 3: hidden delivering work never reaches).

**The design system.** Principle 5 is rewritten in 2a (design open question 4: the project list's chip named as the one known exception, not touched).

## Calls made while writing

Each binds the deliveries below; the design leaves it open, or the code forces it. The design's own calls (1 to 55) are not repeated.

1. **The mention rule lives in `apps/api/src/for-you/waits.ts`, as `WAITING_SOURCES`, and nowhere else.** The classification's SQL takes it as a parameter, `waitsFor` derives from it, the web reads only a row's `waits` and the follow read's `waiting`; changing (c) to (a) or (b) is one line of that list, `waits.spec.ts`, and the cases of `for-you-read.e2e-spec.ts` tagged `rule (c)` in their titles. A reviewer of every delivery from 4a on refuses a second place that decides whether a mention waits.
2. **The seen stamp sits in `IssueStore`, not in `issue-work.ts`'s `shown`**: the store knows the first ready answer for a key (its `load` run) and is provided per `issue-work` instance, so the stamp is sent once per key per holder and never after a save; `issue-work.ts` only tells the store it is not a deleted issue's read-only view. This settles the design's "first ready state for each key".
3. **Existing web specs are brought in line by the fixtures, not one by one**: `issues/testing.ts`'s routes gain `POST /issues/:key/seen` (204) in delivery 1 and `GET /issues/:key/follow` (an answer with no follow) in delivery 3, so `fakeServer` never 404s them; each spec that asserts the whole list of calls (`calls` compared whole, its length or its map; about 130 such assertions in the web specs today, found with `grep -rEn "calls\.length|calls\)\.toEqual|calls\.map"`) is checked, and those that render `issue-work` either filter the new route out with one helper in `api/testing.ts` (`callsBut(calls, 'seen')`) or list it. The report lists every spec touched.
4. **The probe answers `{ new }` and is parsed by hand** (`typeof body.new === 'boolean'`) in `session/for-you-probe.ts`, which imports nothing of `@wilco/contracts` statically (`scripts/initial-bundle.mjs`, lines 2 and 3: a static import puts zod in `main`). The page and the words, lazy, use the contracts' schemas.
5. **New files.** API: `apps/api/src/for-you/` with `for-you.module.ts`, `for-you.controller.ts` (`@Controller()`, the `me/for-you` routes), `for-you.service.ts`, `classify.ts`, `for-you-rows.ts` (folding classified rows into acts), `seen.service.ts` (the seen stamp and, from 4c, the release), `waits.ts` (created in 4c; before it no mention is read), `follow.service.ts` and `follow.controller.ts` (3); migrations `0017_for_you.ts`, `0018_issue_mention.ts`, `0019_issue_follow.ts`; `apps/api/src/issues/mention-rows.ts` (4a). Contracts: `packages/contracts/src/for-you.ts` (1), `mentions.ts` (4a), the follow bodies in `for-you.ts` (3). Web: `session/for-you.client.ts` (1: the seen call, the read in 2a), `session/for-you-probe.ts` and `session/for-you-words.ts` (2a), `session/for-you-visit.ts` (2a, the visit's "since" as `BoardVisits`), `for-you/for-you-page.ts` and `for-you/for-you-row.ts` (2a), `issues/mention-node.ts` (4a), `issues/mention-picker.ts` (4b), `issues/follow-line.ts` (3), `issues/foot-line.ts` (5). Nothing else is a new file except specs, flows, styleguide parts and `scripts/for-you-explain.mjs`.
6. **The flows of each delivery go in their own file**, so a review runs only its own: none in 1 (the seen stamp is checked by the API suite and one case added to `e2e/flows/preview-list.spec.ts`), `mentions-text.spec.ts` (4a), `for-you.spec.ts` (2a, grown by 2b and 4c), `mentions-picker.spec.ts` (4b), `following.spec.ts` (3), `foot-line.spec.ts` (5). Styleguide samples in `apps/web/src/app/styleguide/for-you-parts.ts` (new in 2a) and measures in `e2e/styleguide/for-you.spec.ts` (new in 2a).
7. **The faked clock** in every web unit spec where time matters (the probe's minute, the busy delay, "Waiting on your answer since", relative times) is the fixtures' Monday 30 November 2026, 09:00 in the browser's zone, the prototype's Monday; the API suite injects `FOR_YOU_HORIZON` and `COMES_WITH` in seconds and never sleeps (design "Constraints", the tests' ways).
8. **One seed for the flows**: each For you flow makes its own people's acts through the API as the other person (sign in as Piotr, comment, sign out, sign in as Anna), stamping every title with the run's id, so the flows never depend on another flow's rows or on the demo seed's day.
9. **`get_for_you` with delivery 3** (design call 55): its English is written once from the sentences 2a and 2b settled.
10. **The idea's follow line is the same `issues/follow-line.ts`, projected**: `ideas/idea-sections.ts` gains a content slot under the idea's title (`<ng-content select="[wlFollow]" />`), and `issue-work.ts`, which already holds the door to `idea-sections.ts`, projects the line into it. `ideas/` imports nothing of `issues/`, so no new feature door.
11. **The pane on For you opens unseeded**: `IssueSeed` needs the project's statuses, workflow and the person's role, which a For you row (from any project) does not carry, so the pane shows the preview's own loading look on each open and walk, as an open from a pasted address does; the row's title and key stand beside it on the page. Adding those to the read to seed it is a later change if he finds the walk slow.

## Invariants every delivery keeps

A reviewer refuses a delivery that breaks any of these, whatever else it does.

1. **Nothing past the visibility rules.** Every read and the probe go through `visibleProjectIds`, the archived and deleted rules, `visibleLinkEvent`, and never reach `hiddenDelivery`; a hidden key answers exactly as a missing one on every new route; the leak tables (`for-you-leaks.e2e-spec.ts`, `access-leaks.e2e-spec.ts`) gain a case for every new read and route in the delivery that adds it.
2. **One rule, one place.** The classification is one SQL fragment shared by the read and the probe (design call 38); the mention rule is `WAITING_SOURCES` in `waits.ts` (call 1); nothing is filtered in TypeScript after the rows are read.
3. **No counts.** No digit or number word in the sidebar's row, the mark, the page's headings, parts, toasts, the browser title or the foot line (times and keys excepted); a flow checks it from 2a on.
4. **Nothing moves under the hand.** The order is frozen for the visit; a row never moves, jumps or leaves; motion with transform and opacity only, subtle, none under reduced motion; nothing snaps or flickers; focus never on the body after an act, a toast, an Undo or a failure.
5. **One look.** No box inside a box (no card around a row, no pill around a mention, no ringed cap inside a ringed button); no heavy outline; no coloured side edge, band, tinted row, glow or gradient; writing fields show focus with the caret alone; orange only on the mark and the caret.
6. **Consistency between views.** For you's rows are the lists' own parts; its pane is the issue preview's frame; the follow line is one part in the page, the pane, the modal and the idea's head; the foot line is one sentence on every view.
7. **Every sentence a person reads is listed for i18n** in its delivery's list below and `$localize`d; a new sentence not in the design's list is a finding.
8. **The initial bundle grows only by what this plan names**: the For you row, its glyph, `ChangedMark` in the shell, the slim top line's button and `session/for-you-probe.ts`, together under 1.5 kB, all in 2a; every other delivery adds nothing to `main`. Each delivery's report records `main-*.js` before and after, measured afresh.
9. **Every builder runs its own flow files and the whole styleguide project on its own slot** (`WILCO_E2E_SLOT`) and reports them green before the review; a flow stamps every name it makes with the run's id and waits for the sign-in's answer (and for each save's) before it asserts.
10. **A changed gesture is changed everywhere.** A delivery that changes what an existing key or gesture does (the seen stamp on opening, F, R, X, N, @ in the editor, Escape inside the picker) greps every flow and spec for that gesture and brings them in line in the same delivery, listing them in its report.
11. **The history stays insert-only.** No new kind or column on `issue_event`; `write-path.spec.ts` unchanged; MCP and token reads never stamp anything.

## Existing code to reuse (do not re-implement)

| Need | Reuse | Path |
|---|---|---|
| Who reads which project | `visibleProjectIds`, `readersOf`, `readableProject`, `drifted`, `lockVisibleProject` | `apps/api/src/access/visible-projects.ts`, `may-read.ts` |
| A link event's visibility | `visibleLinkEvent` | `apps/api/src/issues/link-rows.ts` |
| Delivering work | `countingLink`, `issue_link_delivers_to` | `apps/api/src/issues/delivers.ts` |
| A snapshot read with its `readAt` | `BoardService.readIn` (repeatable read, `now()` first) | `apps/api/src/issues/board.service.ts` |
| A person's read marker | `BoardService.visit` (`least`, `greatest`), `board_visit`'s grants | `board.service.ts`, `migrations/0010_*` |
| The web's visit for the app session | `BoardVisits`, `stampOnceWhole` | `apps/web/src/app/issues/board-visits.ts`, `board.store.ts` |
| Comments and their transaction | `CommentService.post` and `edit` | `apps/api/src/issues/comment.service.ts` |
| A description change | the `description` change path, also from `create` | `apps/api/src/issues/issue.service.ts` |
| MCP text and tools | `text.ts`, `tools.ts`, `tool-result.ts` | `apps/api/src/mcp/` |
| The issue's container | `app-issue-work`, `IssueStore` (its parallel batch, `load`) | `issues/issue-work.ts`, `issue.store.ts` |
| The pane and its walk | `app-issue-preview`, `PreviewGesture`, `opensOnKey` | `issues/issue-preview.ts`, `commands/preview-gesture.ts`, `commands/page-keys.ts` |
| A row of a list | `appListRow`, `list.css`, `issue-row.ts`'s parts, `app-issue-key`, `app-face`, `relativeTime` | `ui/molecules/list-row.ts`, `issues/issue-row.ts`, `ui/atoms/` |
| The changed mark | `app-changed-mark` (gains a `label` input) | `ui/atoms/changed-mark.ts` |
| The sidebar's rows | `wl-nav-link`, `organisationLinks` | `shell/sidebar.ts`, `sidebar.html`, `shell.css` |
| Loading, failed, focus | `app-page-header`, `app-page-state`, `waitSeen`, `focusHeading`, `refocusAfterRender`, `announcePolitely` | `ui/molecules/`, `ui/atoms/` |
| Toasts with Undo | `ToastService.show(text, 'done', undefined, { label, run })` | `toasts/toast.service.ts` |
| The command menu | `CommandRegistry`, `VerbId`, `command-rows.ts`, `command-rank.ts` | `commands/command-registry.ts`, `shell/` |
| The editor and its Markdown | the schema, the inline Image's path, `@tiptap/markdown` on the editor's `Marked`, `canonical`, `showsAsDrawn` | `issues/description-schema.ts`, `description-save.ts`, `description-drawing.ts` |
| Drawing Markdown | `markdown.ts`'s renderer, `markdown-view.ts` | `issues/` |
| Who may be mentioned | `GET /projects/:key/people`, `IssueStore.people`; `GET /users` | `issue.store.ts`, `people/users.controller.ts` |
| Fakes and flow helpers | `fakeServer`, the fixtures; `checkAccessibility`, `moving`, `createIssue` | `api/testing.ts`, `issues/testing.ts`; `e2e/accessibility.ts`, `e2e/motion.ts`, `e2e/issues.ts` |
| Leak walks | the JSON walk of hidden keys, names, statuses, ids, counts | `apps/api/test/ideas-leaks.e2e-spec.ts`, `links-leaks.e2e-spec.ts`, `planning-leaks.e2e-spec.ts` |
| Backdated history in a spec | rows with `via = 'import'` and a `source` | `apps/api/test/board-signals.e2e-spec.ts`, lines 19 to 32 |

## Delivery 1: the read, the look and "opened"

Goal: "What reaches a person, and what never does" without mentions and hand following, "The sentence on each row"'s data (the acts, not the words), "Needs you, On what you follow, and their order", "Last look, opened, carried over, and what bounds the read" without releases, "The read, exactly" (steps 1 to 6, the indexes, the probe, the EXPLAIN), the routes of "The API and the contracts" for the read, the probe, the look and the seen stamp; design calls 1 to 8, 10, 12, 13, 17, 18, 28, 37, 38, 44, 45, 48, 50 and 53. Nothing a person sees.

**Task 1.1: the contract.** Spec first: `packages/contracts/src/for-you.spec.ts` (new). `packages/contracts/src/for-you.ts` (zod/mini, strict objects): `ForYou`, `ForYouItem`, the act with its `kind` list as the design's "The API and the contracts" writes it (`delivered` with `delivery: { key }`; no `title`), `{ new: boolean }`, the look body `{ readAt }`; exported from the package's index for lazy code only. Cases: a whole answer parses; an unknown kind, an extra key and an act with `title` refused.

**Task 1.2: the migration.** Spec first: additions to `apps/api/test/grants.e2e-spec.ts` (the new tables' grants, as `board_visit`'s are asserted there) and a new `apps/api/test/for-you-schema.e2e-spec.ts` modelled on `board-schema.e2e-spec.ts` (the tables and the indexes). `0017_for_you.ts`: `for_you_look (user_id primary key, seen_at)`; `issue_seen (user_id, issue_id, seen_at, primary key (user_id, issue_id))`; grants as `board_visit`'s (insert the columns, update `seen_at` only; design call 50); the indexes of "The read, exactly" exactly as written there (`issue_assignee`, `issue_reporter`, `issue_comment_author`, `issue_event_assignee_new`, `issue_event_assignee_old`), each `if not exists` (design "Index builds"). `db.types.ts` regenerated. Cases: the grants refuse a delete and an update of `user_id`; each index exists with its columns and predicate.

**Task 1.3: the classification and the read.** Spec first: `apps/api/test/for-you-read.e2e-spec.ts` (new) with every row of the reach table but the mention rows, every "never" (own acts, system rows, rank, links, comment edits, `deleted`, a custom user field, `via = 'import'`), the MCP exception (an act with P's token on P's issue under Needs you; `start_issue` as "took it" and a move), "answered you" (the previous comment by one index step, an update skipped), "created it and assigned it to you" (derived as the design's reach table says), a blocker closed (one act on each of two blocked rows, opened by the row's own issue), a visible delivery (and nothing for a hidden one), an idea's At risk update, the windows (new since the look, the carry-over of each Needs-you kind unopened, an opened one gone on the next look, the horizon's edge), order and cap (101 rows give 100 and `older`), `since`; and `apps/api/src/for-you/for-you-rows.spec.ts` (folding: one row per issue, acts oldest first, at most twelve then `more`, the quote cut at 280 characters at a word with Markdown marks dropped). `FOR_YOU_HORIZON` is injected (`FOR_YOU_SETTINGS`, a Nest provider with the design's value, overridden in seconds in the e2e module; 4a adds `COMES_WITH` to the same provider); live rows only, except the board-like "new since the look" cases (design "Constraints", the tests' ways). `apps/api/src/for-you/classify.ts`: the one SQL fragment of step 3 (`needs`, `follow`, `never`), with no mention branch yet; `for-you.service.ts`: `read(caller, { since, project })` in one repeatable-read, read-only transaction with `now()` first, the two drives of steps 1 and 2 without the mention and hand-follow sources, the filters of step 4, opened by `issue_seen` per row issue, then `for-you-rows.ts` folds; `project` is accepted and filters (call 47 of the design), Needs you only, no cap. `drifted` on a row the `read` rule refuses.

**Task 1.4: the probe, the look and the seen stamp.** Spec first: additions to `for-you-read.e2e-spec.ts` (the probe true and false for each case of 1.3, and one case running the probe and the read over the same fixtures: probe = a part has a row new since the look and not opened; the look stamp's `least` and `greatest`; the seen stamp never moving back, 404 for a hidden or missing key, 204 for a deleted issue's Admin page not sent by the web); `apps/api/test/for-you-leaks.e2e-spec.ts` (new: the cases of the design's "visibility invariant" that exist without mentions: a private project, a binding removed after the event, a blocker in a hidden project, delivering work in a hidden project (nothing: no row, no time, no lit probe, the JSON walked as `ideas-leaks.e2e-spec.ts` walks it), a deleted issue, an archived project, a disabled person, a token limited to projects on the read); `access-leaks.e2e-spec.ts` gains `POST /issues/:key/seen` and `GET /me/for-you?project=` for a hidden key against a missing one. `for-you.controller.ts`: `GET me/for-you`, `GET me/for-you/new`, `POST me/for-you/look` (session callers); `seen.service.ts` and `POST issues/:key/seen` (a reader of the issue, `readableProject` then the issue, so hidden answers as missing). `for-you.module.ts` in `app.module.ts`.

**Task 1.5: opening is reading.** Spec first: additions to `apps/web/src/app/issues/issue.store.spec.ts` (the stamp sent once on the first ready answer per key, not after a save, a walk's next key stamped, a deleted issue's read-only view not stamping, a failure ignored) and `issue-work.spec.ts` (the three holders each stamping once). `session/for-you.client.ts`: `seen(key)` (fire and forget). `IssueStore.load`: after its first confirmed answer for a key, `seen(key)` unless the view is the deleted read-only one (plan call 2). `issues/testing.ts` gains the route; the existing specs are brought in line (plan call 3), listed in the report. `e2e/flows/preview-list.spec.ts` gains one case: opening DSP-221 in the pane sends one `POST /issues/DSP-221/seen` (`waitForRequest`), a save sends none.

**Task 1.6: the EXPLAIN.** `scripts/for-you-explain.mjs` (new, run once by the builder against a throwaway database, not in CI): seeds the design's instance (300 people, 40 projects, 300,000 issues, 6,000,000 events, 400,000 comments, a person involved in 4,000 issues, a look three days old), runs `EXPLAIN (ANALYZE, BUFFERS)` of the read and the probe (yes and no) ten times warm, prints the 95th percentile. The PR carries the plans and the numbers against the targets (read 80 ms, probe 30 ms); no sequential scan of `issue_event`, `issue_comment` or `issue`.

**What can run in parallel.** Two worktrees inside the delivery are not worth it; one builder: 1.1 and 1.2, then 1.3 and 1.4, then 1.5 (web, light), then 1.6. Beside delivery 4a ("Order and overlap").

**i18n:** none (the API answers data; the web draws nothing new).

**Delivery 1 merge bar.** It merges when `pnpm run ci` is green (the API suite with the new specs, `main-*.js` unchanged), the EXPLAIN plans are in the PR within the targets, `preview-list.spec.ts` passed on the slot, and the one review finds none of these:
- an act reaching P that the "never" list forbids, imported rows above all;
- anything of a project P cannot read, an archived project, a deleted issue, a hidden blocker or hidden delivering work in the read, the probe or `?project=`, by row, time, order or the probe's answer;
- a hidden key on a new route answering differently from a missing one;
- the classification written twice, or a row filtered in TypeScript after the SQL;
- a sequential scan in the plans, or a drive other than the design's two;
- the seen stamp sent after a save, sent twice for one open, sent by a token or MCP read, or moving back;
- the look moving back, or stamped by anything but its route;
- an existing web spec changed beyond the new route.
Known limits, not findings: no mentions, no hand following, no release (their branches come in 4c and 3); nothing in the app.

**Screenshots for the review:** none; the EXPLAIN plans and the API answer for Anna's seeded Monday (the e2e fixture's JSON, pretty-printed) in the PR.

## Delivery 4a: mentions in the text

Goal: "Mentions": "Storing", "On save, the server", "Reading", "When the mentioned person loses access", "The documents already stored"; the editor's node of "Writing" without the picker; MCP's text and tool descriptions; design calls 21 to 24, 41 to 43.

**Task 4a.1: the parser.** Spec first: `packages/contracts/src/mentions.spec.ts` (new: code fences, indented code, code spans, escaped labels with `]` and `\`, malformed and uppercase uuids, a mention inside link text, reference-style links, an HTML block). `packages/contracts/src/mentions.ts`: `mentionsIn(markdown) → uuid[]` (unique, in order), `mentionForm(id, label)` (the stored form with the label escaped), `MentionSource` (`comment`, `comment_with_move`, `comment_with_assignment`, `description`).

**Task 4a.2: the rows.** Spec first: `apps/api/test/mentions.e2e-spec.ts` (new: rows only for readers, not for the author, not for a disabled person or another organisation's id; a description's rows only for the ids it adds, none again on a re-save, a new row after an Undo that puts one back; `source` for a comment with a move and with an assignment in the same request and in the five minutes before, and plain `comment` for an assignment after it, with `COMES_WITH` injected in seconds (it joins `FOR_YOU_SETTINGS`, 4a owns it); text over MCP's `add_comment`, `edit_comment`, `create_issue`, `update_issue` and `post_status_update` writing the same rows); the case "a mention of a non-reader writes no row" in the same file (the For you leak table takes it over in 4c, when mentions are read). `0018_issue_mention.ts`: the table and indexes of "On save, the server", insert-only by grants, asserted in `apps/api/test/grants.e2e-spec.ts`. `apps/api/src/issues/mention-rows.ts`: `writeMentionRows(trx, { issue, project, author, ids, commentId, source })` against `readersOf(projectIdIs(project))`, called inside `CommentService.post` and `edit` (the mentions an edit adds) and the description change in `issue.service.ts`, each in its existing transaction after `mayRead`; `source` decided by looking back at the author's assignment and transition events on the issue in the same request or `COMES_WITH` before.

**Task 4a.3: the editor's node.** Spec first: additions to `issues/description-editor.spec.ts` (a stored mention parsed into the node, written back with its stored bytes in an edited paragraph, Backspace after it removing the whole atom, the caret over it as one character), `description-save.spec.ts` and `description-drawing.spec.ts` (`canonical` treating the node's element and marked's `<a href="mention:user/…">` as the same text: a block with a mention is not "Kept as Markdown"), and `description-corpus.spec.ts` (the 106 documents byte for byte, plus new documents: a mention alone, in a list item, in a table cell, beside a link, an escaped label, a mention-shaped link inside code, which stays code). A new property spec `issues/mentions-agree.spec.ts`: `mentionsIn` against marked's lexer with the mention tokenizer, over the corpus and the new fixtures, equal (design call 42). `issues/mention-node.ts`: the inline atom node (`id`, `label`), drawn as `@` and the label at 600 with no pill and no colour, following the inline Image's path; the marked inline extension on the editor's own `Marked` instance, matching the form before the link tokenizer; `description-schema.ts` registers both; `description-drawing.ts`'s `canonical` taught the node. `e2e/flows/description-fidelity.spec.ts` gains the new documents.

**Task 4a.4: drawing and MCP.** Spec first: additions to `issues/markdown.spec.ts` (the form drawn with the current name from the names map, the stored label in `wl-mention-left` when the id is not in it, never a link, no uuid in the output) and `markdown-view.spec.ts` (the map passed in from the store's people), `apps/api/src/mcp/text.spec.ts` (a mention printed "@" and the current name, or the stored label) and `tools.spec.ts` (the five tools' descriptions name `find_users` and the form). `markdown.ts`'s renderer takes the names map and draws before sanitising (design "Reading"); `markdown-view.ts` passes `IssueStore.people` as the map; `text.ts`; the tool descriptions. Styleguide: "Mentions" in `styleguide/issue-parts.ts` (in text, a person who has left), measured in `e2e/styleguide/activity.spec.ts`: weight 600, no background, no ring, `--text2` for the left one, contrast 4.5 or more in both themes.

**Task 4a.5: the flow.** New `e2e/flows/mentions-text.spec.ts`, at 1440 and 390 × 844 with touch, light and dark: a comment written over MCP as Piotr with `[@Anna K.](mention:user/<Anna's id>)` (the id read by `find_users`), stamped with the run's id; as Anna on DSP-221, the comment draws "@Anna K." with no link and no pill; Anna renamed in Organisation, the comment draws the new name; the description with a mention edited by E around it, saved by Ctrl/⌘+Enter, the stored text unchanged at the mention; axe.

**What can run in parallel.** One builder: 4a.1, then 4a.2 (API) beside 4a.3 and 4a.4 (web) if two worktrees are free inside the cap; 4a.5 on the slot. Beside delivery 1.

**i18n:** new: none a person reads (a mention is drawn as "@" and a name). Reused: none.

**Delivery 4a merge bar.** It merges when `pnpm run ci` is green (the corpus byte for byte, the agreement spec, `main-*.js` unchanged, the editor's chunk only grown), the new flow and `description-fidelity.spec.ts` passed on the slot, and the one review finds none of these:
- one byte of the 106 documents changed, or a block with a mention opening as "Kept as Markdown";
- `mentionsIn` and marked disagreeing on any fixture;
- a uuid in the DOM, or a mention drawn as a link, a pill or in colour;
- a row written for a non-reader or the author, or a second row for a re-saved description;
- `source` decided by anything but looking back at write time;
- the Link mark, `isAllowedUri`, `SAFE_HREF` or `unsafeLink` changed;
- a mention half-deleted by Backspace;
- an axe finding.
Known limits, not findings: no @ picker (4b); mentions do not reach For you (4c).

**Screenshots for the review:** DSP-221's comment and description with mentions, a renamed person, a person who has left, at 1440 and 390, light and dark; the editor with the caret beside a mention.

## Delivery 2a: For you in the shell and its page

Goal: "The mark on the sidebar's row" whole, "The page" without the pane (route, header, the two parts, the row, loading, failure, the business reader, 390, focus, motion), the rows' words of "Every sentence a person reads" for every kind delivery 1 answers, design calls 11, 12, 18, 19, 28, 32 to 36, 39, 46, 49 and 52, and design open question 4's default.

**Task 2a.1: the words.** Spec first: `session/for-you-words.spec.ts` (new, faked clock: every sentence of the design's lists for the kinds delivery 1 answers, from its acts; the joiners for one person, three acts and more, two people and more than three; the quote; "You … over MCP" and "You took it"; a visible delivery; the page's sentences). `session/for-you-words.ts`: `reasonOf(item)`, `actedLine(act)` and the page's sentences, `$localize`d, imported only by lazy code; mention kinds come in 4c.

**Task 2a.2: the probe and the mark.** Spec first: `session/for-you-probe.spec.ts` (new, faked clock: on load once the session is known, on a completed navigation at most once a minute, on `visibilitychange` to visible at most once a minute, no timer, cleared by the page, an older generation's answer dropped, a failure leaving the mark as it was) and additions to `shell/sidebar.spec.ts` (the row first under "Search or jump to", its glyph and name, current on `/for-you`, the mark named "Something new for you" when new, the folded form, no digit anywhere) and `ui/atoms/changed-mark.spec.ts` (the `label` input). `session/for-you-probe.ts`: a root signal `isNew`, `ask()`, `cleared()` bumping the generation, parsed by hand (plan call 4). `ui/atoms/changed-mark.ts` gains `label`. `ui/atoms/icon` gains the For you glyph (a person with an arrow in). `shell/sidebar.ts` and `sidebar.html`: the row and its mark; under 900 px the slim top line's icon button "For you" between the wordmark and the search button, with the mark at its top right. `app.routes.ts`: `/for-you`, lazy, `title: 'For you'`.

**Task 2a.3: the page.** Spec first: `for-you/for-you-page.spec.ts` and `for-you/for-you-row.spec.ts` (new, faked clock: the states of "The page" (loading with nothing but the header, the skeleton only after 300 ms and replaced only if seen, failed with Try again and the mark left, the calm state, Needs you's "Nothing needs you." when only follow has rows, "Older moves are in each issue's Activity." when `older`), the frozen order, the look stamped once per page entry after the whole read was drawn with its `readAt`, the visit's "since" kept for the app session and a reload starting a new one, the row's two lines and weights (600 unopened or waiting, else 400 in `--text2`), an idea's row with the Ideas glyph, the 560 px look, Enter and a click going to the issue's page (or the idea's), focus on the heading on entry). `session/for-you.client.ts` gains `read(since)` and `look(readAt)` with the contract's schema (lazy). `session/for-you-visit.ts`: the visit's "since" as `BoardVisits`. `for-you/for-you-page.ts` (host class `wl-for-you`) and `for-you/for-you-row.ts` (joins `STYLEGUIDE_SHOWS`), built from `appListRow`, `list.css`, the status glyph, `app-issue-key size="sm"`, `app-face` 16 and `relativeTime`; the rows' first draw fades in by opacity, none under reduced motion. `scripts/ui-boundaries.test.mjs`: `for-you/` in `FEATURES`. `scripts/initial-bundle.mjs` and its test: the marker `wl-for-you` out of `main`.

**Task 2a.4: principle 5.** `docs/design/design-system.md` principle 5 rewritten to the design's words ("Constraints", no counts) with one sentence naming the project list's "N assigned to you" chip as the one known exception until the owner decides; the chip and its code untouched (design call 49).

**Task 2a.5: the styleguide and the flow.** Styleguide: "For you: the row" in the new `styleguide/for-you-parts.ts` (new, opened, acted, an idea, a visible delivery, a long title and reason, at 390) and the sidebar's row with and without the mark, folded and slim; the new `e2e/styleguide/for-you.spec.ts`: no card, ring or background on a row, the mark inside the row's box, no digit, contrast 4.5 or more, both themes, 1440 and 390. New `e2e/flows/for-you.spec.ts`, at 1440 and 390 × 844 with touch, light and dark, waiting for each sign-in's and save's answer: as Piotr, a comment on Anna's DSP-221 and an assignment of a new issue to her, titles stamped with the run's id; as Anna, a navigation lights the mark, the page lists both rows in words under Needs you, the mark gone; a return to the tab after Piotr's next comment lights it again; a row's click goes to the issue's page, Back returns with the row quiet and the order kept; a reload empties On what you follow; as Olek, only ideas; as Tom, the calm state; no count anywhere (digits and number words, times and keys excepted); no sideways scroll at 390; axe on the page and the sidebar; reduced motion.

**What can run in parallel.** Two worktrees: (a) 2a.1 and 2a.3 (the page), (b) 2a.2 and 2a.4 (the shell and the document); 2a.5 after both on the slot. Beside delivery 4b, within the cap of two builds.

**i18n:** new: every sentence of the design's lists for Needs you and On what you follow except the mention ones and "Waiting on your answer since"; "You commented at {time}", "You sent it to {status} at {time}", "You changed it at {time}" (drawn from 2b on, listed here with the words file); "For you", "What needs you, and what moved on what you follow", "Since your last look, {time}.", "This is your first look.", "Needs you", "On what you follow", "Nothing needs you.", "Older moves are in each issue's Activity.", "Something new for you", "Go to For you" (the command row); the page's failure "For you could not be loaded." Reused: "J K move, ↵ opens", "Try again", the app's relative times.

**Delivery 2a merge bar.** It merges when `pnpm run ci` is green (`main-*.js` before and after in the report, grown by under 1.5 kB and only by the row, the glyph, `ChangedMark`, the slim button and the probe; `wl-for-you` out of `main`; no zod in `main`; every component style under 4 kB), the new flow and the whole styleguide passed on the slot, and the one review finds none of these:
- a digit or number word on the row, the mark, the page, its headings or the tab's title;
- the mark staying after the page was shown, lighting again from an older probe, or polled by a timer;
- a row moving, jumping or leaving during the visit, or the order changing on a return;
- a row drawn as a card, a box inside a box, a tinted or edged row, orange anywhere but the mark;
- a reason that does not match the acts (each kind of 1.3 compared with the design's sentence);
- a flash: the skeleton before 300 ms, or the rows replacing a skeleton that was never seen;
- focus on the body on entry, after Back or after a failure;
- the chip on the project list changed, or principle 5 written without naming it;
- an axe finding, a sideways scroll at 390.
Known limits, not findings: no pane, no J and K, no R (2b); no follow line (3); no mentions (4c).

**Screenshots for the review:** the sidebar with the mark, folded and slim, light and dark; the page as Anna on the seeded Monday and the next morning, Tom's calm page and Olek's, at 1440 and 390, light and dark, beside the prototype's take 1 (`http://127.0.0.1:4400/notifications/`); the skeleton after the busy delay; the failed state.

## Delivery 4b: the @ picker

Goal: "Mentions", "Writing" whole (who is offered, named not offered, keyboard, drawn in the editor, built with `@tiptap/suggestion`), design call 20.

**Task 4b.1: the picker.** Spec first: `issues/mention-picker.spec.ts` (new) and additions to `description-editor.spec.ts`: `@` opens the picker under the caret; the offered list is `IssueStore.people` (the readers), the assignee and the issue's writers first, then by name; narrowing by the start of any word, case and accents ignored; at most eight rows, the list scrolling; the people of `GET /users` (read once on the first `@` of the app session) who match and cannot read the project named on one quiet line each, the first two ("Olek B. cannot open Dispatch and is not offered."); "Nobody by that name can read Dispatch."; ↑ ↓, Enter and Tab inserting the node of 4a with the person's name as its label; Escape closing the picker only, the typed text kept and the editor open; a space after a name that matches nobody closing it. `apps/web/package.json`: `@tiptap/suggestion` pinned at 3.35.0. `issues/mention-picker.ts` (host class `wl-mention-picker`), in the editor's lazy chunk; `description-schema.ts` wires the suggestion to the node. The picker uses the app's menu panel and list look (no card inside the panel, the highlight as the command menu's).

**Task 4b.2: Escape and the holders.** Spec first: additions to `issues/issue-preview.spec.ts` and `issue-work.spec.ts`: with the picker open in the pane or the modal, Escape closes the picker only, never the field or the frame (the preview's Escape ladder yields to it as to any open field). Grep every flow and spec that presses Escape inside the description editor or a comment (invariant 10) and confirm none types `@` before it; list them in the report.

**Task 4b.3: the styleguide and the flow.** Styleguide: "Mentions: the picker" in `styleguide/issue-parts.ts` (offered rows, the not-offered line, nobody, a long name), measured in `e2e/styleguide/activity.spec.ts` (inside the editor's box with 8 px to spare at 390, no ring inside a ring, contrast). New `e2e/flows/mentions-picker.spec.ts`, at 1440 and 390 × 844 with touch, light and dark: as Piotr on DSP-221, `@an` in a comment offers Anna K., Enter inserts her, ⌘/Ctrl Enter posts, the stored body holds the form with her id (read over the API); `@ol` names Olek B. as not offered; Escape keeps `@ol` as text; Backspace after a mention removes it whole; the same in the description by E; the same in the pane; axe with the picker open.

**What can run in parallel.** One worktree; beside 2a or 2b.

**i18n:** new: "People who can read {project}", "{person} cannot open {project} and is not offered.", "Nobody by that name can read {project}.". Reused: the editor's sentences.

**Delivery 4b merge bar.** It merges when `pnpm run ci` is green (`wl-mention-picker` in the editor's chunk only, neither `main` nor a view's chunk; the corpus unchanged), the new flow and the whole styleguide passed on the slot, and the one review finds none of these:
- a person offered who cannot read the issue's project, or a reader not offered;
- Escape in the picker closing the field, the pane or the modal, or losing the typed text;
- a half mention left by any key;
- the picker as a box inside a box, ringed, or orange anywhere but the caret;
- focus on the body after the picker closes;
- the picker's code outside the editor's chunk;
- an axe finding.
Known limits, not findings: mentions do not reach For you (4c).

**Screenshots for the review:** the picker open in a comment and in the description, with the not-offered line and with nobody, at 1440 and 390, light and dark; the posted comment.

## Delivery 2b: the pane on For you

Goal: "The page"'s walking, R, "What an act in the pane does to the row" (without F and X), loading in the pane, "Keyboard"'s rows for J, K, Space, Alt-click, Enter, Escape and R; design calls 14 and 15.

**Task 2b.1: the pane.** Spec first: additions to `for-you/for-you-page.spec.ts`: the page provides `PreviewGesture` and hosts `@defer (when peek(); prefetch on idle) { <app-issue-preview [frame]="'pane'" … /> }` exactly as `issues/issue-list-page.html` does, with the `@loading` block; the walk order the frozen order (Needs you, then On what you follow); a plain click, Space and Alt-click opening the pane; J and K walking; Enter to the issue's page; Escape's ladder as the preview's; `?peek` carried in the address; under 900 px no pane. `scripts/ui-boundaries.test.mjs`: the door `for-you/for-you-page.ts → issues/issue-preview.ts`, with a refused neighbour (another `for-you/` file importing it).

**Task 2b.2: the rows in place.** Spec first: additions to `for-you/for-you-page.spec.ts` and `for-you-row.spec.ts`: opening a row makes it quiet; the pane's `changed(Issue)` turning the row's line into "You commented at 09:41", "You sent it to Ready for QA at 09:42" or "You changed it at 09:42" in place, telling a comment from a status from another change by the issue it carries against the one drawn; the row never moves, the list never read again during the visit; no toast after a comment (design call 15); the row's colour fade by the app's text fade, nothing moving.

**Task 2b.3: R.** Spec first: additions to `for-you/for-you-page.spec.ts` and `commands/page-keys.spec.ts` (R through `opensOnKey` on the page's holder; nothing in a field, a menu or a dialog; a spec that fails when two holders claim one key, design call 51). R with the pane open puts the caret in the pane's comment composer as the "Comment" verb opens it; ⌘/Ctrl Enter posts and focus returns to the pane's title heading; Escape in an empty composer returns focus to the pane, never closing it on the same key. Grep every flow and spec for R and for the comment verb's focus (invariant 10).

**Task 2b.4: the flow.** `e2e/flows/for-you.spec.ts` grows, at 1440, 1100 with the pane and 390 × 844 with touch, light and dark: as Anna after Piotr's acts (stamped), a click opens the pane on the first row, J and K walk in the frozen order, each walked row turning quiet in place (its box unchanged: `moving()` sees nothing); R, typing, ⌘/Ctrl Enter: the row says "You commented at …", no toast, focus on the pane's title; Send to in the pane: "You sent it to …"; Escape closes the pane, focus on the row; at 390 a tap goes to the page and Back returns to the visit; axe with the pane open; reduced motion.

**What can run in parallel.** One worktree; beside delivery 3.

**i18n:** new: none (the act lines were listed in 2a). Reused: the preview's sentences, "J K move, ↵ opens".

**Delivery 2b merge bar.** It merges when `pnpm run ci` is green (`main-*.js` unchanged; the preview's chunk not pulled into the page's), the grown flow, `preview-list.spec.ts` and the whole styleguide passed on the slot, and the one review finds none of these:
- the pane differing from the issue list's pane in its box, head, edges or behaviour;
- a row moving, jumping, leaving or re-sorting after any act in the pane;
- an act's line wrong for its act, or a toast after a comment;
- R answering outside the page's holder, or Escape closing the pane from the composer on the same key;
- focus on the body after a walk, a post, a close or a failure;
- a width, height or layout animated;
- an axe finding.
Known limits, not findings: no F and no follow line (3); no X (4c).

**Screenshots for the review:** For you with the pane on DSP-221 at 1440 and 1100, light and dark, beside the prototype's take 1; a row after each act line; the 390 page after Back.

## Delivery 3: following

Goal: "Following" whole, the follow rows of the involvement table, F, the command verb, "MCP" (`get_for_you`, `get_issue`'s line); design calls 16, 25, 31, 40 (the `waiting` field, null until 4c), 55, and plan calls 9 and 10.

**Task 3.1: the table and the routes.** Spec first: `apps/api/test/for-you-follow.e2e-spec.ts` (new: each involvement row and its `why`; `PUT` with `follow`, `stop` and `default`; a stop holding through a later comment of P's, Needs you still reaching; an issue taken off P heard once then not followed; resolved before the horizon not followed; `waiting` null) and the leak cases (`access-leaks.e2e-spec.ts` gains `GET` and `PUT /issues/:key/follow`; `grants.e2e-spec.ts` the new grants). `0019_issue_follow.ts`: `issue_follow (user_id, issue_id, state, changed_at, primary key (user_id, issue_id))` with its grants, and `issue_seen.released_at` with `update (released_at)` (design call 50; first used in 4c). `follow.service.ts` and `follow.controller.ts`. `classify.ts` and the read gain the hand-follow and stop branches of step 2.

**Task 3.2: the line and F.** Spec first: `issues/follow-line.spec.ts` (new) and additions to `issues/issue-header.spec.ts`, `issue-work.spec.ts` (the line in the three holders; a failed follow read draws no line and never fails the issue), `ideas/idea-sections.spec.ts` (the projected slot), `commands/page-keys.spec.ts` (F per holder), `for-you/for-you-page.spec.ts` (F on the open issue in the pane, else the focused row; the row's "You stopped following it" and "You follow it again" in place). `issues/follow-line.ts`: "You follow it: …" or "You do not follow it.", then the toggle (a ghost button with the eye glyph, "Following" pressed or "Follow", the F cap beside it outside the button). `IssueStore` reads `GET /issues/:key/follow` in its parallel batch; `issue-header.ts` draws the line under the status row; `issue-work.ts` projects it into `idea-sections.ts`'s slot for ideas (plan call 10). A toggle shows the toast with Undo. `commands/command-registry.ts`: `VerbId` gains `follow`; `shell/command-rows.ts` the rows. `issues/testing.ts` gains the follow route; specs brought in line (plan call 3). `issues/issue-page-frozen.spec.ts`'s snapshot regenerated in this diff with the reason "the follow line".

**Task 3.3: MCP.** Spec first: additions to `apps/api/src/mcp/tools.spec.ts` and `text.spec.ts`, and to `for-you-leaks.e2e-spec.ts` (a token limited to projects on `get_for_you`). `get_for_you` (read-only, never stamping): "Needs you:" and "On what you follow:", one line per issue with key, title, the sentence in English built from the acts in `text.ts`, the time; `get_issue`'s follow line.

**Task 3.4: the flow.** New `e2e/flows/following.spec.ts`, at 1440 and 390 × 844 with touch, light and dark: as Tom on DSP-221 (he reported it): "You follow it: you reported it."; F: "You do not follow it.", the toast with Undo, Undo back; the same line and F in the issue list's pane and the board's modal; on IDEA-3's page under the title; on For you with the pane, F on a row: "You stopped following it" in place; Piotr's next comment: no row for Tom on his next look; axe.

**What can run in parallel.** One worktree, 3.1 and 3.3 (API) then 3.2; beside delivery 2b.

**i18n:** new: "You follow it: you are assigned.", "… you own it.", "… you reported it.", "… you raised it.", "… you wrote on it.", "… you were mentioned.", "… you chose to follow it.", "You do not follow it.", "Following", "Follow", "You no longer follow {key}.", "You follow {key}.", "You stopped following it", "You follow it again", "Follow {key}", "Stop following {key}". Reused: "Undo".

**Delivery 3 merge bar.** It merges when `pnpm run ci` is green (`main-*.js` unchanged; `issue-header.ts`'s style under 4 kB, its size before and after in the report), the new flow, `preview-list.spec.ts`, `preview-board.spec.ts`, `ideas-page.spec.ts` and the whole styleguide passed on the slot, and the one review finds none of these:
- the line or the toggle different in the page, the pane, the modal or the idea's head, or anywhere else (the frame's head, rows);
- a stop undone by a later comment or mention, or Needs you silenced by a stop;
- the cap inside the button, a ring inside a ring, orange on the toggle;
- a failed follow read failing the issue;
- `get_for_you` stamping anything, or showing a project outside a token's limit;
- the frozen snapshot changed beyond the follow line;
- an axe finding.
Known limits, not findings: `waiting` is always null until 4c.

**Screenshots for the review:** the follow line on DSP-221's page, in the pane, in the modal and on IDEA-3's page, following and not, at 1440 and 390, light and dark; the toast; For you's row after F.

## Delivery 4c: mentions reach and wait

Goal: the mention rows of the reach table, "Which mentions wait" (rule (c)), "Answered", the release, X, "Waiting on your answer since", `waiting` on the follow read, "Nothing to answer" beside the comment; design calls 30, 40, 43, 48, and design open question 1's default.

**Task 4c.1: the rule and the read.** Spec first: `apps/api/src/for-you/waits.spec.ts` (new: `WAITING_SOURCES` and `waitsFor` for each source under rule (c)) and additions to `for-you-read.e2e-spec.ts`, the rule's cases titled `rule (c): …`: a comment mention waiting through an open, answered by a comment, a status change and a field change, not by a rank; answered by an act with P's token over MCP (shown as "You … over MCP" too); a comment mention with a move waiting; with an assignment clearing when opened; a description mention clearing when opened; a mention whose comment was deleted or edited away not reaching; the carry-over of a waiting mention to the next look; asks first in Needs you; and to `for-you-leaks.e2e-spec.ts` (a mention of a person who has since lost access). `apps/api/src/for-you/waits.ts` (plan call 1, the code as the design writes it); `classify.ts` gains the mention branches with `WAITING_SOURCES` as a parameter; the read's `needs_src` and follow involvement gain `issue_mention`; `ForYouItem.waits`; `GET /issues/:key/follow`'s `waiting` from the same rule, and its `why` gains "you were mentioned" from `issue_mention` (`follow.service.ts`, with cases added to `for-you-follow.e2e-spec.ts`); `get_for_you`'s English in `mcp/text.ts` gains the mention kinds and "waiting on your answer" (with cases in `text.spec.ts` and `tools.spec.ts`), so nothing of delivery 3 is left stale.

**Task 4c.2: the release.** Spec first: additions to `for-you-read.e2e-spec.ts` (released and its Undo writing `previous` back exactly; released only where a mention waits) and `access-leaks.e2e-spec.ts` (`POST /issues/:key/release` and `/release/undo`). `seen.service.ts`: `release` and `undo`; the routes.

**Task 4c.3: the web.** Spec first: additions to `session/for-you-words.spec.ts` (the mention sentences and "Waiting on your answer since {time} · …"), `for-you/for-you-page.spec.ts` (an opened waiting row's line, its "Nothing to answer" button, X on the open issue or the focused row only where a mention waits, the toast with Undo, the row's "You said there was nothing to answer at …" in place; a comment in the pane answering), `issues/comment-entry.spec.ts` ("Nothing to answer" beside the comment whose id matches `waiting.commentId`, in the three holders), `commands/page-keys.spec.ts` (X), `shell/command-rows.spec.ts`. The words, the button (a quiet line button, no ring inside a ring), X through `opensOnKey`, the command row. Grep every flow and spec for X (invariant 10).

**Task 4c.4: the flow.** `e2e/flows/for-you.spec.ts` grows: as Piotr, a comment on DSP-221 asking "@Anna K." a question (stamped); as Anna, the row under Needs you first, "Piotr mentioned you: “…”"; opened in the pane, the row says "Waiting on your answer since …" with "Nothing to answer"; a new app session (the next look) keeps it; R and ⌘/Ctrl Enter answer it, the row says "You commented at …", and the next look drops it; a second mention released by X, the toast's Undo bringing it back; "Nothing to answer" beside the comment on DSP-221's page; a description mention cleared by opening; axe; reduced motion.

**What can run in parallel.** One worktree (4c.1 and 4c.2, then 4c.3); delivery 5's build beside it.

**i18n:** new: "{X} mentioned you: “{q}”", "{X} moved it to {status} and mentioned you: “{q}”", "{X} assigned it to you and mentioned you: “{q}”", "{X} mentioned you in the description", "Waiting on your answer since {time} · {X} mentioned you: “{q}”", "Nothing to answer", "You said there was nothing to answer at {time}", "Nothing to answer on {key}." (toast), "Nothing to answer on {key}" (command row). Reused: "Undo".

**Delivery 4c merge bar.** It merges when `pnpm run ci` is green (`main-*.js` unchanged), the grown flow, `following.spec.ts`, `mentions-text.spec.ts` and the whole styleguide passed on the slot, and the one review finds none of these:
- whether a mention waits decided anywhere but `WAITING_SOURCES` (a second list, a condition in SQL or the web, a hard-coded source);
- a comment mention cleared by opening, or a description mention waiting;
- an answer not clearing a wait, or a rank or an import clearing it;
- the release's Undo not restoring exactly;
- "Nothing to answer" offered where nothing waits, or drawn beside the wrong comment;
- a mention reaching someone who cannot read the issue now;
- a row moving after X;
- `get_for_you` or the follow line's `why` not saying a mention that the page says;
- an axe finding.
Known limits, not findings: open question 1's other answers (one line each).

**Screenshots for the review:** For you with a waiting row, before and after opening, after X and after an answer; "Nothing to answer" beside the comment on DSP-221's page and in the pane; at 1440 and 390, light and dark.

## Delivery 5: the foot line and N

Goal: "The foot line on the work (built last)" whole, N and "Next for you", the documents; design calls 26, 27 and 47. It merges last (the owner's decision 4).

**Task 5.1: the views' read.** Spec first: additions to `issues/board.store.spec.ts`, `issue-list.store.spec.ts`, `backlog.store.spec.ts`, `ideas/ideas.store.spec.ts`: each reads `GET /me/for-you?project=<key>` with its own data (in its existing batch, again when it reads again; the Ideas list with the key of the Ideas the person has open), keyed by issue; a failed read draws no foot line and never fails the view. `session/for-you.client.ts` gains `forProject(key)`.

**Task 5.2: the line.** Spec first: `issues/foot-line.spec.ts` (new) and additions to `board-card.spec.ts`, `issue-row.spec.ts`, `ideas/idea-row.spec.ts`, `session/for-you-words.spec.ts` (the verb phrase capitalised, "· {X} · {time}", "Waiting on your answer since Friday · Piotr", "You … over MCP · {time}"). `issues/foot-line.ts`: the line from `session/for-you-words.ts`; on a board card it replaces the `.last` line while the card has a Needs-you item (the face first, the changed mark and the since-line untouched); on issue list and backlog rows a second line in the title cell, 13 px `--text2` with the verb phrase at 600; on an Ideas row under the owner's line (`ideas/idea-row.ts` draws it from a `string | null` input, so `ideas/` imports nothing of `issues/`).

**Task 5.3: N.** Spec first: additions to `board-page.spec.ts`, `issue-list-page.spec.ts`, `backlog-page.spec.ts`, `ideas/ideas-page.spec.ts`, `commands/page-keys.spec.ts`, `shell/command-rows.spec.ts`: N moves to the next card or row with a foot line in the view's order, opening it in the view's frame when one is open, else focusing it; past the last, the toast "Nothing else needs you here." with Open to For you; the command row "Next for you"; the board's J unchanged. Grep every flow and spec for N (invariant 10).

**Task 5.4: the documents.** `README.md` (For you in the feature list: the row and its mark, the page, the pane, following, mentions, the foot line); `docs/design/design-system.md` (the For you row, the row, the follow line, the mention, the picker and the foot line in the component table); the design's "As built" notes (every difference from the design, the EXPLAIN numbers, `main-*.js` before 1 and after 5, the open questions as they stand).

**Task 5.5: the flow.** New `e2e/flows/foot-line.spec.ts`, at 1440 and 390 × 844 with touch, light and dark: as Anna after Piotr's mention and Jan's assignment (stamped), the board card says "Mentioned you · Piotr · …" in place of its last-change line, the changed mark still at its corner; the issue list and the backlog rows the same line under the title; an Ideas row with an At risk update; N walks them and opens the frame when one is open; past the last, the toast with Open; no foot line for what merely moved; axe.

**What can run in parallel.** Two worktrees: (a) 5.1 and 5.2, (b) 5.3 and 5.4; 5.5 on the slot. The build may run beside 4c; 5 rebases onto 4c before its review.

**i18n:** new: "Nothing else needs you here.", "Open", "Next for you", the foot line's capitalised verb phrases as the design's list writes them. Reused: every sentence of the words file.

**Delivery 5 merge bar.** It merges when `pnpm run ci` is green (`main-*.js` unchanged), the new flow and every For you flow (`for-you`, `following`, `mentions-text`, `mentions-picker`), `board.spec.ts`, `preview-board.spec.ts`, `ideas-row.spec.ts` and the whole styleguide passed on the slot, the documents written, and the one review finds none of these:
- the foot line on what merely moved, or different words on two views for one item;
- the board's changed mark, since-line, "Next changed" or J changed;
- a foot line missing for a Needs-you item of the view's project (no cap on `?project=`);
- N crossing views, or a button added for it;
- a second line that makes a card or row a box inside a box, or orange on it;
- a document naming a real company, person or product, or saying how the work was written;
- an "As built" note missing a difference the deliveries made;
- an axe finding.
Known limits, not findings: the open questions' other answers, unless the owner has chosen one by then.

**Screenshots for the review:** the board, the issue list, the backlog and Ideas with foot lines, at 1440 and 390, light and dark, beside the prototype's take 1; N's toast.

## Open for the owner

The design's four open questions, each built as its recommendation unless he says otherwise; none has to be answered before delivery 1 starts.

1. **Which mentions wait** (4c): built, rule (c): a comment mention waits until he answers or says "Nothing to answer"; a description mention, or one with an assignment, clears when opened. Changing it is one line of `WAITING_SOURCES` and its spec.
2. **"Moved it to Review and mentioned you"** in place of "asked for your review" (2a on rows, 5 on cards): built, the status's own name.
3. **Work he cannot read that delivers his idea** (1): built, never reaches For you; the hidden share stays on the idea's page.
4. **The project list's "N assigned to you" chip** (2a): built, kept and named in principle 5 as the one known exception; its removal is its own small change.

## Not in this plan

What the design lists under "Non-goals" and "Later": email, chat and push; quiet hours and settings; live updates; snooze, Done and "mark all read"; a follow list on the issue; following a project, an epic or a board; mentions of teams; bare `@Name` turned into mentions; issue references in the reserved form; a custom field of type user reaching its person; the morning letter.

## What the owner looks at first

- After 1: nothing; the EXPLAIN numbers in the PR.
- After 4a: a comment his assistant wrote with a mention, drawn with today's name.
- After 2a: the For you row and its mark after someone else's comment; the page as his Monday.
- After 4b: @ in a comment and the "cannot open" line.
- After 2b: J and K down For you with the issue beside it; R and a reply; the row going quiet in place.
- After 3: "You follow it: …" on an issue, in the pane and the modal; F and Undo; his assistant answering "what needs me".
- After 4c: a question in a comment still waiting the next morning; X (open question 1).
- After 5: the board's cards saying what needs him; N; the README's lines.

## Review checklist (every delivery)

- The delivery's merge bar, item by item, and invariants 1 to 11.
- The builder's report shows its flow files and the whole styleguide green on its own slot, and the specs it brought in line for a changed gesture or a new background request.
- The leak tables gained a case for every new read and route.
- `main-*.js` before and after in the report, measured afresh; `wl-for-you` and `wl-mention-picker` out of `main`; no zod in `main`; every component style under 4 kB.
- The flow files of earlier deliveries green beside the new one.
- Light and dark, 1440, 1100 (with a pane) and 390, reduced motion, axe with no rule off, no sideways scroll at 390.
- Every new sentence `$localize`d and in the delivery's i18n list; no count; orange only on the mark and the caret.
- The mention rule only in `WAITING_SOURCES`; the classification only in `classify.ts`.
- Focus never on the body after an open, a walk, an act, a toast, an Undo or a failure.
- Invented data only; no real company, person or product names; prose not hard-wrapped.
