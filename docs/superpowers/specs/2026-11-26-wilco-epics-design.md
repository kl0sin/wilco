# wilco: epics and parent issues

Status: on 2026-11-26 the owner reviewed the third round of the working prototype in `.superpowers/prototypes/epics/` (`index.html` and `notes.md`) and decided: the backlog is grouped by epic by default, with a One list switch beside it; the epic is one tag everywhere ("Tag alone" with the "Outlined glyph"), with no second accent; the Parent row in an issue's Details is one line, the epic's key and then its tag, cut with an ellipsis. Options 2 to 4 of the prototype's bar and its "Solid mark" are leftovers of an interrupted round and are not built. He has not answered six further questions; this document builds the defaults listed under "Open questions" (1 to 6), each with what the other answer would cost, and adds a seventh found while reading the code (the rail row's height). The code was read on `feat/epics` (soft delete and restore of an issue are built there). A builder's check of this document against the code was answered on the same day (the trial import's colour, one filter key `epic` end to end, the backlog's lists in the store, the built header and crumbs, a bound on the grouped backlog's requests, the prototype's empty sentences and 390 head, the shares after a move, when the colour is refused, the colour on board cards, and old children of a former epic). The links design on `feat/issue-links` (`2026-11-26-wilco-issue-links-design.md`) is the nearest precedent and is read beside this one: both change `undo.service.ts`, `board-cards.ts`, the contracts and the MCP tools, so whichever lands second rebases onto the other (see "Constraints").

## Intent and why

Work in a project comes in pieces larger than an issue: "Driver app works offline in tunnels and car parks" is thirty issues over three sprints. wilco has the word for it already (the software template makes an Epic type, `issue_type.level` is `epic` or `standard`, and every issue row has a `parent_id`), but nothing writes `parent_id`, nothing reads it beyond MCP's `search_issues`, and an epic is today an issue like any other with a different glyph. So the backlog cannot say which pieces belong together, a board card cannot say what larger thing it serves, and an epic cannot say how far along it is. This design makes the parent a fact that the backlog groups by, every card and row names with one tag, the epic's page gathers, and MCP clients can read and write, without changing the one order the team plans by.

## Goals

1. Anyone who may change an issue can put it in an epic of its project, move it to another or take it out: from the issue page's Parent row, by a drop or Move to in the backlog, from the epic page, from the New issue dialog and from the command menu. Every such change made by one person on one issue has Undo in its toast.
2. The backlog shows the issues not in a sprint grouped by epic, in the epics' own order, each group in the one order, "No epic" last, every group paged on its own, honestly; a One list switch beside it shows today's single order.
3. The epic is one tag everywhere it is named: a tinted chip with the epic glyph (outlined) and the epic's name in its colour. Board cards, One list rows, sprint rows, the issue list, the board's done panel, the issue page's header and Details, and the command menu draw that one component.
4. Every epic has one of five colours, given in order when it is made; a project Admin may change it on the epic page.
5. The epic's page shows its share done and in progress, its issues by sprint and an adder that makes a new issue in the epic or brings an existing one in.
6. The board and the issue list filter by epic, "No epic" included, and a click on a card's tag filters the board as a label chip does.
7. Every parent change is in the child's history with who, when and over which channel; Activity shows it with the epic's current name.
8. REST and MCP say the same with the same rules; MCP clients read an issue's epic and set it.
9. Nothing new enters the initial bundle beyond the colour tokens, and no page grows a request per row: the grouped backlog's epics and groups cost at most 22 requests on load, however many epics the project has.

## Non-goals

A hierarchy deeper than two levels (an epic has no parent; sub-tasks are not part of this). Parents across projects. Moving an issue to another project (no such command exists; `moved_project` is reserved in `issue_event.kind` and unused). An epic's own dates, roadmap or timeline. Rolling an epic's status from its children. Sums of sizes, points or counts per epic shown anywhere. Epic lanes ("swimlanes") on the board. A per-person setting stored on the server for the backlog view or its folds (question 6). Importing Jira parents (the trial import keeps reporting `parent_skipped`). An "added to this epic" line in the epic's own Activity (see "Calls made while writing" 5).

## Anti-goals

