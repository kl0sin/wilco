# wilco: filters on the backlog

Status: on 2026-11-27 the owner, asked what to build after the planned work, answered "try to implement it as you see fit, according to your recommendation"; the recommendation was filters on the backlog and restoring a deleted issue from the app, because both finish things already built. This document is the first of the two. He will not be asked again before the build, so every open point is decided here with the option that fits the product best, and each is listed under "Open questions" with the default built and what the other answer would cost. No prototype is shown first: the text sketches under "The web: every state" and the sentences given are what the builder draws from, and the reviewer checks the running app against the board and the issue list, whose parts it reuses. The code was read on `docs/next-designs` at 8f1b2f3 (main with epics deliveries 2 and 3 built: the tag everywhere and the backlog grouped by epic). A builder checked it against the code the same day; its corrections are in place (the toast and a filter change, the reads in flight across a filter change, where the bar and the Showing line live, the no-group and lead states, Undo's and the "No epic" drop's words, the empty sentence for every role and in the issue list's words, a duplicate menu item).

## Intent and why

The board and the issue list can be narrowed to what a person is looking at (their own issues, one epic, the bugs, a label); the backlog cannot. Planning is exactly when that is wanted: "what of Anna K.'s is not planned yet", "which bugs of Billing export are still in the backlog", "put the high-priority driver app work into Sprint 15". Today the planner scrolls the whole order and reads every row. This design gives the backlog the board's filter bar, in the same place and with the same pills, menus, URL keys and Showing line, applies it to both panes at once, and settles what every move means while a filter hides rows, so that the one order is never changed in a way the screen did not say.

## Goals

1. The backlog has the board's filter bar: the text field, then Epic, Type, Assignee, Priority and Label, in the board's order, with the board's pills, menus, faces and "(not found)" words. Nothing about it looks or acts differently from the board's bar.
2. The filter lives in the address with the keys and values the board and the issue list use, so a link to a filtered backlog opens filtered, Back and Forward step through filter changes, and the filter survives a reload and the switch between Grouped by epic and One list.
3. One filter narrows both panes: the backlog (One list's rows, or every group's rows) and every planned sprint's rows, said once in one Showing line under the header.
4. Every list's rows are read from the server with the filter, page by page, honestly: a list shows exactly its first matching rows in the one order, and "Show more" continues the same filtered walk. The web never filters loaded rows on its own.
5. Every move made under a filter (drag, Alt+Arrow, Move to, a drop on a group's head, Undo) lands where its words said, names the row it is anchored to, and leaves every hidden row exactly where it was. Undo puts back exactly what the move wrote.
6. An empty list under a filter says so in its own place; nothing disappears silently, and nothing jumps when a filter is set or cleared (the two exceptions are named under "Anti-goals").
7. It works by keyboard and pointer, at 1440 and 390, in light and dark, with reduced motion, and adds nothing to the initial bundle.

## Non-goals

A Status or a Sprint pill on the backlog (see "The filters"). Counts of matching issues anywhere, per list, per group or per sprint. Saved or named filters. Filters remembered across visits outside the address. A filter on the sprints pane different from the backlog pane's. Filtering the group heads' shares, the sprint meter or a sprint's size tally (they describe the epic and the sprint, not the view). Sorting by anything but the one order. A "/" or "F" key to focus the filter (the board and the issue list have none; single-key shortcuts beyond C and J are undecided). New MCP tools or inputs. Filter commands in the command menu (the board and the issue list have none).

## Anti-goals

A filter applied by the web to rows it already loaded, or a list padded from later pages on the client: a filtered list is the server's walk of the one order with the same filter, or it is not shown. A move whose place depends on rows the person cannot see without the words saying which row it is anchored to. A list, group or sprint that vanishes because nothing in it matches. A count, a "3 of 40", a badge on a pill or a number on "Show more". A second filter bar, a filter panel, a drawer, a chip row of its own, or a coloured border, tint or glow on a filtered list. Orange anywhere in this feature except where the app already uses it (the light on a drop target while a row is dragged over it, the field's caret). A layout that moves when the filter changes: the panes, the group heads and the sprint cards keep their places, and only rows come and go, without motion (the design system: no motion on a filter change). Two exceptions, both said where they happen: the Epic filter in the grouped view, whose purpose is to choose which groups show, and the Showing line, which comes with the first filtered answer and goes with Clear filters, as on the board, in the same frame as the rows change, so the panes shift by its one line then and at no other time.

## The owner's decisions

1. Build the recommendation as seen fit (2026-11-27).
2. Standing rules: consistency between views is a hard rule (the same filter bar, pills, menus, the Showing line, toasts with Undo, confirm dialogs and list rows as the issue list, the board and the issue page); no box inside a box; no heavy outlines; a writing field shows focus with its caret alone; orange only for "something is about to happen here"; no totals or counts; nothing that looks like a prototype; no stock dashboard accents; motion with transform and opacity only, subtle, reduced motion respected; nothing jumps or snaps; everything by keyboard and at 390 px, light and dark.

## What the code has today

Read on this tree; each point decides something below.

- **The filter model** (`issues/filters.ts`). `Filters` holds `text` and the keys `status`, `type`, `assignee`, `priority`, `label`, `epic`, `sprint`, in that order in the address (`FILTER_KEYS`). `parseFilters` reads an address leniently, `filterParams` and `filterPairs` write it and the request's query in the canonical order, `matches` decides whether a new issue belongs in a filtered list ("mirrors IssueService.search"), `summary` gives the Showing line's whole sentence, `oneEpic` tells when the line draws one epic's tag. The board takes `{ ...parseFilters(params), status: [], sprint: [] }`, writes `status: []` back, and so drops both keys from its address.
- **The filter bar** (`issues/filter-bar.ts`). One component for the list and the board: the text field (240 px, its own line under 640 px), then the pills, wrapping. `withStatus` and `withSprint` leave Status and Sprint out (the board passes both false), `epicFirst` puts Epic first (the board), Epic appears only when the project has an epic-level type. It asks for people, labels, sprints and epics through `wanted`, searches epics beyond the first page through `epicSearch`, emits `changed` with whether the change starts a history entry, and takes the page's own filter after the pills through `<ng-content>` (the board's "Changed since my last visit"). `FilterChoices` (`issues/filter-choices.ts`) holds what the menus choose from, per project, read once when first asked for.
- **The Showing line.** `app-result-summary` says what is shown, never how many, says "Updating…" once a change has waited `--delay-busy`, and announces each answered change once. The board shows it only while filtered (or after a failed update), with "Clear filters"; when one epic alone is asked for it draws `app-epic-shown` with "Show all" and "Open the epic". The issue list shows it always ("Showing all issues." unfiltered). A failed filter change keeps the rows of the last answer and says "The board could not be updated." with Try again (board) or "The issues could not be updated. Try again." (list). Clear filters puts focus in the text field. A created issue the filters hide is said in its toast: "Created DSP-284. It is hidden by your filters." (issue list).
- **The API already filters the backlog's reads.** `GET /projects/:key/issues` (`issueListQuery`, strict) takes `text`, `status`, `type`, `assignee`, `priority`, `label`, `epic` and `sprint` (`backlog` or a number) together, always in rank order (`'rank'` in `issues.controller.ts`: open first, then rank, cursor `[done, rank]`). A backlog read with `sprint=backlog&assignee=me&type=Bug` is valid today and pages exactly. Repeated `epic` values are OR. `GET /projects/:key/epics` (`epicListQuery`) takes only `text`, `cursor` and `limit`: it cannot be asked for given epics.
- **The backlog store** (`issues/backlog.store.ts`). Lists by `ListId` (`'backlog'`, a sprint's number, or a group `epic:<key>` / `epic:none`), each with its cursor; `listPath` builds each list's request (One list's backlog in the API's page size, a sprint 100 a page, a group 20 then 50, "No epic" 50); the grouped view reads `GET /epics?limit=20` and then each open fold's first page together. The active sprint is folded and never read. Moves show at once and are sent one after another (`enqueue`); a refused move reads everything again (`reload`); a join that keeps its place reads its group's loaded rows again (`readBack`). `add` appends a created issue to its list only when that list's last page is loaded, with no filter check.
- **The places a move sends** (`backlog-page.ts` `dropped`, `placement.ts`). A drop within a list is anchored `after` the open row above the line, else `before` the row below; a drop into another epic's group between rows is anchored `before` the row below (the ghost says "Joins Depot handover, above DSP-256"); a drop on a group's head, or into a group with no row to drop between, sends `parent` with no place (it keeps its place in the order). Alt+Arrow (`placeForStep`) is `before` the row above or `after` the row below in the list as shown, and says "is already at the top" at its end. Move to (`menuMoves`) offers Move up and down, "To the top" (`at: 'top'` in One list and a sprint, `before` the first shown row in a group), "To the bottom" (One list and a sprint only), the sprints, and in the grouped view the other groups. `samePlace` sends nothing for a block already at its place, by the rows shown.
- **The server's places are in the whole order.** `PlanningService.place` puts a block directly `before` or `after` its anchor in the project's one order (`placeBlock`), or at the very top or bottom of the backlog or a sprint with `at`. Rows the screen does not show already lie between shown rows today: other groups' rows, rows in sprints, deleted rows. A filter adds more of them; it is the same mechanism, not a new one.
- **Undo** (`undo.service.ts`, undo design). The order route records, for a move of one key, the issue's two neighbours in the whole order before it moved (`placeOf`, `meta.between`); Undo puts it back between the same two, and refuses (`place_changed`) when either moved or a row lies between them now. It never looks at what a screen showed, so a filter cannot make it inexact. On the page, a standing Undo is taken back with "DSP-273 changed meanwhile: it can no longer be put back." when a read no longer shows the row in the list the move put it in (`movedSince`). The board has the same check (`undoStands`). A filter change on the board and the issue list is a query-only `router.navigate`, and `ToastService` dismisses every toast on each `NavigationEnd` (`toasts/toast.service.ts`), so the toast and its Undo are gone before the new read answers; the board's `withdrawUndo` then finds no Undo toast and returns without a sentence (`board-page.ts`, `withdrawUndo`). The board needs no change for this work.
- **The store's reads and its generations.** `load()` bumps `run`, and a move still waiting in the queue is then dropped without a word (`send` answers `DROPPED`); `reload(run)` reads everything again without the loading state and keeps only its latest answer (`reloads`). `more`, `readBack`, `retry`/`unfold` and `moreEpics` check only `run`, so today nothing but a load can make their answers stale.
- **Styles.** `backlog-page.css` is 5.2 kB of source and `board-page.css` 5.4 kB; the board's and the list's `.summary` rules live in their page styles. Any component's styles are capped at 4 kB (an error). The initial bundle warns at 396 kB and is about 394.3 kB.
- **Keys.** C opens New issue on the backlog and the board; J is the board's "Next changed". No page has "/" or "F".

## Approaches considered

**Where the filter is applied.**

A. The same server filter on every list's own read (chosen). Each list the page shows (One list's backlog, each group, each planned sprint) sends its request with the filter's keys added; its cursor continues the same filtered walk. Every list is exactly its first matching rows in the one order, paged honestly, and the API needs nothing for the rows. The cost is that a filter change reads every open list again, the same number of requests as a load.

