# Saved views: design and plan

Date: 30 November 2026. Branch `feat/views` from `main`. Ideas per project is another document; this one is saved views only. The prototype it follows is `.superpowers/prototypes/views/` in the main checkout (take 1), with its `notes.md` and `research.md`.

## The owner's decisions (30 November)

- Take 1, which the owner chose as clearly better. A project's views are rows of their own under a quiet "Views" heading in the sidebar, below the project's pages, each with its page's glyph, folded after five with the open one always drawn. Opening one names it in the page's head as a crumb ("Board › Customer bugs"). Views are in the command menu. A view is the page as it stands (its filters and, on the board, its scope) saved under a name: set filters, "Save as a view" in the Showing line (or V), a name, Enter. A changed view says so in words (Save for everyone, Save as a new view, Reset). Rename, move, copy its address, remove, with Undo. Views belong to the project: its Members and Admins make and change them, a Viewer copies the address, and the menu says who made a view and who changed it last. No personal views. No administration screen and no column mapping: a board view keeps the project's lanes, and an empty lane says so in words. One "changed since my last visit" per project, with a sentence when changes lie outside the view. A deleted value stays in a saved view, marked "(not found)".
- Ideas per project, which the owner called a good direction, with access inherited from the project. That is the other document. Here it means only that a project's Ideas, once it exists, takes views through this same table and code.
- Not now: an Ideas with no delivery project and its own readers. Not in the first delivery: a default view per page. Neither is built.

## What the code has today

Web paths are under `apps/web/src/app/`.

- **Filters in the address.** `issues/filters.ts`: `Filters`, `FILTER_KEYS` (`status, type, assignee, priority, label, epic, sprint`, with `text` first), `parseFilters` (lenient: it drops malformed values and keeps a well-formed value that names nothing), `filterParams` and `filterPairs` (canonical order), `filtersKey`, `hasFilters`, and `summary()` (the Showing sentences, never a count). Value schemas: `FILTER_VALUE`, `FILTER_TEXT`, `SPRINT_NUMBER` and `FILTER_VALUES_CAP` in `@wilco/contracts`.
- **Issues** (`issues/issue-list-page.ts`): all seven keys plus `text` and `peek`. `navigate()` (line 395) writes the query whole, carrying only `peek`.
- **Backlog** (`issues/backlog-page.ts`): the keys without `status` and `sprint` (line 225), plus `text` and `peek`. `navigate()` (line 1337) writes the query whole. Grouping is `wilco:backlog:view` and the folds are `wilco:backlog:<KEY>:closed`, both in `localStorage`.
- **Board** (`issues/board-page.ts`): the keys without `status` and `sprint`, plus `scope` (`sprint` or `open`; absent, the API chooses), `changed=1` (transient) and `text`. Writes merge (line 812).
- **Ideas** (`ideas/idea-filters.ts`): `text`, `health`, `owner` (person ids or `none`), `stage` (status names) and `f-<field id>` (option or person ids). Once the board has arrived, `readFilters` drops unknown values. Writes merge (`ideas-page.ts` line 776). `tab=brief` is the Briefing. Group, sort and columns are the person's display, held in `board_view` (`apps/api/src/ideas/board-views.ts`), and the line says "Your view."
- **The Showing line.** `ui/atoms/result-summary.ts` (`app-result-summary`: the sentence, "Updating…", said once). It is placed by `issue-list-page.html` (line 85), `board-page.html` (line 165), `issues/backlog-filters.ts` and `ideas/ideas-showing.ts`. A value naming nothing reads "Label: old-android (not found)" in `issues/filter-bar.ts` (line 46).
- **The sidebar's project part.** `shell/sidebar.html` defers `<app-project-switcher />` and `<app-project-nav />` (`@defer (on immediate)`, line 82). `shell/project-views.ts` holds `projectViews(key)`: the five fixed rows `{ id, label, icon, link, paths }`, a closed `ProjectViewId`. `shell/project-nav.ts` draws them as `wl-nav-link` rows, marks the current one with `isActive` with `queryParams: 'ignored'`, and leaves the Ideas board out through `boardFree`. Workspace rows are `organisationLinks` in `shell/sidebar.ts` (eager).
- **The page head.** `ui/molecules/page-header.ts`: its optional `[crumb]` is a line of its own above the h1. The view's crumb must not use it (below).
- **Command menu.** `shell/command-rows.ts` `projectPages()` (line 179) builds from `projectViews`. Groups are in `shell/command-rank.ts`. The menu is lazy (`menuChunk` in `shell/command-launcher.ts`).
- **Audit.** `apps/api/src/audit/audit-log.service.ts`: `AuditDetails` and `AUDIT_DETAIL_KEYS` carry ids and fixed words, never a name. Settings › Changes words entries in `settings/change-sentence.ts`, naming a subject as the list was read and falling back when it is gone. The pattern to copy is `board_view_default_changed`.
- **Toasts.** `toasts/toast.service.ts` shows one message with an optional `action` (Undo, a ghost button reached with Tab, with no key) and dismisses on every `NavigationEnd`. Undo sentences follow `issues/backlog-messages.ts` (`backSentence`, `undoMessage`). Keyboard moves are announced, not toasted (design-system 4.2, the backlog).
- **Reorder.** `PUT /projects/:key/statuses/order` and `types/order` (whole order, `statuses_reordered` audit), `ui/molecules/reorder-list.ts`, and `ui/atoms/reorder-motion.ts` (transform-only FLIP).
- **Roles.** `apps/api/src/access/ability.ts`: `plan` on Project goes to Members and Admins (and `organisation` visibility). Planning commands use `inPlan` / `mayPlan` (`apps/api/src/issues/planning.service.ts` line 544: lock, still active, still allowed, archived refused, 403 recorded). The web reads `role` on the project (`packages/contracts/src/projects.ts` line 66). A project the caller cannot read is 404, and the web shows "Project not found".
- **Board visit.** `apps/api/src/issues/board.service.ts` (`lastVisit`, `readAt`, `POST /projects/:key/board/visit`), `issues/board-visits.ts` (per app session) and `issues/board-since.ts` (the since-line). Each card carries `changed`.
- **Single keys.** `commands/page-keys.ts` `opensOnKey(event, dialogs, letter)` is outside every field, menu and dialog. Taken: C, E, L, A, J, K. V is free.
- **Migrations.** `apps/api/src/db/migrations/` ends at `0016_ideas.ts`. For you plans `0017_for_you`, `0018_issue_mention` and `0019_issue_follow`.

