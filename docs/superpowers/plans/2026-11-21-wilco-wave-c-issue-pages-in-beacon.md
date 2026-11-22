# wilco Wave C (the issue pages in Beacon) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The issue page (`/issues/:key`) and the issue list (`/projects/:key`) stop reading as a prototype: they are rebuilt from Beacon parts the owner has seen drawn, with the mockups' rhythm and type, a Details rail whose values are recognisable controls with real select menus (faces, glyphs, a search for people, a check on the chosen value), labels as chips, an issue list on the `.wl-list` grid with aligned columns, and every state (loading, failed, missing, read-only, narrow) drawn before it is built. Every behaviour of milestone 3 stays: optimistic saves in order, version conflicts and refused moves read the issue again and keep what was being typed, the description draft survives an ended session, a late answer for an issue no longer shown changes nothing, and every e2e flow passes unchanged.

**Architecture:** `IssuePage` becomes a thin container (route key, store and editor providers, the state switch, outcome-to-toast mapping, focus after a close). The editing state that spans four editors (the `visit` counter, the in-flight guards, the drafts and "is any refused draft still open") moves into a page-provided `IssueEditor` service; the store returns a `SaveOutcome` instead of showing toasts (design system 7.2). Below the container, feature-local presentational organisms take inputs and emit outputs: `IssueHeader` (type, key, title editor, status control, assignee line), `StatusControl` (the pill and its transitions menu), `DescriptionCard`, `DetailsRail` (property rows with pickers built on the shared `app-select`), `ActivitySection` (around the existing `ActivityList`), `MovePanel`; the list gets `IssueList` and `IssueRow` on `.wl-list`. The shared `app-select` gains a compact "property" look and an option template so one control serves the rail, the people screen and later the board; value labels (person, status, type, priority) become atoms with their empty wording built in.

**Tech Stack:** everything from milestones 1 to 5 and the design system's wave A, unchanged. No new dependency.

**Spec:** `docs/superpowers/specs/2026-11-19-wilco-design.md` (issue page and issue list sections, 11 "Design"). Design: `docs/design/design-system.md` (sections 1 principle 8, 2.6, 4.2, 5, 6.4, 7, 7.2, 9, 10 "Explicitly deferred", 11) and the mockups in `docs/design/beacon/` (`issue-*`, `backlog-*`, `board-*`, `controls-*`, `controls-m6-*`, `people-*`).

**What this plan rests on:** the read-only audit `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/issue-pages-audit.md` (cited as "audit N.N"; its shots are in `shots/issue-audit/` beside it, its seed scripts in the session scratchpad `browser/ia-seed*.mjs`), the owner's remark of 2026-11-21 (the app has a prototype vibe; the issue page's right sidebar is narrow, information runs together, the dropdowns look generic; the mockups looked much better), the M5 plan (Tasks 15 to 17, the shared controls, built in the working tree on `main`) and the M6 plan (Tasks 10 to 12 and 15, which touch the same files). `.superpowers/` is not tracked by git: the controller makes sure the folder is present in the tree the implementer works in.