B. Filter the loaded rows on the client. One read fewer per change, but a list of 50 rows filtered to 3 shows 3 while 200 matching rows wait on later pages, and "Show more" would bring rows that belong above ones already shown. Rejected: it is the dishonesty the grouped backlog's paging rule exists to prevent.

C. One filtered request for the whole backlog, split into groups and sprints on the client. Rejected for the reason the epics design rejected one paged list for the groups.

**How the grouped view narrows by Epic.**

D. `GET /projects/:key/epics` takes the same `epic` key (chosen): with it, the answer holds only the named epics (by the endpoint's existing rules) in the one order. The groups shown are exactly the filter's epics, an epic beyond the first twenty heads its group at once, and the key has one name from the address to the service, as the epics design required for the rows.

E. Hide the loaded epics' groups that the filter does not name. No API change, but an epic named in the address that lies beyond the first twenty epics has no head until "Show more epics" is pressed, possibly several times, while the Showing line says it is shown. Rejected.

**Where a drop lands when hidden rows lie between the two shown rows.**

F. Today's anchors, unchanged, with and without a filter (chosen): within a list the row goes directly after the shown row above the line (directly before the row below when there is none above); into another epic's group directly before the row below. Within the backlog's lists and for joins the ghost already names that row ("After DSP-228", "Joins Depot handover, above DSP-256") and the toast says it again ("Moved DSP-273 below DSP-228."); a drop into or out of a sprint today says only the list ("Into this sprint", "Moved DSP-273 to Sprint 15."), so under a filter those words gain the anchor, and a drop into a list that shows no open row is sent to the end Move to uses rather than to the top. The web cannot know whether hidden rows lie in the gap (a list row carries no rank, and must not: the epics design's call 15), so the words cannot depend on it; one rule whose words name the anchor is true in every case.

G. The anchor on the side the row came from (after the row above when moving down, before the row below when moving up), so the row passes over as few hidden rows as possible. Two rules for one gesture, ghost words that flip with the direction of the drag, and no difference at all on an unfiltered list. Rejected; see "Open questions" 2.

H. Moves switched off while a filter is on. Safe, but planning a filtered set into a sprint is the reason to filter the backlog at all. Rejected.

**Groups and sprints with no matching row.**

I. Kept, each with one sentence in place of its rows (chosen). Nothing jumps when a filter is set, changed or cleared, every group head and sprint stays a drop target, and the page says why the list is empty.

J. Hidden, with one line naming them. Fewer lines on screen, but heads come and go as the filter changes (the groups below jump), a hidden group cannot take a drop, and the line is a list of names the person has to read. Rejected; see "Open questions" 3.

## The design

### The filters, and their order

The backlog shows the board's bar exactly: `app-filter-bar` with `[withStatus]="false"`, `[withSprint]="false"` and `epicFirst`. In order: the text field ("Filter by title or key"), Epic (only when the project has an epic-level type), Type, Assignee (with "Me" and the chosen people as faces), Priority, Label.