## The design

### The table: `0020_project_views`

`apps/api/src/db/migrations/0020_project_views.ts`, registered in `index.ts`. The controller renumbers it when it stacks merges (For you, Ideas per project): only the file name and the registration change.

```sql
create table project_view (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references project(id),
  page text not null check (page in ('issues','backlog','board','ideas')),
  name text not null check (char_length(name) between 1 and 60),
  query text not null check (char_length(query) <= 4000),
  position int not null,
  version int not null default 1,
  created_by uuid not null references "user"(id),
  created_at timestamptz not null default now(),
  updated_by uuid not null references "user"(id),
  updated_at timestamptz not null default now(),
  removed_at timestamptz
);
create unique index project_view_name on project_view (project_id, lower(name)) where removed_at is null;
create index project_view_list on project_view (project_id, position) where removed_at is null;
```

Grants follow `board_view`: select; insert of the named columns; update of `name, query, position, version, updated_by, updated_at, removed_at`; no delete. A removed view is a row with `removed_at` set. Because the row stays, Undo brings back the same id (copied addresses keep working) and Settings › Changes can still name it. A project holds at most 50 views that are not removed (409 `views_full`; the sentence names no number). The organisation's Ideas is a project, so its views are rows of the same table.

### The saved query

`query` is the page's own address in canonical form (the page's key order, as `URLSearchParams` writes it), for example `type=Bug&label=customer+reported&scope=sprint`. Whether a view is changed is decided on parsed filters, never on strings. The keys it may hold:

