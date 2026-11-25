# The comment composer: closed look and opening

Open `index.html` in a browser. The bar switches the variant (As built, A, B, C), who is signed in (a Member, a Viewer, an archived project), whether a restored draft is waiting on load, full or reduced motion, and the theme. "Numbers" shows the panel with the measurements; "Measure all" runs every variant through an opening, an Escape and a send and fills the table. The panel's switch "Editor chunk arrives 600 ms after opening" makes every opening wait 600 ms for the editor, as on a phone (no hover to start the load early) or with a cold cache, so the stand-in can be felt. Every state is a URL too: `?v=built|a|b|c&role=member|viewer|archived&draft=0|1&reduce=0|1&theme=light|dark&panel=0|1&slow=0|1`, plus `&open=1` (opened at once) and `&state=sending`.

`node shoot.mjs` checks that each variant works (no editor chunk on reading; caret on opening; bold and a list typed and sent with Ctrl/Cmd+Enter; Escape; a key typed on the closed control; the same cold, typing into the stand-in, sending and cancelling before the chunk; every control reached by keyboard, including Alt+F10 and the arrows for the tools and Cancel by keyboard; no horizontal scroll at 390; no page or console errors), measures every variant with full and reduced motion, and writes the screenshots to `shots/`. `node verify.mjs` re-measures the review's points (fill contrast, hover target, closing frames, the first frame under reduced motion, a double click, the busy button, the key cap on touch, the stand-in).

## What the owner felt, reproduced

The "As built" copy has the app's geometry: the closed row is 50 px, the opened form 196 px. Opening moves the first row below by **146 px in one frame**, closing moves it back the same way, a send moves it −70 px in one frame. It also draws what `description-field.ts` really shows first on every opening: the toolbar's empty room (a hairline, as the toolbar lives in the lazy chunk) and the plain text area in 13 px mono; then the tools pop in and the text turns into the editor's 14/22 prose. Warm that is one frame; cold (a phone, the switch) it is 600 ms or more. That second swap is part of what he disliked, and it is in the app today whatever the closed look is.

## The numbers (Chrome, 1440, measured frame by frame in the page)