- **No Sprint pill.** The sprints pane is the sprints; a Sprint filter would empty every list but one. A `sprint` key in an address is ignored and dropped on the next write, as on the board.
- **No Status pill.** The backlog plans what comes next and its rows are the open work; statuses are the board's columns, which is why the board leaves the pill out (plan P2B decision 28). The backlog takes the board's bar whole rather than a third arrangement. A `status` key is ignored and dropped on the next write, as on the board. See "Open questions" 1.
- **Epic first**, as on the board: the backlog is grouped by epic by default, and the epic is the filter a planner reaches for first.
- **Text** matches rows (part of the title, the start of the key), as everywhere; it never matches an epic's own name to show its group's rows. In the grouped view a group whose epic's title matches but none of whose rows do says the empty sentence below.

The filter is the address's: `/projects/DSP/backlog?text=offline&type=Bug&assignee=me&priority=high&label=depot&epic=DSP-180` (the canonical key order of `FILTER_KEYS`, whatever order the pills are drawn in), written by `filterParams` in the canonical order with `status` and `sprint` left out. The filter bar's history rule holds (the first change after a menu opens pushes an entry, the toggles after it replace it; a pill's clear button and a face toggle push; typing pushes once and replaces after, sent after 250 ms of rest). The backlog's view (Grouped by epic or One list) stays a per-browser choice (`wilco:backlog:view`, epics design question 6) and is never in the address, so a shared link opens in the reader's own view with the sender's filter. The switch keeps the address as it is: the filter survives it. Leaving the backlog through the sidebar drops the filter, as leaving the board or the list does.

"Open board" on the folded active sprint carries the filter: its link adds the address's `text`, `epic`, `type`, `assignee`, `priority` and `label` to `scope=sprint`, which are exactly the board's keys, so the board opens showing the same issues of the running sprint.

### What the API answers

**No change to the rows.** Every list's request is today's with `filterPairs(filters)` added (the address's keys in order, values as written), through `issueListQuery`:

| List | Request |
|---|---|
| One list's backlog | `GET /projects/DSP/issues?sprint=backlog&<filter>` (the API's page size, as today) |
| An epic's group | `GET /projects/DSP/issues?sprint=backlog&epic=DSP-180&<filter without epic>&limit=20` |
| "No epic" | `GET /projects/DSP/issues?sprint=backlog&epic=none&<filter without epic>&limit=50` |
| A planned sprint | `GET /projects/DSP/issues?sprint=15&<filter>&limit=100` |
| The active sprint | not read (folded), as today |
| Show more of any list | the same request with `cursor` (and `limit=50` for a group) |
| A group read back after a keep-place join | the same request as the group's, `limit` the rows shown, as today |

A group's request carries its own epic and never the filter's `epic` values: repeated `epic` values are OR on the server, so adding them would make a group list other epics' rows. In the grouped view the Epic filter chooses the groups (below); in One list and in the sprints it is sent as it is.

**One change to the epics list.** `epicListQuery` (`contracts/src/mcp.ts`) gains `epic: repeated(FILTER_VALUE.epic)`. With it, `GET /projects/:key/epics` answers only the named epics, by its existing rules (live, of epic level, not done or done with an open child, in the one order, with their counts, paged by `limit` and `cursor`); `none` is accepted and matches no epic (no epic heads "No epic"); a key that is malformed, unknown, deleted, of another project or not an epic matches nothing, never a refusal, as the rows' `epic` does. At most 20 values, as every repeated key. `epicList` (`issues/epic-rows.ts`) takes it beside `text`: the keys of this project parsed to their numbers (`parseIssueKey`; another project's prefix or a malformed key is dropped), then `issue.number = any($numbers)` beside its existing conditions, so the rules that make an issue an epic of the list are applied once, as they are today. The grouped view sends the filter's `epic` keys here, with `limit=20`; with no Epic filter the request is today's.

The menus' epics (`FilterChoices`: the first 100, then by words) are read as on the board and are not narrowed by the filter.

No migration, no index: the filtered backlog reads are the issue list's filtered reads with `sprint=backlog`, which walk `issue_project_list` (and `issue_parent_list` for one epic) as the list's do. A very selective filter on a large backlog scans further to fill a page, exactly as the issue list does today; nothing new is measured for it.

**Counts are never shown.** The epics list still answers each epic's counts, which the group heads draw as shares, unfiltered.

### MCP

Unchanged. `search_issues` already takes `sprint: "backlog"` with `type`, `assignee`, `priority`, `label`, `parent` and `text`; MCP clients have had the filtered backlog since milestone 6. The epics list's new key is the web's.

### The web: the page

The bar sits on the page header's filter line, as on the board and the list (`<div filters>` of `app-page-header`), under the title line with its lead, the view switch and New issue. The Showing line sits under the header and above the two panes, as on the board, shown only while the backlog's lists are filtered or after a filter change failed. It is the board's line: `app-result-summary` with `summary(shownFilters, nameOf, epicOf)`; with one epic alone (`oneEpic`), `app-epic-shown` and "Show all" and "Open the epic"; otherwise "Clear filters". "Clear filters" is always offered while filtered, because the backlog has no page-wide empty state to hold it.

```
Backlog | By epic, in the epics' order; inside each, your order.   [Grouped by epic|One list] [+ New issue C]
[ Filter by title or key      ] (Epic) (Type) (Assignee: Me [face]) (Priority) (Label)
───────────────────────────────────────────────────────────────────────────────────────
Showing issues assigned to you.  Clear filters
┌ Not in a sprint, by epic ─────────────────┐   ┌ Sprints ───────────────────────────┐
│ ▾ [◇] Driver app works offline…  DSP-180  ▬▬▬ 40% done → │   Sprint 15 · next      Edit │
│   DSP-214  Cache the route for tunnels    │   │  DSP-233  Retry uploads on reconnect│
│   DSP-228  Keep scans while offline       │   │  Sizes …  Begins Mon 30 Nov         │
│   DSP-236  Queue photos for the depot     │   │                                     │
│ ▾ [◇] Billing export  DSP-193  ▬ 10% done →│   ├─────────────────────────────────────┤
│   Nothing matches these filters.          │   │ Sprint 16 · planned          Edit │
│ ▾ No epic                                 │   │  Nothing matches these filters.     │
│   DSP-251  Depot floor printer drops jobs │   └─────────────────────────────────────┘
│   Show more                               │
└───────────────────────────────────────────┘
```

The sketch's boxes are the panes' existing surfaces; nothing new is boxed. The shares, the sprint's meter and its size tally are as today and unfiltered.

The bar and the Showing line are in two places, so they are two things. The bar is `app-filter-bar` itself, put straight into `<div filters>` of the backlog's `app-page-header`, wired as on the board (`board-page.html`): `[withStatus]="false"`, `[withSprint]="false"`, `epicFirst`, `[me]`, and `people`, `labels`, `epics` and `epicsComplete` from a `FilterChoices` that `BacklogStore` holds (as `BoardStore` does), with `(changed)`, `(wanted)` and `(epicSearch)` to the page. It is alone on its line, as the issue list's bar is, so it needs no `.tools` rules. The Showing line sits under the header and above the panes, and its styles do not go into `backlog-page.css` (5.2 kB of source): it is one small feature-local component, `issues/backlog-filters.ts` (`app-backlog-filters`), the Showing line only: inputs `text` (the sentence), `busy`, `revision`, `epic` (the one epic shown, or null) and `failed`; outputs `clear` (Clear filters, and Show all with one epic) and `again` (Try again); it draws `app-result-summary`, `app-epic-shown`, "Open the epic" and the failed sentence as the board's `.summary` paragraph does, and its styles are the board's `.summary` rules copied with their tokens (under 1 kB). The board and the list keep theirs; consolidating the three is under "Later".

