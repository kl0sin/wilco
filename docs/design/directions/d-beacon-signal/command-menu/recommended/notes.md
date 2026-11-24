# Recommended: one list, with second steps

The base is **A (one list)**. On today's API it reaches the three common goals in the fewest keystrokes: open an issue by key, jump to another project's board, and create an issue. It needs no new concepts. **C (actions first)** adds what makes it feel finished: second steps for anything that changes data, current values on action rows, locked statuses, and the page behind updating after an action. **B (scopes)** gives the scope said in the placeholder and the harmless first move on a miss. The prototype is built on C's code (its shell, data and page drawings), with A's list and ranking on top.

## What came from where

- **From A**
  - One field and one ranked list, without group labels or type tags once you type.
  - An exact key ranks first. A bare number is read as a key in the current project (22 → DSP-22).
  - A missing key says "No DSP-99. It does not exist, or you cannot see it."
  - No match explains the search scope and offers "New issue “…”".
  - Recent issues when nothing is typed, kept in a client list like the project recents.
  - The project row keeps the current view: `d ↵` on the board opens /projects/DPF/board.
  - The first Escape clears the query; the second closes.
  - The footer note "Titles in Dispatch, keys anywhere".
- **From C**
  - Every action that changes data opens a second step in the same panel: Move, Assign, Add to a sprint, End sprint.
  - A flat breadcrumb sits in the input row. Escape, Backspace on an empty field, or the Back button returns to the earlier query and highlight.
  - The Move step lists the statuses the workflow allows. It preselects the next forward one (Ready for QA from Code review), then Done (which asks for a resolution), then the step back. Statuses the workflow does not allow follow as locked rows with `aria-disabled`, and the highlight never lands on them.
  - The current value sits at the end of each action row (the status dial, the face, the sprint).
  - The page behind updates after an action, and a quiet line names the endpoint.
  - Key caps appear only for C and E.
- **From B**
  - The current project is named in the placeholder ("Search Dispatch, or jump anywhere", shortened to "Search or jump to" at 390 px).
  - A failed key lookup leaves nothing selected, so Enter does nothing until the person picks a row.
  - The 8 px inset sheet at 390 px.

## Fixed from the judges' lists

- Enter on a search row never changes data. End sprint appears only for its own words ("end", "finish sprint"…), never for the sprint's name, and its confirm step preselects "Keep it running".
- Enter on the empty query stays in Dispatch:
  - on the board and the backlog, row 1 is New issue;
  - on DSP-14, row 1 is "Move DSP-14 to…", which opens the step;
  - recents leave out the issue you are on.
- "board" on the board ranks "Board in Dispatch, Current" first, and Enter on it only closes the menu. "new" ranks New issue above New project.
- DSP-14 gives three action rows, not eleven permutations.
- Issue rows come from a simulated server 260 ms after the client rows, and the selection is kept by row id, so their arrival never moves it. An exact key is a row at once ("Looking up this key…"), so a fast `DPF-11 ↵` opens the issue. While a title search with no client rows is pending, Enter does nothing and says "Still searching".
- Messages and notes sit outside the listbox and are referenced from the input's `aria-describedby`. Groups are `role=group` named with `aria-labelledby`.
- Tab moves between the field, the Back button in a step and the Close button on touch, and stays in the dialog. It never changes the results, and Backspace only steps back out of a step.
- At 390 px or on touch:
  - there is a real Close button;
  - there is no key-hint footer and there are no row key caps;
  - the sheet follows its rows and always leaves scrim to tap.
- The panel matches the approved one: 620 wide at top 96, radius 16, a 56 px input with the caret alone in the accent colour, rows 38 px with radius 9, and the list up to 420 px. The highlight is one element that moves by transform on `--dur-fast` / `--curve-out`. The card drops 6 px from 0.98 on `--dur-base`. A step slides 12 px. Under reduced motion none of this moves.
- A row is selected by hover only when the pointer actually moves, not when rows move under a resting pointer.