| | Height closed → open | Opening: first row below | Closing | Sending | Old and new control in one frame |
|---|---|---|---|---|---|
| As built | 50 → 196 | +146 px in one frame | −146 px in one frame | −70 px in one frame | 0 (a swap, no motion) |
| A | 64 → 196 | +132 px over 168 ms, 11 frames, at most 32 px a frame | −132 px over 166 ms, at most 32 px a frame | −56 px over 181 ms, at most 14 px a frame | 8 (the fill fading while the room fades in) |
| B | 130 → 174 | +44 px over 168 ms, at most 11 px a frame | −44 px over 181 ms | +32 px over 168 ms | one control throughout |
| C | 51 → 196 | 0 px (the list does not move) | 0 px | +76 px over 167 ms (only the new row's arrival) | 0 |

Reduced motion: every variant moves the same distance in one frame, and nothing is drawn half-way: the composer's parts get `animation: none; transition: none` (as `entries.css` does for `wl-new`), so the first frame after opening already has the toolbar and foot at full strength and A's fill gone (measured; before this fix one frame showed the form with the toolbar and foot at opacity 0 and the empty fill where the toolbar goes).

Fill against the card (A): light 1.15:1 at rest, 1.33:1 under the pointer; dark 1.16:1 at rest (was 1.09:1), 1.23:1 under the pointer (was 1.16:1). "Write a comment" in `--text3` on the fill: 5.6:1 light, 8.0:1 dark.

## A. Quiet field (recommended, with the stand-in handover)

**What it is.** Beside the face, a field-shaped surface 36 px tall, `--radius-field`, no border, "Write a comment" in `--text3`. The fill is `--lane` in light and `--canvas` in dark (the same step from the card in both themes); under the pointer it goes one step further (`--lane` with `--press` over it in light, `--rail` in dark) and the words go to `--text2`. The fill starts 8 px into the gutter, so the words sit on the rows' text column (the names below), and the field's right edge is the time's right edge. Only the field itself answers the pointer (hover and click); the face and the row's padding do not light it up. Keyboard focus draws the app's focus ring on the field's own edge (offset 0: at the usual 2 px it touched the face, 4 px away); once writing, the caret alone. Click, Enter, Space, or a printed key opens it; focus alone only starts the chunk.

Opening: the fill fades (`--dur-fast`), the field slides so its words go straight down to where the caret will be (no sideways move now) and the face 8 px up to the toolbar's line (`--dur-base`, `--curve-move`), the toolbar's room fades in with `wl-enter` after 60 ms and the foot after 90 ms, and the rows below are led down by FLIP while the card's new bottom is uncovered with them; the card's bottom edge rides on the last row during the flight, so a short list never shows a card without an edge. The stand-in is drawn first on every opening: the room with no tools and a plain text area in the editor's own body font (14/22), so nothing changes in the text when the editor takes over; the tools then fade in on the room (`wl-fade-in`, `--dur-base`) one frame later when the chunk is in the browser, or when it arrives cold. Typing, Ctrl/Cmd+Enter and Escape work in the stand-in; formatting keys do nothing there (it is Markdown, as in the app), and what was typed as Markdown shows formatted when the editor takes over. A second click of a double click on the closed field is not taken by the arriving toolbar, and a press on the open composer's own surface keeps the caret.

Closing (Escape, Cancel, a send): the editor goes at once, as a disclosure closes (4.2); the field and its words fade back in place over `--dur-fast` (no slide, so the focus ring is never drawn empty with the words travelling under it), the face slides back 8 px, and the rows rise by FLIP while the card keeps its height for the flight. A send adds the new comment fading in at the top of the rows.

**Cost in the app.** Three components and the tokens, not one component:
- `comment-composer.ts`: the closed button gets the field look (fill, radius, 36 px, 8 px into the gutter, hover on the button only) and the face is centred on it; on opening it records where its words were and slides the `app-description-field` host from there (the host survives the stand-in's swap; a FLIP on the text area would be lost when the editor replaces it mid-flight), gives the foot `wl-enter`, and on closing fades the button in place. It ignores a tool click that is the second click of a double click within 500 ms of opening (or sets `pointer-events: none` on the toolbar while it enters).
- `description-field.ts` (required, not optional): in `look-comment`, `.plain` gets the body font (`--font-sans`, `--fs-body`, `--lh-long`) instead of mono, so the stand-in and the editor set text identically; `.room` gets `wl-enter`, and the editor's toolbar fades in (`wl-fade-in`) when it swaps in. In the other looks nothing changes.
- `activity-section.ts` (or `activity-list.ts`): the FLIP of the list around open, close and send, skipped under reduced motion; the rows carry the card's surface during the flight (`position: relative`, a `z-index`, `background: var(--card)`) and the last row draws the card's bottom edge (a 1 px `--hairline` shadow and the card's bottom radius) while a class marks the flight.
- `tokens.css`: `--composer-fill` and `--composer-fill-hover` for both themes, recorded as tokens rather than values in the component.
- Reduced motion: `animation: none; transition: none` on the fill, the button's fade, the `wl-enter` of room and foot, the tools' fade and the FLIP elements.

The lazy rule holds: closed, it is still a button; the field is only its look; pointing at it or focusing it starts the chunk, as today.

**Motion rules.** Everything that moves is transform and opacity on the tokens. One bend, named: while the card grows or shrinks, its bottom is uncovered or covered with a `clip-path` transition on the card (180 ms), so the card's edge does not jump 132 px ahead of the rows. It is one card for one moment.

**Consistency, named as an exception.** A brings a second field look into wilco: 36 px, a fill and no ring, where text fields (`.wl-input`) are 40 px on `--field` with `--ring-control`. It is deliberate: a field inside a card, where a ring would be a box inside the card's box, which he has rejected. It belongs to this one place only, with its own two tokens, and is to be written into the comments design as such.

**Weak point.** The list still moves 132 px on every opening and closing; it is led, not snapped, but it moves, and under reduced motion it is today's jump minus 14 px. During the flight the rows uncover the foot while it is still fading in (at 90 ms Cancel and Comment are partly under the first row: `shots/a-flight-90ms.png`), which may read as busy for "subtle motion". The face moves 8 px (centred on the field when closed, at the toolbar's line when open). On a phone the stand-in shows every first opening for about the chunk's load time: with the body-font fix it reads as the editor with its tools still arriving, not as a different field, but the tools do arrive late. A restored draft after a reload shows its Markdown (`**three seconds**`) for that time, then shows formatted (`shots/a-state-restored-cold.png`).

## B. Always there

**What it is.** The writing area is on the page from the start, two lines under the toolbar; the tools sit at half strength until the area has focus or holds text. Nothing opens: focus brings the foot in and the rows below are led down by its 44 px.

**Cost in the app.** The most of the three. `DescriptionField` would be mounted for every Member on every issue, so its load must wait for a new input (`wake`, set by hover or focus) or reading an issue loads the 528 kB chunk. Its quiet toolbar at rest needs a stand-in of `DescriptionToolbar` (the icons live in the lazy chunk); the prototype shows that stand-in's tools at rest, disabled until the chunk. The composer loses its closed state and button.

**Motion rules.** None bent.

**Weak point.** Heavy at rest: 130 px and a toolbar on every issue for everyone who may comment, so the page reads as always in edit mode; at 390 the toolbar is cut off at the right (masked).

## C. Opens over

**What it is.** One line that reads as an action: a pen, "Write a comment" in `--text2` and the UI weight, a pill on hover. Opening draws the editor as a layer over the newest rows; the list never moves.

**Cost in the app.** `comment-composer.ts` becomes a fixed slot with the composer absolutely placed and a surface layer; the card's `overflow: clip` needs a minimum height while it is open; plus the same `description-field.ts` stand-in fix as A (C draws the same stand-in here).

**Motion rules.** None bent. The shade is a prototype value, not a token.

**Weak point.** It covers the newest rows (Maja's comment, Piotr's move, and at 390 half of Jan's row: `shots/c-state-restored-390.png`), the ones a person is usually answering; the shaded layer is close to the box inside a box. Its pen and 550 weight read like the bold names in the rows: an action link, not a place to write.

## Recommendation

**A, with the stand-in handover fixed in `description-field.ts`.** Changed after review: the earlier "touches only the composer and the list" was wrong. Without the handover fix the app would draw the field, then mono text, then tools popping in and the text changing font, which is the swap he complained about; with it, the text is set the same from the first frame and only the tools arrive, fading in on a room that was already there. On that condition A answers both halves: at a glance the closed state is a field in both themes (1.15:1 against the card in light, 1.16:1 in dark, no ring, no box in the card's box, words on the column), and opening keeps one surface while the rows are led down over about 170 ms, at most 32 px a frame, instead of 146 px at once. B is clearer still but makes every issue page heavier; C never moves the list but hides what one is answering.

Fixes taken from the review, all in the prototype: the stand-in drawn on every opening and the 600 ms switch; closing fades the field in place (the words sit 8 px below the button's top in every frame, measured); dark fill on `--canvas`, hover on `--rail`, light hover `--lane` plus `--press`; hover bound to the field, not the row; reduced motion with no first-value frames; a double click's second click ignored by the toolbar, a press on the open composer keeps the caret; the field 8 px into the gutter so the words sit on the column; the card's bottom edge on the last row during the flight; the Comment button keeps the full accent while busy (`aria-busy`, still `aria-disabled`); the key cap hidden under `(hover: none)`. The last two apply to every variant.

The double click, confirmed: a person's double click (the second click 150 ms after the first, at the words) turned Bold on in A and C before the guard, as the reviewer found. A, B and C now ignore a tool click within 500 ms of opening and within 8 px of the opening click; with that, no tool turns on (`verify.mjs`), and a deliberate click on a tool soon after opening still works. As built is left unguarded, as it is in the app.

## What was checked and what was not

Checked in Chrome by script (`shoot.mjs`, 51 checks passing, `verify.mjs`): the behaviours above for all four variants, warm and cold; the numbers with full and reduced motion; no page or console errors; no horizontal scroll at 390; keyboard reach. Screenshots looked at after this round: A closed at 1440 light and dark and 390 dark, A open at 390 dark; the stand-in before and after the chunk for As built and A in both themes; A's opening, Escape and send frames at 40, 90 and 140 ms (slowed ten times); a short list mid-flight and a close-up of the card's corner while opening (the edge travels with the rows, rounded); the focus ring by the face, close up, in both themes; the busy Comment in dark; the Numbers panel with the new switch; the cold restored draft and sending. Taken but not looked at again in this round (their code paths changed only by the stand-in and the shared fixes): As built, B and C closed and open, their hover, focus and flight frames; the Viewer and archived lines (unchanged).

Not checked: the card's corner close up while closing (the crop missed it); the Angular build of any variant or of the `description-field.ts` change; the real chunk's timing on a slow machine or a phone; a screen reader; Safari and Firefox; touch devices beyond the emulated key-cap check; forced colours; 200 % zoom.