### The web: both panes, one filter

The filter is said once, in the Showing line, and applies to both panes: the backlog pane's rows and every planned sprint's rows. The pane headings ("Not in a sprint, by epic", "Backlog", "Sprints") do not change. A sprint card's head (name, state, dates, goal, the active sprint's meter) and its foot (the size tally, when it begins) are the sprint's, not the view's, and stay unfiltered. The folded active sprint stays folded and unread; its "Open board" carries the filter (above).

### The web: Grouped by epic under a filter

- **Epic filter.** The groups shown are the filter's: the epics it names that the epics list answers, in the one order, then "No epic" only when `none` is among the values. With an Epic filter there is no "Show more epics" (at most 20 keys, one page). An epic in the address that the list does not answer (deleted, no longer an epic, done with no open child) heads no group; its pill says "DSP-188 (not found)" as on the board. When the Epic filter leaves no group at all (only such keys, without `none`), the pane says once under its heading "Nothing matches these filters." in the `.epics-failed` line's look (its class, no new rule), and the Showing line keeps Clear filters. The page header's lead stays "By epic, in the epics' order; inside each, your order." under an Epic filter: "No epics yet. New issue with the type Epic makes one." is chosen only from an unfiltered epics read, because a filtered empty answer says nothing about the project's epics.
- **Other keys.** Every group shows (the epics twenty at a time, "Show more epics", "No epic" last, as today); each group's rows are its first matching rows.
- **A group with no matching row** keeps its head (with its unfiltered share) and says, in place of its rows, "Nothing matches these filters." (the issue list's sentence, the same string) in `--text3`, the slot today's empty sentences use (`emptyText`), for every role. It still takes a drop on its head or its sentence (a join that keeps its place, as on any empty group). The epic-specific sentences ("No issues in this epic yet…", "Everything open of this epic is in a sprint.", "Every issue here has an epic.") are said only while unfiltered: under a filter the web cannot tell whether a group is empty or only filtered empty (it shows no counts and reads none), and the filter sentence is true in both cases.
- **Only epic-level types chosen in Type** (the Type pill holds only Epic, say): epics are group heads and never a group's rows, so every group would say the filter sentence. Instead the pane says, once, under its heading: "Epics head the groups and are never rows of them. One list shows them as rows." with "Show One list" (a link-look button that presses the switch), and the groups keep their heads (folds, shares, drop targets) with no sentence of their own and no rows, so nothing moves when the Type filter is set or cleared. In this case the groups send no row reads (the epics list alone is read: the server's epic filter keeps standard issues only, so `type=Epic&epic=DSP-180` is always empty), and "Show more epics" stays as today, so the heads keep paging. In One list the same filter shows the epics' own rows, quietly drawn as today.
- **Folds.** A closed fold sends nothing, filtered or not; opened, it reads its first filtered page. The memory of folds is unchanged.
- **Loading.** A filter change keeps every group's rows of the last answer on screen until the new answers come (the Showing line says "Updating…" after `--delay-busy`), then each group's rows are replaced without motion, as the issue list swaps its rows; the heads keep their places. A group whose new read fails says "This group did not load." with Try again, as today, and the others show.
- **Which filter a read carries.** Two filters can differ for a moment: the address's (what the bar shows) and the lists shown's (`shown`, the filter of the last answer painted, as the issue list's store keeps it). The full read (a filter change, a refused move's read, the Showing line's Try again) carries the address's and, when it answers, makes it `shown`. Every read of one list (Show more, a keep-place join's read back, a group's Try again, a fold opened, "Show more epics") and `add`'s `matches` carry `shown`, so a list never mixes two filters. A filter change bumps a store-level filter generation (never `run`, which would drop moves still waiting); each of those reads captures it and drops an answer whose generation is stale, and their `finally` clean-ups (the "loading more" marks) check it too, so a stale request never clears a new one's mark. The filter's full read is queued on the store's move queue through `reload`, never `load`.

### The web: One list and the sprints under a filter

- One list's rows are the backlog's first matching rows in the one order, "Show more" the next. Empty under a filter: "Nothing matches these filters." in the list's empty slot (in place of "Nothing waiting." and its drawing, which are said only while unfiltered).
- A planned sprint's rows are its matching rows (the done ones at its foot, as today). Empty under a filter: "Nothing matches these filters." in place of "Drop issues here, or use Move to on an issue."; the area still takes drops for those who may plan.
- The filter sentence shows in a planned sprint, a group and One list for every role (a Viewer, an archived project) whenever a filter is on; only the drop sentence stays tied to who may plan (`sprint-card.ts` passes `emptyText` only for `canPlan() && !active()` today, which would leave a Viewer a blank card).
- "No sprint planned" and "Plan a sprint" are unchanged: they are about sprints, not rows.

### Moves under a filter: one rule

Every move under a filter is the same request it is without one, anchored to a row the screen shows and named in its words; rows the filter hides keep their places in the one order, and nothing the server does depends on the filter. What changes is only what the page offers and says at the edges of what it shows.

| Gesture | Request (unchanged unless said) | Words |
|---|---|---|
| Drag a row between two shown rows of its list | `after` the shown row above the line, else `before` the shown row below: the row goes directly next to that row, and hidden rows between the two shown rows stay where they were (below it, when anchored after) | Ghost "After DSP-228" (or "Before DSP-214" at the top of what is shown); toast "Moved DSP-273 below DSP-228." with Undo, as today |
| Drag a row between two shown rows of another epic's group | `parent` and `before` the shown row below the line | Ghost "Joins Depot handover, above DSP-256"; toast "DSP-273 joined Depot handover, above DSP-256." with Undo |
| Drag a row between two shown rows of "No epic", from an epic's group | `parent: null` and `before` the shown row below the line (today's `dropped`) | Under a filter: ghost "Leaves its epic, above DSP-251"; toast "DSP-273 left its epic, above DSP-251." with Undo; dropped on the head of "No epic" or into it showing no row: "Leaves its epic, keeps its place" / "DSP-273 left its epic, at its place in your order.". Unfiltered: "Leaves its epic" and "DSP-273 left its epic." as today |
| Drop on a group's head, or into a group showing no row (filtered empty or empty) | `parent` only: the row keeps its place in the one order | Ghost "Joins Billing export, keeps its place"; toast "DSP-273 joined Billing export, at its place in your order." with Undo; the group's loaded rows are read back with the filter, so the row shows there if it falls among them |
| Drag a row between two shown rows of a planned sprint, from elsewhere | `sprint` and `after` the shown row above the line, else `before` the shown row below (today's `dropped`) | Under a filter: ghost "Into Sprint 15, after DSP-233" (or "…, before DSP-214"); toast "Moved DSP-273 to Sprint 15, below DSP-233." (or "…, above DSP-214.") with Undo. Unfiltered: "Into this sprint" and "Moved DSP-273 to Sprint 15." as today |
| Drag a row into a planned sprint that shows no open row | Under a filter: `sprint` and `at: 'bottom'`, as Move to into a sprint sends, never today's `at: 'top'` fallback (`placeForDrop` on an empty list), which would put the row above every hidden row of the sprint. Unfiltered: as today | Under a filter: ghost "Into Sprint 15, at its bottom"; toast "Moved DSP-273 to Sprint 15, at its bottom." with Undo |
| Drag a row onto the folded active sprint | `at: 'bottom'` of the sprint | as today |
| Drag a sprint's row between two shown rows of One list or of its own epic's group | `sprint: null` and the anchor as within a list | Under a filter: ghost "To the backlog, after DSP-228"; toast "Moved DSP-273 to the backlog, below DSP-228." (or "…, above DSP-214.") with Undo. Unfiltered: as today |
| Drag a sprint's row into One list or its own group showing no open row | Under a filter: `sprint: null` and `at: 'top'` in One list (as Move to "Backlog" sends), and no place in its own group (it keeps its rank, as a head drop does). Unfiltered: as today | Under a filter: "To the backlog, at its top" / "Moved DSP-273 to the backlog, at its top."; into the group "To the backlog, keeps its place" / "Moved DSP-273 to the backlog, at its place in your order." with Undo |
| Drag a row within a planned sprint | as within a list | Under a filter the ghost says "After DSP-233" as the backlog's lists do (unfiltered, a sprint's ghost stays silent as today); toast as today |
| Alt+ArrowUp/Down on a row | `before` the shown row above / `after` the shown row below: one step in what is shown, over any hidden rows between | Said "Moved DSP-228 above DSP-214." as today |
| Alt+Arrow at the first or last row shown | nothing is sent | Said: see "Edge sentences" |
| Move to: Move up, Move down | as Alt+Arrow | as today |
| Move to: "To the top", "To the bottom" in One list and a sprint | `at: 'top'` / `at: 'bottom'`: the real ends of the backlog or the sprint, above or below every hidden row. Under a filter both are offered whenever the row is open, even when it is the first or last row shown, because hidden rows may lie beyond it; the server writes nothing when it is already there (no Undo, as for any move that wrote nothing) | "Moved DSP-228 to the top." as today |
| Move to: the group's first-row item in a group | `before` the first shown row of the group. Under a filter it is worded "Above DSP-214" (the key of that row) instead of "To the top", and offered only when the row is the third shown or lower: from the second, it would send exactly what Move up sends | "Moved DSP-236 above DSP-214." |
| Move to: a sprint, another epic, "No epic" | as today; the epics offered are the groups shown (under an Epic filter, only the filter's epics and, when `none` is among them, "No epic") | as today |
| Drag an epic's head between heads, Alt+Arrow on a fold | `before` the shown epic below / `after` the shown epic above (today's `moveEpic`); under an Epic filter, epics the filter hides between them keep their places | "Before Billing export" / "After Depot handover"; said, no toast, as today |
| Undo of any of these | `POST /projects/:key/undo` with the move's own request, as today | As today, except where no shown row was above the moved row under a filter: hidden rows may lie above it, so "back to the top" would be false. `undoOf` also records the shown row below, and the toast names it: "Moved DSP-273 back above DSP-214."; with no shown row above or below (it was the only row shown), "Moved DSP-273 back to its place.". Unfiltered, "Moved DSP-273 back to the top." as today |