| page | keys |
|---|---|
| issues | `status, type, assignee, priority, label, epic, sprint` |
| backlog | `type, assignee, priority, label, epic` |
| board | `type, assignee, priority, label, epic, scope` |
| ideas | `health, owner, stage, f-<field id>` |

It never holds `text`, `peek`, `changed`, `tab` or `view`. The rule lives once, in `packages/contracts/src/views.ts` (`VIEW_KEYS`, `viewQuerySchema(page)`), on the existing `FILTER_VALUE`, `SPRINT_NUMBER` and `FILTER_VALUES_CAP`, and is used by the API and the web. The API refuses an unknown key, a malformed value or an over-cap key with 422 `view_query`. It never drops a value, because dropping would widen the view. The query must hold at least one value.

A value that names nothing (a deleted status, label, epic or person; a retired option) is kept. The filter bar marks it "(not found)" as it does today. With a view open, the Showing line says a whole sentence: "Showing issues labelled old-android, which no longer exists." for one gone value alone, and "Showing issues matching your filters. Some of them name something that no longer exists." otherwise (on Ideas, "ideas"). Those who may plan get "Drop what no longer exists": a save of the query without those values, with Undo. Filters that name something gone are not offered as a new view. A rename rewrites the saved queries in the rename's own transaction, matching values case-folded as the filters do: a status name (`PATCH /projects/:key/statuses/:id`, which also covers Ideas' `stage`) and a type name (`PATCH …/types/:typeId`), both written in `apps/api/src/projects/project-workflow.service.ts`. Labels have no rename, epics are keys, and people and Ideas options are ids, so nothing else needs rewriting. `assignee=me` is stored as `me` and resolves per viewer.

### Routes and contracts

`apps/api/src/views/` (`views.module.ts`, `views.controller.ts`, `views.service.ts`), with contracts in `packages/contracts/src/views.ts`. Every route answers 404 for a project the caller cannot read, exactly as `GET /projects/:key` does. Writes use `plan` through the `inPlan` pattern: a Viewer and a read-only token get 403, recorded; an archived project gets 409 from the settings error.

| route | body → answer | audit `action` (details: ids and fixed words only) |
|---|---|---|
| `GET /projects/:key/views` | → `ProjectView[]` in position order (read) | none |
| `POST /projects/:key/views` | `{ page, name, query }` → `ProjectView` (last position) | `view_created { viewId, page }` |
| `PATCH /projects/:key/views/:id` | `{ version, name?, query? }` → `ProjectView` | `view_changed { viewId, fields: ('name'\|'query')[] }` |
| `PUT /projects/:key/views/order` | `{ ids }` (every view, once) → `ProjectView[]` | `views_reordered {}` |
| `DELETE /projects/:key/views/:id` | `?version=` → `ProjectView` | `view_removed { viewId }` |
| `POST /projects/:key/views/:id/restore` | `{ version }` → `ProjectView` | `view_restored { viewId }` |

`ProjectView = { id, page, name, query, position, version, createdBy: PersonRef, updatedBy: PersonRef, updatedAt }`. `GET` leaves out removed views, and a restored view returns to its old position. A stale `version` gets 409 `view_changed`, so Undo never overwrites a later change. A name taken by another view of the project gets 409 `view_name_taken`. Restoring onto a name taken meanwhile is the same 409. Settings › Changes (`change-sentence.ts`) words the entries with the view's name as read, or "a view" when the name cannot be read: "saved the view Customer bugs", "renamed the view Customer bugs", "changed the view Customer bugs", "reordered the views", "removed the view Customer bugs", "put back the view Customer bugs". Never a count.

The board's answer (`packages/contracts/src/boards.ts`) gains `changedOutside: boolean`. It is true only when filters were asked for and some issue in the scope that the filters leave out has changed by someone else since the visit. It is a boolean, never a count. Its read is limited to the project already read.

### The web

**One list.** `shell/views.store.ts` (root, reached only from deferred and lazy code) holds `GET /projects/:key/views` per key. It is read when `app-project-nav` shows a key, and read again after each act. `projectViews(key)` stays the five pages. `shell/project-views.ts` adds `savedViews(key, views)`, which returns rows `{ id: 'view:<uuid>', label: name, icon: page's glyph, link, query }`. The sidebar and the command menu both read it.