A coloured left edge, side border, top band, gradient, glow or tinted card or row anywhere, for an epic or anything else: the owner rejected the edge outright as a stock accent and nothing replaces it. A second shape for the epic: a swatch, a solid mark, a bare coloured name or a dot where the tag belongs. A Parent row taller than its neighbours or wrapping to a second line. A count of issues per epic on any page (the share is drawn as a bar and a percentage, as the prototype draws it, never "12 of 30"). Orange anywhere in this feature except where the app already uses it (the main action, today, "new since your last visit", a field's caret), and the light on a drop target while a drag is over it, where something is about to happen. A box inside a box: the group's rows are the list's rows, the epic page's sections are inside one card, the menus are the app's menus. Grouping the backlog's pages of a single paged list on the client. A parent change that rewrites the issue's place in the one order unless the person dropped it between two rows. A rule that refuses planning an epic into a sprint (question 5). Colour carrying meaning alone: the glyph and the name always come with it, and a screen reader hears "Epic: <name>".

## The owner's decisions

1. The backlog is "Grouped by epic" by default, with "One list" beside it (2026-11-26).
2. The epic on a board card, and everywhere else, is one tag after the key: tinted, the outlined epic glyph and the name in the epic's colour. No coloured edge on cards or rows; no side border, gradient, glow, tinted card or top band (2026-11-26).
3. In an issue's Details the Parent row is one line: the key first, then the tag, cut with an ellipsis when the name is long, as tall as every other row (2026-11-26, measured in the prototype at 34 px, where every row is 34 px; see "Open questions" 7 for the built rail).
4. Standing rules: consistency between views is a hard rule; no box inside a box; no heavy outlines; orange only for "something is about to happen here"; no totals (the shares per epic, as the prototype draws them, are the limit); a writing field shows focus with its caret alone; light and dark; 390 px; reduced motion.

## What the code has today

Read on this tree; each point decides something below.

- **Types.** `issue_type.level` is `epic` or `standard` (0003); `icon` is `task`, `bug` or `epic` (0008). The software template makes Task, Bug and Epic (level `epic`); the simple template makes Task only, so a simple project has no epics until an Admin adds an epic-level type. `ProjectWorkflowService` changes a type's level only while no live issue uses it (decision 9 there), refuses it during an import, and a retired type's issues move only to a type of the same level.
- **Parent.** `issue.parent_id uuid references issue(id)` exists since 0003 with no index and no project check: a parent in another project is not refused by the database. No command writes it: `createIssueSchema` and `updateIssueSchema` have no parent, the Jira import reports `parent_skipped`. `issueSchema` answers `parentId`; `issueListItemSchema` (and so `BoardCard`, which extends it, and the command menu's results) has no parent. `IssueService.search` already filters by `parentKey` (a key, visible and not deleted), exposed only by MCP `search_issues`.
- **Changing an issue's type.** `IssueService.update` accepts any live type of the project, epic level included, with no rule: today a Bug can become an Epic and back freely. It holds the project `FOR KEY SHARE` and the issue `FOR NO KEY UPDATE`.
- **The one order.** `rank` (collate "C") over every row of the project, deleted ones included; `POST /projects/:key/order` (`PlanningService.place`) moves one to fifty keys as a block next to `before` or `after` one key, or to `at` an end of a sprint or the backlog, and with `sprint` into a sprint or the backlog; no place keeps the rank. It holds the project `FOR NO KEY UPDATE` and the moving issues `FOR NO KEY UPDATE`, never bumps `version` or `updated_at`, writes `field_changed` rows for `sprint` and `rank`, and answers `move` (its request id) for one key. Nothing in it looks at an issue's type: **an epic can be planned into a sprint today**, and it then shows as a card on that sprint's board. That is what question 5 keeps.
- **The backlog read.** `GET /projects/:key/issues?sprint=backlog`, 50 a page (`limit` up to 100), open first then by rank, cursor `[done, rank]`, walking `issue_project_list (project_id, done, rank) where deleted_at is null`. Epics are rows of it like any issue. The web keeps lists by `ListId` with a cursor each (`backlog.store.ts`), but `ListId` is `'backlog' | number` (`placement.ts`) and `'backlog'` is one list everywhere: `applyPlace`, `menuMoves`, `placeForStep`, the store's `listPath`, `motionName` (`backlog-list.ts`) and the store's checks of the backlog's cursor after a create and on reload. Grouping widens `ListId` (see "The web: the backlog, grouped by epic", "The lists in the store"). A list row carries no rank (`issueListItemSchema`), so the web cannot place a row among another list's rows by its rank on its own.
- **The issue page's header and crumbs.** The key line is the type's glyph and the key only (`issue-header.ts`), with no "Bug in Dispatch" words; the crumbs are "Dispatch › Issues › DSP-221" (`issue-page.html`).
- **The issue page's Sprint row** changes the sprint through `/order` with no version (`issue.store.ts`, `plan`), not through `PATCH`. The Parent row follows it.
- **The rail's rows** are `--rail-row` tall: `--control-sm`, 28 px, at 640 px and wider, `--control-lg` (36 px) below (`details-rail.ts`). The prototype's rail rows are 34 px. Not the same number; see "Open questions" 7.
- **Undo** (`undo.service.ts`) knows four parts of a move, `status`, `resolution`, `sprint` and `rank`; any other row of the request answers `move_not_found`, and any later row on the issue answers `moved_meanwhile` (a part) or `changed_meanwhile` (anything else).
- **Soft delete** (`IssueService.setDeleted`, project Admins): `deleted_at`, `deleted_by`, `version + 1`, one `deleted` or `restored` row; under the project lock and the issue `FOR NO KEY UPDATE`. A restore whose status or type was retired meanwhile is refused (`restore_retired`). Nothing touches other issues.
- **History display.** `ID_FIELDS` (status, type, assignee) answer `oldId` and `newId`; people and custom field names are looked up at read time; other displays are stored text. Board cards take the newest non-rank row as their last change (`board-cards.ts`) and word unknown fields "changed a field" (`board-words.ts`).
- **Filters.** The web's `Filters` has status, type, assignee, priority, label and sprint, in the URL in that order; `FILTER_VALUE` and `repeated` in `contracts/mcp.ts` give OR within a key, at most 20 values. The URL's keys are sent to the API as they are (`filterPairs` is the issues request's query, `valueOf` looks up `FILTER_VALUE[key]`), and `issueListQuery` and `boardQuery` are strict objects, so a filter key has one name from the address to the service. `matches` (a new issue in the filtered list, "mirrors IssueService.search") and `summary` (the Showing line) know every key. MCP's `search_issues` already takes `parent`, an issue key. A label chip on a board card is a pointer shortcut through the `LABEL_FILTER` token the board provides; elsewhere the chips are words.
- **The command menu** offers seven verbs on the issue page (move, assign, sprint, copy, edit, comment, delete); its panel loads lazily (`COMMAND_MARKER`).
- **Grants.** The application role has table-level `UPDATE` on `issue`, so a new column needs no grant; `issue_event` inserts are column grants and need none for this design (no new event column).
- **Migrations.** This tree ends at `0012_issue_comments`; `feat/issue-links` adds `0013_issue_links`. Epics take the next free number when built (`0014_epics` if links land first).
- **Budgets.** Initial bundle warning at 396 kB with about 393 kB used; any component's styles at most 4 kB (error). `board-card.css` is 4.6 kB of source today and `backlog-drag.css` 5.5 kB, so nothing epic-related may be added to their files: the tag and the group carry their own styles.

## Approaches considered

**Where the parent lives.**

A. The `parent_id` column on `issue`, as the specification's data model has it (chosen). One parent per issue is what an epic is; the column is there since 0003, the search already filters by it, and a list row gets its epic by one join on the primary key. It needs a project check (a composite foreign key), an index for the grouped backlog, and the rule "only an epic is a parent and an epic has none", which the database cannot say across `issue_type` and which the commands keep under row locks.

B. A link kind ("is in epic") on the `issue_link` table of `feat/issue-links`. It would reuse that design's events and pickers, but the table is not on this tree; a link is between any two issues, in any number, across projects, and is never on a list row (links' non-goals), while a parent is exactly one, in the project, and on every row and card. "At most one" would be a partial unique index on one kind, the grouped backlog would page over a join to a second table, and links change no version and no place, which the grouped backlog's drops need. Rejected.

C. A separate `epic` table (name, colour) with issues pointing at it. Epics would stop being issues: no status, assignee, description, history, comments, links or place in the one order, all of which the prototype's epic page and the group order rely on. Rejected.

**How the grouped backlog pages.**

D. A page per group (chosen). Each epic's group is its own list: `GET /projects/:key/issues?sprint=backlog&epic=DSP-180&limit=20` with its own cursor and "Show more", and one for "No epic" (`epic=none`). Groups show exactly their first rows, in the one order, however large another group is. The cost is one request per open fold on load (closed folds load when opened), bounded by paging the epics 20 at a time: at most 22 requests for the epics and the groups on load whatever the project's size (see "Paging the grouped backlog, exactly").

E. One paged list sorted by epic, then rank. One request, but a group is still filled page by page: with a large first epic, the page ends inside it and the later groups show nothing, or a partial group, until "Show more" at the very foot drops rows into groups above. That is the dishonesty the prototype's notes call out. A lateral join returning the first page of every group in one answer fixes that and is listed under "Later", if the per-group requests are ever measured slow.

F. Group the loaded pages of today's list on the client. Rejected for the same reason as E, more so.

**Where a parent change is written.**

G. Through `POST /projects/:key/order`, the planning command, with a new `parent` (chosen). A parent change is planning, as a sprint change is: no version, no `updated_at`, the project lock every move takes, `move` in the answer, and the drop that changes the parent and the place in one request is one Undo. The issue page's Parent row already has a precedent next to it: the Sprint row writes through `/order`.

H. Through `PATCH /issues/:key` as a field. It would bump the version, so dragging a row into an epic in the backlog would make someone's open description edit on that issue answer 409, while a drag into a sprint does not; a drop changing the parent and the place would be two requests and two Undos. Rejected.

## The design

### Data

**Migration** `0013_epics`, or the next free number when built (`0014_epics` after `0013_issue_links`), added to `migrations/index.ts`:

```sql
-- The epic's colour: a palette name, as a status's colour is (never a colour value).
alter table issue add column epic_color text
  check (epic_color in ('indigo', 'violet', 'plum', 'olive', 'moss'));

-- A parent is an issue of the same project, never the issue itself.
alter table issue drop constraint issue_parent_id_fkey;
alter table issue add constraint issue_parent_same_project
  foreign key (project_id, parent_id) references issue (project_id, id);
alter table issue add constraint issue_parent_not_self check (parent_id <> id);

-- A group of the backlog, an epic's issues, the shares: an epic's live children in the one order.
create index issue_parent_list on issue (project_id, parent_id, (resolved_at is not null), rank)
  where deleted_at is null and parent_id is not null;

-- Every existing epic gets a colour, per project in the order, the five in turn (deleted ones too, so a restore has one).
update issue i set epic_color = (array['indigo', 'violet', 'plum', 'olive', 'moss'])[(e.n % 5) + 1]
from (
  select i2.id, row_number() over (partition by i2.project_id order by i2.rank) - 1 as n
  from issue i2 join issue_type t on t.id = i2.type_id
  where t.level = 'epic'
) e
where i.id = e.id;
```

- The composite foreign key uses the existing `unique (project_id, id)`; with `parent_id` null it checks nothing (MATCH SIMPLE). `parent_id` is null on every row today (nothing writes it, and the import skips parents), so the new constraint validates over no non-null value; the scan is the upgrade's cost, as 0012's was.
- `issue_parent_list` leads with `project_id` so a group's request walks it in its own order and stops after the page (`where project_id = $1 and parent_id = $2 and deleted_at is null order by done, rank`). The search resolves the parent's id first (one indexed lookup) and filters by `issue.parent_id = $id`, not through today's `in (subquery)`, so the planner uses the index. Migration 0006's comment left filter indexes for "when measured slow"; this one is built with the feature because the grouped backlog makes it a query of every load.
- No grant changes: the application role updates `issue` at the table level. `db/db.types.ts` is regenerated (`pnpm --filter api db:types`) for `epic_color`, never edited by hand.
- The trial import still writes no parent. It maps a Jira Epic onto the project's type of the same name, whose level is `epic` (`jira-mapper.ts`), so it gives each epic-level issue it inserts a colour (see the writers table).

**The rule.** An issue's parent, when set, is a live issue of the same project whose type is of level `epic`, and an issue whose type is of level `epic` has no parent. The database holds the same-project and not-self parts; the commands hold the rest, under the locks below. Every read applies the rule again (see "Reads"), so a row that drifted out of it shows as "no epic" rather than as a wrong one.

The writers of `parent_id` and of an issue's level, and what each does:

| Writer | What it checks or does |
|---|---|
| `POST /projects/:key/order` with `parent` | The target epic is read `FOR SHARE` after the project lock: live, this project, epic level, else 422 `{ parent: 'unknown' }` (missing, deleted, malformed, another project) or `{ parent: 'not_epic' }`. The epic's row is locked alone (`select id from issue where project_id = $1 and number = $2 for share`, no join on `issue_type`), and its `deleted_at` and its type's level are read in a second statement after the lock: a join would recheck the old type row after a wait and lose the row, which `update()`'s own comment warns of. Each moving issue, under its `FOR NO KEY UPDATE`, must be of standard level, read the same way, else 422 `{ keys: 'epic' }` (an epic has no parent). |
| `POST /projects/:key/issues` with `parentId` | Under the project lock, the same target check (`{ parentId: 'unknown' \| 'not_epic' }`), read `FOR SHARE`; the new issue's type (given or the default standard type) must be standard, else `{ parentId: 'epic' }`. |
| `PATCH /issues/:key` changing `typeId` to an epic-level type | Refused while the issue has a live epic as its parent: 422 `{ typeId: 'has_parent' }` (the Parent row shows it, so the person can take it out first). A stored `parent_id` that is no longer a live epic (a deleted one) does not refuse it: the same update sets `parent_id` to null and writes a `parent` row (from that id to null), so no epic ever keeps a parent that a restore could bring back. Otherwise the issue gets a colour (below), with no history row of its own (the type row says it). Live issues whose `parent_id` still points at it (left from a time it was an epic, deleted, turned standard in Settings and restored) are let go in the same update: `parent_id` null and one `parent` row on each, so no old child rejoins it unasked. They read as no epic before and after, so nothing shown changes. |
| (Why the line above is needed) | `/order` writes `parent_id` only when an issue's live parent differs, so a stale pointer at a standard issue cannot be taken out through it (its live parent is already none); becoming an epic is the one moment such a pointer would start to count. |
| The trial import (`issue-import.ts`) | Writes no parent. Each issue it inserts whose type is of epic level gets a colour by the same function the create uses (exported from `src/issues`), computed under the project lock it already holds, in insert order. |
| `PATCH /issues/:key` changing `typeId` from epic level to standard | Refused while it has a live child: 422 `{ typeId: 'has_children' }`. The colour is set to null with no row. |
| Settings: a type's level changed | Allowed today only while no live issue uses the type. From standard to epic it now also gives a colour to every issue of that type that has none and sets `parent_id` to null on them, in the same transaction (they are all deleted, since no live issue uses the type; so a restored one comes back as an epic with a colour and no parent; no history row on them, as the level change writes none today); and live issues whose `parent_id` points at any issue of that type are let go as in the `PATCH` row above, with one `parent` row each. From epic to standard it leaves colours alone (unread). |
| Settings: a retired type's issues moved | Same level only (today's rule): no effect. |
| Delete of an epic | Nothing is written on its children. They keep `parent_id` and read as "no epic" while it is deleted (see "Reads"). |
| Restore of an epic | Nothing is written on its children. Those still pointing at it show its tag again; one moved to another epic meanwhile stays there. |
| Delete or restore of a child | Nothing about its parent. |

Why these locks hold the rule: a type change holds the issue `FOR NO KEY UPDATE` (as today), a delete or restore holds it `FOR NO KEY UPDATE` too, and a parent write reads the target epic `FOR SHARE`, which waits for both and is waited for by both. So an epic turning standard, or being deleted, and an issue joining it never interleave: whichever commits second sees the other (a type change counts live children after the wait; a parent write rereads the epic's type and `deleted_at` under its lock). An issue becoming an epic while it is given a parent serialises on the issue's own row, which both commands lock. The type change's child count is `exists (select from issue where project_id = $1 and parent_id = $2 and deleted_at is null)`, on `issue_parent_list`. Letting go of old children (an issue becoming an epic again) is one `update issue set parent_id = null where project_id = $1 and parent_id = $2 and deleted_at is null returning id`, run under the issue's own lock: it waits on any child's row a `/order` holds and rechecks its condition after the wait, so a child given another epic meanwhile is left alone, and `parent` rows are written for the returned ids only.

**Deleting an epic keeps its children's `parent_id`.** Clearing them would write a row on each child, change what the children's history says about a delete they did not undergo, and make a restore unable to put the group back. Keeping them costs one condition in every read and nothing else. The confirm dialog for deleting an epic says so: "Its issues show no epic until it is restored."

**The colour.** One of five palette names, in this order: indigo, violet, plum, olive, moss. Given when an issue becomes an epic (create with an epic type, the trial import of an epic-level issue, a type change, a level change in settings): the first of the five in that order that no live, open (not done) epic of the project has; when all five are taken, the one the fewest live open epics have, the earliest in the order on a tie. Computed under the lock the command already holds; two type changes at the same moment may pick the same colour, which is harmless (colours are not unique, the name always comes with them). A project Admin changes it on the epic page (see "API"). `epic_color` on a standard issue is ignored by every read.

**Reads.** One join gives a row its epic, in `load`, `listRows` and the board's cards:

```sql
left join issue parent on parent.id = issue.parent_id and parent.deleted_at is null
left join issue_type parent_type on parent_type.id = parent.type_id and parent_type.level = 'epic'
-- the epic is (project key, parent.number, parent.title, parent.epic_color) when parent_type.id is not null
```

The `parent` join's condition also requires the row's own type to be of standard level (`type.level = 'standard'`, the type the row is already joined to): an epic never answers a parent, even if a row drifted. The project key is the row's own (same project). A row whose parent is deleted, or no longer of epic level, answers no epic. The epic filter (`epic=<key>`, and MCP's `parent`) applies the same conditions (the child standard, the parent a live epic), so a group never lists an epic as one of its rows. Its `none` means "a standard issue with no live epic": `type.level = 'standard' and (issue.parent_id is null or not exists (select from issue p join issue_type pt on pt.id = p.type_id where p.id = issue.parent_id and p.deleted_at is null and pt.level = 'epic'))`. Epics themselves never match it, so the "No epic" group and the "No epic" filter never list an epic.

**Shares.** An epic's children by status category: live children of standard level (any sprint, any state), counted by `status.category` in one grouped query over the epics asked for (`where project_id = $1 and parent_id = any($ids) and deleted_at is null group by parent_id, category`, on `issue_parent_list`). The API answers counts; the web draws shares only (see "The web").

### API

**Contracts** (`zod/mini`), in `packages/contracts/src/issues.ts` unless named:

```ts
// The five epic colours, in the order they are given (design 2026-11-26-wilco-epics).
export const EPIC_COLORS = ['indigo', 'violet', 'plum', 'olive', 'moss'] as const;
export const epicColorSchema = z.enum(EPIC_COLORS);
export type EpicColor = z.infer<typeof epicColorSchema>;

// An issue's epic as every row, card and page draws it: the tag's key, name and colour.
export const epicRefSchema = z.object({
  key: z.string().check(z.regex(ISSUE_KEY)),
  title: z.string(),
  color: epicColorSchema,
});
export type EpicRef = z.infer<typeof epicRefSchema>;

// An epic's live children by status category: counts, which the web draws as shares only.
export const childCountsSchema = z.object({ todo: z.int(), inProgress: z.int(), done: z.int() });
export type ChildCounts = z.infer<typeof childCountsSchema>;
```

- `issueSchema` gains `parent: z.nullable(epicRefSchema)` (the live epic, by the read rule), `epicColor: z.nullable(epicColorSchema)` (an epic's colour; null for a standard issue) and `children: z.nullable(childCountsSchema)` (an epic's counts; null for a standard issue). `parentId` stays and is answered by the same rule (the live epic's id, or null), so it never names a deleted epic.
- `issueListItemSchema` picks `parent`, `sprint` and `epicColor` too (`epicColor` so an epic's own row in One list draws its own tag). Board cards (`boardCardSchema` extends it), the backlog's rows, the issue list, the command menu's results and `search_issues` all carry the epic with no further change. `sprint` is the open sprint the row is in (null in the backlog), read by the same join as `load`'s; the epic page groups its issues by it. The issue list's answer (`GET /projects/:key/issues`, the backlog's lists too) gives an epic's row its `children` as well (minors round 5, one grouped count when the page holds an epic; optional, on `issueListSchema`'s items only, so the board's cards, links and `search_issues` keep their shape), so the issue page's loading picture draws the share the epic's header will.
- `createIssueSchema` gains `parentId: z.optional(idSchema)`. `updateIssueSchema` omits it (`z.omit(createIssueSchema, { id: true, parentId: true })`): a parent is not changed by `PATCH`. `updateIssueSchema` gains `epicColor: z.optional(epicColorSchema)`.
- `placeIssuesSchema` (`sprints.ts`) gains `parent: z.optional(z.nullable(issueKey))`: an epic's key, or null to take the issues out of their epic; absent leaves the parent as it is. `placedIssuesSchema`'s items gain `parent: z.nullable(epicRefSchema)`, so `orderPlacedSchema` and the MCP tool both answer where each issue is now.
- `undoneSchema` (`boards.ts`) gains `parent: z.nullable(epicRefSchema)`.
- `historyChangeSchema` gains `oldEpic` and `newEpic: z.optional(z.nullable(epicRefSchema))`, filled for a `parent` change with the epic as it is now when it is still a live epic; absent otherwise, when the web shows the key from `oldDisplay` or `newDisplay`.
- `FILTER_VALUE` (`mcp.ts`) gains `epic: z.union([issueKeyInput, z.literal('none')])`; `issueListQuery` and `boardQuery` gain `epic: repeated(FILTER_VALUE.epic)`: OR within the key, at most 20 values, `none` for "a standard issue with no live epic". One name from the address to the service: the web's `Filters`, `FILTER_KEYS` and the URL say `epic`, the query says `epic`, and the service maps it onto its parent filter. MCP's `search_issues` keeps its name, `parent`, and also takes `none`.
- New, `epicSummarySchema` and `epicListSchema` in `issues.ts`, `epicListQuery` in `mcp.ts` beside `issueListQuery` (it uses `textInput` and `cursorInput`): `epicListQuery = z.strictObject({ text: z.optional(textInput), cursor: z.optional(cursorInput), limit: z._default(... 1 to 100, 100) })` and `epicListSchema = z.object({ items: z.array(epicSummarySchema), nextCursor: z.nullable(z.string()) })` with `epicSummarySchema = z.extend(epicRefSchema, { status: statusSchema, children: childCountsSchema })`.

**Endpoints.**

| Endpoint | What changes |
|---|---|
| `POST /projects/:key/order` | Takes `parent`. Under the lock it already takes, after the moving issues are locked: the target epic is read `FOR SHARE` and checked, each moving issue must be standard, then for each issue whose live parent differs, `parent_id` is written with one `field_changed parent` row; then the sprint and the place as today. No `version`, no `updated_at`. `move` is answered for one key when any row was written, as today. A body with `parent` and no place keeps every issue's rank ("keeps its place in your order"). |
| `POST /projects/:key/issues` | Takes `parentId`, checked as above, written at insert; the `created` row is the only history row, as for every field set at creation. |
| `PATCH /issues/:key` | Type changes follow the rule table. `epicColor`, checked only when it differs from the stored colour (as `update()` checks every field only when it changes, so a Member's `PATCH` carrying the unchanged colour is not refused): it needs `administer` on the project, checked right after the `update` ability and before the archive and the version, so a Member's refusal is a 403 recorded as `issue_updated` denied whatever else the body holds; then only on an issue whose type after the save is of epic level (else 422 `{ epicColor: 'not_epic' }`); one `field_changed color` row (values and displays are the names); `version + 1` as any `PATCH`. |
| `GET /projects/:key/issues`, `GET /projects/:key/board` | Take `epic` (keys and `none`). A key that is malformed, unknown, deleted, of another project or not an epic matches nothing (as `parentKey` does today, never 404 or 422). One key resolves to an id first, so the list walks `issue_parent_list`. |
| `GET /projects/:key/epics` (new) | The project's live epics that are not done, plus done ones that still have an open child, in the one order (by rank alone), `limit` 1 to 100 (default 100) with a cursor over rank, `text` matching part of the title or the start of the key as the issue list's `text` does. Each with its counts. Readers of the project only (404 otherwise, as every project read). The backlog's groups, the Parent menu, the Epic filter's menu and Move to read it. |

Errors keep the app's shapes: 422 `validation_failed` with the field and reason (`parent: unknown | not_epic`, `parentId: unknown | not_epic | epic`, `keys: epic`, `typeId: has_parent | has_children`, `epicColor: not_epic`), 403 `forbidden`, 404 for a hidden project, 409 `archived` on an archived project (writes only; reads answer). The checks run in the order the existing commands use: ability, archive, then the fields, so a Viewer's refusal is recorded whatever the body holds.

**Paging the grouped backlog, exactly.** The web asks `GET /projects/:key/epics?limit=20` (the first twenty epics; "Show more epics" before "No epic" when `nextCursor` is set, which asks the next twenty), then for each of those epics whose fold is open, `GET /projects/:key/issues?sprint=backlog&epic=<key>&limit=20`, and `?sprint=backlog&epic=none&limit=50` for "No epic". So the groups cost a load at most 22 requests (the epics, twenty groups, "No epic"), beside the project and sprint reads the page sends today, whatever the project's size; each "Show more epics" at most 21 more. A group's "Show more" continues its own cursor with `limit=50`. Closed folds send nothing until opened. The requests go out together; the browser's per-host limit queues the rest. Rows of a group are exactly the group's first rows in the one order; nothing a later request answers ever lands above a row already shown, except through a person's move. An epic heads a group whether or not it is itself in a sprint (its group holds its children that are in the backlog); a done epic heads one only while it has an open child, so no backlog row is ever left without its group.

### Undo

Every parent change one person makes on one issue is undoable through the existing `POST /projects/:key/undo`, because every such change is a `/order` request on one key: a drop between two rows of another group (parent and rank, one request, one Undo for both), a drop on an epic's header or into an empty epic (parent only), Move to into an epic or "No epic" (parent only), the Parent row and the command menu's "Parent…" (parent only), and "add an existing issue" on the epic page (parent only). Drags inside a group and of an epic's header are rank-only moves, undoable as today. Creating an issue in an epic (the adder's new title, the New issue dialog) is a create and has no Undo, as no create has. A block of several keys (MCP's `set_parent` with many keys) is not undoable, as today.

`undo.service.ts` changes:
- `Part` gains `parent`; `partOf` maps a `field_changed` row with `field_key = 'parent'` to it. A request may hold one of each part, as now.
- The ability: `update` when the request holds `rank`, `sprint` or `parent`.
- The write-back, before the sprint's and the rank's: the old parent id from the row's `old_value`. When it is not null the epic is read `FOR SHARE`: live, this project, epic level, else 409 `epic_gone` ("DSP-180 was deleted or is no longer an epic.", the key from the row's `old_display`). Then `parent_id` is written and one `field_changed parent` row with `meta.undoes`. The issue is still standard: a type change since would be a later row, refused as `changed_meanwhile`.
- A later `parent` row on the issue is a part, so it answers `moved_meanwhile`, as a later sprint or rank row does.
- `answer()` adds the issue's `parent`.

The web's `undoReason` gains `epic_gone`; its sentence: "DSP-273 was not put back: DSP-193 was deleted or is no longer an epic." The page is read again, as for every refused Undo.

### History, and the other readers of `issue_event`

A parent change writes on the child only: `kind 'field_changed'`, `field_key 'parent'`, `old_value` and `new_value` the epic ids as JSON (null for none), `old_display` and `new_display` the epics' keys (null for none). A key is safe to store: a project key never changes and no command moves an issue to another project; the title is not stored and is looked up when read (`oldEpic`, `newEpic`). `ID_FIELDS` gains `parent`, so the history answers the ids too. A colour change writes `field_key 'color'` with the names.

- Activity words it with the tag: "Anna K. put this in [Billing export]", "moved this from [Depot handover] to [Billing export]", "took this out of [Driver app works offline in tunnels and car parks]"; an epic that is no longer live is named by its key in mono, no tag. A colour change: "changed the colour from Violet to Indigo". `foldOrderMoves` keeps folding rank rows only.
- Board cards (`board-cards.ts`): a parent row is a change like a sprint row: it can be the card's last change ("Anna K. put this in DSP-193", `board-words.ts` gains `parent`: "put this in <key>" from `newDisplay`, and "took this out of its epic" when `newDisplay` is null, since `lastChangeSchema` carries no old value), it ticks its day and it lights the changed mark for others. A `color` row on an epic planned into a sprint is a change too: `board-words.ts` gains `color`, "changed the colour", so the card never says "changed a field". The card's own tag shows where it is now.
- The project list's activity (`project.service.ts`) counts it as it counts a sprint row: no change.
- MCP text (`mcp/text.ts`, the history lines) gains `parent`: "set the epic to DSP-180", "moved this from DSP-188 to DSP-180", "took this out of DSP-180"; and `color`.
- The epic itself gets no row when an issue joins or leaves it (see "Calls made while writing" 5).

### MCP and personal tokens

- `create_issue` gains `parent` (an issue key), checked as REST's `parentId`.
- New write tool `set_parent` (issues:write only): `{ keys: 1 to 50 issue keys, parent: an epic's key or null }`, run as `PlanningService.place` with `parent` and no place: ranks and sprints are kept. Output `placedIssuesSchema` (with `parent`); text one line per issue, "DSP-273: in DSP-193 Billing export" or "DSP-273: no epic". Its description says an epic has no parent and only an epic of the same project can be one, and that the issues keep their place in the order.
- `get_issue`, `update_issue`'s and `transition_issue`'s answers carry `parent`, `epicColor` and `children` through `issueSchema`; the text adds "Epic: DSP-180 Driver app works offline in tunnels and car parks" (or "Epic: none") under Sprint, and for an epic "Colour: violet" and "Issues: 12 done, 6 in progress, 12 to do" (counts are fine for an MCP client; the no-totals rule is about pages).
- `search_issues`' `parent` also takes `none`; its items carry `parent`.
- `get_board`'s cards gain `epic: z.nullable(z.string())`, the key.
- `update_issue` takes no parent and no colour: the parent goes through `set_parent`, and a token can never `administer`, which the colour needs.
- `move_issues_to_sprint` answers `parent` too, through the shared schema; its behaviour is unchanged.

### Permissions and visibility

| Action | Who |
|---|---|
| See an issue's epic, an epic's page, the shares, the groups | Whoever reads the issue. Parent and child are in one project, so they are visible together. |
| Put an issue in an epic, move it, take it out (every path) | `update` on that issue: project Members and above; an issues:write token within its limit. Nothing is asked of the epic, which does not change. |
| Create an issue in an epic | `create` in the project. |
| Make an issue an epic, or a standard issue again | `update`, within the rule table. |
| Change an epic's colour | `administer` on the project: project Admins, organisation Admins and Owners. Never a token. |
| Plan an epic into a sprint, reorder epics | As any issue today (`update`; planning goes with issue work). |
| Delete and restore an epic | `administer`, as any issue. |

An archived project shows everything and changes nothing (409 `archived`; the web hides the controls as it does today). A Viewer sees the tags, the groups and the Parent row as text, with no menus, grips or Move to.

### The web: the tag

One component, `app-epic-tag` in `ui/atoms/epic-tag.ts`, with its own styles (never added to `board-card.css` or `backlog-drag.css`). It imports no router and no feature code (the ui-boundaries test); a page that wants it to act wraps it.

- Inputs: `epic = input.required<EpicRef>()`, `name = input<'shown' | 'hidden'>('shown')`. Host attribute `data-color` from `epic().color`.
- Look ("Tag alone", "Outlined glyph", as `index.html` draws it with `card=tag`): an inline flex pill 20 px tall, padding 0 7 px 0 5 px, gap 4 px, radius `--radius-key` (5 px), the tint as its background, the epic glyph (the `epic` path of `type-icon.html`, outlined) at 12 px and the name in 12/16 semibold, both in the ink. No ring, no shadow, no second mark. With `name="hidden"` only the glyph on the tint, padding 0 4 px. The name never wraps: it ends in an ellipsis inside whatever width the caller gives (`min-inline-size: 0`, `max-inline-size: 100%`), and the host's `title` is the whole name.
- Sizes are component tokens on the host built from scale tokens; the 20 px height is a new scale token `--control-tag: 20px` in `tokens.css`, added to the tokens test's scale list. Nothing else is a raw length.
- Colours: ten tokens per theme block in `tokens.css` (light, dark, and the dark system block), `--epic-<colour>-ink` and `--epic-<colour>-tint`, with the prototype's values:

| Colour | Light ink | Light tint | Dark ink | Dark tint |
|---|---|---|---|---|
| indigo | `#5A4DCB` | `#E5E2F8` | `#B1AAF3` | `#3A327B` |
| violet | `#793DC7` | `#ECE2F8` | `#C7A6F2` | `#4B2E70` |
| plum | `#9732AE` | `#F4E2F8` | `#E098F0` | `#592964` |
| olive | `#596619` | `#E5ECC6` | `#ABBA5E` | `#3B411B` |
| moss | `#3B6B1F` | `#D9EECD` | `#84C360` | `#2A431B` |

  The tag maps `data-color` to its own `--tag-ink` and `--tag-tint` (component tokens, so the "no style redeclares a colour token" test holds). `scripts/tokens.test.mjs` `PAIRS` gains `['--epic-<colour>-ink', '--epic-<colour>-tint', 4.5]` for each of the five (the prototype computes the lowest at 4.9:1 light and 5.1:1 dark). The tint against the card (1.2:1 light, 1.5:1 dark) is not a contrast floor; it is what makes the tag read as a pill, and the prototype's numbers are recorded in the PR.
- Hover and the filter's state, where a page makes the tag act (the board): under the pointer an inset 1 px ring in the tag's ink; while the board is filtered to that epic an inset 1.5 px ring in `--text`, as the prototype draws `.eshort`. Nowhere else.
- Screen readers: the tag is `aria-hidden` wherever the row or card it sits in is a link whose description already says "Epic: <name>." (cards, rows); where it stands alone (the issue page's header line, the Parent row's trigger, a menu option) the surrounding control's name says it, so the tag stays hidden there too. It never carries meaning by colour alone.

### The web: where the tag goes

The same component everywhere; only where it sits and whether the name shows differ.

| Place | What it draws |
|---|---|
| Board card | On the key line, right after the key, `flex: 0 1 auto` so it shrinks before anything else on the line; the name cut on a crowded card ("Driver ap…"). With the board's `EPIC_FILTER` provided, wrapped in a pointer-shortcut button (`tabindex="-1"`, `aria-hidden`, as the label chips are) that filters the board to that epic, or clears it when it is that filter. The card link's description starts "Epic: <name>." The card does not grow (prototype: 154 px worst card, +0). |
| The board's done panel | As on the card. |
| Backlog, grouped, a row inside a group | Nothing: the group names it. |
| Backlog, One list | A column of its own, 150 px, before priority and size, at the end of the title's cell after the labels; empty for a row with no epic only beside its labels, so they line up (a bare row's title takes the room). Where the title would keep less than its measure (36ch) beside the labels and the column, both move to a line under the title, on its start (2026-12-05). An epic's own row draws its own tag, name hidden, in place of the type glyph (from its `epicColor`), and nothing in the column. |
| Sprint rows (the backlog's sprint pane) | The tag with its name hidden, after the title; the title keeps the room. The row's words say the name. |
| Issue list | An "Epic" column, 200 px, before size and face; the name cut. A row with no epic has none, so its title takes the room; where the title would keep less than its measure beside it, the tag moves under the title (2026-12-05). |
| Issue page header | On the key line, after the key: "· in [tag]", the tag wrapped in a link to the epic's page (the built key line is the type glyph and the key, and stays so; no type words are added). |
| Details, the Parent row | The key, then the tag (see below). |
| Command menu | The Parent verb's choices; an issue result's row shows the tag with its name hidden after the key. |
| Any row at 390 px | The name hidden; card tags keep their cut name. |

No coloured edge, border, band or tint on any card, row or group, in any of these places.

### The web: the Parent row

In Details, after Sprint and before Labels, for an issue of standard level in a project with an epic-level type. For an epic the row is "Colour" instead (below). A project without an epic-level type has no Parent row, no Epic filter, no Epic column and no view switch.

- One line, exactly `--rail-row` tall like every other row (28 px at 640 and wider, `--control-lg` (36 px) below, in the built rail; see "Open questions" 7): `<dd>` holds the property select's trigger, whose content is the epic's key in the rail's mono (`flex: none`) and then the tag (`flex: 0 1 auto`, `min-inline-size: 0`), the chevron last. A long name ends in an ellipsis inside the tag; the whole name is in the tag's title, the trigger's name ("Parent: DSP-180, Driver app works offline in tunnels and car parks") and the menu. "None" in `--text3` when there is no epic, as the rail's other empty values. A spec measures the row's height against the Sprint row's at 1440 and 390, light and dark, with a 49-character name.
- The menu: `app-select` with `look="property"`, `searchable`, `searchLabel` "Find an epic", 360 px wide (`--select-width`), its first option "No epic", then the project's epics from `GET /projects/:key/epics` in their order, each its key and the tag; the hint under the search "Only epics of Dispatch can be parents." Searching filters the loaded epics; when the epics list has more pages, the search asks the server with `text`.
- Picking: shown at once, sent as `POST /projects/:key/order` `{ keys: [key], parent }` after the changes before it (the Sprint row's queue), then the history is read again. The toast says "DSP-221 is now in Driver app works offline in tunnels and car parks." or "DSP-221 has no epic now." with Undo, which sends `POST /undo` with the answer's `move`. A refusal reads the issue again and says why (the epic was deleted or is no longer an epic; the right was lost; the project was archived).
- Read-only (a Viewer, an archived project): the same one line as text, the key and the tag, no chevron.

### The web: the epic page

An epic's issue page (`issues/:key` when `type.level` is `epic`), as the prototype's Epic page draws it. The parts only an epic has live in one lazily loaded component (`issues/epic-section.ts`, `@defer` on the condition that the issue is an epic), so a standard issue's page does not carry them.

- Header: the key line as every issue's (the type glyph and "DSP-180"), the title, and under it the status pill followed by the share: a 220 px bar (done in the done status colour, in progress in the in-progress colour, the rest the track) and "40% done" in `--text2`. The share's words for a screen reader: "40% done, 20% in progress".
- Shares, exactly: with `n = todo + inProgress + done` live children, done % is `floor(100 × done / n)`, in progress % is `floor(100 × inProgress / n)`, except that a share above zero never shows 0 % (it shows 1 %), and 100 % shows only when every child is done. With no children, no bar: "No issues yet" in `--text3`. The same rule draws the backlog's group heads.
- Description as on every issue.
- "Issues in this epic", one card: sub-heads in the card for each open sprint the epic has issues in, in the sprints' order ("Sprint 14, Route stability, running", "Sprint 15, Winter readiness, next", a later one "planned"), then "Backlog, not planned yet"; rows by the list's row (status glyph, type glyph, key, title, size, face), no tag (the page names the epic). Read with `GET /projects/:key/issues?epic=<key>&limit=100`, following the cursor until the first done row or the end, so every sprint section is complete before it shows; at most 500 open issues, beyond which the card says "Showing the first 500 open issues. The issue list has them all." with a link to the list filtered by this epic. "Show what is done", a disclosure under the sections, continues the same cursor 50 at a time with "Show more".
- The adder, the card's last row: one writing field, "Add an issue: a new title, or find one by key or words", focus shown by its caret alone. Typing searches `GET /projects/:key/issues?text=…&limit=7` and lists the standard issues not already in this epic; Enter on a found issue sends `/order` with `parent` (toast "DSP-283 is now in this epic." with Undo); Enter on the typed text with nothing chosen creates an issue with that title, the default standard type and `parentId` (toast "DSP-284 created in this epic.", no Undo, as for any create). Hidden for those who may not update.
- Activity as on every issue.
- Details: Status, Assignee, Reporter; Type, Priority, Colour, Labels; Sprint always, since an epic may be planned (question 5), and Size only when the epic has one (as the prototype omits it for an epic without); custom fields as today. Colour: for a project Admin a property select of the five, each option the tag's glyph on its tint and the name ("Violet"); saved by `PATCH` with `epicColor` and the version, as the rail's other fields; for everyone else the same glyph and name as text.
- The breadcrumbs of a child: today's "Dispatch › Issues › DSP-221" with the epic's crumb inserted before the key, "Dispatch › Issues › Driver app works offline in tunnels and car parks › DSP-221"; the epic's crumb a plain crumb (its name, the crumb's own look, cut with an ellipsis at the crumb's width), linking to the epic's page.

### The web: the backlog, grouped by epic

The backlog's view switch, a segmented control "Grouped by epic | One list" beside New issue, shown when the project has an epic-level type; the chosen view is remembered per browser (`localStorage` `wilco:backlog:view`, read and written in `try`/`catch`; the page works without it). The default is Grouped by epic.

- The lead beside the title: "By epic, in the epics' order; inside each, your order. The top is not always what is next." The left pane's heading: "Not in a sprint, by epic". The sprints pane is today's.
- A group: a fold head and its rows, the group's surface the list's own surface as today's backlog list draws it (no card inside a card). The head, one line, and the drag's surface for its group (no grip, as rows have none; changed 2026-12-08): the chevron (the fold's button, `aria-expanded`), the tag with its name hidden followed by the epic's name as the group's heading (`--text`, semibold, cut with an ellipsis), the key in mono `--text3`, then on the right the share (a 72 px bar and "40% done", or "No issues yet") and a link arrow to the epic's page ("Open DSP-180"). The fold button's name: "Driver app works offline in tunnels and car parks, DSP-180, 40% done, 20% in progress".
- The rows: today's backlog row, without a tag; a group's first 20, then "Show more" (no number) for 50 more. A group with no rows says one of the prototype's sentences in place of rows, chosen from the epic's counts in the epics list: with no live children at all, "No issues in this epic yet. Drag a row here, or use Move to on a row."; otherwise (its open issues are all in sprints, or what is left is done), "Everything open of this epic is in a sprint.". Either takes a drop. A failed group: "This group did not load." with Try again, the other groups unaffected.
- "No epic" last, always: never dragged, no share, no link; its first 50 rows, then "Show more"; empty, "Every issue here has an epic.". "Show more epics" (before "No epic") when the epics list has another page.
- At 390 px the head keeps the chevron, the tag's glyph, the name (cut) and a 44 px bar; the key and the percentage are hidden (the fold button's name still says both), as the prototype draws it.
- Folds: the chevron, or Enter or Space on the head. A closed fold renders no rows, so they leave the Tab order; its state is remembered per browser per project (`wilco:backlog:<project key>:closed`, the closed epics' keys). A closed fold sends no request until opened.
- Loading: the page's skeleton as today, then each group's rows as they come; groups keep their places (the order comes from the epics list, so nothing jumps when a group's rows arrive).

**Moves, one rule.** Every move is a move in the one order, through `POST /projects/:key/order`; joining an epic keeps the row's place in the one order unless the row is dropped between two rows, which sets a new place there.

| Gesture | Request | Ghost, then toast |
|---|---|---|
| Drag a row between two rows of its own group | `before`/`after` the neighbour under the insertion line | "Before DSP-233"; announced, as today, no toast |
| Drag a row between two rows of another group | `parent` and `before`/`after` the neighbour | "Joins Depot handover, above DSP-256"; "DSP-273 joined Depot handover, above DSP-256." with Undo |
| Drop a row on another epic's head (open, closed or empty) | `parent` only | "Joins Billing export, keeps its place"; "DSP-273 joined Billing export, at its place in your order." with Undo |
| Drop a row into "No epic" (head or between rows) | `parent: null`, with a place when between rows | "Leaves its epic"; "DSP-273 left its epic." with Undo |
| Drag a row into a sprint | `sprint`, `at: 'bottom'`, as today; the epic is kept and its sprint row shows the tag | "Into this sprint"; as today |
| Drag an epic's head between two heads | the epic's key, `before` the next epic's key (or `after` the last epic) | "Before Driver app works offline…" / "After Depot handover"; announced, no toast |
| Alt+ArrowUp/Down on a row | `before`/`after` the neighbour in the same group; at the group's edge nothing is sent | At the edge: "DSP-228 is already at the top of Driver app works offline in tunnels and car parks. Move to sends it to another epic." |
| Alt+ArrowUp/Down on a fold head | the epic `before` the previous epic or `after` the next | announced |
| Move to on a row's handle | a menu of the open sprints, then the epics and "No epic" (the row's own left out), searchable ("Find a sprint or an epic"), with the hint "Into an epic keeps its place in your order. Alt+Arrow moves it inside its group." Into an epic: `parent` only; into a sprint: as today | toast with Undo into an epic; announced into a sprint, as today |

- While dragging, the target group lights as the prototype draws it (the signal's soft fill on the group under the pointer, the drop about to happen) and the insertion line shows between rows; the ghost sits 16 px right of and below the pointer, at most 480 px wide, narrowing to the row's key and title (340 px) over the sprints pane. Autoscroll within 48 px of the window's top or bottom, up to 14 px a frame, the target found again each frame. Drag starts at 900 px and wider, as today; below it Move to is the way.
- A row that joins a group by keeping its place shows in that group at its place when that place lies within the group's loaded rows (above its last loaded row); otherwise it is not drawn there yet (the group's "Show more" reaches it) and the toast still says it joined. It never shows at the group's top for convenience.
- After any move, focus stays on the row (or the head) that moved, wherever it now is.
- Undo puts back what the move wrote (parent, place or both) through `POST /undo`, and the row returns to where it was shown.
- A row that joins by keeping its place: a list row carries no rank, so the web cannot tell where in the target group's loaded rows it belongs. The row leaves its group at once; when the request is answered, the target group's loaded rows are read again (one request from the top, `limit` the number shown, at most 100) and that answer replaces the group's rows and its cursor, so the row shows where the answer puts it, or not yet when it lies past them; a group that showed more than 100 rows shows the first 100 after it, and its "Show more" continues from the answer's cursor. A drop between two rows needs no read: its place is the drop.
- The shares on the heads after a move: when an answered move (a drop, Move to, the Parent row, the command menu, Undo) wrote `parent`, the counts of the epic it left and the epic it joined are adjusted on the page by the row's status category (one less, one more), and the heads redraw; the epics list's next read (a load, Try again, the switch between views) corrects them. The groups' order does not change.

**The lists in the store.** `ListId` becomes `'backlog' | number | GroupId`, with `GroupId` a string, `` `epic:${string}` `` for an epic's group (its key) and `'epic:none'` for "No epic", so the store's `Map`s keep working by value. One list keeps the single `'backlog'` id and nothing in it changes. What changes, in `placement.ts` and the store: an `inBacklog(id)` test (`'backlog'` or a group) replaces `id === 'backlog'` where it means "not a sprint" (`/order`'s `sprint: null`, the create's append on the last page, the reload's lists and cursors, `motionName`, `backlog-list.ts`' `in-sprint` class, the Move to labels); `listPath` gives a group its query (`?sprint=backlog&epic=<key or none>&limit=20`); `applyPlace` sets the moving rows' `parent` from the target group (an epic's ref from the epics list, or null for "No epic") when the move crosses groups, and the request gains `parent`; `placeForStep` is unchanged and so stops at a group's edge (question 3); `menuMoves` from a group offers the sprints, then every other epic the page holds (the epics list's loaded pages) as `{ kind: 'list', to: GroupId, place: {} }` (a place that names nothing keeps the rank), "No epic" last; `samePlace` is unchanged. The store keeps the epics list (items, cursor, state) beside the lists.

**One list** is today's backlog: the single order, 50 a page. Epics are rows of it, drawn quietly as the prototype draws them: the row leads with the epic's tag with its name hidden in place of the type glyph (the prototype's swatch is the tag's glyph on its tint, the one shape), the title in `--text3` at weight 500, priority and face hidden with their columns kept, size as any row; their place there sets the groups' order. Rows with an epic draw the tag in its column. The lead: "Your order: the first issue is worked on next; epics set the order of the groups." A drag there never changes an epic; an epic's row moves and plans as any row (question 5).

**Projects with no epics yet**, where an epic-level type exists: Grouped by epic shows the one "No epic" group with the lead "No epics yet. New issue with the type Epic makes one." The switch stays.

### The web: the board and the issue list

- The filter bar gains "Epic" (first on the board, as the prototype draws it: Epic, Assignee, Label; after Label on the issue list): an `app-filter-menu` with "No epic" and the project's epics from `GET /projects/:key/epics`, each its tag, searchable, several at once (OR). The URL key is `epic`, its values epic keys and `none`, placed after `label` and before `sprint` in `FILTER_KEYS`; the pill says "Epic: Billing export" (or "Epic: Billing export, Depot handover", or "No epic") and clears with "Clear the epic filter". Sent to the API under the same key, `epic`. `matches` (a new issue in the filtered list) checks the new issue's `parent` against the epic filter (`none` when it has none), and `summary` gains the epic: "Showing the issues of [tag]" for one epic, as the prototype's Showing line says, "Showing issues without an epic" for `none`, and the epics' names joined as the other keys join theirs for several.
- The board provides `EPIC_FILTER` (an `InjectionToken` in `issues/epic-filter.ts`, as `LABEL_FILTER` is) so a card's tag filters by pointer; the keyboard's way is the filter bar. When the board shows one epic, its "Showing" line offers Show all and Open the epic.
- The issue list draws the Epic column and its filter; its rows' tags do not act, as its label chips do not.

### The web: New issue and the command menu

- The New issue dialog gains a "Parent" field after Type, a select of "No epic" and the project's epics, shown when the project has an epic-level type and the chosen type is standard (it disappears, and its value is dropped, when Epic is chosen as the type). Sent as `parentId`.
- The command menu's issue verbs gain "Parent…" (`id: 'parent'`, after Sprint), offered on a standard issue to people who may update it: it opens the same choices as the Parent menu inside the command panel, found by typing, and writes as the Parent row does, toast and Undo included. The issue page then offers one verb more than today, eight on this tree, nine once links' "Link…" has landed (`issue-page-commands.spec.ts` names them). An epic is offered "Colour…" instead, to project Admins only.

### The web: states

- Loading: skeletons as each page has them; a group's rows load under its head; the Parent row shows the issue's epic from the issue itself (`parent`) before the epics list arrives, and its menu opens when the list is there.
- Empty: a group's two sentences and "No epic"'s one, above; "No issues in this epic yet." on the epic page; "No issues yet" for a share; "None" in the Parent row.
- Error: per group with Try again; the epics list failing leaves the backlog in One list with the sentence "The epics did not load. Try again" above it, and the view switch disabled until it loads.
- Narrow, 390 px: the view switch stays beside the title (wrapping under it as the header does today); groups are full width with the sprints pane below as today; a group's head hides the key and the percentage and draws a 44 px bar; rows show the tag's glyph only; the board's tags keep their cut name; the Parent row stays one line, its tag cut shorter; no horizontal scroll on any page (checked in the browser flows).
- Dark: the dark tokens above; nothing else changes.
- Reduced motion: folds open and close without the height animation; reorders and the switch between views run no animation (`reorder-motion` as today); the drag ghost has no fly-back.
- Keyboard: every fold head, row handle, tag shortcut's keyboard equivalent (the filter bar), menu and the adder is reachable by Tab; Alt+Arrow and Move to as above.
- Screen readers: "Epic: <name>." first in a card's and row's description; the fold heads' names above; the Parent trigger's name above; the drag's targets announced in the ghost's words; every toast is the app's live region.

## Constraints

- **The initial bundle** (warning at 396 kB, about 393 kB used). Only `tokens.css` grows in it: thirty colour declarations and one scale token, about 1 kB of source and under 1 kB minified. Everything else is lazy: the tag is imported only by lazy route components and by the command panel (already lazy, `COMMAND_MARKER`); `issues/epic-section.ts` loads with `@defer` on the epic page only; the grouped backlog's head and its drag code live in the backlog page's chunk. No eager file (the shell, `app.ts`, the launcher) imports the tag, the contracts' index or `EPIC_COLORS` (the web keeps the five names in the tag's own file as a type-only import). The PR records `main-*.js` and the styles bundle before and after; if the warning is crossed, the delivery is not merged until something else is made lazy or the tints are derived (`color-mix` from the ink) to halve the tokens, which then needs the prototype's contrast numbers measured again.
- **Component styles, 4 kB each** (error). The tag, the group head (`issues/backlog-group.ts`), the epic section and the Parent trigger's content carry their own styles. `board-card.css` and `backlog-drag.css` take no new rules except the tag's placement on the key line (`flex: 0 1 auto; min-inline-size: 0`), one rule; the build's style budget is the check.
- **`scripts/tokens.test.mjs`**: the new tokens in all three blocks (the dark and dark-system blocks declare the same names), the scale token in its list, the five ink-on-tint pairs in `PAIRS` for light and dark, no colour literal outside `tokens.css`, no raw lengths in the new styles (component tokens on the host are the way), no `::ng-deep`.
- **`scripts/ui-boundaries.test.mjs`**: `ui/atoms/epic-tag.ts` imports no feature, no router and no HTTP; `EPIC_FILTER` lives in `issues/`. If the styleguide shows the tag inside a feature part, that file joins `STYLEGUIDE_SHOWS`.
- **`issues/write-path.spec.ts`** needs no new table; every write of `parent_id` stays in `src/issues` (`planning.service.ts`, `issue.service.ts`, `undo.service.ts`). `projects/project-workflow.service.ts`' level change writes `epic_color` on issues: it calls a function exported from `src/issues` so the write path stays there.
- **The migration number** is taken when the delivery is built: `0013_epics` if `feat/issue-links` has not landed, `0014_epics` if it has. Both branches change `undo.service.ts` (links add `link_id is null` beside the comment condition; epics add the `parent` part), `board-cards.ts`, the contracts' index and the MCP tools: whichever lands second rebases and runs the other's undo tests too ("a link added after a drop does not refuse its Undo", "a parent change after a drop refuses it as moved meanwhile").
- **`db/db.types.ts`** regenerated, `db:types:verify` green.

## Left to the builder

The skeleton rows' count per group; the exact timing tokens of the fold and the light on a drop target (the motion tokens already defined); the internal names of functions and signals; the query shape of `GET /projects/:key/epics` (one statement with the counts as a lateral or a second grouped query over the page's ids, whichever its `EXPLAIN` shows walking `issue_project_list` and `issue_parent_list`); the styleguide's entries for the tag (five colours, both themes, name shown and hidden, cut) and the group head; the demo seed (`scripts/demo-seed.mjs`) gaining Dispatch's four epics with their colours as invented data; the i18n ids. Anything this document states exactly is not left.

