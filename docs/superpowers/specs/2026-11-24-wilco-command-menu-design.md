# wilco: the command menu ("Search or jump to")

Status: on 2026-11-24 the owner looked at four working prototypes in `docs/design/directions/d-beacon-signal/command-menu/` (A one list, B scopes, C actions first, and a merged "recommended") and chose C, "Actions first, with second steps". In his words: we have the search, so creating and other things can be filtered by typing, and C looks the best. This document turns C into a build. It keeps C's look, its top group of actions that belongs to the page you are on, and its second steps. It fixes the defects two judges found in C, mostly with solutions the recommended prototype had already built on C's code. Where the prototypes and the judges disagreed, the call made is listed under "Calls made while writing". Where only the owner can answer, the conservative choice is built and the question is listed under "Open for the owner". This extends the shell design (`2026-11-23-wilco-shell-redesign-design.md`, "The command menu (⌘K)"). That design asked for pages, projects and issues by key or title in the current project. This one adds actions with second steps, on today's API only.

## Intent and why

The sidebar's "Search or jump to" field and ⌘K / Ctrl+K were drawn in the approved shell, but nothing in the app opens them. The owner wants more than a second sidebar: a keyboard-first way to do the common things from wherever you are. Open an issue by its key. Jump to a page or another project. Create an issue with the words already typed. Move, assign or plan the issue you are looking at without reaching for the mouse. C does this by putting what can be done here at the top. Each action shows its current value, and anything that changes data takes a second step in the same panel, so the person sees the state before acting and chooses the value on purpose.

## Goals

1. Open from anywhere with ⌘K / Ctrl+K, from the sidebar field, and from a search button in the slim top line under 900 px. Close with Escape, and focus goes back where it was.
2. An empty query shows what can be done here first. Row 1 follows one stated rule, so Enter on an empty query is predictable on every page.
3. Typing finds actions (by name and synonyms), pages, projects (by name and key), and issues: by key in any project, and by title in the current project. Everything uses the endpoints the web already calls.
4. Data changes only at the end of a second step, through the page's own handlers. The page behind updates, and failures are said exactly as the page says them today.
5. It looks like one piece with the approved panel (`overlays.html` .cmdk) and the rest of the app, in light and dark, at 1440 and 390 px. It is accessible as a modal combobox.
6. It costs the initial bundle only the key listener and the sidebar field. The panel is its own lazy chunk.

## Non-goals

Title search across projects (needs new API). Issues assigned to a person across projects. Typed prefixes such as `#`, `>` or `@`. A preview pane. G-chords or any new single-key shortcut. A note on a move. Comments or custom fields from the menu. Folding the sidebar from the menu. Moving, assigning or planning another issue from the board or the backlog (see "Open for the owner"). Changing the API or the contracts.

## Anti-goals

Enter on a search row that changes data. A preselected status that moves an issue backwards. A destructive or session row in the empty list. A row or Enter path that leads to cross-project title search the API does not have. Key caps for shortcuts that do not exist (only C and E exist). A chip or tinted box inside the input row, or a focus frame (focus is the caret alone in the accent colour). A list that leaves empty card under a few rows. A grey type tag repeated on every row. Text with no role inside the listbox. Tab or Backspace repurposed to change scope. Menu code, `ProjectsStore`, `IssueStore` or the CDK Dialog in the initial bundle.

## Approaches considered

Four prototypes were built and judged. Judge 1 was a design lead guarding the approved look plus the engineer who has to ship it; this judge measured each prototype at 1440 and 390 px. Judge 2 was a keyboard-first interaction designer who also checks accessibility; this judge drove each prototype in Chrome and counted keystrokes. Scores are out of 10.