**`samePlace` under a filter.** A drop or a menu choice whose anchor is a shown neighbour the row already has sends nothing, as today: the person changed nothing they can see. `at: 'top'` and `at: 'bottom'` are never short-circuited under a filter (above): the first row shown is not known to be first.

**Edge sentences.** Alt+Arrow at the first or last row shown, said politely, never toasted:

| Where | Under a filter |
|---|---|
| One list or a sprint, up | "DSP-228 is the first issue your filters show. To the top in Move to puts it above every issue." |
| One list or a sprint, down, more pages | "DSP-228 is the last issue shown. Show more shows the issues after it." |
| One list or a sprint, down, no more pages | "DSP-228 is the last issue your filters show. To the bottom in Move to puts it below every issue." |
| A group, up | "DSP-228 is the first issue your filters show in Driver app works offline in tunnels and car parks. Move to sends it to another epic." |
| A group, down, more pages | today's "DSP-228 is the last row shown of Driver app works offline in tunnels and car parks. Show more shows the rows after it." |
| A group, down, no more pages | "DSP-228 is the last issue your filters show in Driver app works offline in tunnels and car parks. Move to sends it to another epic." |

Unfiltered, today's sentences stay word for word.

**Why the anchors are honest.** The server places a block directly next to its anchor in the whole order (`placeBlock`), so "After DSP-228" is exactly true: the row is the next issue after DSP-228 in the order, filtered or not. The rows between DSP-228 and the shown row below it, if any, are now below the moved row; they did not move, and their order among themselves is unchanged. That is already how every drop works today, since other groups' rows and the sprints' rows lie between a group's shown rows in the one order.

**Undo stays exact.** The order route records the moved issue's neighbours in the whole order, hidden ones included, and Undo puts it back between the same two or refuses with today's sentences (`place_changed`: "DSP-273 was not put back: the order around its old place changed meanwhile. The backlog was loaded again."). The page paints the row back after the shown row it followed (`undoOf`), which is where the server puts it as far as the filtered screen can show.

**A filter change ends a standing Undo with its toast.** A filter change is a navigation, so the toast and its Undo go together (`ToastService` dismisses on every `NavigationEnd`), on the backlog as on the board and the issue list; no sentence is said, since nothing changed. Focus is in the filter bar already (the change came from it), so nothing is moved. The page then forgets its Undo (`undoable`) when the filter generation changes, never by the address alone: a move made after the address changed but before the new lists answered offers its toast after the navigation, so that toast stands, and when the new lists answer the page takes its Undo back with `toasts.withdraw()` (the toast keeps its sentence, no "changed meanwhile"), because the row it would paint back may now be hidden. The `movedSince` check runs only on reads with the same filter generation as the move's, so a filter never makes it say "changed meanwhile". The board is not changed.

### Rows that stop matching

No gesture on the backlog can make a row stop matching the filter: moves change the sprint, the place and the epic, the filter has no Sprint key, and a parent change is offered only into groups the filter shows (Move to and drops in the grouped view; One list has no parent move). Undo of a join puts a row back into the group it came from, which is shown. A move still on its way when the filter changes is the one hole, closed by order: the filter change's read is queued behind the moves already sent (`this.queue`, as each move is, through `reload`, never `load`, which would drop them), so the new lists are read after those moves are written and show them as the server holds them; a move made after the change and before its answer is queued behind the filtered read and painted onto the new lists when they come, where its row and anchor show; where the new filter hides either, the row shows as the server holds it at the next read So, as on the issue list and the board, what is on screen is the last answer with the person's own moves on top, and a change made elsewhere (another person, the issue page in another tab) shows at the next read: a filter change, a move's refusal, Try again, the view switch, Show more for the rows it brings, or a reload.