## Where the judges disagreed, and what was chosen

- **Height.** One judge asked for a fixed list height; the other asked for no empty card. The list hugs its rows up to the mockup's 420 px and height is never animated. With nothing typed the list is at its cap. Typing DSP-14 on the board measured 516, 516, 516, 516, 516, 436, 146 px for the card, so it shrinks twice, at the last two keys, against A's six changes and about 480 px of travel.
- **No match.** One judge asked for New issue “…” preselected; the other asked for it not to be. It is preselected for a free-text miss, because it only opens the New issue dialog with the title filled in. For a missing key nothing is preselected.
- **Typed prefixes.** B's `#` and `>` were left out of the first version. The list stays short enough without them.

## What a first version in the app includes (no new API)

- Pages of the current project and the workspace pages, through the routes. Custom fields and New project are shown only with their permissions.
- Projects from `GET /projects`, ranked with the switcher's recents. Switching keeps the view (`switchTarget`).
- Issues:
  - `GET /projects/:key/issues?text=&limit=12` (the title contains the text, or the key starts with it) in the current project, or in the project whose key prefix was typed;
  - `GET /issues/:key` for an exact key in any project, where a 404 means missing or hidden;
  - recently viewed issues from a client list `wilco.recent-issues.<personId>` (at most 5), which is new code.
- Actions:
  - New issue (opens the dialog, with the title from the query on a miss);
  - Plan a sprint (backlog);
  - End sprint behind its confirm (typed only);
  - the theme;
  - Connect your assistant;
  - Sign out (typed only).
- On an issue page:
  - Move (`IssueStore.move` with the workflow's transitions and the resolution rule);
  - Assign (`IssueStore.update`, people from `GET /projects/:key/people`);
  - Add to a sprint (`IssueStore.plan`);
  - Copy the line;
  - Edit the description (E).

## Later (needs new API or a separate decision)

- Title search across all projects for the web. Only MCP `search_issues` has it today. Until then, other projects' issues are found by a full key or among recent issues.
- Issues assigned to a person across projects (B's @person). The assignee filter exists only per project. A per-project "Issues assigned to…" step could come first.
- `#` / `>` typed prefixes, "Fold the sidebar" (needs the collapsed signal shared out of `Sidebar`), and Move or Assign of another issue from the board (dragging and Alt+Arrow already cover it).

## Rough build size in the app

- **Eager, under 2 kB:**
  - the ⌘K / Ctrl+K listener;
  - the sidebar button and its narrow twin;
  - a store-free signal of action descriptors that the issue, board and backlog pages fill.
- **Lazy chunk:**
  - the CDK Dialog panel with the combobox (`aria-activedescendant`, as in the project switcher);
  - a pure `rank()`;
  - the debounced, cancellable issue fetch with the keep-selection rule;
  - the recent-issues store;
  - the step levels (status, resolution, people, sprint, confirm);
  - `$localize` labels.
- **Time:** about 3 days. That is A's 2 to 3 days plus the steps from C. Most of the extra goes on the shell-to-page hooks (New issue with a title, IssueStore and BacklogStore reached from the menu).
- **Tests:**
  - unit specs for `rank()` (exact key, bare number, current page, "new" order, kw-only destructive rows) and for the keep-selection rule;
  - one e2e flow at 1440 and 390 px with axe, covering open by key, the Move step, a missing key, Escape order, focus return and reduced motion.

## The prototype

`index.html` is self-contained. The strip at the top switches the page behind (Board of Dispatch, Issue DSP-14, Backlog) and the theme. The menu opens on load, with ⌘K / Ctrl+K and from the sidebar field. `../_scripts/rec-build.mjs` writes it from `rec-menu.css`, `rec-menu.html` and `rec-menu.js` plus the shell of `c-actions`. `../_scripts/rec-check.mjs` takes the screenshots (`shots`) and runs the scripted check (`check`).
