# wilco: deleted issues, restored in the app, and a visible Delete

Status: the owner was asked on 2026-11-27 what should follow the planned work and answered "try to implement it as you see fit, according to your recommendation". The recommendation was two pieces that finish what is already built: filters on the backlog (its own design) and this one, restoring a deleted issue in the app with a visible Delete. He will not be asked again before the build, so every open point is decided here with the option that fits the product best, and each is listed under "Open questions" with the default built and what the other answer would cost. No prototype is shown first: the text sketches below and the words are the brief for the look. The code was read on `docs/next-designs`, cut from `main` with epics deliveries 2 and 3 (the tag everywhere and the grouped backlog) built on it.

## Intent and why

A project Admin can delete an issue today, but only by typing "delete issue" into the command menu, and once it is gone nobody can see that it was deleted, by whom, or bring it back: the API has `POST /issues/:key/restore`, and nothing in the app calls it. A soft delete that only the database can undo is a hard delete for the people using wilco. This design closes the loop: the delete gets an Undo in its toast, a place on the issue page that an Admin can find without the command menu and that nobody hits by accident, a quiet list of the project's deleted issues where any of them can be restored later, and a read-only page for a deleted issue that an Admin opens from a link, a bookmark or that list. Nothing new is destroyed: permanent deletion stays out.

## Goals

1. Right after a delete, the toast "DSP-221 deleted." offers Undo, which restores the issue and opens its page again.
2. An Admin finds every deleted issue of a project in Settings, "Deleted issues", newest first, each with who deleted it and when, and restores any of them from its row, with a toast and Undo.
3. An Admin who opens a deleted issue's address sees its page read-only under a banner that says who deleted it and when, with Restore. Everyone else gets exactly today's "Issue not found", indistinguishable from a key that never existed.
4. The issue page offers "Delete issue…" to the project's Admins in a quiet "More for DSP-221" menu on the key line, through the same confirm dialog and the same toast as the command menu's verb.
5. What a restore brings back is said honestly: its place in the order, its sprint while that sprint is open, its links, its comments, its epic's tag on its children; and when it cannot be restored, why.
6. Nothing new in the initial bundle beyond one route entry; no count of deleted issues anywhere.

## Non-goals

