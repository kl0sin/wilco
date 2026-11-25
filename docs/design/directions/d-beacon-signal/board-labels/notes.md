# Labels on board cards

Open `index.html` and switch between A, B and C at the top. Every variant works: labels fit to one line with "+N", "+N" opens the rest on click or tap, a click on any label filters the board and the backlog rows (focus stays on that card's title, or goes to the Label pill if the card leaves the board), and the header's Label filter (find field, real checkboxes, arrows, Space, Escape back to the pill) does the same. Light and dark switch at the top right. `?v=b&theme=dark&label=driver%20app` opens a state directly. `node shoot.mjs` takes the screenshots, checks that no label leaves its card and that every "+N" equals the labels it hides, and prints the measured cost. `node check.mjs` checks every variant at 1440 and 390, light and dark, for console errors, sideways scroll, controls Tab never reaches, a popover opened by focus, and the Label menu by arrows. `node verify.mjs` repeats the review's focus and order measurements.

The frame now uses the 248 px sidebar from `board.html` (the shell the owner chose), so the lanes are as wide as in the app (314 px) and the board scrolls sideways at 1440 the way the real one does.

## What exists today

- **Data.** Labels are free text on the issue (`labelsSchema`: 1 to 50 characters each, at most 20 per issue, no colour, no id). Commit `b71b59d` (feat/night-api, tonight) adds `labels: string[]` to board cards, the done panel and every issue list row (backlog included), in the issue's stored order, read in the same query. The board does not draw them yet.
- **Filter.** Filtering is already built. `boardQuery.label` exists, the API matches any of the labels case-insensitively (`issue.service.ts`), the board header has a Label pill with its menu (`filter-bar.ts`, `store.labels()`), and `filters.ts` already says "Showing issues labelled X.". A click on a card's label only has to add that label to the URL's `label` param.
- **Look.** The approved mockup `board.html` draws a ringed label tag under the title: 20 px tall, radius 6, 11.5 px at 600 in `--text2`. The app has since shipped a different chip for labels. The Details rail draws labels as `app-chip tone="label"`, which ellipsizes inside its cell. The real card has a `.chips` row under the title that only the stuck chip uses today.
- **Card.** The lane is 314 px (`--board-column`) with 6 px padding, so a card is 302 px wide. The title is clamped to 2 lines, so the brief's three-line titles show as two lines and an ellipsis. Done and the compact card hide labels, as in the mockup.

## The three variants

**A. Chip row (recommended).** The chip the app already ships, `app-chip tone="label"`: a 22 px pill, 12/16 at 550 in `--text`, with the `--chip-ring` ring. It is the chip on the issue page's Details rail and the same pill as the stuck chip. It sits on one line under the title, in the `.chips` row the stuck chip already uses (stuck first, then labels), with the row's 6 px gap throughout. Each chip is capped at 136 px, about 18 characters, and ends in an ellipsis. As many chips as fit are shown, then "+N". If even the first chip does not fit, it shrinks (to 48 px at least) instead of disappearing.

**This supersedes the approved board mockup's tag.** `board.html` drew a squarer tag (20 px, radius 6, 11.5/600, `--text2`). A uses the 22 px pill the app shipped as `app-chip tone="label"`, so the card, the Details rail and the stuck chip share one label look. If the owner prefers the mockup's tag, the rail chip has to change with it; the two must not differ.

Under a label filter, a matching chip keeps its place and gets a 1.5 px `--ink` ring and weight 650, nothing heavier, and nothing reorders. Only when the match is hidden behind "+N" does it take the last visible chip's place (the count stays the same), so every card shows why it matched (`?label=customer%20reported`: DSP-231 shows "proof of delivery", "customer reported", "+3").

**B. Key line.** Quiet 12 px words between the key and the priority, separated by middots, capped at 104 px each, then "+N". It adds no height. But on a card with a high priority, a size and a face there is room for one short label or one cut label. The targets are small, and the most read line of the card gets busy.

**C. Colour dots (needs new data).** A 7 px dot and the word, without a chip, on one 18 px line under the title. It is easier to scan a lane by colour and slightly lighter than A. Colours cannot be built honestly today.

## Measured cost in card height

Measurements are taken in the page at 1440 px, after fonts load, on the same 15 cards with and without their labels (`window.__cost`). DSP-213 is the limit case: 20 labels, one of them 47 characters long; it still costs one row, "+18".

| | A. Chip row | B. Key line | C. Colour dots |
|---|---|---|---|
| A card with labels | +28 px (22 chip + 6 gap) | 0 | +24 px (18 line + 6 gap) |
| A card without labels | 0 | 0 | 0 |
| A card that already shows the stuck chip | 0 (labels share its row) | 0 | 0 |
| The lane that grows most (Review: 5 cards, all labelled, one with 20 labels) | +112 px | 0 | +96 px |
| Card heights on this board | 132 to 180 px | 132 to 160 px | 132 to 176 px |

Without labels, the cards here are 132 px (one-line title) to 152 px (two lines). So A takes a one-line card from 132 to 160 px, about a fifth taller, and only on cards that have labels.

## What each needs from the API

- **All three:** `labels: string[]` on board cards and issue list rows, which `b71b59d` adds tonight (until it is merged, it is new API). The prototype keeps the stored order, as that commit does. Filtering needs nothing new: a click sets the existing `label` URL param, and the existing pill and "Showing issues labelled X." follow from it.
- **A and B:** nothing more.
- **C:** a label entity per project (id, name, colour), a Settings screen to choose colours, and either a colour on each card label or a `labels: {name, colour}[]` map in the board response. Free-text labels have no stable home for a colour. A colour hashed from the name could be built without new data, but it would be arbitrary, could not be changed, and two labels could collide.

## Build notes (for whichever is chosen)

- Labels on a card are pointer shortcuts. They are out of the tab order (`tabindex="-1"`, `aria-hidden`), raised above the link's stretched hit area like the Move to handle, and a press never moves focus to them (`mousedown` is prevented), so focus is never left on a hidden element. The card link's `aria-describedby` gains a hidden "Labels: a, b, c." so screen readers hear all of them. Keyboard users filter with the header's Label pill. Putting every chip in the tab order would add up to 20 stops per card.
- After a chip filters the board, focus goes to that card's title if the card is still shown, else to the Label pill, the same as Clear filters.
- Drag: the real card is dragged by pointer. A press on a chip filters only if it is released under the drag threshold; past the threshold it is a normal pick-up of the card. On coarse pointers the chip's hit area grows to 24 px tall (into the 6 px gaps), so a tap 6 px under the title link does not open the issue by mistake.
- "+N" opens a small popover that shows every label in full, wrapped, each one clickable. It opens on click or tap only, never on hover or keyboard focus; keyboard and screen reader users already get every label through the link's description and filter from the header's Label menu. Its hint says "Click" or "Tap" by the pointer that opened it. Escape or an outside press closes it. It overlays the card and never reflows the lane; it is `aria-hidden`, like the chips it extends. Closed, it is `visibility: hidden`.
- Read-only viewers see the same chips and can filter with them: filtering changes the URL, not the issue.
- The fit runs once per card on render, on resize, and on `document.fonts.ready`. In Angular this is a `ResizeObserver` on the `.chips` row. It measures widths; it does not guess them from character counts.
- Backlog row: labels follow the title straight away, in a box up to 300 px wide (24vw); the title truncates first. Under 640 the labels are dropped, because a cut first label beside a cut title helped neither; the link still describes the labels. The row stays 42 px.
- Active label (filtered) is an ink ring at weight 650, never a fill and never orange (orange stays reserved); focus stays blue.

## Recommendation

Build A, unchanged in choice; the review agreed and its fixes are in (gap 6, ring for the active label, no reordering, focus kept, popover by click or tap only, backlog labels after the title, the 248 px sidebar). A puts labels where the approved `board.html` already put them, it is the same chip as the issue page's Details rail (one label look across views, superseding the mockup's squarer tag), it costs 28 px only on cards that have labels, it uses the row the stuck chip already opens, and it needs no data beyond tonight's `labels` field. B saves the 28 px but crowds the key line and makes labels hard to hit. C needs a label entity and a Settings screen first, and its dots reuse the status and type hues (magenta Ready for QA, amber In progress, blue Review, red bug, green story), so on this board they read as meaning they do not have. If label colours ever land, use a palette that excludes the status and type hues, inside A's chip, not a second label look.

## Open questions for the owner

1. A uses the shipped 22 px pill (the rail's chip), which supersedes the board mockup's squarer 20 px tag (it would save 2 px per card). Keep the pill everywhere, or go back to the mockup's tag on the card and the rail together? Is a ringed pill inside a card too much "box in a box"? A fill-only chip would be lighter, but then the rail chip should change too.
2. Should a click on a label filter the board (as built here), or open the issue like the rest of the card? Filtering is faster, but it makes part of the card do something different from the rest.
3. Should more than one label filter mean "any of" (as the API does today) or "all of"?
4. Do label colours (C) belong on the roadmap? They need a label list per project and a Settings screen.
5. "+N" opens on click or tap only. Is that enough, or should a pointer hover open it too (it did in the first version; it was dropped so the popover opens one way, on purpose)?

## What the review asked for that was left as it is

- **B in the backlog** still cuts "customer repo…" where A shows "+1". B is the rejected alternative; if it is ever revived, it should show one label and "+N" on board and backlog alike.
- **C's palette** was not changed: there is no set of eight hues on this board that collides with nothing (the faces take the remaining ones). The collision is now stated on the page and here, which is the argument against C as drawn.