A created issue (New issue, or C) goes where it goes today (the bottom of the backlog, its epic's group, or its sprint) only when `matches(issue, filters, me)` says it belongs; otherwise its toast is the issue list's: "Created DSP-284. It is hidden by your filters." with its link. The dialog's placing into a sprint reads the lists again, with the filter.

### The web: every state

- **Loading the page with a filter in the address.** The page's skeleton as today, the bar with its pills already showing the address's values ("Epic: DSP-180" until the epics are read, then the name, as on the board), no Showing line until the first answer.
- **Filtered, ready.** The Showing line's sentence (`summary`): "Showing issues assigned to you.", "Showing issues assigned to Anna K.", "Showing issues nobody is assigned to.", "Showing issues labelled depot.", "Showing issues matching “offline”.", "Showing issues without an epic.", "Showing issues matching your filters."; with one epic alone, its tag in the line followed by "Show all" and "Open the epic":

```
[◇ Driver app works offline in tunnels and car parks]  Show all  Open the epic
```

- **A filter change on its way.** Rows of the last answer stay; after `--delay-busy` the line shows the spinner and "Updating…" (never announced); the answer swaps rows without motion and the new sentence is said once.
- **A filter change failed** (any list's read, the epics list's, or the project's). Every list keeps the last answer's rows; the line says the last answer's sentence, then "The backlog could not be updated." and Try again, as the board's. Try again reads with the address's filter. A single group failing is a group state (above), not this one.
- **Nothing matches anywhere.** Each list says "Nothing matches these filters." in its place; the Showing line offers Clear filters. No page-wide empty state is added.

```
Showing issues matching your filters.  Clear filters
┌ Backlog ──────────────────────────────┐  ┌ Sprints ─────────────────────────┐
│ Nothing matches these filters.        │  │ Sprint 15 · next           Edit │
└───────────────────────────────────────┘  │ Nothing matches these filters.   │
                                           │ Sizes …  Begins Mon 30 Nov       │
                                           └──────────────────────────────────┘
```

- **Grouped, only epic-level types in Type.**

```
Not in a sprint, by epic
Epics head the groups and are never rows of them. One list shows them as rows.  Show One list
▾ [◇] Driver app works offline…  DSP-180      ▬▬▬ 40% done  →
▾ [◇] Billing export  DSP-193                 ▬ 10% done    →
▾ No epic
```

- **Move to under a filter**, the menu of DSP-236 in the Driver app group, the third row shown, where DSP-214 is the first (unfiltered, the third item reads "To the top"):

```
Move DSP-236 to
  Move up
  Move down
  Above DSP-214
  Into a sprint
    Sprint 15, next
    Sprint 16
  Into an epic
    [◇] Billing export            DSP-193
    No epic
```

- **Grouped, the Epic filter leaves no group** (`epic=DSP-188` alone, a deleted epic):

```
Not in a sprint, by epic
Nothing matches these filters.
```

- **A failed update**, the lists keeping the last answer's rows:

```
Showing issues assigned to you.  The backlog could not be updated.  Try again
```

- **Clear filters, Show all.** Push one history entry, read without the filter, focus the text field (the board's `clear`).
- **A Viewer, an archived project.** The bar, the Showing line and every empty list's "Nothing matches these filters." as for everyone; no handles, no Move to, no drops, and no drop sentence, as today.
- **Narrow, 390 px.** The header's title line wraps as today (the switch and New issue under the title), then the text field on its own line at full width, then the pills wrapping onto as many lines as they need, then the Showing line wrapping its sentence and its actions; the panes stack (backlog, then sprints) as today. Drag is off below 900 px, Move to is the way; its menu and the edge sentences are the same. No horizontal scroll.

```
Backlog
By epic, in the epics' order; inside each, your order.
[Grouped by epic|One list]       [+ New issue]
[ Filter by title or key                     ]
(Epic: Billing export) (Type) (Assignee)
(Priority) (Label)
Showing the issues of [◇ Billing export]
Show all  Open the epic
▾ [◇] Billing export  ▬
  DSP-193 …
Sprints
  Sprint 15 · next
  Nothing matches these filters.
```

- **Dark.** Tokens only; nothing new is coloured.
- **Reduced motion.** Nothing moves on a filter change in any mode; moves under a filter animate as today and not at all under reduced motion.
- **Keyboard.** Tab reaches the view switch, New issue, the text field, each pill, the Showing line's actions, then the panes, as on the board. C opens New issue except while typing in a field (`opensOnKey`, as today). No new key. Every gesture above has its keyboard way (Alt+Arrow, Move to), unchanged.
- **Screen readers.** The bar and its menus as on the board; each answered filter change is said once through the Showing line; the edge sentences above; toasts in the app's live region.

### The command menu

Unchanged. The board and the issue list offer no filter commands, and the backlog's commands (New issue, Plan a sprint, End the sprint now) do not depend on the filter.

## Constraints

- **The initial bundle** (warning at 396 kB, about 394.3 kB used). Nothing eager changes: the filter bar, its menus, `FilterChoices` and `app-backlog-filters` load with the backlog's lazy route (the bar already ships in the board's and the list's chunks; the build may move it to a shared lazy chunk). The PR records `main-*.js` before and after; it must not grow.
- **Component styles, 4 kB each.** No new rule in `backlog-page.css`, `backlog-list.css` or `backlog-drag.css`; the Showing line's rules are `app-backlog-filters`' own. The sentence above the groups for epic-level types reuses the existing `.epics-failed` rule of `backlog-page.css` (a quiet line with a link-look button) by its class, adding no rule; the build's style budget is the check.
- **`scripts/tokens.test.mjs`**: no new token, no colour literal, no raw length (the copied `.summary` rules use the tokens they use on the board), no `::ng-deep`.
- **`scripts/ui-boundaries.test.mjs`**: `app-backlog-filters` is feature-local in `issues/`; nothing in `ui/` imports it. The styleguide shows it, so `issues/backlog-filters.ts` joins the list of feature parts the styleguide may import (`FEATURES` in that script).
- **One filter model.** `Filters`, `parseFilters`, `filterParams`, `filterPairs`, `summary`, `oneEpic` and `matches` are reused as they are; the backlog adds no filter key and no sentence to `summary`. The empty sentence is the issue list's "Nothing matches these filters.", one string, moved from `issue-list-page.ts` to `filters.ts` so both import it. `matches` keeps its comment "Mirrors IssueService.search: change both".
- **Pinned behaviour.** `e2e/flows/backlog.spec.ts` and `e2e/flows/epics-backlog.spec.ts` run unfiltered and must pass unchanged; the unfiltered words (edge sentences, empty sentences, menu labels) stay word for word. `e2e/flows/filters.spec.ts` (the issue list) is untouched.

## Left to the builder

The internal names of signals and functions; how the store keeps "the filters of the lists shown" (the issue list's `shown` is the model); the skeleton during a filter change (none: rows stay); the styleguide's entry for `app-backlog-filters` (filtered, one epic, updating, failed, both themes, 390; the plan names its file and measures); the demo seed needs nothing new (Dispatch's epics, Anna K.'s and Piotr's issues already make every filter show something). Anything stated exactly above is not left.

## Calls made while writing

1. The backlog takes the board's bar whole (Epic first, no Status, no Sprint), rather than a third arrangement of the same pills: the two planning views read the same, and a link moves between them without losing a key (the board takes exactly these keys).
2. The filter is applied by each list's own server read, never by the web to loaded rows; the only API change is the epics list's `epic` key, so the grouped view's heads are the filter's epics at once, beyond the first twenty too.
3. A drop anchors to the shown row the ghost names, by today's rule (after the row above within a list, before the row below into another epic or "No epic"), with and without a filter; no wording can depend on hidden rows the web cannot see, so the words name the anchor. Within the backlog's lists and for joins they already did; a drop into or out of a sprint, and a drop into "No epic", name only the list today, so under a filter their ghost and toast gain the anchor ("Into Sprint 15, after DSP-233", "Leaves its epic, above DSP-251"), and unfiltered they stay as pinned.
4. Under a filter, a drop into a list that shows no open row goes to the end Move to uses for that list (a sprint's bottom, the backlog's top, a group by keeping its place), never to `placeForDrop`'s `at: 'top'` of an empty list, which under a filter would put the row above every hidden row of a sprint.
5. A filter change reads the lists after the moves already on their way (the read waits on the store's move queue through `reload`, never `load`, which would drop them), so no move answered later is painted onto lists read with another filter; every one-list read carries the filter of the lists shown and is dropped when a filter change came after it was sent.
6. Alt+Arrow steps over hidden rows to the next shown one: one step in what the person sees. A step that only passed a hidden row would change nothing visible and say nothing true.
7. Under a filter, "To the top" and "To the bottom" in One list and a sprint are always offered and always sent, because the first or last row shown may not be the first or last in the order; in a group, the first-row item names the row ("Above DSP-214"), because there is no "top of a group" place and the row shown first may not be the group's first. It is offered from the third row shown, since from the second it is Move up.
8. Empty lists under a filter stay with one sentence, the issue list's "Nothing matches these filters.", the same string in every list, group and sprint and for every role, rather than an epic-specific or sprint-specific one: the page reads no counts and cannot tell filtered empty from empty, and a third wording beside the board's and the list's would break consistency.
9. The shares on group heads, the sprint meter and a sprint's size tally stay unfiltered: they describe the epic and the sprint. A filtered share would be a number about the view, which the no-totals rule keeps off the page.
10. The Showing line shows only while filtered, as the board's, not always, as the issue list's: the backlog's lead sentence already says what the page shows unfiltered, and the list's unfiltered "Showing all issues." would be false here (no done issue, the active sprint folded).
11. A filter change ends a standing Undo with its toast, as every navigation does; the board is not changed. The page forgets its Undo when the filter generation changes and withdraws, without a sentence, a toast offered between the change and its answer.
12. Under a filter, Undo of a move from the first shown row says "back above DSP-214" (the shown row below), never "back to the top", which hidden rows may make false.
13. "Open board" on the folded active sprint carries the filter, since the board takes exactly the backlog's keys.
14. The text filter matches rows only, never an epic's title to bring its group's rows.
15. Grouped, with only epic-level types chosen, the pane says once that epics are heads and offers One list, instead of drawing every group with the empty sentence, and the groups send no row reads.
16. Under an Epic filter the lead never says "No epics yet": that lead is chosen only from an unfiltered epics read.
17. No "/" or "F" key, since no other view has one.

## Open questions

Each is built as the default named; the other answer's cost follows.

1. **A Status pill on the backlog.** Built: none, as on the board. Other answer: `[withStatus]="true"`, `status` kept in the address and sent; an hour of code and its flow, but the backlog then filters by something its rows do not show, and the two planning views' bars differ.
2. **Where a drop lands among hidden rows.** Built: next to the row the ghost names, by today's rule. Other answer, next to the shown row on the side the row came from, so it passes as few hidden rows as possible: `dropped` chooses the anchor by the drag's direction, `dragWords` and the toast follow, the flows pin both directions; about half a day, and the ghost's words then flip as the pointer crosses the row's own old place.
3. **Empty groups and sprints under a filter.** Built: kept with "Nothing matches these filters.". Other answer, hidden, with one line under the pane naming the epics that show nothing: about half a day; the groups below move whenever the filter changes, and a hidden group cannot take a drop.
4. **A group's top under a filter.** Built: "Above DSP-214", before the first shown row. Other answer, a true "To the top of Driver app…" above the group's hidden rows: `/order` gains a place `{ at: 'top', parent }` (the first rank of the epic's backlog rows), Undo needs nothing new (it records neighbours); about a day with its API tests.
5. **A standing Undo when the filter changes.** Built: it goes with its toast, as on every navigation of the app, and a toast offered between the change and its answer loses its Undo without a sentence. Other answer, kept: `ToastService` would have to spare query-only navigations (a global change felt on the board and the issue list too), Undo would paint back a row the new filter may hide (the store's `away` path for rows no list holds), and the page must skip painting a hidden row while still sending the Undo; about a day with the other pages' flows, and a row that reappears in a filtered list for a moment is the risk.
6. **Epic heads moving under an Epic filter.** Built: they move among the shown heads by the same anchor rule as rows, hidden epics keeping their places. Other answer, head drags and Alt+Arrow on folds switched off while an Epic filter is on (the epics' order set only with every epic in view): one condition in `EpicDrag.enabled` and the fold's key handler, and a sentence for Alt+Arrow ("Clear the epic filter to reorder the epics.").
7. **The Showing line.** Built: only while filtered (the board's rule); the panes shift by its one line when filtering starts and ends, in the frame the rows change. Other answer, always: no shift at all, but the list's "Showing all issues." is false on the backlog, so `summary` would need a backlog sentence ("Showing everything not done.", say) the board and the list do not have; an hour, and a line more on every visit.
8. **"Open board" carrying the filter.** Built: it does. Other answer, today's plain link: nothing to build; the board then opens unfiltered after a filtered plan.

## Verification

API, end to end (`apps/api/test/epics-read.e2e-spec.ts` and the list's existing file): `GET /projects/:key/epics?epic=DSP-180&epic=DSP-193` answers only those two, in rank order, with their counts; an epic beyond the first twenty is answered; `none`, an unknown, a deleted, a standard issue's and another project's key match nothing; 21 values are refused (422) as every repeated key; `epic` with `text` and `cursor`. `GET /projects/:key/issues?sprint=backlog` with each filter key alone and together, and with `epic=<key>` plus other keys, pages to the end giving exactly the matching backlog rows in the one order, once each; the same for `sprint=<number>`.

Web unit specs: the backlog's list paths with the filter (a group's request carries its own epic and never the filter's; One list's and a sprint's carry the filter's); the epics request with the filter's keys; the groups shown under an Epic filter (with and without `none`); `menuMoves` under a filter (One list's and a sprint's ends always offered; a group's first-row item worded "Above <key>"); `samePlace` never short-circuiting `at` under a filter; each edge sentence, filtered and unfiltered (unfiltered word for word as today); the empty sentence in a group, One list and a sprint, for a Planner and a Viewer; the no-group line under an Epic filter of only not-found keys; the lead under an Epic filter whose answer is empty; the epic-level-types sentence and no group read sent in that case; `add` with `matches` and the "hidden by your filters" toast; a toast offered between a filter change and its answer losing its Undo without a sentence, and `movedSince` silent across a filter change; a Show more, a read back, a group's Try again and "Show more epics" sent before a filter change and answered after it, each dropped, with the new read's "loading more" mark kept; a move waiting in the queue when the filter changes is sent, then the filtered read; Undo's sentence naming the shown row below under a filter, "back to its place" for the only row shown, and "back to the top" unfiltered; "Leaves its epic, above DSP-251" and its toast; a group's "Above <key>" absent for the first and second rows shown; "Open board" carrying exactly the board's keys.

Browser flow `e2e/flows/backlog-filters.spec.ts`, at 1440 and at 390 × 844 with touch, light and dark: a filtered address opens filtered in both views and keeps the filter across the switch and a reload; Back and Forward step through filter changes; the Showing line's sentences, one epic's tag with Show all and Open the epic, Clear filters focusing the field; both panes narrowed by one filter, a filtered-empty group and sprint with the sentence; a drag between two shown rows with hidden rows between them lands directly after the named row (checked by reading the list unfiltered afterwards) and its Undo puts it back exactly (checked the same way); Alt+Arrow over hidden rows; "To the top" under a filter from the first shown row; a group's "Above <key>"; a join on a filtered-empty group's head; a drop into "No epic" naming its anchor; Show more under a filter; a filter change while Undo stands dismisses the toast; a Viewer's filtered-empty sprint says the sentence; New issue hidden by the filter; the failed update state with Try again (a route stub); no horizontal scroll at 390; axe on each state.

Budgets: the initial bundle before and after (unchanged); every component style under 4 kB.

A reviewer who did not build it puts the backlog, the board and the issue list side by side, filtered the same way, at 1440 and 390 in both themes, and checks that the bar, the pills, the menus and the Showing line are the same parts in the same places and read the same.

The merge bar of each delivery is fixed in the plan before its review: `pnpm run ci` green on the branch (lint, types, unit, the API end-to-end suite, the web build with its budgets, the browser flows, axe); the delivery's checks above written and passing; one review by someone who did not build it, its blocking findings fixed before merge.

## Build order

Three deliveries, one after another, each with one review and one full CI run (the plan, `docs/superpowers/plans/2026-11-27-wilco-backlog-filters.md`, sizes them): 1. the epics list's `epic` key and its tests (the API alone); 2. the store, placement and messages taking a filter, inert until one is given (the filtered reads, the shown filter and its generation, the menus, `samePlace`, the edge sentences, the drag words and toasts with their anchors, Undo's sentence), with unit specs, every unfiltered word unchanged; 3. the page: the bar in the header, `app-backlog-filters` as the Showing line, every state, the empty sentences, the lead, the Undo on a filter change, `add` with `matches`, "Open board" with the filter, the styleguide entry, the flow, the README's backlog paragraph and the design system's Showing line row naming the backlog, and this design's "As built" notes.

## Later

- One shared component for the filter line and the Showing line of the board, the issue list and the backlog, replacing the three pages' own `.summary` rules.
- A true "top of this epic" place (question 4's other answer), if planners ask for it.
- Saved filters per person, if the team finds itself pasting the same addresses.

## As built

Delivery 1 (the epics list's `epic` key): a malformed key (`dsp-180x`) is refused with 400 and the field named, not answered with an empty list, because `repeated(FILTER_VALUE.epic)` checks the key's form before the service, as the rows' `epic` does on the issue list; a key of the right form that is not this project's live epic (unknown, deleted, a standard issue, another project's) matches nothing. Every invalid query of this API answers 400 (`invalid_request`), so 21 values answer 400, not 422.

Delivery 2 (the store, placement and words): two filtered sentences the tables do not write are added so the words name the anchor the request uses: a drop into "No epic" below its last shown row says "Leaves its epic, below DSP-268" and "DSP-273 left its epic, below DSP-268.", and a sprint's row dropped above One list's first shown row says "To the backlog, before DSP-214". The edge sentences and the "To the top" label live in `backlog-messages.ts` (`edgeSentence`, `topLabel`); the menus' epics are the store's `epicChoices`; `add` takes the person's id (`add(body, me)`). A one-list read sent between a filter change and its answer is dropped as well as one sent before it, and during a filter change an epics read that fails is a failed update, not a fall back to One list.

Delivery 3 (the page):

- The Showing line comes with the first filtered answer and goes with the answer of Clear filters, in the frame the rows change, as this design says; measured frame by frame, the panes move once, by its line, and nothing eases. The board shows its line as soon as the address is filtered, before the answer, so for the moment a first filter takes to answer the board already shows its line and the backlog does not yet; the parts, words, places and rules are the board's. A new line says nothing of its own first sentence (`app-result-summary`), so the page says the answer that brings the line, once; the page's first answer is not said, as nowhere. So the first filter set on an unfiltered backlog shows no "Updating…" (there is no line yet): the rows of the last answer stay until the new ones come; every later change while filtered shows it after `--delay-busy`.
- A change that fails from an unfiltered backlog says the board's words: "Showing all issues." then "The backlog could not be updated." with Try again and Clear filters (the line keeps the last answer's sentence, as the board's does). After Try again answers, its button is gone and focus goes to the page's heading, as on the board.
- Move to and Alt+Arrow keep today's words under a filter ("Moved DSP-273 to Sprint 15."); only a drag names its anchor in the toast, as the gesture table says ("as today" for Move to). The menus and the edge sentences follow the filter.
- An empty planned sprint under a filter says "Nothing matches these filters." in the sprint's existing drop area (the dashed area of "Drop issues here…", as the board's empty column says "No cards." under a filter), for every role; One list says it in the same slot; a group says it as plain text on its rows' inset, as its own empty sentences do.
- With only epic-level types in Type the groups show their heads alone: their list area is folded (it takes no room and still takes a drop on the head), and the pane's one sentence says why.
- The bar is projected into the header's filter line as the line's own flex item (`ngProjectAs="[filters]"`), so it shrinks to the line and wraps at 390 with a long epic's pill as the board's does; no rule was added to `backlog-page.css`.
- The address is written whole by the bar, Clear filters and Show all (the backlog has no other query key), so the keys stay in the canonical order whatever order the address had; `status` and `sprint` are dropped on the first write.
- A move made under one filter and standing when another filter's answer is painted loses its Undo without a sentence (the store's `shownRevision`), checked before `movedSince`, so a filter never says "changed meanwhile".
- A created issue placed into a sprint by the dialog is said hidden when the lists read again with the filter do not show it; one left in the backlog is said hidden when the filter does not match it (`matches`), and no row is added.
- The styleguide may import `issues/backlog-filters.ts` through `STYLEGUIDE_SHOWS` (the list of feature parts it shows) in `scripts/ui-boundaries.test.mjs`. Its spec measures the line against the design tokens the board's `.summary` uses (there is no board Showing line sample in the styleguide to read from).
- The browser flow builds its own Dispatch project, as the other flows do, with a sprint running from today (for "Open board") and two planned after it; "Show more" under a filter is proven by the unit specs and the browser drive, not by the flow.
- A filter change that hides the row focus was on (Back, Forward, a pill) puts focus on the page's heading once the lists answer, as the board's does, never on the body.
- Undo's "Moved DSP-273 back to its place." is in `backSentence` but no page gesture reaches it: a move within a list needs another shown row, so the only row shown never moves within its list; across lists Undo names the list, as today.
- The styleguide's failed Showing line is an alert, as the page's is, so it is shown on demand ("Show the failed update"), as the dialogs are, and the page's other alerts are found alone.
- The flow checks "Open board" by its address (the board's keys of the filter), not by opening the board.
