---
name: ui-check
description: Use when a wilco change alters what a screen looks like or how it responds (layout, spacing, motion, focus, a new part), before reporting it done or showing it to the owner.
---

# Check a wilco UI change in a real browser

Passing tests do not show what the owner will see. Look at the changed screen yourself, measure what the rules name, and report what you looked at and what you did not.

## Where to look

- On a test stack (preferred): the branch's slot, `http://localhost:<3100 + 10 per letter after a>`, signed in through the development sign-in. Write freely there.
- On the development app: `http://localhost:3000` (never `127.0.0.1`), read only, unless the owner said otherwise.
- A part on its own: `/styleguide/<category>` on the dev server.

Use Playwright (a small script under the job's tmp folder, or the flow's own steps) or the browser tools you have.

## What to check

At 1440 × 900, 1920 × 1080 and 390 × 844, each in light and in dark:

1. **Consistency and width.** The page header, grid and width match the other views; at 1920 nothing sits pinned left with a wide empty area on the right. Compare edges and gaps with the neighbouring screen; an asymmetric gap or a line that does not align is a fault.
2. **Rules.** No box inside a box, no heavy outline, no coloured edge, band, gradient or glow; orange only where something is about to happen; no growing totals; writing fields focus with the caret only.
3. **390 px.** No sideways scroll (`document.documentElement.scrollWidth <= innerWidth`); every target at least 24 × 24 px; text wraps whole instead of hiding.
4. **Movement.** Nothing below shifts when data or a picture arrives (measure the next block's top before and after); motion uses transform and opacity only; with `reducedMotion: 'reduce'` nothing moves and the end state is the same.
5. **Keyboard.** Tab reaches the new controls in visual order with a visible ring, Enter or Space acts, Escape closes and focus returns to the trigger.
6. **axe** (WCAG 2.2 AA) on the page in both themes.

Take screenshots of the four combinations and look at them. Put them in `.superpowers/sdd/<feature>/shots/`.

## Report

- What you checked, at which sizes and themes, and the measurements that matter (gaps, target sizes, shift in px).
- What you did not check and why (for example "not seen on port 3000", "dark at 390 not taken").
- Anything that differs from the approved prototype or design, with the screenshot path.

A new look the owner has not seen yet: build options or a clickable prototype, open them side by side in his browser (`open <file>.html`), recommend one, and wait for his choice before building.
