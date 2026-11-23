# wilco shell and interaction redesign: night plan (2026-11-23 to 2026-11-24, 08:00)

**Design:** `docs/superpowers/specs/2026-11-23-wilco-shell-redesign-design.md`. **Mockups and the working prototype:** `docs/design/directions/d-beacon-signal/` (README.md holds tokens, grid, components and the motion table; `board.html` is the drag prototype; `_src/` holds its CSS and JS). The design document's "owner's corrections" override the mockups' numbers (lanes at least 296 px, Done 320 px, reading pages 1240 px with a 380 px panel, workspace pages fluid).

**Branch:** `feat/shell-redesign` from `main`. One stage at a time in the main tree; each stage is built by one implementer and checked by one reviewer who did not build it; the controller commits after a green full CI and merges into `main` by fast-forward.

**Global constraints:** the conventions of `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/constraints.md` and `implementer-protocol.md`; every existing behaviour pinned by specs and flows stays; specs first; tokens only; no totals; light and dark; 390 px; reduced motion; axe in flows; budgets (initial bundle warning 396 kB; component styles 4 kB); the browser flows run with `scripts/e2e.sh` on their own stack; the features drawn in `issue.html` that the product does not have (comments, composer, linked branch, "Send to Code review") are not built.

## Stage 1: the shell, the tokens and one grid for every page

- Tokens of the merged direction in `tokens.css` (both themes), mapped from the existing ones; radii, shadows, the status dial replacing the status glyph; the design system document updated.
- The sidebar: brand row with the beacon and the theme control, the project switcher (search, recent projects per browser, "All projects"; archived projects left out), the project's views (Issues, Backlog, Board, Members, Settings) when a project is in view, the organisation's pages (Projects, People, Custom fields, Connect your assistant), the account row with its menu (name, email, Theme: Light, Dark, Auto with its note, Sign out). Collapsed to icons on demand; a slide-over with a menu button under 900 px. The top bar and the old project nav go away.
- The sheet and the page header component (one line: title, context, the page's switch, the primary action; an optional filter line), in a workspace and a reading variant; the two widths as layout parts; every existing page moved onto them: Projects, New project, Issues, Backlog, Board, Issue, Members, People, Settings (its section nav inside the page), organisation fields, Connect, status and the not-found and failed states.
- The issue page's Details panel at 380 px; the board's lanes at least 296 px and Done at 320 px (layout only in this stage).
- Motion that belongs to the shell: nav hover and current, menus, the theme change as a circle of light (View Transitions with a fallback), the beacon ring; reduced-motion fallbacks.
- Done when: every page renders in the new shell in both themes at 1440, 1024 and 390 with axe clean; every unit spec and browser flow passes (selectors updated only where the shell moved a control); budgets hold.

## Stage 2: the board's drag and the cards

- Cards and lanes as drawn; a card is picked up anywhere on it; the lifted card (scale, tilt, orange rim, shadow); the origin ghost; the lane under the pointer lit in its status colour; the live preview at the slot with "Lands here" and the other cards making room; refused lanes dimmed with their reason from pick-up; the drop settle; the return on Escape, on a release outside every lane and on a refusal; the board's arrival sweep; the toast after a move.
- Everything the board already does stays: the optimistic store with layered saved moves, rollback, the move panel for a resolution, Alt+Arrow, Move to, announcements, focus, the Column select under 600 px, read-only boards, the changed marks, J and the changed filter, Show more.
- Done when: the board flow passes with its real pointer drags (updated for whole-card pick-up), a reviewer confirms the motion against the prototype in Chrome, and axe is clean mid-drag.

## Stage 3: "New issue", and the backlog's moves

- The "New issue" dialog as designed, opened by the primary button on Issues, Backlog and Board and by `C`; create, then place in a sprint when one is chosen; "Create another"; errors and the leave guard; the quick-add inputs removed and their specs and flows rewritten for the dialog.
- The backlog's rows and sprint cards in the new look, with the same lift and live-preview language as the board; find and remove the cause of the stutter when a row is added to a sprint (measure before and after).
- Done when: the backlog flow and the flows that created issues through quick-add pass with the dialog; a reviewer confirms the moves are smooth in Chrome.

## Stage 4: the command menu and the remaining polish

- "Search or jump to" with ⌘K: pages, projects, issues by key or title in the current project through the existing search.
- The pages that stage 1 only moved: the issue list's table precision, settings forms on the reading grid, the projects page, people and members, empty and failed states in the new look; the styleguide; README, spec and design-system updates; a list of what is left.

## If the night runs short

Stages are ordered by what the owner asked for first. A stage that is not finished and reviewed by 08:00 stays on its branch, is not merged, and is described in the morning report with what is done and what is not.