## Calls made while writing

Defaults taken where neither the owner nor the prototype decides:
1. A parent changes through `POST /projects/:key/order` only, never `PATCH`: no version, no `updated_at`, as a sprint change; so a drag into an epic never makes someone's open edit conflict, and a drop that changes the parent and the place is one Undo.
2. Deleting an epic writes nothing on its children: they read as "No epic" while it is deleted and get their tag back on restore.
3. A type change that would break the rule is refused (`has_parent`, `has_children`) rather than clearing the parent or the children on the side.
4. The child's breadcrumb names the epic as a plain crumb. The prototype drew a small swatch before the name; the owner's rule is one shape for the epic everywhere, and the tag itself is one line below in the header.
5. The epic's own Activity has no "added DSP-214 to this epic" line, which the prototype drew. A row written on the epic for each child joining or leaving would make the epic's own drag Undo answer `changed_meanwhile` whenever a child joined, and would light the epic's changed mark on the board for every child moved. The child's history says it; reading those rows into the epic's stream at read time is under "Later".
6. An epic's Details show Size only when the epic has one, as the prototype omits it for an epic without; the Sprint row stays, because an epic may be planned (question 5) and its Sprint row is one way to do it. The prototype drew neither for an epic in no sprint.
7. The Parent row's change has a toast with Undo, while the Sprint row's has none today: a parent change is data beyond place and sprint, as the prototype's notes say of Move to into an epic, and every way of changing a parent then behaves the same.
8. The field is called "Parent" in Details, in the New issue dialog and in the command menu ("Parent…"); "Epic" names the filter, the list's column and the backlog's grouping, as the prototype words them.
9. Page sizes: a group's first 20 rows, then 50; "No epic" 50; the epics list 20 a page for the backlog's groups and 100 for the menus (Parent, the Epic filter, Move to), which ask the server with `text` beyond it; the epic page up to 500 open issues.
10. An epic's head drags only within the epics' order; an epic is planned into a sprint from One list or its own Sprint row, never by dropping a head on a sprint.
11. A parent change counts as a change on a board card (last change, day tick, the changed mark), as a sprint change does.
12. A done epic heads a group while it has an open child, so no backlog row is ever without its group.
13. Shares are floored, a non-zero share never shows 0 %, and 100 % only when all are done.
14. An issue that becomes an epic lets go every live issue still pointing at it from an earlier time as an epic (one `parent` row each), rather than refusing the change with `has_children`: those issues already read as no epic, and `/order` cannot take them out, so a refusal would leave the person no way forward.
15. A row that joins a group by keeping its place shows there after one read of that group's loaded rows, because a list row carries no rank; adding the rank to every list row for this would put an internal value into a public contract.
16. The shares on the group heads after a move are adjusted on the page from the moved row's status category, not read again: one request less per move, corrected on the next read of the epics list.
17. The grouped backlog asks the epics twenty at a time, so a load is at most 22 requests; the lateral join that would make it one stays under "Later".

