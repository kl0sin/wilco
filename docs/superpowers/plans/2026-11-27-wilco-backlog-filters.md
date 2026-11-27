# wilco filters on the backlog: implementation plan (2026-11-27)

**Design:** `docs/superpowers/specs/2026-11-27-wilco-backlog-filters-design.md` (the owner's answer of 2026-11-27, "try to implement it as you see fit, according to your recommendation", with a builder's check of the same day folded in). Its sections are cited by name ("What the code has today", "What the API answers", "The web: the page", "The web: both panes, one filter", "The web: Grouped by epic under a filter", "The web: One list and the sprints under a filter", "Moves under a filter: one rule", "Rows that stop matching", "The web: every state", "Constraints", "Verification") and its tables and sentences are not repeated where a citation is enough; every sentence the page says is copied from the design, never rewritten. Where this plan and the design differ, the design wins, except for the points under "Calls made while writing", which settle what the design leaves open or what the code forces; any other difference the developer finds is reported, not decided. There is no prototype: the design's text sketches and the board and the issue list as built are the reference the reviewer compares against.

**Branch and base.** The design was read on `docs/next-designs` at 8f1b2f3, which is `main` with epics deliveries 2 and 3 (the tag everywhere, the backlog grouped by epic) built and waiting to merge. Delivery 1 is cut from `main` at or after 8f1b2f3, which holds epics deliveries 2 and 3; the paths and lines this plan cites are that tree's. Three deliveries, strictly one after another. Each is built on a branch cut from `main` after the previous merge (the names are the controller's call), so each review sees one delivery's diff. Each then goes: its new specs and flow file run until green; one review against the merge bar written below for it; one fix pass; its flow file once more; one full CI run (`WILCO_E2E_CHANNEL=chrome pnpm run ci`) in the main checkout; a fast-forward merge into `main` by the controller. The merge bar of each delivery is fixed here, before its review starts; a finding outside its bar is a follow-up item, not a reason to hold the merge. No delivery is split during its review. Each leaves the app whole: after 1 the API answers a key no one sends yet, after 2 the store and the menus take a filter no page gives yet, after 3 the backlog has the bar.

**One job at a time.** This machine runs one heavy job at a time: one compose stack, one PostgreSQL (`wilco_test`, `wilco_e2e`), ports 3000 and 3100, and a full CI that takes the whole machine. So there are no parallel worktrees in this plan: one developer builds one delivery's tasks in the order written, in one worktree. API end-to-end specs, browser flows, the styleguide project and the full CI run each only when nothing else heavy runs; the developer asks the controller before starting a browser flow or the full CI. Contracts specs, web unit specs and the type check are light and run any time.

**Global constraints:** the conventions of `/path/to/wilco/.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/constraints.md`, `implementer-protocol.md` and `reviewer-protocol.md` (Node through nvm, specs first with the failing run kept for the report, prettier on changed files, no commits by the developer, prose never hard-wrapped, invented data only: Dispatch DSP, Depot floor DPF, Anna K., Piotr, Jan S., Tom R., Maja W., Olek B.; the fixtures `apps/api/test/support/fleet.ts`, `apps/web/src/app/issues/testing.ts`, `session/testing.ts` and `api/testing.ts` are reused as code); every behaviour pinned by today's specs and flows stays unless a task below lists the expectation it changes; tokens only; light and dark; 390 px; reduced motion; axe in flows with no rule switched off; budgets (initial bundle warning 396 kB, about 394.3 kB today; `anyComponentStyle` 4 kB is an error); `$localize` or `i18n` for every string, reusing sentences that exist; the breakpoints are only `(width < 640px)` and `(width < 900px)` (`scripts/tokens.test.mjs`), plus `(pointer: coarse)` and `(hover: none)`. **Allowed edits of documents:** `README.md`, `docs/design/design-system.md` and the design's "As built" notes, in delivery 3 only; nothing else under `docs/superpowers/specs/`.

