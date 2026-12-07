# D. Beacon, signal

Beacon grown up is the body: navy ink on a darker rail, the page as one inset sheet, condensed titles, drawn faces and tiles, and orange kept for "something is about to happen here". Night watch adds light only at the moment of acting: the lane you are over glows in its status colour, the slot says "Lands here", and the theme arrives as a circle of light. Instrument adds the tool habits: a jump field with ⌘K, a lower one-line header, keys printed next to actions, the status dial and hairline tables.

Files: `board.html` (the working drag prototype), `issue.html`, `backlog-new-issue.html`, `issues.html`, `settings.html`, `overlays.html`. Each file is standalone. `node build.mjs` writes them from `_src/`, `node render.mjs` writes the PNGs, and `node render.mjs test` drives the prototype.

## Where A, B and C disagreed
- **Page titles.** A's Big Shoulders stays at 38 px for workspace pages and 44 px for reading pages. C's stencil is dropped, and so is B's plain 17 px title.
- **Header height.** B wins. Title, sprint with meter, scope switch and the primary action sit on one 40 px line, with filters below, so the header is 100 px instead of A's 132.
- **Status mark.** B's dial replaces A's glyphs, in A's colours: dashed ring, quarter, half, three quarters, seven eighths, then a check disc. In QA needed a step between three quarters and the check.
- **Board.** A's cards and lanes beat B's flat board. Done stays A's real column pinned at the end, not C's bottom tray.
- **Orange.** It marks the primary action, the current page, today on the meter, the landing slot, the lifted card's rim and the beacon's pulse (the mark itself stays ink at rest, logo direction D, 2026-12-07), and nothing else. C's always-on valid-lane rims are dropped: only the lane under the pointer lights.
- **Default theme.** Light, with dark a full equal. The theme control sits in the sidebar's brand row, where the circle reveal starts.
- **Keyboard hints.** B shows them always. Here they appear next to primary actions and filters, and on hover for nav rows and properties, which is quieter than B.

## Tokens
| Token | Light | Dark | Use |
|---|---|---|---|
| rail / sheet / lane / card | #E9EDF4 / #F6F7FA / #ECEFF4 / #FFFFFF | #070B17 / #0D1324 / #111930 / #18213A | shell, page, columns and quiet fills, cards and panels |
| text / text2 / text3 | #0E1428 / #3A4359 / #545E76 | #EAEEF8 / #BAC2D6 / #A1AAC1 | text3 is at least 4.98:1, including on a lit lane |
| control / meter future | #848CA0 | #6E7892 / #56618A | borders and ticks, at least 3:1 |
| signal / on signal / soft | #FF4F00 / #0E1428 / #FFEDE3 | #FF6420 / #0A0F1E / #3A1E12 | navy on orange is 5.5:1 |
| status: to do, progress, review, ready for QA, in QA, done | #6F788F #A87800 #2F6FE8 #C81E95 #0A8F89 #1C8F50 | #8E97AD #EDC044 #5B93FF #F06BCF #2CC4BC #3CC27A | the dial and lane light |

Type: Big Shoulders 800 for page titles (38/40 workspace, 44/46 reading), issue titles and tiles. Instrument Sans for everything else: 14/20 UI, 15/25 prose, 13 meta, 12.5 hints, at weights 500, 550, 650. Martian Mono for issue keys (quiet prefix, bold number), sizes and key caps; arrows and ⌘ use the system face.
Spacing: 4, 8, 12, 16, 20, 24, 28, 36. Radii follow hierarchy: 5 key caps, 6 chips, 8 and 9 controls and nav, 11 cards, 14 lanes and panels, 16 sheet and command menu, 18 modal.
Shadows: card is a 1 px ring with a 1 px blur. Hover adds a 6/16 blur. Lifted is a 2 px orange ring plus 24/44 and 8/14 blurs. Pop is a 16/40 blur. Dark mode leans on rings.