## Open questions

Each is built as the default named; the other answer's cost follows.

1. **An epic's colour.** Built: given automatically in order (the first of the five no open epic of the project has; when all are taken, the least used), and a project Admin may change it on the epic page. Other answer, the Admin picks it when the epic is made: a Colour field in the New issue dialog when the type is Epic, shown to Admins only (Members still get the automatic one), one more field check in create; about a day. Other answer, colours fully automatic with no change: drop the Colour row, `epicColor` on `PATCH` and its `administer` check; less to build.
2. **A click on a card's tag.** Built: it filters the board by that epic, as a label chip does; the epic page is reached from the issue page and the backlog's group head. Other answer, it opens the epic page: the board wraps the tag in a link instead of the shortcut button; small, but the tag and the label chips then act differently on the same card, and filtering by epic is the bar's alone.
3. **Alt+Arrow at a group's edge.** Built: it stops there and says how to change the epic. Other answer, it moves the row into the next or previous epic: each crossing changes the parent silently from a key meant for order, so each would need the toast and Undo a drop has, and the request carries `parent` and a place; a day, plus the risk of moving work between epics by holding a key.
4. **Epics in One list.** Built: they stay rows, drawn quietly, so the epics can be ordered there too. Other answer, only group heads: the backlog request leaves epic-level issues out (a new `level` filter on the list), and the epics are ordered only by their heads in the grouped view.
5. **Planning an epic into a sprint.** Built: as the code has it today, allowed by the server (`PlanningService.place` checks no type) and offered by Move to and the Sprint row like any issue; an epic in a sprint is a card on that sprint's board. Other answer, refused: one check in `place` (`keys: 'epic'` when `sprint` is set), Move to and the Sprint row hide the sprints for an epic, epics already in a sprint stay until moved out; small. It does not stop epics from showing as cards on a Kanban board, which shows every open issue.
6. **Where folds and the view are remembered.** Built: per browser (`localStorage`). Other answer, per person on the server so they follow him across devices: a new table (`user_id`, `project_id`, the view, the closed folds) with its grants and grants test, a read on load and a write on every fold; about two days.
7. **The Parent row's height.** He said 34 px, like every other row; in the prototype every rail row is 34 px. The built rail's rows are `--rail-row`: 28 px (`--control-sm`) at 640 px and wider and `--control-lg` (36 px) below. Built: the Parent row is exactly as tall as every other row of the built rail, one line, so it is 28 px at 1440 today. Other answer, 34 px: the whole rail's `--rail-row` becomes 34 px (a new scale token) on every issue page, the Details card about 60 px taller with ten rows, the rail mockups' rows re-measured; never the Parent row alone, which would break the rule he gave.