Permanent deletion: the code has none (no route, no command, `issue_event` and the history tables never cascade, and the product's rule is that nothing history points to is hard-deleted), and this design adds none. Deleting or restoring through MCP or a personal token (a token never administers, and the product keeps deletion in the interface). Bulk delete or bulk restore. A search or filters on the deleted list (open question 5). Restoring an issue whose status or type was retired meanwhile (M7 decision 6 leaves where it would go undecided; open question 4). A trash that empties itself after a time. Showing deleted issues in the issue list, the backlog, the board, search or the command menu's results.

## Anti-goals

A red button beside the title, or Delete anywhere a stray click or a held key can reach it in one step. A Delete that skips the confirm dialog (Undo of a restore is the one exception, and it puts back a state the person had a second ago). A "Trash" or "Deleted" entry among the views every member sees (Issues, Backlog, Board), or a badge, dot or number saying how many issues are deleted. A deleted issue's page that a non-Admin can tell apart from a missing one by status, body, header or time. A second confirm dialog design, a second toast, a second list row: everything here is the app's confirm, toast, list row, banner and history card. A tinted row, a coloured side border, a strike-through title or a faded "ghost" look for deleted rows: the list itself says they are deleted. Orange anywhere in this feature: a delete and a restore are not "about to happen here" (the confirm's danger button is the app's existing danger look).

## The owner's decisions that bind this

1. "Try to implement it as you see fit, according to your recommendation" (2026-11-27): this design is built without another round.
2. Standing rules: consistency between views is a hard rule; no box inside a box; no heavy outlines; a writing field shows focus with its caret alone; orange only for "something is about to happen here"; no totals or counts; nothing that looks like a prototype; no stock dashboard accents; motion with transform and opacity only, subtle, reduced motion respected; nothing jumps or snaps; keyboard, 390 px, light and dark.

## What the code has today

Read on this tree; each point decides something below.

- **Delete and restore** (`IssueService.remove`, `restore`, `setDeleted`; `DELETE /api/v1/issues/:key` 204, `POST /api/v1/issues/:key/restore` 200 with the issue). Order of refusals: malformed key, hidden or missing project, or missing issue number 404 `issue_not_found` (not recorded); no `administer` on the project 403, recorded in `audit_log` as `issue_deleted` or `issue_restored` with outcome `denied` and the issue as target, whether or not the issue is deleted; already as asked: the same answer, nothing written; archived project 409 `project_archived`; a restore whose status or type was retired meanwhile 409 `restore_retired`. Under the project lock creates and moves take and the issue `FOR NO KEY UPDATE`. Writes `deleted_at`, `deleted_by` (cleared on restore), `version + 1`, `updated_at`, and one `issue_event` of kind `deleted` or `restored`.
- **Audit.** A delete or restore that succeeds writes no `audit_log` entry: "Issue commands write no entry here: their record is `issue_event`" (`audit-log.service.ts`). Only the refusals are audited.
- **Who and when** are columns on the issue (`deleted_by`, `deleted_at`), written in the same transaction as the `deleted` row, so the list reads them from the issue, not from history. The channel (`via`) is only on the event; nothing here shows it.
- **What a delete leaves alone.** Nothing on other rows: links keep their rows and every link read hides a link whose other end is deleted (`link-rows.ts`, `link.service.ts`); a link to a deleted issue cannot be removed meanwhile (its other end answers `link_not_found`), so every link comes back on restore. Comments stay and are hidden with the issue (comment routes check `issue.deleted_at is null`). An epic's children keep `parent_id` and read as "no epic" while it is deleted; restored, those still pointing at it show its tag again, and one moved to another epic meanwhile stays there (epics design, rule table). The rank stays on the row, so a restored issue returns to its place in the one order.
- **Sprints.** A sprint's end carries its open issues on with `carryOver`, which skips deleted ones (`deleted_at is null`, `sprint-settle.ts`). A deleted issue in a sprint that ends meanwhile keeps pointing at the ended sprint, and every read treats an ended sprint as the backlog (`inBacklog`). So it comes back into its sprint while that sprint is open, and into the backlog otherwise, never into the sprint that took over.
- **Every read leaves a deleted issue out**, the issue's own read included (`load` has `issue.deleted_at is null`; `get` answers 404 for it). `GET /issues/:key` is used by the issue page, the board's read-back, MCP `get_issue` and others, so it cannot change meaning.
- **Index.** `issue_deleted on issue (id) where deleted_at is not null` (0004), for the project list's activity anti-join. There is no per-project index of deleted rows.
- **An existing leak, small.** A Member who reads the project gets 403 on `DELETE` or `restore` of a deleted issue's key and 404 on a number never used. So whether a number was ever used is knowable to a reader of the project today. It tells nothing a reader cannot see already: keys are numbered in sequence, so DSP-220 and DSP-222 on the list say DSP-221 exists or existed. Its title, content and who deleted it are not knowable, and this design keeps it so.
- **Tokens** never administer (`ability.ts`: "a token never administers anything"), so every route here answers a token as a non-Admin.
- **The web.** Delete is the command menu's typed-only verb "Delete DSP-221…" for Admins of a project that is not archived (`issue-commands.ts`), running `IssuePage.removeIssue`: the confirm dialog (heading "Delete DSP-221?", body "DSP-221 leaves the issue list, the backlog and the board for everyone, and its page no longer opens. Its history is kept.", action "Delete issue", tone danger, Cancel focused, busy "Deleting the issue…"), then the issue list, then the toast "DSP-221 deleted." (no Undo), and the issue leaves Recent (`forgetIssue`). A 404 keeps the page with "DSP-221 is no longer there."; a 403 or archive with the save refusal's sentence. The body does not yet carry the epics design's sentence for an epic ("Its issues show no epic until it is restored.").
- **Toasts** (`toast.service.ts`): one at a time; a new one replaces the last; every completed navigation clears it; Dismiss stays; there is no timer (undo design: "No timer, no Z"). A toast takes a link ("Open") and an action (Undo) together. An Undo is never offered for an Undo.
- **The issue page has no "more" menu.** Its key line is the type glyph, the key and, for a child, "· in" and the epic's tag (`issue-header.ts`). The app's "more" pattern is the comment's "⋯" (Edit, Copy link, Delete…) and the member row's "More for Piotr" whose menu holds Remove… alone (`member-row.ts`); both open the app's menu (`appMenuPanel`) and, for a destructive item, the confirm dialog.
- **Destructive things elsewhere.** Archive a project: a "danger" block at the foot of Settings, General, its danger button opening the confirm. Remove a member: "More for Piotr", Remove…, the confirm when it ends someone's access. Remove a link: the row's own quiet Remove, no confirm, the row fades out (`wl-fade-out`), focus to the next row's Remove, toast with Undo. Delete a comment: "⋯", Delete…, the confirm.
- **Removed, then restored, elsewhere.** The organisation's retired custom fields sit under a closed "Retired fields" disclosure at the foot of Settings, Fields, each row with a Restore button (`org-fields-section.html`). Project Settings has a Changes section drawn as the history card (`.wl-entries`, face, sentence, time, "Show earlier changes").
- **Settings** sections: General, Issue types, Statuses, Workflow, Fields, Changes, each its own lazy chunk under `projects/:key/settings`; "Members and Viewers read every section" today; the command menu offers each section by typing ("in Settings") to every role.
- **Words already there.** Activity says "deleted this issue" and "restored this issue" (`activity-list.html`); a board card's last change says "restored this" (`board-words.ts`).

## Approaches considered

**Where the deleted issues live.**

A. A "Deleted issues" section in the project's Settings, for Admins only (chosen). Settings is where an Admin already goes to administer a project, the only place the app keeps removed things with Restore (the retired fields), and the place that already lists past events as rows of who and when (Changes). It is findable (a tab with its name, a typed command, the delete confirm and its failure sentences point to it) and quiet: no member ever meets it. It costs the first section shown to Admins alone, which the nav and the command menu learn.

B. A "Deleted" view or filter on the issue list. The list is everyone's working view; a deleted entry there either shows to people who cannot use it or makes the filter bar differ by role, the Showing line would describe a list of rows that do not open as issues, and the list's rows, filters and paging all assume live issues. Rejected.

C. A closed "Deleted issues" disclosure at the foot of the issue list, as the retired fields are at the foot of Fields. Quiet, but the issue list is paged and can be long, so the foot is reached only by paging to the end. Rejected.

**How an Admin reads a deleted issue.**

D. A separate read, `GET /issues/:key/deleted`, for Admins only (chosen). `GET /issues/:key` keeps answering 404 for every caller, so no existing reader (the board's read-back, MCP `get_issue`, links, comments) can ever receive a deleted issue by accident.

E. `GET /issues/:key` answering a deleted issue to Admins with a `deleted` mark. One route, but every caller would have to learn that a 200 may be a deleted issue, and the page's editing code would see an issue it could try to change. Rejected.

**Where Delete sits on the issue page.**

F. "More for DSP-221" (a "⋯" button) at the end of the key line, for Admins of a project that is not archived, its menu holding "Delete issue…" alone (chosen). Two deliberate steps before the confirm, the shape the app already uses for removing a member ("More for Piotr", Remove…) and for deleting a comment ("⋯", Delete…), on the line that names the issue, away from the title and the status row where the page's work happens.

G. A "danger" block at the foot of the Details rail, as Archive sits at the foot of Settings, General. Under 640 px the rail folds into the closed Details disclosure, so the delete would hide inside a summary of properties on a phone, and a destructive control inside the card of the issue's fields reads as one more field. Rejected.

H. A Delete button beside the title or the status. Rejected by the brief and by the anti-goals.

## The design

### Data

No migration. The list reads `deleted_at` and `deleted_by` from the issue; the read of one deleted issue is `load`'s join with the deleted condition turned round. The list's query is `where project_id = $1 and deleted_at is not null order by deleted_at desc, id desc limit $n + 1`; on today's `issue_deleted (id)` index it reads every deleted row of the organisation and sorts the project's. Deleted issues are few (an Admin's deliberate act, one at a time), so this is built without an index, and the verification measures the first page on 5,000 deleted issues across projects: above 20 ms, the delivery adds `create index issue_deleted_by_project on issue (project_id, deleted_at desc, id) where deleted_at is not null` as `0015_deleted_issues` (the next free number on this tree, after `0014_epics`) and records both plans in the PR.

### API

**Contracts** (`packages/contracts/src/issues.ts`):

```ts
// Who deleted an issue and when, from the issue's own columns (deleted issues design).
export const deletionSchema = z.object({ at: z.iso.datetime(), by: personRefSchema });
export type Deletion = z.infer<typeof deletionSchema>;

// One deleted issue as an Admin reads it: the issue as `GET /issues/:key` would answer it, its deletion, and whether a restore can go ahead now (false only when its status or type was retired after the delete: `restore_retired`).
export const deletedIssueSchema = z.extend(issueSchema, { deleted: deletionSchema, restorable: z.boolean() });
export type DeletedIssue = z.infer<typeof deletedIssueSchema>;

// A row of a project's deleted issues.
export const deletedIssueItemSchema = z.extend(
  z.pick(issueSchema, { id: true, key: true, title: true, type: true }),
  { deleted: deletionSchema, restorable: z.boolean() },
);
export const deletedIssueListSchema = z.object({ items: z.array(deletedIssueItemSchema), nextCursor: z.nullable(z.string()) });
export type DeletedIssueList = z.infer<typeof deletedIssueListSchema>;
```

And in `mcp.ts`, beside `issueListQuery`: `deletedIssueListQuery = z.strictObject({ cursor: z.optional(cursorInput), limit: z._default(<1 to 100>, 50) })`.

**Endpoints.**

| Endpoint | Rules |
|---|---|
| `GET /projects/:key/deleted-issues` (new) | `readableProject`: hidden or missing 404 `project_not_found`, as every project read. Then `administer` on the project from the caller's ability, in memory: without it 403 `forbidden`, not recorded (a read; the project is one the caller reads, so the 403 tells only that the caller is not an Admin). Then the page: newest `deleted_at` first, ties by `id` descending, cursor over `(deleted_at, id)` encoded as the issue list encodes its own, `limit` 1 to 100, default 50. `by` joined from `user` (users are disabled, never deleted, so always present). `restorable` is `not (type.retired_at is not null or status.retired_at is not null)`, the restore's own check. An archived project answers the list as any read. |
| `GET /issues/:key/deleted` (new) | One 404 body for every "no": the exact body of `GET /issues/:key`'s `issue_not_found`. In order, each of these answers it: a malformed key; a hidden or missing project; a caller without `administer` on it, checked in memory before any read of `issue`; no issue with that number; an issue that is live (it is read at `GET /issues/:key`). Otherwise 200 `deletedIssueSchema`. `load` gains an internal mode that requires `issue.deleted_at is not null` and adds `deleted_at`, `deleted_by` and the deleter's `user` row; `get` is not changed and no other caller passes the mode. No audit entry, as no read writes one. |
| `DELETE /issues/:key`, `POST /issues/:key/restore` | Unchanged: rules, refusals, history rows, audit of refusals. The existing 403 to a non-Admin reader on a deleted key stays (see "What the code has today", the small leak): changing it to 404 would drop the audit entry of a denied delete, which the product records for every refused command. |

Why a non-Admin cannot tell a deleted issue from a missing one through the new read: the `administer` check runs on the caller's ability before the service touches `issue`, so for that caller a deleted key, a live key and a key never used run the same code (the project read, the check, the throw) and answer the same status, body and headers. The `x-request-id` header differs per request for everyone, as today.

**MCP.** Unchanged. Nothing over MCP lists or reads deleted issues, deletes or restores: a token never administers, and the product keeps deletion in the interface. `get_issue` keeps answering a deleted key as missing.

**History and audit.** Unchanged in kind: a delete writes one `deleted` row, a restore one `restored` row, each with its actor, channel and request id; the toast's Undo of a delete is a restore and writes a `restored` row; the Undo of a restore is a second delete and writes a second `deleted` row with a new `deleted_at` and the person who pressed it as `deleted_by`. History is never rewritten to hide a delete that was undone. A refused delete or restore keeps its `audit_log` entry (`issue_deleted` or `issue_restored`, denied). The two reads write nothing. A restore raises the issue's `version` and writes a row, so an Undo of an earlier move on that issue answers `changed_meanwhile`, as after any edit.

### What a restore brings back, honestly

| Part | After a restore |
|---|---|
| Place in the one order | Its old place: the rank never left the row. |
| Sprint | Its sprint while that sprint is still open (planned or running); the backlog when the sprint ended meanwhile (`carryOver` skipped the deleted issue, and an ended sprint reads as the backlog). Never the sprint that took the others over. |
| Status, resolution, fields, labels, assignee, description | As they were. Refused with `restore_retired` when its status or type was retired meanwhile (no way forward in this design; open question 4). |
| Links | All of them, on both ends, with their history lines: no link can be removed or added while one end is deleted. |
| Comments | All of them, as they were. |
| An epic's children | Those still pointing at it show its tag again and its backlog group returns; a child moved to another epic meanwhile stays there. |
| Its own epic | Its tag returns if that epic is still live and an epic; otherwise it reads as "no epic". |
| Recent (command menu) | Not put back; it returns when the page is next visited. |
| The board | A card again if it is in the running sprint or on a Kanban board, its last change "restored this". |

### The web: Delete on the issue page

On the key line, at its end (`margin-inline-start: auto`), for a person whose project role is Admin (`project.role === 'Admin'`, which includes organisation Owners and Admins) in a project that is not archived: one ghost icon button, the `more` glyph at 16 px, `--control-sm` square at 640 px and wider and `--control-lg` below (the tap size the rail uses), `--text2`, named "More for DSP-221". Nobody else sees it, so nobody meets an empty menu. It opens the app's menu (`cdkMenu`, `appMenuPanel`, the comment's positions) with one item, "Delete issue…", with the `close` icon the command menu's verb uses. The item runs the same `removeIssue` the command menu runs.

```
Dispatch › Issues › DSP-221
[bug] DSP-221 · in [Driver app works offline]                         ⋯
Route screen forgets the route after a phone call
(In progress ▾)  Send to Code review   Assigned to Piotr
                                                        ┌──────────────────┐
                                                        │ ✕ Delete issue…  │
                                                        └──────────────────┘
```

- Tab order: the epic's link, then "More for DSP-221", then the title. Enter or Space opens the menu with its item focused; Escape closes it and focus returns to the button. At 390 px the button keeps the key line's end; the epic tag shrinks before it (the tag's own `min-inline-size: 0`). Light and dark: the ghost button's tokens.
- The confirm, shared by both entries: heading "Delete DSP-221?"; body "DSP-221 leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues." and, for an epic, a second sentence "Its issues show no epic until it is restored."; action "Delete issue" (danger); Cancel focused; busy "Deleting the issue…". Under 640 the actions stack as every confirm's.
- Deleted: `forgetIssue`, the issue list opens, then the toast "DSP-221 deleted." (done tone) with Undo. Focus is the list page's as after any navigation. Refusals stay as today ("DSP-221 is no longer there.", the save refusal's sentence for a 403 or an archive, "DSP-221 was not deleted. Try again.").
- After a 403 or an archive the project is read again (as today), so the "⋯" goes with the command menu's verb.

### The web: Undo after a delete

- The toast "DSP-221 deleted." carries Undo (`ToastAction`). It stays until Dismiss, until another toast replaces it, or until the next navigation: the app's toasts have no timer, and this one is no different. The server has no window either: a restore is accepted whenever the person is still an Admin and the issue is restorable.
- What it calls: `POST /api/v1/issues/DSP-221/restore`, from a small function in the issue page's chunk (`issues/issue-restore.ts`) that uses the root `ApiClient`, `Router` and `ToastService` only: by the time Undo is pressed the issue page and its store are gone, so the action must not depend on them.
- Restored: the issue's page opens (`/issues/DSP-221`), where the person was before the delete, and then the toast "DSP-221 restored." (done tone, no Undo: no Undo of an Undo). While the request runs, the toast's text swaps to "Restoring DSP-221…" with no action, so a second press cannot send a second request.
- Refused, the toast is replaced by a failure and the list stays:
  - 403: "DSP-221 was not restored. You are no longer an Admin of Dispatch."
  - 409 `project_archived`: "DSP-221 was not restored. Dispatch is archived."
  - 409 `restore_retired`: "DSP-221 cannot be restored: its status or type was retired after it was deleted."
  - 404: "DSP-221 is no longer there."
  - Anything else: "DSP-221 was not restored. Try again from Settings, Deleted issues."

### The web: Settings, Deleted issues

A seventh settings section, `projects/:key/settings/deleted`, its own lazy chunk (`settings/deleted-section.ts`), last in the nav after Changes: "Deleted issues". The nav and the command menu's typed settings entries ("Deleted issues in Settings") show it to Admins only; the other sections stay readable by everyone, as today. A non-Admin who opens the address sees the section's heading and one line, "Deleted issues are shown to the project's Admins.", and the page sends no request for them. The aside beside it (where the other sections have "Changes apply to this project only…"): "A deleted issue keeps its history, comments and links. Restored, it goes back to its place in your order."

```
Dispatch › Settings
General  Issue types  Statuses  Workflow  Fields  Changes  Deleted issues
                                                           ──────────────
Deleted issues
Issues deleted in Dispatch, the most recent first.

┌──────────────────────────────────────────────────────────────────────────────┐
│ [bug]  DSP-221  Route screen forgets the route after a… (A) Anna K.  2 hours ago  [Restore] │
│ [epic] DSP-180  Driver app works offline in tunnels a… (P) Piotr     yesterday    [Restore] │
│ [task] DSP-97   Depot floor scanner times out           (A) Anna K.  3 Nov    Cannot be restored │
│                          Show earlier deletions                                │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **The card.** One `ul.wl-list` in one card (`--card`, `--radius-panel`, `--card-shadow`, the lists' look), rows divided by the list's hairlines; no card inside it. Each row is the app's list row (`li.wl-row` with `a[appListRow]` stretched over it, the issue list's hover and ring), cells on one grid so keys and names line up: the type glyph, the key in mono (`app-issue-key`), the title cut with an ellipsis, the deleter's face and name (`app-person-label`), the time (`ui/format/relative-time`, with the date and year past a week as Changes words it), and the row's end.
- **The row's link** opens the deleted issue's page (below); its name is "DSP-221 Route screen forgets the route after a phone call", described by "Deleted by Anna K., 2 hours ago." The title's full text is in its `title`.
- **The row's end**: Restore, a line button (`appButton`, `size="md"`, as the retired fields' Restore), named "Restore DSP-221", above the stretched link as links' Remove is. In an archived project there is no Restore (the settings page's archived banner already says the project is read-only). A row whose `restorable` is false shows "Cannot be restored" in `--text3` in its place, with the reason in the row's description ("Its status or type was retired after it was deleted.").
- **Paging.** The first 50; the foot is the history card's shared foot (`app-entries-foot`) with "Show earlier deletions", no number, busy "Loading earlier deletions…", keeping its place and focus while it loads; the last page takes it away and focus goes to the first row that arrived, as Changes does.
- **Restore from a row.** The button is busy ("Restoring…"); the others stay usable. Restored: the row fades out (`wl-fade-out`) once the answer is in, the rows below close the gap with the list's reorder motion (transform only), focus goes to the next row's Restore, else the previous row's, else the section's heading; the toast "DSP-221 restored." (done) with Open (to `/issues/DSP-221`) and Undo. Refused, the row stays, the toast says why with the sentences of the delete's Undo above (a `restore_retired` refusal also turns the row's Restore into "Cannot be restored"; a 404 removes the row).
- **Undo of a row's restore** sends `DELETE /api/v1/issues/DSP-221` with no confirm (it puts back what was there a moment ago); the row shows again at once where it was on screen, inert until the answer, then reads "Deleted by" the person who pressed it, "just now". The next read of the list sorts it by its new time, at the top. Refused: the row leaves again and the toast says why ("DSP-221 was not deleted again. Open it to delete it."). No Undo of that Undo.
- **States.** Loading: four skeleton rows in the card, as Changes shows. Failed first page: the framed failure with Try again ("The deleted issues could not be loaded."). Empty: one line in the card, "Nothing has been deleted in Dispatch." Failed later page: the foot's own failure line with Try again, the rows above kept.
- **390 px.** The row becomes two lines: the glyph, the key and the title (cut) on the first; the face, the name and the time on the second in `--text2`; Restore at the row's end, centred on both lines. No horizontal scroll.
- **Keyboard.** Tab reaches each row's link and then its Restore, then the foot. Screen readers hear the row's name and description, the toast through the app's live region.

### The web: a deleted issue's page, for Admins

`/issues/DSP-221` for a deleted issue. Today the page asks `GET /issues/DSP-221`, gets 404 and shows "Issue not found" with "Issues in Dispatch" (it reads the project for that link). From now on, when that 404 comes and the project read says the person is an Admin of it, the page asks `GET /issues/DSP-221/deleted` before choosing its state: a 200 draws the deleted state, a 404 draws today's "Issue not found". Non-Admins never send the second request, so their page and their requests are exactly today's.

```
Dispatch › Issues › DSP-221
┌──────────────────────────────────────────────────────────────────────────────┐
│ ✕  DSP-221 was deleted by Anna K. 2 hours ago. Only Admins see this page.  [Restore] │
└──────────────────────────────────────────────────────────────────────────────┘
[bug] DSP-221
Route screen forgets the route after a phone call
In progress   Assigned to Piotr
┌ Description ──────────────────┐   ┌ Details ─────────────┐
│ (read view)                    │   │ (values as text)     │
└────────────────────────────────┘   └──────────────────────┘
```

- The banner is the app's `app-banner` with the `close` icon, above the key line where the archived banner stands, its sentence "DSP-221 was deleted by Anna K. 2 hours ago. Only Admins see this page." and its action Restore (a line button, busy "Restoring…"). In an archived project there is no Restore and the archived banner shows too, above it. When `restorable` is false the sentence gains "It cannot be restored: its status or type was retired after it was deleted." and there is no Restore.
- Under it, the issue's header, Details and Description, all read-only, drawn by the page's existing parts with the person's rights turned off (`canUpdate`, `canMove` false): no "Send to", no "⋯", no copy line, no pickers, no editor. Links and Activity are not shown: their routes answer 404 for a deleted issue, and they come back with it. The command menu offers no issue verbs on this page.
- Restore: the page opens the issue as a live one (the store's `open` again, so links, Activity and the rights return), focus on the h1, and the toast "DSP-221 restored." with Undo; Undo sends `DELETE` with no confirm and the page shows the deleted state again with "DSP-221 deleted." (no Undo). Refused: the banner stays, the toast says why with the sentences above.

### Permissions and visibility

| Action | Who |
|---|---|
| Delete an issue (the "⋯", the command menu) | `administer` on the project: its Admins, organisation Owners and Admins. Never a token. Not in an archived project. |
| See Settings, Deleted issues, and its list | The same. |
| Open a deleted issue's page | The same; everyone else gets today's "Issue not found". |
| Restore (a row, the banner, the toast's Undo) | The same, in a project that is not archived. |

### The web: states, gathered

- Loading: the list's four skeleton rows; the deleted page shows the issue page's skeleton while both reads run, so it never flashes "Issue not found" before the deleted state.
- Empty: "Nothing has been deleted in Dispatch."
- Error: the list's framed failure with Try again; a failed deleted read on the issue page draws the page's failed state with Try again, which reads both again.
- Refusals: the sentences in "Undo after a delete", used by every restore.
- 390: the two-line rows; the banner's action wraps under its sentence as the banner already does; the "⋯" at the key line's end.
- Dark: the existing tokens; nothing new.
- Reduced motion: the row's fade and the gap closing run without motion (`reorder-motion` and `wl-fade-out` already honour it); the toast swaps in place.
- Keyboard and screen readers: above for each part; every toast through the live region; focus never falls to the body after a row leaves (`refocusAfterRender`).

## Constraints

- **Initial bundle** (warning at 396 kB, about 394.3 kB used): only the route entry for the new settings section enters it (`app.routes.ts`, a `loadComponent` line, under 0.2 kB). The section, `issue-restore.ts` and the header's menu live in lazy chunks (the settings section's own, the issue page's). The PR records `main-*.js` before and after.
- **Component styles under 4 kB**: the section carries its own; the header's "⋯" adds one rule to `issue-header.ts`' styles (the button's push to the line's end), whose size the build checks.
- **`scripts/tokens.test.mjs`**: no new token, no colour literal, no raw length (the row grid uses the scale tokens), no `::ng-deep`.
- **`scripts/ui-boundaries.test.mjs`**: the section and `issue-restore.ts` are feature code under `settings/` and `issues/`; nothing in `ui/` imports them.
- **`issues/write-path.spec.ts`**: no new write; the two reads live in `src/issues`.
- **The access leak table** (`apps/api/test/access-leaks.e2e-spec.ts`) gains the two new routes.
- **Epics**: the confirm's epic sentence reads `issue.type.level === 'epic'` from the issue the page holds.

## Left to the builder

The internal names; the skeleton rows' widths; the menu's offset from the "⋯"; how the deleted read shares `load`'s select (a flag or a second builder over the same select list); the styleguide entries (the list's rows, empty, failed, "Cannot be restored"; the banner with and without Restore; the "⋯" on the key line); the demo seed gaining two deleted issues of Dispatch (DSP-221 by Anna K., DSP-180 by Piotr) as invented data; the i18n ids. Anything this document states exactly is not left.

## Calls made while writing

1. The deleted list lives in project Settings as an Admin-only section, not on the issue list: Settings is where an Admin administers and where the app already keeps removed things with Restore.
2. Delete on the issue page is a "⋯" on the key line holding one item, as the member row's "More for Piotr" holds Remove… alone; it is shown only to those who may delete, so nobody meets an empty menu.
3. The toast's Undo after a delete restores and opens the issue's page again, rather than reloading the list: the person deleted from that page, and Undo puts them back where they were.
4. A restore from a row or the banner has Undo too, which deletes again without a confirm: every delete and every restore in this feature then has the same toast, and the confirm guards only the first, deliberate delete.
5. Who deleted it and when come from the issue's `deleted_by` and `deleted_at`, written with the `deleted` row in one transaction; the channel is not shown.
6. A deleted issue's page shows its header, Details and Description read-only, without Links and Activity, whose routes stay closed for a deleted issue; opening them would mean a second read mode in three more services for a page seen rarely.
7. The new list answers a non-Admin reader with 403, the deleted read with the missing issue's 404: the first concerns a project the caller already sees, the second must not tell an issue apart from a missing one.
8. No index first; one is added in the same delivery if the first page is measured above 20 ms on 5,000 deleted issues.
9. The existing 403 on `DELETE` and `restore` for a non-Admin reader stays, and is said plainly, because it keeps the audit entry of a refused command and tells nothing beyond what the key sequence shows.
10. The delete confirm's body names where the issue can be restored, so the place is found the moment it matters.

## Open questions

Each is built as the default named; the other answer's cost follows.

1. **Where the deleted issues live.** Built: Settings, "Deleted issues", Admins only. Other answer, a "Deleted" view on the issue list for Admins: the filter bar and the Showing line gain a role-dependent mode, the list's store a second source and row; about two days, and the issue list stops being the same for everyone.
2. **Where Delete sits on the issue page.** Built: "More for DSP-221" on the key line, one item. Other answer, a "danger" block at the foot of the Details rail, as Archive in Settings: one block in `details-rail`, hidden on phones inside the closed Details disclosure; about half a day.
3. **The deleted page.** Built: read-only for Admins, with a banner and Restore. Other answer, today's "Issue not found" for everyone and restore only from Settings: drop `GET /issues/:key/deleted` and the page's deleted state; a day less, and a link to a deleted issue leads an Admin nowhere.
4. **An issue whose status or type was retired.** Built: it cannot be restored and says why (today's `restore_retired`). Other answer, restore it into the type's or status's replacement: the restore takes a target type and status (or the first active one of the same level and category), a picker in the row and the banner, and the rule M7 decision 6 left open; about two days.
5. **Finding one deleted issue among many.** Built: newest first and "Show earlier deletions", no search. Other answer, a `text` search as the issue list has: `text` on the list's query, the search field above the card, its empty sentence; about half a day.
6. **Undo after a restore.** Built: it deletes again without a confirm. Other answer, no Undo after a restore (Delete again is in the "⋯"): less code, and the toasts of this feature then differ from one another.
7. **Who sees the section in the nav.** Built: Admins only. Other answer, everyone, read-only (as every other section is today): non-Admins would see titles of deleted issues, which the API refuses them now; the list route and its tests change to allow readers.

## Verification

API, end-to-end against PostgreSQL (`apps/api/test/deleted-issues.e2e-spec.ts` and the leak table):
- The list: only the project's deleted issues, newest first, ties by id, each once across pages; `by` and `at` equal the issue's columns and its `deleted` row's actor; `restorable` false after its type or status is retired; a restored issue leaves it and a second delete brings it back at the top; an archived project's list reads.
- The list's refusals: a hidden project 404 like a missing one; a Member, a Viewer and a token 403; no audit row for either.
- The deleted read: an Admin gets the issue with `deleted`; for a Member, a Viewer and a token, the deleted key, a live key and a never-used key answer the same status and byte-identical body as `GET /issues/<never-used>`; for an Admin, a live key answers that same 404; no audit row. A unit spec of the service pins the order: with the `administer` check failing, a stub database that throws on any query of `issue` is never reached.
- The leak table gains `['GET', '/issues/SEC-1/deleted', '/issues/NOPE-1/deleted', undefined]` and `['GET', '/projects/SEC/deleted-issues', '/projects/NOPE/deleted-issues', undefined]`.
- What a restore brings back: the rank (its neighbours in the order as before the delete); the sprint while open, the backlog after the sprint ended with a carry-over to the next one; both ends' links and their history lines; comments; an epic's children's tags and group, a child moved meanwhile staying put; and an Undo of a move made before the delete answering `changed_meanwhile`.
- `EXPLAIN ANALYZE` of the list's first page on 5,000 deleted issues over three projects, recorded in the PR, with the index decision of "Data".

Web unit specs: the "⋯" shown only to an Admin in a project not archived, its menu's one item, focus back on Escape; the confirm's body with and without the epic sentence; the toast's Undo calling restore and then opening the page, its busy text, and each refusal's sentence; the section's nav entry and command menu entry for Admins only, the non-Admin's line with no request; the list's rows (cells, link name and description, Restore, "Cannot be restored", archived), paging foot, empty, failed; restore from a row (fade, focus to the next Restore, toast with Open and Undo), Undo of it (the row back in place, inert, "just now"), and refusals; the issue page asking the deleted read only after a 404 and only for an Admin, the deleted state's banner with and without Restore, read-only parts, Restore and its Undo.

Browser flows (`e2e/flows/issue-delete.spec.ts` extended, `e2e/flows/deleted-issues.spec.ts` new), at 1440 and at 390 × 844 with touch, light and dark: delete from the "⋯" by keyboard, Cancel focused in the confirm; the toast's Undo restoring and landing on the issue; delete again, open Settings, Deleted issues, restore from the row, Undo, restore again; open the deleted page as an Admin and restore from the banner; as a Member, the deleted key's page equal to a never-used key's; no horizontal scroll at 390; axe on the menu, the confirm, the section and the deleted page in both themes. The existing command menu flow keeps passing with the new confirm body.

Budgets: the initial bundle before and after (one route line); every component style under 4 kB.

The merge bar, fixed now: `pnpm run ci` green on the branch (lint, types, unit, the API end-to-end suite with the grants test, the web build with its budgets, the browser flows, axe); the checks above written and passing; one review by someone who did not build it, who also compares the section, the "⋯", the confirm and the deleted page with the issue list, the comment's "⋯", the member row and the retired fields at 1440 and 390 in both themes, its findings fixed or answered before merge.

## Build order

Two deliveries, each with one review and one CI run.

1. **The API.** The contracts, `GET /projects/:key/deleted-issues`, `GET /issues/:key/deleted`, `load`'s deleted mode, the leak table, the end-to-end specs, the index decision.
2. **The web.** The "⋯" and its menu, the confirm's new body, the delete toast's Undo, Settings, Deleted issues with its rows, paging, restore and Undo, the deleted issue's page, the nav and command menu entries, the styleguide, the flows; then the README's feature list, the design system's tables (the key line's "⋯", the section) and this document's "As built" notes.

## Later

- Restoring into a replacement type or status (open question 4).
- A search on the deleted list (open question 5).
- Links and Activity on a deleted issue's page, read-only.