## Grid and widths (at 1440)
- Shell: a 248 px sidebar (64 px collapsed, a 316 px slide-over under 900 px). The sheet is inset 8 px. Inside it, 28 px sides leave exactly 1128 px.
- 12 columns with a 24 px gutter, so one column is 72 px.
- **Workspace pages** are fluid with no max width: Board, Backlog and Issues. On the board, lanes are 200 px with 12 px gaps and Done is 224 px, collapsing to 52. Four status lanes fit at 1440; In QA peeks under a fade, and the board scrolls on its own after the pointer rests 240 ms at an edge. The backlog gives the list 8 columns and the sprints 4 (360 px).
- **Reading pages** have a max width of 1128 px: Issue, Settings and later People. Reading uses 8 flexible columns (up to 744, prose capped at 68ch) and a fixed 360 px side panel (Details, or the settings preview). Settings labels span 3 columns and controls span 5.

## Components and states
- Sidebar: rest, nav hover (key appears), current (card fill, orange tick), collapsed (icons with a tooltip and key).
- Project switcher: closed, open with "Find a project", recent with the current one checked, keyboard highlight.
- Account menu: Theme as Light, Dark and Auto ("Auto follows your system"), Connect your assistant, Sign out.
- Command menu: closed, open, row selected (ink fill, orange tick), static results.
- Page header: one line plus filters, with workspace and reading variants.
- Card: rest, hover, focus, ghost, preview with "Lands here", lifted, landed (ring fading), compact in Done and sprints.
- Column: rest, lit, refused with a reason, scroll fade. Done: open, collapsed rail, lit.
- Modal: opening, open, closing. Also toast (with Undo and Z) and the status menu with locked steps.

## Motion (the numbers in `_src/shell.js` and the CSS)
| Interaction | Effect | Duration, easing | Reduced motion |
|---|---|---|---|
| Card hover | lift 1 px, ring darkens | 180 ms, (.2,0,0,1) | ring only |
| Pick up | scale 1.035, tilt -1.5° (rows 1.02 and -0.5°), orange rim, shadow; tilt follows speed ±3° and settles after 140 ms | 160 ms, (.2,0,0,1) | rim and shadow only |
| Lane under pointer | tint 10% and ring in the status colour | 160 ms | instant |
| Refused lane | dims to 38%, shows its reason from pick-up | 150 ms fade | instant |
| Making room | FLIP slide of every moved card; preview fades in from .97 | 180 ms, (.2,0,0,1) | jump |
| Drop | card flies into the slot and settles with a small overshoot; then the ring fades | 280 ms, (.34,1.32,.64,1); ring 700 ms | placed at once |
| Return (Esc, outside, blur) | card flies back to its ghost | 220 ms, (.2,0,0,1) | placed at once |
| Over Done or a sprint | the lifted item takes the compact shape | 180 ms width | instant |
| Board arrival | cards rise 8 px, lane by lane | 420 ms, 55 ms per lane, 35 ms per card | none |
| Beacon | one ring from the logo | 7 s cycle, 2 s ring | one still faint ring |
| Theme | the new theme grows as a circle from the control | 560 ms, (.4,0,.2,1) | instant swap |
| Modal | scrim fades, dialog rises 10 px from .97; closes 6 px down | 200 / 260 ms spring; close 140 ms | fade only |
| Menus, command menu | drop 4 to 6 px from .98 | 160 to 180 ms | fade |
| Toast | rises 12 px | 220 ms; stays 4.2 s | fade |

## Prototype shortcuts the real app must do properly
- Drag accessibility: Alt+Arrow works here and the toast reports the move, but the app needs a real "Move to" menu, `aria-describedby` instructions and a dedicated live region.
- Touch: there is no long-press or touch-action handling, and cards keep page scrolling. The app needs a 250 ms press-and-hold with haptics.
- Focus: the modal does not trap focus. The command menu and modal return focus, but menus need roving tabindex.
- Data: moves are DOM-only with no rollback on a server error, and Undo is single-step. Long lanes need virtualising, and autoscroll covers the board's horizontal scroll only.

## Open questions
1. Should In QA peek under a fade (as here), or fold to a narrow rail like Done, so all six statuses are always visible at 1440?
2. Should a card take the compact shape over Done during a drag, or stay a card until it lands?
3. Is the "Show the grid" switch worth keeping as a dev-only toggle in the real app?
4. Should orange also mark keyboard focus (B), or stay blue as here?