**Opening a view.** The link is the page's address with the saved query plus `view=<id>`. The address is the truth: the page reads `view`, finds the view in the store and compares the canonical filters (and the board's `scope`) with the saved query. Equal means open; different means changed. Issues' and Backlog's `navigate()` carry `view` along as they carry `peek`. The page asks the store for the list itself; it does not wait on the sidebar. Until the list answers, it draws no heading text and no view sentence, so a pasted view link never shows "Board" and then jumps. An unknown or removed `view` id leaves the page as it would be without one, with the address kept, and the line says "This view was removed.". A page with no `view` in its address does not change, except for one thing: with filters on, the Showing line gains "Save as a view" with the V key cap (or "Copy the address" for someone who may not plan).

**Sidebar rows** (`shell/project-nav.ts`, still inside the `@defer`). Under the project's pages comes a "Views" heading, styled as the "Workspace" heading, shown only when the project has a view. Then one row per view: the app's 34 px nav row in the small size (13/18) and `--text2`, with the page's glyph (issues, tray, board, idea) and the name cut with an ellipsis. Only the open project's views are drawn. The current view is marked as a page is (`aria-current="page"`: card, weight, the orange "you are here" edge), and its page row is then not current. Current-marking for views compares `view` in the address, not `isActive`. After five rows comes "More views" (a quiet button, no number), which unfolds the rest; "Fewer views" folds them, in memory only. Folded, the open view is drawn after the five. The row's options (⋯, `aria-haspopup="menu"`, named "Options of the view Customer bugs") show on hover or focus by opacity, and are always drawn under `(hover: none)`. The menu (`shell/view-menu.ts`, the app's menu directives) opens with "Dispatch's view, for everyone who reads it. Made by Maja W. Changed by Jan S., Fri 27 Nov." (the second sentence only after a change by someone else), then Rename, Move up, Move down (only where possible, with the Alt ↑ / Alt ↓ key caps), Copy its address, and Remove for everyone (danger tone). Someone who may not plan gets only Copy its address. Alt+ArrowUp and Alt+ArrowDown on a focused row move the view. The rows slide with `reorder-motion` (transform only), focus stays on the row, and the move is announced, not toasted.

**The page's head.** With a view open, the h1 is the view's name. Before it, in the same row, the page's name is a link (to the page with no filters) and a › (`aria-hidden`). `page-header.ts` gains a `[titleCrumb]` slot in the title row, so the filter row does not move between the page and a view. The existing `[crumb]` line is not used for this. At 390 a long name wraps whole under its crumb. The document title is "Customer bugs · DSP board – wilco".

**The Showing line's view part** (`issues/view-line.ts`, presentational, used by the three issue pages and by Ideas in delivery B), after the sentence:

- **Filters, no view, may plan, nothing gone:** "Save as a view" with V.
- **Filters, no view, may not plan:** "Copy the address".
- **Naming:** a bare field. It shows focus by its caret alone, with no ring, no box and no outline. It is labelled "A name for this view" (rename: "A new name for the view"), with the placeholder "Name this view" (rename: "A new name"), then the ↵ key cap and "saves it for everyone on Dispatch" (rename: "renames it for everyone"; hidden under 640), then Cancel. Enter saves, and Escape or Cancel closes it with focus back on what opened it. Its errors, said under it, keep the caret at the end: "A view needs a name." and "Dispatch has a view by that name already."
- **View open, changed, may plan:** "Customer bugs changed, for you until it is saved." then Save for everyone · Save as a new view · Reset.
- **View open, changed, may not plan:** "Customer bugs changed, for you only." then Reset.
- **View open, unchanged, a value gone, may plan:** "Drop what no longer exists".

Reset navigates to the view's own link. Every act keeps focus on a control or the heading, never the body.

**Undo, for each act.** The toast is the app's: Undo is a button with no key. A toast is shown only after the navigation an act causes has resolved, because `ToastService` dismisses on `NavigationEnd`.

