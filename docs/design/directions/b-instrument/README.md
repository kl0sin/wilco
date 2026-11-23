# Direction B: Instrument

A calm, dense working tool. Navigation recedes onto a darker canvas, the work sits on paper, and one 56 px horizon line runs unbroken through the sidebar and every page header. Orange is never decoration: it is an instrument lamp that means "live, right now" (the view you are on, today on the sprint scale, the column a card will land in, keyboard focus). Status is drawn as a dial that fills as an issue moves through the workflow.

Pages: `board.html`, `issue.html`, `backlog-new-issue.html`, `overlays.html` (each self-contained; `data-theme="dark"` on `<html>` starts dark, the floating sun/moon button flips it). Sources live in `_src/`; `node render.mjs` inlines them and renders the PNGs.

## Tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| canvas | #ECEFF4 | #0A0F18 | sidebar, the receding layer |
| paper | #FAFBFC | #0F1621 | the work surface |
| raised | #FFFFFF | #161E2B | cards, inputs, menus |
| pane | #F4F6F9 | #0C121C | docked right panes (Done, Details, Sprints) |
| ink / ink-2 / ink-3 | #0E1A2F / #3C475B / #5D677A | #E8ECF3 / #BAC2CF / #8E98A9 | text; ink-3 is at least 4.9:1 on every surface |
| ink-4 | #7A8495 | #667084 | quiet marks only (3:1) |
| rule / rule-2 | #E0E4EB / #C9D0DA | #202A39 / #2D394B | hairlines, control borders |
| signal | #FF4F00 | #FF6A26 | the lamp; never text, never a button fill |

Status dial: to do #6B7588 (dashed ring), in progress #2563EB (quarter), code review #7C4DDB (half), ready for QA #0F8A7A (three quarters), in QA #B26A00 (seven eighths), done #1F9254 (check disc). Dark uses lifted versions of the same hues.

Type: Schibsted Grotesk for everything you read (13.5 UI, 15/1.62 reading, 17 page title, 28 issue title, weights 400 to 650); Martian Mono at 87.5 width only for issue keys and key caps (prefix quiet, number bold); Big Shoulders 800 only inside project tiles and the wordmark, so the brand keeps its face without shouting from every heading.

Spacing: 4, 8, 12, 16, 20, 24, 32, 40, 56. Radii by hierarchy: 4 chips and key caps, 7 controls and nav rows, 8 cards, 10 sprint cards and menus, 12 to 14 dialogs. Shadows: none at rest; hover `0 4px 12px -2px ink/8%`; lift `0 22px 40px -12px ink/34%`; overlay `0 24px 64px -18px ink/38%`. Depth appears only when something is truly above something else.

## Grid and widths (at 1440)

- Sidebar 232 (56 collapsed with `[`, a 312 slide-over under 768). Its 56 px project row and the page header share one horizon line.
- Workspace pages (board, backlog, issue list): fluid, 24 gutter, header 56 plus toolbar 48. A docked right pane: 288 for Done on the board, 384 for Sprints on the backlog. Board columns share the remaining width (about 220 each at 1440); columns that do not fit fold to a 44 px rail instead of being cut off.
- Reading pages (issue, settings, people): 56 gutter, a 680 reading measure (about 72 characters at 15 px), and a 384 Details pane docked to the right edge. Text never centres in the window; its left edge stays on the grid line. The grid is drawn to scale at the bottom of `issue.html`.

## Motion

All easing is `cubic-bezier(.2,.8,.2,1)` (fast out, soft landing) unless noted. With `prefers-reduced-motion: reduce` every transform is dropped and changes become a 0 to 80 ms opacity cross-fade; nothing moves or scales.

| Interaction | Effect | Duration | Reduced motion |
|---|---|---|---|
| Hover on a card | lifts 1 px, hairline darkens, soft shadow appears | 160 ms | border change only |
| Drag lift | card scales to 1.03, tilts -2.5°, lift shadow grows; origin leaves a hatched ghost | 180 ms | ghost and outline, no tilt or scale |
| Live preview making room | cards below the slot slide down by the card height; target column tints and its lamp lights | 200 ms, spring-like `(.3,1.3,.5,1)` | cards jump, lamp still lights |
| Drop settle | card flies to the slot, untilts, shadow collapses; lamp fades after 600 ms | 220 ms | instant place, 120 ms outline fade |
| Refused column | dims to 36% and shows its reason as you enter it | 120 ms | same, no fade |
| Opening the modal | scrim fades in; dialog rises 8 px and scales from .98 | 180 ms in, 120 ms out | opacity only |
| Project switcher, menus | grow from their anchor (top for the switcher, bottom for the account menu), scale .97 to 1 plus fade | 140 ms | opacity only |
| Nav hover and active | row tint and shortcut keys slide in 4 px; the lamp moves with the active row | 140 ms | tint only |
| Theme change | colours cross-fade on every surface | 240 ms ease | instant |
| Page change | header title cross-fades; content fades up 4 px; the sidebar and the horizon line never move | 160 ms | opacity only |