**Commands the deliveries use.** Contracts: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && pnpm --filter @wilco/contracts test`. API end-to-end against PostgreSQL: `pnpm --filter @wilco/api test:e2e -- test/epics-read.e2e-spec.ts` (change the file; `127.0.0.1`, never `localhost`, in any database address a test builds). Web unit specs: `pnpm --filter @wilco/web exec ng test --watch=false --include='src/app/issues/backlog*.spec.ts'` (change the pattern; jsdom: no layout). Styleguide: `pnpm --filter @wilco/e2e exec playwright test --project styleguide`. One flow file on the real stack: `scripts/e2e.sh flows/backlog-filters.spec.ts`. Bundle: `pnpm --filter @wilco/web run build` then `node scripts/initial-bundle.mjs apps/web/dist/web/browser`. Everything: `pnpm run ci`.

## Why three deliveries

The design's build order has three steps; each is one story a reviewer can judge against one question, and the app is whole after each:

1. **The API: the epics list takes `epic`.** After it, `GET /projects/:key/epics?epic=DSP-180&epic=DSP-193` answers only those epics. Review question: does the key keep every existing rule of the list (membership, order, counts, paging) and match nothing, never refuse, for any key that is not this project's live epic?
2. **The store and the moves take a filter, inert.** After it, `BacklogStore`, `placement.ts` and `backlog-messages.ts` read and move correctly under a filter, proven by unit specs; the page passes none, so the app is word for word as before. Review question: can any read or move under a filter mix two filters, drop a move, land somewhere its words did not say, or change one unfiltered word?
3. **The page.** After it, the backlog has the board's bar and Showing line, both panes narrowed, every state of the design, the flow, the documents. Review question: are the bar, the pills, the menus, the Showing line and the empty sentences the board's and the list's parts in the same places, and is every state the design lists there at 1440 and 390, light and dark?

Delivery 1 is small; it stays alone because it is the only one that needs the API end-to-end suite and its review is a different reading (SQL and contracts). Delivery 2 is the risky logic, reviewed against unit specs with no UI noise; delivery 3 is what the owner sees.

| Delivery | What a person can do after it | Size (estimate) | Build time (estimate) | Review time (estimate) |
|---|---|---|---|---|
| 1 | nothing new on screen; the epics list answers given epics | S, about 200 lines changed (about 40 code, 160 tests) | 1.5 hours | 0.5 hours |
| 2 | nothing new on screen; the store and the menus are ready for a filter | M, about 750 lines (about 300 code, 450 specs) | 5 hours | 1.5 hours |
| 3 | filter the backlog by text, epic, type, assignee, priority and label, in both views, and plan under the filter | L, about 1,050 lines (about 400 code and styles, 650 specs, styleguide, flow and documents) | 7 hours | 2 hours plus the browser comparison |

Build time is one developer's time from the branch to a green run of the delivery's own specs and flow, before review; the full CI run and the review come on top. Total: about 2,000 lines, 13.5 hours of build, three CI runs.

## Calls made while writing

Each binds the deliveries below; the design leaves it open, or the code forces it.

1. **Three deliveries, not one.** The design first said one delivery; the check's four deliveries split the page from its flow, which leaves a page merged with no browser proof. Three keeps each review on one question and puts the flow with the page it proves.
2. **The empty sentence is one string.** "Nothing matches these filters." moves from `issue-list-page.ts` (`NOTHING`) to `filters.ts` as an exported constant in delivery 2, and the issue list imports it from there; its `$localize` id is unchanged, so no translation is lost.
3. **The filter generation lives in the store** as a private counter beside `run` and `reloads`, bumped by the store's one new entry for a filter change (`filter(filters)`, which queues `reload` on `this.queue`); the page never sees the number, only a `shownRevision` signal that changes when an answer with a new filter is painted. The page's Undo check (design, "A filter change ends a standing Undo with its toast") compares the revision at the move with the revision now.
4. **Filters reach placement and messages as one boolean**, `filtered`, never the `Filters` object: `menuMoves`, `samePlace`, `placeForStep`'s callers, `dragWords`, `joinSentence`, `backSentence` and the edge sentences change only on whether a filter is on. With `filtered` false (the default parameter) every function answers what it answers today, so delivery 2's existing specs pass unchanged.
5. **The styleguide sample** goes in `apps/web/src/app/styleguide/planning-parts.ts` (which already shows `BacklogList` and `SprintCard`) as one section "Backlog Showing line", and its measures in a new `e2e/styleguide/backlog-filters.spec.ts`; `issues/backlog-filters.ts` joins `FEATURES` in `scripts/ui-boundaries.test.mjs`.
6. **The flow is one new file**, `e2e/flows/backlog-filters.spec.ts`, so the review runs only it; `backlog.spec.ts` and `epics-backlog.spec.ts` are not edited.
7. **No demo seed change.** Dispatch's four epics, Anna K.'s and Piotr's issues, the bugs and the `depot` label already make every filter show something; the flow builds any extra row it needs (a filtered-empty sprint, hidden rows between two shown ones) through the API in its own setup.

## Invariants every delivery keeps

A reviewer refuses a delivery that breaks any of these, whatever else it does.

1. **One order, never filtered by the web.** Every list shown is the server's walk of the one order with one filter; the web never filters, sorts or pads loaded rows.
2. **One filter per list.** Every one-list read (Show more, read back, a group's Try again, a fold opened, "Show more epics") carries the filter of the lists shown (`shown`), never the address's while they differ; an answer sent before a filter change and answered after it is dropped, and its clean-up does not clear a newer request's mark.
3. **No move lost.** A filter change never goes through `load()` and never bumps `run`; moves waiting in the queue are sent, then the filtered read.
4. **Every move names its anchor under a filter, and lands there.** The request is the row of the design's gesture table, and the ghost and toast say the row it is anchored to; unfiltered, every word is today's.
5. **Undo is the server's.** Undo sends the move's own request as today; no filter changes what it puts back.
6. **No counts.** No number of matching issues anywhere: not on a pill, a list, a group, a sprint, "Show more" or the Showing line.
7. **Consistency between views.** The bar is `app-filter-bar` wired as on the board; the Showing line is the board's parts and rules; the empty sentence is the issue list's string; toasts and menus are the app's. No box inside a box, no outline, no tint, edge, gradient or glow; orange only where the app already uses it.
8. **Nothing in the main chunk;** the initial bundle's size before and after is in delivery 3's report, unchanged.
9. **Tokens only, 390 px, both themes, reduced motion, axe clean,** and every new string localised.

## Existing code to reuse (do not re-implement)

| Need | Reuse | Path |
|---|---|---|
| Key parsing | `parseIssueKey` | `apps/api/src/issues/issue-key.ts` |
| The epics list query | `epicList` and its conditions | `apps/api/src/issues/epic-rows.ts` |
| Repeated filter values | `repeated(FILTER_VALUE.epic)`, as `issueListQuery.epic` | `packages/contracts/src/mcp.ts`, `issues.ts` |
| API test support | `startFleet`, `createIssue`, `ownerAccess`, `client`, `rows` | `apps/api/test/support/*.ts` |
| The filter model | `Filters`, `parseFilters`, `filterParams`, `filterPairs`, `matches`, `summary`, `oneEpic`, `hasFilters` | `apps/web/src/app/issues/filters.ts` |
| The bar and its choices | `app-filter-bar`, `FilterChoices` | `issues/filter-bar.ts`, `issues/filter-choices.ts`; wiring as `board-page.html` and `board.store.ts` |
| The Showing line's parts | `app-result-summary`, `app-epic-shown`, the board's `.summary` rules, `UPDATE_FAILED`'s pattern | `ui/atoms/result-summary.ts`, `issues/epic-shown.ts`, `issues/board-page.css`, `issues/board-page.ts` |
| Reading the address | `toSignal(route.queryParamMap)`, `router.navigate([], { queryParams: { ...filterParams(f), status: null, sprint: null } })` | `issues/board-page.ts` (`params`, `navigate`) |
| A shown filter and its refresh | `shown`, `refreshing`, `updateFailed`, `againUpdate` | `issues/issue-list-page.ts`, `issues/board.store.ts` |
| Created and hidden | "Created DSP-284. It is hidden by your filters." and its spec | `issues/issue-list-page.ts` |
| Lists, moves, menus | `listPath`, `reload`, `enqueue`, `readBack`, `merge`, `menuMoves`, `samePlace`, `placeForStep`, `placeForDrop` | `issues/backlog.store.ts`, `issues/placement.ts` |
| Words | `dragWords`, `joinSentence`, `backSentence`, the edge sentences | `issues/backlog-messages.ts` |
| Toast with Undo | `ToastService.show(text, 'done', undefined, { label, run })`, `withdraw()` | `toasts/toast.service.ts`, `issues/backlog-page.ts` (`offerUndo`, `withdrawUndo`) |
| The quiet line with a link-look button | `.epics-failed` | `issues/backlog-page.css` |
| Flow helpers | `checkAccessibility`, `moving`, `createIssue` | `e2e/accessibility.ts`, `e2e/motion.ts`, `e2e/issues.ts` |

## Delivery 1: the epics list takes `epic`

Goal: "What the API answers", "One change to the epics list". Nothing else.

**Task 1.1: the contract.** Spec first: additions to `packages/contracts/src/mcp.spec.ts`'s `describe('epicListQuery')`: `epic` absent (as today), one key, `none`, twenty values kept in order, twenty-one refused, a single value given as a string becomes a one-value list (as `issueListQuery` does), an unknown key beside it still refused (strict). Then `epicListQuery` in `packages/contracts/src/mcp.ts` gains `epic: repeated(FILTER_VALUE.epic)`; `EpicListQuery` follows.

**Task 1.2: the query.** Spec first: additions to `apps/api/test/epics-read.e2e-spec.ts` (a new `describe('the epic key')`), using Dispatch with 25 epics made in its setup:
- `?epic=DSP-180&epic=DSP-193` answers only those two, in rank order, with counts equal to a direct count;
- an epic beyond the first twenty (`?epic=<the 23rd>`) is answered alone, with `nextCursor` null;
- `none`, `DSP-99999`, `dsp-180x`, a deleted epic's key, a standard issue's key, `DPF-12` (another project's live epic) each answer an empty list with 200, never 422 or 404;
- a done epic with no open child is not answered even when named; one with an open child is;
- twenty-one values answer 422 with the field `epic`;
- `epic` with `text` (both apply) and with `cursor` and `limit=1` (pages through the named epics only);
- with no `epic`, every existing case of the file passes unchanged.
Then `epicList` in `apps/api/src/issues/epic-rows.ts`: from `epic`, keep the values that `parseIssueKey` parses with this project's key prefix, take their numbers, and add `issue.number = any($numbers)` beside the existing conditions (an empty list of numbers matches nothing) (`.$if(epic !== undefined, …)`, as `text`).

**Task 1.3: the backlog reads with each key.** Spec first: additions to `apps/api/test/backlog-read.e2e-spec.ts`: `GET /projects/DSP/issues?sprint=backlog` with each of `text`, `type`, `assignee` (`me` and an id), `priority`, `label`, `epic` (a key, `none`) alone, then three together, then `epic=<key>` with `type` and `assignee`, each walked page by page (`limit=2`) to the end, gives exactly the matching backlog rows in the one order, once each; the same for `sprint=<a planned sprint's number>`. No code change is expected; a failure is reported, not worked around.

**Browser check.** None on screen changes. The developer runs `e2e/flows/epics-backlog.spec.ts` once on the real stack to show the grouped backlog still loads its epics (the request without `epic` is unchanged). Screenshots for the reviewer: none.

**i18n:** none. **README:** none.

**Delivery 1 merge bar.** It merges when `pnpm run ci` is green on the branch, the specs of tasks 1.1 to 1.3 are written (the failing run kept) and pass, every existing spec passes unchanged, and the one review finds none of these:
- a key that is not this project's live epic answered, or refused instead of matching nothing;
- an epic answered that the unfiltered list would not answer (membership, done with no open child);
- the order, the counts or the cursor differing from the unfiltered list's for the same epics;
- any change to an answer without `epic`.
Known limits, not findings: the web sends no `epic` yet.

## Delivery 2: the store and the moves take a filter, inert

Goal: the store's part of "What the API answers" (the table of requests), "Which filter a read carries", "Rows that stop matching", and the words and menus of "Moves under a filter: one rule" and "Edge sentences", all behind a filter the page does not give yet.

**Task 2.1: the store reads with a filter.** Spec first: additions to `apps/web/src/app/issues/backlog.store.spec.ts`, a new `describe('under a filter')`:
- `listPath` with `filters` `{ type: ['Bug'], assignee: ['me'], epic: ['DSP-180'] }`: One list's backlog is `?sprint=backlog&type=Bug&assignee=me&epic=DSP-180` (keys in `FILTER_KEYS` order through `filterPairs`), a planned sprint's `?sprint=15&…&limit=100`, a group's `?sprint=backlog&epic=DSP-193&type=Bug&assignee=me&limit=20` (its own epic, never the filter's), "No epic"'s `epic=none&…&limit=50`;
- the grouped load sends `GET /epics?limit=20&epic=DSP-180&epic=DSP-193` with the filter's keys, and with none, today's request;
- the groups under an Epic filter are exactly the answered epics in order, then "No epic" only when `none` is among the values; with only unknown keys, no group and an empty epics answer;
- with only epic-level types in `type` in the grouped view, no group row read is sent, the epics list is read and "Show more epics" still pages;
- `filter(next)` with a move waiting in the queue: the move is sent first, then every list read with the new filter, and the move is not dropped (`run` unchanged);
- Show more sent, `filter(next)`, then the old page answers: it is dropped, the list keeps the new rows, its cursor is the new answer's, and the new Show more's mark is still set while it is on its way; the same for a keep-place join's read back, a group's Try again, a fold opened and "Show more epics";
- `refreshing` true from `filter(next)` until its answer; a failed filtered read keeps every list's rows and `shown`, sets `updateFailed`, and `again()` reads with the address's filter;
- `add` under a filter: a created issue that `matches` is appended where it is today, one that does not is not appended and the outcome says `hidden: true`;
- `FilterChoices` held by the store: `people`, `labels`, `epics`, `epicsComplete`, `loadPeople`, `loadLabels`, `loadEpics(text)` as `board.store.ts` exposes them;
- every existing case of the file passes unchanged (no filter is given).
Then `backlog.store.ts`: the `shown` filter and `shownRevision` (call 3), the filter generation, `filter(next)` queuing `reload` on `this.queue`, `listPath` adding `filterPairs(shown)` (the group branch dropping `epic` from them), the epics read adding the `epic` keys, the groups chosen as above, the generation checked in `more`, `readBack`, `retry` (and so `unfold`) and `moreEpics` and in their `finally`, `refreshing` and `updateFailed` signals, `again()`, `add` gated by `matches(issue, shown, me)`, the `FilterChoices` instance.

**Task 2.2: the menus and the places under a filter.** Spec first: additions to `issues/placement.spec.ts`: `menuMoves(…, filtered: true)` in One list and a sprint offers "To the top" and "To the bottom" for every open row, the first and last shown included; in a group the first-row item (`kind: 'top'`, `before` the first shown row) is offered only from the third row shown (index 2 and lower in the list); `samePlace` never answers true for `at` when filtered; a drop into a planned sprint showing no open row is `at: 'bottom'` when filtered, `at: 'top'` as today when not; a sprint's row into One list showing no open row is `at: 'top'`, into its own group showing none `{}`. With `filtered` absent, every existing case unchanged. Then `placement.ts` (`menuMoves`, `samePlace`, the empty-list place the page uses; call 4).

**Task 2.3: the words under a filter.** Spec first: additions to `issues/backlog-messages.spec.ts` and `move-menu.spec.ts`, each sentence exactly as the design's tables write it:
- `dragWords` filtered: "Into Sprint 15, after DSP-233", "Into Sprint 15, before DSP-214", "Into Sprint 15, at its bottom", "To the backlog, after DSP-228", "To the backlog, at its top", "To the backlog, keeps its place", "Leaves its epic, above DSP-251", "Leaves its epic, keeps its place", a sprint's own rows "After DSP-233"; unfiltered, "Into this sprint", "Leaves its epic" and a silent sprint ghost as today;
- the move toasts filtered: "Moved DSP-273 to Sprint 15, below DSP-233.", "…, above DSP-214.", "Moved DSP-273 to Sprint 15, at its bottom.", "Moved DSP-273 to the backlog, below DSP-228.", "…, at its top.", "…, at its place in your order.", "DSP-273 left its epic, above DSP-251.", "DSP-273 left its epic, at its place in your order."; unfiltered "Moved DSP-273 to Sprint 15." and "DSP-273 left its epic." as today;
- `backSentence` filtered with no shown row above: "Moved DSP-273 back above DSP-214."; with no shown row above or below: "Moved DSP-273 back to its place."; unfiltered "Moved DSP-273 back to the top." as today;
- the six edge sentences of the design's "Edge sentences" table, filtered; unfiltered, today's word for word;
- the Move to menu's first-row item in a group labelled "Above DSP-214" when filtered, "To the top" when not.
Then `backlog-messages.ts` and `move-menu.ts` (the label only). `"Nothing matches these filters."` moves to `filters.ts` as `NOTHING_MATCHES` (call 2) and `issue-list-page.ts` imports it; `issue-list-page.spec.ts` passes unchanged.

**Browser check.** Nothing on screen changes. The developer runs `e2e/flows/backlog.spec.ts` and `e2e/flows/epics-backlog.spec.ts` on the real stack, unchanged, and both pass; and takes two screenshots of the backlog at 1440 (grouped and One list, light) before and after the branch, which must be identical. Screenshots for the reviewer: those two pairs.

**i18n:** new: the filtered drag words, toasts, Undo sentences and edge sentences above, "Above ${key}". Reused: "Nothing matches these filters." (moved, same id), every unfiltered sentence.

**Delivery 2 merge bar.** It merges when `pnpm run ci` is green, the specs of tasks 2.1 to 2.3 are written (the failing run kept) and pass, `backlog.spec.ts`, `epics-backlog.spec.ts`, `filters.spec.ts` and every existing unit spec pass unchanged, the two screenshot pairs are identical, and the one review finds none of these:
- a list read under a filter that mixes the address's and the shown filter, or a group request carrying the filter's `epic`;
- an answer sent before a filter change painted after it, or a stale request clearing a newer one's "loading more" mark;
- a filter change that goes through `load()`, bumps `run` or drops a waiting move;
- a request under a filter other than its row of the design's gesture table, or words that do not name the anchor the request uses;
- "To the top" or "To the bottom" short-circuited by `samePlace` under a filter, or a group's "Above <key>" offered for the first or second row shown;
- any unfiltered word, request or menu item changed;
- a created issue appended to a list it does not match.
Known limits, not findings: no page passes a filter yet.

## Delivery 3: the page

Goal: "The web: the page", "The web: both panes, one filter", "The web: Grouped by epic under a filter", "The web: One list and the sprints under a filter", the page's part of "Moves under a filter" (passing `filtered`, the Undo on a filter change), "The web: every state", "Constraints", the documents.

**Task 3.1: the address and the bar.** Spec first: additions to `issues/backlog-page.spec.ts`, a new `describe('filters')`: the page reads `queryParamMap` as the board does (`{ ...parseFilters(params), status: [], sprint: [] }`) and gives the store the filter on load and on every change; a change navigates with `filterParams` (`status: null, sprint: null`) and the bar's history rule (push or replace as `changed` says); an address with `status=done&sprint=15` is read without them and the next write drops them; the view switch keeps the address; `app-filter-bar` is in the header's `[filters]` slot with `withStatus` and `withSprint` false and `epicFirst`, Epic only when the project has an epic-level type; `wanted` and `epicSearch` reach the store's `FilterChoices`. Then `backlog-page.ts` and `backlog-page.html` (the bar in `<div filters>` of `app-page-header`, no new rule in `backlog-page.css`).

**Task 3.2: the Showing line.** Spec first: `issues/backlog-filters.spec.ts` (new): inputs `text`, `busy`, `revision`, `epic`, `failed`; with `epic` null, `app-result-summary` and "Clear filters"; with one epic, `app-epic-shown`, "Show all" and "Open the epic" (a link to `/issues/DSP-180`), the sentence still said through the summary; failed, "The backlog could not be updated." with `role="alert"` and "Try again"; `clear` and `again` emitted. New `issues/backlog-filters.ts` (`app-backlog-filters`) with the board's `.summary` rules copied with their tokens (under 1 kB). In `backlog-page.spec.ts`: the line shows only while the shown filter has a key or after a failed change; its text is `summary(shown, nameOf, epicOf)`; Clear filters and Show all push one entry, read without the filter and focus the text field; "Updating…" after `--delay-busy`. Then the page wires it under the header. Styleguide (call 5): the section "Backlog Showing line" with four samples (filtered, one epic, updating, failed); `scripts/ui-boundaries.test.mjs` gains `issues/backlog-filters.ts` in `FEATURES`; `e2e/styleguide/backlog-filters.spec.ts` (new) measures at 1280 and 390, light and dark: the line's font size and colour equal the board's `.summary` (read from the board's sample in the same page), the gap between its parts, the failed sentence in `--danger-text`, nothing wider than its container at 390, axe clean.

**Task 3.3: the panes under a filter.** Spec first: additions to `backlog-page.spec.ts`, `backlog-group.spec.ts`, `sprint-card.spec.ts` and `backlog-list.spec.ts`:
- a filtered-empty group, One list and planned sprint say "Nothing matches these filters." for a Planner and for a Viewer and in an archived project; unfiltered, a Viewer's empty sprint shows no sentence and a Planner's "Drop issues here, or use Move to on an issue." as today; the epic-specific group sentences only unfiltered;
- grouped, an Epic filter of only not-found keys: no group, and "Nothing matches these filters." once under the pane's heading in the `.epics-failed` look;
- grouped, only epic-level types: the line "Epics head the groups and are never rows of them. One list shows them as rows." with "Show One list" (pressing the switch), heads with no sentence and no rows;
- the lead stays "By epic, in the epics' order; inside each, your order." under an Epic filter whose answer is empty, and "No epics yet. …" only from an unfiltered read;
- the heads' shares and the sprint's meter and tally unchanged by the filter;
- a filter change swaps rows without motion (no `slide`), the heads in their places.
Then `backlog-page.html`, `backlog-group.ts` (`emptyText` under a filter), `sprint-card.ts` (`emptyText` for every role under a filter; the drop sentence still for `canPlan() && !active()` only).

**Task 3.4: moves, Undo and create under a filter.** Spec first: additions to `backlog-page.spec.ts`:
- every gesture passes `filtered` to placement and messages while the shown filter has a key; one case per row of the design's gesture table checks the request and the toast (the words themselves are delivery 2's);
- `undoOf` records the shown row below; Undo's toast under a filter as delivery 2's `backSentence`;
- a filter change: the toast is dismissed by the navigation (the stub router emits `NavigationEnd`), `undoable` is forgotten when `shownRevision` changes, and no "changed meanwhile" is said; a move made between the change and its answer keeps its toast until the answer, then loses its Undo by `withdraw()` without a sentence;
- `movedSince` never fires across a revision change;
- a created issue the filter hides: "Created DSP-284. It is hidden by your filters." with its link, and no row added;
- "Open board" on the folded active sprint links `scope=sprint` plus exactly the address's `text`, `epic`, `type`, `assignee`, `priority` and `label`.
Then `backlog-page.ts` and `sprint-card.ts` (the link's `queryParams` input).

**Task 3.5: the flow.** New `e2e/flows/backlog-filters.spec.ts`, on the seeded Dispatch, at 1440 and at 390 × 844 with touch, each in light and dark, axe on every state named:
- `/projects/DSP/backlog?assignee=me&type=Bug` opens filtered in both views, the pills showing the values, and keeps the filter across the view switch and a reload; Back and Forward step through two filter changes;
- the Showing line's sentence; one epic's tag with Show all and Open the epic; Clear filters focusing the text field;
- both panes narrowed by one filter; a filtered-empty group and planned sprint with the sentence, as Anna K. and as a Viewer (Olek B.);
- grouped, `epic=DSP-188` alone (a deleted epic): the pill "(not found)" and the pane's one line; only epic-level types: the line and "Show One list";
- at 1440: a drag between two shown rows with hidden rows between them lands directly after the named row (checked by clearing the filter and reading the list), and its Undo puts it back exactly (checked the same way); a drag into a filtered-empty sprint lands at its bottom; a drop into "No epic" names its anchor;
- at both widths: Alt+Arrow over hidden rows with its sentence; "To the top" from the first shown row; a group's "Above <key>" from the third row; a join on a filtered-empty group's head; Show more under a filter;
- a filter change while Undo stands: the toast is gone, no sentence;
- New issue (C) whose issue the filter hides: the toast, no row;
- the failed update (`page.route` answering 500 for one filtered list read): the rows stay, the line says it with Try again, Try again recovers;
- "Open board" opens the board with the same filter;
- no horizontal scroll at 390; reduced motion: a filter change and a move with no running animation longer than 1 ms.

**Task 3.6: the documents and the bundle.** `README.md`: the backlog paragraph gains one sentence on its filters (the board's bar, both panes, the address). `docs/design/design-system.md`: the Showing line's row names the backlog beside the board and the issue list. The design's "As built" notes: any difference found while building, each with its reason. The report records `main-*.js` before and after (call it unchanged within 0.1 kB) and each component style's size for `backlog-filters.ts`, `backlog-page.css`, `backlog-group.ts` and `sprint-card.ts`.

**What must be seen in a browser before it is called done.** The developer takes these screenshots on the real stack and attaches them to the report; the reviewer looks at each beside the board and the issue list filtered the same way:
1. Grouped, `assignee=me`, 1440 light and dark: the bar, the Showing line, a filtered-empty group, a filtered-empty sprint.
2. One list, `type=Bug&priority=high`, 1440 light.
3. One epic (`epic=DSP-180`), grouped, 1440 light: the tag in the line, Show all, Open the epic.
4. The board at `?assignee=me` and the issue list at `?assignee=me`, 1440 light, for the side-by-side.
5. The Move to menu of a row in a group under a filter, showing "Above DSP-214", 1440 light and 390 dark.
6. A drag over a filtered sprint, the ghost reading "Into Sprint 15, after DSP-233", 1440 light.
7. The "Updating…" state and the failed state, 1440 light.
8. Grouped, only Epic in Type: the line and the heads, 1440 light.
9. Grouped, `epic=DSP-188`: the not-found pill and the pane's line, 1440 dark.
10. 390 light and dark: the header, the text field on its own line, the pills wrapping, the Showing line wrapping, the panes stacked, no horizontal scroll.
11. A Viewer's filtered-empty sprint, 1440 light.

**i18n:** new: "The backlog could not be updated.", "Epics head the groups and are never rows of them. One list shows them as rows.", "Show One list". Reused: "Nothing matches these filters.", "Clear filters", "Show all", "Open the epic", "Try again", "Updating…", "Created ${key}. It is hidden by your filters.", every `summary` sentence.

**Delivery 3 merge bar.** It merges when the new flow file passed on the real stack, `pnpm run ci` is green (budgets, every component style under 4 kB, `tokens.test.mjs`, `ui-boundaries.test.mjs`, the initial bundle unchanged within 0.1 kB), the specs, the styleguide spec and the flow of tasks 3.1 to 3.6 pass, `backlog.spec.ts`, `epics-backlog.spec.ts` and `filters.spec.ts` pass unchanged, the eleven screenshots are in the report, and the one review finds none of these:
- the bar, a pill, a menu or the Showing line differing from the board's in parts, order, words, spacing or colour at 1440 or 390, light or dark;
- a count anywhere; a box inside a box, an outline, a tint, edge, gradient or glow; orange outside the app's existing uses;
- a state of the design's "The web: every state" missing or wrong, or an empty list shown blank to any role;
- a pane, group head or sprint card moving on a filter change other than by the Showing line's one line, or any motion on a filter change;
- a move under a filter whose request, ghost or toast differs from its row of the gesture table, or a hidden row moved;
- "changed meanwhile" said because of a filter change; an Undo left standing whose row the new filter hides;
- a created issue shown in a list it does not match, or hidden without its toast;
- the address not round-tripping (reload, Back, Forward, the view switch, a shared link), or `status` or `sprint` kept;
- a broken keyboard path (Tab order of the design, C, Alt+Arrow, Move to), focus lost after Clear filters, an axe finding, an announcement missing or doubled;
- the documents saying what was not built.
Known limits, not findings: the active sprint stays folded and unread under a filter; the epics' shares and the sprint's meter are unfiltered; "Above <key>" is not a true top of an epic (design question 4).

## Review checklist

For the one reviewer of each delivery, who did not build it. The reviewer works through the list of that delivery, reports each item as passed or with its finding, and sorts findings into "blocks the merge" (on the delivery's merge bar) and "follow-up" (not). The fix pass takes only the blocking findings and any follow-up the controller chooses; a second review is not held.

**Delivery 1:**
- Read the `epic` branch of `epicList` against the design's "One change to the epics list": the prefix check, the empty answer with no query, the condition beside the existing ones.
- Call `GET /projects/DSP/epics?epic=…` by hand with a key of each kind of the spec list and compare with the unfiltered answer.

**Delivery 2:**
- Read `filter`, `reload`, `more`, `readBack`, `retry`, `moreEpics` and their `finally` blocks for the generation; confirm no path calls `load()` for a filter.
- Read `listPath`'s group branch: the filter's `epic` never reaches a group.
- Walk the design's gesture table row by row against the specs of tasks 2.2 and 2.3.
- Diff every unfiltered sentence of `backlog-messages.ts` against `main`: identical.

**Delivery 3:**
- Open the backlog, the board and the issue list side by side, filtered the same way, at 1440 and 390, light and dark: the same parts in the same places, reading the same.
- Every state of the design's "The web: every state" in the running app, as Anna K. and as Olek B. (a Viewer).
- Each gesture of the table under a filter, with the network panel open: the request and the toast match its row; clear the filter afterwards and read where the row landed.
- A filter change while Undo stands; a move between a filter change and its answer.
- Keyboard only through the bar, the Showing line and a Move to under a filter; VoiceOver hears each answered change once.
- The bundle numbers and the style sizes in the report.

## Open for the owner

The design's "Open questions" 1 to 8 are built as their defaults. Nothing here must be settled before delivery 1 starts. What he should look at first when he sees it built, most important first:

1. **The Showing line comes and goes** (the design's question 7): the panes shift down by its one line when the first filter is set and back on Clear, as on the board. Built: the board's rule. Other answer: always shown, with a new sentence for the unfiltered backlog.
2. **"Above DSP-214" in a group's Move to under a filter** (question 4): not a true top of the epic, because hidden rows of the epic may lie above. Built: the honest anchor. Other answer: a real top of an epic, about a day with the API.
3. **A drop between two shown rows goes directly after the row above** (question 2), so hidden rows in the gap end up below the moved row. The ghost says which row; he should drag once over a filtered list and clear the filter to see that it reads right to him.
4. **Empty groups and sprints stay, with "Nothing matches these filters."** (question 3), the issue list's sentence, rather than disappearing.
5. **The Undo toast goes with any filter change** (question 5), as with any navigation in the app.

## Not in this plan

What the design lists under "Non-goals" and "Later", and the other answers of its "Open questions": a Status or Sprint pill; counts; saved filters; a different filter per pane; filtered shares, meter or tally; a "/" or "F" key; filter commands in the command menu; one shared Showing line component for the three pages; a true top of an epic; drops anchored by the drag's direction; hidden empty groups; an Undo kept across a filter change.
