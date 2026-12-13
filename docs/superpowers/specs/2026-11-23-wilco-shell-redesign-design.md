# wilco: the app shell and interaction redesign ("Beacon, signal")

Status: approved by the owner on 2026-11-23 from the mockups in `docs/design/directions/d-beacon-signal/`, with the corrections under "The owner's corrections". Built in a night run that ends at 08:00 on 2026-11-24.

## Intent and why

The core of wilco works, but the owner cannot show the product to anyone: he said the interface looks like a prototype. His words, in short: the header with a project selected is a mess; the project switcher and the account menu are bad and the three unlabelled theme options are unintuitive; on the board a card can only be dragged by a fragment and the drag looks poor: the card should already sit in the new column while it is dragged and only be written on release; adding an issue through an input that looks like a search box makes no sense: he wants a dialog with the basic fields; adding issues to a sprint is not smooth; pages are sometimes narrow and sometimes wide; the side panels on the board and the issue page are too narrow. He wants a modern, minimal, practical product that also delights, and consistent views.

## Goals

1. One app shell with a left sidebar on every signed-in page: the project switcher, the project's views, the organisation's pages, the account row.
2. A project switcher that stays short however many projects exist: search, recently visited, "All projects".
3. An account menu with a labelled theme choice.
4. One page-width system used by every page, with generous side panels.
5. The board: a card is picked up anywhere on it, the target column lights up, the card previews live at its slot while the others make room, and the write happens on release.
6. A "New issue" dialog with the basic fields, replacing the quick-add input.
7. The backlog and sprint moves use the same lift and live-preview language and do not stutter.
8. The look of the merged direction: its tokens, type, radii, shadows, status dial and motion table.

## Non-goals

Comments, the comment composer, linked branches and a "Send to Code review" next-step button are drawn in `issue.html` but are not part of this work: they are not built in the product. No new API features beyond what the web needs here. No change to permissions, history or the MCP surface.

## Anti-goals

A redesign that breaks what works: every behaviour pinned by the existing unit specs and browser flows stays (saves, conflicts, rollbacks, focus, announcements, keyboard paths, read-only modes, 390 px, reduced motion, axe-clean states). Decoration at rest. Totals or counters that grow with data. Views that each invent their own layout.

## Constraints

Angular 22 zoneless with signals, Tailwind 4 with the `tw` prefix, `@angular/cdk`, the design system in `docs/design/design-system.md` (tokens only, the `ui/atoms|molecules|organisms|layout` boundaries, the styleguide, the token and boundary tests), budgets (initial bundle warning 396 kB, error 420 kB; 4 kB per component style; nothing eager imports the contracts barrel or zod), WCAG 2.2 AA with axe in the flows, `prefers-reduced-motion`, light and dark as equals. The browser flows run on their own stack (`scripts/e2e.sh`, port 3100).

## Approaches considered

A. A left sidebar shell (chosen by the owner). Projects and their views in one place, the organisation's pages below, the account at the bottom; the top bar goes away. Cost: the shell and every page move to the new grid, and phones need a slide-over.
B. A two-row top bar. Smaller change, but still reads as a website and takes height from the board. Rejected by the owner.

For the look, three directions were drawn (`docs/design/directions/a-beacon-grown-up`, `b-instrument`, `c-night-watch`). The owner could not choose one and accepted the recommendation to merge: A as the base (the existing identity in a real shell), the delight of C in the moment of acting, and the practicality of B. The merged direction is `d-beacon-signal`; its README records each decision between the three, the tokens, the grid, the components and the motion numbers, and is part of this design.

## The owner's corrections to the mockups

1. Board columns are much too narrow: cards are cramped. Decision: a status lane is at least 296 px wide (the mockup drew 200) and the board scrolls sideways; lanes never shrink below that to fit more of them.
2. The Done column ("this sprint") is too narrow too. Decision: 320 px open (the mockup drew 224), collapsible to a rail as drawn.
   - As built (2026-12-04, the owner: the open column covered the third lane at 1440 and most of the board beside the help): the column opens by itself only where every open lane fits beside it; otherwise it stands as the rail. The person's choice is remembered per browser: opened by hand, it stays open while a lane and a half still fit beside it (not beside the docked help at 1440 or 1200); folded by hand, it stays folded. The rule is applied again whenever the board's room changes (a resize, the help docked or closed), never on every pixel, so a press always takes effect. Measured with the demo seed: Dispatch (six lanes) starts folded at 1440 and 1920; Depot floor (four lanes) at 1920 misses by 32 px and starts folded, leaving about 230 px of the strip empty.
   - As built (2026-11-25): the folded rail takes a drop. While a card is dragged over it, it lights as a lane does, in the colour of the first done status, and the drop is the same drop on that section of the open column: the same write, the move panel (beside the rail) when that status asks for a resolution, and the workflow's refusal, which dims the rail from pick-up and says "The workflow does not go here from …" beside it while the pointer is over it. The rail stays folded and takes the focus. It shows no preview of the card; on release the card shrinks into the rail's head as it fades.
   - As built (2026-12-13, the owner: the column is narrow, it opens and folds with no motion, its rows keep an empty column where the handle was): the open column widens by the issue preview's grip (`ui/atoms/width-grip.ts`) on its left edge, 24 px wide over the gap before it, from 320 to 560 px in steps of 16 by the keys, never so wide that less than a lane and a half fit beside it, and is kept per person in the browser (`wilco.board-done-width:<person id>`); the fold rules measure the width it takes, and widening it counts as choosing it open, so it never folds under the pointer. Where the board leaves no room past 320 there is no grip, and below 600 px the one-column board has none. After a press on the rail or the fold button, what arrives comes 8 px (`--shift-md`) from where the column went and fades in over `--dur-base`; the lanes take their new width at once. A done row's Move to stands at the end of its first line, as a card's at the end of its last, over the assignee's face, which gives way while the handle shows (hover, keyboard focus, its menu open), so the row keeps no room for it at rest and its text starts in line with its section's heading; where the handle is always shown (no hover, below the split) it stands at the row's end beside both lines.
