# C. Night watch

wilco is radio language and its mark is a beacon, so the interface is a dark harbour at night: surfaces sit in layers, and the only light comes from things that mean something (the signal orange for "you are here and this is the action", the status colours as lamps on their columns). The light theme, "day watch", keeps the same layers and lamps on a cool bright surface.

## Token plan

- Palette, dark: night `#0B1020` (canvas), console `#080C18` (sidebar), well `#0F1628` (columns, fields), hull `#161E35` (cards, panels), signal `#FF6A2B` (one action per view, the current place, the beacon), ink `#E9EDF7` / `#B4BDD4` / `#8E98B3` (text, 3 steps).
- Palette, light: day `#F2F4F9`, console `#E9EDF5`, well `#E7EBF3`, hull `#FFFFFF`, signal `#FF6A2B` as a fill with navy text, `#C2410C` when orange must be text, ink `#0D1530` / `#3A4564` / `#566180`.
- Status lamps (dark / light): to do `#8E97AD`/`#6B7590`, in progress `#EDC044`/`#A87800`, code review `#5B93FF`/`#2F6BEB`, ready for QA `#F06BCF`/`#C2399F`, in QA `#2CC4BC`/`#0A8F89`, done `#3CC27A`/`#1C8F50`.
- Type: Big Shoulders Stencil 800 for page titles only (stencilled like hull and container markings; never on issue or card titles); Big Shoulders 800 for the wordmark and project tiles; Schibsted Grotesk 400 to 700 for everything people read and click (firm at 12 to 14 px on dark, less bland than the usual grotesks); Martian Mono for issue keys (prefix quiet, number bold), plus the small technical bits that are literally typed: key caps, size letters, code.
- Scale: 12 / 13 / 14 (UI base) / 16 (reading body, 27 line) / 30 (issue title) / 42 (page title).
- Spacing: 4, 8, 12, 16, 20, 24, 28 (page gutter), 40 (reading gap).
- Radii by rank, not one radius everywhere: chips 6, buttons and fields 8 to 9, cards 10, columns and panels 14 to 16, modal 18.
- Shadows: cards get a 1 px hairline, a 1 px top highlight and a short dark drop; popovers and the modal get a long soft drop; the lifted card gets a long drop plus an orange rim and glow. Light theme uses the same layers with navy-tinted shadows.
- Checked against the generic defaults: dark plus one orange is close to "near-black with one vermilion accent", but the brief pins navy and orange; what differs is that the canvas is navy night, not black, and light is plural and meaningful (orange plus six status lamps), never a decorative gradient. No all-caps labels, no middle-dot meta, no arrows on buttons, mono only for things people type or copy.

## Layout

- Shell: sidebar 240 px (collapses to 64 px icons; below 900 px it becomes a 300 px slide-over), main area fills the rest.
- Workspace pages (Board, Backlog, Issues list): full width of the main area, 28 px gutters, no max width. Board columns 264 px with 12 px gaps (four fit at 1440, the fifth peeks to show the board scrolls); backlog list fluid plus a 384 px sprint column.
- Reading pages (Issue, Settings, People, Connect): a 1144 px grid aligned left to the 28 px gutter, never centred: 720 px reading column (titles, activity, forms), prose inside it stops at 600 px (about 75 characters at 16 px), 40 px gap, 384 px side panel (Details, help, the settings preview). Under 1440 the reading column shrinks first; the panel keeps 384 until 1100, then drops below the content. The same 384 px is the backlog's sprint column, so side panels are always the same generous width; the New issue modal is 860 px with a 300 px properties column.
- Header on every page: one row with the title and its context (sprint, key), the page's switch and its one primary action on the right; filters on a second row. No navigation in the header: it all lives in the sidebar.

## Motion

Spectacle is spent in two places: the drag on the board and the sweep when the board loads. Everything else is quick and quiet. Easing names: out = `cubic-bezier(.2,.8,.2,1)`, spring = `cubic-bezier(.34,1.56,.64,1)`, glide = `cubic-bezier(.4,0,.2,1)`.

- Card hover: lifts 2 px, shadow deepens, the top edge lights in its column's status colour; 160 ms out. Reduced: no lift, the edge light only.
- Drag lift: card scales to 1.04, tilts up to 3 degrees in the direction of travel (follows pointer speed, settles to 0 when the pointer rests), gains the orange rim and a long shadow; 140 ms spring. Reduced: no tilt or scale, rim only.
- Valid targets: every column that accepts the card gets a faint status-coloured rim the moment the drag starts (120 ms); the column under the pointer lights fully (fill tint, rim, glow; 160 ms out). Refused columns fade to 38 percent and show their reason at once. Reduced: same states, no fades.
- Live preview making room: cards below the slot slide down by the card's height, 200 ms out; the preview fades in at the slot with an orange ring. Reduced: instant.
- Drop settle: the lifted card flies to the preview's slot, untilts and overshoots by 2 percent, 320 ms spring; the ring fades over 600 ms. Origin ghost collapses 200 ms out. Reduced: card appears in place, ring fades.
- Board load: one orange-white beam sweeps left to right across the columns once (1.6 s glide), cards fade up 4 px as the beam passes them (500 ms out, staggered 280 ms per column). Never on filter changes, only on arrival. Reduced: cards appear, no beam.
- Ambient: the beacon in the sidebar sends a slow ring every 3 s (9 s cycle, three rings, 0.38 opacity at most). It is the only motion with no cause. Reduced: one still faint ring.
- New issue modal: scrim fades 180 ms; modal rises 8 px and scales from .97, 240 ms spring; closing is 140 ms out without spring. Reduced: fade only.
- Project switcher and account menu: scale from .96 at the anchor corner plus fade, 160 ms out; list rows do not stagger. Reduced: fade.
- Theme change: the new theme is revealed as a circle of light growing from the toggle (View Transitions, 520 ms glide). Reduced or unsupported: instant swap.
- Page change: content cross-fades 120 ms and the sidebar's orange lamp slides to the new item, 220 ms out; the sidebar itself never re-renders. Reduced: instant.

## Files

- `board.html`, `issue.html`, `backlog-new-issue.html`, `overlays.html`: standalone pages, dark by default; add `?theme=light` or use the floating theme button (bottom right). Card hover, sidebar hover and active, the beacon rings, the board's load sweep and the theme reveal run live and respect reduced motion.
- `lib.mjs` and `page-*.mjs` hold the shared shell and the pages; `node build.mjs` writes the HTML, `node render.mjs` writes the PNGs (1440 by 900, full page, light and dark).