A. One list (judge 1: 7, judge 2: 7, judge 2's winner). One field and one ranked list. Recent items, then the current project's pages, then a few actions. It has the best miss states ("No DSP-99. It does not exist, or you cannot see it", and "Nothing matches “…”" with New issue “…”), an exact key ranks first, and a bare number is read as a key in the current project. Trade-off: actions are flat rows that run on Enter. Typing "mo" on DSP-14 selected "Move DSP-14 to To do", a backwards move, with no step. Eleven permutation rows appeared ("Assign DSP-14 to …" for each person). The card changed height on every keystroke, its bottom edge travelling about 530 px.

B. Scopes (judge 1: 4.5, judge 2: 5). A "Dispatch ×" chip in the field, Backspace to widen to every project, Tab and prefixes to narrow, and a preview pane. Trade-off: the panel is 900 px wide, against the approved 620. Tab and Backspace are taken over. Its preselected miss row leads to cross-project search, which the API does not have. It is the most chrome of the four and the most to learn.

C. Actions first, with second steps (judge 1: 8, judge 1's winner; judge 2: 6). The top group belongs to the page: on DSP-14 it offers Move, Assign, Add to sprint, Copy line and Edit; on the board and the backlog it offers New issue, plan and end the sprint. An action that needs a value slides to a second step, or a third for a resolution, with a breadcrumb in the input, and Escape steps back. Each action row shows its current value. It is the most finished and the only one with a stable height, and every action maps to an existing store call. Its defects:
- The confirm step preselected the destructive choice ("route ↵ ↵" ended the sprint).
- The Move step preselected a backwards status.
- Typing the current page's name left "New issue “board”" as the only row, and a missing key offered New issue too.
- The top group changes from page to page, so muscle memory for row 1 does not carry over.
- The list had a fixed height that left about 230 px of empty card.
- Breadcrumbs were filled chips.
- Rows were 40 px with radius 10, and the panel 640 px at top 116.
- Tab was swallowed, so Back was pointer-only.
- Messages sat as unroled text inside the listbox.
- There was no close control on touch.

Recommended (merged; not scored by the judges, it came after them; its builder's scripted check passed 42 of 43, the one failure being an axe finding addressed below). It was built on C's code, with A's list and ranking and B's placeholder and 390 sheet. It fixed C's defects:
- The forward status is preselected, and statuses the workflow refuses are locked rows.
- The confirm preselects "Keep it running".
- End sprint appears only for its own words.
- The current page stays in the list marked "Current", and Enter on it only closes.
- Late issue rows never move the selection, and an exact key is a row at once.
- Messages sit outside the listbox, tied by `aria-describedby`.
- Tab moves between the field, Back and Close.
- A real Close button shows on touch, with no key-hint footer.
- The list hugs its rows up to 420 px, at the tokens 620 px, top 96, rows 38 px and radius 9.

Its base was A, though: no action group on top, and one flat list once you type.

The owner chose C. This design is C, with the recommended prototype's fixes taken wherever they do not contradict C's character: the actions first, the context-aware top group, and C's labelled groups while typing.

## The owner's decisions

1. C is the base: its look, its context-aware top group of actions, its second steps (2026-11-24).
2. Creating and the other actions are reached by typing; the menu does not need a mode or a prefix for them (2026-11-24).
3. Standing rules that apply: consistency between views is a hard rule; focus in writing fields is the caret alone in the accent colour; nothing that looks templated; light and dark; 390 px; reduced motion; only capabilities the API has today.

## The design

### Opening and closing

- **⌘K on macOS, Ctrl+K elsewhere.** It opens the menu from anywhere in the signed-in app, including while a text field has focus: the title field, a search or filter field, a settings name field. WCAG 2.1.4 is about single-key shortcuts, and `opensOnKey` keeps the bare letters C and E out of fields. A chord with ⌘ or Ctrl is not a single-key shortcut, no field in the app uses Mod+K for typing, and the browser's own Ctrl+K (its search bar) is prevented. The listener checks in this order:
  1. If the menu itself is open, the chord closes it (a plain close). The launcher knows this from its own flag, before any other check, because the menu is itself a modal in the overlay container. While End the sprint or Sign out is waiting for its answer, the chord is ignored.
  2. It does nothing if the key is repeated, composing (`isComposing`), or has Alt or Shift.
  3. It does nothing if the event was already handled (`defaultPrevented`). The description editor binds Mod+K to Link (`description-editor.ts`, `'Mod-k'`), and ProseMirror prevents the default, so inside the editor's formatted text ⌘K keeps inserting a link (see "Open for the owner"). The editor's "Markdown source" text area does not handle Mod+K, so the menu opens from there, and the draft is kept as always.
  4. It does nothing while another overlay is open. The test is one selector: `.cdk-overlay-container .cdk-overlay-pane:not(:empty)`, a pane that has a child element. A pane emptied by a close may stay in the container until its host is removed, so testing for any pane would block ⌘K for good after the first popover; testing for content does not. That covers the modal dialogs (New issue, a confirm, the sprint dialog, the settings dialogs) and the non-modal popovers (the project switcher, a select's list, the user menu, a Move to menu, the editor's link popover). The menu never opens over another overlay; Escape closes that overlay first, and the next ⌘K opens the menu. A ⌘K pressed during an overlay's leave animation is ignored. The eager listener reads the DOM instead of injecting the CDK `Dialog`, which would pull it into the initial bundle. The toasts are not in the overlay container, so a toast on screen never blocks the menu.

  The sidebar slide-over under 900 px is `aria-modal` too, but it is not in the overlay container: ⌘K from it closes the slide-over and opens the menu.
- **The sidebar field.** A button, not an input. It sits under the brand row and before the project switcher. It carries a search icon, the words "Search or jump to", and the key cap ⌘K (Ctrl K off macOS, from `shortcutCaps('Mod K')`). The cap is `aria-hidden`, so the button's name is "Search or jump to", and it has `aria-keyshortcuts` from `shortcutAria('Mod K')`. Look (mockup `overlays.html` .jump):
  - the height of a nav row, `--radius-nav`, a `--field` background, an inset `--hairline2` ring, `--text3` words and a 14 px icon;
  - on hover the ring turns to the control ring;
  - on keyboard focus, the app's focus-visible ring of nav links.

  With the sidebar folded to icons, it becomes an icon button the size of a nav icon row, with the same `data-tip` tooltip as the nav links. In the slide-over under 900 px it is the same button. Pressing it closes the slide-over first, without focus return, and then opens the menu.
- **The narrow search button.** Under 900 px the slim top line gets a search icon button (`wl-icon-button`, `aria-label` "Search or jump to", the same `aria-keyshortcuts`) at its end, as `overlays.html` draws it.
- **Escape**, in this order:
  1. In a step, Escape goes back one step, with the earlier query and highlight restored.
  2. At the root with text, it clears the text.
  3. At the root with no text, it closes the menu (a plain close).

  Backspace in an empty field goes back one step, and only inside a step (never a key repeat). It does nothing at the root. The footer's Escape hint says which of the three comes next: "back", "clear" or "close". While a commit is waiting for its answer (End the sprint, Sign out), Escape, the arrows, Enter, the veil, Close and ⌘K are all ignored.
- **Enter is never repeated.** A keydown of Enter with `event.repeat` does nothing in the menu. A step's option runs only on an Enter whose keydown happened while that step was shown, so an Enter held or bounced on the row that opened the step never commits it.
- **Other ways to close.** A click or tap on the veil closes (a plain close). Close (the button on narrow or touch screens) closes (a plain close). Navigation closes it: the menu subscribes to the router's `NavigationStart` while it is open and closes on it without restoring focus, and back and forward also close it through the CDK's `closeOnNavigation`.
- **Focus return.** The menu remembers the element that had focus when it opened.
  - A plain close puts focus back on it. A step that commits (Move, Assign, Add to a sprint) ends in a plain close too.
  - If it is gone or hidden, focus goes to the sidebar field, or under 900 px to the top line's search button.
  - A jump closes the menu without restoring focus, before `navigateByUrl`, so the app's arrival rule (`focusHeading` in `app.ts`) gives focus to the new page's heading, as after a sidebar link. The arrival rule skips when focus moved during the navigation, which is why the menu must not put it back first.
  - If that navigation is cancelled (the `leaveDraft` guard, when the person chooses to stay) or fails, focus goes back by the plain-close rule. The container does it: it awaits `navigateByUrl` after closing, and when that answers false or throws, it puts focus on the remembered element.
  - New issue opens its dialog with `restoreFocus` set to the remembered element (through `NewIssueButton.open`'s `returnTo`), or to the page's own button when that element is gone. The menu closes first, without restoring focus, and calls `open` after its own `closed` emits.
  - Plan a sprint keeps the page's rule: when its dialog closes, focus goes to the sprints' heading (`#wl-sprints-pane`). End the sprint, whether it worked or not, closes without restoring focus, and the page puts focus on the same heading.
  - Edit the description closes without restoring focus; focus goes into the editor as after E.
- **Unsaved text.** A description being edited keeps its draft in storage, so the menu needs no guard of its own. Jumping from the menu goes through the router exactly as a sidebar link does. The `leaveDraft` guard on Settings General and Workflow asks there through its own dialog, and the menu is already closed when it asks. The New issue dialog is modal, so the menu cannot open over it.

### The panel

Sizes and tokens. The new tokens go into `tokens.css` once, outside the reduced-motion block, as the token test requires.

| Part | Value |
|---|---|
| Card width | 620 px (new `--command-width`) at 640 px and wider; under 640 px the window minus `2 × --sheet-inset` |
| Horizontal place | from 900 px, centred on the sheet, the area right of the sidebar: the window centre offset by half of `--sidebar-width`, or of `--sidebar-collapsed` when folded. The menu reads the fold once, when it opens, from `#wl-sidebar`'s `wl-collapsed` class (`readCollapsed()` says the same). Under 900 px the sidebar is a slide-over and the card is centred on the window |
| Card top | from 900 px, 96 px from the window top (new `--command-top`), so the page header's line is never half-clipped. Under 900 px, `calc(var(--control-xxl) + var(--sheet-inset))`: 8 px below the slim top line |
| Card | `--card` background, `--radius-sheet` (16), `--menu-shadow`, over the `wl-veil` backdrop |
| Input row | 56 px (new `--command-input`), the field 16 px text (`--fs-lead` size), placeholder in `--text3`, caret `--accent`, no outline, no ring, no underline, a hairline below (`--divider-below`) |
| Row | 38 px (new `--command-row`), `--radius-nav` (9), 10 px start padding, 20 px end padding |
| List | height follows its rows up to 420 px (new `--command-list-max`), then scrolls (`overscroll-behavior: contain`). When the height changes is under "List height" below. Its height is never animated |
| List cap under 900 px | `min(420px, viewport height − card top − input − footer − 120px)`, where the viewport height is `visualViewport.height`: a listener in the lazy chunk keeps it in a CSS variable on the card while the menu is open, because `dvh` does not shrink for the on-screen keyboard. So there is always veil below the card to tap, with the keyboard open too |
| Footer | 40 px (`--control-xl`), `--canvas` background, a hairline above |
| Under 640 px, or `(pointer: coarse)` | the same radius and structure; a real Close button at the end of the input row in place of the Esc cap; no key hints in the footer, which keeps only the scope note; no key caps on rows; the current value's words drop and its glyph stays |

List height. The list hugs its rows, so a few rows never leave empty card, and the card's top never moves. The list never shrinks while a search is pending (its 150 ms debounce included): it keeps its last height as a minimum, so the late rows fill it in place, and it grows before the answer only if the rows already shown need more room. It takes its own height when the query settles: when the answer lands or fails, or at once when no search runs for the query. The empty list is at the cap on every page that has a project. When a step enters or leaves, the list keeps the taller of the two heights for `--dur-base`, while the views slide, then takes the new height without animating. See "Calls made while writing" and "Open for the owner".

The input row, from start to end:
- At the root: the search icon (14 px, `--text3`).
- In a step: a Back button (28 px, `aria-label` "Back", `aria-keyshortcuts` "Escape"), then the breadcrumb, then the field.
  - The breadcrumb is flat text in `--text`, `--fw-semibold`, the steps joined by a 12 px chevron in `--text3`, with no fill, no chip and no border.
  - It truncates with an ellipsis at 55 % of the row under 640 px.
  - The crumbs are not buttons. Back and Escape go one step back.
- The field: placeholder "Search Dispatch, or jump anywhere" with a current project. It is "Search or jump to" without one, and under 640 px. Each step has its own placeholder: "Pick a status", "Pick a resolution", "Find a person", "Pick a sprint", "Confirm".
- At the end: the Esc key cap (`aria-hidden`) on wide screens, or the Close button (32 px, `aria-label` "Close") on narrow or touch screens.

Back and Close are `wl-icon-button` ghosts: no fill at rest, the hover fill on hover, and the app's focus-visible ring of icon buttons. The field alone shows focus with the caret. Nothing in the input row has a fill at rest.

Groups. A group label is 12 px, `--fw-medium`, `--text3`, with 10 px above and 4 px below. The issue group's label is the issue key in the mono face plus its title, truncated with an ellipsis. A label never repeats on every row. While typing, groups keep their labels (C's look). Inside a group label, a project's rows drop their own "in Dispatch".

The anatomy of each row kind, from start to end:

| Kind | Start | Text | End |
|---|---|---|---|
| Action | 16 px icon in `--text3` (`--text` when selected) | the verb ("Move DSP-14 to…", "New issue"), `--fw-medium`; an optional quiet sub ("in Dispatch") in `--text3` | the current value (the status glyph and its name, the assignee's face and name or "Unassigned", the sprint's name or "Backlog"), 13 px `--text3`; the key cap C or E when that key works on this page; a chevron when the row leads to a step |
| Issue | the status glyph (`app-status-glyph` by the status's colour token) | the key (`app-issue-key size="sm"`, a fixed 58 px column so titles line up), then the title | the assignee's face at 16 px; for an issue of another project, that project's 16 px tile and name instead |
| Project | the project tile at 16 px | the name | the key in the mono face; for the current project, the project switcher's check icon with the hidden text "(current)" |
| Page | the sidebar's icon for it | the name, with "in Depot floor" for another project's page | "Current" for the page you are on |
| Step option | the target's glyph: a status glyph, a face at 20 px, or an icon | the name; "(you)" after your own name; an optional quiet sub (the transition's name in the Move step) | quiet meta ("Asks for a resolution", "Back a step", "5 working days left"); a 14 px lock for a locked option |
| Lookup | the search icon | the key, then "Looking up this key…" in `--text3` | nothing |
| Loading | the search icon | "Loading DSP-14…" in `--text3` | nothing |

`app-project-tile` gains the size 16. At 16 it draws its motif and tone only, with no letters (they would be about 8 px), since the row shows the name and the key beside it. Its spec gains that case.

Matched letters are underlined: 1 px `--text`, offset 3 px. They are not bold and not coloured, and a bare number marks only its digits. Locked options are `--text3` at `--fw-regular`. A long title ends in an ellipsis on one line.

The footer. At the start are the hints "↑ ↓ move", "↵ <verb>" and "Esc <back | clear | close>" (`aria-hidden`). The Enter verb follows the highlighted row: "open" for an issue, page or project, "next step" for a row with a chevron, "choose" in a step, "run" for an action, "close" for the current page. A hint that cannot act is not shown: "↵" with nothing highlighted, "↑ ↓ move" when no row can be reached (a miss, the wait with nothing to show, a step whose options are all locked). At the end is the scope note in `--text3`:
- "Titles in Dispatch, keys anywhere" at the root with a current project;
- "Keys in any project" without one;
- in a step, what is now: "Now Code review" (Move), "Done asks how it ended" (the resolution step), "Now Piotr" or "Now unassigned" (Assign), "Now in Route stability" or "Now in the backlog" (Add to a sprint), "Route stability ends on Fri 27 Nov" (End the sprint), "Signed in as Anna K." (Sign out).

The note is one of the two elements the field's `aria-describedby` names; the other is the message element.

The message element sits between the input row and the listbox, outside the listbox. It holds the missing-key and no-match messages, "Searching titles in Dispatch…", and a step's note (End the sprint's consequence, Sign out's note). It is empty and takes no height when there is nothing to say.

The one highlight. A single element sits under the rows and moves by `transform: translateY` on `--dur-fast` with `--curve-out`. Its height is never animated. Until the owner answers "Open for the owner" 3, its look is the selected row of the approved overlay mockup and of the project switcher's active row: a `--hover` fill, the `--ring-hairline` ring, and a 3 × 16 px `--accent` bar 8 px from the end. It moves on arrow keys (they wrap and skip locked rows), and on a hover only when the pointer actually moved (`movementX` or `movementY` not zero), so rows sliding under a resting pointer never steal it. At most one option has `aria-selected="true"`; when nothing is selected the highlight is hidden. A selection off-screen scrolls into view, with the group label kept visible when the row is its group's first.

The pointer. A click or tap on a row selects it and does what Enter would. A press anywhere in the card except the field and its buttons is prevented from taking focus, so the field keeps it. A locked row, a group label, the message and the footer do nothing on click. Home, End, Page Up and Page Down are left to the field.

Motion.
- The card fades in and drops 6 px from a 0.98 scale, over `--dur-base` with `--curve-out`. The veil fades over `--dur-base`.
- A step enters by sliding `--shift-md` from the side it comes from (forward from the end, back from the start), with opacity, over `--dur-base`.
- Nothing else moves. Under reduced motion the motion tokens are already near zero, the step views do not translate, and the highlight jumps.

### What an empty query shows

One fixed order of groups on every page. A group with no rows is left out.

With a current project:
1. **What you are on.** The issue you are looking at, with its verbs in this fixed order: Move, Assign, Add to a sprint, Copy the line, Edit the description.
2. **The current project** (labelled with its name). Its verbs in this fixed order (New issue, Plan a sprint), then its pages in sidebar order: Issues, Backlog, Board, Members, Settings. Since 2026-12-18 (flow fixes) the pages are exactly the sidebar's, from the same `projectViews`: Customer requests and Releases after Board when the project has them (a delivery project; Customer Service on), the project's own Ideas; another project's pages, by typing, by the same rule from its row in the project list. A single release and a sprint are not pages of the sidebar and are not offered yet; whether ⌘K should find them (a new row reading each project's releases or sprints) is open, for the owner.
3. **Recent.** Up to 4 issues you opened lately, newest first, from any project, leaving out the issue you are on.
4. **Other projects.** `switcherRows(projects, recent, '')` with the current project filtered out, then the first 4: your recent projects, topped up from the project list as the switcher does, archived ones left out.
5. **General.** "Switch to the dark theme" (or light), and "Connect your assistant".

Without a current project the groups are, in this order: **Recent**; **Projects** (the first 4 of `switcherRows(projects, recent, '')`); **Workspace** (Projects, People, Custom fields when allowed, Connect your assistant, the page you are on marked "Current"); **General** (the theme row only).

The rule that makes row 1 predictable: **row 1 is the first verb you may use here, in one fixed order (Move, Assign, Add to a sprint, Copy the line, Edit the description, New issue, Plan a sprint). With no verb, it is the current project's first page. With no project, it is your most recent issue, and with no recent issue either, the first project.** A verb never changes its name or its place relative to the others, and an unavailable verb is left out instead of being replaced. So ⌘K ↵ on any issue you may move is Move, and on any project page where you may create issues it is New issue. Enter on an empty query never leaves the current project. This answers the judges' objection that C's top group changes from page to page: what changes is only which verbs apply, never their order or their names.

On an empty query, only Move may be committed by ⌘K ↵ ↵. When Assign or Add to a sprint is row 1 of an empty query, its step opens with nothing selected, so a missing Move never turns the learned ⌘K ↵ ↵ into an assignment. (Copy and Edit have no step; New issue opens a dialog that ignores its first Enter, see the actions.) This touches only options that commit: a `back` option (Keep it running, Stay signed in) is always preselected. A verb reached by typing keeps its step's preselection, because the person named it: "assign ↵ ↵" assigns you when you are not the assignee.

In each context, for Anna K., a Member of Dispatch. DSP-14 is "Arrival window shows in the wrong time zone", in Code review, assigned to Piotr, in the active sprint Route stability.

| Context | Rows, in order |
|---|---|
| Issue page DSP-14 | **DSP-14 Arrival window…**: Move DSP-14 to… (● Code review) · Assign DSP-14 to… (face, Piotr) · Add DSP-14 to a sprint… (Route stability) · Copy the line for your assistant · Edit the description (E). **Dispatch**: New issue · Issues · Backlog · Board · Members · Settings. **Recent** (DPF-7, …). **Other projects**: Depot floor DPF. **General**: Switch to the dark theme · Connect your assistant |
| Board of Dispatch | **Dispatch**: New issue (C) · Issues · Backlog · Board (Current) · Members · Settings. **Recent**. **Other projects**. **General** |
| Backlog of Dispatch | **Dispatch**: New issue (C) · Plan a sprint (or Plan next sprint, as the page's button says) · Issues · Backlog (Current) · Board · Members · Settings. **Recent**. **Other projects**. **General** |
| Issues of Dispatch | **Dispatch**: New issue (C) · Issues (Current) · Backlog · Board · Members · Settings. **Recent**. **Other projects**. **General** |
| Settings (any section) or Members of Dispatch | **Dispatch**: New issue · Issues · Backlog · Board · Members · Settings, the one you are on marked Current. **Recent**. **Other projects**. **General**. No C cap: C does not work on these pages. |
| Projects, People, Custom fields, Connect, Status | **Recent**. **Projects** (recent projects). **Workspace**: Projects · People · Custom fields (when allowed) · Connect your assistant, the page you are on marked Current. **General**: Switch to the dark theme |

On the issue page, Members and Settings, the New issue row is the menu's own (see Architecture): it carries no key cap and jumps to the project's Issues page, which opens the dialog. On Members and Settings it is row 1, so ⌘K ↵ there leaves the page for Issues and opens New issue, by choice: the empty list is what the person sees before typing anything, and the jump stays in the project. The no-match row is a different case (see "No match").

Further cases:
- **Plan a sprint** shows only when the backlog shows its own Plan a sprint or Plan next sprint button, with that button's words. End the sprint never shows in the empty list.
- **A Viewer, or an archived project.** There are no Move, Assign, Add to a sprint, Copy, Edit, New issue or Plan a sprint rows. On an issue page the issue group is empty and left out, so row 1 is Dispatch's first row, Issues. On a board, row 1 is Issues.
- **An issue with no move left.** There is no Move row. This is the same condition as the status pill being a control.
- **A done issue.** There is no Copy row, as in the header. Add to a sprint shows only while the rail's Sprint row is a control (`sprintEditable`: may update, the sprints are read, the issue not resolved), so a resolved issue has none.
- **An issue page still loading.** The issue group shows one row, "Loading DSP-14…" (the key from the address), and Enter does nothing on it. When the issue arrives, the rule for commands that change under the menu applies (see "Ranking while typing").
- **On the issue page, "Issues" is not marked Current**, unlike the sidebar, which counts an issue page as Issues. Enter on it opens the list (see "Open for the owner" 6).

### Ranking while typing

The query is trimmed, its runs of spaces are made single, it is matched without case, and it is capped at 100 characters (the search API's limit for `text`).

What is matched:
- Actions: by their label, and by a localised list of synonyms.
  - Move: status, transition, workflow, done, close, resolve.
  - Assign: assignee, owner, person, take, me, unassigned.
  - Add to a sprint: sprint, plan, backlog.
  - Copy: clipboard, link, share, assistant.
  - Edit: write, text, description.
  - New issue: create, add, bug, task, story.
  - Plan a sprint (or Plan next sprint): plan a sprint, plan next sprint, new sprint, sprint.
  - Theme: theme, dark, light, appearance.
- End the sprint, Sign out and Use the Auto theme: by their phrases only (below).
- Pages: by name and their project's name, for every project you see ("board depot" finds Board in Depot floor).
- Projects: by name and key.
- Recent issues: by key prefix and title.
- Issues from the server: what `GET /projects/:key/issues?text=` returns (the title contains the text, or the key starts with it). The server returns them in the list's own order, open issues first and then backlog rank, not by relevance, so the 12 rows asked for are the first 12 matches in that order. The menu ranks those, and "All matches in Dispatch" leads to the rest.
- One issue by exact key from `GET /issues/:key`.

Scores (from the recommended prototype's `scoreRow`, kept as one pure function):

| Match | Score |
|---|---|
| Label starts with the query | 300 |
| Query at a word start in the label | 230 |
| Every word of the query at a word start (a query of 2 or more words) | 180 |
| Query inside the label | 120 |
| A synonym starts with the query (2 or more characters; tried only when the label does not match) | 90 |
| Typed-only row, by its phrase | 150, flat, with no bonus and no marked letters |
| Kind bonus | project 60, page 45, action 25 |
| Row of the current project | +20 |
| New issue | +40 (so "new" ranks New issue above New project) |
| The current project's own row | −40 |
| Issue: exact key (or bare number) | 10,000 |
| Issue: key starts with the query (2 or more characters) | 520 − 4 × key length |
| Issue title: starts / word start / inside (2 or more characters) | 260 / 200 / 110 |
| Issue: open (not done) +18, recent +45, in the current project +8 | |

How they combine. A row is shown only if its text matches; the bonuses never bring a row in on their own. For actions and pages the text is the label plus its sub ("Board in Depot floor"); for a project it is its name, and its key as a second text, the better of the two counting (so "dpf" finds Depot floor by its key). The best of the four label tiers counts; the synonym tier is tried only when the label misses. Then the kind, current-project, New issue and own-project terms are added. An issue scores by its key when the key matches, otherwise by its title, then adds its own terms. Ties keep the empty-state order.

Typed-only rows never appear in the empty list. They are of two kinds:
- **Matched by phrase.** End the sprint, Sign out and Use the Auto theme match only when the query has 3 or more characters and is the start of one of the row's phrases: End the sprint, "end sprint", "finish sprint", "complete sprint", "close sprint"; Sign out, "sign out", "log out", "logout"; Use the Auto theme, "auto theme", "system theme". They score a flat 150 with no bonus and mark no letters. So "end", "finish" and "end spr" find End the sprint, while "sprint", "route" and the sprint's name never do. End the sprint sits in the current project's group; Sign out and Use the Auto theme sit in General.
- **Matched as any page.** New project, Custom fields, and the workspace pages (Projects, People, Connect your assistant) while a project is current: by their label, with the page's kind bonus, in the Pages group.

Rules:
- **Groups while typing**, in their order of best row: the issue you are on (its key-and-title label kept), the current project, "Issues in Dispatch", "Pages", "Other projects", and "General", which is always last whatever its score.
  - "Issues in Dispatch" (or "Issues" when rows come from several projects) holds every issue row: matching recent issues, the lookup row and the server's rows. There is no Recent group while typing. One key is one row: an exact-key row and the same key from the list search or the recents are merged, keeping the row id of the first one shown.
  - "Pages" holds other projects' pages and the workspace pages. The current project's pages stay in its own group.
  - Rows inside a group are ordered by score. At most 5 pages, 5 projects and 7 issues show; actions are never capped. When the server answers with more than 7 matches, or with a `nextCursor`, the Issues group ends with "All matches in Dispatch", which opens `/projects/DSP?text=<query>` (the Issues list already reads `text` from the URL). It shows no count, because the API returns none.
- **Exact key.** A query that is a whole key in the pattern of `current-url.ts` (`[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*`, any case) is upper-cased before anything uses it: the lookup `GET /issues/DPF-11`, the row's address `/issues/DPF-11`, and the project of the list search. The API refuses a lower-case key, and the issue page loads its address as given, so this is required. The key becomes a row at once: "DPF-11 Looking up this key…". It is first and preselected, so a fast `dpf-11 ↵` opens `/issues/DPF-11` before the answer, and the issue page deals with a missing one as it does today. A whole key runs both requests: the lookup, and the list search in that key's project when you see it (else in the current project). Their answers are merged by key, so DPF-11 shows once, first, followed by DPF-110, DPF-111… When the lookup answers, the row becomes the issue's row in place (same row id, so the selection stays).
  - A 404 (missing or hidden, which the API answers alike) removes the row. The message says "No DPF-99. It does not exist, or you cannot see it." Nothing is selected, and Enter does nothing until the person picks a row; other rows that matched stay.
  - A network failure keeps the row as "Open DPF-11".
- **A bare number** (1 to 6 digits) with a current project is the key DSP-n under the same rule, so "2026" is the lookup row DSP-2026, first and preselected, and only its digits are marked. From 2 digits its titles are searched too, and their rows join below the lookup row; a 404 removes the lookup row and leaves them. A fast "2026 ↵" opens DSP-2026, which may be the issue page's missing state; no data changes. See "Open for the owner" 9.
- **A key prefix** ("DPF-" or "DPF-1" before it is known whole). If DPF is a project you see, the server search runs in DPF with that text, so DPF-1, DPF-10… come back. Otherwise it runs in the current project.
- **The current page** is never dropped from typed results. It is marked "Current", and Enter on it only closes the menu. So "board" on the board ranks "Board (Current)" first, by kind and current-project bonus, and typing the name of the page you are on never leaves New issue as the only row.
- **No match.** The no-match state appears only once the query has been searched and nothing matched: when the title search has answered with nothing, or at once when the query cannot be searched (1 character, or no current project). During the debounce and while a search is on its way, the "Searching" state below holds instead.
  - The message says "Nothing matches “zzqx”", with the scope under it: "Issue titles are searched in Dispatch. A full key, like DPF-7, opens an issue from any project."
  - One row follows: **New issue “zzqx”** in Dispatch. It only opens the New issue dialog with the title filled in; nothing is saved by Enter, and the dialog ignores its first Enter.
  - It is preselected only on Issues, Backlog and Board, where it opens the dialog in place. On the issue page, Members and Settings it would leave the page, so it is shown with the meta "Opens Issues in Dispatch" but not selected, and Enter with nothing selected does nothing. A typo (⌘K x ↵ on DSP-14) therefore never takes the person away.
  - The row is offered only when there is a current project and you may create issues there, and the query is free text: not a key, not a bare number, not a pending lookup.
  - It is never offered for a missing key, without a current project, for a Viewer, in an archived project, or inside a step. In those cases the message stands alone and nothing is selected.
  - The typed words go to the title in full, up to 100 characters. The row shows at most 40 of them with an ellipsis.
- **In a step**, the options are filtered by their label plus sub with the same label tiers, and ordered by match score, then by their order in the step. With no match the message says "No option matches “…”. Clear the text to see every choice." Nothing is offered to create.
- **Commands that change under the menu.** The page's commands are a live signal: the issue may finish loading, a move may land, a sprint may end. When they change while the menu is open, the list is ranked again, and the selection stays on its row id. If that row is gone, row 1 is selected unless the person has moved the highlight, in which case nothing is. Inside a step, the step keeps the options it opened with; a commit that the workflow no longer allows is refused by the page as today.

Server rows: when, and how they join.
- **When a request runs.** A title search runs when the query has 2 or more characters (a bare number of 2 or more digits included). It runs 150 ms after the last keystroke, in the current project or in the project of a typed key, with `limit=12`. The exact-key lookup runs on the same debounce. A search counts as pending from the keystroke that calls for it, through the debounce, until its answer lands or fails.
- **Stale answers.** `ApiClient.get` takes no abort signal today, so each request carries a sequence number. An answer for an older query, or one that arrives after the menu closed or entered a step, is dropped, as the stores drop answers with their `run` counter.
- **Typing on.** While a new answer is on its way, the rows of the last answer that still match the longer query stay, so typing on narrows without flicker.
- **No fast Enter away from the project.** While a search is pending, row 1 is selected only if it is the lookup row, an issue row, a row of the issue you are on, a row of the current project (its verbs and pages), or a project whose whole key is the query. Any other row 1 (another project or its pages, a workspace page, a General row, Sign out) is shown but not selected, and Enter with nothing selected does nothing and says "Still searching". So "bac ↵" opens the Backlog at once, "dpf ↵" on the board opens Depot floor's board at once, while "dep ↵", "log ↵" or "dark ↵" typed fast do nothing until the answer lands.
- **Rows never move under a fast Enter.** Client rows (actions, pages, projects, recents, the lookup row) are ranked at once. When server rows arrive, every row already shown keeps its place and the selection stays on its row id. The new issue rows join the Issues group, which is placed after the groups already shown and before General. If nothing is selected and the person has not moved the highlight, row 1 is selected when the answer lands.
- **Waiting with nothing to show.** If no row is shown while a search is pending, the message says "Searching titles in Dispatch…", but only after `--delay-busy`, so it does not flash. Enter then does nothing, and the live region says "Still searching".
- **A search that fails** (the network, or a 404 for a project you no longer see) adds no rows and says nothing when other rows are shown. With nothing shown, the message says "Titles could not be searched. Keys still open issues." and nothing is offered to create.
- **Without a current project**, titles are matched among recent issues only, and keys anywhere.

### The actions of the first version

Three rules apply to every row in the table below:
- **Enter on a row of the search list never changes data.** Rows that would change data open a step, and rows that open a dialog only open it. The theme rows change a preference of this browser, which can be switched back at once; they are not data in the tracker. Sign out ends the session and drops unsaved description and comment drafts, as the user menu's Sign out does, so it is typed only and goes through a confirm step.
- **Data changes only at the end of a step**, through the same page handler the page's own controls call. The page behind updates the way it does today, and its existing banner and toasts say any refusal. The menu adds only the success sentence in the live region, and only when the handler answers that the save worked.
- **A dialog the menu opens ignores its first Enter.** New issue and Plan a sprint open with a flag that makes the dialog ignore Enter until it has seen another key or a pointer press inside it. So ⌘K zzqx ↵ ↵ on the board leaves New issue open with "zzqx" in the title, and ⌘K plan ↵ ↵ on the backlog plans nothing. Mod+Enter and the dialog's button work at once. The dialogs opened by the page's own buttons and the C key do not change. New issue opened with a typed title puts the caret at the end of the title.

Gates:
- **mayWork** means `mayWork(project)`: role Member or Admin, and the project is not archived.
- **On the page**: the action is registered by the page while it is shown (see Architecture).

| Action (label) | Synonyms | Where | Needs | Gate | Steps (list · preselected · locked) | Ends in | Afterwards | On failure |
|---|---|---|---|---|---|---|---|---|
| Move DSP-14 to… (current: status glyph and name) | status, transition, workflow, done, close, resolve | issue page | the current issue with its `transitions`, the project's `statuses` | mayWork and at least one transition (the status pill is a control) | **Status.** Group "From Code review, the workflow allows": the issue's allowed targets, ordered by `orderTargets` (Architecture): forward ones first (an open status at a later position, nearest first), then targets in the done category, then backward ones (nearest first, meta "Back a step"; from a done status every open target is backward). Each is named by its status, as the board's Move to names it, with the transition's name as the quiet sub when it differs ("Send to QA"). A target with resolutions has the meta "Asks for a resolution" and a chevron. Group "Not from Code review": the project's other statuses, locked (`aria-disabled`, a lock icon, said as "not allowed from Code review"), shown so the person sees why they are missing; the highlight never lands on them. The current status is named in the label and the scope, never as a row. Preselected: the first forward target; with none, the first done target when the issue is open; otherwise nothing, and Enter with nothing selected says "Pick a status." **Resolution** (only for a target with resolutions; breadcrumb "Move DSP-14 to › Done"): the status's resolutions in their configured order, nothing preselected (as the move panel asks "Choose a resolution."); Enter with nothing selected says that sentence. | the issue page's `move(target, { resolution })`, as the move panel calls it → `IssueEditor.move` → `IssueStore.move` → `POST /issues/:key/transition` | a plain close at once; the pill, the rail and the history update as after the panel; when the handler answers true, the live region says "Moved DSP-14 to Ready for QA." (with ", Fixed" for a resolution) | through the page's `settle`: 409 `version_conflict` → the conflict banner above the header; 422 `transition_not_allowed` → "This move is no longer possible. The issue was updated." and the issue is read again; 403 → "You can no longer change issues in this project." and the controls go; archived → "This project is archived."; a network failure or any other code (a 422 `resolution_required` cannot happen, since the step asks for one) → "Your change was not saved. Try again." and the status goes back. The same move already on its way (`IssueEditor.move` answers null) is false and says nothing |
| Assign DSP-14 to… (current: face and name, or Unassigned) | assignee, owner, person, take, me, unassigned | issue page | `IssueStore.people` (already loaded with the issue) | mayWork | **Person.** Group "People who can read Dispatch", with the rail's words: "Unassigned" first when someone is assigned, then you with "(you)", then the others as the server lists them; the current assignee is left out (named in the scope, "Now Piotr", or "Now unassigned"). Filtered client-side, no request. Preselected: you, when you are not the assignee, unless Assign was row 1 of an empty query; otherwise nothing, and Enter with nothing selected says "Pick a person." So assigning yourself is ⌘K ↓ ↵ ↵ when Move is shown, and the same keys change nothing when you are already the assignee. | the page's rail handler `pick({ assigneeId })` → `IssueEditor.pick` → `IssueStore.update` → `PATCH /issues/:key` with the version | a plain close at once; the rail and history update; "Assigned DSP-14 to you." or "DSP-14 is unassigned." | as for Move: conflict banner, `forbidden`, `archived`, `not_saved` |
| Add DSP-14 to a sprint… (current: sprint name, or Backlog) | sprint, plan, backlog | issue page | `IssueStore.sprints` (read for people who may plan) | the rail's Sprint row is a control (`sprintEditable`: may update, the sprints are read, the issue not resolved) | **Sprint.** Group "Sprints in Dispatch", in the rail's order: "Backlog" first when the issue is in a sprint, then the open sprints except the issue's own, the running one named with `SPRINT_ACTIVE` ("Route stability · active"), each with "Sprint 8" as sub and the sprint card's words as meta ("5 working days left", "Last day", "Begins on Mon 30 Nov"). Preselected: nothing; Enter with nothing selected says "Pick a sprint." | the page's `plan(n \| null)` → `IssueEditor.plan` → `IssueStore.plan` → `POST /projects/:key/order` | a plain close at once; the rail updates; "Added DSP-14 to Route stability." or "Moved DSP-14 to the backlog." | the rail's own: `orderRefusal` → 409/422 (the sprint ended, the issue is done) "gone" with the sprints read again; 403/404 forbidden; archived; otherwise not saved |
| Copy the line for your assistant | clipboard, link, share, assistant | issue page | the issue key | mayWork, and not for a done issue (as the header's copy button) | none: runs on Enter (it changes no data) | the issue page's `open` closure: `copyLine(key)` (from `issues/board-words.ts`, which `shell/` may not import) with the CDK `Clipboard`, and the toast; the header uses the CopyButton atom, and the menu has no button to put it on | closes; a done toast with the board's sentence, "Line for DSP-14 copied. Paste it to your assistant." | a failure toast, "The line could not be copied. Copy it from the issue's header." (new: the board's sentence sends the person to the issue, and they are on it) |
| Edit the description (E) | write, text, description | issue page | the description card | the card's own Edit is shown (may edit, not already editing) | none: opens the editor, as E does | the card's edit entry | closes without restoring focus; focus goes into the editor as after E | the editor's own fallback (the plain text area) if its chunk fails |
| New issue (C on Issues, Backlog, Board) | create, add, bug, task, story | every page with a current project | the current project | mayWork (from the page's project on Issues, Backlog and Board; from the `ProjectsStore` list item's `role` and `archivedAt` elsewhere) | none: opens the New issue dialog; from the no-match row, with the typed title filled in | on Issues, Backlog and Board, the page's `NewIssueButton.open({ title, returnTo, fromMenu })` → `openNewIssue` with `NewIssueData.title` → `POST /projects/:key/issues` through the page's `submit`; on any other page, the menu's own verb: `newIssueRequest`, then a jump to `/projects/KEY`, whose Issues page opens the dialog (Architecture) | the dialog's own outcome: the issue added to the list or a lane, a toast with Open | the dialog's own: field errors in place, 403 or archived close it with the page's refusal sentence, a chunk that fails to load gives "The New issue form could not be loaded. Reload the page and try again." |
| Plan a sprint, or Plan next sprint (as the page's button) | plan a sprint, plan next sprint, new sprint, sprint | backlog | `BacklogStore` | the page shows that button (mayPlan, fewer than the cap of open sprints) | none: opens the page's sprint dialog in plan mode | `BacklogPage.planSprint({ fromMenu: true })` → `BacklogStore.planSprint` → `POST /projects/:key/sprints` | the dialog's own; "Route stability is planned."; focus to the sprints' heading when it closes, as today | the dialog's own (fields, conflict, too many sprints, toasts) |
| End Route stability now… (typed only; meta "5 working days left") | its phrases only: end sprint, finish sprint, complete sprint, close sprint | backlog | `BacklogStore` with an active sprint | mayPlan | **Confirm.** Breadcrumb "End Route stability now?". The note, in the message element: the page's confirm body, "Unfinished issues move to Depot handover, and Depot handover begins today." or "Unfinished issues go back to the backlog." Rows: **Keep it running** first and preselected (back: Enter goes back one step); **End Route stability now** (no meta). | `BacklogPage.endNow(sprint)`, the end part split off the page's `endSprint` (Changes to existing parts) → `BacklogStore.endSprint(n)` → `POST /projects/:key/sprints/:n/end` | the menu stays open with the row busy ("Ending the sprint…" after `--delay-busy`; Escape, arrows, Enter, ⌘K, the veil and Close ignored) until the answer; then it closes without restoring focus, the page puts focus on the sprints' heading and says its `ended()` sentence, as today | the page's toasts: `sprint_not_active` → its "not running" sentence; other conflicts → "gone"; forbidden, archived, not saved; then it closes and focus goes to the sprints' heading, as on success |
| Switch to the dark theme (or the light) | theme, dark, light, appearance | everywhere | none | none | none: the row offers the opposite of `ThemeService.resolved()`, the theme on screen | `ThemeService.set(opposite)` after the menu closes, as both prototypes do; the sidebar control's circle needs a control on screen, so here the theme swaps at once | the menu closes; the page shows the other theme | none |
| Use the Auto theme (typed; sub "follows your system", the user menu's word) | its phrases only: auto theme, system theme | everywhere, but not while `ThemeService.choice()` is already 'system' | none | none | none | `ThemeService.set('system')` | the menu closes | none |
| Sign out (typed) | its phrases only: sign out, log out, logout | everywhere | none | none | **Confirm.** Breadcrumb "Sign out of wilco?". The note: "Unsaved description and comment drafts on this browser are dropped." Rows: **Stay signed in** first and preselected (back); **Sign out**. | `SessionStore.signOut()`, as the user menu calls it | the menu waits with the row busy, then the sign-in page | false → the user menu's sentence, "Could not sign out. Try again.", as a failure toast; the menu closes by the plain-close rule |
| Pages: Issues, Backlog, Board, Members, Settings of any project you see; Projects, People, Connect your assistant; Custom fields; New project | the page name; projects: their key | everywhere (workspace pages, Custom fields and New project typed-only while a project is current) | for project pages, a project you see | Custom fields: `can('defineFields', 'Organisation')`; New project: `can('create', 'Project')` | none | `Router.navigateByUrl` | the page; focus by the arrival rule | the route's own (Not found, guards); a cancelled navigation gives focus back by the plain-close rule |
| Project: Depot floor DPF | name, key | everywhere | `ProjectsStore` | the project is listed for you, not archived | none | `switchTarget(url, key)`: the same view of that project (Board stays Board), else its Issues | the page | as a page |
| Issue: DSP-22 Keep the day's stops… | key, title | everywhere | search or lookup | readable (the API answers only what you see) | none | navigate to `/issues/:key` | the issue page | the issue page's missing state |

C's "Assign to me" row is not built: it saved on Enter from the search list. Assigning yourself is the Assign step, with you preselected where that is safe.

### Recent issues

A new client list, like the project recents, under the storage key `wilco.recent-issues.<personId>`, newest first, at most 5. Blocked or unreadable storage means none. The issue page writes it each time it shows an issue (state ready) and after its own changes. Each entry is the key, the title, and the status's name and colour token as last seen, so the row can draw its glyph without a request. The status shown is the one last seen on this browser (see "Calls made while writing").

### Accessibility

- **The dialog.** It is a CDK `Dialog` with `role="dialog"`, `aria-modal="true"`, `aria-label` "Search or jump to", `disableClose` (the menu runs its own Escape order and veil click), `closeOnNavigation` (back and forward), the `wl-veil` backdrop, and `autoFocus` on the field. `restoreFocus` is false, because the menu restores focus itself as described above. Its `aria-owns` names the announcer (`announcerId`), so the live region is heard inside the modal.
- **The field.** It is `role="combobox"`, `aria-expanded="true"`, `aria-autocomplete="list"`, `aria-controls` the listbox, and `aria-activedescendant` the selected option. The attribute is removed when nothing is selected. It is labelled "Search or jump to" at the root and "Move DSP-14 to: Pick a status" in a step. `aria-describedby` names the message element and the scope note. It has `autocomplete="off"` and `spellcheck="false"`.
- **The listbox and groups.** `role="listbox"` with the name "Results". Each group is `role="group"` with `aria-labelledby` its label; the label element carries `role="presentation"`. Every row is `role="option"` with an id, `aria-selected`, and `aria-disabled="true"` for a locked option (with "not allowed from Code review" in visually hidden text). Options carry no `aria-keyshortcuts`, because in the menu the letter types into the field; the key cap is `aria-hidden` and the option's hidden text says "(C on this page)" or "(E on this page)". Options carry `tabindex="-1"`, as the project switcher's options do. There is no text without a role inside the listbox: the messages, a step's note and the scope all sit outside it, and axe's `aria-required-children` must pass.
- **The live region**, polite, after the list settles (300 ms after typing, 500 ms after opening):
  - "12 results", "1 result", "No results". Locked options are not results;
  - on entering or leaving a step, the field's label, then the step's note when it has one, then the count, then the locked options when there are any ("Move DSP-14 to: Pick a status. 3 results, 4 not allowed from Code review." or "End Route stability now? Unfinished issues move to Depot handover, and Depot handover begins today. 2 results.");
  - "No DPF-99. It does not exist, or you cannot see it.";
  - "Nothing matches zzqx.";
  - "Still searching";
  - "Titles could not be searched. Keys still open issues.";
  - "Pick a status.", "Choose a resolution.", "Pick a person.", "Pick a sprint." when Enter finds nothing selected;
  - after an action, its success sentence ("Moved DSP-14 to Ready for QA.").
- **Tab order.** Tab stays inside the dialog through the CDK focus trap, over the controls in DOM order: Back (in a step), the field, Close (narrow or touch). Focus starts in the field. Tab never changes the results.
- **Forced colours.** The highlight's fill disappears, so the selected row also draws a 2 px `Highlight` outline. The accent bar is `Highlight`, locked rows are `GrayText`, and the matched-letter underline stays. The caret is left to the system.
- **390 px and touch.**
  - The Close button is always reachable, with the on-screen keyboard open too (the list cap above).
  - Rows stay 38 px tall, with the whole row as the target.
  - The list scrolls inside the card, and the veil below the card always shows.
  - No horizontal scroll.
- **axe.** The open state, a step, the no-match and missing-key messages and 390 px are scanned in both themes. The recommended prototype failed `scrollable-region-focusable` on its scrolling list. The build follows the project switcher's pattern (focusable `tabindex="-1"` options in the scroll container) and must pass with no rule switched off.

### Architecture in the Angular app

Eager (initial bundle), all in `shell/`:
- **The launcher.** A `document:keydown` host listener on the eager `Sidebar`, active only while a person is signed in. It applies the Opening rules, checking for another overlay through the DOM selector above, and calls `openCommandMenu()`. That function imports `./command-menu` on first use and calls its `open(injector, returnTo)`. If the chunk fails (a stale tab after a redeploy, or offline), a toast says "Search could not be loaded. Reload the page and try again.", as New issue does. A `pointerenter` or `focus` on the sidebar field or the top line's button starts the import early.
- **The sidebar field and the narrow search button.** Template and styles in `sidebar.html` and `sidebar.css`. The panel's root class `wl-command-menu` appears in neither, so the bundle check below proves something.

The budget: the launcher, the field and the button come to under 2 kB. Nothing eager imports `@angular/cdk/dialog`, `ProjectsStore`, `IssueStore` or the registry's consumers. The shell design's rule stays: the field ships only with a working menu.

A new app service, `commands/`. It is added to `SERVICES` in `scripts/ui-boundaries.test.mjs` and to the table in design system 6.4. Features import it, and so does the shell. It imports only contracts types, Angular and other services.
- `commands/command-registry.ts`: the registry that pages fill.
- `commands/recent-issues.ts`: `readRecentIssues(person)` and `rememberIssue(person, entry)`, on the pattern of `session/drafts.ts`.

Both are tiny. They load with whichever lazy chunk injects them first, and nothing eager imports them.

```ts
/** What the page on screen offers the menu. Labels are localised by the page. Icons are named by string, since a service may not import ui/. */
export interface PageCommands {
  subject?: { key: string; title: string | null }; // the issue group's label; title null while loading
  loading?: true;                           // the issue page before ready: the "Loading DSP-14…" row
  verbs: readonly CommandVerb[];            // in the fixed verb order; the menu sorts by id to be sure
}
export type VerbId = 'move' | 'assign' | 'sprint' | 'copy' | 'edit' | 'new-issue' | 'plan-sprint' | 'end-sprint';
export interface CommandVerb {
  id: VerbId;
  label: string;
  synonyms: readonly string[];
  icon: string;
  value?: CommandValue;                     // drawn at the row's end
  keys?: 'C' | 'E';                         // only where that key works on this page
  typedOnly?: { phrases: readonly string[] }; // end-sprint
  step?: () => CommandStep;                 // data changes only through a step
  open?: (how: { title: string | null; returnTo: HTMLElement | null }) => void; // a dialog, an editor, the clipboard: never a save
}
export type CommandValue =
  | { kind: 'status'; name: string; color: string }
  | { kind: 'person'; person: PersonRef | null }
  | { kind: 'text'; text: string };
export interface CommandStep {
  crumb: string;                            // "Move DSP-14 to"
  placeholder: string;
  scope: string;                            // "Now Code review"
  note?: string;                            // shown in the message element and said on entering (End sprint, Sign out)
  groups: readonly { label: string; options: readonly CommandOption[] }[];
  preselect: string | null;                 // the option id, or nothing; the menu clears a committing one when the verb (not Move) was row 1 of an empty query
  nothingSelected: string;                  // said when Enter finds no selection ("Pick a status.")
}
export interface CommandOption {
  id: string;
  label: string;
  sub?: string;
  glyph?: CommandValue | { kind: 'icon'; name: string };
  meta?: string;
  locked?: string;                          // why, for the hidden text
  next?: () => CommandStep;                 // the resolution step
  back?: true;                              // "Keep it running", "Stay signed in"
  commit?: () => Promise<boolean>;          // the page's handler; true when saved, false when refused or already on its way
  said?: string;                            // announced when commit answers true
  waits?: true;                             // keep the menu open, busy, until the answer (End sprint, Sign out)
}

@Injectable({ providedIn: 'root' })
export class CommandRegistry {
  /** The commands of the page on screen, or null. */
  readonly page: Signal<Signal<PageCommands> | null>;
  /** Sets `page` to `commands`. On destroy it sets `page` to null only if `page()` is still that same signal, so a page destroyed after the next one provided never wipes the newer one. */
  provide(commands: Signal<PageCommands>, destroyRef: DestroyRef): void;
  /** New issue asked for from a page without the button: the Issues page of that project takes it once. */
  readonly newIssueRequest: WritableSignal<{ projectKey: string; title: string | null } | null>;
}
```

How pages contribute, with no import of the shell. Each page calls `inject(CommandRegistry).provide(computed(...), inject(DestroyRef))` in its constructor. The `computed` reads the stores' signals (`IssueStore.issue()`, `.project()` and the rest), so the commands follow what the page shows. This matters on the issue page: `issues/:key` is one route, so going from DSP-14 to DSP-15 reuses the page and its constructor does not run again. The closures call the page's own handlers, so the stores stay page-provided and every outcome is said by the page as today.
- **`issues/issue-page.ts`**: Move, Assign and Add to a sprint as steps built from `IssueStore.issue()`, `.project()`, `.people()` and `.sprints()`, ending in the page's `move`, `pick` and `plan`. The Move step uses `orderTargets` from `issues/move-order.ts`. Copy and Edit as `open`. The `subject` is the issue, with `loading` until it is ready. It also calls `rememberIssue`.
- **`issues/issue-list-page.ts` and `issues/board-page.ts`**: New issue (`open` → `NewIssueButton.open({ title, returnTo, fromMenu: true })`). The Issues page also takes `newIssueRequest` (below).
- **`issues/backlog-page.ts`**: New issue, Plan a sprint (`open` → `planSprint({ fromMenu: true })`), and End the sprint (a confirm step whose commit is `endNow`).

The menu's own New issue. When the page's commands have no `new-issue` verb and there is a current project, the menu adds its own: label "New issue", no key cap, gated by `mayWork` on that project's `ProjectsStore` list item (it carries `role` and `archivedAt`). The issue page, Members and every Settings section rely on it. Its `open` sets `newIssueRequest` to the project's key and the title, then calls `navigateByUrl('/projects/KEY')`. The registry injects `Router`. The request survives the end of the navigation that carries it, since the Issues page loads its project after that. It is cleared when that navigation is cancelled or fails, or when a later navigation starts. The Issues page takes it in an effect once its store's project is loaded and its key matches: it clears the request, and if `mayWork` is true it calls `NewIssueButton.open({ title, returnTo: null, fromMenu: true })`. If `mayWork` is false (the role changed meanwhile), it clears the request and says nothing: the page already shows its read-only state, and focus stays by the arrival rule.

The lazy chunk lives in `shell/`. The shell may import ui/, the app services and feature stores. The styleguide may not import `shell/`, so the presentational part is a molecule.
- **`ui/molecules/command-panel.ts`**: the presentational panel. The input row, breadcrumb, Back and Close, the message, the listbox with groups and rows, the highlight and the footer, driven by a plain view model. Built from atoms: icon, status glyph, issue key, face, project tile (gaining size 16), key cap. Its component styles stay under the 4 kB budget; if they pass it, the row moves to an atom `ui/atoms/command-row.ts`.
- **`shell/command-menu.ts`**: the container. It opens the dialog with `injector.get(Dialog)`, holds the level stack (root, then steps) and the selection by row id, and runs the Escape order, the debounced search, the lookup, the list height and the `visualViewport` listener. It reads:
  - `CommandRegistry`;
  - `ProjectsStore.ensure()` for projects and other projects' pages;
  - `SessionStore` (person, `can`, `signOut`);
  - `ThemeService`;
  - `ToastService`;
  - `Router` with `currentUrl()` and `projectKeyOf()` for the current project, and its events for closing;
  - `ApiClient` for `GET /projects/:key/issues` and `GET /issues/:key` with the contracts' `issueListSchema` and `issueSchema`;
  - `readRecentIssues`;
  - the announcer.
- **`shell/command-rank.ts`**: the pure ranking (`rank(query, rows, context)`) with the pending-search rule for row 1, the typed-only phrases, and the exact-key and bare-number parsing (upper-cased), so the specs need no DOM.

The Move step's order is a feature's concern, and a feature may not import `shell/`, so it lives with the issues:
- **`issues/move-order.ts`**: `orderTargets(project, issue)`, pure, next to `move-panel.ts`. It uses `lanesOf` from `issues/board.ts` for open and done, and a status's position is its index in `project.statuses` (the Status schema has no position field). It returns the allowed targets in the order forward, done, backward, the locked statuses, and the preselected target.

Moves that keep the boundaries:
- `readRecent`, `rememberRecent`, `switchTarget` and `switcherRows` leave `shell/project-switcher.ts` for `shell/recent-projects.ts`, so the menu's chunk does not pull in the switcher component.
- `mayWork` moves unchanged from `issues/project-role.ts` to `session/project-role.ts`, so the menu (in `shell/`) can gate its own New issue, and the issues feature imports it from there. Its parameter is already `Pick<ProjectDetail, 'role' | 'archivedAt'>`, which a `ProjectListItem` satisfies.

Changes to existing parts:
- `IssuePage.move`, `pick` and `plan` return `Promise<boolean>`: true when the outcome is ok. They still call `settle`, so every refusal is said by the page as today. A move already on its way (`IssueEditor.move` answers null) is false and says nothing. The page's own controls ignore the value.
- `BacklogPage.endSprint` is split: its confirm stays in `endSprint`, and the rest becomes `endNow(sprint): Promise<boolean>` (the end, the toasts, the focus to the sprints' heading and the `ended()` sentence), which answers the outcome's `ok`. The page's button keeps its dialog; the menu's confirm step calls `endNow`.
- `NewIssueData` gains `title?: string` and `fromMenu?: true`; the dialog starts with the title, its caret at the end.
- `NewIssueButton.open` takes `{ title, returnTo, fromMenu }`. Its "a dialog is already open" check stays: the menu closes first and calls `open` after its own `closed` emits.
- `BacklogPage.planSprint` takes `{ fromMenu }`, passed through `openSprintDialog` to the sprint dialog.
- The New issue dialog and the sprint dialog, given `fromMenu`, ignore Enter until they have seen another keydown or a pointer press inside them. Mod+Enter and the buttons work at once.
- `app-project-tile` takes the size 16 (no letters).
- The sidebar gains the field and the narrow button.

i18n: every label, placeholder, scope note, message, synonym list, phrase list and live sentence goes through `$localize`, with named placeholders (`$localize\`Move ${key}:key: to…\``). Synonym and phrase lists are one comma-separated localised string per action, so translators can add words. Sentences that exist are reused, not written again: the board's copy toast, the sprint card's "working days left", "Last day" and "Begins on", `SPRINT_ACTIVE`, the rail's "Unassigned" and "Backlog", the user menu's "Auto follows your system" word and "Could not sign out. Try again.", and the backlog's confirm body. The new ones include the copy failure toast "The line could not be copied. Copy it from the issue's header." Key caps follow the platform through `shortcutCaps` and `shortcutAria`.

The styleguide: a "Command menu" section (`styleguide/command-parts.ts`) on `ui/molecules/command-panel.ts` with invented data. It shows:
- the board's empty list;
- the issue page's empty list with current values;
- a typed list with matched letters and late rows;
- the Move step with locked statuses;
- the resolution step;
- the End sprint confirm with Keep it running selected and its note;
- the no-match message with New issue “…”, selected and not selected;
- a missing key;
- the lookup row;
- the panel at 390 px with Close.

The styleguide spec scans it with axe in both themes, walks it by keyboard and checks it at 390 px, as for the other sections.

## Calls made while writing

- Mod+K inside a field: it opens the menu everywhere except where it was already handled (the description editor's Link) or while another overlay has content. It is a chord, not a single key, so 2.1.4 does not apply, and no field uses it for typing.
- The registry is not eager. Only the launcher, the field and the narrow button are in the initial bundle; the registry loads with the first lazy chunk that injects it (a page or the menu). This is smaller than the eager registry the prototypes' notes suggested, and pages still fill it before the menu opens.
- Groups while typing: kept, with labels and ordered by their best row (C), not the recommended's single unlabelled list. C's look was the owner's reason, and the labels also state the search scope. General is always last.
- List height: it hugs its rows up to 420 px (judge 1, and the recommended), not C's fixed 420, whose empty card was a defect. Judge 2 asked for no change of card height on each keystroke. The two are reconciled, not both met: the card's top never moves, the empty list is at the cap, the list never shrinks while a search is pending, so the late rows of a query fill it in place, and it takes its own height once the query settles, and a step holds the taller height for `--dur-base`, which judge 1 allowed. See "Open for the owner" 8.
- Row 1: one fixed order of verbs with unavailable ones left out, and the current project's group always before Recent. This keeps muscle memory, and Enter on an empty query never leaves the project. On an empty query only Move may be committed by ⌘K ↵ ↵: Assign or Add to a sprint as row 1 opens its step with nothing selected. A confirm's safe option stays preselected, and a verb reached by typing keeps its preselection.
- "Assign to me" as its own row: not built. It saved on Enter from the search list. The Assign step preselects you instead, only when you are not the assignee and Assign was not row 1 of an empty query.
- Add to a sprint preselects nothing. Preselecting by position put the issue in whichever sprint came first.
- Move step preselection: the first forward target, then (for an open issue) the first done target, and nothing when only backward moves exist. A backward default was the worst defect both judges found.
- The Move step's options are named by their status, as the board's Move to names them, with the transition's name as the sub when it differs. See "Open for the owner" 5.
- Step words follow the views that already show the same thing: "Unassigned" first as in the rail, Backlog first and "· active" as in the rail's Sprint, the sprint card's day words, the board's copy toast, the user menu's "Auto".
- End the sprint: an in-menu confirm step with Keep it running first and preselected, and the page's own confirm wording in the note. It is typed only, by its own phrases, and on the backlog only, where `BacklogStore` lives. It is a step and not the page's `ConfirmDialog`, so it stays in C's one panel. Its destructive row has no meta: no data the web has gives the count of open issues in a sprint (the tally counts sizes, done ones included).
- End the sprint, Sign out and Use the Auto theme match only a phrase they start, from 3 characters. "finish" finds End the sprint, which opens a confirm with Keep it running selected, so the match is harmless; "sprint" alone and the sprint's name never do.
- No fast Enter away from the project: while a title search is pending, a row 1 from outside the current project (another project or its pages, a workspace page, General, Sign out) is not selected, unless the query is that project's whole key. This one rule covers title words that happen to match another project ("dep"), the theme ("dark") or Sign out ("log").
- New issue “…” on a miss: preselected only where it opens the dialog in place (Issues, Backlog, Board). Elsewhere it would leave the page on a typo, so it is shown with "Opens Issues in Dispatch" and not selected. Never for a missing key. The no-match state waits for the search, so it never flashes before late rows.
- New issue away from Issues, Backlog and Board: the menu's own verb, a jump to the project's Issues page, which opens the dialog with the title. C's prototype did the same from the issue page, and it avoids a second create path. A request the Issues page cannot take is dropped silently, since the page shows its read-only state.
- A dialog the menu opens (New issue, Plan a sprint) ignores its first Enter, so the menu's ↵ ↵ never creates an issue or plans a sprint. The dialogs opened by their own buttons do not change.
- Keys are upper-cased before use, because the API and the issue page take keys as given.
- The theme rows run on Enter and close the menu, as both prototypes do (a local preference, reversible at once). Sign out goes through a confirm step with Stay signed in preselected, because it drops unsaved drafts. See "Open for the owner" 7.
- Recent issues show the status last seen on this browser. There is no endpoint to read several issues by key, and the search results are always live.
- "All matches in Dispatch" without a count: the API returns a cursor, not a total.
- Cancellation: stale answers are dropped by a sequence number, not aborted, because `ApiClient.get` takes no signal. Adding one is a small later change.
- Radius 16 at every width, and the step slide by `--shift-md` (8 px): tokens only. The recommended used 14 and 12 px under 640 without tokens.
- The project tile at 16 px draws no letters.
- On touch, the footer keeps the scope note and drops the key hints. The scope is honest information, and the hints are keyboard-only.
- Options carry no `aria-keyshortcuts`, since the letters type into the field there; the cap is `aria-hidden` with hidden text "(C on this page)".
- No axe rule is switched off. The scroll container follows the project switcher's pattern.
- Title search across every readable project (2026-11-25, after this design was written): the API gained `GET /api/v1/issues?text=` (the title contains the text, or the key starts with it, across every project the person can read, newest change first, 7 rows by default and 20 at most, no cursor; each row carries its project's key and name; `issueSearchQuery` and `issueSearchSchema` in the contracts). The title search therefore runs as that one request and finds titles in every readable project, not only the current one. The current project's matches come first, then the others, each with its project shown on the row, as the issue row of another project is drawn above. The scope note and the no-match wording say so. Every safety rule stays: late rows never move the selection, and no fast Enter leaves the project while a search is pending. The plan's part 5 records the change. As built (part 5): the menu asks for 20 rows (the most the endpoint gives) and puts the current project's first, so a match of the current project older than 20 newer matches elsewhere is not shown, and "All matches in Dispatch" (the Issues list searched for the same words) is offered when the answer came back full or the current project's matches pass the group's 7. A whole key still sends two requests, the lookup and the one search, which finds key prefixes in every project, so no project is picked from a typed key. Without a current project titles are searched too. The scope note says "Issues in every project, Dispatch first" (or "Issues in every project" without a project), the wait says "Searching every project…", and the miss's line says "Issue titles and keys are searched in every project you can see." (for a query of one character, which runs no search, it says "Type 2 or more characters to search issue titles and keys." instead) The search leaves archived projects out, so on an archived project's pages its own titles are not found. This supersedes the non-goal "Title search across projects", the anti-goal about cross-project title search, goal 3's "by title in the current project", the first item of "Later", and the sentences of "Ranking while typing" and "Server rows" that name `GET /projects/:key/issues`, `limit=12`, the key's project for the search, and recent issues as the only titles without a project.
- Delete the issue (2026-11-26, after this design was written, with the API's delete): on the issue page, for a project's Admins in a project that is not archived, a sixth verb of the issue's group, "Delete DSP-14…" with the existing `close` icon (no bin icon is drawn). It is typed only, by its phrases ("Delete DSP-14", "delete issue", "delete the issue", "remove issue"), as this design keeps destructive rows out of the empty list. It is an `open`, not a confirm step as End the sprint is: it opens the app's confirm dialog (the comment delete's pattern, Cancel focused, so ↵ ↵ deletes nothing), and once deleted the issue list opens with the toast "DSP-14 deleted." and the issue leaves Recent. The menu is its only place until the owner approves a visible one.
- Use wilco from the terminal (2026-12-11, after this design was written, with the wilco CLI): a typed-only row in General, everywhere, with the `prompt` icon. It is found by its label and by its synonyms "terminal", "CLI", "command line" and "wilco command" (a synonym that starts with the query), never in the empty list. Enter opens `/connect?use=cli`: Connect chooses the wilco CLI tile, takes the name off the address and brings the CLI's steps into view, their heading focused. Where sign-in is off (plain http that is not loopback) there are no tiles, so it opens the token form with the token panel's wilco CLI tab chosen, and the panel shows the CLI's token line after Create token.

## Open for the owner

1. C put "Move an issue to…", "Assign an issue to…" and "Add an issue to a sprint…" (pick the issue, then the value) in the board's and the backlog's top group. The first version leaves them out: dragging, Alt+Arrow and the handle's Move to already move a card you can see, the board store has no assign method, and the recommended prototype and one judge set them aside. Say if they belong in the first version. Each is one more step of the same kind.
2. ⌘K inside the description editor inserts a link today, and the first version keeps that, so the menu does not open from inside the editor (or from the New issue dialog, which is modal). Say if the menu should win there instead. That would move Link to another chord.
3. The highlight. C drew it as a ringless fill on its own `--sel` colour, which judge 1 praised. The app has no such token, and the approved overlay mockup and the project switcher's active row both use a `--hover` fill with a hairline ring. Consistency between views is a hard rule, so the first version builds the switcher's look plus the accent bar. Say if C's ringless fill is wanted: that is one new token, and the switcher would change with it.
4. The resolution step. Both prototypes preselected the first resolution, so Move to Done was ⌘K ↵ ↓ ↵ ↵. The issue page's move panel asks "Choose a resolution." with nothing chosen. The first version follows the panel: nothing preselected, one more arrow key. Say if the prototypes' default is wanted.
5. The Move step's names. The issue page's status pill names each move by its transition ("Send to QA"), in the order the API sends; the board's Move to names each target by its status. The first version follows the board, with the transition's name as a quiet sub when it differs, because the step orders and locks statuses, not transitions. Following the pill would make the transition's name the label, and the locked group (statuses with no transition) would read differently from the allowed one.
6. What "Current" marks. On an issue page the sidebar marks Issues as current; the menu leaves it unmarked, so Enter on Issues opens the list instead of only closing. The current project is marked with the switcher's check and hidden "(current)", and the page you are on with the word "Current", since the sidebar's active style has no word to borrow. The alternative is to follow the sidebar on the issue page too, which turns Enter on Issues there into a plain close.
7. Sign out and the theme from a typed word. The first version gives Sign out a confirm step (Stay signed in preselected) and keeps the theme rows running on Enter, both behind the rule that no row outside the current project is selected while a title search is pending. The alternative is Sign out on Enter, as both prototypes had it: one keystroke less, and a fast Enter after the answer lands would sign out and drop drafts.
8. Card height while typing. The first version lets the list hug its rows (judge 1): the top never moves, and the bottom edge never moves up while a search is pending, only once the query settles. The alternative is C's fixed 420 px list, which meets judge 2's "no change in card height on each keystroke" and brings back the empty card under a few rows that both judges named as a defect.
9. A bare number. "2026" is read as the key DSP-2026 (preselected) and its titles are searched too. A fast "2026 ↵" can open a missing issue page; nothing changes. The alternative is to read a number as a key only up to the project's highest known key number, which needs that number from the recents or a search, and would preselect a title row instead.

## Verification

Unit specs:
- `shell/command-rank.ts`:
  - exact key first in any case, upper-cased ("dpf-11" gives DPF-11);
  - a whole key and the key-prefix search merged by key, the exact one first;
  - a bare number as the current project's key, marking only the digits, with its title rows below;
  - a key prefix searched in its own project;
  - "new" ranks New issue above New project;
  - "board" on the board ranks the current Board first, marked Current;
  - typed-only rows absent from the empty list;
  - End the sprint found by "end", "end spr" and "finish", never by "sprint", "route" or the sprint's name;
  - synonyms ("done" finds Move on an issue page), tried only when the label misses;
  - a row with no text match is never shown, whatever its bonuses;
  - while a search is pending, "dep" on the Dispatch board selects nothing (Depot floor is shown), "dpf" selects Depot floor, "bac" selects Backlog, "log" and "dark" select nothing;
  - General is last;
  - New issue “…” offered for free text and never for a key, a missing key, a Viewer, an archived project or without a project; preselected on Issues, Backlog and Board only; not shown before the search has answered.
- `issues/move-order.ts`: `orderTargets` puts forward first, then done, then back, leaves the current status out, locks the rest, preselects the first forward target, a done target only for an open issue, and nothing when only backward moves exist or the issue is done.
- The container, with a fake API:
  - the selection is kept by row id when late rows arrive, and when the page's commands change;
  - the list never shrinks while a search is pending, and takes its own height when the answer lands;
  - the lookup row turns into the issue row, or into the missing message with nothing selected;
  - stale answers are dropped;
  - the debounce;
  - "Still searching", and the failed-search message;
  - the Escape order and Backspace only in a step;
  - a held Enter (repeat) on DSP-14 opens nothing; a step's option needs an Enter pressed in that step;
  - Assign or Add to a sprint opened as row 1 of an empty query selects nothing; typed "assign ↵" preselects you; a confirm always preselects its `back` option;
  - commit false: no success sentence;
  - while End the sprint or Sign out waits, Escape, ⌘K, the veil and Close do nothing;
  - focus return to the opener, the sidebar field or the narrow button; none after a jump; back to the opener when the jump is cancelled;
  - closing on `NavigationStart`;
  - a click on a row runs it; a press in the card keeps focus in the field.
- The registry: provide and take away on destroy; A destroyed after B provided leaves B; `newIssueRequest` taken once, cleared after a second navigation, and cleared with no dialog for a Viewer.
- `recent-issues`: per person, at most 5, newest first, blocked storage.
- Permissions:
  - a Viewer sees only pages, projects, recent issues and General;
  - an archived project shows no verbs;
  - Custom fields and New project follow their `can` rules;
  - the issue with no transitions has no Move;
  - a done issue has no Copy, and a resolved one no Add to a sprint;
  - the menu's own New issue follows `mayWork` on the project list item.
- The launcher:
  - Mod+K opens from a text input;
  - not while an overlay pane has content (a modal or a popover); it opens after the project switcher has been opened and closed;
  - not when already prevented;
  - it toggles;
  - a chunk failure gives the toast.
- The New issue and sprint dialogs: opened with `fromMenu`, the first Enter does nothing, Mod+Enter creates; opened without it, nothing changes.
- `IssuePage.move`, `pick` and `plan` answer true on ok and false otherwise; `BacklogPage.endNow` answers the outcome.
- `app-project-tile` at 16 draws no letters.
- The boundary test passes with `commands/`, `issues/move-order.ts` and the moved helpers.

A browser flow, `e2e/flows/command-menu.spec.ts`, at 1440 and at 390 × 844 with touch. It covers these journeys:
- Open with ⌘K / Ctrl+K and from the sidebar field, and from the slide-over and the top line's button at 390.
- Jump to a page ("bac ↵") and to another project keeping the view (on the board, "dpf ↵" opens `/projects/DPF/board`).
- An exact key from another project, fast (`dpf-11 ↵` before the answer opens `/issues/DPF-11`), and a missing key with nothing selected.
- Move an issue through the status step: ⌘K ↵ ↵ moves forward, and the pill and the history show it. Move to a status with resolutions through the resolution step; Enter with nothing selected says "Choose a resolution."
- On a done issue, ⌘K ↵ ↵ changes nothing.
- Assign yourself (⌘K ↓ ↵ ↵) and someone else by typing their name; when you are already the assignee, ⌘K ↓ ↵ ↵ changes nothing.
- Add the issue to a sprint by picking it, and take it back to the backlog.
- End the sprint by typing "end sprint": ↵ ↵ keeps it running, and ↓ ↵ ends it, with the page's sentence and focus on the sprints' heading.
- New issue with the typed title from a no-match on the board: ⌘K zzqx, wait, ↵ ↵ leaves the dialog open with "zzqx" in the title and creates nothing; then Mod+Enter creates it. From the issue page, the no-match row is not selected; picking it goes via Issues and opens the dialog.
- On the backlog, ⌘K plan ↵ ↵ plans nothing.
- On the issue page, ⌘K x ↵ stays on the issue.
- The Escape order (step, then text, then close) and focus return.
- A 409 on a move shows the page's conflict banner.
- The whole journey from the keyboard only, with Tab reaching Back and Close.
- At 390 × 500 (a viewport with the on-screen keyboard open): Close and some veil stay visible.

axe runs in light and dark on the open state, a step, the no-match and missing-key messages, and at 390. Reduced motion: no running animation longer than 1 ms. No horizontal scroll at 390.

Budgets:
- The initial bundle stays under the 396 kB warning. Its growth over today's about 383.7 kB is recorded in the PR and is expected under 2 kB.
- The menu chunk's size is recorded.
- `scripts/initial-bundle.mjs` gains a fourth marker, `COMMAND_MARKER = 'wl-command-menu'`, the panel's root class. As with the other three, it must be in some chunk, or the check proves nothing, and in no `main-*.js`, with the reason "the command menu is in the initial bundle: only the launcher loads it, with import()". `scripts/initial-bundle.test.mjs` gains the same case, and the script's header and success line name the menu.
- Component styles stay within the 4 kB `anyComponentStyle` budget, which is an error, not a warning. `sidebar.css` is already about 3 kB, so it is measured after the field and the narrow button are added; if it nears 4 kB, their rules move to `shell/shell.css`, next to `.wl-nav-link`, which the field resembles.

A reviewer who did not build it opens the app next to `c-actions/index.html` and `recommended/index.html` in the browser, in both themes, at 1440 and 390. The reviewer compares the panel, the rows, the steps, the highlight and the motion, and checks every row of the empty-state table against the running app.

## Build order

1. The `commands/` service (the registry and recent issues), the boundary test and design system 6.4. Move the switcher's helpers to `shell/recent-projects.ts` and `mayWork` to `session/`. Add the new tokens and the project tile's 16 px size.
2. `ui/molecules/command-panel.ts` with the styleguide section and its spec.
3. `shell/command-rank.ts` with its specs. Then `shell/command-menu.ts`: the root level (pages, projects, recents, general, the menu's own New issue, the empty-state rules), typing, the search and lookup, the list height, the Escape order and focus return.
4. The launcher, the sidebar field and the narrow button, in the same change as a working menu.
5. Page contributions and the changes they need:
   - `issues/move-order.ts`, and `IssuePage.move`, `pick` and `plan` answering a boolean; then the issue page (Move with resolutions, Assign, Add to a sprint, Copy, Edit, `rememberIssue`);
   - `NewIssueData.title` and `fromMenu`, the first-Enter guard in the New issue and sprint dialogs;
   - Issues and Board (New issue with a title, `newIssueRequest`);
   - the backlog (New issue, Plan a sprint, End the sprint with `endNow` split off).
6. The flow, axe, the budgets and the bundle marker. Then README, design system (section 5 inventory, 6.4, 8) and spec updates, and the reviewer's comparison.

## Later

- Title search across all projects for the web. The service supports it (`projectKey` undefined, ordered by update), but only the MCP `search_issues` tool exposes it. It needs a web endpoint. Until then other projects' issues are found by a full key or among recent issues, and the scope note says so.
- Search results by relevance: the list API orders by backlog rank, so a better title match can fall outside the 12 asked for.
- A `pg_trgm` index on `issue.title`, if the menu's search on each settled query is measured slow (the note in migration 0006).
- A lighter lookup than `GET /issues/:key`, which returns the whole issue, description included, for each whole key typed.
- The count of open issues in the End the sprint confirm, which needs a count the API does not give.
- Issues assigned to a person, first per project ("Issues assigned to…" as a step through the list API's `assignee` filter), and across projects with new API. The per-project step is built (2026-11-26): typed only, in the current project; across projects is still later.
- Move, Assign or Add to a sprint of another issue from the board or the backlog (Open for the owner, 1).
- A note on a move, as the move panel offers.
- Settings sections (Types, Statuses, Workflow, Fields, Changes) as typed pages. Built 2026-11-26, for the current project only.
- Folding the sidebar from the menu, which needs the collapsed state shared out of `Sidebar` (the menu only reads it, from the class).
- Typed prefixes (`#`, `>`), left out: the groups keep the list short enough.
- Comments and custom field values as more actions with a step.
- A caller's abort signal on `ApiClient.get`, so stale searches stop on the network as well.
- Recent issues with their live status, if an endpoint to read several issues by key ever exists.