| act | toast | Undo sends | after Undo (polite) |
|---|---|---|---|
| Save as a view / Save as a new view | "Saved Tablet work for everyone on Dispatch." | `DELETE` | "Removed Tablet work." and the page loses `view` |
| Save for everyone | "Saved Customer bugs for everyone." | `PATCH { query: previous }` | "Customer bugs is back as it was." |
| Drop what no longer exists | "Dropped what no longer exists from Customer bugs." | `PATCH { query: previous }` | "Customer bugs is back as it was." |
| Rename | "Renamed to Customer bugs for everyone." | `PATCH { name: previous }` | "Renamed back to Bugs." |
| Remove for everyone | "Removed Customer bugs for everyone." | `POST …/restore` | "Customer bugs is back." |
| Move | announced: "Moved Customer bugs up." / "down." / "Customer bugs is already first." / "… last." | none: the opposite move | |
| Copy its address / Copy the address | "Address copied." (or "The address could not be copied.") | none | |

Undo refused: "Customer bugs was not put back: it changed meanwhile." or "…: Dispatch has a view by that name already." Removing the open view moves the page to the same filters without `view` first.

**The board.** A view keeps the project's lanes. A lane the view empties says "Nothing in In progress in this view." in place of "No cards.", only while a view is open and unchanged. There is still one visit per project. With a view open and `changedOutside`, the since-line adds "Some changes are outside this view: the whole board." (a link to the board with no filters). While it says so, the board does not post its visit, so hidden changes are not marked as seen. Without a view, the board does not change.

**Command menu** (`shell/command-rows.ts`). Each view of the open project is a row in the `pages` group: the page's glyph, the name, and the sub "Board view in Dispatch" ("Issues view", "Backlog view", "Ideas view"), with `current` when open. It navigates to the view's link.

**390 px.** The rows are in the drawer as they are at 1440. The crumb and the title wrap as one. The name field takes the line's full width. The toast wraps to at most two lines. Nothing scrolls sideways.

### Every sentence a person reads (i18n)

Views · More views · Fewer views · Options of the view {name} · {project}'s view, for everyone who reads it. · Made by {person}. · Changed by {person}, {date}. · Rename · Move up · Move down · Copy its address · Remove for everyone · Save as a view · Copy the address · A name for this view · A new name for the view · Name this view · A new name · saves it for everyone on {project} · renames it for everyone · Cancel · A view needs a name. · {project} has a view by that name already. · {project} has as many views as it can keep. Remove one first. · {name} changed, for you until it is saved. · {name} changed, for you only. · Save for everyone · Save as a new view · Reset · Drop what no longer exists · Showing issues labelled {label}, which no longer exists. (and the same for a status, type, epic or person) · Showing issues matching your filters. Some of them name something that no longer exists. (and the Ideas forms) · This view was removed. · the toast and Undo sentences above · Nothing in {lane} in this view. · Some changes are outside this view: · the whole board · {Page} view in {project} · the Changes entries above.

### Keyboard

| key | where | does |
|---|---|---|
| V | a page with filters, no view or a changed one, may plan, outside fields (`opensOnKey(…, 'v')`) | opens the name field (Save as a view; with a changed view, Save as a new view) |
| Enter / Escape | the name field | save / close, focus back |
| Alt+ArrowUp / Alt+ArrowDown | a focused view row, may plan | move one place |
| Enter, arrows, Escape | the row's menu | the CDK menu's own keys |
| Mod+K | anywhere | the views are rows of the menu |

### What must not change

The address keys of the four pages and their order; `parseFilters` and `filterParams`; every page without `view` in its address, apart from the one Showing-line act with filters on; "No cards." and the since-line on a board without a view; the five page rows and their marking; the Ideas "Your view." display (group, sort, columns), which stays personal; the backlog's grouping and folds in the browser.

### Budgets

Initial bundle: it warns at 396 kB and stands at 391.83 kB, with main at 342,097 bytes. The rows live in the deferred `app-project-nav` chunk. The store, the menu, the view line and the name field load with lazy pages. Main may gain at most 512 bytes in both deliveries together, and the initial bundle must stay under 392.4 kB. In B, the organisation's Ideas rows go into a deferred part (`@defer (on immediate)` under the Ideas row), never into `sidebar.ts`.