## Verification

API, end-to-end against PostgreSQL (`apps/api/test/epics.e2e-spec.ts` and additions to existing files):
- The rule: a parent of another project, a deleted one, a standard one, the issue itself and an epic as a child are each refused with the field and reason above, through `/order`, create and MCP alike; the database refuses a cross-project parent and a self parent written by the owner role directly.
- Races: a type change of an epic to standard and an issue joining it, started together in both orders, end with either the join refused or the type change refused, never a standard parent; the same for a delete of the epic and a join; an issue becoming an epic while it is given a parent.
- Delete and restore: an epic deleted reads as no epic on its children (issue, list, board, history's `newEpic` absent), `epic=none` lists them, its group disappears; restored, the tags and the group return; a child moved meanwhile stays where it went.
- Races, more: a stale child given another epic through `/order` while its former epic becomes an epic again keeps the new epic, with one `parent` row from the `/order` and none from the let-go.
- Type changes: to epic gives a colour by the rule (all five taken included), from epic clears it; settings' level change gives colours to deleted issues of the type too. A former epic (deleted, its type turned standard in Settings, restored) with live issues still pointing at it: a `PATCH` making it an epic again lets each go with one `parent` row, and none of them shows in its group; the same through the settings level change.
- The trial import: a Jira Epic imported into the software template's Epic type gets a colour by the rule, in insert order; its issues still have no parent (`parent_skipped`); the answer parses with `epicRefSchema` on a child given that epic afterwards.
- The order: a drop into another group writes one `parent` row and one rank row in one request and answers `move`; a header drop writes only `parent` and keeps the rank; no `version` or `updated_at` changes; a repeat writes nothing.
- Undo: each gesture's request undone puts back exactly what it wrote; a later parent change answers `moved_meanwhile`; the old epic deleted answers `epic_gone`; a block is not undoable.
- Paging: a group's pages, walked to the end, give exactly the epic's backlog children in the one order, once each, with moves between reads shifting nothing; `epic=none` never lists an epic; `EXPLAIN` of a group's first page uses `issue_parent_list` with no sequential scan on a project of 5,000 issues and 40 epics, and the times are recorded in the PR.
- The epics list: open epics and done ones with an open child, in rank order, counts by category matching a direct count; `text`; the cursor.
- History: `parent` rows with ids and keys; `oldEpic`/`newEpic` with the current title; `color` rows; board cards word a parent change and a colour change ("changed the colour", never "changed a field").
- Permissions: a Viewer and a read token refused (403, one audit row) for every write; a Member may set a parent and may not change a colour (403 recorded, before the archive and the version), while a Member's `PATCH` carrying the stored colour unchanged is saved; a write token may set a parent and is never offered a colour; archived projects refuse every write with 409.
- MCP: `create_issue` with `parent`, `set_parent` against its REST twin for the same caller gives the same outcome and rows; `search_issues` with `none`; `get_issue` and `get_board` carry the epic.
- Contracts: `epicRefSchema`, `placeIssuesSchema` with `parent`, the list and board queries' `epic` with `none` and 21 values refused, `parent` refused by them as an unknown key, `search_issues`' `parent` with `none`.

Web unit specs: the tag (five colours, name shown, hidden and cut, `title`, hidden from screen readers); the share's rounding; the Parent row's trigger (one line, key then tag, "None"); the grouped store (`GroupId` lists and cursors, `inBacklog`, a keep-place join read back inside and outside the loaded range, a drop between rows of another group writing the row's `parent`, the heads' counts adjusted after a move and its Undo, Undo); a group's empty sentence from its counts and "No epic"'s; Alt+Arrow's edge sentence; the Move to menu's choices and hint; the Epic filter's URL key and order, `matches` with an epic filter, `summary`'s Showing line; the command menu's verbs with "Parent…" after Sprint.

Browser flows (`e2e/flows/epics-*.spec.ts`, one file per delivery as the plan names them), at 1440 and at 390 × 844 with touch, light and dark: group, reorder, join between rows, join on a head (closed fold included), leave into "No epic", into a sprint, an epic's head moved, each Undo; Alt+Arrow stopping at a group's edge; Move to by keyboard; folds and the view remembered across a reload; One list unchanged; the Parent row by keyboard with Undo, and its height equal to the Sprint row's with a 49-character name at 1440 and 390; the epic page (share, sections, Show what is done, the adder creating and adding); the board's tag filtering and the Epic filter; the issue list's column and filter; no horizontal scroll at 390 on any of these pages; axe on each.

Budgets: the initial bundle's size before and after (it may grow by the tokens only); every component style under 4 kB.

A reviewer who did not build it compares the running app with the prototype (`card=tag`, both backlog views, Epic, Issue, Board and Issue list pages), in both themes, at 1440 and 390, and checks that no card, row or group has a coloured edge or tint.

The merge bar for each delivery: `pnpm run ci` green on the branch (lint, types, unit, the API end-to-end suite with the grants test, the web build with its budgets, the browser flows, axe); the delivery's checks above written and passing; one review by someone who did not build it, its findings fixed or answered before merge.

## Build order

Four deliveries, each with one review and one CI run.

1. **The API and MCP.** The migration (colour, the composite key, the self check, the index, the backfill); the rule in `/order`, create, the type change and the settings level change; the read join and the `epic` filter with `none`; `GET /projects/:key/epics`; the filters; `epicColor`; history rows, `oldEpic`/`newEpic`, `board-words` and MCP text; Undo's `parent` part and `epic_gone`; `create_issue`'s `parent`, `set_parent`, and the outputs; the API tests above.
2. **The tag everywhere it goes, the Parent row and the filter.** The tokens and their tests, `app-epic-tag`, the card, the done panel, sprint rows, One list's column and its epic rows, the issue list's column and filter, the board's Epic filter and `EPIC_FILTER` (`Filters`, `matches`, `summary`), the issue key line's link and the epic crumb, Activity's words for `parent` and `color`, the Parent row with its menu and Undo, the New issue dialog's Parent field, the command menu's "Parent…"; the styleguide.
3. **The grouped backlog.** The view switch and its memory, `ListId` widened to groups, the groups and their paging (epics twenty at a time), the heads with their shares and their 390 rule, folds and their memory, the empty sentences, drops by the one rule, the keep-place read back, the shares adjusted after moves, the epics' order, Alt+Arrow, Move to with epics, the toasts and Undo, the states.
4. **The epic page.** The share in the header, "Issues in this epic" with its sections and done disclosure, the adder, the Colour row and the command menu's "Colour…"; then the README, the design system's component table and this design's "As built" notes.

The plan `docs/superpowers/plans/2026-11-26-wilco-epics.md` builds these four in this order.

## Later

- One request for the first page of every group of a page of epics (a lateral join), if the up to 22 requests of a load are measured slow.
- "Piotr added DSP-214 to this epic" in the epic's Activity, read from its children's `parent` rows at read time.
- The view and folds per person on the server (question 6's other answer).
- The trial import mapping Jira parents onto epics, now that the rule exists.
- An MCP tool listing a project's epics with their counts; `search_issues` with `type: "Epic"` covers it today.
- A "+" on a group's head opening New issue with the epic filled in.

## As built: the epic page (delivery 4, 2026-11-27)

The epic's share under its title is drawn by the issue header from the issue's own counts (`children`), not by the lazily loaded section: drawn by the section it would appear in the status row after the chunk arrives and shift or wrap that row. It costs about 2.7 kB of the issue page's chunk; "Issues in this epic" stays its own chunk, and the bundle check fails when its marker is in main or in the issue page's chunk.

"Issues in this epic": the sprint sub-heads number the sprint ("Sprint 14, Route stability, running", or "Sprint 14, running" when the name is the number's default) and take Linked issues' sub-head look (caption, semibold, `--text3`) rather than the prototype's 12.5 px in `--text2`, so the two sections one under the other read alike. The rows are the issue list's rows led by the status glyph, with no priority (this design's cells and the prototype's, as Linked issues' rows have none; the priority column stays empty, so size and face keep the list's places), and at 390 they are the list's two-line rows, not the prototype's single cut line. While the rows are read, the skeleton draws a row for each open issue the epic counts (its own `children`, at most ten) under one sub-head's room, and the room of "Show what is done" when the epic counts done issues and fewer than 500 open ones (an epic with only done issues gets the fold's room and no row's); under 640 a skeleton row is as tall as a real two-line row with a one-line title (68 px, one token, `--list-row-two-line`). The issue page holds the same room while the section's chunk arrives, so nothing under it moves when the chunk comes. When the rows come, Linked issues and Activity still move by the sub-heads beyond the first, the rows beyond ten and, under 640, a title that takes two lines (20 px each); measured on Dispatch's demo data, a small epic of two open issues and one done no longer moves at 1440 (it moved 40 px) and moves 20 px at 390 (80), and Depot handover, five open in two sections and one done, moves 32 px at 1440 (72) and 52 px at 390 (142). The adder's options stand on the rows' columns: status glyph, type, key (as wide as the rows' key column) and title; the field's text and "Create “…” in this epic" on the rows' type column, which under 640 is the rows' title line. A sprint a row names that the sprints' read does not hold comes after the known ones as "planned". When the 500 open issues are reached, "Show what is done" is not offered (the cursor is still among open rows); the sentence and its link to the filtered issue list stand for the rest.

The adder: refusals are said under the field (the link picker's note line), not in a toast, and keep what was typed. Enter with nothing chosen creates an issue with the typed text as its title, a typed key too, as this design says; the prototype's other way (a whole typed key adding that issue once its search answers) was built first and taken out at review, and is the owner's to bring back. Try again, after a failed read, puts focus on the section's heading. A lost right or an archive found by the adder is said under the field; the page reads the project again on its next load, not at once. The listbox's options sit inline in the card, as the link picker's do.

Details of an epic: the Colour row stands where Parent stands on a standard issue (after Sprint, before Labels), so the rail keeps one order of rows for both levels; this design's list ("Type, Priority, Colour, Labels; Sprint always") put Colour before Sprint. Each colour is drawn as the epic's tag with its name hidden (the glyph on its tint) followed by the colour's name, the one shape the epic has, with no swatch of its own. Size shows on an epic only when it has one. A colour picked shows at once, is saved by `PATCH` with `epicColor` and the version through the rail's queue, and is put back with the save's sentence when refused; the rail's other saves have no toast, and neither has this one. "Colour…" in the command menu, for a project Admin on an epic, takes Parent's place among the verbs and offers the four other colours, nothing preselected. A Member, a Viewer and anyone in an archived project read the row as the same glyph and name, with no control and no "Colour…".

Not built here: "added to this epic" lines in the epic's own Activity (see "Later"); its Activity shows the colour change ("changed the colour from Violet to Moss").
