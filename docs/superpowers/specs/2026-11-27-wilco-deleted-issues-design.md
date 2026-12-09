# wilco: deleted issues, restored in the app, and a visible Delete

Status: the owner was asked on 2026-11-27 what should follow the planned work and answered "try to implement it as you see fit, according to your recommendation". The recommendation was two pieces that finish what is already built: filters on the backlog (its own design) and this one, restoring a deleted issue in the app with a visible Delete. He will not be asked again before the build, so every open point is decided here with the option that fits the product best, and each is listed under "Open questions" with the default built and what the other answer would cost. No prototype is shown first: the text sketches below and the words are what the build is compared against. The code was read on `docs/next-designs`, cut from `main` with epics deliveries 2 and 3 (the tag everywhere and the grouped backlog) built on it. A builder checked this design against the code on 2026-11-27; the corrections are folded into the text below and listed, with the points not taken and why, under "After the builder's check". The plan is `docs/superpowers/plans/2026-11-27-wilco-deleted-issues.md`.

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

Permanent deletion: the code has none (no route, no command, `issue_event` and the history tables never cascade, and the product's rule is that nothing history points to is hard-deleted), and this design adds none. Deleting or restoring through MCP or a personal token (a token never administers, and the product keeps deletion in the interface; changed by `2026-12-09-wilco-mcp-fields-and-delete-design.md`: an Admin's write token now deletes with `delete_issue`, and restoring stays in the app). Bulk delete or bulk restore. A search or filters on the deleted list (open question 5). Restoring an issue whose status or type was retired meanwhile (M7 decision 6 leaves where it would go undecided; open question 4). A trash that empties itself after a time. Showing deleted issues in the issue list, the backlog, the board, search or the command menu's results.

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
- **Tokens** never administer (`ability.ts`: "a token never administers anything"), so every route here answers a token as a non-Admin. (Changed by `2026-12-09-wilco-mcp-fields-and-delete-design.md`: deleting is now `delete` on the Issue, which a write token keeps; `/api/v1` takes no bearer, so a token deletes only through MCP's `delete_issue`.)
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

H. A Delete button beside the title or the status. Rejected: one stray click from the confirm, and a red control where the page's work happens (see "Anti-goals").

## The design

### Data

One migration, `0015_deleted_issues` (the next free number on this tree, after `0014_epics`), with one statement: `create index issue_deleted_by_project on issue (project_id, deleted_at desc, id desc) where deleted_at is not null`. The list reads `deleted_at` and `deleted_by` from the issue; the read of one deleted issue is `load`'s join with the deleted condition turned round. The list's query is `where project_id = $1 and deleted_at is not null order by deleted_at desc, id desc limit $n + 1`, with the cursor's condition `(deleted_at, id) < ($time, $id)`. Without this index the planner can walk the project's issues through the full `unique (project_id, number)` or `unique (project_id, rank)` indexes (the list indexes `issue_project_list` and `issue_sprint_list` are partial on live rows and never help) and filter out every live one, which is slowest on a project with many live issues and few deleted ones. The index holds deleted rows only, so it costs nothing on the live paths. `issue_deleted (id)` (0004) stays: the project list's activity anti-join uses it. The verification records `EXPLAIN ANALYZE` of the first page and of a later page on a project with 50,000 live issues and 200 deleted ones, both through `issue_deleted_by_project`.

### API

**Contracts** (`packages/contracts/src/issues.ts`):

```ts
// Who deleted an issue and when, from the issue's own columns (deleted issues design).
export const deletionSchema = z.object({ at: z.iso.datetime(), by: personRefSchema });
export type Deletion = z.infer<typeof deletionSchema>;

// One deleted issue as an Admin reads it: the issue as `GET /issues/:key` would answer it, its deletion, and whether a restore can go ahead now (false only when its status or type was retired after the delete: `restore_retired`).
export const deletedIssueSchema = z.extend(issueSchema, { deleted: deletionSchema, restorable: z.boolean() });
export type DeletedIssue = z.infer<typeof deletedIssueSchema>;

// A row of a project's deleted issues. It draws the type glyph as the issue list's row does (an epic's own tag leads a row only in the backlog's One list), so no `epicColor`.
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
| `GET /projects/:key/deleted-issues` (new) | `readableProject`: hidden or missing 404 `project_not_found`, as every project read. Then `administer` on the project from the caller's ability, in memory: without it the same 404 `project_not_found`, not recorded, so both new reads follow one rule, "not an Admin: as if not there" (no read in the app answers 403 to a reader; 403s are for commands and are recorded). Then the page: newest `deleted_at` first, ties by `id` descending, `limit` 1 to 100, default 50. The cursor is `search`'s: `deletedCursor = z.tuple([cursorTime, z.uuid()])` beside `searchCursor` in `issue.service.ts`, the last row's time selected as `utcMicroseconds('issue.deleted_at')` (to the microsecond: a JavaScript `Date` would cut it to milliseconds and skip or repeat rows deleted in the same millisecond), and decoded first, before the project read, as `search` decodes its own, so a cursor that is not ours is the same 400 for every caller whatever the project. `by` joined from `user` (users are disabled, never deleted, so always present). `restorable` is `not (type.retired_at is not null or status.retired_at is not null)`, the restore's own check. An archived project answers the list as any read. |
| `GET /issues/:key/deleted` (new) | One 404 body for every "no": the exact body of `GET /issues/:key`'s `issue_not_found`. In order, each of these answers it: a malformed key; a hidden or missing project; a caller without `administer` on it, checked in memory before any read of `issue`; no issue with that number; an issue that is live (it is read at `GET /issues/:key`). Otherwise 200 `deletedIssueSchema`, with `children: null` even for an epic (its children read as "no epic" while it is deleted, so no share is drawn) and `parent` by the read rule. `load` gains an internal mode that requires `issue.deleted_at is not null` and adds `deleted_at`, `deleted_by` and the deleter's `user` row; `get` is not changed and no other caller passes the mode. No audit entry, as no read writes one. |
| Both new reads | Answer `Cache-Control: no-store`, set before the work so a refusal carries it too, as the comment reads do: a deleted issue's text must not stay in a browser's cache for whoever uses that browser next. |
| `DELETE /issues/:key`, `POST /issues/:key/restore` | Unchanged: rules, refusals, history rows, audit of refusals. The existing 403 to a non-Admin reader on a deleted key stays (see "What the code has today", the small leak): changing it to 404 would drop the audit entry of a denied delete, which the product records for every refused command. |

Why a non-Admin cannot tell a deleted issue from a missing one through the new read: the `administer` check runs on the caller's ability before the service touches `issue`, so for that caller a deleted key, a live key and a key never used run the same code (the project read, the check, the throw) and answer the same status, body and headers. The `x-request-id` header differs per request for everyone, as today.

**MCP.** Unchanged. Nothing over MCP lists or reads deleted issues, deletes or restores: a token never administers, and the product keeps deletion in the interface. `get_issue` keeps answering a deleted key as missing.

Changed by `2026-12-09-wilco-mcp-fields-and-delete-design.md`: `delete_issue` deletes over MCP as the web does, for the project's Admins with a write token; nothing over MCP lists, reads or restores deleted issues.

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

On the key line, at its end (`margin-inline-start: auto`), for a person whose project role is Admin (`project.role === 'Admin'`, which includes organisation Owners and Admins) in a project that is not archived: one ghost icon button drawn exactly as the comment's "⋯" (`appButton="ghost" size="sm"`, the `more` glyph, `margin-block: calc(-1 * var(--space-4))`), so the 28 px button sits inside the key line's 20 px (`--keyline-height`) and the line, the title under it and everything below stand at the same height for an Admin and a Member, and before and after the banner's Restore turns a deleted page into the live one. The same size at every width: 28 px clears the 24 px target size, and the comment's "⋯" already uses it on phones. Unlike the comment's, it is always shown (no hover reveal): it is the page's only way to it by pointer. `--text2`, named "More for DSP-221". Nobody else sees it, so nobody meets an empty menu. It opens the app's menu (`cdkMenu`, `appMenuPanel`, the comment's positions) with one item, written as every "⋯" menu's destructive item is (the comment's Delete…, the member row's Remove…): `<button cdkMenuItem appMenuItem tone="danger">Delete issue…</button>`, text only, no icon. The item runs the same `removeIssue` the command menu runs.

```
Dispatch › Issues › DSP-221
[bug] DSP-221 · in [Driver app works offline]                         ⋯
Route screen forgets the route after a phone call
(In progress ▾)  Send to Code review   Assigned to Piotr
                                                        ┌──────────────────┐
                                                        │ Delete issue…    │   (the danger item's ink)
                                                        └──────────────────┘
```

- Tab order: the epic's link, then "More for DSP-221", then the title. Enter or Space opens the menu with its item focused; Escape closes it and focus returns to the button. At 390 px the button keeps the key line's end; the epic tag shrinks before it (the tag's own `min-inline-size: 0`). Light and dark: the ghost button's tokens.
- The confirm, shared by both entries: heading "Delete DSP-221?"; body "DSP-221 leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues." and, for an epic, a second sentence "Its issues show no epic until it is restored."; action "Delete issue" (danger); Cancel focused; busy "Deleting the issue…". Under 640 the actions stack as every confirm's.
- Deleted: `forgetIssue`, the issue list opens, then the toast "DSP-221 deleted." (done tone) with Undo. Focus is the list page's as after any navigation. Refusals stay as today ("DSP-221 is no longer there.", the save refusal's sentence for a 403 or an archive, "DSP-221 was not deleted. Try again.").
- Focus after the confirm closes without a delete: when it was opened from the "⋯" and the "⋯" is still shown (Cancel, Escape, a 404, a failure), focus goes back to "More for DSP-221", as the comment's Delete… puts it back on its "⋯". When it was opened from the command menu, or the "⋯" is gone (a 403 or an archive read the project again), focus goes to the heading, as today.
- After a 403 or an archive the project is read again (as today), so the "⋯" goes with the command menu's verb.

### The web: Undo after a delete

- The toast "DSP-221 deleted." carries Undo (`ToastAction`). It stays until Dismiss, until another toast replaces it, or until the next navigation: the app's toasts have no timer, and this one is no different. The server has no window either: a restore is accepted whenever the person is still an Admin and the issue is restorable.
- What it calls: `POST /api/v1/issues/DSP-221/restore`, through `api/deleted-issues.ts`, a small root service (`providedIn: 'root'`) in the app services' area that both features use: the issue page (the delete toast's Undo, the banner) and Settings, Deleted issues (a row's Restore and its Undo). It holds the restore and delete calls and the refusal sentences below, and imports only `ApiClient`, `ToastService`, Angular's `Router` and the contracts (`scripts/ui-boundaries.test.mjs`: a feature never imports another feature, and an app service imports only app services; the router is a package). By the time Undo is pressed the issue page and its store are gone, so the action must not depend on them.
- Restored: the issue's page opens (`/issues/DSP-221`), where the person was before the delete, and then the toast "DSP-221 restored." (done tone, no Undo: no Undo of an Undo), but only if the address is still the one the "DSP-221 deleted." toast was shown on (the issue list the delete opened). If the person has gone elsewhere while "Restoring DSP-221…" ran (the navigation cleared the toast), they stay where they chose to be and the toast "DSP-221 restored." comes with the toast's Open link to the issue (`toast.show(text, 'done', ['/issues', key])`, the link a created issue's toast already offers). While the request runs, the toast's text swaps to "Restoring DSP-221…" with no action, so a second press cannot send a second request.
- Refused, the toast is replaced by a failure and the list stays. A 403 and an archive say what every refused change of an issue says on the issue page (`SAVE_MESSAGES`, the delete's own refusals on the same page): the same text, written again in `api/deleted-issues.ts` with the same `$localize` source so the two share one message id (the service area may not import `issues/save-messages.ts`):
  - 403: "You can no longer change issues in this project."
  - 409 `project_archived`: "This project is archived."
  - 409 `restore_retired`: "DSP-221 cannot be restored: its status or type was retired after it was deleted."
  - 404: "DSP-221 is no longer there."
  - Anything else: "DSP-221 was not restored. Try again from Settings, Deleted issues."

### The web: Settings, Deleted issues

A seventh settings section, `projects/:key/settings/deleted`, its own lazy chunk (`settings/deleted-section.ts`), last in the nav after Changes: "Deleted issues". The nav and the command menu's typed settings entries ("Deleted issues in Settings") show it to Admins only; the other sections stay readable by everyone, as today. A non-Admin who opens the address sees the section's heading and one line, "Deleted issues are shown to the project's Admins.", and the page sends no request for them. The aside beside it keeps its heading, "What settings change", and only its sentence changes while this section is the active child route (`settings-page.html` already switches the aside between General and the rest; the page tells the section by its route, `router.url` ending in `/settings/deleted`): "A deleted issue keeps its history, comments and links. Restored, it goes back to its place in your order." Today's sentence, "Every change is kept in Changes.", would be untrue here: a restore is in the issue's history, not in Changes.
- **An Admin who stops being one while the section is open.** The list's read answers 404 `project_not_found` (a later page, a Try again), or a row's Restore answers 403: the section reads the settings store's project again (`SettingsStore.load`, as its other refusals do). The section then shows the non-Admin line, the nav drops the entry, the toast gives the refusal ("You can no longer change issues in this project." for the 403; for the 404 the same sentence, since the project is still read), and focus goes to the section's heading. If the project itself is gone, the settings page's own missing state takes over, as today.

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
│                               Show more                                        │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **The card.** One `ul.wl-list` in one card (`--card`, `--radius-panel`, `--card-shadow`, the lists' look), rows divided by the list's hairlines; no card inside it. Each row is the app's list row (`li.wl-row` with `a[appListRow]` stretched over it, the issue list's hover and ring), cells on one grid so keys and names line up: the type glyph, the key in mono (`app-issue-key`), the title cut with an ellipsis, the deleter's face and name (`app-person-label`), the time (`relativeTime`, `ui/format/relative-time.ts`: "just now", "2 hours ago", "yesterday", then the day as a card's last change says it, "3 Nov"), in a `<time>`, and the row's end.
- **The row's link** opens the deleted issue's page (below); its name is "DSP-221 Route screen forgets the route after a phone call", described by "Deleted by Anna K. 2 hours ago." or, for a day two or more days back, "Deleted by Anna K. on 3 Nov." (the rule of "When, in a sentence" below). The title's full text is in its `title`.
- **When, in a sentence.** Where the time sits alone in a cell it is `relativeTime` as it stands. Inside a sentence (the row's description, the banner) two messages: one for the times `relativeTime` words itself ("just now", "2 minutes ago", "2 hours ago", "yesterday"), "deleted by Anna K. 2 hours ago.", and one for the times it hands to `lastChange` (two or more calendar days back), "deleted by Anna K. on {date}.", with `lastChange`'s day ("3 Nov", with the year past this year). The choice follows `relativeTime`'s own branch (`calendarDays(at, now) >= 2` for a time in the past), never a count of hours, so a cell and a sentence never disagree about the day.
- **The row's end**: Restore, a line button (`appButton`, `size="md"`, as the retired fields' Restore), named "Restore DSP-221", above the stretched link as links' Remove is. In an archived project there is no Restore (the settings page's archived banner already says the project is read-only). A row whose `restorable` is false shows "Cannot be restored" in `--text3` in its place, with the reason in the row's description ("Its status or type was retired after it was deleted.").
- **Paging.** The first 50; then "Show more" in the card's foot, no number, as the issue list's card draws it (`issue-list.ts`: an `appLink` button in the foot), the rows of the next page fading in from their own first one; the last page takes it away and focus goes to the first row that arrived. A later page that fails says so as the issue list and Changes do: the toast "More deleted issues could not be loaded. Try again.", "Show more" kept with the rows above it, and a later page that loads dismisses that toast.
- **Restore from a row.** The button is busy ("Restoring…"); the others stay usable. Restored: once the answer is in, the row is taken out of the list inside `withReorderMotion(change, appRef, reducedMotion(), ['deleted-issues'])` (design system 4.2 "reorder", `ui/atoms/reorder-motion.ts`), with each row binding `view-transition-name: row-<id>` while `reordering()` holds that list, as `backlog-list.ts` binds it. The leaving row's old picture fades out (opacity) while the rows below slide up into its space (transform), in one view transition, so nothing snaps; there is no `animate.leave` on these rows (it would keep the leaving row in the DOM, so the "after" picture would still hold it and the rows would jump when it finally went). Under reduced motion the change is at once. Focus goes to the next row's Restore, else the previous row's, else the section's heading; the toast "DSP-221 restored." (done) with Undo. No Open beside it: no toast offers a link and an action together today, and two buttons beside the sentence would crowd the toast at 390; the restored issue opens from the issue list or the board. Refused, the row stays, the toast says why with the sentences of the delete's Undo above (a `restore_retired` refusal also turns the row's Restore into "Cannot be restored"; a 404 removes the row).
- **The links section, brought in line.** A removed link's row (`links-section.ts`, `animate.leave="wl-fade-out"`) fades and then the rows below snap up. In the same delivery it takes the same treatment (its removal and its Undo's return inside `withReorderMotion` over its list, `animate.leave` dropped), so the app's two "a row leaves" behaviours are one (open question 9).
- **Undo of a row's restore** sends `DELETE /api/v1/issues/DSP-221` with no confirm (it puts back what was there a moment ago); the row shows again at once where it was on screen, put back inside `withReorderMotion` over the same list so the rows below slide down to make room and the row fades in, inert until the answer, then reads "Deleted by" the person who pressed it, "just now". The next read of the list sorts it by its new time, at the top. Refused: the row leaves again and the toast says why ("DSP-221 was not deleted again. Open it to delete it."). No Undo of that Undo.
- **States.** Loading: four skeleton rows in the card, as Changes shows. Failed first page: the framed failure with Try again ("The deleted issues could not be loaded."). Empty: no card, the app's empty state as Fields draws it (`<app-empty-state heading="Nothing has been deleted in Dispatch." lead="Issues an Admin deletes here can be restored from this list.">` with an art icon, `<app-icon art name="archive" [size]="36" />`, the glyph the archived banner already uses for "kept, not gone"; the builder may take another existing glyph if this one reads wrong at 36 px, never a new one). Failed later page: the toast of "Paging", the rows above kept.
- **390 px.** The row becomes two lines: the glyph, the key and the title (cut) on the first; the face, the name and the time on the second in `--text2`; Restore at the row's end, centred on both lines. No horizontal scroll.
The other states, drawn:

```
At 390 px, one row:
┌─────────────────────────────────────┐
│ [bug] DSP-221 Route screen forgets…  │
│       (A) Anna K. · 2 hours ago  [Restore] │
└─────────────────────────────────────┘

Empty (no card; the app's empty state, as Fields):
            [archive glyph, 36 px]
     Nothing has been deleted in Dispatch.
  Issues an Admin deletes here can be restored from this list.

A non-Admin at the address (no card, no request):
Deleted issues
Deleted issues are shown to the project's Admins.

The toasts (the app's one toast, bottom centre, Dismiss last):
[ DSP-221 deleted.                       Undo   Dismiss ]
[ Restoring DSP-221…                             Dismiss ]
[ DSP-221 restored.                      Undo   Dismiss ]   (after a row's restore or the banner's)
[ DSP-221 restored.                              Dismiss ]   (after the delete toast's Undo, on the issue page)
[ DSP-221 restored.                      Open   Dismiss ]   (after the delete toast's Undo, when the person had gone elsewhere)
[ More deleted issues could not be loaded. Try again.   Dismiss ]
```

- **Keyboard.** Tab reaches each row's link and then its Restore, then the foot. Screen readers hear the row's name and description, the toast through the app's live region.

### The web: a deleted issue's page, for Admins

`/issues/DSP-221` for a deleted issue. Today the page asks `GET /issues/DSP-221`, gets 404 and shows "Issue not found" with "Issues in Dispatch" (it reads the project for that link). From now on, when that 404 comes and the project read says the person is an Admin of it, the page asks `GET /issues/DSP-221/deleted` before choosing its state: a 200 draws the deleted state, a 404 draws today's "Issue not found". Non-Admins never send the second request, so their page and their requests are exactly today's.

**The store's state.** `IssueStore`'s states (`'loading' | 'ready' | 'missing' | 'failed'`) gain `'deleted'`, set when the 404 and then the deleted read's 200 come. In it `issue()` holds the deleted issue (with `deleted` and `restorable`), and links, activity and the comment stream stay empty and unread. It is never `'ready'`, so everything keyed on `'ready'` stays off by construction: Recent remembers only on `'ready'` (the effect already says so, and a deleted issue is never put back into Recent just after `forgetIssue` took it out); the command menu's verbs (`issueCommands` returns none unless `'ready'`); the L key (`linkKey`); a comment fragment's landing; `reopenEdit`. Three things that do not check the state today are made to: `canUpdate` (and with it `canMove`, which is the same signal) becomes `state === 'ready' && mayWork(project)`, so an Admin's deleted page draws no picker, no "Send to", no "⋯" and no editor; `issue-page.html`'s `@switch` on the state gains its own `@case ('deleted')`; and the delete's `removeIssue` returns early unless `'ready'`.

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

- The banner is the app's `app-banner` with the `close` icon, above the key line where the archived banner stands, its sentence "DSP-221 was deleted by Anna K. 2 hours ago. Only Admins see this page." (or "… on 3 Nov." by the rule of "When, in a sentence") and its action Restore drawn as the one banner action that runs a command today, Settings' Unarchive: `appButton="ink" size="md"`, busy "Restoring…". A row's Restore in Settings stays a line button, as the retired fields' Restore. In an archived project there is no Restore and the archived banner shows too, above it. When `restorable` is false the sentence gains "It cannot be restored: its status or type was retired after it was deleted." and there is no Restore.
```
When it cannot be restored (no action in the banner):
┌──────────────────────────────────────────────────────────────────────────────┐
│ ✕  DSP-97 was deleted by Anna K. on 3 Nov. Only Admins see this page.        │
│    It cannot be restored: its status or type was retired after it was deleted. │
└──────────────────────────────────────────────────────────────────────────────┘
```

- Under it, the issue's header, Details and Description, all read-only, drawn by the page's existing parts with the person's rights turned off (`canUpdate`, `canMove` false): no "Send to", no "⋯", no copy line, no pickers, no editor. Links and Activity are not shown: their routes answer 404 for a deleted issue, and they come back with it. A deleted epic's page draws no epic section (no share, no "Issues in this epic", no adder): the read answers `children: null`. The epic page (epics delivery 4, `EpicSection`) is not on this tree, so this is a rule for whichever of the two merges second: the `'deleted'` state never mounts `EpicSection`, and that delivery adds one spec case for it (a deleted epic's page, as an Admin, requests no epic chunk and draws no section). The command menu offers no issue verbs on this page.
- Restore: the page opens the issue as a live one (the store's `open` again, so links, Activity and the rights return), focus on the h1, and the toast "DSP-221 restored." with Undo; Undo sends `DELETE` with no confirm, calls `forgetIssue` (the live page just put the issue back into Recent), and the page shows the deleted state again with "DSP-221 deleted." (no Undo). Refused: the banner stays, the toast says why with the sentences above.

### Permissions and visibility

| Action | Who |
|---|---|
| Delete an issue (the "⋯", the command menu) | `administer` on the project: its Admins, organisation Owners and Admins. Never a token. Not in an archived project. Changed by `2026-12-09-wilco-mcp-fields-and-delete-design.md`: now `delete` on the Issue, granted where `administer` is and kept by a write token. |
| See Settings, Deleted issues, and its list | The same. |
| Open a deleted issue's page | The same; everyone else gets today's "Issue not found". |
| Restore (a row, the banner, the toast's Undo) | The same, in a project that is not archived. |

### The web: states, gathered

- Loading: the list's four skeleton rows; the deleted page shows the issue page's skeleton while both reads run, so it never flashes "Issue not found" before the deleted state.
- Empty: the app's empty state, "Nothing has been deleted in Dispatch." with its lead and art icon, no card.
- Error: the list's framed failure with Try again; a later page's failure as a toast with "Show more" kept; a failed deleted read on the issue page draws the page's failed state with Try again, which reads both again.
- Lost Admin role: the Settings section reads the project again and shows the non-Admin line, focus on its heading; the deleted page's Restore answered 403 reads the project again and the banner loses its Restore.
- Refusals: the sentences in "Undo after a delete", used by every restore.
- 390: the two-line rows; the banner's action wraps under its sentence as the banner already does; the "⋯" at the key line's end.
- Dark: the existing tokens; nothing new.
- Reduced motion: a row's leaving and its return happen at once (`withReorderMotion` runs the change without a transition under reduced motion); the toast swaps in place.
- Keyboard and screen readers: above for each part; every toast through the live region; focus never falls to the body after a row leaves (`refocusAfterRender`).

## Constraints

- **Initial bundle** (warning at 396 kB, about 394.3 kB used): only the route entry for the new settings section enters it (`app.routes.ts`, a `loadComponent` line, under 0.2 kB). The section and the header's menu live in lazy chunks (the settings section's own, the issue page's); `api/deleted-issues.ts` is imported only by those two lazy chunks, so the build puts it in a shared lazy chunk, never the main one (the PR shows where it landed); the settings nav's list is in the settings page's chunk and the command menu's settings rows in `shell/command-rows.ts`, inside the menu's lazy chunk (`command-launcher.ts` imports it on first open). The PR records `main-*.js` before and after.
- **Component styles under 4 kB**: the section carries its own; the header's "⋯" adds one rule to `issue-header.ts`' styles (the button's push to the line's end and its negative block margin), whose size the build checks.
- **`scripts/tokens.test.mjs`**: no new token, no colour literal, no raw length (the row grid uses the scale tokens), no `::ng-deep`.
- **`scripts/ui-boundaries.test.mjs`**: the section is feature code under `settings/`, the "⋯", the delete's Undo and the deleted page under `issues/`; the calls and sentences both share are `api/deleted-issues.ts`, an app service that imports only app services (`api/api-client.ts`, `toasts/toast.service.ts`), the router and the contracts. Neither feature imports the other; nothing in `ui/` imports any of them.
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
7. Both new reads answer a non-Admin as if there were nothing: the list as a missing project (404), the deleted read as a missing issue (404). No read in the app answers 403 to a reader, and a 403 on a read would be the first unrecorded one.
8. The partial index `issue_deleted_by_project` ships from the start (`0015_deleted_issues`): it holds deleted rows only, so it is small and costs the live paths nothing, and without it the slow case is a project with many live issues and few deleted ones, which a measure-then-decide branch would only find late.
9. The existing 403 on `DELETE` and `restore` for a non-Admin reader stays, and is said plainly, because it keeps the audit entry of a refused command and tells nothing beyond what the key sequence shows.
10. The delete confirm's body names where the issue can be restored, so the place is found the moment it matters.
11. The calls and sentences of a restore and a delete live in `api/deleted-issues.ts`, the one place both features may import; a 403 and an archive are worded as every refused change of an issue is on the issue page.
12. A deleted issue's page is its own store state, `'deleted'`, never `'ready'`, so every part of the page keyed on `'ready'` stays off without a second check.
13. A row that leaves or returns moves inside one view transition (`withReorderMotion`), never `animate.leave`, and the links section's remove is brought to the same motion in the same delivery.

## Open questions

Each is built as the default named; the other answer's cost follows.

1. **Where the deleted issues live.** Built: Settings, "Deleted issues", Admins only. Other answer, a "Deleted" view on the issue list for Admins: the filter bar and the Showing line gain a role-dependent mode, the list's store a second source and row; about two days, and the issue list stops being the same for everyone.
2. **Where Delete sits on the issue page.** Built: "More for DSP-221" on the key line, one item. Other answer, a "danger" block at the foot of the Details rail, as Archive in Settings: one block in `details-rail`, hidden on phones inside the closed Details disclosure; about half a day.
3. **The deleted page.** Built: read-only for Admins, with a banner and Restore. Other answer, today's "Issue not found" for everyone and restore only from Settings: drop `GET /issues/:key/deleted` and the page's deleted state; a day less, and a link to a deleted issue leads an Admin nowhere.
4. **An issue whose status or type was retired.** Built: it cannot be restored and says why (today's `restore_retired`). Other answer, restore it into the type's or status's replacement: the restore takes a target type and status (or the first active one of the same level and category), a picker in the row and the banner, and the rule M7 decision 6 left open; about two days.
5. **Finding one deleted issue among many.** Built: newest first and "Show more", no search. Other answer, a `text` search as the issue list has: `text` on the list's query, the search field above the card, its empty sentence; about half a day.
6. **Undo after a restore.** Built: it deletes again without a confirm. Other answer, no Undo after a restore (Delete again is in the "⋯"): less code, and the toasts of this feature then differ from one another.
7. **Where the delete toast's Undo lands.** Built: on the restored issue's page, where the person was before the delete. Other answer, stay on the issue list and show the issue there again: the Undo needs the list page's store (a root signal the list listens to, or the list reading its page again after the restore), and the row reappears at its place; about half a day, and the person then opens the issue again by hand.
8. **Who sees the section in the nav.** Built: Admins only. Other answer, everyone, read-only (as every other section is today): non-Admins would see titles of deleted issues, which the API refuses them now; the list route and its tests change to allow readers.
9. **The links section's remove, brought to the same motion.** Built: in delivery 2, a removed link's row leaves inside `withReorderMotion` like a restored row, and its Undo's return the same way, so the app has one "a row leaves" motion. It touches a built and approved feature: `links-section.ts` and its spec, and `e2e/flows/issue-links.spec.ts`'s remove case re-run; about two hours. Other answer, leave the links section as it is (fade, then the rows snap up) and let the two remove-row behaviours differ until a later pass: two hours less now, and a visible inconsistency the owner's hard rule forbids.
10. **The empty state's glyph.** Built: the existing `archive` glyph at 36 px as the art icon. Other answer, a new drawn glyph for "deleted": a new icon path, its styleguide entry and its review; about an hour, and one more glyph in the set for one empty state.
11. **The "⋯" always shown.** Built: always visible on the key line for Admins, where the comment's "⋯" shows only on hover of its row: the key line has no row to hover, and this is the page's only pointer way to Delete, so it must be findable. Other answer, shown on hover or focus within the header, as the comment's: a few lines of styles and one more state for the styleguide, under an hour, and a Delete an Admin must know to look for.

## Verification

API, end-to-end against PostgreSQL (`apps/api/test/deleted-issues.e2e-spec.ts` and the leak table):
- The list: only the project's deleted issues, newest first, ties by id, each once across pages; `by` and `at` equal the issue's columns and its `deleted` row's actor; `restorable` false after its type or status is retired; a restored issue leaves it and a second delete brings it back at the top; an archived project's list reads.
- The list's refusals: a hidden project, and a Member, a Viewer or a token of a project they read, each answer the byte-identical 404 of a missing project; no audit row; `Cache-Control: no-store` on every answer of both reads, refusals included.
- The deleted read: an Admin gets the issue with `deleted`; for a Member, a Viewer and a token, the deleted key, a live key and a never-used key answer the same status and byte-identical body as `GET /issues/<never-used>`; for an Admin, a live key answers that same 404; no audit row. A unit spec of the service pins the order: with the `administer` check failing, a stub database that throws on any query of `issue` is never reached.
- The leak table gains `['GET', '/issues/SEC-1/deleted', '/issues/NOPE-1/deleted', undefined]` and `['GET', '/projects/SEC/deleted-issues', '/projects/NOPE/deleted-issues', undefined]`.
- What a restore brings back: the rank (its neighbours in the order as before the delete); the sprint while open, the backlog after the sprint ended with a carry-over to the next one; both ends' links and their history lines; comments; an epic's children's tags and group, a child moved meanwhile staying put; and an Undo of a move made before the delete answering `changed_meanwhile`.
- The cursor: two issues deleted in the same millisecond but different microseconds (written by the owner role) each come exactly once across pages of `limit=1`; a malformed cursor, a cursor with a millisecond time, and one of the issue list's `[done, rank]` cursors each answer the same 400 for an Admin, a Member and a hidden project's key.
- `EXPLAIN ANALYZE` of the list's first page and of a later page on a project with 50,000 live issues and 200 deleted ones (beside two other projects), both using `issue_deleted_by_project`, with the times, recorded in the PR.

Web unit specs: the "⋯" shown only to an Admin in a project not archived, its menu's one item (`tone="danger"`, no icon), focus back on Escape and on the confirm's Cancel; the confirm's body with and without the epic sentence; the toast's Undo calling restore and then opening the page, its busy text, the person who navigated away kept where they are with Open in the toast, and each refusal's sentence; the section's nav entry and command menu entry for Admins only, the non-Admin's line with no request; the list's rows (cells, link name and description, Restore, "Cannot be restored", archived), "Show more" and its failure toast, the empty state, failed, the lost Admin role; restore from a row (`withReorderMotion` called over the list, focus to the next Restore, toast with Undo), Undo of it (the row back in place, inert, "just now"), and refusals; the issue page asking the deleted read only after a 404 and only for an Admin, the `'deleted'` state (no Recent, no verbs, no L, no landing, `canUpdate` false for an Admin), the banner's two time wordings, with and without Restore, read-only parts, Restore and its Undo with `forgetIssue`.

Browser flows (`e2e/flows/issue-delete.spec.ts` extended, `e2e/flows/deleted-issues.spec.ts` new), at 1440 and at 390 × 844 with touch, light and dark: delete from the "⋯" by keyboard, Cancel focused in the confirm; the toast's Undo restoring and landing on the issue; delete again, open Settings, Deleted issues, restore from the row, Undo, restore again; open the deleted page as an Admin and restore from the banner; as a Member, the deleted key's page equal to a never-used key's; no horizontal scroll at 390; axe on the menu, the confirm, the section and the deleted page in both themes. The existing command menu flow keeps passing with the new confirm body.

Budgets: the initial bundle before and after (one route line); every component style under 4 kB.

The merge bar of each delivery is fixed in the plan, before its review starts: `pnpm run ci` green on the branch (lint, types, unit, the API end-to-end suite with the grants test, the web build with its budgets, the browser flows, axe); the delivery's checks above written and passing; one review by someone who did not build it, who also compares the section, the "⋯", the confirm and the deleted page with the issue list, the comment's "⋯", the member row and the retired fields at 1440 and 390 in both themes, its findings on the bar fixed before merge.

## Build order

Three deliveries, in this order, each with one review and one CI run; the plan holds their tasks, flows, screenshots and merge bars.

1. **The API.** The contracts, `0015_deleted_issues`, `GET /projects/:key/deleted-issues`, `GET /issues/:key/deleted`, `load`'s deleted mode, the leak table, the end-to-end specs, the `EXPLAIN`.
2. **Where deleted issues are seen and restored.** `api/deleted-issues.ts`; Settings, Deleted issues with its rows, paging, restore and Undo, the nav and command menu entries; the deleted issue's page (the `'deleted'` state, the banner, Restore and its Undo); the links section's remove brought to the same motion; the styleguide, the demo seed, the flows. The row's link and the page it opens merge together, so no row ever leads to "Issue not found".
3. **The visible Delete and the delete's Undo.** The "⋯" and its menu, the confirm's new body (which names Settings, Deleted issues, so it merges only once that section exists), its focus, the delete toast's Undo; then the README's feature list, the design system's tables (the key line's "⋯", the section) and this document's "As built" notes.

## Later

- Restoring into a replacement type or status (open question 4).
- A search on the deleted list (open question 5).
- Links and Activity on a deleted issue's page, read-only.

## After the builder's check

A builder read this design against the code on 2026-11-27 and raised eighteen points. Seventeen are taken and folded into the text above; one is not.

Taken: the list's cursor is `search`'s microsecond `[time, id]`, decoded before the project read ("API"); the partial index ships from the start and the `EXPLAIN` is measured on a project with many live issues and few deleted ones ("Data", "Verification"); the shared calls and sentences live in `api/deleted-issues.ts` ("Undo after a delete", "Constraints"); a row leaves and returns inside `withReorderMotion`, without `animate.leave`, and the links section is brought in line (open question 9); the deleted page is the store's own `'deleted'` state; the "⋯" is the comment's ghost `sm` button with its negative margin at every width; the menu item is text only with `tone="danger"`; a later page's failure is a toast; the empty state is `app-empty-state`; a 403 and an archive on a restore say what the delete's refusals say; the banner's Restore is an ink button as Unarchive; the lost Admin role has its answer in both places; focus after Cancel goes back to the "⋯"; the delete toast's Undo does not pull a person off a page they chose; the time inside a sentence has two messages; the deleted state never mounts `EpicSection`, as a rule for whichever lands second; the aside keeps its heading and switches only its sentence.

Not taken: `epicColor` on `deletedIssueItemSchema`. The check said the issue list draws an epic's own tag on its row; it does not. `issue-row.ts` leads with the epic's own tag only when `quietEpics` is set, and only `backlog-list.ts` sets it (the backlog's One list). The issue list, which this list follows, draws the type glyph for an epic, so the deleted list does the same and the field is not needed.

## As built

Built in three deliveries on `feat/deleted-issues` (2026-11-27). The differences from the text above, each with its reason:

**The API (delivery 1).**
- A personal token gets the door's 401 `unauthenticated` on both new reads, not the 404 of "Verification": `/api/v1` takes no bearer token at all, so the answer is identical for every key and project and still tells nothing.
- The comparisons of a non-Admin's answers leave out the `date` header as well as `x-request-id`: `date` changes across a second boundary for everyone.
- A `limit` of 0 or 101 is refused with 400 by the query's validation before the handler runs, so that answer carries no `Cache-Control: no-store`, as the comment reads' validation answers do; it holds no issue data. Every answer of the handlers, refusals included, carries `no-store`.
- `migrate.e2e-spec.ts` pins that the last migration is `0015_deleted_issues` (it holds no migration count).

**Settings, Deleted issues and the deleted page (delivery 2).**
- The empty state is one sentence, "Nothing has been deleted in Dispatch.", as Fields' is, without the lead under it: consistency with the neighbouring section.
- Under 640 px a row is three lines (the glyph, the key and the row's end; the title, up to two lines; the deleter's face and the time), not two: two lines cut titles to about 15 characters, and a first line that also holds the face and the time cuts the time at 390 beside a ten-letter project key or "Cannot be restored" (tried at integration and dropped).
- The deleter is the face alone, as the issue list's face column, not the face and the name: at 1440 the name's fixed column left the title about 26 characters while the name and time cells stood half empty. The name is in the row's description ("Deleted by Anna K. 2 hours ago.").
- The banner's glyph is `archive`, not `close`: `close` reads as a dismiss control, and `archive` is the glyph the section's empty state and the archived banner use for kept, not gone.
- The deleter's, time's and end's columns have fixed widths and the key the issue list's sizer, so a row that leaves moves no other row's cells while the rows slide.
- The banner's Restore is the Unarchive button exactly (its default size), not `size="md"`.
- While a row slides, the card, its foot, the aside, and in the links section the group heads, the picker, the card and Activity take view-transition names, so the card's edge and what is under it move with the rows; a returning row fades in under the rows sliding down from it (`wl-arriving`). These are global rules in `motion.css`.
- The deleted state shares the live page's template (its banner shown, Links, Activity and the epic section hidden, every right off) rather than a separate `@case`, so the two pages cannot drift apart. The store's `'deleted'` state is as written.
- A deleted epic's page mounts no epic section (call 9 was on this tree).
- A link's Undo waits for its row's slide (about 180 ms) before the request goes, so the answer always lands on the returned row.

**The visible Delete and the delete's Undo (delivery 3).**
- The "⋯" is drawn in the text colour, as the comment's "⋯" is, not `--text2`: the design asks for it "exactly as the comment's", and its ink is the comment's. It is the comment's 38 × 28 px ghost `sm` button, held inside the 20 px key line by its negative block margin; the line, the title and the status row stand at the same place for an Admin and a Member at 1440 and 390, light and dark.
- In the command menu a query that is the whole of a typed-only row's phrase ("delete issue") now scores above any label match: "Deleted issues in Settings", which Admins see from this design on, starts the same words and outranked "Delete DSP-221…" at the flat 150 of the command menu design. A phrase's start still scores 150.
- When Undo is pressed, the toast's Undo goes with its action ("Restoring DSP-221…"), so focus goes to the issue list's heading while the restore runs, then to the issue's heading after the issue page opens, as after any navigation. Between the two, while the issue page loads, focus is on the document body for a moment, as after any navigation from a control the old page held; the app's navigation focus then puts it on the h1.
- The page's specs of the "⋯", the confirm and the Undo are in `issue-page-commands.spec.ts`, beside the command menu's Delete cases, which share their fixture.
- While the delete runs the key line's "⋯" is held (`appMenuHeld`, `unavailable`), as a comment's "⋯" is while its delete runs, until the page is left.
- Every modal card (`openDialogCard`) ends a page's view transition still running before it opens: Chrome 158's renderer crashed when the command menu's Delete issue… opened the confirm during a route's transition on a page tall enough to scroll.
