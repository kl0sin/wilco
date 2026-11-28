# wilco: the issue preview

Status: on 2026-11-28 the owner saw round two of the working prototype in `.superpowers/prototypes/issue-preview/` (`index.html` and `notes.md`; round one is `index-v1.html` and `notes-v1.md`; the research behind both is `research.md`) and decided the last open point of its form: "the modal is ok, so: on the board the preview in a modal, on the rest of the views in the details" (the docked side pane). His earlier answers the same morning decided the rest: a plain click opens the preview, each person may set it to open the page; on Ideas the preview is not read-only; on the backlog a drag closes it; the preview edits the issue fully. Three smaller questions he left unanswered; the controller's recommendations stand as the controller's calls and are marked so below, never as his. This document turns those decisions into a build. Where neither he nor the controller decides, the default is built and listed under "Calls made while writing", and, where the other answer would change what gets built, under "Open questions". The code was read on 2026-11-28 in the main checkout on `int/ideas-3` (main with the Ideas list at work, its filters and Briefing) and in `../wilco-ideas-page` on `feat/ideas-page` (the idea's own page, Status updates, Delivered by); both are on `main` before this is built, and every path below is as it stands there. The prototype was driven in Chrome for the measurements quoted here. `.superpowers/` exists only in the main checkout, so its paths are given from there.

## Intent and why

Today a click on an issue anywhere in wilco goes straight to its page. The owner's words when he asked for this: "Today a click on an issue goes straight to that issue. What about some preview of the issue in some form? [A tool he knows] does it two ways: a right sidebar with the details, or sometimes a modal with the details. Let us see how other tools do a preview… the page with the details stays, it is the key view, only the move to it does not happen at once."

The cost of the jump is the place a person was in. On the board, in a long list, in the backlog or on the Ideas list, opening an issue to change its assignee or read its description means leaving the view, finding the way back and finding the row again. A preview lets the person look at an issue, and change it, while the view they came from stays where it was, then go on to the next one with one key. The issue page stays what it is: the key view, the place for long reading, the address to share and the place every link outside a view leads to. The preview is not a second, smaller issue: it is the page's own parts in a frame, so everything the page lets a person do, the preview lets them do, with the page's toasts and Undo.

## Who uses it

- **Developers on the board and the backlog** (Piotr, Jan S., Tom R.): look through a lane or the backlog, read a description, move a card on, take an issue, comment, then the next one.
- **The product owner** (Anna K.): walks the issue list and the backlog to tidy them (type, priority, size, sprint, epic, labels), reads the Ideas list and works an idea from it.
- **The business side** (Olek B., Maja W.): reads the Ideas list, posts a status update or reads one idea without losing the list; a person not on the board only reads.
- **Builders of this design**: the sections from "The design" on are written for them.

## Goals

1. On the board a plain click on a card opens the issue in a modal over the dimmed board, laid out as the issue page's two columns; on the issue list, the backlog and the Ideas list it opens the issue in a side pane docked into the sheet's right edge, the view live beside it.
2. On a reading place (an issue's Linked issues, an epic's issues, the keys in Activity, an idea's Delivered by) a click stays a link to the page; Space or Alt-click opens the side pane there.
3. Each person chooses what a plain click does: "Shows a preview" (the default) or "Opens the page"; Space and Alt-click preview whatever the choice.
4. The preview draws the issue with the issue page's own components, and edits everything the page edits, with the page's toasts, Undo, refusals, drafts and conflict banner. There is no second, hand-drawn issue anywhere.
5. The open issue is in the address (`?peek=DSP-221`), so a reload keeps it, a link can be shared, and Back closes it.
6. J and K walk to the next and the previous issue of the view without closing; on the board ← and → cross the lanes.
7. Enter, a double click, Cmd/Ctrl-click, a middle click and "Open DSP-221" go to the page, as fast as today.
8. Below 900 px there is no preview: a tap goes to the page, as today.
9. Nothing of the preview enters the initial bundle (warning at 396 kB, about 395.8 kB used).

## Non-goals

A preview opened by hovering. A preview inside a preview (an issue followed inside a frame replaces the frame's issue). A preview in the command menu, in a toast's Open, in a crumb, in the epic tag on a key line or in Settings, Deleted issues (each stays a link to the page). A preview pinned open across views. A per-view, per-board or admin-set choice of frame (the frame belongs to the view, the click setting to the person). A third frame (full screen, a narrow sheet beside the lane). Any change to the API or the contracts: the preview reads and writes through the routes the page already uses. Any change to the issue page that a person sees, except the two named in "What changes on the issue page".

## Anti-goals

- A second issue: a "preview" variant of a part, a compact header drawn by hand, a read-only summary card, a preview that leaves out comments or Activity without saying so.
- A pane that pushes the lanes or the rows by animating a width or a height, a frame that slides in from off-screen, a bounce, a zoom from the card.
- A box inside a box: no card around the page's cards in a frame, no ringed key cap inside a ringed button (the owner agreed on 2026-11-28, for the Ideas row, that such a cap loses its ring), no pill inside a pill.
- A heavy outline around a frame, a coloured edge, band, glow, gradient or tinted frame; orange anywhere except where something is about to happen (a field's caret, a drop target), never on the frame, the open row or the walk.
- Focus dropped to the body, a scroll that jumps when a frame opens or closes, a frame that opens with focus behind it.
- A count or total anywhere in the frame ("3 of 12", "latest 3").
- Words that look like a prototype's: a hint bar on the views, "Preview mode", "Peek".

## The owner's decisions

These bind. In his words where they matter, and when he gave them.

1. **A plain click opens the preview** (2026-11-28, morning), and each person may set it to open the page instead (the fairness he chose for a person's default view on Ideas: "an admin does not decide for everyone").
2. **On Ideas the preview is not read-only** (2026-11-28, morning): "why read-only? Then it loses its sense and its function." A person on the Ideas board works in it as on the list and the idea's page; a person not on the board reads.
3. **On the backlog, starting a drag closes the pane** (2026-11-28, morning).
4. **Full editing of the issue in the preview** (2026-11-28, morning): everything the page lets a person do, with the page's own parts, toasts and Undo.
5. **The frames** (2026-11-28, after round two): "the modal is ok, so: on the board the preview in a modal, on the rest of the views in the details." The board opens the modal of the prototype's take 1 (the issue page's two columns in a sheet over the dimmed board); the issue list, the backlog, the reading places and Ideas open the docked side pane. Take 2 of round two (the lit lane with a narrow sheet beside it) is dropped.
6. **Standing rules**: consistency between views is a hard rule; no box inside a box (a pill inside a pill counts); no heavy outlines; a writing field shows focus with its caret alone; orange only for "something is about to happen here"; no totals or counts; no coloured side edge, band, gradient, glow or tinted card; motion only with transform and opacity, never height or layout, subtle, reduced motion respected; nothing snaps, jumps, flickers or loses focus to the body; nothing that looks like a prototype; light and dark; invented data only.

**The cost he accepted.** Two frames, a modal on the board and a pane elsewhere, stand against his own rule of consistency between views, and this design says so. It keeps them one thing: one preview feature, one renderer of the issue's parts shared with the page (never a second hand-drawn issue), the same keys, the same toasts, the same address key, the same drafts. Only the frame differs, and the frame is chosen by the view, never by a person's setting. "Two frames, one preview" under "The design" lists what is the same and what differs, exactly.

**The controller's calls, not the owner's.** He did not answer three smaller questions put to him with round two. The controller's recommendations stand until he says otherwise, and are built as written here:

- (a) While the modal or the pane is open, J and K walk the lane or the list; with nothing open, the board's J stays "Next changed".
- (b) Escape in the description editor keeps the draft, in the preview and on the page alike, and Cancel throws it away. Today the page's Escape cancels; "What changes on the issue page" says exactly what changes and how a person learns the draft is kept.
- (c) Activity in the preview is the latest three entries with a link to the whole on the page.

The owner's three other answers of 2026-11-28 ("ok, let us change it globally"; "no, I would leave it as it is"; "ok") are about the Ideas row (the At risk colour, Briefing's type size, a key cap inside a button), not about this feature; only the third touches it, through the anti-goal above.
## What the code has today

Read on the two trees named in the status; each point decides something below. Paths are under `apps/web/src/app/` unless they start elsewhere.

**The issue page is one container of about 1,430 lines.**

- `issues/issue-page.ts` (`app-issue-page`, the route `issues/:key`'s lazy chunk) is the page: it takes the route's `key` input, provides `IssueStore`, `IssueEditor` and `LinkSearch` for itself (`providers: [IssueStore, IssueEditor, LinkSearch]`), and holds every handler: what a save's outcome says (`settle`), the conflict banner (`conflict` signal, `app-conflict-banner`), where focus goes after an editor closes (`soon`, `refocusAfterRender`, `focusHeading(this.host)`), the toasts and their Undo (`setParent`, `removeLink`, `undoParent`), the composer's and an edit's foot lines, the link picker's state (`linking`, `linkBusy`, `linkNote`), the comment fragment's landing (`land`, `#comment-<uuid>`, `Location.replaceState`), the delete (`removeIssue`, which navigates to the issue list), the deleted page's Restore, Recent (`rememberIssue` in an effect on `'ready'`) and the command menu's verbs (`CommandRegistry.provide(this.commands, …)`).
- `issues/issue-page.html` is the state switch (`loading` with `app-issue-skeleton`, `missing`, `failed`, and the default for `ready` and `deleted`) inside `<app-page width="reading">`, and in the default: `app-page-header` with the crumbs (project, Issues, the epic, the key), the archived banner, the deleted banner, the conflict banner and `app-issue-header`; the move panels (`app-move-panel`, one per `editor.panels()`); `app-details-rail`; and the body: `app-description-card`, the epic's section (`@defer (on immediate)` with a placeholder holding its room), `app-links-section` and `app-activity-section`. On `feat/ideas-page` the same template also draws an idea's crumbs (Ideas › its title), `app-idea-head`, `app-idea-health` and `app-idea-body` from `ideas/idea-sections.ts`, each in its own `@defer`, and hides the developers' parts on an idea (`isIdea()`, `ideaWaiting()` keeping the body and the rail out of sight until the idea's part has read).
- The parts are presentational and send nothing: `issue-header.ts` (key line with the type glyph, the key and "· in" the epic's tag; the title through `issue-title.ts`, an `h1` that becomes a text area for a person who may edit; the status row with `status-control.ts`'s pill and "Move to" menu, "Send to <next status>", "Assigned to"; "More for DSP-221" with Delete issue… for Admins), `move-panel.ts` (Resolution, Note, Move, Cancel), `details-rail.ts` with `details-rail.html` (Status, Assignee, Reporter; Type, Priority, Size, Sprint, Parent, Labels, the project's custom fields through `custom-field-property.ts`; Created), `description-card.ts` (the read view through `markdown-view.ts`, Edit with the E key cap beside it, and `description-field.ts`, which loads `description-editor.ts`, Tiptap, as its own chunk on the first Edit, with `editor-foot.ts`), `links-section.ts` with `link-row.ts` and `link-picker.ts` (search through `link-search.ts`), `activity-section.ts` with `activity-list.ts`, `comment-composer.ts`, `comment-form.ts` and `comment-entry.ts`, and `epic-section.ts` (its own chunk).
- What each part needs from the page: data and rights as inputs (`issue`, `project`, `people`, `canUpdate`, `canMove`, the drafts and busy flags), and outputs for every gesture; the page answers each output through `IssueStore` and `IssueEditor`. Nothing in a part reads the route. What reads the route or the document lives only in `issue-page.ts`: the `key` input, `ActivatedRoute.fragment`, `Location`, `Router` (the delete's navigation, the Undo of a delete), `document:keydown` for L (`linkKey`), `CommandRegistry`, Recent.
- Two parts listen on the whole document: `issue-page.ts` for L (`host: { '(document:keydown)': 'linkKey($event)' }`) and `description-card.ts` for E (`'(document:keydown)': 'shortcut($event)'`). Both gate on `opensOnKey` (`commands/page-keys.ts`), which refuses a key whose target is inside `input, textarea, select, [contenteditable], [aria-haspopup], [role="menu"], [role="listbox"], [role="dialog"], .cdk-overlay-container`, and refuses any key while a CDK dialog is open (`openDialogs === 0`). Two instances of the page's parts on one screen would both answer E and L, and inside a CDK dialog neither answers.
- Fixed element ids in the parts: `id="status-button"` (`status-control.ts`), `id="description-edit"` (`description-card.ts`), `id="details-heading"` (`details-rail.html`). Two instances on one screen would repeat them.
- Width rules: the page's grid steps on `@container sheet (width < 960px)` (`issue-page.ts`: Details goes under the header at its own 380); the `sheet` container is the app's sheet (`app.ts`, `container: sheet / inline-size`). Every part steps to its narrow look on the window, `@media (width < 640px)`: `issue-header.ts`, `issue-title.ts` (title 44/46 to the section size 28/32), `details-rail.ts`, `description-card.ts`, `activity-section.ts`, `links-section.ts`, `move-panel.ts`, `ui/layout/page.ts`. Below 900 px the sheet is the window's width, so on the page the two rules agree; in a 420 px pane on a 1440 window the 640 rule never fires.
- `ideas/idea-page-state.ts` (`feat/ideas-page`) is a root singleton (`providedIn: 'root'`) holding one idea's read; two idea pages on one screen would read each other's.

**The store and the editor.**

- `issues/issue.store.ts` `load(key, quiet)`: reads `GET /issues/:key`, then in parallel the project, the first page of Activity under the person's filter, the project's people and the issue's links; the projects list when a link reaches another project; then `state` is `'ready'`, and for a person who may work it reads the sprints and the epic choices afterwards. Until all of that is in, the page shows `loading` (its skeleton fades in only after `--delay-busy`, 300 ms; the issue then fades in only if the skeleton was seen, `waitSeen`, `waited`). A 404 reads the project to find whether the person is its Admin and then the deleted read (`readDeleted`), else `missing`. Saves are queued (`queue`), answered for the issue shown only (`run`, `generation`), and a `version_conflict` or `transition_not_allowed` reads the issue again (`RELOAD_ON`).
- `issues/issue-editor.ts`: the drafts and the in-flight guards. Drafts are kept in the tab's session storage per person and issue (`session/drafts.ts`: `wilco.draft:<person>:<key>` for the description as `{ markdown, baseline, version }`, `<key>#comment` for the composer with its comment id, `<key>#comment-edit` for one edit). A description draft left on an issue reopens the editor when the page next opens it (`reopenDraft`, "Restored what you were writing.", said once). Escape in the description editor today is Cancel: `description-card.ts` sends `closeEditor` on `escaped`, the page calls `editor.closeDescription()`, which drops the kept draft. The comment composer's and an edit's Escape are Cancel too (`comment-form.ts`: "Escape cancels"; `closeComposer()` drops the draft unless the role was lost).
- Conflicts (`settle` in the page): a refused save for `conflict` shows the banner above the header, "This issue changed while you were editing. Your change was not saved." (`issues/save-messages.ts`), counted so a second one is said again; the issue has been read again; a description save refused for `conflict` re-bases its draft on what is there now and keeps it (`saveDescription`), so the next Save is the person's choice and saves over. A refusal for the role or an archive closes the editors whose controls are gone and reads the project again. Other refusals are toasts (`SAVE_MESSAGES`: "This move is no longer possible. The issue was updated.", "You can no longer change issues in this project.", "This project is archived.", "Your change was not saved. Try again.").
- A reader: `canUpdate` is `state === 'ready' && mayWork(project)` (`session/project-role.ts`), so a Viewer and a person in an archived project see values as text, no pickers, no Edit, no "Send to", and the composer row's read-only line; a deleted issue's page (Admins only) is the same page read-only under its banner; anyone else gets "Issue not found" with "There is no issue with this key, or you cannot see it.", for a missing and a hidden key alike. A private project's issue is hidden from a non-member exactly as a missing one.
- There are no live updates. Only the board reads again by itself (`board-page.ts`, on `visibilitychange` when the tab comes back, and after its own moves); a change made by someone else is met by the page as a refused save (409) or on the next read.

**How each view opens an issue today.** Every opener is a real link to `/issues/:key` (`routerLink`), so Cmd/Ctrl-click, a middle click and "open in a new tab" already work. Angular's `RouterLink` (22.3) navigates on a plain primary click whatever an earlier listener did (its `onClick` checks only the button, the modifiers and `target`, never `defaultPrevented`), and leaves a modified click to the browser:

- The board's card: `issues/board-card.html`, the title `a.title` with `appListRow` stretched over the card, `[draggable]="false"` so the browser does not drag the link; its done panel's rows: `issues/board-done-panel.ts`.
- The issue list's row and the backlog's rows: `issues/issue-row.ts`, `a.link` with `appListRow`, used by `issue-list.ts`, `backlog-list.ts` and the epic section's rows.
- The links' rows: `issues/link-row.ts`; a key in Activity: `issues/activity-list.html` (`a.key-link`); the epic tag and crumb: `issue-header.ts`, `issue-page.html`; a blocker in the card's chip: `blocked-chip.ts`.
- The command menu: `shell/command-rows.ts` runs `{ kind: 'navigate', url: '/issues/<key>' }` for a found issue and a typed key.
- Ideas: every opener on the list and in Briefing calls `openIdea(key, from)` in `ideas/idea-open.ts`, the hook the Ideas plan left for this feature: it notes the row and the scroll (`IdeasStore.leaveFrom`) and navigates to `/issues/<key>`; a row's title is an `<a>` with the idea's address. The rows own their keyboard (`ideas/idea-groups.ts`, captured: ↑ ↓ between rows to the same control, ← → within the row, Alt+↑ ↓ to reorder, Enter on the title opens, U opens the composer); `ideas-page.ts` takes C for the adder.
- Toasts with "Open" (a created issue, a restored one) navigate through the toast's link.

**Chunks and the budget.** Every view is a lazy route chunk (`app.routes.ts`: `projects/:key`, `/backlog`, `/board`, `issues/:key`, `ideas`); the shell (`app.ts`, `shell/`), the session, the toasts and the command registry are in `main`. The initial bundle warns at 396 kB and stands at about 395.8 kB; `scripts/initial-bundle.mjs` and its test fail the build when a marked chunk (the editor, the command menu, the links section, the epic section, the Ideas page, the idea's sections) lands in `main`. The editor, the command menu (`shell/command-launcher.ts`: `import('./command-menu')`) and the New issue dialog (`issues/new-issue.ts`: `import('./new-issue-dialog')`) load on first use.

**Dialogs and focus.** `ui/molecules/confirm-dialog.ts` has `openDialog` (CDK `Dialog.open`, ending a running view transition first) and `openDialogCard` (role `dialog`, `aria-modal`, labelled by the card's heading, `autoFocus: '[data-autofocus]'`, `restoreFocus` to the opener or a given element, backdrop `wl-veil`, Escape and the backdrop close unless `disableClose`). Its users: the confirm dialog, `issues/new-issue-dialog.ts`, `issues/sprint-dialog.ts`, `shell/command-menu.ts`, `settings/remove-dialog.ts`, `issues/board-handle.ts`, `board-page.ts` and `backlog-page.ts`. CDK's `closeOnNavigation` defaults to true: a dialog is disposed when the browser goes back or forward. `ui/molecules/dialog.css` styles the veil (`--veil`, its fade on `--dur-base`). `ui/atoms/refocus.ts` (`refocusAfterRender`) and `ui/atoms/retry.ts` (`focusHeading`) keep focus off the body.

**Keys.** Single-letter shortcuts are registered by the part that owns them, on the document, through `opensOnKey`: C (`new-issue.ts`; `ideas-page.ts` for the adder), E (`description-card.ts`), L (`issue-page.ts`). The board's `(keydown)` on its host (`board-page.ts`) takes J inside a column or the done panel for "Next changed" (`jPressed`, `board-since.ts` draws the line and its key cap) and Alt+arrows to move a card; the backlog's rows take Alt+↑ ↓ (`backlog-list.ts`); Ideas' rows take the arrows (above). The issue list and the board have no walking keys. Mod+K opens the command menu (`shell/sidebar.ts`).

**The address and Back.** Filters live in the query (`issues/filters.ts`, `filterParams`). The issue list and the backlog read their filters with `toSignal(route.queryParamMap)` and re-read the list only when the filters change (`equal: filtersKey`), but the issue list also checks that the address is canonical and rewrites it otherwise (`issue-list-page.ts`, `canonical(params, filters)` compares every query key with the filters' pairs), and the backlog writes its address whole (`backlog-page.ts`); either would drop an unknown key such as `peek`. The board merges its query (`queryParamsHandling: 'merge'`). A change of the query alone skips the page's view transition (`shell/view-transition.ts`) and does not move focus (`app.ts` focuses the heading only when the path changes), and every `NavigationEnd`, a query-only one included, dismisses the toast (`toasts/toast.service.ts`), as it does when a person leaves the page. There is no router scroll restoration; Ideas restores its own (`leaveFrom`, `IdeasStore.back`).

**Drag and drop.** One hand-written pointer drag for the board and the backlog (`issues/pointer-drag.ts`, `board-drag.ts`): a card or a row is picked up anywhere after 5 px of mouse travel (a touch after a hold), a press with less travel is a click, and the click a drag's release makes opens nothing. `DragHooks.enabled()` gates a pick-up (a person who may move or plan, from 900 px, no move panel open); `DragHooks.lifted(card)` is told at pick-up (`board-page.ts` `lifted`, the backlog's equivalent). The board holds its reloads while a drag runs.

**Breakpoints.** 900 px: the sidebar folds into the slim top line (`shell/sidebar.css`), the board shows one column at a time (`board-page.ts`, `SPLIT = '(width < 900px)'`), the backlog's two panes stack and its drag is off. 640 px: every part's narrow look. These are the only two.

**Toasts.** `toasts/toast.service.ts`: one at a time, a new one replaces the last, no timer, Dismiss always; a toast takes an Open link or an action (Undo); every completed navigation clears it. On the issue page an ordinary change shows no toast: a title, a description, a Details value or a status saved through the pill or the move panel says nothing unless refused (`settle` toasts refusals only), and Send to is said politely (`announcePolitely`, "Moved DSP-221 to Review."). The page's toasts with Undo are the parent change (`setParent`, `undoParent`), a removed link (`removeLink`, `undoRemove`), the delete and the restore; the first two run their Undo through the page's own store. Undo after every move is the board's and the backlog's drag (the undo design, `2026-11-26-wilco-undo-every-move-design.md`), not the page's.

**The prototype, as measured in Chrome at a window 900 px tall.** The prototype's document scrolled, so a 15 px scroll bar stood at the window's right and the sheet was 1169 px wide at 1440 (1184 without it). The board's modal (take 1): left and width centred in the sheet with 24 px each side, `width = min(1160, sheet − 48)`; top 12 px under the lane heads; bottom 16 px above the window's edge. With the sidebar open: at 1440, 272/206, 1121 × 678, two columns (title 44, Details 380 at x 985); at 1280, 272/206, 961 × 678, two columns; at 1100, 272/206, 781 × 678, one column (Details under the header at 380), title 44; at 1000, 272/242 (the since-line wraps, the lane heads sit 36 px lower), 681 × 642, one column, title 28. The pane: 420 px, flush with the sheet's top, right and bottom, its outer corners the sheet's 16 px radius, a hairline on its left, no shadow, title 28; on Ideas at 1440, 509 px (it covers the state zone); on Ideas at 1000 no pane (the zone's rule fails and a click goes to the idea's page).

## Approaches considered

**The forms** (`research.md` looked at fourteen tools; round one built the pane and showed stills of the others; round two built the board's modal in two takes).

A. **A side pane docked into the sheet's right edge** (chosen for every view but the board). The list or the backlog stays in view and walkable, the row keeps its place, and the pane is the page's one-column step at the page's sizes. It covers what lies under it (a list's right columns, the backlog's sprints, an issue page's Details) and gives the issue about 420 px.

B. **A centred modal over a dimmed view** (chosen for the board). The issue at reading size, the page's two columns at 1440, the board's lane heads readable above it; the board behind it cannot be used, so a status change is seen in the modal's own status pill and said, not seen on the board. Round one dropped it for the lists because it hides the list that the person wanted to keep in view; on the board a pane would hide the right lanes instead, so the owner chose the modal there.

C. **A quick look on Space** (a light read-only popover that follows the selection). Dropped as a form: Space would mean a popover in one view and a pane in another, and read-only breaks his decision 4. Its role is kept: Space and Alt-click open the same frame wherever a click is set to open the page.

D. **Take 2: the card's lane stays lit, the issue grows from the card into a 460 px sheet beside it.** Rebuilt in round two on a reviewer's lines and recommended by its builder: the board never moved and a status change was seen. It gave the issue 460 px, moved its sheet when the card changed lanes (and stepped to the lane's other side, absent for about 260 ms), was not possible below a window of about 1100 px (so a second look of one view between 900 and 1100), could stand over the sidebar, and left a live lane outside a dialog for assistive technology. The owner dropped it ("the modal is ok").

E. **A full-screen pane at 390 px.** Dropped in round one: a full-screen reduced copy of the page is the page. Below 900 px a tap goes to the page.

F. **No preview** (today, and the counter-example of tools that keep one place per thing). Not what the owner asked ("only the move to it does not happen at once").

**How the frames draw the issue.**

G. **The page's own container, split so a frame can hold it** (chosen). The page's editing container (the store, the editor, the link search, every handler, the parts in their order) becomes one component that the route's page and the frames both host; the route keeps only what belongs to an address. One renderer by construction: a change to any part changes the page and both frames.

H. **Each frame composes the parts itself.** The parts are presentational, but the 1,000 lines that answer them (settle, toasts, Undo, focus, conflict, links) would be written a second time. Rejected: a second issue in all but looks, and the two would drift.

I. **The route itself in a named outlet** (`/board(peek:issues/DSP-221)`). One component without a split, but an auxiliary outlet puts the page's route-bound behaviour (crumbs, fragment landing, Recent, the delete's navigation, the command verbs, `app-page`) into the frame, and its address is not one a person shares. Rejected.

**How a frame is reached without growing `main`.**

J. **Each view defers the frame in its own template** (chosen): `@defer (when peek(); prefetch on idle)` around one `app-issue-preview`, so the frame and the page's container land in a lazy chunk shared with the issue page's route, asked for once the view is idle. Nothing in the shell knows the preview.

K. **One frame host in the shell.** One place, but the host, its trigger and its address reading would sit in `main`. Rejected for the budget.

**Where the click setting lives.**

L. **In the frame's head and the command menu, kept per person in the browser** (chosen; open question 1). Both are lazy, so the setting costs `main` nothing; it is found where it matters, on the frame a click just opened.

M. **In the account menu under Theme.** Where a person looks for a setting, but the account menu is in `main`: a two-way control and its words cost about 0.4 kB, past the warning.

N. **Kept on the server per account.** Follows a person across browsers; a table, a route, a contract and their tests (about a day) for one value. Not now (open question 1).
## The design

### Two frames, one preview

| | The board's modal | The pane (issue list, backlog, reading places, Ideas) |
|---|---|---|
| What draws the issue | `app-issue-work`, the page's own container (below) | the same |
| Parts, order, words, toasts, Undo, refusals, conflict banner | the page's | the page's |
| Width rules | the page's: two columns from 960 px of frame, the narrow look under 640 | the same rules; at 420 px the narrow look, one column |
| Address | `?peek=DSP-221` on the board's address | `?peek=DSP-221` on the view's address |
| Keys | J K walk, ← → lanes, E, L, Enter, Escape's ladder | J K walk, E, L, Enter, Escape's ladder |
| Drafts | the page's, per issue and field | the same |
| Head | walk hint, Open DSP-221 ↵, More for the preview, Close | the same (no "lanes") |
| Focus | taken and kept inside (a modal dialog) | left on the row; Tab goes from the row into the pane and on to the next row |
| The view behind | dimmed, not usable; a status change is seen in the modal's status pill and said, as on the page | live; the row is patched in place |
| Opening | from a plain click (or Space, Alt-click) | the same |

What differs from the page, said plainly: a frame has no crumbs (its head has Open and Close instead), its title is a level-2 heading (the view's `h1` stays the page's one `h1`), its body pads 24/28/40 (modal) or 20/20/32 (pane) where the page pads 16/28/64, Activity shows its newest three entries with a link to the rest, and the page's Recent, command verbs and comment links are the page's alone.

### Which views open which frame

- **The board** (cards in the lanes, rows of the done panel): the modal.
- **The issue list, the backlog** (every row, in the backlog, a sprint or an epic group): the pane.
- **The Ideas list and Briefing** (a row's title, a Briefing title, the adder's "Just put in" link): the pane, when the state zone gives it a width from 420 to 760 px; otherwise the idea's page.
- **Reading places**: an issue page's Linked issues rows, an epic's issues, the keys in Activity, an idea's Delivered by rows: the pane over the page, on Space or Alt-click only.
- **Everything else stays a link to the page**: the command menu, a toast's Open, a crumb, the epic tag on a key line, a blocker in a card's chip, Settings' Deleted issues.

### What each gesture does

| Gesture | A board card | A row of the issue list, the backlog, Ideas | A reading place |
|---|---|---|---|
| Plain click, setting "Shows a preview" (the default) | the modal | the pane | the page |
| Plain click, setting "Opens the page" | the page | the page | the page |
| Double click | the page | the page | the page |
| Enter on the focused link | the page | the page | the page |
| Space on the focused link | the modal; Space again on the open card closes it | the pane; Space again on the open row closes it | the pane |
| Alt-click | the modal | the pane | the pane |
| Cmd/Ctrl-click, middle click, Shift-click | the browser's own: the page in a new tab or window | the same | the same |
| A tap, or any gesture below 900 px | the page | the page | the page |

- A plain click is a primary-button `click` with no modifier and `event.detail ≥ 1`; Enter on a link fires a `click` with `detail === 0`, which is left to the link, so Enter always reaches the page. Because `RouterLink` navigates on a plain click whatever happened before, each view takes the click in the capture phase on its own root (as `pointer-drag.ts` takes the click a drag's release makes) and, only when it opens a frame, calls `preventDefault()` and `stopPropagation()` there, so the link never sees it; a modified or middle click is never touched. Alt-click is taken the same way, which also stops a browser's own Alt-click download.
- A double click: within 500 ms of the click that opened a frame, a second press goes to the page wherever it lands (on the row, or on a control of the frame that has just appeared), replacing the frame's step in the history, so Back returns to the view without the frame. A second click later than that on the open row keeps the frame open.
- A press that travels 5 px or more on the board or the backlog is a drag (`pointer-drag.ts`) and opens nothing: the click its release makes is already swallowed.
- While a frame is open, a click, Space or Alt-click on another row or card of the view shows that issue in the same frame (a walk).
- A card's and a row's own controls keep their own behaviour (the epic shortcut, the blocked chip, the backlog's Move to button, an Ideas row's owner, fields, health and Update).

### The click setting

- Two values: "Shows a preview" (the default) and "Opens the page". Kept per person in the browser, as the theme is: `localStorage['wilco.click:<person id>'] = 'page'`, absent for the default, read and written by `session/click-choice.ts` (a root signal, every access in try/catch, following the `storage` event so another tab follows). It is imported only by lazy code (the openers, the frame's head, the command menu's rows), never by the shell.
- Where it is set: in every frame's head, "More for the preview" (a ghost icon button, the `more` glyph, as the comment's "⋯") opens the app's menu panel with the heading "A click on an issue" and a radio group of the two values (`cdkMenuItemRadio`, as the account menu's Theme), and under it, on the panel outside the menu role, the note "Space and Alt-click always preview."; and in the command menu, by typing (never in the empty list), the one row whose value is not in force: "A click on an issue opens its page" or "A click on an issue shows a preview" (synonyms: click, preview, page, open).
- A change shows the toast "A click on an issue now opens its page. Space or Alt-click still shows the preview." or "A click on an issue now shows a preview.", done tone, with Undo. A change made from a frame's menu leaves the frame open.

### The address

- The key is `peek`, its value the issue's key as the app writes it (`?peek=DSP-221`), on the view's own route and beside its filters.
- **Opening** pushes one history entry (`router.navigate([], { queryParams: { peek }, queryParamsHandling: 'merge', state: { peekDepth: 1 } })`). **A walk** (J, K, ← →, another row clicked or Spaced while open) replaces it and keeps the depth. **An issue followed inside a frame** (a linked issue, an epic tag, an epic's row, a key in Activity, clicked plainly) pushes one more, depth + 1.
- **Closing** (Escape, Close, a click on the scrim, a drag on the backlog, the window narrowing under 900 px) steps back over every step this visit pushed (`Location.historyGo(-depth)`), so Back after a close leaves the view as it would have before; when the frame was opened by a reload or a pasted address (no depth in `history.state`), closing replaces the address without `peek`.
- **Back** steps back one: from a followed issue to the one before it in the same frame, from the first to the view without a frame. Forward opens it again.
- **To the page** ("Open DSP-221", Enter on the frame, a double click): the frame's current step is replaced by `/issues/DSP-221`. Back from the page shows the step before it: the view without a frame, or the issue followed before.
- **A reload, a pasted or shared address**: the view loads, then the frame opens on the key, without its opening motion; focus goes to the modal, or for the pane to the issue's row when the view shows it, else to the pane's heading.
- **An issue not in the view** (another project, another sprint, filtered away): it opens; J and K do nothing and the walk hint is not drawn.
- **A key the person cannot see, a key never used, a deleted issue for anyone but its project's Admins**: the frame opens on the page's missing state; for an Admin, a deleted issue's read-only state with its banner and Restore, as the page.
- **What each view's address code does with it**: `issue-list-page.ts`'s canonical check ignores `peek`, and its filter writes, the backlog's whole-address write and every Ideas write carry it, so a filter change keeps the frame open on its issue; the board already merges. No view reads its list again when only `peek` changes (each compares its filters, not the query).
- **Toasts belong to the issue they were shown for.** Opening, a walk, a followed issue and a close are navigations, and the toast service clears the toast on each, as it does when a person leaves the page; `toast.service.ts` does not change. A frame's toast with Undo (a parent change, a removed link, an idea's attach or update) runs its Undo through the frame's store, which after a walk holds another issue, so it must not outlive the issue. A delete from a frame shows its toast after the frame has closed (below), as the page shows it after leaving.

### One renderer: the page's container in three holders

- **`issues/issue-work.ts`** (`app-issue-work`), moved out of `issue-page.ts` without changing what it draws: the providers (`IssueStore`, `IssueEditor`, `LinkSearch`), the state switch (loading with its skeleton, missing, failed, ready, deleted), the banners, the header, the move panels, Details, the body, and every handler (`settle`, the conflict banner, focus after each editor, toasts and Undo, links, comments, the delete). Inputs: `key` (required), `holder: 'page' | 'pane' | 'modal'`, `seed: IssueSeed | null`, `land: string | null` (a comment to land on). A content slot for the crumbs. Outputs: `changed(Issue)` after every save that worked, every Undo and every read again (the view patches its row from it); `follow(key)` for an issue followed inside a frame; `gone(key)` after its own delete; `shown(Issue)` when ready (the page's Recent). It exposes its command verbs as a signal.
- **`issues/issue-page.ts`** stays the route's page and keeps only what belongs to an address: `<app-page width="reading">`, the crumbs it projects, the fragment it passes as `land` and the `Location.replaceState` of a comment's link, Recent (on `shown`), the command verbs it provides to `CommandRegistry`, and after `gone` the navigation to the issue list and the toast with Undo, as today. A link followed inside the page is a router link, as today.
- **`issues/issue-preview.ts`** (`app-issue-preview`, host class `wl-issue-preview`, the chunk's marker): inputs `key`, `frame: 'modal' | 'pane'`, `seed`, `walk` (the view's order, below), `origin` (the element focus goes back to); outputs `changed`, `closed`. It holds the head (`issues/preview-head.ts`, presentational, in the styleguide), the modal (CDK `Dialog` with a template) or the docked pane, `app-issue-work` with `holder` set, the history steps, the cache, the grip and the Escape ladder's last step. A plain click on a link to an issue inside it (`a[href^="/issues/"]`, no modifier) is taken as `follow`.
- **The seed** (`IssueSeed`): the key, the title, the status, the type, the assignee and the epic as the opener's row carries them, with the view's project (its statuses, its workflow and the person's role in it). `IssueStore.load(key, { seed })` draws the header from it at once, the key line, the title and the whole status row (the pill, Send to from the project's workflow, Assigned to), in the shape it will have for this person, its controls held with the app's `unavailable` look until `ready`. Details is not seeded: its rows depend on the project's fields and the person's rights, and in one column it stands above the description, so a rail that grew on arrival would move everything under it; it waits with the body.
- **The cache**: per `app-issue-preview`, the last six issues read (the issue, its links, Activity's first page) for 60 seconds, so a walk back paints at once; a fresh read always follows and replaces what the cache drew; a change made before it lands waits in the store's queue for it, then goes with the fresh version. After a walk rests for 150 ms the next issue in the walk's direction is read into the cache.
- **Ids per instance**: `app-issue-work` provides a prefix (a counter), and the parts' fixed ids take it (`status-button`, `description-edit`, `details-heading`, and the ids their `aria-labelledby` name), so a pane over an issue page repeats none; the page's own lookups use host-scoped selectors.
- **Keys per holder**: `opensOnKey(event, openDialogs, letter, holder)` gains the holder of the part asking. The key belongs to the nearest holder of the event's target: a frame (`[data-key-holder]`, on the modal's dialog element and on the pane) or, outside every frame, the page. A part answers only when its holder is that one; the modal's own dialog is not counted in `openDialogs`, and neither its `role="dialog"` nor the `.cdk-overlay-container` around it is a refusal for its own parts (any other dialog, menu or overlay still refuses, as today). So E with focus in a frame edits the frame's description, E with focus on an issue page under a pane edits the page's, and E on a list row edits nothing.
- **Width by container**: the frame's surface (the modal's box, the pane), which never scrolls, declares `container: sheet / inline-size`, and its body scrolls inside it, so a scroll bar never tips the step; and the parts' `@media (width < 640px)` rules (`issue-header.ts`, `issue-title.ts`, `details-rail.ts`, `description-card.ts`, `activity-section.ts`, `links-section.ts`, `move-panel.ts`) become `@container sheet (width < 640px)`. On the page the nearest `sheet` is the app's sheet, as wide as the window below 900 px, so the page draws exactly as before at every width. In a frame the nearest `sheet` is the frame's surface, its width including the body's padding as the app's sheet includes the page's: two columns from 960 px, the narrow look under 640. `ui/layout/page.ts` keeps its media rule: a frame is not an `app-page`.
- **Ideas**: `ideas/idea-page-state.ts` keeps its reads keyed by the idea's key, so the idea's page and a pane over it never read each other's. The feature door `issues/issue-page.ts → ideas/idea-sections.ts` moves with the template to `issues/issue-work.ts → ideas/idea-sections.ts`.
- **What a frame leaves out**: crumbs, Recent (opening the page remembers the issue; previewing does not), the command menu's verbs (Mod+K over a frame offers the view's own), a comment fragment's landing.

### The modal on the board

```
┌ Board ───────────────────────────────────────────────────────── New issue C ┐
│ (find)   Your last visit was yesterday. Marked cards changed…  Next changed J │   all of it under the veil
│ To do          In progress        Review          Ready for QA              │   lane heads readable
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ J K walk  ← → lanes                     (Open DSP-221) ↵   ⋯   ×         │ │   head, 52 px, hairline under
│ │──────────────────────────────────────────────────────────────────────────│ │
│ │ [bug] DSP-221 · in [Driver app works offline…]        ┌ Details ───────┐ │ │
│ │ Retry queue stalls after 200 photos                   │ Status …       │ │ │
│ │ (In progress ▾)  (Send to Review)  Assigned to Tom R. │ Assignee …     │ │ │
│ │ ┌ Description ──────────────────────── Edit E ┐       └────────────────┘ │ │
│ │ │ After about 200 queued photos…               │                          │ │
│ │ └──────────────────────────────────────────────┘                          │ │
│ │ Linked issues …   Activity …                                (own scroll)  │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **The frame**: `openDialog` (`ui/molecules/confirm-dialog.ts`) with the preview's template: `role: 'dialog'`, `ariaModal: true`, `ariaLabelledBy` the frame's title, `ariaDescribedBy` the walk hint, `autoFocus` the dialog element itself (`tabindex="-1"`, so J, K, E and L work at once), `restoreFocus: false` (the preview puts focus back itself, below), `hasBackdrop: true`, `backdropClass: 'wl-veil'`, `disableClose: true` (the preview's Escape ladder and scrim rule), `closeOnNavigation: false` (Back between followed issues must not dispose it; the preview closes it from the address), `panelClass: 'wl-issue-modal'`, the global position strategy with the box below, the block scroll strategy (the document does not scroll behind it).
- **Its box, measured on the app's sheet** (`main`'s box) and the board's lane heads: `width = min(1160, sheet width − 48)`; `left = sheet left + (sheet width − width) / 2`; `top = clamp(16, lane heads' bottom + 12, 30 % of the window's height)`; `height = window height − top − 16`. Placed again on resize in the next frame, never animated. The rule is what is built and tested, against the sheet as measured; the widths below follow from it, at a window 900 px tall with the sidebar open, with the document's scroll bar taking 15 px (as in the prototype) and without one:

| Window | Sheet | Box (left, top, width × height) | Inside |
|---|---|---|---|
| 1440 | 1169 (1184) | 272, 206, 1121 (1136) × 678 | two columns: the page's step, title 44, Details 380 beside, 32 apart |
| 1280 | 1009 (1024) | 272, 206, 961 (976) × 678 | two columns (≥ 960) |
| 1100 | 829 (844) | 272, 206, 781 (796) × 678 | one column: Details under the header at its 380; title 44 |
| 1000 | 729 (744) | 272, 242, 681 (696) × 642 | one column; title 44 (≥ 640); the since-line wraps, so the lane heads and the box stand 36 px lower |

- **What of the board stays readable**: the page header (the title, the sprint line, the since-line, Find, New issue), the lane heads above the box and the strip's edges beside it, all under the veil and none of it usable.
- **The scrim** is the app's veil (`--veil`, `wl-veil`), no blur. A click on it (pressed and released on it, under 5 px of travel) closes the modal; a press that travels does nothing. With an editor open, the click closes too, and the draft is kept (it is kept as it is typed).
- **The surface** is the sheet's `--canvas` with the sheet's 16 px radius and the dialog card's lifted shadow, no outline heavier than the dialog card's hairline.
- **The head** (outside the body's scroll, 52 px, a hairline under it): at its start the walk hint, `J` `K` walk, `←` `→` lanes, in `--text3` with the app's key caps, left out on devices without hover; at its end "Open DSP-221" (a line button, `size="sm"`, the key in mono) with the ↵ key cap beside it, outside the button, as Edit stands with E; "More for the preview"; Close (a ghost icon button, the `close` glyph, named "Close the preview", `aria-keyshortcuts="Escape"`).
- **The body** scrolls on its own (`overflow: auto`, `overscroll-behavior: contain`), padding 24/28/40, the `sheet` container; the issue's parts in the page's order.
- **Opening**: the veil fades in (opacity, `--dur-base`, `--curve-out`); the box fades in rising by `--shift-md` (opacity and `translateY`, `--dur-base`, `--curve-out`). **Closing**: the box fades out sinking by `--shift-md`, the veil fades out (`--dur-fast`, `--curve-in`), then both go. A walk swaps the issue at once, with no motion.
- **Escape**: the ladder of "Keyboard" (a menu, then a field, then the modal). **Close** and the scrim close at once from any step, keeping drafts.
- **Drag**: while the modal is open no press reaches a card (the backdrop takes it), and nothing that starts on the scrim becomes a drag. A drag starts only on the board, once the modal has closed.
- **Focus**: trapped inside (CDK's focus trap). Tab order: the head (Open, More for the preview, Close), then the issue in the page's order. On close focus goes to the origin card's link; when that card is no longer on the board (moved out of the sprint, deleted, filtered away), to the card that took its place in its lane, else that lane's heading, else the board's heading (`refocusAfterRender`), never the body. The card is brought into view in the strip as it becomes the open one, so it is in view when focus returns.
- **The board's own keys** do not run while the modal is open (focus is in the overlay); J with nothing open is "Next changed", as today.

### The pane

```
┌ Issues ─────────────────────────────────────────┬──────────────────────────────┐
│ Showing all open issues, newest change first.   │ J K walk   (Open DSP-221) ↵ ⋯ × │
│ ◷ ⊘ DSP-214  Driver app drops the rou…  Piotr  M │──────────────────────────────│
│ ◷ ⊘ DSP-221  Retry queue stalls aft…    Tom R. S │ [bug] DSP-221 · in [Driver…] │   (the open row in the
│ ◷ ☑ DSP-251  Depot handover checklist…  Piotr  L │ Retry queue stalls           │    list's hover fill)
│ …                                               │ after 200 photos             │
│                                                 │ (In progress ▾) (Send to…)   │
│                                                 │ Assigned to Tom R.           │
│                                                 │ ┌ Details ─────────────────┐ │
│                                                 │ …                            │
└─────────────────────────────────────────────────┴──────────────────────────────┘
```

- **Docked into the sheet**: `position: fixed`, flush with the sheet's right edge, its top at the sheet's top or the window's (whichever is lower), its bottom at the sheet's bottom or the window's (whichever is higher); the sheet's 16 px radius on its outer corners only where they meet the sheet's corners; a 1 px hairline on its left (`--hairline`, inset), no shadow; the surface `--canvas`. The page's cards sit in it as on the page: no box inside a box.
- **Width**: 420 px by default. A grip on its left edge (10 px wide, its 4 × 36 px handle shown on hover and keyboard focus), `role="separator"`, `aria-orientation="vertical"`, named "Width of the preview", `aria-valuemin` 400, `aria-valuemax` 760, `aria-valuenow` the width; dragged, or ← → by 16 px, Home and End; never wider than the sheet less 300 px, never narrower than 400; remembered per person in the browser (`wilco.preview-width:<person id>`). On Ideas the width is fitted and there is no grip.
- **The head and the body** as the modal's, without "← → lanes": the body pads 20/20/32; at 420 px the narrow look (title 28, the cards' tight padding), one column, Details under the header.
- **Opening**: it fades in from `--shift-md` to the right (opacity and `translateX`, `--dur-base`, `--curve-out`); **closing**: the reverse (`--dur-fast`, `--curve-in`). A walk swaps at once.
- **Non-modal**: `<section role="region">` named "Preview of DSP-221". Opening by a click or Space leaves focus on the row's link, so J, Space and the view keep working; the open row is drawn in the list's hover fill (`--surface-hover`) while open and carries `aria-current="true"`; no ring, no orange. Tab from the origin row goes into the pane (its first control); Tab past the pane's last control goes to the row after the origin; Shift+Tab from the pane's first control goes back to the origin row. Escape in the pane or on the view's rows runs the ladder; closing puts focus on the origin row.
- **Said on opening** (politely): "Preview of DSP-221, Retry queue stalls after 200 photos. Tab moves into it, Escape closes it."; on a walk, "Preview of DSP-224, Keep the map tiles for the whole route."

**On the issue list.** While the pane is open the list's card reserves the pane's width, so the rows end at its edge and nothing runs under it (one line each, no change in height); the reserve is set in the frame the pane first draws, not animated, under the pane as it fades in. What a narrower card drops is decided by the list's own container rules (`issue-list.css`, `@container issue-list`), as for a narrow window; nothing new.

**On the backlog.** The pane lies over the sprints column; the backlog's list keeps its width. Starting a drag (`DragHooks.lifted`) closes the pane at once, with no fade, and its steps leave the address (the close rule); the drag goes on as today and puts focus where it puts it today. A row of a sprint opens the pane as a backlog row does.

**On the Ideas list.** `openIdea(key, from, how)` (`ideas/idea-open.ts`) gains the gesture (`click`, `space`, `alt`, `enter`) and decides: Enter, the setting "Opens the page", or no fitting width go to the idea's page as today (noting the row and the scroll); otherwise the pane opens through the Ideas page's `@defer`. The width fits the state zone: its left edge in the middle of the gutter before the zone (32 px before it at 1440, where the gutter is 64; between 900 and about 1240 px the row's gutter and zone are shares of the row, so the edge follows the gutter as drawn), its right edge the sheet's, measured at opening and on resize; under 420 or over 760 px the idea's page opens instead. The pane draws the idea's page's parts as the idea's page draws them for this person: on the board everything editable (the header's Post an update, Details by role, Why it matters, Status updates, Delivered by with its picker, comments), each change answered as the idea's page answers it, with its toasts and Undo; not on the board, the page's reader line and no controls. The head's button reads "Open the idea". The rows keep their own keys (arrows, U, Enter); Space on a title opens the pane; J and K walk while it is open. A change made in the pane patches the row's title, owner and fields at once; its state zone, under the pane, is read again when the pane closes.

**On a reading place.** On an issue page (and an idea's page) a plain click on a Linked issues row, an epic's row, a key in Activity or a Delivered by row goes to that issue's page as today; Space or Alt-click opens the pane over the page's right side (over Details from 960 px). The page's own issue is never previewed (it is plain text in its links, "this issue"). With focus on the page, E and L act on the page; with focus in the pane, on the pane.

### Walking

J and K walk while a frame is open, with focus in the frame or on the view's rows and cards, never in a field, an editor, a menu or a list box (the controller's call a). The arrow keys keep their own meaning (↑ ↓ scroll the frame's body; an Ideas row's arrows move between rows), except ← and → in the modal, which cross the lanes while focus is not in a field, an editor, a menu or a list box.

| View | The order while a frame is open | At the edge | When the open issue changes place |
|---|---|---|---|
| Board | down (J) and up (K) the card's lane as the board stands now; → and ← to the card at the same place in the next lane with cards, or its last card; the done panel counts as the last lane when it is shown | stays, and says "DSP-221 is the last card in In progress." / "… the first card in In progress."; "No lane further right." / "No lane further left." | a status change moves the card on the board behind the veil (the board's own patch); the walk goes on from its new place; a card that leaves the board (another sprint, the backlog, deleted) keeps its place in the walk, so J and K go on from its neighbours |
| Issue list | the rows as drawn when the frame opened, frozen; a row whose change no longer matches the filters stays until close | at the last loaded row with "Show more" under the list, J loads the next page and goes on; at the very last, "DSP-290 is the last issue here."; K at the first, "DSP-214 is the first issue here." | patched in place; on close, when anything changed, the list reads again and the rows move to their places inside `withReorderMotion`, focus staying on the origin row |
| Backlog | the rows of the list the issue is in (the backlog, or one sprint), as drawn, across its epic groups, folded groups skipped | "DSP-288 is the last issue in the backlog." / "… in Sprint 15.", and the same for the first | as the issue list |
| Ideas | the rows as drawn, across groups, folded groups skipped; in Briefing its titles in reading order | "That is the last idea here." / "That is the first idea here." | as the issue list; the state zones are read again on close |
| Reading place | the list the issue was opened from (Linked issues in their groups' order, an epic's issues, Delivered by); a key in Activity does not walk (no hint) | as the issue list's sentences | the page's own list as the page patches it |

A walk replaces the address (above), keeps the frame's scroll at the top of the new issue, keeps focus where it was (the modal, the pane's control, or the row, which moves to the new row when focus was on a row), and says the preview's sentence.

### Full editing in a frame

Everything the page lets this person do, with the page's components, toasts and Undo, because the frame holds the page's own container.

| Part | In a frame | Drawn |
|---|---|---|
| Header: the key line, the title (a click opens its field: Enter saves, leaving saves, Escape leaves it as it was), the status pill with Move to, Send to, Assigned to, More for DSP-221 with Delete issue… | as the page; a status change is said politely, as Send to is on the page | from the seed at once, live with the issue's read |
| The move panel (a status with resolutions; an idea's done note) | as the page, under the status row | with the issue |
| Details: Status, Assignee, Reporter, Type, Priority, Size, Sprint, Parent (with the epic search), Labels (the comma field), the project's fields, Created | as the page: beside the header in two columns, else under it at 380 | with the issue; sprints and epic choices after `ready`, as the page reads them |
| Description: the read view, Edit or E, the editor with its toolbar (sticky as the text scrolls), Save or Ctrl/⌘+Enter, Cancel | as the page | read view with the issue; the editor's chunk on the first Edit (the same chunk as the page's) |
| An epic's section | as the page | its own chunk, when the issue is an epic |
| Linked issues: Link an issue or L, the relation and the finder, Remove on each row, Undo | as the page; a row clicked plainly is followed in the frame | with the issue; the finder's search on demand |
| Activity: the composer (Write a comment, drafts), Edit and Delete… on one's comments | the composer and the newest three entries (below) | the first page with the issue's read |
| An idea's sections | as the idea's page | the idea's chunk, on an idea |

- **A delete from a frame**: the page's confirm opens over the frame (a dialog over the modal, or over the pane); deleted, the frame closes, the view drops the card or the row, and once the close's navigation has ended the toast "DSP-221 deleted." offers Undo, which restores it through `api/deleted-issues.ts` (`undoDelete` gains a callback the frame passes: the view reads again and the frame opens on the restored issue) instead of opening its page.
- **A change patches the view**: every `changed` updates the card or row from the issue as the store holds it (title, status, type, assignee, priority, size, labels, epic, sprint); the board moves a card whose status changed into its lane and takes off one whose sprint left the board.

### Drafts

- One draft per issue and field, in the tab's session storage under the page's own keys (`session/drafts.ts`), so a draft written in a frame is the page's and the other way round: a description draft left in the pane reopens the editor on the page with "Restored what you were writing.", and a page's draft reopens the editor when a frame next shows that issue, the same sentence, said once, focus left where it was.
- The comment composer's draft and an edit's draft are the page's in the same way.
- The title and the labels keep no draft: leaving the title saves it, as on the page; Escape leaves either as it was.
- Escape in the description editor, the composer or an edit closes it and keeps the draft; Cancel throws it away (the controller's call b, extended to comments by call 5). What a person sees is in "What changes on the issue page".
- Closing a frame from any step (Close, the scrim, a drag, Back) keeps every draft as it was typed; nothing asks.

### Someone else's change, and an issue deleted or moved away

- There are no live updates. A frame shows the issue as it was read when it opened or was walked to (or as the cache drew it, until the fresh read lands a moment later).
- A save that meets someone else's change gets the page's answer, in the frame: the banner above the header, "This issue changed while you were editing. Your change was not saved.", the issue read again and drawn, a description draft kept and re-based on what is there now (Save again saves over it), the editor left open. What the page keeps after its banner, the frame keeps, because it runs the page's code; the notes' unchecked point ("I did not check in `issue.store` whether the page does the same") is settled by this: it is the same code.
- The board reads again when the tab comes back (`visibilitychange`): a card may change lane or leave the board under the open modal; the modal keeps its issue; the walk goes on from where the card stands, or stood.
- An issue deleted meanwhile: a save answers 404 `issue_not_found`, which the store reads as not saved, so the frame says what the page says, "Your change was not saved. Try again.", and puts back the issue as last confirmed, keeping its drafts; a walk away and back shows the missing state.

### Permissions

Exactly as the page draws them, by the same `canUpdate` (`state === 'ready' && mayWork(project)`): a Viewer and a person in an archived project see values as text, no pickers, no Edit, no Send to, the composer's read-only line, and the archived banner; a person not on the Ideas board gets the idea's reader form; a private project's issue, for a person without a binding, is the missing state, indistinguishable from a key never used; a deleted issue, for its project's Admins, the read-only deleted state with its banner and Restore. The frame's head is the same for everyone.

### Activity in a frame

- The section as the page draws it (its heading, the filter Everything, Comments, Changes, its card), with the composer row first (or the read-only line), then the newest three entries under the person's filter, newest first.
- In the card's foot, in place of "Show earlier …", when the stream holds more: "Earlier entries are on DSP-221's page." (an `appLink` to `/issues/DSP-221`; a plain click goes to the page by the "To the page" rule, a modified click opens a tab). No number anywhere.
- A comment posted in the frame comes first; the fourth entry leaves the frame's view. A filter switched in the frame is the person's filter, as on the page.
- No API change: the frame reads the same first page the page reads and draws three.

### Below 900 px

- No frame: every opener is a link and goes to the page, as today; Space and Alt-click add nothing.
- A `?peek` address opened below 900 px (a link sent to a phone): the view replaces its address without `peek`, then the issue's page opens, so the link still leads to the issue and Back returns to the view.
- A frame open when the window narrows under 900 px closes by the close rule, focus on the origin row; widening again opens nothing.

### States

- **Loading, the first 300 ms** (`--delay-busy`): the head (walk hint, Open, More, Close), and in the body the issue's header from the seed (the key line, the title, the status row), its controls held; Details and the rest of the body empty. No skeleton, nothing that later moves: the header stands where it will stand.
- **Loading past 300 ms**: the page's skeleton blocks fade in where Details, the description, links and Activity go (`app-issue-skeleton`'s body part, its delayed fade); when the issue lands, the body fades in only if the skeleton was seen (the page's `waited` rule), else it appears at once.
- **From the cache**: everything at once; the fresh read replaces it without motion.
- **Not found, no access**: the page's missing state in the body, "Issue not found" and "There is no issue with this key, or you cannot see it.", without its link (Close is the way out); the head without Open.
- **Failed** (offline, a server error): the page's failed state, "The issue could not be loaded." with Try again (focused when focus was in the frame); the head keeps Open and Close.
- **Offline while editing**: the store's refusal, "Your change was not saved. Try again.", as on the page.
- **Deleted, for an Admin**: the page's deleted state.

### Keyboard

| Key | Where | What it does |
|---|---|---|
| Click, Space, Alt-click, Enter, a double click, modified clicks | on a row, a card, a reading place | "What each gesture does" |
| J / K | a frame open; focus in it or on the view's rows and cards, not in a field, an editor, a menu or a list box | the next / previous issue ("Walking") |
| ← / → | the modal, focus not in a field, an editor, a menu or a list box | the card at the same place in the previous / next lane |
| ↑ ↓, Page Up/Down, Space on no control | in a frame | scroll the frame's body (the browser's own) |
| Enter | on the modal or the pane's own element, or on Open | the page |
| E | focus in a frame, not in a field | opens the description editor (for a person who may edit) |
| L | focus in a frame, not in a field | opens the link picker (for a person who may link) |
| Ctrl/⌘+Enter | in the description editor, the composer, an edit | saves, as on the page |
| Escape | anywhere in a frame or on the view's rows | one step of the ladder: (1) an open menu, select, list box or the link popover closes; (2) an open field closes: the title leaves as it was, the labels field cancels, the description editor, the composer and an edit close keeping the draft, the move panel cancels, the link picker closes; (3) the frame closes, focus on the origin |
| Tab / Shift+Tab | the modal | trapped inside |
| Tab / Shift+Tab | the pane | from the origin row into the pane, from the pane's end to the next row, from its start back to the origin row |
| ← / →, Home, End | the pane's grip | width by 16 px, to 400, to the largest |
| J | the board with nothing open | Next changed (unchanged) |
| Mod+K | anywhere | the command menu, over a frame, offering the view's commands |

### Every sentence a person reads (for i18n)

New, each one `$localize`d:

- The head: "Open {key}" (the button; its name), "Open the idea", "Close the preview", "More for the preview", "walk", "lanes" (beside the key caps J K and ← →).
- The setting: "A click on an issue" (the group's heading), "Shows a preview", "Opens the page", "Space and Alt-click always preview."; the command menu's rows "A click on an issue opens its page" and "A click on an issue shows a preview"; the toasts "A click on an issue now opens its page. Space or Alt-click still shows the preview." and "A click on an issue now shows a preview." with the existing "Undo".
- Names: the pane's region "Preview of {key}" ("Preview of the idea" on Ideas); the grip "Width of the preview".
- Said politely: "Preview of {key}, {title}. Tab moves into it, Escape closes it." (the pane's opening); "Preview of {key}, {title}." (a walk, a followed issue); "J and K walk, Escape closes it." (the modal's description); at the edges: "{key} is the last card in {status}.", "{key} is the first card in {status}.", "No lane further right.", "No lane further left.", "{key} is the last issue here.", "{key} is the first issue here.", "{key} is the last issue in the backlog.", "{key} is the first issue in the backlog.", "{key} is the last issue in {sprint}.", "{key} is the first issue in {sprint}.", "That is the last idea here.", "That is the first idea here."
- Activity's foot: "Earlier entries are on {key}'s page."
- Drafts: "Draft kept" (the line beside Edit, and beside Write a comment), said "The draft is kept. Edit brings it back." and "The draft is kept. Write a comment brings it back."
- A delete from a frame: the existing "{key} deleted." with "Undo".

Reused as they are, never reworded: every sentence of the page (the conflict banner, `SAVE_MESSAGES`, the parts' words, "Restored what you were writing.", "Issue not found", "There is no issue with this key, or you cannot see it.", "The issue could not be loaded.", "Try again", the comment sentences, the link sentences, the confirm's words), and every toast of a change, which comes from the page's own code.

### Motion

| What | How | Time, curve |
|---|---|---|
| The modal opens | the veil's opacity 0 → 1; the box's opacity 0 → 1 and `translateY(--shift-md)` → 0 | `--dur-base`, `--curve-out` |
| The modal closes | the box's opacity → 0 and `translateY(--shift-md)`; the veil → 0 | `--dur-fast`, `--curve-in` |
| The pane opens | opacity 0 → 1 and `translateX(--shift-md)` → 0 | `--dur-base`, `--curve-out` |
| The pane closes | the reverse | `--dur-fast`, `--curve-in` |
| A walk, a followed issue, Back inside a frame | none: the issue swaps at once | |
| The body after a wait the skeleton showed | the page's fade-in (opacity) | `--dur-slow`, `--curve-out` |
| The list's rows after a close that changed them | `withReorderMotion` (the app's reorder: transform and opacity in a view transition) | the reorder's |
| A card moving lane behind the veil | the board's own patch | the board's |
| The grip | none | |
| Opening by a reload or a pasted address | none | |

Under reduced motion every row is immediate (the tokens go to 0.01 ms and `--shift-md` to 0). Nothing animates a width, a height or a position; the list's reserve and the pane's width change at once.

### What changes on the issue page, and what must not

**What a person sees change on the page**, and nothing else:

1. **Escape keeps the draft** (the controller's call b, and call 5 for comments). Today Escape in the description editor, the composer and a comment's edit is Cancel and throws the draft away. From now on Escape closes the editor and keeps the draft; Cancel throws it away, as before. The person learns it in three ways: beside Edit (or beside Write a comment) the card's head shows "Draft kept", in `--text2` with the restored line's clock glyph, for as long as the draft is kept (until it is saved, cancelled or opened again); it is said once, politely, "The draft is kept. Edit brings it back." (or "… Write a comment brings it back."); and Edit (or E, or Write a comment) brings the draft back with "Restored what you were writing.", as a reload does today. When the page next opens that issue, the kept draft reopens its editor, as today. The doc comments of `description-card.ts`, `comment-form.ts` and `comment-composer.ts` ("Escape cancels") change with it.
2. **Space and Alt-click on a reading place open the pane** over the page. A plain click is unchanged.

**What changes underneath without a visible difference**: the split into `issue-page.ts` and `issue-work.ts`; ids per instance; the parts' 640 rule as a container rule; E and L answered by their holder; `IdeaPageState` keyed by idea; the feature door's file.

**What must not change**: everything else, measured before and after the split at 1440, 1000 and 390 px in both themes: the layout and every box, the crumbs, the state switch and its words, the skeleton's timing and the arrival fade, the title, status, Details, description, links, epic section, idea sections and Activity with their focus after every editor, Recent, a comment's link and its landing, the command menu's verbs, the keys, every toast and Undo, the delete and its Undo, the deleted page.
## Constraints

- **The initial bundle** (warning at 396 kB, about 395.8 kB used): the preview adds nothing to `main`. Each opener reaches the frame without importing it eagerly: the board, the issue list, the backlog and the issue page (all in `issues/`, lazy route chunks) hold `@defer (when peek(); prefetch on idle) { <app-issue-preview … /> }` in their own templates; the Ideas page (`ideas/ideas-page.ts`, its own route chunk) holds the same through the feature door below; `openIdea` only decides and writes the address. `app-issue-work` is imported by the issue page's route and by `issue-preview.ts`, so the build puts it in a lazy chunk the two share. `session/click-choice.ts` is imported only by lazy code. `scripts/initial-bundle.mjs` gains the marker `wl-issue-preview` (the preview's host class) and fails when it is in `main`. Each delivery's PR records `main-*.js` and the view chunks before and after; `main` must not grow, and the budget is not raised.
- **Component styles under 4 kB each** (error): `issue-preview.ts` (both frames, the grip), `preview-head.ts`, and `issue-work.ts`, which takes the page's grid styles from `issue-page.ts` (so `issue-page.ts` shrinks by as much).
- **`scripts/tokens.test.mjs`**: no new colour token; the lengths (the head's 52, the pane's 420, 400, 760 and 300, the modal's 1160, 48, 12 and 16, the grip's 10, 4 and 36, the 32 of the Ideas fit) are component tokens on their hosts built from scale tokens; no colour literal, no `::ng-deep`.
- **`scripts/ui-boundaries.test.mjs`**: the feature doors this needs, each one file to one file: `ideas/ideas-page.ts → issues/issue-preview.ts` (new: the Ideas page defers the frame), `issues/issue-work.ts → ideas/idea-sections.ts` (moved from `issues/issue-page.ts` with the template); the doors of Delivered by stay. `session/click-choice.ts` is an app service and imports nothing of a feature; the shell's `command-rows.ts` may import it (a service). `issues/preview-head.ts` joins `STYLEGUIDE_SHOWS`. The test's own cases gain the new door and a refused neighbour (another `ideas/` file importing `issues/issue-preview.ts`).
- **No height, width or layout animation** anywhere in this feature; motion is transform and opacity on the motion tokens, and none under reduced motion.
- **The tests' ways**: web unit specs beside each part, with the faked clock wherever time matters (the 500 ms double click, the 150 ms prefetch, the 300 ms busy delay, the 60 s cache); browser flows wait for the server's answer (`waitForResponse`) or for what the page draws, never for a fixed time; motion is checked by pausing the animations and stepping their time (as the prototype's `shoot.mjs` does: frozen at 25 % and 60 %, opacity and transform read), and under reduced motion by the context's `reducedMotion: 'reduce'`; 390 px with touch for the tap. The flaky-flow list is unchanged.
- **No API, contract or database change**; `issues/write-path.spec.ts` sees no new write; the access-leak table is unchanged.

## Left to the builder

The internal names of signals, functions and private helpers (the files and components this document names are fixed); the cache's structure within its stated rule; which existing shadow token gives the modal the dialog card's lift; the styleguide's samples beyond those named under "Verification"; the order of the PR's commits; the i18n ids; the exact CSS that keeps the pane's corners on the sheet's radius. Anything this document states exactly is not left.

## Calls made while writing

Defaults taken where neither the owner nor the controller decides, each with its reason:

1. **One renderer is the page's own container, split out** (`issue-work.ts`), not a frame that composes the parts: the 1,000 lines that answer the parts (toasts, Undo, focus, the conflict banner, links, comments) are the page's behaviour, and a second copy would be the second issue the owner's consistency rule forbids.
2. **Each view defers the frame in its own template**, prefetched on idle, with one feature door from the Ideas page: it is the only way that adds nothing to `main` and still paints the head on the first click.
3. **The frames show the page's toasts and nothing more, and a walk or a close ends them as leaving the page does**: the prototype showed a toast with Undo after every change ("Moved DSP-251 to Done.", "Assigned DSP-214 to Maja W."), which the page does not (it says a status change politely and toasts refusals); his decision 4 is the page's own parts, toasts and Undo, and a toast kept through a walk would run its Undo through a store that by then holds another issue. Keeping it would also have been the one change to `main`.
4. **J and K are the walk keys; ↑ and ↓ scroll the frame** (← → still cross the lanes in the modal). The prototype also walked with ↑ ↓; its own notes name the weak point ("a person reading a long description with ↓ will leave the issue instead"), and Ideas' rows already own the arrows (open question 3).
5. **Escape keeps the draft in the comment composer and a comment's edit too**, not only in the description: the controller's reason for call b is "one rule for every place a person writes", and the composer and the edit are the description's editor in another look (open question 2).
6. **The click setting is kept per person in the browser and set in the frame's head and the command menu**, not in the account menu: the account menu is in `main`, which has about 0.2 kB left (open question 1).
7. **The frames step on the page's own rules by container, measured on the frame's whole body**: the modal at a 1000 px window is 681 px wide, so it takes the wide step (title 44) where the prototype's still showed 28; the page at a 681 px window shows 44 too, and the rule is the page's.
8. **Below 900 px a `?peek` address opens the issue's page with the view under it in the history**, where the prototype opened the view without the pane: a link someone sent should lead to the issue, on a phone too.
9. **Activity in a frame is the composer and the newest three entries under the person's filter, with "Earlier entries are on DSP-221's page."** (the controller's call c, worded without a number, as the no-counts rule asks; the same first page the page reads, so no API change).
10. **A plain click on an issue link inside a frame follows it in the frame** (one more step in the address), a modified click opens a tab: inside a preview, staying in the preview is the point, and the prototype did the same.
11. **Space on the open row or card closes its frame**, so Space is a toggle where it opened it.
12. **A frame's title is a level-2 heading**: the view's `h1` stays the one `h1` of the document.
13. **On Ideas the head says "Open the idea"** (no key: the Ideas list speaks in words, its design keeps keys in Details), **and J and K walk there with the walk hint shown**, where the prototype drew no hint on Ideas: the same keys in every pane.
14. **The head paints from the opener's row, a per-frame cache of six reads for 60 seconds paints a walk back at once, and the next issue is read ahead after a walk rests**: a click must paint the head at once, and a change made before the fresh read waits in the store's queue, so the cache never writes over anything.
15. **`IdeaPageState` is keyed by the idea**, the smallest change that lets the idea's page and a pane over it live together.
16. **Closing steps back over the steps the frame pushed; going to the page replaces the frame's current step**: Back after a close leaves the view as it would have, and Back from the page returns to the view (the prototype's rule for a double click, kept for every way to the page).
17. **Closing never asks**: every draft is already kept as it is typed, so nothing is lost and a question would stand between the person and the view.
18. **The issue list reserves the pane's width while it is open, at once, and sorts again on close inside the reorder motion**: the prototype's answer to rows running under the pane, which its review checked; the re-sort waits for the close so the walk's order holds.
19. **A frame provides no command-menu verbs, and previewing does not touch Recent**: `CommandRegistry` holds one provider and changing it to a stack would grow `main`; walking twenty issues should not push the person's recent issues out.
20. **A delete in a frame closes it, and its Undo opens the frame again on the restored issue** (a callback to `undoDelete`), rather than opening the issue's page as the page's Undo does: the person was in the view.
21. **The modal is the app's CDK dialog with the preview's template**, focus returned by the preview's own rule (the card, its successor, the lane's heading, the board's heading), because CDK's `restoreFocus` cannot know that the card moved lane or left the board.
22. **On the board → and ← go to the card at the same place in the next lane with cards (or its last), the done panel counts as the last lane**, and each edge is said in a sentence.
23. **J at the issue list's last loaded row loads the next page and goes on** when "Show more" is there: the walk should not end where the paging does.
24. **A filter change keeps the frame open on its issue**: the person filtered the list, not the preview.

## Open questions

Each is built as the default named; the other answer's cost follows.

1. **Where the click setting lives and is kept.** Built: "More for the preview" in every frame's head and a typed row in the command menu, kept per person in the browser like the theme. Other answers: the account menu under Theme, about 0.4 kB of `main` (past the 396 kB warning, so something else leaves `main` first), half a day; or kept per account on the server so it follows the person (a table, a route, a contract and their tests), about a day. Recommendation: as built; the account menu once `main` has room.
2. **Escape keeping the draft in comments.** Built: Escape keeps the draft in the description editor, the composer and a comment's edit alike. Other answer: only the description (the controller's call taken literally), so the composer and an edit keep cancelling on Escape: an hour less, and two rules for the same editor. Recommendation: as built.
3. **↑ and ↓ in a frame.** Built: they scroll the frame; J and K walk. Other answer: ↑ ↓ walk too, as in the prototype (the frame scrolls by wheel, Page Up/Down and Space only); a few lines, and a person reading with ↓ leaves the issue. Recommendation: as built.
4. **Ideas when the state zone gives no width from 420 to 760 px.** Built: a click goes to the idea's page (as the prototype did at 1000 px). Other answer: the pane at its 420 default over whatever lies there, with the grip; half a day, and the pane then cuts the idea column at some widths. Recommendation: as built.

## Verification

**Web unit specs, by part:**
- `issue-work.spec.ts` and the existing `issue-page*.spec.ts` (unchanged, green after the split); a spec that renders the page before and after the split from one fixture and compares the parts' DOM; ids unique with two instances; E and L answered by the right holder (page alone, pane over page with focus in each, modal); the container step at a frame of 639/641 and 959/961 px, and the page at windows of 639/641 and 899/901 px unchanged.
- `issue-editor.spec.ts`, `description-card.spec.ts`, `comment-form.spec.ts`, `comment-composer.spec.ts`: Escape keeps the draft and Cancel drops it; "Draft kept" and its sentence; the reopen with "Restored what you were writing.".
- `issue-preview.spec.ts` (faked clock): the seed drawn at once with held controls; nothing more for 300 ms, then the skeleton; the cache painting and the fresh read replacing it; a change queued behind the fresh read; the read ahead after 150 ms; the Escape ladder's last step; the close rule over the history (depth 1, depth 2, no depth); a followed link; missing, failed, deleted; Activity's three and its foot; the grip's keys and limits.
- `preview-head.spec.ts`: the head with and without lanes, "Open the idea", without Open in the missing state, the menu's radio group and note.
- `session/click-choice.spec.ts`: default, set, storage blocked (throws), the `storage` event.
- Each opener's spec (`board-card`, `issue-row`, `backlog-list`, `link-row`, `activity-list`, `idea-open`, the Ideas row): plain click, `detail === 0`, Alt, Space, modifiers, the double click within and past 500 ms, both settings, below 900 px.
- `issue-list-page.spec.ts`: the canonical check ignores `peek`; a filter change keeps it; no re-read on a `peek` change. The backlog's and Ideas' writes carry it.
- Walking: each view's order, the edges and their sentences, a status change moving the open card, a card leaving the board, J at the last loaded row.

**Browser flows**, one file per view family: `e2e/flows/preview-board.spec.ts`, `preview-list.spec.ts`, `preview-backlog.spec.ts`, `preview-reading.spec.ts`, `preview-ideas.spec.ts`, each at 1440 and 1000 (a width between 900 and 1100), light and dark, and at 390 × 844 with touch for the tap and a pasted `?peek`:
- it opens on a plain click with `?peek` in the address, focus not on the body, no sideways scroll; the frame draws the page's parts; Escape closes with focus on the origin; Back closes; a reload reopens; the setting "Opens the page" sends the click to the page and Space and Alt-click still preview.
- full editing in the frame: the title, a status with Send to and through the move panel, every Details row once, labels, a sprint, a parent with its toast and Undo, the description by E with the editor's toolbar and Ctrl/⌘+Enter, a link by L and its Remove with Undo, a comment; each answered exactly as the page answers it, and the view's row or card patched.
- a conflict made by a second person's save during an open editor: the banner, the draft kept, Save again saving over it.
- the board: the modal's box at 1440, 1280, 1100 and 1000 by the rule against the measured sheet (to the pixel), one or two columns by the rule, focus trapped, J K walking, → crossing to the next lane, Send to moving the card behind the veil (said politely, the card in its new lane after the close), Back between two followed issues keeping the modal open, a scrim click closing, the board's J (Next changed) with nothing open.
- the backlog: a real drag from a row closing the pane at once and dropping into a sprint with its toast.
- reading places: a plain click going to the page; Space and Alt-click opening the pane over the page; E with focus on the page editing the page's description and with focus in the pane the pane's.
- Ideas: on the board, an update posted and an epic attached in the pane with Undo; not on the board, the reader form; at 1440 the width covering the state zone; at a width where the fit rule fails (found by the flow from the row's measured gutter and zone) the idea's page.
- reduced motion: nothing moves on opening, a walk or closing.
- axe on the modal and the pane, open and loading, in both themes.

**The styleguide**: "Preview: the head" (modal head, pane head, Ideas head, missing head) and "Preview: the states" (seeded, skeleton, missing, failed) in a frame of 420 and of 1121 px; `e2e/styleguide/preview.spec.ts` checks the head's height and hairline, no ring on a key cap inside a ringed button, the caps beside Open and Edit standing outside the button, at 1440 and 390, light and dark.

**The keyboard**: every row of "Keyboard" exercised in a flow or a spec; focus never on the body after an open, a walk, a close, a save, an Undo, a refusal or a delete.

**The bundle**: `pnpm run build` with the budgets; `scripts/initial-bundle.mjs` with the new marker; `main-*.js` and the view chunks recorded before and after in each PR.

**What a reviewer compares with the prototype by measurement** (`http://127.0.0.1:4400/issue-preview/`, take 1 on the board): the modal's box at the four widths by the rule against the measured sheet, within 1 px, the column step, the title's size and Details' 380 and 32 apart at 1440; the head's 52 px, its contents and the key caps beside the buttons; the pane's 420 px, flush with the sheet's top, right and bottom, its outer corners, the hairline and no shadow; on Ideas the pane's left edge in the middle of the gutter before the state zone; the opening and closing stills frozen at 25 % and 60 % (opacity under 1 or a transform on the box, never a changed width); the open row's fill; the issue page before and after delivery 1, screenshot against screenshot at 1440, 1000 and 390, light and dark, the one difference being "Draft kept" after an Escape. Where this design deliberately differs from the prototype (calls 3, 4, 7, 8, 13, and Details not seeded), the reviewer checks the design, not the prototype.

**The merge bar of each delivery**, fixed before its review starts: `pnpm run ci` green on the branch (lint, types, unit, the API suite, the web build with its budgets, the browser flows, axe); the delivery's checks above written and passing; one review by someone who did not build it, at 1440, 1000 and 390 in both themes, its findings fixed or answered before merge.

## Build order

Five deliveries, each of a size one build-review-fix cycle carries; sizes are lines changed, code and tests together.

| Delivery | What the owner can see after it | Size (estimate) | Runs |
|---|---|---|---|
| 1. The page made ready, and Escape keeps the draft | the issue page exactly as before, except that Escape in the description, the composer and an edit keeps the draft with "Draft kept" | L, about 2,600 lines (about 1,500 code, most of it moved from `issue-page.ts` into `issue-work.ts`; 1,100 specs and flow cases) | first, alone |
| 2. The pane on the issue list, and everything a frame needs | the issue list with the pane: a click previews, full editing with toasts and Undo, J and K, the address, Back and reload, the setting in the head and the command menu, the states, 390 going to the page | L, about 4,200 lines (about 2,000 code and styles, 2,200 specs and flows) | after 1 |
| 3. The board's modal | the board: the modal at every width, the walk down and across the lanes, the drag rule, a delete's Undo reopening it | L, about 3,200 lines (about 1,300 code and styles, 1,900 specs and flows) | after 2, side by side with 4 |
| 4. The backlog, the reading places and Ideas | every other view: the backlog's pane closing on a drag, Space and Alt-click on an issue page's lists, the Ideas pane for people on the board and readers | L, about 3,800 lines (about 1,500 code and styles, 2,300 specs and flows) | after 2, side by side with 3 |
| 5. The documents | the README's feature list, the design system's component table (the frames, the head, the grip), this design's "As built" notes, and the fixes of a review that compares all views together | S, about 400 lines | last |

Delivery 1 contains: the split (`issue-work.ts`, `issue-page.ts` reduced), ids per instance, `opensOnKey` with the holder, the parts' container rules, `IdeaPageState` keyed, the door moved, Escape keeping the draft with its line and sentences. Delivery 2 contains: `issue-preview.ts` with the pane, `preview-head.ts`, the address with the issue list's canonical check, the seed in `IssueStore.load`, the cache and the read ahead, the issue list's openers and walk, the double-click rule, `session/click-choice.ts` with the head's menu and the command menu's rows, Activity's three, the states, below 900 px, the pane's focus order and grip, the styleguide's head and states, `preview-list.spec.ts`. Deliveries 3 and 4 both touch `issue-preview.ts` only at its frame switch; whichever merges second rebases and runs the other's flows. About 14,200 lines in all.

## Later

- The click setting kept per account on the server (open question 1).
- The issue page arriving without its skeleton when opened from a frame, from the frame's loaded issue.
- Live updates in an open frame (today a change by someone else is met on save).
- A preview below 900 px, if phones ever need one.
- The account menu's place for the setting, once `main` has room.
