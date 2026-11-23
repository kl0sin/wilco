# A. Beacon, grown up

This direction keeps wilco's identity: the navy, the rare orange, the condensed titles, the faces and the tiles. It gives the product a real shell (a sidebar on a darker rail, with the page as one inset sheet) and a strict depth order: rail, then sheet, then lane, then card, then lifted. Orange means "something is about to happen here". It appears only on the logo, the one primary action, the current page tick, today's tick on the sprint meter and the drag landing slot.

Files: `board.html`, `issue.html`, `backlog-new-issue.html`, `overlays.html` (each one is self-contained, with light and dark via `data-theme`). The PNGs come from `render.mjs`.

## Tokens
| Token | Light | Dark | Use |
|---|---|---|---|
| rail | #E9EDF4 | #070B17 | shell and sidebar |
| sheet | #F6F7FA | #0D1324 | the page surface, radius 16, inset 8 |
| lane | #ECEFF4 | #111930 | board columns, code, quiet fills |
| card | #FFFFFF | #18213A | cards, details panel, popovers |
| ink / text | #0E1428 | #EAEEF8 | text, selected states |
| text2 / text3 | #3A4359 / #545E76 | #BAC2D6 / #A1AAC1 | secondary, meta (both at least 4.5:1 on lane) |
| signal | #FF4F00 (navy text on it) | #FF6420 | primary action, landing slot, now |
| signal-soft | #FFEDE3 | #3A1E12 | the drop preview fill |

Status, type, face and tile colours are unchanged from Beacon (`docs/design/beacon`).

Type: Big Shoulders 800 is used only for page titles (44/44) and issue titles (44/46). Instrument Sans is used for everything else: 14/20 UI, 15/25 prose, 13 meta, 12.5 hints, with weights 500, 550, 650. Martian Mono is used only for issue keys (prefix quiet, number bold), sizes and keyboard hints.

Spacing: 4, 8, 12, 16, 24, 32, 48. Control heights: 28 (compact), 32 (filters), 34 to 36 (buttons), 40 (nav on touch).
Radii follow hierarchy, not one value: 5 kbd, 6 chips, 9 controls and nav, 11 cards, 14 lanes and panels, 16 sheet, 18 modal, 999 pills.
Shadows: card is a 1 px ring plus 1 px blur. Hover adds a 6/16 blur at -4. Lifted is a 22/44 blur plus an 8/14 blur. Pop is a 16/40 blur for popovers and the modal. Dark mode leans on rings, not blur.

## Layout
- Shell: a 248 px sidebar (64 px collapsed, a 316 px slide-over under 900 px). The sheet starts 8 px from the edges.
- Grid: 12 columns, 24 px gutter, on every page.
- **Workspace pages** (Board, Backlog, Issues, Settings lists) are fluid, with 32 px side padding and no max width. Board status columns are 210 px wide and scroll sideways (four fit at 1440). Done is a real 230 px column pinned at the end, with compact rows and a note about where older work lives. It collapses to a 56 px rail. Backlog uses 8 columns for the list and 4 for the sprints.
- **Reading pages** (Issue, Project settings forms, People profile) use a max of 1128 px, centred, with 28 px padding: 8 flexible columns for reading (up to 744 px; prose capped at 68ch, about 680 px) and a fixed 360 px details panel that is sticky and never narrower. At 1440 the content measures exactly 1128, so details equals 4 columns of the 12-column grid.
- Every page has the same header: a condensed title on the left, context next to it after a hairline, actions on the right, and the filter row below with a hairline under it.

## Motion
| Interaction | Effect | Duration, easing | Reduced motion |
|---|---|---|---|
| Hover on a card | lift 1 px, ring darkens, shadow grows | 180 ms, cubic-bezier(.2,0,0,1) | ring only, no lift |
| Nav hover / active | fill fades in, icon nudges 1 px; the orange tick slides to the new item | 120 ms fill, 180 ms tick with a slight overshoot (.3,1.4,.6,1) | instant fill, no nudge |
| Drag lift | scale 1.035, rotate -2.2°, lifted shadow; origin becomes a hatched ghost | 160 ms, (.2,0,0,1) | no rotation or scale, shadow only |
| Live preview makes room | cards below the slot slide by the card height; the slot fades in with the signal ring | 220 ms, (.2,0,0,1) | cards jump, slot appears |
| Refused column | dims to 38% with the reason note pinned on top, shown the moment the drag starts | 150 ms fade | instant |
| Drop settle | the card flies to the slot, rotation goes to 0, then the signal ring fades out | 240 ms, (.2,.9,.3,1.1), ring 600 ms | instant place, ring 600 ms |
| Open the modal | scrim fades; the dialog rises 12 px and scales from .98 | 200 ms scrim, 260 ms dialog, (.2,0,0,1) | fade 120 ms |
| Project switcher / menus | drop 4 px and scale from .98, anchored at the trigger | 180 ms, (.2,0,0,1); closes in 120 ms | fade 100 ms |
| Done panel | slides 16 px in from the rail and fades | 240 ms, (.2,0,0,1) | fade |
| Theme change | colours cross-fade on every surface at once | 280 ms, (.2,0,0,1) | instant |
| Page change | the sheet content fades with a 4 px rise; the sidebar and header stay put | 160 ms, (.2,0,0,1) | instant |

Try it in `board.html`: card hover, nav hover and active, the floating theme button (bottom of the sidebar), and collapsing Done with its chevron. In `issue.html` the "Show the grid" switch toggles the grid overlay.