## The plan

Two deliveries, built one after the other in this worktree, each merged green before the next starts.

**Invariants for every task.** A builder runs the delivery's flow and the whole styleguide on its own test stack before reporting. A delivery that changes an existing gesture, key or sentence greps `e2e/` for it and brings those flows in line. A flow stamps what it makes (a run's stamp in the name) and waits for the sign-in's answer before acting. Every new read gets its leak case in `apps/api/test/access-leaks.e2e-spec.ts`. No count anywhere: not in a sentence, a row, an audit word or an aria label.

### Delivery A: views on the Board and the Issues list

1. **The table.** Spec first: `apps/api/test/views-schema.e2e-spec.ts` (new: columns, checks, partial unique name, index) and the `project_view` grants in `apps/api/test/grants.e2e-spec.ts` (no delete; update only the listed columns). Then `0020_project_views.ts`, `migrations/index.ts`, and the regenerated `db.types.ts`.
2. **The contract and the query rule.** Spec first: `packages/contracts/src/views.spec.ts` (each page's keys, refusals of an unknown key, a malformed value and an over-cap key, a well-formed unknown value kept, canonical order, `text`/`peek`/`changed`/`view` refused). Then `packages/contracts/src/views.ts` and its export in `index.ts`.
3. **The routes.** Spec first: `apps/api/test/views.e2e-spec.ts` (new: each route; Member and Admin write; Viewer and read token 403 recorded; archived 409; name taken; stale version; restore onto a taken name; order must name every view once; 50 kept) and the six routes in `access-leaks.e2e-spec.ts` (a private project's views are 404 and name nothing). Then `apps/api/src/views/views.module.ts`, `views.controller.ts`, `views.service.ts`, `app.module.ts`, and the five actions in `audit-log.service.ts` (`AuditDetails`, `AUDIT_DETAIL_KEYS`). Settings › Changes reads them through the change list: its action list in `packages/contracts/src/settings.ts` (near line 189) and the subject names in `apps/api/src/projects/project-settings.service.ts`, with a case in `apps/api/test/settings.e2e-spec.ts` or the existing changes spec.
4. **Renames rewrite saved queries.** Spec first: cases in `views.e2e-spec.ts` (renaming a status or a type rewrites `query` in the same transaction; a retire leaves it). Then the status and type renames in `apps/api/src/projects/project-workflow.service.ts`.
5. **Changes outside the view.** Spec first: `apps/api/test/board-read.e2e-spec.ts` (`changedOutside` true and false, false without filters, own changes ignored) and a case in `board-leaks.e2e-spec.ts` (a change in a private project is never seen). Then `board.service.ts` and `packages/contracts/src/boards.ts`.
6. **The store and the rows.** Spec first: `shell/project-nav.spec.ts` (heading only with views; rows, glyphs and marking by `view`; the page row not current while a view is; the fold of five with the open view drawn; More and Fewer; Alt+Arrow moves and announces) and `shell/views.store.spec.ts` (new). Then `shell/views.store.ts`, `shell/project-views.ts`, `shell/project-nav.ts`, `shell/view-menu.ts`, and `shell/sidebar.css` if needed.
7. **The head crumb.** Spec first: `ui/molecules/page-header.spec.ts` (the `[titleCrumb]` sits in the title row; the filter row's top is the same with and without it). Then `page-header.ts`.
8. **The Showing line's acts.** Spec first: `issues/view-line.spec.ts` (new: each state above, V by `opensOnKey`, caret-only field, errors, focus after each act). Then `issues/view-line.ts` and `issues/view-words.ts` (the sentences and toasts).
9. **The Board and the Issues list.** Spec first: `issues/board-page.spec.ts` and `issues/issue-list-page.spec.ts` (open, changed, reset, the toast after the navigation, Undo for each act and its refusals, a removed id, `view` kept by filter writes, "(not found)" with "which no longer exists" and Drop, the empty lane's sentence, the since sentence with no visit posted, the title). Then `board-page.ts`/`.html`, `issue-list-page.ts`/`.html`, `board-since.ts`, `board-column.ts`, and `filters.ts` (the gone clause).
10. **The command menu and Changes.** Spec first: `shell/command-rows.spec.ts` (view rows, sub, current) and `settings/change-sentence.spec.ts`. Then `command-rows.ts` and `change-sentence.ts`.
11. **The styleguide part and the flow.** Spec first: `e2e/styleguide/views.spec.ts` (rows, fold, menu, the head crumb, each Showing state, the toast at 390, light and dark). Then `styleguide/views-parts.ts`, the styleguide registration, and `e2e/flows/views-board.spec.ts`. The flow, as Anna K. on Dispatch at 1440 and at 390 with touch: label filter, V, a stamped name, Enter, Undo, again, rename, move, Jan S. changes it and Saves for everyone, Anna sees "Changed by Jan S.", Remove with Undo, the same on Issues, a Viewer of Dispatch from the seed gets Copy the address and no V, and a person who cannot read a private project (set up as `e2e/flows/private-project.spec.ts` does) gets "Project not found" on a pasted view link of it, with nothing naming it. The flow then removes what it stamped.

Merge bar for A. A review must not find: a count or a digit in the rows, menus or sentences; a box, ring or outline on the name field; a pill in a pill; orange anywhere but the current row's edge and the existing primary button; a height or layout animation; focus on the body after any act; the filter row moving when a view opens; a page without `view` changed beyond the one act; a value dropped from a saved query; a route that answers a non-reader differently from a missing project; a name in an audit entry; main over 342,609 bytes; a toast lost to the navigation; a flow or styleguide spec failing.

### Delivery B: views on the Backlog and on the Ideas list

1. **The Backlog.** Spec first: `issues/backlog-page.spec.ts` (the view line under the backlog's Showing line, `view` carried by `navigate()`, the crumb, the grouping and folds untouched). Then `backlog-page.ts`/`.html` and `backlog-filters.ts`.
2. **A view on Ideas keeps what it cannot find.** Spec first: `ideas/idea-filters.spec.ts` (new: with `view` in the address, an unknown stage, owner or option is kept once the board arrives; without `view`, today's dropping is unchanged) and `ideas/ideas-filter-bar.spec.ts` ("(not found)" only with a view open). Then `idea-filters.ts` (a `keep` argument the page passes while a view is open) and `ideas-filter-bar.ts`.
3. **The Ideas list.** Spec first: `ideas/ideas-page.spec.ts` and `ideas/ideas-showing.spec.ts` (the view line beside "Your view.", the crumb "Ideas › Sales", Briefing's `tab` never saved, write acts only for those who may plan: editors map to Member). Then `ideas-page.ts`, `ideas-showing.ts`, and `views.ts` in contracts if a key rule moves.
4. **The organisation's views under its Workspace row.** Spec first: `shell/sidebar.spec.ts` and a new `shell/org-views.spec.ts` (the rows one icon step in under Ideas with no heading, Ideas keeping its weight while one is open, the same fold and menu). Then `shell/org-views.ts` (deferred in `sidebar.html`), `shell/project-nav.ts` (share the row and menu), and `command-rows.ts` (the sub "Ideas view").
5. **The styleguide part and the flow.** Spec first: additions to `e2e/styleguide/views.spec.ts` (the Backlog and Ideas lines, the organisation's rows). Then `styleguide/views-parts.ts` and `e2e/flows/views-backlog-ideas.spec.ts`: as Anna K., a Backlog view and an Ideas view "Sales" (Area: Sales) are made, changed, renamed and removed with Undo; a reader of the organisation's Ideas who is not on it reads "Sales" and gets Copy the address; a retired option in a saved view reads "(not found)".

Merge bar for B. A review must not find anything on A's list, nor: an indent anywhere but under the organisation's Ideas row; a "Views" heading in the organisation's part; the Ideas display (group, sort, columns) saved into a view; `tab` or `text` in a saved query; an Ideas value dropped once the board arrives; the organisation's rows in eager code.