**The finding this plan is built on (audit 0).** The rail is not narrow: at 1280 and 1728 it measures exactly the mockup's 340 px, with the mockup's `96px 1fr` columns and 28 px rows. What reads as "narrow, running together, generic" is (1) the parts the mockup never drew and the app invented in the rail (ghost value buttons with no affordance, an always-open outlined Labels text field, a Priority row, "Unassigned" and "None" as bare words) and the legacy `.menu-panel` dropdowns (flat `--panel-shadow`, no hover, no check, 240 px hanging past the rail's edge over the rows below); (2) the main column's flat 12 px rhythm where the mockup steps 10, 16, 28 and 36, and an inverted type hierarchy (Markdown headings and the Activity lead larger than their section headings); (3) the features the mockup draws around the content that the app does not have (crumb and paging, "changed since your last visit", primary actions, history strip, comments, sprints, releases, development, linked issues), which made the mockup feel finished; (4) every mockup is a 1728 canvas, the owner works at 1280. So this wave does not widen the rail as its fix. It draws, at 1280 and 390, the page the app can actually reach without those features (Task 1), gets the owner's yes, and then rebuilds to that drawing. The features stay out (see "Not in this wave"), and the handback to the owner says so plainly, so the comparison is with what can ship.

## Global Constraints

- **Commits.** Each task ends with a checkpoint that lists the files and a suggested message. The implementer leaves the tree ready and does not commit; the controller commits on the wave branch `feat/c-issue-pages-in-beacon`. No `Co-Authored-By` lines and no mention of AI in commit messages. Never push, never merge, never commit on `main`.
- Never hard-wrap prose in any file (README, comments, messages, docs). One paragraph is one line.
- Nothing from a real company goes into the repository: no names, keys, data or branding. Examples use the invented projects Fleet (`FLT`) and Harbour (`HRB`), the domains `example.com`, `example.org`, `example.net`, and the invented people Anna K., Piotr, Jan S. and Tom R.
- Node `>=24.15.0`. In this environment start every shell command that runs `node`, `pnpm`, `ng` or `playwright` with `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&`.
- pnpm `12.4.1`, TypeScript `6.0.3` with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Exact pins. **No new dependency**, no version change; if a task seems to need one, stop and report.
- **No API or contract change.** This wave is web only. If a task finds it needs a field the API does not send, stop and report; do not widen a route.
- Every task leaves the tree formatted (`pnpm exec prettier --write` on the files it created or changed) and `pnpm run ci` green.
- **Behaviour is frozen.** Every API call (method, path, body, order), every optimistic update and its rollback, the save queue, the conflict and refused-move reloads, the late-answer guards (`run`, `visit`, `historyLoads`), the description draft in storage and every toast sentence stay as milestone 3 built them, unless a task names the change and the spec case that pins it. A spec of `issues/*.spec.ts` changes only where a task lists the case by name and says why (a role or a click that the new look requires); every other case passes untouched.
- **E2E flows are frozen.** `e2e/flows/issue-history.spec.ts`, `page-transition.spec.ts` and `connect.spec.ts` pass without an edit. The selector table in decision 3 is the contract.
- Web rules as in wave A and milestone 5: every user-facing string through `i18n` or `$localize`; colours, lengths, durations, weights and z-indexes only from tokens (the token test); every `ui/` part to its design-system contract and the reviewer checklist of design system section 9; no feature imports another feature's folder, no molecule imports another molecule (`scripts/ui-boundaries.test.mjs`); every store request in `PendingTasks`; no store injects `ToastService` or `Router`. Both issue routes stay `loadComponent`; the initial bundle stays under its error budget (state it before and after in every web task).
- **No totals** (owner, 2026-11-20): no count that grows with the data appears anywhere (no "41 issues", no "6 changes"); "Show more" and "Show earlier changes" say no number.
- **Mockup first** (design system principle 8): no task after Task 1 builds a look that Task 1's mockups do not draw, or that this plan does not mark app-designed. If an implementer meets a state the mockups miss, stop and report; the controller draws it.
- **Browser check.** Every web task says how it is verified in a real browser. A web task is not done until the page was seen working in Chrome at 1280 and 390 px wide, in light and dark, with the keyboard alone, against the dev server and then the built app served by the API on port 3000 (the Content-Security-Policy applies only there), and compared side by side with its mockup PNG. Data is invented and made through the UI or the API (the audit's seed scripts make Harbour `HRB-1` to `HRB-9` with every status, type, priority, size, three assignees and none, a 160-character title, a Markdown description with every element, labels and transitions with notes).
- Local ports: API 3000, web dev server 4200, PostgreSQL 54320, styleguide e2e 4300.

## Review Focus

Each line names a condition this wave must not break and the tests that pin it.

1. A save, move or label change is lost, sent twice, sent with a stale version, or shows a value the server refused. (`issue.store.spec.ts` unchanged except Task 2's outcome assertions; `issue-page.spec.ts` "IssuePage editing" cases unchanged except those Tasks 7 and 10 name; Task 5 runs the whole spec untouched after the split)
2. A late answer for an issue no longer shown changes the page, or a refused draft (title, labels, description, move) is closed or emptied by a reload. (`issue-page.spec.ts` "changes nothing on the issue it moved to …", "keeps the … being typed when somebody else changed the issue first …", "keeps the move panel, with its note, when the move is refused"; `issue-editor.spec.ts`, Task 5)
3. A conflict banner is taken away while a refused draft is still open, or stays after a save that worked. (`issue-page.spec.ts` "keeps the conflict banner while a refused draft is still open"; Task 2 `maps each outcome to its sentence and dismisses only its own`)
4. A value picker is not a listbox, loses its keyboard (open on Enter, Space, arrows; type-ahead; Escape returns focus to the trigger), or its trigger's name stops saying the field and the value. (Task 3 `select.spec.ts`; `issue-page.spec.ts` "names each button of the rail after its field and value"; Task 13 keyboard flow)
5. A status move stops being an action menu, or the status pill's name stops being the status name (the flow presses `button 'To do'` and `menuitem 'In progress'`). (`issue-history.spec.ts` unchanged; Task 6 `status-control.spec.ts`)
6. The page at 390 px puts Details after the whole activity, scrolls sideways, or splits a status glyph from its name. (Task 6 layout spec and the 390 browser check; Task 9 `keeps a status glyph and its name on one line`)
7. Two people look the same in the assignee picker or the activity. (Task 4 `face-index.spec.ts` `gives Anna K., Piotr, Jan S. and Tom R. four different looks`)
8. A part outside `ui/` writes `aria-describedby` or a live region it does not own. (token test rule 9 ratchet goes down by one in Task 7, by one more in Task 10 when the resolution is radio tiles, never up)

## Decisions made in this plan

Each is binding for the tasks below.

1. **Order and dependencies.** State on 2026-11-21: wave A is merged into `main`; milestone 5's web Tasks 15 to 21 are built in the working tree of `main`, uncommitted (`ui/molecules/select.ts`, `confirm-dialog.ts`, `segmented.ts`, `disclosure.ts`, `ui/atoms/checkbox.ts`, the danger tone, `connect/`); milestone 6's API is on `feat/m6-api` (Tasks 1 to 3 committed), its mockups (`people-*`, `people-members-*`, `filters-*`, `controls-m6-*`) are committed, and none of its web tasks (10 to 16) has started. The sequence is:
   1. The controller commits milestone 5's web (its plan's Tasks 15 to 23) on its branch and merges it as that plan says. Wave C does not start its code before `ui/molecules/select.ts` is committed.
   2. Wave C Task 1 (mockups) may start at once: it touches only `docs/design/beacon/`.
   3. **Milestone 6 Task 10 is pulled forward** (it is web only and needs no M6 API): the menu directives (`appMenuPanel`, `appMenuItem`, `MENU_POSITIONS`) and the select's `searchable`, `searchLabel`, `label`, `busy` and `placeholder`, exactly to that task's Interfaces. Rule (as M6 decision 15): if M6 Task 10 has not landed when this plan's Task 3 starts, Task 3 builds those to M6 Task 10's Interfaces and specs first, as its own checkpoint, and the controller marks M6 Task 10 "built in wave C Task 3" so it is not built twice.
   4. Wave C Tasks 2 to 14 run on `feat/c-issue-pages-in-beacon` from `main` after step 1.
   5. **Milestone 6 Task 12** (rights from the project's role, assignees from `GET /projects/:key/people`, re-reading the project after a 403) and **Task 15** (filters on the issue list) land after wave C, against the split files. Task 14 of this plan amends the M6 plan's Tasks 10, 12 and 15 to name the files and seams they now change (where `canUpdate` lives, where a 403 becomes `SaveOutcome` reason `'forbidden'`, where the filter bar sits above `IssueList`). If M6 Task 12 has already landed when Task 2 starts, Task 2 keeps its behaviour and adds `'forbidden'` to `SaveOutcome` with its sentence "You can no longer change issues in this project.".
2. **What is in and what is out.** In: everything audit section 4 ranks 1 to 7 and every S and N row of audit sections 1 to 3, built to Task 1's mockups. Out (audit F rows, they need API or product work): crumb and "Next changed" paging, "Changed since your last visit" and the beacon glyph, primary actions ("Copy line for assistant", "Start"), history strip, activity tabs, comments and the comment box, "New since your last visit" grouping, Development and Linked issues panels, Sprint and Release rows, the backlog's section head, sprint side panel, drag reorder, quick-add kbd hint, blocked and "via Desk" signals. The mockups of Task 1 draw the page without them, so the owner approves what can ship.
3. **The e2e selectors are a contract.** From `e2e/flows/issue-history.spec.ts`, each must keep resolving to one element with the same role and name:

   | Selector in the flow | Kept by |
   |---|---|
   | `link` named `/KEY-1/` on the issue list | `IssueRow`'s link wraps the key and the title, so its name is "FLT-1 Sign-in loop …" (the project row's link wraps the name only; an issue's key is part of its name) |
   | text "No issues yet. Add the first one above." | the issue list's empty state keeps this sentence whole in one element (its lead); the heading is Task 1's |
   | `textbox` "Add an issue, press Enter" | quick-add unchanged |
   | `heading` level 1 with the title; its `button` | `IssueTitle` keeps the title as a `button` inside the `h1` |
   | `textbox` "Title" | the title field keeps `aria-label="Title"` |
   | `button` "To do" / "In progress" / "Closed", exact | the status pill's name is the status name alone: the chevron is `aria-hidden`, no `aria-label` (the mockup's "Status: Reopened, change" is not taken) |
   | `menuitem` "In progress", "Closed" | the transitions stay a CDK menu (moves are actions); only value pickers become listboxes |
   | `radio` "Duplicate", `.check()` | the move panel's resolution stays native radios (tiles or plain, Task 1), each named by its option |
   | `textbox` "Note (optional)" | the move panel's note stays an `app-form-field` labelled "Note", optional |
   | `list` "Activity", its `listitem`s | `ActivityList` keeps `ol aria-label="Activity"` |
   | top bar `button`s and `menu` (Escape) | untouched; the menu directives keep roles and names (M6 Task 10) |

4. **Status stays a menu, values become listboxes.** Design system 5.5: value choices are listboxes, menus are for actions. Assignee, type, priority and size use `app-select` (`role="listbox"`, `aria-selected`, check on the chosen option); the status pill opens a CDK menu of transitions (`menuitem`) built with `appMenuPanel`/`appMenuItem`, because choosing one opens the move panel or moves; it is an action, and the flow depends on it. `issue-page.spec.ts` cases that read `menuitemradio`/`aria-checked` for the rail flip to `option`/`aria-selected` (Task 7 names them).
5. **One select, two looks.** `app-select` gains `look = input<'field' | 'property'>('field')`: `field` is milestone 5's 40 px trigger; `property` is the rail's 28 px trigger drawn in Task 1 (value in the row's type, a chevron in `--text3` that is always visible so the value reads as a control, a hover veil and the focus ring on the whole row's value cell, padding that lines its text up with read-only values: no negative margin). The listbox panel of a `property` select is at least `--select-menu-min` (240 px) wide, aligned to the trigger's end, so it opens inside the rail instead of past its edge (audit 1.2 "Panel width and position"). One option template (`ng-template[appSelectOption]`) renders both the options and the trigger's value, so faces, glyphs and chips appear in both. No new picker molecule: a picker is `app-select` plus an options list and a template, written in the feature.
6. **Value labels are atoms.** Design system 5.2 lists "person label, status label, type label, priority label" as later parts of the issue page split; they are built here as atoms (`ui/atoms/person-label.ts`, `status-label.ts`, `type-label.ts`, `priority-label.ts`) because each is a glyph or face plus a name with no behaviour, and atoms may import atoms. Each has its empty wording built in ("Unassigned" with a dashed empty face, "None" in `--text3`), so the header, the rail, the select's option template, the activity and the list rows say it the same way.
7. **Store outcomes (design system 7.2) are part of the split.** `IssueStore.update` and `.move` answer `Promise<SaveOutcome>`; the store no longer injects `ToastService`; `SAVE_TOASTS` goes. The page maps `reason` to its sentence through one `Record` and owns the toast. The sentences stay word for word. A save that worked dismisses the toast only if the toast shows one of the page's save sentences and no refused draft is open (the text comparison moves from the store's list to the page's own map; toast ids stay deferred).
8. **The editing state lives in `IssueEditor`**, a service the page provides beside `IssueStore` (`providers: [IssueStore, IssueEditor]`). It owns `visit`, the in-flight guards (`savingTitle`, `savingLabels`, `savingDescription`, `savingMove`), the drafts (`titleDraft`, `editingTitle`, `labelsDraft`, `labelsError`, `descriptionDraft`, `editingDescription`, `moving`), the stored description draft (`keepDraft`, `readDraft`, `dropDraft`), `draftOpen` (any refused draft open) and the save methods, each answering what the page needs to do next (a `SaveOutcome`, or `'closed'` for "nothing to save"). It injects `IssueStore` and `SessionStore` (for the person's id) only; no toasts, no router, no DOM. The page keeps the route key, `Retry`, the toasts and focus (it calls `focus()` on the organism, never `querySelector` with an id). The organisms are presentational: inputs and outputs, no injection of the store or the editor. The editor is unit-tested without a DOM (`issue-editor.spec.ts`); the 948-line page spec stays the integration test.
9. **Layout and order.** The page grid is `grid-template-areas: "head rail" "body rail"` with `minmax(0, 1fr) var(--rail-width)` and the mockup's 32 px gap; the DOM order is header, Details, description, activity, so Tab goes from the status control into the rail and then the description, and below the `split` breakpoint (`--breakpoint-split`, 900 px; `@media (width < 900px)` in component styles, as today) the single column shows Details right under the header instead of after the whole history (audit 2). Whether Details is open or a closed disclosure at 390 is Task 1's call (default: open). `--rail-width` stays 340 px at 1280 and above; between 900 and 1280 the rail is `--rail-width-compact` (320 px), as Task 1 draws.
10. **Labels.** The rail shows labels as chips (`app-chip`, a value of up to 50 characters ellipsized with its full text kept in the name) with an "Edit labels" control (a `property` look button with the pen icon) that opens the existing comma-separated field in place, focused; Enter or leaving the field saves, Escape cancels, the error line is the form field's (`app-form-field` with a visually hidden label "Labels"), so the two hand-written `aria-describedby`/`aria-live` of milestone 3 go (design system 10, step 7 note). The save semantics (split, trim, de-duplicate, 20 × 50 limit, nothing sent when unchanged, the draft kept until saved) are untouched. "No labels" is "None" in `--text3` with the same Edit control.
11. **Face looks.** `faceIndex(id)` picks the drawing as `hash mod 4` and, independently, the tone as `(hash div 4) mod 4`, as `tileLook` does for project tiles: 16 looks instead of 4 (audit 1.5: Tom R. renders Anna K.'s drawing). `ponytail:` two people can still share a look (1 in 16); an organisation-wide assignment is the upgrade if the owner wants none. Task 1 draws the tone-on-drawing combinations it needs.
12. **Component tokens for the borrowed sizes** (design system 10, step 13 closure): `--rail-label` (96 px), `--rail-row` (28 px, `--control-sm`), `--select-menu-min` (240 px), `--radio-box` (18 px) as component tokens of their parts; the `LEGACY` ratchet of the token test goes down by every raw value they replace and never up. The legacy `.card`, `.mono`, `.menu-panel` and `.menu-item` classes leave the issue pages; after Task 12 `grep -rn 'class="card\|class="mono\|menu-panel\|menu-item' apps/web/src/app/issues` finds nothing.
13. **Conflict stays a toast unless the owner picks the banner.** Task 1 draws the conflict state twice: the current toast at the page's foot ("This issue changed while you were editing. Your change was not saved.") and an inline banner above the header (`role="alert"`, the same sentence, a "Dismiss" button, shown while a refused draft is open). The plan builds the toast. If the owner chooses the banner in Task 1 Step 2, the controller adds a Task 11a before Task 12 (`ConflictBanner` in `issues/`, driven by the same outcome mapping; the toast is not shown for those three reasons); the plan does not build both.
14. **Not touched:** the top bar, the switcher and the user menu beyond M6 Task 10's directives; the project list; `ActivityList`'s data handling (it keeps its inputs `entries` and `statuses`); `markdown.ts`'s sanitizer allow-list except the two additions of Task 8.

## File Structure

```
apps/web/src/app/
  ui/atoms/
    person-label.ts (+ .spec.ts)        face and name, "Unassigned" with the empty face
    status-label.ts (+ .spec.ts)        status glyph and name, one line (nowrap)
    type-label.ts (+ .spec.ts)          type icon and name
    priority-label.ts (+ .spec.ts)      priority glyph (all five levels) and name
    priority-glyph.ts, .html            (changed) a glyph for medium, low and lowest, as Task 1 draws
    face-index.ts (+ .spec.ts)          (changed) drawing and tone independent
    face.ts, face.html                  (changed) the tone input from faceIndex; the empty face
    issue-key.ts                        (unchanged API; callers pass size)
    menu.ts                             (M6 Task 10, if pulled in here)
  ui/molecules/
    select.ts (+ .spec.ts)              (changed) look 'property', the appSelectOption directive (exported from the same file), end-aligned panel; M6 Task 10's inputs if pulled in
  styles/
    prose.css                           (changed) heading sizes, measure, inline code, task items, pre focus
    legacy.css                          (changed) .menu-panel and .menu-item gone (M6 Task 10), .card and .mono users fewer
    tokens.css                          (changed) --rail-width-compact, --fs-display-issue/--lh-display-issue if Task 1 keeps 36/38
  issues/
    issue-page.ts, .html (+ .spec.ts)   (changed) the container
    issue-editor.ts (+ .spec.ts)        the editing state and save methods (decision 8)
    issue.store.ts (+ .spec.ts)         (changed) SaveOutcome, no ToastService
    save-messages.ts                    the outcome-to-sentence map and isSaveMessage
    issue-header.ts (+ .spec.ts)        type, key, title, status control, assignee line
    issue-title.ts (+ .spec.ts)         the h1 with its button and field
    status-control.ts (+ .spec.ts)      the pill, its transitions menu, the read-only label
    description-card.ts (+ .spec.ts)    the card, the Markdown, the editor
    details-rail.ts, .html (+ .spec.ts) the aside: property rows and pickers, labels, created
    property-options.ts (+ .spec.ts)    assigneeOptions, typeOptions, priorityOptions, sizeOptions (pure)
    labels-property.ts (+ .spec.ts)     chips, Edit labels, the field in place
    activity-section.ts (+ .spec.ts)    heading, lead, the card around ActivityList, Show earlier changes
    activity-list.ts, .html (+ .spec.ts) (changed) look only
    move-panel.ts, .html (+ .spec.ts)   (changed) look, form field for the resolution error, motion
    issue-skeleton.ts                   the loading shape of the issue page (inside app-page-state)
    issue-list-page.ts, .html (+ .spec.ts) (changed) the container
    issue-list.ts (+ .spec.ts)          the .wl-list of rows, column head, skeleton rows, Show more in the card foot
    issue-row.ts (+ .spec.ts)           one row: type, key, title link, status, priority, size, face
    markdown.ts (+ .spec.ts)            (changed) task items as disabled checkboxes, pre with tabindex
    priority-names.ts                   (unchanged)
  styleguide/
    styleguide.ts, .html, issue-parts.ts  (changed, new section) value labels, property selects, rail, rows
e2e/
  flows/issue-details.spec.ts           the rail with the keyboard alone (new; existing flows unchanged)
  styleguide/styleguide.spec.ts         (changed) scans an open property select
scripts/tokens.test.mjs                 (changed) LEGACY counts down, new contrast pairs if any
docs/design/beacon/issue-c-*            (controller, Task 1)
docs/design/design-system.md            (changed, Task 14)
docs/superpowers/plans/2026-11-21-wilco-m6-access-people-filters.md   (changed, Task 14: seams for Tasks 10, 12, 15)
```

---

## Tasks

The order is: reconcile, mockups (the gate), store outcomes, a pure split with the look unchanged, the shared select, the atoms, then one region of the page per task, the list, the flows and the documents. Tasks 2 and 5 change no look and may run while Task 1 is with the owner (Task 5 needs 2: both edit `issue-page.ts`, so they run one after the other). Tasks 3 and 4 draw new looks (the property trigger, three new priority glyphs, the face tones and the empty face), so they wait for Task 1's yes, then run 3 then 4. Tasks 6 to 11 need 3, 4 and 5 and run one after another (they share the page template); Task 12 needs 3 and 4 and may run beside 6 to 11.

### Task 0: Reconcile with the code as built

**Files:** none changed. A report, `.superpowers/sdd/<wave-c folder>/c0-reconcile.md`.

- [ ] **Step 1: Report**

Against `main` at the commit the wave branches from, report:

1. Whether milestone 5's web is committed, and `Select`'s exact public API (inputs, model, outputs, exported types) as built; whether M6 Task 10's `searchable`, `searchLabel`, `label`, `busy`, `placeholder` and `ui/atoms/menu.ts` exist.
2. Whether M6 Task 12 has landed (`issues/project-role.ts`, `GET /projects/:key/people` in `issue.store.ts`): decision 1 item 5 then applies to Task 2.
3. Every user of `.menu-panel`, `.menu-item`, `.card`, `.mono` in `apps/web/src` (`grep -rn`), and the `LEGACY` counts of `scripts/tokens.test.mjs`.
4. The test counts (`pnpm --filter @wilco/web test`, `pnpm run e2e`) and the initial bundle size (`pnpm --filter @wilco/web build`).
5. Each selector of decision 3 found in `e2e/flows/*.spec.ts`, and any other flow line that reads the issue pages (it joins the table).
6. In `issue-page.spec.ts` and `issue-list-page.spec.ts`, every query by class, tag or id (`dt`, `dd`, `h1 button`, `app-move-panel`, `button[aria-haspopup="menu"]`, `ol[aria-label="Activity"] .line`, `[role="menuitemradio"]`, `input[aria-label="Labels"]`): these are what a split can break without a behaviour change.

- [ ] **Step 2: Checkpoint**

No commit. The controller reads the report and adjusts the tasks before Task 2.

---

### Task 1: Mockups first (controller, with the owner)

This task is the controller's, not an implementer's. Tasks 3, 4 and 6 to 13 wait for the owner's yes; Tasks 0, 2 and 5 change no look and do not.

**Files:**
- Create (the controller): `docs/design/beacon/issue-c-light.html`, `issue-c-dark.html` (the issue page), `issue-c-states-light.html`, `issue-c-states-dark.html` (the page's states and edge data), `issue-c-rail-light.html`, `issue-c-rail-dark.html` (the Details rail and its pickers, frame by frame), `issue-list-c-light.html`, `issue-list-c-dark.html` (the issue list), each with its `.png` at 1280 px wide, plus `issue-c-390-light.png`, `issue-c-390-dark.png`, `issue-list-c-390-light.png` (the light and dark HTML at a 390 px viewport); drawn in the Beacon style of the Gen 2 mockups (`projects-*`, `connect-*`, `people-*`) with the values of `apps/web/src/styles/tokens.css`, in the form of `connect-*` and `people-*` (each HTML a stack of captioned frames on the tinted sheet), with the generator milestone 6's mockups report names (`scratchpad/mock/gen_m6.py` and `shot_m6.mjs`) or its equivalent. The existing `issue-*`, `backlog-*` and `board-*` files are not changed: they remain the long-term picture.
- Modify (the controller): `docs/design/design-system.md` section 11 (a row "C1 Issue pages" naming these files).

- [ ] **Step 1: Draw**

Invented data only: Fleet `FLT` and Harbour `HRB`, Anna K., Piotr, Jan S., Tom R., the software template's statuses (To do, In progress, Code review, Ready for QA, In QA, Done, Closed, Reopened), types Task, Bug, Epic, priorities Highest to Lowest, sizes XS to XL. Every frame at **1280 px** unless it says 390. No crumb, no paging, no "changed since", no primary actions, no history strip, no comments, no sprint or release, no Development or Linked issues (decision 2). No counts.

`issue-c-*` (the page, `issue-light.png` as the reference for rhythm and type):
1. The whole page at 1280, light and dark: top bar; key line (type icon 14, key `sm`, prefix quiet); title (36/38 800, or `--fs-display-section` if 36 is not taken: the controller picks one and names the token); status row 16 px under the title (status pill 32 px, 13 px 550, glyph, name, 10 px chevron in `--text3`; "Assigned to" 13 `--text2`, face 22, name 600: drawn as text, not a control, unless the controller draws it as the assignee picker's second trigger and says so); description card 28 px below (radius 16 or 12 as the controller rules, padding 18 24 22, heading "Description" with "Edit" as a quiet control, body at a 760 px measure); Activity 36 px below (h2 16/22, lead 13/18 `--text2` "Every change is kept with who made it, when and how. Entries cannot be edited or deleted.", the card of rows, "Show earlier changes" inside the card foot as a link-style button); the Details rail at the right (`--rail-width` 340 at 1280; 32 px gap).
2. The same page between 900 and 1280 (at 1024): the rail at 320 px (`--rail-width-compact`), every row's value still on one line or ellipsized.
3. **390 px**, light and dark (`issue-c-390-*`): key line, title wrapping (a 160-character title), status row wrapping (pill, then "Assigned to" on its own line), then **Details** (open, or a closed disclosure "Details" with the values summarised: the controller draws both and the owner picks; decision 9), then the description, then the activity (rows with the time under the sentence, the glyph and status name never split, "web" never orphaned). No horizontal scroll.
4. The status menu open on the pill: a heading or group label ("Move to"), the transitions with their target glyphs, the current status shown as the trigger only; a long transition name wrapping; the menu with one transition; the read-only status for a person who may not move it (glyph and name without a ring, as today, decision of design system 5.1).
5. The move panel for a status with resolutions (Closed: Done, Duplicate, Won't do, Cannot reproduce) and its note: where it appears (inline under the status row as today, or anchored to the pill as a popover: the controller draws one, says why), the resolution as radio tiles or plain radios (controls frame 10), the note field (`app-form-field` "Note", optional, no resize grip), "Move" (ink) and "Cancel" (line), the error "Choose a resolution." on the resolution group; the panel for a status without resolutions (note only).
6. The title being edited (the field takes the heading's type) and the description being edited (the editor, Save ink, Cancel line, the draft restored after a reload: a quiet line "Restored what you were writing." if the controller adds it, otherwise nothing new).
7. Description content: every Markdown element (h1 to h3 at 14/20 600 under the card's heading, paragraphs at the measure, lists, a quote that does not look like an activity note, inline code at `--fs-mono-md` with a fill and padding, a code block that scrolls inside itself with a focus ring, task items as read-only checkboxes, a table, a link), and the empty description ("No description." in `--text3`).
8. The conflict state (decision 13): the toast frame and the banner frame, both with a refused title draft still open in the field.

`issue-c-rail-*` (the Details rail, at 340 and 320 px, light and dark; the answer to "narrow, running together, generic"):
1. Idle, every row: Status (read-only glyph and name), Assignee, Reporter (read-only face and name), Type, Priority, Size, Labels (three chips), Created (mono 11). Rows `96px 1fr`, 28 px, 13/18; read-only values and control values start at the same x; each control value shows its chevron in `--text3` at rest (decision 5).
2. Hover on one value, keyboard focus on another (the 2 px `--text` ring around the value cell), and a value being saved (no spinner: the new value at once, as the optimistic save does; nothing new to draw unless the controller adds a quiet saving cue).
3. Empty values: Unassigned (the dashed empty face), Size None, Labels None with "Edit labels", Priority for all five levels (the glyph for each: medium, low and lowest get glyphs, audit 1.1).
4. The assignee picker open: the search field "Find a person" above the listbox (controls-m6 frame 01 in the 28 px rail context), "Unassigned" first, people with faces 22, the chosen one ink with its check, the keyboard's option ringed; filtered ("pi" typed); nothing matches ("Nobody matches "xyz"."); a long Polish name wrapping. The panel at least 240 px, aligned to the trigger's end, inside the rail, over the rows below with `--menu-shadow`.
5. The type, priority and size pickers open (glyphs and chips in the options, the check, None first for size).
6. Labels: chips (one a 50-character label ellipsized, one a Polish word), Edit labels focused, the field open in place with "auth, tablet, sso" typed, its error "Up to 20 labels, each at most 50 characters." under it, and too many chips wrapping to three lines.
7. The rail read-only (a person who may not change issues): plain values, no chevrons, no Edit labels.
8. Dark: every frame above, with the faces of four different people in four different looks (decision 11), and the chosen option readable (ink on panel, ring).

`issue-c-states-*`: loading (the issue page skeleton: key line, title bar, status pill, the rail's rows, two activity rows; `role="status"` text "Loading the issue…" visually hidden; in sight after `--delay-busy`), failed ("The issue could not be loaded." and Try again, the h1 visually hidden), failed with Try again busy, missing ("Issue not found", the lead, "All projects"), at 1280 and 390.

`issue-list-c-*` (the issue list, `backlog-light.png` as the reference for rows):
1. The list at 1280: page header with the project name (Gen 2 44 px, or 34 compact as the backlog: the controller rules, design system 2.6), quick-add at the right; the `.wl-list` card of 44 px rows: type icon, key `sm` (prefix quiet, number 700), title 14 500 ellipsized, then aligned columns on a grid (a status column with glyph and name, or none as the backlog mockup: the controller rules, audit 3 "Status column"; priority glyph column for all five levels; size chip column; face 22 column with the empty face for Unassigned), inset dividers, row hover `--canvas`, the inset focus ring, rounded first and last rows; "Show more" inside the card foot (13 600, link style); the column head (12 px `--text3`) if the grid has one.
2. Long title, a row with every column empty, a row with every column full, ten rows with ragged data showing the columns line up.
3. Empty: the empty-state molecule with the lead "No issues yet. Add the first one above." whole (decision 3), and for a person who may not add: "No issues yet." whole. (As drawn and built, list frames 04 and 05: the headings "Start with the first issue" and "Nothing here yet", and for a person who may not add the lead "Ask a project Admin or Member to add the first issue.", which says who can act; corrected in Task 12.)
4. Loading (skeleton rows of the same grid), failed (Try again), quick-add busy and "Added HRB-10." under the field.
5. 390 (`issue-list-c-390-light.png`): the quick-add under the heading full width; each row keeps type, key, title (at least two lines of title, never 10 characters) and the face; status name, priority and size are dropped or moved to a second line (the controller draws which).

Edge cases every file must draw: a 160-character title, a 50-character label, a 10-character project key (`LOGISTICS1-1234`), Polish and German words wrapping, 390 px without horizontal scroll, light and dark parity, no counts.

- [ ] **Step 2: The owner sees them (hard gate)**

This wave exists because the owner judged the built pages against mockups. The owner reviews the files in light and dark, side by side with today's shots (`shots/issue-audit/issue-light-1280.png` and the rest), and answers decision 9 (Details at 390: open or disclosure), decision 13 (toast or banner), the status column of the list, and the title size. Their changes are made in the HTML before Task 3 starts. Unlike milestone 6's decision 51 default (the controller builds when the owner does not answer), **no task that draws a look (3, 4, 6 to 13) starts without the owner's yes**, because this wave exists to answer his judgement of the built pages; the controller may overrule this gate only with a note in the checkpoint saying why; record the date and his words (in English, paraphrased if he wrote in Polish) in the checkpoint message and in `docs/design/design-system.md` section 11 row C1.

- [ ] **Step 3: Checkpoint**

Files: `docs/design/beacon/issue-c-*`, `docs/design/beacon/issue-list-c-*`, `docs/design/design-system.md`. Suggested message: `docs: Beacon mockups for the issue page, its rail and states, and the issue list`.

---

### Task 2: Save outcomes instead of toasts in the store

No UI. Design system 7.2, decision 7.

**Files:**
- Create: `apps/web/src/app/issues/save-messages.ts`
- Modify: `apps/web/src/app/issues/issue.store.ts` (+ `.spec.ts`), `apps/web/src/app/issues/issue-page.ts` (+ `.spec.ts` only if a case imported `SAVE_TOASTS`)

**Interfaces:**
- Consumes: `ApiClient`, `trackPending`, `ToastService.show(text, tone)`, `ToastService.message()`, `ToastService.dismiss()`.
- Produces:

```ts
// issues/issue.store.ts
// 'dropped': never sent (queued behind a failure) or answered for an issue no longer shown; it has no sentence.
// + 'forbidden' when M6 Task 12 has landed (decision 1 item 5)
export type SaveReason = 'conflict' | 'gone' | 'not_saved' | 'dropped';
export type SaveOutcome = { ok: true } | { ok: false; reason: SaveReason };
update(change: Omit<UpdateIssue, 'version'>): Promise<SaveOutcome>;
move(toStatusId: string, extra: { resolution?: string; note?: string }): Promise<SaveOutcome>;

// issues/save-messages.ts
export const SAVE_MESSAGES: Readonly<Record<Exclude<SaveReason, 'dropped'>, string>>;
// conflict: "This issue changed while you were editing. Your change was not saved."
// gone: "This move is no longer possible. The issue was updated."
// not_saved: "Your change was not saved. Try again."
export function isSaveMessage(text: string | null): boolean;
```

Where the store decides a toast today, it now decides the reason, and the page shows it: `version_conflict` and a successful refresh answer `conflict`; `transition_not_allowed` and a successful refresh answer `gone`; every other refusal, and a conflict whose refresh failed, answer `not_saved` after putting `confirmed` back. A step dropped because the generation moved on (it never reached the server), and any answer that arrives after `run` changed, answer `dropped`; today neither shows a toast (for the first, the failure before it already showed one), and the page shows nothing for `dropped`.

- [ ] **Step 1: Write the failing specs**

- `issue.store.spec.ts` (changed): every case that asserted a toast through a fake `ToastService` asserts the returned outcome instead; the store's `TestBed` no longer provides `ToastService` or a session. Added: `answers conflict after reading the issue again`, `answers gone when the move is no longer allowed, after reading the issue again`, `answers not_saved and puts the confirmed issue back for any other refusal`, `answers not_saved when the conflict's re-read failed`, `answers dropped for a change queued behind a failure, without sending it`, `injects nothing from the UI` (constructing it with only `ApiClient` and `PendingTasks` provided works).
- `issue-page.spec.ts`: no case changes; the toasts they read are now shown by the page. Run it to prove it.
- `save-messages.spec.ts` is not needed: the page spec's toast cases pin each sentence.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/*.spec.ts'`
Expected: FAIL (the outcomes are booleans; the store still needs `ToastService`).

- [ ] **Step 3: Implement**

In `enqueue`, replace `this.toasts.show(…)` by the outcome and drop the `ToastService` injection and `SAVE_TOASTS`. In `IssuePage`, `saved(saving, visit)` becomes `async settle(saving: Promise<SaveOutcome>, visit: number): Promise<boolean>`: when the outcome is a refusal other than `dropped` and `visit === this.visit`, `this.toasts.show(SAVE_MESSAGES[reason])`; it answers `outcome.ok && visit === this.visit` as before (Task 5 moves the visit check into `IssueEditor`). `afterSave` reads `isSaveMessage(this.toasts.message())` instead of `SAVE_TOASTS.includes(…)`. Edge: the store showed the toast even when the page had moved to another issue in the meantime only when `this.run === run`, i.e. never for an issue no longer shown; the page's `visit` check gives the same result: assert it with the existing "changes nothing on the issue it moved to when a save for the one it left answers late" case.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web build && pnpm run format:check`
Expected: all pass; `issue-page.spec.ts` unchanged and green.

Browser check: no UI change. On the dev stack, with HRB-1 open in two tabs, change the title in one and the priority in the other: the conflict toast appears as before, the field keeps what was typed, and a later save takes the toast away.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/{issue.store.ts,issue.store.spec.ts,save-messages.ts,issue-page.ts}`. Suggested message: `refactor(web): the issue store answers save outcomes, the page shows the toasts`.

---

### Task 3: The select for properties (and M6 Task 10 if it has not landed)

**Files:**
- Modify: `apps/web/src/app/ui/molecules/select.ts` (+ `.spec.ts`) (the `appSelectOption` directive is exported from `select.ts` itself: a second file in `ui/molecules/` imported by the select would be a molecule importing a molecule, which the boundary test refuses), the styleguide (`styleguide/shared-controls.ts`), `e2e/styleguide/styleguide.spec.ts` (opens a property select before its axe scan)
- If M6 Task 10 has not landed (Task 0 item 1): first, as its own checkpoint, M6 Task 10 whole (`ui/atoms/menu.ts`, the select's `searchable`, `searchLabel`, `label`, `busy`, `placeholder`, the user menu, switcher and issue page menus on the directives, `.menu-panel` and `.menu-item` out of `legacy.css`), with that task's specs, edge cases, browser check and suggested message.

**Interfaces:**
- Consumes: `Select<T>` as built in milestone 5 (and M6 Task 10's inputs), `CdkListbox`, `CdkOption`, `CdkConnectedOverlay`, `Icon`, design system 5.5 (Select menu), Task 1's `issue-c-rail-*` frames 1 to 5.
- Produces:

```ts
// ui/molecules/select.ts: the option template directive
export interface SelectOptionContext<O> { $implicit: O; chosen: boolean; inTrigger: boolean }
@Directive({ selector: 'ng-template[appSelectOption]' })
export class SelectOptionTemplate<O> {
  readonly template = inject<TemplateRef<SelectOptionContext<O>>>(TemplateRef);
  // typed by the options passed to the select: <ng-template appSelectOption [appSelectOptionOf]="options" let-option>
  readonly of = input<readonly O[]>([], { alias: 'appSelectOptionOf' });
  static ngTemplateContextGuard<O>(dir: SelectOptionTemplate<O>, ctx: unknown): ctx is SelectOptionContext<O>;
}

// ui/molecules/select.ts (added)
export type SelectLook = 'field' | 'property';
readonly look = input<SelectLook>('field');
// The option template, when given, renders each option and the trigger's value; without it the label is text, as today.
private readonly optionTemplate = contentChild(SelectOptionTemplate);
// SelectOption<T> may carry more fields for the template: Select<T, O extends SelectOption<T> = SelectOption<T>>, options: input.required<readonly O[]>()
```

`look="property"`: the trigger is `--rail-row` (28 px) high, transparent, 13/18 in the row's type, padding `0 var(--space-6)` with the cell's start aligned to read-only values (the rail lines them up by giving read-only values the same padding, not by a negative margin), the chevron (`chevron-down`, 10) in `--text3` always shown at the end, the hover veil and the focus ring on the trigger, the value ellipsized on one line with the full value in the name (design system 10 "a value in the Details rail that ends in an ellipsis"); the panel is `max(trigger width, var(--select-menu-min))` wide, aligned to the trigger's end (`originX: 'end', overlayX: 'end'`, then above), so it never passes the rail's right edge. `look="field"` is unchanged (the connect form and the people screen keep working byte for byte).

- [ ] **Step 1: Write the failing specs**

- `select.spec.ts` (added): `renders each option and the trigger's value through the option template, with the chosen flag`, `falls back to the label as text without a template`, `keeps the option's accessible name its label when the template draws a face or glyph` (the option is named by its `label`: the template's visuals are `aria-hidden` or `decorative`, and `cdkOptionTypeaheadLabel` is the label, so type-ahead "pi" reaches Piotr), `draws the property look 28 px high with its chevron and the field look unchanged` (class or attribute from `look`, not computed sizes: jsdom has no layout), `opens the property panel at least --select-menu-min wide, aligned to the trigger's end` (the positions passed to the overlay), `takes its name from label and keeps the visible value in it` (with M6's `label`: "Assignee: Piotr", whose visible text "Piotr" is in the name, WCAG 2.5.3), `filters by the label with search and keeps the template` (with `searchable`).
- `styleguide` e2e: the axe scan covers an open property select with faces and with search, in light and dark.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/ui/molecules/select.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To the contract above and Task 1's rail frames. In the template, `@if (optionTemplate(); as tpl) { <ng-container [ngTemplateOutlet]="tpl.template" [ngTemplateOutletContext]="{ $implicit: option, chosen: option.value === value(), inTrigger: false }" /> } @else { <span>{{ option.label }}</span> }`, and the same in the trigger with `inTrigger: true` for `chosen()`; the check icon stays the select's, after the template. Add `cdkOptionTypeaheadLabel` bound to `option.label`. Component tokens: `--select-menu-min: 240px` (the raw value moves out of `LEGACY`), `--select-row` for 28 px from `--control-sm`. The styleguide's "Shared controls" gains a property select of people (faces, Unassigned first, search), of priorities (glyphs) and of sizes (chips, None first), each closed, focused, open, disabled with its reason and busy, at 340 and 320 px wide containers.

Edge cases this task pins: an option template with a face for a person without image; Unassigned (`value: null`) chosen and shown in the trigger by the template; one option; a 50-character Polish label ellipsized in the trigger and wrapping in the panel; the panel near the viewport's right edge at 390 px (the overlay flips or pushes, never scrolls sideways); type-ahead over templated options; `look="field"` unchanged in the connect page's expiry select.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && pnpm --filter @wilco/web build && pnpm --filter @wilco/e2e exec playwright test --project styleguide && pnpm --filter @wilco/e2e typecheck && pnpm run format:check`
Expected: all pass, no budget warning; state the initial bundle size before and after.

Browser check: `/styleguide` on `ng serve` in Chrome, light and dark, 1280 and 390 px, each property select against `issue-c-rail-*.png` frames 1 to 5 side by side; the keyboard alone (Tab to it, Enter, arrows, type-ahead "pi", Enter, Escape, focus back on the trigger); VoiceOver reads the trigger as "Assignee: Piotr, popup button" and an option as "Piotr, selected" or "not selected"; the connect page's expiry select looks and works as before (compare with a screenshot taken before the change).

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/ui/molecules/select.ts`, `select.spec.ts`, `apps/web/src/app/styleguide/**`, `e2e/styleguide/styleguide.spec.ts`, `scripts/tokens.test.mjs`. Suggested message: `feat(web): the select's property look and option template`.

---

### Task 4: Value labels, priority glyphs, face looks

**Files:**
- Create: `apps/web/src/app/ui/atoms/person-label.ts`, `status-label.ts`, `type-label.ts`, `priority-label.ts` (+ a `.spec.ts` each)
- Modify: `apps/web/src/app/ui/atoms/priority-glyph.ts`, `.html` (a glyph for medium, low and lowest as Task 1 draws; the `always` input stays and keeps its meaning: without it the list rows show only High and Highest, unless Task 1 draws all five in rows, which Task 12 then applies), `apps/web/src/app/issues/issue-page.html` and `activity-list.ts` (the `PRIORITY_NAMES` import), `apps/web/src/app/ui/atoms/face-index.ts` (+ `.spec.ts`), `face.ts`, `face.html` (+ `.spec.ts`) (the tone, the empty face), the styleguide

**Interfaces:**
- Consumes: `Face`, `StatusGlyph`, `TypeIcon`, `PriorityGlyph`, `hash`, `PRIORITY_NAMES` (moved: see below), Task 1's rail frame 3 and the dark frame 8 (face looks).
- Produces:

```ts
// ui/atoms/person-label.ts: face and name; null is "Unassigned" with the empty face (a dashed ring, decorative)
@Component({ selector: 'app-person-label' })
export class PersonLabel {
  readonly person = input.required<PersonRef | null>();
  readonly size = input<FaceSize>(20);
  readonly empty = input<string>($localize`Unassigned`); // the rail's Reporter never passes null
}
// ui/atoms/status-label.ts: glyph and name in one nowrap run, so they never split (audit 1.5)
export class StatusLabel { readonly status = input.required<{ name: string; color: string }>(); }
// ui/atoms/type-label.ts
export class TypeLabel { readonly type = input.required<{ name: string; icon: string }>(); }
// ui/atoms/priority-label.ts: glyph and the priority's name
export class PriorityLabel { readonly priority = input.required<Priority>(); }

// ui/atoms/face-index.ts
export function faceIndex(id: string): number;  // the drawing, hash mod 4 (unchanged)
export function faceTone(id: string): number;   // new: (hash div 4) mod 4, as tileLook's tone
```

`PRIORITY_NAMES` moves from `issues/priority-names.ts` to `ui/atoms/priority-label.ts` (exported), because an atom cannot import a feature; `issues/priority-names.ts` is deleted and its importers (`activity-list.ts`, and `issue-editor.ts` or `details-rail.ts` after Task 5) import it from the atom.

- [ ] **Step 1: Write the failing specs**

- `person-label.spec.ts`: `shows the face and the name`, `says Unassigned with the empty face for null`, `keeps a long name on its line with an ellipsis and the full name readable` (the name in the text, `title` not used), `has no image role of its own when the face is decorative`.
- `status-label.spec.ts`: `keeps a status glyph and its name on one line` (`white-space: nowrap` on the run, asserted by its class), `names nothing by colour alone` (the name is text).
- `type-label.spec.ts`, `priority-label.spec.ts`: `shows the glyph and the name for every value` (all five priorities, each with a glyph).
- `face-index.spec.ts` (added): `gives Anna K., Piotr, Jan S. and Tom R. four different looks` (the ids the fixtures use: the pair (drawing, tone) differs for each), `keeps a person's look stable`, `spreads 1 000 random ids over all 16 looks`.
- `face.spec.ts` (added): `paints the tone from faceTone independently of the drawing`, `draws the empty face for no person` (if the empty face is a `Face` state rather than `PersonLabel`'s own span: pick the smaller; the empty face has no person, so a span in `PersonLabel` is the default).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/ui/atoms/*.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

The labels are `display: inline-flex; align-items: center; gap: var(--space-8)` (the mockup's 8 px, audit 1.1), `min-inline-size: 0`, the name ellipsized. The face tone uses the existing `--face-N` and `--face-N-ink` tokens and `--face-N-shade` for tones 1, 2 and 4; tone 3 has no face shade (design system 5.1: the tile uses `--tile-3-shade`), so either the face reuses `--tile-3-shade` or Task 1 names a `--face-3-shade` value and this task adds it to all three colour blocks; a drawing in another drawing's tone is what Task 1 frame 8 approved; if a pair fails rule 8 contrast (ink on face), the token test says so and the controller re-draws that pair. Every new pair goes into token-test rule 8. Add each label, in every value and empty, to the styleguide's glyph section, and a row of 16 faces.

Edge cases this task pins: null person; a person with an image (the photo wins over the drawing and tone); a 100-character name; all eight status colours; an unknown priority string (the activity can carry an old value: falls back to the raw text without a glyph, as `PRIORITY_NAMES[x] ?? ''` does today); the rule face unchanged.

- [ ] **Step 4: Run the tests**

Run: as Task 3 Step 4.
Expected: all pass; the project list's face stack and the user menu's face change tone only for ids whose tone now differs (state which fixtures changed in the styleguide screenshots).

Browser check: `/styleguide` and the project list on `ng serve`, light and dark, 1280 and 390: the four invented people in four looks; every label against `issue-c-rail-*.png` frame 3; the issue page (unchanged otherwise) shows Tom R. and Anna K. differently in the activity.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/ui/atoms/**`, `apps/web/src/app/issues/{activity-list.ts,details-rail.ts,priority-names.ts}`, `apps/web/src/app/styleguide/**`, `scripts/tokens.test.mjs`. Suggested message: `feat(web): value labels, a glyph for every priority, sixteen face looks`.

---

### Task 5: Split the issue page, look unchanged

A pure refactor: after it, the rendered DOM of every state is the same as before (classes may move between components; text, roles, names, order and ids are the same), and `issue-page.spec.ts` passes **without an edit** (only its imports may change if a type moved).

**Files:**
- Create: `apps/web/src/app/issues/issue-editor.ts` (+ `.spec.ts`), `issue-header.ts`, `issue-title.ts`, `status-control.ts`, `description-card.ts`, `details-rail.ts`, `details-rail.html`, `labels-property.ts`, `activity-section.ts` (specs for the organisms come with their Beacon tasks; this task adds only `issue-editor.spec.ts`)
- Modify: `apps/web/src/app/issues/issue-page.ts`, `issue-page.html`

**Interfaces:**
- Consumes: `IssueStore` with `SaveOutcome` (Task 2), `SAVE_MESSAGES`, `isSaveMessage`, `SessionStore.person()`, `keepDraft`/`readDraft`/`dropDraft`, the current template and styles split by region.
- Produces:

```ts
// issues/issue-editor.ts: provided by IssuePage; no DOM, no toasts, no router.
export type EditResult = SaveOutcome | { ok: true; closed: true }; // closed: nothing to save, the editor just closed
@Injectable()
export class IssueEditor {
  /** Starts a fresh visit: closes every editor, forgets the in-flight guards, then loads; reopens a stored description draft. */
  open(key: string): Promise<void>;
  // The editor owns `visit`: every method answers { ok: false, reason: 'dropped' } for a visit that ended, so the page never compares visits.
  readonly draftOpen: Signal<boolean>;                  // a title, labels, description or move draft is open

  readonly editingTitle: Signal<boolean>;
  readonly titleDraft: Signal<string>;
  editTitle(title: string): void;
  saveTitle(typed: string): Promise<EditResult | null>; // null: already saving, or not editing (Enter then blur)
  closeTitle(): void;

  readonly labelsDraft: Signal<string | null>;
  readonly labelsError: Signal<string>;
  typeLabels(typed: string): void;
  saveLabels(): Promise<EditResult | 'invalid' | null>; // 'invalid': the page focuses the field
  cancelLabels(): void;

  readonly editingDescription: Signal<boolean>;
  readonly descriptionDraft: Signal<string>;
  editDescription(description: string): void;
  typeDescription(text: string): void;                  // also keeps the stored draft
  saveDescription(): Promise<EditResult | null>;
  closeDescription(): void;                             // also drops the stored draft

  readonly moving: Signal<Status | null>;
  readonly panels: Signal<readonly Status[]>;           // [moving] or []: a fresh panel per status
  startMove(target: Status): void;
  move(target: Status, extra: { resolution?: string; note?: string }): Promise<EditResult | null>; // closes its own panel when saved or no longer reachable
  closeMove(): void;

  pick(change: Omit<UpdateIssue, 'version'>): Promise<EditResult>; // the rail's pickers; nothing sent when the value is unchanged
}

// The organisms (inputs and outputs only; each has a focus() method the page calls after a close):
// IssueHeader: issue, canUpdate, canMove, statuses, editingTitle, titleDraft; outputs editTitle, saveTitle {typed, back}, closeTitle {back}, startMove(Status)
// IssueTitle: title, canEdit, editing, draft; outputs edit, save {typed, back}, close {back}; focus() on the button
// StatusControl: status, transitions, statuses, canMove; output picked(Status); focus() on the pill
// DescriptionCard: description, canEdit, editing, draft; outputs edit, typed(string), save, close; focus() on Edit
// DetailsRail: issue, project, people, canUpdate, labelsDraft, labelsError; outputs changed(Omit<UpdateIssue,'version'>), labelsTyped(string), labelsSave(void), labelsCancel(void); focusLabels()
// ActivitySection: entries, statuses, hasMore; output more
```

The page keeps: `key`, `retry`, `canUpdate`, `canMove`, the toasts (`settle`, `afterSave`, `more`), and focus (`viewChild` of each organism, `afterNextRender` then `part.focus()`): after Enter in the title, after a closed description, after a closed move panel (on the status pill), and the labels field after an invalid list. The ids `title-button`, `title-input`, `status-button`, `description-edit`, `description-input` stay on the same elements (the spec does not read them, but the flows' screenshots and the styleguide may; they become each organism's own, unique per page).

- [ ] **Step 1: Write the failing spec**

`issue-editor.spec.ts`, with a fake server as `issue.store.spec.ts` uses: `saves the title once for Enter then blur`, `answers closed and sends nothing for an unchanged or blank title`, `keeps the title draft open after a conflict`, `keeps the labels draft until it is saved, and answers invalid for 21 labels or one of 51 characters without sending`, `sends no labels change when the list is the same after trimming and de-duplicating`, `keeps and drops the stored description draft`, `reopens a stored draft on open only for its person, a ready issue and a person who may update`, `moves once for two presses`, `closes only its own move panel, also when the move is no longer reachable`, `ignores every answer of a visit that ended`, `says a draft is open while any of the four is`.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/issue-editor.spec.ts'`
Expected: FAIL (no file).

- [ ] **Step 3: Implement**

Move the code; do not rewrite it. Each method body of `IssuePage` lines 256 to 475 moves into `IssueEditor` with its comment; Task 2's `settle` moves with it: the editor turns a store outcome of an ended visit into `dropped`, and the page shows `SAVE_MESSAGES[reason]` for every refusal but `dropped`. The template regions move into the organisms with their styles (each component style under 4 kB). `canUpdate` for the reopened draft: the editor gets it as a parameter of `open(key, mayUpdate: () => boolean)`, so it does not read the session's rights itself (M6 Task 12 changes where that function reads from, not the editor). `labels`' field reference: the page focuses through `rail.focusLabels()` when the editor answers `'invalid'`.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm --filter @wilco/web build && pnpm run test:tokens && node --test scripts/ui-boundaries.test.mjs && pnpm run e2e && pnpm run format:check`
Expected: all pass; `git diff --stat apps/web/src/app/issues/issue-page.spec.ts` shows no change (or imports only); `issue-page.ts` under 150 lines; `pnpm run e2e` passes the flows untouched.

Browser check: the issue page on the dev stack at 1280 and 390, light and dark, compared pixel for pixel with screenshots taken before the change (the audit's `issue-*` shots or fresh ones from the same seed): no visible difference. Keyboard: the same Tab order as audit 1.8.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/**`. Suggested message: `refactor(web): split the issue page into an editor and presentational parts`.

---

### Task 6: The page layout, the header and the status control in Beacon

**Files:**
- Modify: `apps/web/src/app/issues/issue-page.ts`, `.html` (the grid of decision 9), `issue-header.ts`, `issue-title.ts`, `status-control.ts` (+ a `.spec.ts` each), `apps/web/src/styles/tokens.css` (`--rail-width-compact`, and the title's display size if Task 1 chose 36/38: `--fs-display-issue`, `--lh-display-issue` in the scale block)

**Interfaces:**
- Consumes: Task 1 `issue-c-*` frames 1 to 4 and 390, `IssueKey` (`size="sm"`), `TypeIcon`, `PersonLabel`, `StatusLabel`, `MenuPanel`, `MenuItem`, `MENU_POSITIONS`, `CdkMenu`, `CdkMenuTrigger`, `ButtonDirective`, `Icon`.
- Produces: no new API beyond Task 5's. `StatusControl` renders `button[appButton="line"][size="md"]` with `[cdkMenuTriggerFor]`, the glyph, the name and `app-icon name="chevron-down" [size]="10"` (`aria-hidden`), the menu `div[appMenuPanel][cdkMenu]` with a group label as Task 1 draws (`role="group"` with `aria-label` "Move to", or a heading inside the panel outside the menu role), each transition `button[appMenuItem][cdkMenuItem]` with the target's `StatusLabel`.

- [ ] **Step 1: Write the failing specs**

- `issue-title.spec.ts`: `is a button inside the h1 for a person who may edit, text otherwise`, `opens the field with the title selected and the heading's type`, `emits save with back for Enter and without for a blur, close for Escape`.
- `status-control.spec.ts`: `is named by the status alone, its chevron hidden` (the accessible name is exactly "To do", decision 3), `lists only the transitions the workflow allows, as menu items with their target's glyph and name`, `emits picked with the target status`, `is a plain label without a ring for a person who may not move it`, `returns focus to the pill on Escape`.
- `issue-header.spec.ts`: `shows the type icon, the key at sm with its quiet prefix, the title, the status and who it is assigned to`, `says Assigned to Unassigned with the empty face`.
- `issue-page.spec.ts` (added, layout): `puts Details right after the header in the page's order` (the `aside` follows the header and precedes the description in DOM order), `keeps one h1 in every state`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/*.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To Task 1's frames. Rhythm by the mockup (audit 1.3, 1.5): key line 20 high; title `--space-10` under it; status row `--space-16` under the title, items `--space-12` apart, 13 px; description card `--space-28` under the status row (the move panel, when open, sits between them with the same 28); Activity `--space-36` under the description. The flat `gap: var(--space-12)` of `.main` goes. The grid of decision 9 with `--space-32` gap; `--rail-width-compact` between 900 and 1280. The status pill's padding `0 var(--space-12) 0 var(--space-11)` is not on the scale: use `0 var(--space-12) 0 var(--space-10)` unless Task 1 drew 11 on purpose (then a component token `--status-pill-pad-start`). The menu's positions are `MENU_POSITIONS` (under the pill, start-aligned in the main column).

Edge cases this task pins: a 160-character title at 1280 (three lines at most at 36/38, or as drawn) and 390; a title being edited at 390 (the field wraps? it is one line: it scrolls inside itself, as a text field does); no transitions (the pill still opens a menu with "No moves from here." as a disabled item, or is a plain label: Task 1 decides, default the plain label); a 10-character key; the read-only status.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @wilco/web test && pnpm --filter @wilco/web lint && pnpm run test:tokens && pnpm --filter @wilco/web build && pnpm run e2e && pnpm run format:check`
Expected: all pass; `issue-history.spec.ts` unchanged and green; the initial bundle unchanged (the issue page is lazy; state its chunk size before and after).

Browser check: `/issues/HRB-1` and `/issues/HRB-3` (long title, nothing assigned) on the dev stack and then on port 3000, light and dark, 1280, 1024 and 390, side by side with `issue-c-*.png` frames 1 to 4 and `issue-c-390-*.png`; keyboard: Tab from the top bar reaches the title, the status pill, then the rail's first control; Enter on the pill opens the menu with focus on the first transition; Escape returns to the pill; reduced motion on: the menu appears without movement.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/**`, `apps/web/src/styles/tokens.css`, `scripts/tokens.test.mjs`. Suggested message: `feat(web): the issue page's layout, header and status control in Beacon`.

---

### Task 7: The Details rail in Beacon

**Files:**
- Create: `apps/web/src/app/issues/property-options.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/issues/details-rail.ts`, `details-rail.html`, `labels-property.ts` (+ a `.spec.ts` each), `apps/web/src/app/ui/molecules/form-field.ts` (+ `.spec.ts`: `hideLabel = input(false, { transform: booleanAttribute })`, the label kept for the name and `tw:sr-only`, so the rail's Labels field is named "Labels" without a second visible label beside the row's `dt`), `issue-page.spec.ts` (only the cases named below), `scripts/tokens.test.mjs` (`LEGACY` down)

**Interfaces:**
- Consumes: `Select` with `look="property"`, `searchable`, `searchLabel`, `label`, `appSelectOption` (Task 3), `PersonLabel`, `TypeLabel`, `PriorityLabel`, `StatusLabel`, `SizeChip`, `Chip`, `FormField`, `InputDirective`, `ButtonDirective`, `Icon` (`pen`), Task 1 `issue-c-rail-*` frames 1 to 8.
- Produces:

```ts
// issues/property-options.ts: pure, unit-tested; what each picker offers, in order
export type PersonOption = SelectOption<string | null> & { person: PersonRef | null };
export function assigneeOptions(people: readonly PersonRef[]): PersonOption[];        // Unassigned (null) first, then people by the order the store gives
export function typeOptions(types: readonly IssueType[]): (SelectOption<string> & { type: IssueType })[];
export function priorityOptions(): (SelectOption<Priority> & { priority: Priority })[]; // Highest to Lowest
export function sizeOptions(): SelectOption<Size | null>[];                            // None (null) first, then XS to XL

// DetailsRail (inputs as Task 5); its one output for the pickers:
readonly changed = output<Omit<UpdateIssue, 'version'>>(); // { assigneeId } | { typeId } | { priority } | { size }; emitted only when the value differs
```

The rail is `aside[aria-labelledby="details-heading"]` with `h2` "Details" and a `dl` of rows; each row is a `div` with `dt` and `dd` (valid inside `dl`), on a grid of `var(--rail-label) minmax(0, 1fr)`, rows `minmax(var(--rail-row), auto)`, 13/18, the heading `margin: 0 0 var(--space-10)`. Status is read-only (`StatusLabel`: the control is the header's pill). Assignee: `app-select look="property" searchable searchLabel="Find a person" [label]="names().assignee"` over `assigneeOptions`, template `PersonLabel` at 20. Reporter: `PersonLabel` read-only. Type, Priority, Size: property selects with `TypeLabel`, `PriorityLabel`, `SizeChip` (None as text in `--text3`) templates. Labels: `LabelsProperty` (decision 10). Created: `<time>` with the date in mono 11 through the `.wl-mono`-free style of the atom or a component class (the legacy `.mono` goes). A person who may not update sees the same rows with labels instead of selects (no chevrons).

- [ ] **Step 1: Write the failing specs**

- `property-options.spec.ts`: `puts Unassigned first and keeps the people's order`, `lists the five priorities from highest`, `puts None first among the sizes`, `labels every option with the words the trigger's name uses`.
- `details-rail.spec.ts`: `lists the rows in the mockup's order with their values`, `names each control after its field and value` (moved from the page spec's screen-reader case, which keeps passing too), `emits changed only for a different value`, `offers the people with search, Unassigned first, the chosen one selected`, `shows plain values without controls for a person who may not update`, `ellipsizes a long value and keeps it whole in the name`.
- `form-field.spec.ts` (added): `hides its label visually and keeps it as the control's name`.
- `labels-property.spec.ts`: `shows the labels as chips and None when there are none`, `opens the field in place with the labels joined by commas, focused`, `emits typed, save on Enter and on leaving, cancel on Escape`, `shows the error under the field through the form field, not a live region of its own`, `keeps a 50-character label whole in its chip's name`.
- `issue-page.spec.ts`, the cases that change and why (decision 4, decision 10):
  - `sets the assignee and the priority from the rail, and edits the labels`: the rail's menus are listboxes: read `[role="option"]` and `aria-selected` instead of `[role="menuitemradio"]` and `aria-checked`; the labels field appears after a click on "Edit labels". The writes asserted are the same, byte for byte.
  - `keeps the labels being typed when somebody else changed the issue first, until Escape` and `says what is wrong with too many or too long labels, and sends nothing`: the same extra click to open the field; the assertions on writes, the error sentence and the kept draft are unchanged.
  - `lists the details in the rail`: the Labels row's value is now its chips and the Edit labels control, read as text ("auth tablet Edit labels"); the other seven rows are unchanged.
  - `says nothing is described, and that the details are empty, when they are`: the empty labels are the text "None" (and Edit labels) instead of an empty field's value; Task 8 changes the same case's description query.
  - `names each button of the rail after its field and value`: the helper reads each button's accessible name (`aria-label`, else its text), and the list gains "Edit labels" after "Size: M" (and after "Size: None").
  - The shared helpers `menu()` and `menuItems()` stay for the status menu; a new `options()` helper reads the open listbox in the overlay container.
  No other case of the page spec changes; the writes every case asserts stay byte for byte.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/*.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To Task 1's rail frames and the contracts above. `names()` (today's `railNames`) moves into the rail. The pickers emit `changed`; the page passes it to `editor.pick(change)` and settles the outcome. The panel of every picker opens inside the rail (decision 5); the open panel covers the rows below with `--menu-shadow`. Component tokens `--rail-label: 96px`, `--rail-row: var(--control-sm)`. The two hand-written `[attr.aria-describedby]` and `[attr.aria-live]` of Labels go (rule 9's `LEGACY` count down by one). Faces in the rail at 20 (audit 1.1).

Edge cases this task pins: no people loaded (the assignee picker offers Unassigned only, as today when `/users` fails); a person disabled after the page loaded (they stay the assignee shown; the picker no longer lists them: unchanged store behaviour); search with no match ("Nobody matches "xyz"."); a type removed from the project (the issue's type still shows); 20 labels wrapping in the cell; a label with a comma cannot be typed (the field splits on commas: unchanged, say so in the field's hint if Task 1 draws one); 390 px: the panel within the viewport; the read-only rail.

- [ ] **Step 4: Run the tests**

Run: as Task 6 Step 4, plus `pnpm --filter @wilco/e2e exec playwright test --project styleguide`.
Expected: all pass; `LEGACY` lower than after Task 6 by the rail's raw values and one `aria-describedby`.

Browser check: `/issues/HRB-1` (full) and `/issues/HRB-3` (empty values) on port 3000, light and dark, 1280, 1024 and 390, side by side with every `issue-c-rail-*.png` frame; with the keyboard alone, set the assignee by search ("pi", Arrow Down, Enter), the priority by type-ahead, the size to None, and edit the labels (Enter saves, Escape cancels, 21 labels show the error and focus the field); VoiceOver reads each trigger as "Assignee: Piotr, popup button"; with two tabs, a conflict on the priority shows the toast and the rail shows the server's value.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/**`, `apps/web/src/app/ui/molecules/form-field*`, `scripts/tokens.test.mjs`. Suggested message: `feat(web): the issue page's Details rail with property pickers and label chips`.

---

### Task 8: The description card and Markdown in Beacon

**Files:**
- Modify: `apps/web/src/app/issues/description-card.ts` (+ `.spec.ts`), `issue-page.spec.ts` (the one case named below), `apps/web/src/styles/prose.css`, `apps/web/src/app/issues/markdown.ts` (+ `.spec.ts`), `markdown-view.spec.ts` (added cases)

**Interfaces:**
- Consumes: Task 1 `issue-c-*` frames 1, 6 and 7, `InputDirective`, `ButtonDirective`, `CheckboxDirective`'s look (`ui/atoms/checkbox.css`, class `wl-checkbox`: the sanitizer's checkbox gets that class, since a directive cannot attach to sanitized HTML), the `--measure-prose` token (760 px; add it to the scale block if missing).
- Produces: `markdown.ts` renders GFM task items as a read-only box on a `span` (`class="wl-checkbox wl-checkbox--disabled"`, plus `wl-checkbox--checked` for `[x]`, `role="img"` named "Done" or "Not done") inside `li.task`, every `pre` with `tabindex="0"` (design system 10: axe `scrollable-region-focusable`), and headings two levels down (`#` is an h3 under the card's h2, so the page keeps one h1); nothing else in the allow-list changes. Corrected in the implementation: Angular's sanitizer drops `input`, `disabled`, `checked` and `id`, so a native checkbox never reaches the page (and an unlabelled one would fail axe); `class`, `role`, `aria-*` and `tabindex` pass.

- [ ] **Step 1: Write the failing specs**

- `markdown.spec.ts` (added): `renders a task item as a disabled checkbox, checked for [x]` (built as `keeps the state of a task list as the name of its box …`, see Produces), `lets no other input or attribute through` (an `<input type="text">`, `onclick`, `type="checkbox"` without `disabled` written by hand in the source: all removed or forced disabled), `makes a code block focusable so a keyboard can scroll it`.
- `issue-page.spec.ts`, the one case that changes: `says nothing is described, and that the details are empty, when they are` reads the empty sentence from `app-description-card p` instead of `section.card p` (the legacy `.card` class goes); its expected values are unchanged.
- `description-card.spec.ts`: `shows the heading, the Markdown and Edit for a person who may edit`, `says No description. when there is none`, `swaps to the editor with the draft and emits typed, save and close`, `closes on Escape`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/{markdown,markdown-view,description-card}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

Card: `--radius-card` (or 12 as Task 1 rules), padding `var(--space-18) var(--space-24) var(--space-22)` (22 is off the scale: `--space-20` unless Task 1 drew 22 on purpose), heading 14/20 600 `margin: 0 0 var(--space-8)`, Edit as Task 1 draws. `prose.css`: h1 to h3 at `--fs-body`/`--lh-body` 600, `margin: var(--space-18) 0 var(--space-6)` (audit 1.4); paragraphs and lists `max-inline-size: var(--measure-prose)`; inline code `--fs-mono-md`, `--stretch-mono`, padding `0 var(--space-4)`, `--radius-xs`, `--field` fill; a quote with a left rule (not the activity note's fill); `pre` scrolls inside itself with the inset focus ring. Mark every app-designed choice (quote, task items, inline code) in the PR.

Edge cases this task pins: a description of 50 000 characters (the editor's limit); a line of 400 characters in a code block at 390 px (no page scroll, the block scrolls); nested lists; a heading level 1 inside the description never larger than the card's heading; a task list with 30 items; a link with a long URL wrapping; the draft restored after a reload (unchanged behaviour, new look).

- [ ] **Step 4: Run the tests**

Run: as Task 6 Step 4.
Expected: all pass.

Browser check: `/issues/HRB-1` (the Markdown with every element) and `/issues/HRB-3` (empty), light and dark, 1280 and 390, against `issue-c-*.png` frames 6 and 7; Tab reaches a scrolling code block and arrows scroll it; editing with the keyboard (Edit, type, Escape, Edit, type, reload the page: the draft is back, Save).

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/{description-card*,markdown*}`, `apps/web/src/styles/prose.css`, `apps/web/src/styles/tokens.css`. Suggested message: `feat(web): the description card and Markdown in Beacon, task items and focusable code`.

---

### Task 9: The activity in Beacon

**Files:**
- Modify: `apps/web/src/app/issues/activity-section.ts` (+ `.spec.ts`), `activity-list.ts`, `activity-list.html` (+ `.spec.ts`)

**Interfaces:**
- Consumes: Task 1 `issue-c-*` frames 1 and 3, `PersonLabel` (or `Face` at 24 with `--face-edge`), `StatusLabel`, `PriorityLabel`, `SizeChip`, `LinkDirective`.
- Produces: no API change; `ActivityList` keeps `entries` and `statuses` and `ol[aria-label="Activity"]`; `ActivitySection` renders `h2` "Activity" (16/22), the lead (13/18 `--text2`, not `.wl-lead`), the card and "Show earlier changes" as a `button[appLink]` inside the card's foot (no number, rule "No totals").

- [ ] **Step 1: Write the failing specs**

- `activity-list.spec.ts` (added): `keeps a status glyph and its name on one line`, `shows the verb in the quiet colour and the actor and values in the text colour` (by class), `puts the time in its own column`, `shows a changed assignee, priority and size with their faces, glyphs and chips` (the field changes of audit 1.5, as Task 1 draws), `indents a second change of the same save under the first`. The four existing cases pass unchanged. The page spec's `lines()` helper reads `ol[aria-label="Activity"] .line`: each change's sentence keeps a `.line` element holding the sentence alone (the time column and the channel sit outside it), so `issue-page.spec.ts` does not change.
- `activity-section.spec.ts`: `shows the heading, the lead and the list`, `offers Show earlier changes inside the card only while there are more, without a number`, `emits more once per press`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/activity-*.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

Rows padding `var(--space-14) var(--space-20)`, gap `--space-12`, face 24 with the `--face-edge` ring, an inset divider; the sentence: actor 600 `--text`, verb `--text2`, status names 550 `--text`, the glyph `--space-4` before the name inside one nowrap run (`StatusLabel`); channel 12 `--text3` `--space-8` after; time in a right column, mono 11 `--text3`, nowrap, top-aligned; the note inside the body column (`--canvas`, `--radius-md`, padding `var(--space-10) var(--space-14)`, 14/20). At 390 the time moves under the sentence with the channel, never orphaned. `.card` legacy class goes from the section.

Edge cases this task pins: a 2 000-character note; a save with five changes; the System actor; a change made over MCP with a client name (unchanged text, M5 Task 18); an entry whose status is no longer in the workflow; an empty history (cannot happen after create, but render nothing without a crash); "Show earlier changes" failing (the page's toast, unchanged).

- [ ] **Step 4: Run the tests**

Run: as Task 6 Step 4.
Expected: all pass; `issue-history.spec.ts`'s activity assertions unchanged and green.

Browser check: `/issues/HRB-1` with its transitions and field changes, light and dark, 1280 and 390, against `issue-c-*.png` frames 1 and 3; "Show earlier changes" with the keyboard; no glyph split from its name at 390.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/activity-*`. Suggested message: `feat(web): the issue activity in Beacon`.

---

### Task 10: The move panel in Beacon

**Files:**
- Modify: `apps/web/src/app/issues/move-panel.ts`, `move-panel.html` (+ `.spec.ts`), `scripts/tokens.test.mjs`; when Task 1 picks radio tiles, also `apps/web/src/app/ui/molecules/radio-tiles.ts` (+ `.spec.ts`: `error = input<string | null>(null)`, shown under the group with `--danger-text`, named in the fieldset's `aria-describedby` and `aria-invalid`, not a live region, and a `focus()` that focuses the checked or first radio, as the form field's contract). The page spec does not change: its queries (`app-move-panel h2`, `app-move-panel button`, `app-move-panel input[value=…]`, `app-move-panel textarea`) hold wherever the panel sits.

**Interfaces:**
- Consumes: Task 1 `issue-c-*` frame 5, `RadioTiles` and `RadioTile` or the plain radio of controls frame 10 (Task 1 decides), `FormField`, `InputDirective`, `ButtonDirective`, `StatusLabel`, the enter and exit motion (`wl-enter`, `animate.leave`).
- Produces: unchanged API (`status`, `confirmed`, `cancelled`, Escape cancels, the first field focused on open). With radio tiles, the resolution error goes through `RadioTiles`' new `error` instead of the hand-written `aria-describedby` and `aria-live` (rule 9's `LEGACY` down by one). With plain radios (no `ui/` group part exists for them), the panel keeps its hand-written wiring and its `LEGACY` entry, and the PR says so; building a radio-group molecule for one user is not worth it.

- [ ] **Step 1: Write the failing specs**

- `move-panel.spec.ts` (added): `names each resolution radio by its option` (the flow's `radio 'Duplicate'`), `labels the note Note (optional)`, `says Choose a resolution. on the group and focuses its first radio`, `enters and leaves with the panel motion` (the class, not the animation). The three existing cases pass unchanged.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/move-panel.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To Task 1's frame 5. If the resolution is radio tiles, `RadioTiles` with `legend` "Resolution" and a tile per option (heading the option, no body); otherwise native radios with the checkbox's sibling look (component token `--radio-box`, the 18 px of `LEGACY` replaced). The note keeps `app-form-field` "Note" optional with `resize: none` or vertical only as drawn. The panel enters with `wl-enter` and leaves at once, as frame 12 draws and the mockup critique settled (corrected in the implementation: an exit motion would keep the old panel in the flow beside a fresh one when another status is picked); the description below does not jump (the panel is in the flow: it animates only opacity and transform, never `height`). As built: the panel sits in the header's column 24 under the status row (frames 12 and 22), not in the body; the tiles carry the resolution's name only (the API sends no help line, so frame 12's lines are not built); `RadioTiles` gained the public tokens `--radio-tiles-gap`, `--radio-tile-pad`, `--radio-tile-heading-size`, `--radio-tile-heading-line` and the radio atom `--radio-box`, and the input atom `--input-resize`.

Edge cases this task pins: a status with nine resolutions wrapping at 390 px; a 60-character resolution; Escape inside the note; a refused move keeping the note and the chosen resolution (unchanged, pinned by the page spec); two panels in a row for two statuses (a fresh panel each time).

- [ ] **Step 4: Run the tests**

Run: as Task 6 Step 4.
Expected: all pass; the flow's move to Closed with Duplicate and a note is green.

Browser check: move HRB-2 to Closed with the keyboard alone (pill, Enter, arrows to Closed, Enter, the first radio focused, Space, Tab to the note, Tab to Move, Enter); Move without a resolution shows the error and focuses the group; light and dark, 1280 and 390, against frame 5; reduced motion on.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/move-panel*`, `apps/web/src/app/ui/molecules/radio-tiles*` (if changed), `scripts/tokens.test.mjs`. Suggested message: `feat(web): the move panel in Beacon`.

---

### Task 11: The issue page's states

**Files:**
- Create: `apps/web/src/app/issues/issue-skeleton.ts` (+ `.spec.ts`), and for the banner (Task 11a, folded in here: the owner's default is the banner) `apps/web/src/app/issues/conflict-banner.ts` (+ `.spec.ts`)
- Modify: `apps/web/src/app/issues/issue-page.ts`, `issue-page.html`, `issue-page.spec.ts` (added cases, and the three conflict cases named below), `apps/web/src/app/ui/molecules/page-state.ts` (+ `.spec.ts`: `look = input<'plain' | 'framed'>('plain')`, frames 01 to 08), `apps/web/src/app/ui/atoms/mark.ts` (+ `.spec.ts`: `tone = input<'accent' | 'quiet'>('accent')`), `apps/web/src/app/ui/atoms/icon.ts` (`warning`, frame 20), the styleguide (the framed samples, the quiet mark, the tiles' error) and `e2e/styleguide/samples.ts`

Task 11a (decision 13, the banner): `ConflictBanner` above the header (in the header's column, 20 above the key line), `role="alert"` on the sentence, a warning sign in `--chip-warn`, Dismiss (`line` `sm`), entering with `wl-enter`. Only `reason === 'conflict'` goes to it; `gone`, `forbidden` and `not_saved` stay toasts. It goes on Dismiss (focus to the h1), on a save that worked while no draft is open, when the draft that was open when it came closes, on `forbidden` and on another key. The sentence stays the pinned one (decision 7), not frame 20's new copy. `issue-page.spec.ts` cases that change, because they read the conflict sentence from the toast: `keeps the description being written when somebody else changed the issue first, and saves it once`, `keeps the title being typed when somebody else changed the issue first, and saves it again`, and `keeps the conflict toast while a refused draft is still open` (renamed `keeps the conflict banner …`); each now reads the banner, the writes are unchanged.

**Interfaces:**
- Consumes: `PageState` (its loading slot for a page-shaped placeholder), `.wl-skeleton`, Task 1 `issue-c-states-*`.
- Produces: `IssueSkeleton` (presentational, `aria-hidden`), the issue page's loading shape: key line, title bar, status pill, the rail's rows at the rail's width, two activity rows, on the page grid so nothing jumps when the issue arrives.

- [ ] **Step 1: Write the failing specs**

- `issue-page.spec.ts` (added): `shows the issue's skeleton while loading, hidden from screen readers, with the status sentence`, `shows the read-only page without a single control for a person who may not change issues` (no `button` in the rail or the description, the status as a label; extends "stays as it reads for a person who may not change issues"). The existing state cases ("shows a heading and says it is loading …", "says the issue could not be loaded …", "keeps focus on Try again …", "says when the issue is not there") pass unchanged.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/issue-page.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To Task 1's states frames. The skeleton waits `--delay-busy` before it shows (the `.wl-skeleton` rule), and the issue fades in after it as the project list's rows do (design system 4.2 list fade; opacity only).

Edge cases this task pins: a load faster than `--delay-busy` (no skeleton flash); Try again busy keeps the failed state (unchanged); a missing issue at 390.

- [ ] **Step 4: Run the tests**

Run: as Task 6 Step 4.
Expected: all pass.

Browser check: with the network throttled in DevTools ("Slow 4G"), open `/issues/HRB-1`: the skeleton after 300 ms, the page without a jump; stop the API container briefly is not allowed in this environment, so check failed and missing through `/issues/HRB-999` (missing) and the styleguide's `failed` sample; light and dark, 1280 and 390, against `issue-c-states-*.png`.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/{issue-skeleton.ts,issue-page.html,issue-page.spec.ts}`. Suggested message: `feat(web): the issue page's loading shape and states in Beacon`.

---

### Task 12: The issue list in Beacon

**Files:**
- Create: `apps/web/src/app/issues/issue-list.ts`, `issue-row.ts` (+ a `.spec.ts` each)
- Modify: `apps/web/src/app/issues/issue-list-page.ts`, `.html` (+ `.spec.ts`: only the cases named below)

**Interfaces:**
- Consumes: `.wl-list`, `.wl-row`, `ListRow` (`a[appListRow]`, `ui/molecules/list-row.ts`), `IssueKey` (`sm`), `TypeIcon`, `StatusLabel`, `PriorityGlyph`, `SizeChip`, `PersonLabel` or `Face` (22, the empty face), `EmptyState`, `PageState`, `LinkDirective`, Task 1 `issue-list-c-*`.
- Produces:

```ts
// issues/issue-list.ts: presentational; null items draw skeleton rows of the same grid (as ProjectList)
@Component({ selector: 'app-issue-list' })
export class IssueList {
  readonly items = input.required<readonly IssueListItem[] | null>();
  readonly hasMore = input(false);
  readonly stagger = input(false);
  readonly more = output<void>();
}
// issues/issue-row.ts: the cells of one row with display: contents on the list's named grid areas; its name is the link
@Component({ selector: 'app-issue-row' })
export class IssueRow { readonly item = input.required<IssueListItem>(); }
```

The list is `ul.wl-list[aria-label="Issues"]` of `li.wl-row` (design system 5.2 allows `li.wl-row` in `ul.wl-list`; the token row does it), so the page spec's `ul[aria-label="Issues"] > li` queries keep working. The link (`a[appListRow]`) wraps the key and the title (decision 3: its name is "FLT-1 Sign-in loop on tablets"), stretched over the row, described by the status, priority, size and assignee cells. The grid's columns are fixed so every row lines up (audit 3 "Status column"); at 390 the columns Task 1 drops are `display: none` on their cells and the title gets two lines.

- [ ] **Step 1: Write the failing specs**

- `issue-row.spec.ts`: `names the row's link by its key and title`, `describes the link by its status, priority, size and assignee`, `draws the empty face for no assignee and nothing for no size`, `keeps a 160-character title whole in the name`.
- `issue-list.spec.ts`: `lines the columns up on one grid`, `draws skeleton rows while the items are null`, `offers Show more inside the card foot without a number and emits more`, `fades the rows in only after a skeleton`.
- `issue-list-page.spec.ts`: `shows one row per issue with its type, key, title, status, priority, size and assignee` passes unchanged if Task 1 keeps the status column and shows priority glyphs only for High and Highest in rows; if Task 1 drops the status column, the expected row texts lose the status names, and if it draws all five priority glyphs in rows, the last assertion (no glyph for Done's medium priority) flips: name the flip in the PR; `says it has no issues with the sentence whole and the empty state's heading` (new); the add, paging, late-answer, retry and state cases pass unchanged.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @wilco/web test --include='src/app/issues/issue-{list,row,list-page}.spec.ts'`
Expected: FAIL.

- [ ] **Step 3: Implement**

To Task 1's list frames. The page keeps the container's logic (quick-add, `added`, `busy`, retry, `more`) and renders `app-issue-list` inside `PageState`'s loading slot with `[items]="null"` while loading, so the skeleton has the list's shape. The empty states use `app-empty-state` with the lead whole (decision 3). The legacy `ul.card` and its row styles go; the quick-add's raw 360 px becomes a component token `--quick-add-width`.

Edge cases this task pins: one issue, fifty, a page appended by Show more without a jump; a new issue inserted in front of the done ones (unchanged store behaviour); every priority, size and assignee empty; a 10-character key; 390 px with a 160-character title (two lines, ellipsis); keyboard: every row one Tab stop, the inset ring, Enter opens the issue.

- [ ] **Step 4: Run the tests**

Run: as Task 6 Step 4, plus `pnpm --filter @wilco/e2e exec playwright test --project styleguide`.
Expected: all pass; `issue-history.spec.ts` (the `link /KEY-1/` and the empty sentence) unchanged and green.

Browser check: `/projects/HRB` (nine issues), a fresh project (empty), and a slow load (skeleton) on port 3000, light and dark, 1280 and 390, side by side with `issue-list-c-*.png`; the keyboard alone from quick-add through the rows; VoiceOver reads a row as "HRB-1 Sign-in loop on tablets, link" followed by its description.

- [ ] **Step 5: Checkpoint**

Files: `apps/web/src/app/issues/{issue-list*,issue-row*}`, `scripts/tokens.test.mjs`. Suggested message: `feat(web): the issue list in Beacon`.

---

### Task 13: Flows and the styleguide

**Files:**
- Create: `e2e/flows/issue-details.spec.ts`
- Modify: `apps/web/src/app/styleguide/**` (an "Issue parts" section: value labels, the rail with every row in every state, a status control with its menu, the move panel, issue rows; invented data), `e2e/styleguide/styleguide.spec.ts`, `e2e/styleguide/keyboard-and-narrow.spec.ts` (the new section's stops)

- [ ] **Step 1: Write the flow**

`issue-details.spec.ts` (run-unique project key, as the other flows; Anna K. signs in with the dev form): creates an issue, opens it; with the keyboard alone sets the assignee by search (Tab to the Assignee trigger, Enter, type "Anna", Arrow Down, Enter: the trigger's name becomes "Assignee: Anna K." and focus is on it), the priority by type-ahead ("lo", Enter), the size to None, edits the labels ("Edit labels", type "auth, sso", Enter: two chips); reloads and finds the same values; Escape on an open picker closes it and leaves the value; at 390 × 844 the Details heading is above the Description heading on the page and `document.documentElement.scrollWidth <= 390`; axe (WCAG 2.2 AA tags) clean with a picker open, in light and dark.

- [ ] **Step 2: Run it**

Run: `pnpm run e2e`
Expected: the existing flows pass unchanged and the new flow passes.

- [ ] **Step 3: The styleguide**

Every new part in every state of Task 1 (with `NOW` fixed), scanned with axe in both themes with a property select open, the keyboard walk covering the new stops, the 390 check, screenshots saved as report artefacts.

Run: `pnpm --filter @wilco/e2e exec playwright test --project styleguide && pnpm --filter @wilco/e2e typecheck && pnpm run format:check`
Expected: all pass.

- [ ] **Step 4: Checkpoint**

Files: `e2e/**`, `apps/web/src/app/styleguide/**`. Suggested message: `test(e2e): the issue Details rail with the keyboard, and the issue parts in the styleguide`.

---

### Task 14: Design system, spec and the milestone 6 plan

**Files:**
- Modify: `docs/design/design-system.md`, `docs/superpowers/specs/2026-11-19-wilco-design.md` (only if a sentence about the issue page or list no longer holds), `docs/superpowers/plans/2026-11-21-wilco-m6-access-people-filters.md`, `README.md` (only if it describes the issue page's look)

- [ ] **Step 1: The design system**

5.1: the four value labels, the priority glyph for all five levels, the face's independent tone (with the `ponytail:` ceiling of decision 11). 5.2: the select's `look` and option template; "Person label … later" and "Select menu, inline text, load more, quick-add … later" rows updated to what was built and what stays later (inline text, load more and quick-add as molecules stay later: they still have one user each). 5.3: the issue page organisms and `IssueList`/`IssueRow`, replacing "unchanged in A beyond atom swaps". Section 10 "Explicitly deferred": strike the issue page split, the component tokens for the borrowed sizes, the rail ellipsis and the focusable `pre`; keep the rest. Section 11: row C1 with the mockups, the owner's date, and the parts. The app-designed states this wave added go into "App-designed states the owner has still to see" if Task 1 did not draw them.

- [ ] **Step 2: The milestone 6 plan**

Amend, in place, with a dated note at each:
- Task 10: "Built in wave C Task 3" if it was, or "the issue page's four rail menus are now `app-select`s; only the status menu and the shell menus take the directives".
- Task 12: `canUpdate`/`canMove` live in `IssuePage` (the container) and are passed down; `IssueEditor.open(key, mayUpdate)` takes the function; the 403 becomes `SaveOutcome` reason `'forbidden'` in `IssueStore.enqueue`, with its sentence in `issues/save-messages.ts`; the assignees come from `IssueStore.people` exactly as before, now `PersonRef[]`, which `assigneeOptions` already takes; the spec's `GET /users` routes are in `issue-page.spec.ts`, `issue-editor.spec.ts` and `issue.store.spec.ts`.
- Task 15: the filter bar sits between the page header and `app-issue-list`; rows swap through `IssueList`'s `items` without motion (`stagger` false on a filter change); the empty filtered result is a state of the page, not of `IssueList`.

- [ ] **Step 3: Checkpoint**

Files: `docs/design/design-system.md`, `docs/superpowers/plans/2026-11-21-wilco-m6-access-people-filters.md`, and the spec or README if changed. Suggested message: `docs: design system and the milestone 6 plan after wave C`.

---

### Task 15: As built (controller)

The controller appends an "As built" section to this plan: what each task changed against its plan, the owner's answers in Task 1, the bundle sizes, the test counts before and after, and anything left for the owner (the app-designed states with their shots). Then the controller sends the owner the before and after screenshots of the issue page and the list at 1280 and 390, light and dark, and one paragraph saying which mockup features (decision 2) are still to come and why.

## Done for this wave

- The issue page and the issue list match `issue-c-*` and `issue-list-c-*` at 1280, 1024 and 390, light and dark, as the owner approved them.
- Every value in the Details rail is a recognisable control with a Beacon select (faces, glyphs, check, search for people), opening inside the rail; labels are chips.
- `issue-page.ts` is a container under 150 lines; the editing state is unit-tested in `IssueEditor`; the store returns outcomes and injects nothing from the UI.
- Every milestone 3 behaviour holds: `issue-page.spec.ts` changed only in the cases Tasks 7 and 8 name (six, for a click, a role or a query the new look requires; no asserted write changed) and the added ones; `issue-list-page.spec.ts` only as Task 12 names; `issue.store.spec.ts` only from toasts to outcomes; every e2e flow passes without an edit.
- No `.card`, `.mono`, `.menu-panel` or `.menu-item` on the issue pages; the token test's `LEGACY` lower than at the wave's start; outside `ui/`, `aria-describedby` remains only on the move panel's plain radios if Task 1 chose them.

## Not in this wave

The mockup features of decision 2 (crumb and paging, "changed since your last visit" and the beacon glyph, primary actions, history strip, comments, activity tabs and CSV export, "New since your last visit", Development and Linked issues, Sprint and Release, the backlog's section head, sprint panel and drag reorder, blocked and "via Desk" signals, the quick-add kbd). Each needs an API or product decision first and gets its own plan. Filters on the issue list (milestone 6 Task 15), rights from the project's role (milestone 6 Task 12). Inline text, load more and quick-add as `ui/` molecules (one user each). Toast ids (design system 7.2's later step).

## As built (2026-11-22)

Where the code departs from this plan or settled what it left open, taken from `c0-reconcile.md`, the task reports of groups wc-a to wc-f, the bundle reports and `wave-c-mockups-report.md`. The plan above is not rewritten. Commits: the plan `6ac4a87`; the mockups of Task 1 `1e173d5`; Task 2 `ffe4ad3`; Task 5 `2430d04`; milestone 6 Task 12 `ef11b28`; Tasks 3 and 4 `9ef04f8`; Tasks 6 and 7 `9578ff3`; Tasks 8 and 9 `6547ab2`; Tasks 10, 11 and 11a `a559cb1`; Tasks 12 and 13 `0133583`; Task 14 with milestone 6 Tasks 15 to 17 `7cad843`, `e89f9d2`, `1f8d962`, `35ff35b`; the initial bundle `d1747b2`, `dd31625`, `5ec537c`.

### Departures and rulings

- Task 1 Step 2 was a hard gate. No answer to each of the four questions is recorded; the gate was passed on the owner's message of 2026-11-21 that the work should go on ("just work"), and his defaults were applied: Details at 390 a closed disclosure, the conflict as a banner (Task 11a), no status column in the list, the title at 36/38, chevron priority glyphs. The mockup report had recommended Details open at 390, the toast, and keeping the status column; it recommended 36/38, chevrons and radio tiles for resolutions, which were built. Recorded in design system section 11 row C1.
- Task 0: M6 Task 10 had landed (with an `emptyLabel` the plan did not know), M6 Task 12 had not; the issue page still drew its five menus with the legacy `.menu-panel`, which went with Tasks 6 and 7.
- Task 5: every new host is `display: contents`, so the split was pixel-identical (72 of 72 shots); `IssueEditor.move` answers `MoveResult` (outcome and whether its own panel closed); outputs `closeEditor` and `discard` instead of names that shadow DOM events. The store's "answer after `run` changed is `dropped`" after a successful save is pinned in the editor, not the store (the optional `return this.run === run ? SAVED : DROPPED` was not applied).
- Tasks 3 and 4: property trigger padding 8 (the mockup) instead of 6; `PriorityLabel.priority` takes any string so old values show raw; the select gained `noMatch`, Enter in the search chooses the first match, a long list scrolls inside `--select-list-max`, and a token-test rule forbids redeclaring a colour token outside `tokens.css` (atoms expose `--type-icon-color`, `--size-chip-color`, `--value-label-quiet`); new atom `SizeLabel`.
- Tasks 6 and 7: the select gained `controlled`/`picked` (a refused pick stayed drawn otherwise), `fallback` (an assignee not in the people list) and closing on re-choosing the chosen option; the rail's 340 to 320 step is `clamp(var(--rail-width-compact), 28%, var(--rail-width))` (rule 5 allows only 640 and 900); the 640 to 900 rail is capped at 340 (app-designed); `Size: Medium` instead of the plan's `Size: M`. Fix round: the title field is a textarea with `field-sizing: content` (frames 15 and 23 over the plan's one-line edge case), still one line of text; a Labels field nobody typed in no longer writes a stale draft back after a reload.
- Task 8: Markdown headings shift two levels (`#` is h3), so the page keeps one h1; task items are a span box with `role="img"` "Done"/"Not done", because the sanitizer drops `input` (Produces line corrected in the plan); tables sit in a focusable box that scrolls sideways; Save shows busy.
- Task 9: the activity keeps milestone 3's wording; the joiners of frames 01 and 07 ("and the size from M to L"), label chips and type icons are not built (frozen sentences, decision 14's inputs); notes follow all changes of a save; `--value-label-display` and `--value-label-gap` let labels run inline in a sentence; focus goes to the first entry that arrived after Show earlier changes.
- Tasks 10, 11, 11a: only `conflict` goes to the banner (`gone`, `forbidden`, `not_saved` stay toasts); the banner keeps the pinned sentence, the failed state keeps its pinned alert, so frame 20's copy and frame 02's second sentence are not built; the panel leaves at once (plan corrected); resolution tiles carry the name only; the missing state links "Issues in <project>" by a GET of the key's prefix; the skeleton at 390 follows the built page (closed Details), not frame 05.
- Task 12: the status stays in the DOM at 1280 (screen readers) and shows at 390, as frame 13 draws; the key column is `max-content` with a hidden four-digit sizer; `PageHeader` gained `--page-header-align` and `--page-header-heading-min` and changed two defaults for every page (no visual change found in the shots); the styleguide may import the parts listed in `STYLEGUIDE_SHOWS` (boundary rule and design system 6.4 changed); frame 07's second sentence, frame 12's inline quick-add error and frame 10's spinner not built.
- Bundle: the cause of the 398.58 kB was the contracts index reached by eager code, not `filters.ts`. The session and status clients import `@wilco/contracts/access` and `/health`; `scripts/initial-bundle.mjs` fails CI when the MCP schemas reach `main`; budgets 396 kB warning, 420 kB error. The contracts modules moved to a shared lazy chunk the landing route loads anyway: headroom, not a faster first visit.
- Bundle sizes: initial 387.78 kB at the start, 388.01, 389.08, 390.13, 391.84 to 392.27, 392.68, 392.86 to 392.94 through Tasks 3 to 13, 398.58 kB with milestone 6's filters, 393.83 kB at the end (394.01 kB in the image build). Lazy `issue-page` 91.73 kB to about 130 kB; `issue-list-page` 9.54 kB to 51.54 kB with the filters.
- "Done for this wave" items that do not hold: the pages match the mockups "as the owner approved them", but no approval is recorded (see the gate above); `issue-page.ts` is 299 lines, not under 150; `issue-page.spec.ts` changed well beyond six cases (selectors for the listboxes, the closed Labels field, the textarea, the h3, the banner; every asserted write unchanged). The existing flows `issue-history` and `page-transition` were not edited; `e2e/flows/issue-details.spec.ts` (new in Task 13) was edited once by milestone 6's web group to poll a layout read. The `LEGACY` ratchet is down to one entry (`status-glyph.html`, 23 inline styles) from ten.
- Seen failing only intermittently: the styleguide reduced-motion `wl-enter` case and the split test (now polled), `result-summary`'s real-timer wait, `kysely-codegen --verify` hanging on a TCP self-connection, one of ten concurrent creates answering 500 in `issues-create`, and `markdown-view`'s 3,000-deep quote near its 5 s timeout.

### Not verified

- Real Google sign-in, Safari and Firefox, VoiceOver: every check used Chrome, the development sign-in, axe and keyboard walks. Where `field-sizing: content` is missing, the title field stays one row and scrolls inside itself.
- Test counts: at the start web 816 in 90 files, Playwright 43; at the end (the bundle fixer's full CI, milestone 6's web Tasks 12 and 15 included) contracts 30, API unit 544, API e2e 817, web 1106 in 113 files, token and boundary tests 48, Playwright 51.
- Task 15's second half, sending the owner the before and after screenshots and the paragraph on the mockup features still to come, is not part of this record.

### Carried forward

- Owner questions with the default that applies: frame 04's `aria-activedescendant` search (default: Arrow Down moves focus into the list, Enter chooses the first match); face looks collide on real ids (default: 16 looks by hash; upgrade an organisation-wide assignment); `Size: Medium` in names; the 6 px status-row shift while the title is edited; the activity wording of frames 01, 07, 08 (default: milestone 3's); the banner although frame 19's caption recommends the toast; frozen sentences against newer mockup copy; no busy look on Move, Show more and Show earlier changes (the last speaks); status shown at 390; the 48 px tile at 390 (frame 13: 40); row hover `--canvas`; Members on its own line at 390; a 100-character project name between about 833 and 1000 px; "Unassigned" in `--text3`; options 32 px (mockup 34); the disabled property trigger without a chevron; the editor's resize grip; a broken image's ringed box; the read-only editor's look after a 403; the open task box under 3:1; the warning sign only on the tiles' error line; the placeholder delay on the project list's card. The app-designed states are listed in design system section 10 ("Wave C, the issue list") and the 5.3 rows' notes; their shots are in the ledger's `shots/wc-c-final/` to `shots/wc-f-final/` and `shots/bundle-final/`.
- Controller: a rotation across 640 while the Labels field is open re-creates it inside the closed disclosure (reasoned, not run); keys typed in the frame of the Enter that opens the title or Labels field; the fade-in of rows appended by Show earlier changes needs per-batch ids; the hand-written `matchMedia` in the rail.
- The eight "Fuel card report" issues (HRB-10 to HRB-17) a review created and the edits to HRB-2 stay in the development database (append-only history).