3. Some pages are too narrow. Decision: workspace pages (Issues, Backlog, Board, Projects, People, Members) are fluid with the sheet's 28 px sides and no maximum width; reading pages (Issue, Settings, organisation fields, Connect, New project) have a maximum content width of 1240 px, centred in the sheet, with a fixed side panel of 380 px where there is one (the mockup drew 1128 and 360); prose stays capped at 72 characters.
4. Views must be consistent: every page uses the same page header (one line: title, context, the page's switch, the primary action; an optional second line for filters), the same sheet, the same gutters and one of the two widths. No page keeps its own layout.

## Decisions the owner left to the builder (my calls)

- Open questions of the mockup README: lanes keep their width and the board scrolls (no folding of In QA); a dragged card stays a card until it lands (no compact shape over Done mid-drag); the "Show the grid" switch is not built; the focus ring stays the design system's.
- Recently visited projects are kept per browser (localStorage, the last five, with a safe fallback when storage is unavailable), not on the server: the switcher lists them, a search field finds any project by name or key among the projects the person can see, and "All projects" goes to the projects page. Archived projects stay out of the switcher as today.
- Theme: a labelled row "Theme" with Light, Dark and Auto; Auto follows the system and says so. The stored values stay compatible with today's (`system` becomes the Auto choice).
- "New issue": a dialog opened by the primary button on Issues, Backlog and Board and by the `C` key when no field has focus: project chip, Title (required), Description (Markdown), Type, Priority, Size, Assignee, Labels, Sprint (only when the project has open sprints and the person may plan), "Create another", Create issue (Enter in the title, or Ctrl/⌘+Enter anywhere) and Cancel (Escape, with a leave guard when something was typed). It creates through the existing create command and, when a sprint is chosen, places the issue with the existing planning command; a failure of the second step leaves the issue created and says so. The quick-add inputs go away.
- Drag on the board and in the backlog keeps `@angular/cdk/drag-drop` if it can deliver the live preview (the dragged card's placeholder is the card itself drawn at the slot, the other cards animate out of the way, the lane lights in its status colour, refused lanes dim with their reason and accept nothing); otherwise the builder may write the pointer handling by hand as the prototype does. Either way the keyboard paths (Alt+Arrow, Move to), the announcements, the optimistic store with rollback, the release-outside rule and the move panel for a resolution stay.
  - As built (2026-11-25): scrolling while dragging. Not only the board's strip: the scroller under the pointer (the strip down and sideways, the open done panel, the page when the backlog is taller than the window) scrolls after the pointer rests 240 ms within 64 px of its edge, faster the nearer the edge (up to 840 px a second, 240 under reduced motion), the page taking over at the inner one's end; never far from an edge, never past an end, and never the sidebar. The slot is measured again after every scroll, so the drop lands where the preview stood.
- A toast with Undo after a move is built only if the existing commands allow an honest undo (a second move back); otherwise the toast says where the card went without Undo.
  - As built (2026-11-25): the board's move command allows an honest undo only for a drop that changed the status without a place (an empty column, the done panel), because a place next to a card writes a new rank in the project's one order that no command can give back, and only where the workflow allows the way back, the resolution the card had is written again, and the card did not leave a done status (its day of closing would become today). Those drops offer Undo in their toast; it sends a second move from the status the drop put the card in, so the server refuses it when somebody moved the card meanwhile, and history keeps both moves. Undo also stands only while the board shows the drop as the card's last change: a read that shows a later change (somebody moved it away and back, which leaves the status as the drop left it) takes Undo back and says "DSP-231 changed meanwhile: it can no longer be put back." A change made after the board's last read and before the press is caught by the server: the move's answer carries the issue's version and Undo sends it back (`version` on the board move, sent by Undo only), so any change since, a move away and back too, refuses the move back as somebody's move and nothing is written (closed on the real API, 2026-11-25). Every other drop says where the card went without Undo. The backlog offers no Undo: its order command checks nothing about where an issue is, so a move back could overwrite somebody else's move; its moves are said as before.
- The command menu (⌘K): built as "Search or jump to": it jumps to pages and projects and finds issues by key or title in the current project through the existing search API. If the night runs short it is the first thing to be left for later, and the field is not shown without it.
- The status dial replaces the status glyph everywhere, drawn from the status category and position as the README describes, with the existing colours' roles.

## What is left to the builder

Component structure, how the old top bar's parts move into the sidebar, the migration order of pages, and how the existing tokens map to the new ones (the design system document is updated with the result).

## Verification

Each stage: unit specs first, lint, typecheck, the token and boundary tests, the build with its budgets, a real-Chrome check against the mockups in light and dark at 1440, 1024 and 390 with axe, and the full CI. A reviewer who did not build the stage checks it in the browser and by reading. Nothing is merged into `main` without a green full CI on that tree.
