# wilco web design system

This is the contract for how the web app (`apps/web`) turns the Beacon mockups (`docs/design/beacon/`) into code. It is written for the people who build wave A (sign-in, project list, new project) and for the reviewers who check them, and it has to carry the later waves too (tokens and MCP screen, people, filters, project settings, board, backlog, desk; their parts are in 5.5 and their order in section 11). Inputs: the three audits in `.superpowers/research/wave-a/`, spec sections 5, 11 and 15 (`docs/superpowers/specs/2026-11-19-wilco-design.md`), the owner's design feedback of 20 November and the code on `feat/a-design-system-and-pages`.

Two words used throughout. "Gen 1" means the first mockups (board, backlog, issue, request form, desk queue); "Gen 2" means the owner-approved sign-in, projects, projects-empty and new-project mockups. Where they disagree, section 2.6 rules. Anything marked "app-designed" is not drawn in any mockup and needs a Beacon mockup, shown to the owner in light and dark, before a page depends on it.

## 1. Principles

1. **Tokens only in components.** A component never contains a colour, a px length, a duration, a weight or a z-index literal; it reads a token or declares a named component token on its host. Forbids `padding: 16px 18px`, `#0d1426`, `transition: 200ms`, `font-weight: 600`, `z-index: 10` anywhere outside `styles/tokens.css`.
2. **Atoms own their accessibility.** The role, the accessible name, `aria-*` wiring, the focus ring, the busy and invalid states live in the atom, not at the call site. Forbids a page writing `aria-describedby="name-said"`, `[attr.aria-live]` or `class="focus-ring"` by hand.
3. **One place per concern.** Each look, each rule and each behaviour has exactly one definition: one button, one field, one error line, one list divider, one "latest answer only" helper. Forbids a second `.said`, `.row`, `.head` or textarea block in a component's styles, and a page that restates an atom's CSS.
4. **Motion explains change.** Something moves only to show where it came from, where it went, or that the app heard you; every motion has a reduced-motion form and uses only `transform` and `opacity` (plus colour fades on small controls). Forbids decorative loops outside the sign-in backdrop, animating `width`, `height`, `top`, `left` or `margin`, and any motion that ignores `prefers-reduced-motion`.
5. **No totals that grow with data.** Show signals that stay useful at any size: recency, a 14-day shape, the last few faces, a personal count capped at "99+". Forbids "4000 closed", "1230 open", an uncapped badge, and any counter above content.
6. **Light and dark are one design.** Every colour comes from a token declared for both themes; geometry never differs between themes. Forbids a `[data-theme]` selector or `prefers-color-scheme` query outside `tokens.css`.
7. **Pages compose, parts present.** A page is a container (route, store, navigation); everything below it takes inputs and emits outputs. Forbids an atom or molecule that injects a store, `Router`, `ApiClient` or `ToastService`, or imports `@angular/router` or `@angular/common/http` at all (enforced in 6.4).
8. **Mockup first.** No new screen and no new visual state ships without a Beacon mockup the owner saw; code is compared with it by screenshot. Forbids inventing a look in code and calling it Beacon.

## 2. Token architecture

### 2.1 Three layers

| Layer | What it holds | Where | Example |
|---|---|---|---|
| Primitive | Raw scale steps and the mockup colours | `apps/web/src/styles/tokens.css` | `--space-16: 16px`, `--radius-lg: 12px`, `--card: #ffffff` |
| Semantic | A role that points at a primitive | `apps/web/src/styles/tokens.css` | `--radius-card: var(--radius-xl)`, `--ring-control: inset 0 0 0 1px var(--control-ring)` |
| Component | A part's own geometry, named, declared on its host or class | the atom's `.css` or `styles` | `--strip-gap: 3px` in `app-activity-strip`, `--chip-height: 22px` in `app-chip` |

Rules:

- Components read semantic tokens first, primitives when no role exists, and never another component's tokens.
- A value that only one part uses (a 3px bar gap, a 1.5px ring, the 48px tile) is a component token, not a new primitive. This is how the off-grid measurements of the mockups (3, 5, 7, 9, 11 px) stay exact without polluting the scale.
- A component token gets promoted to the semantic layer the moment a second part needs it.
- Colour primitives keep their current mockup names (`--canvas`, `--text2`, `--st-review`, `--face-1` …). They are already semantic in practice, and `scripts/tokens.test.mjs` compares them with `board-*.html` by name.

### 2.2 How light and dark are declared

- Colour tokens stay in the three blocks that exist today, in this order: `:root { … }` (light, `color-scheme: light`), `:root[data-theme='dark'] { … }`, and `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { … } }`. The test parser reads from the first `:root {` to the first `}`, so the light colour block stays first and contains no nested braces.
- Everything that does not change with the theme (scale, type, rings, layout, motion, z-index) goes in a fourth block, `:root { … }`, after the three colour blocks, under the comment `/* Scale: the same in both themes. */`. Ring and divider tokens reference colour tokens with `var()`; they resolve per theme because the colour changes on the same `:root`.
- The reduced-motion switch is a fifth block at the end (section 4.3).
- Tokens stay unlayered. Tailwind's `@layer theme` defines `--font-sans` and `--font-mono` too; unlayered declarations beat any layer, so ours win explicitly, not by accident of order.
- Theme flash fix: `index.html` gets `<meta name="color-scheme" content="light dark">` and `<script src="theme-boot.js"></script>` in `<head>`, with `apps/web/public/theme-boot.js` (three lines: read `localStorage['wilco.theme']` in a try/catch, set `data-theme` on `<html>` when it is `light` or `dark`). It must be a file, not an inline script: the API sends `script-src 'self'` (`apps/api/src/app.ts:106`). `ThemeService` keeps the same key and values.

### 2.3 New colour tokens (wave A)

Added to all three colour blocks, values from the mockups:

| Token | Light | Dark | Used by |
|---|---|---|---|
| `--face-rule` | `#80858e` | `#8e939c` | rule face (sign-in orbit, later automation actors) |
| `--face-rule-ink` | `#f7f7f7` | `#1e2024` | rule face bolt |
| `--face-edge` | `#0d142600` | `#ffffff4d` | 1px edge ring around faces on cards and in stacks |
| `--tile-3-shade` | `color-mix(in srgb, var(--face-3), #0a2148 45%)` | the same | project tile motif 3 rings |
| `--select-ring` | `var(--ink-ring)` | `var(--text2)` | 2px ring of a selected tile (app-designed in dark) |
| `--select-dot` | `var(--ink)` | `var(--text)` | checked radio dot (app-designed in dark) |

The two selection tokens exist because the mockup's dark selection fails WCAG 1.4.11: in dark, `--ink` on `--card` is 1.71:1 and `--ink-ring` on `--card` is 2.86:1, and the `--field` to `--card` background swap is 1.01:1, so a chosen template would be marked only by sub-3:1 cues. The dark values (`--text2` ring 9.58:1, `--text` dot 14.71:1 on `--card`) are app-designed and drawn in the Beacon mockup `new-project-states-dark` (step 12), for the owner to see; light keeps the mockup's values. `--ink` and `--ink-ring` themselves stay equal to the board mockup, as the token test requires.

Milestone 5 added three colour tokens from the `controls-*` and `connect-*` mockups, in all three colour blocks: `--veil` (the dialog's backdrop: `#0d142661` light, `#000000a3` dark), `--selection` (text a person must copy by hand: `#2f6fe833`, `#5b93ff47`) and `--menu-shadow` (the select's floating list: in dark it carries the `#ffffff1f` edge of `--card-shadow`). Rule 8 gained four pairs: `--chip-danger-text` on `--chip-danger-bg` (4.5, a danger button under the pointer), `--card` on `--select-dot` (4.5, the chosen segment's label and the checkbox tick), `--chip-ok` on `--canvas` and on `--card` (3, the check beside "Copied").

The customer face (`--face-marta`, `--face-marta-ink`, `--face-marta-shade` in every mockup's token blob) is deferred with the desk and request form; the face test already skips it by design ("the customer drawing is not a person's face"), and once added the dark-parity rule covers it like any other colour.

`--tile-3-shade` is not named `--face-3-shade` on purpose: the face test asserts that face 3 has no shade token (the mockup draws Jan S. without one). The provider logo on the sign-in button keeps its brand colours, so it ships as `apps/web/public/provider-logo.svg` loaded with `<img alt="">`; `public/` is outside the colour-literal scan and the colours are the provider's, not Beacon's.

### 2.4 Scale tokens (fourth `:root` block)

Spacing, a 2px grid that covers every on-grid value in the mockups:

```css
--space-2: 2px;  --space-4: 4px;  --space-6: 6px;  --space-8: 8px;
--space-10: 10px; --space-12: 12px; --space-14: 14px; --space-16: 16px;
--space-18: 18px; --space-20: 20px; --space-24: 24px; --space-28: 28px;
--space-32: 32px; --space-36: 36px; --space-40: 40px; --space-48: 48px;
--space-56: 56px; --space-72: 72px;
```

Names carry the pixel value, so `padding: var(--space-16) var(--space-24)` reads the same as the mockup it came from. 22 and 26 (request form, desk) are left out until those screens are built.

Radius:

```css
--radius-bar: 1px;      /* strip and meter bars */
--radius-sm: 6px;       /* size chip, kbd, inline code */
--radius-md: 8px;       /* menu item, inner rows, quote, attachment */
--radius-field: 10px;   /* text fields, drop area */
--radius-lg: 12px;      /* panels, menus, template tile, dev banner, Gen 1 cards */
--radius-xl: 16px;      /* Gen 2 cards */
--radius-pill: 999px;   /* buttons, chips, toast, search field */
--radius-xs: 4px;       /* checkbox (milestone 5) */
--radius-round: 50%;    /* round faces, radio */
/* semantic */
--radius-card: var(--radius-xl);
--radius-panel: var(--radius-lg);
--radius-control: var(--radius-field);
```

Face corner radii (50%, 38%, 30%, 26%) and the tile's 30% are drawing data inside `Face` and `ProjectTile`, not tokens.

Type. Sizes and line heights are pairs named by role; they avoid Tailwind's `--text-*` namespace, which would otherwise collide with the colour tokens `--text`, `--text2`, `--text3`.

| Role | Size / line | Family | Where (mockup) |
|---|---|---|---|
| `--fs-mono-xs` / `--lh-mono-xs` | 11 / 16 | mono | keys on cards, size chip, timestamps, kbd |
| `--fs-mono-sm` / `--lh-mono-sm` | 12 / 16 | mono | Gen 2 key, toast key |
| `--fs-mono-md` / `--lh-mono-md` | 13 / 20 | mono | key field, key preview, Markdown editor |
| `--fs-caption` / `--lh-caption` | 12 / 16 | sans | hint, chip, column header |
| `--fs-small` / `--lh-small` | 13 / 18 | sans | tile text, last change, crumb, text links, aside lists |
| `--fs-body` / `--lh-body` | 14 / 20 | sans | body, labels, buttons |
| `--fs-body` / `--lh-long` | 14 / 22 | sans | prose, textarea |
| `--fs-emphasis` / `--lh-emphasis` | 15 / 20 | sans | tile title, provider button, card title |
| `--fs-lead` / `--lh-lead` | 16 / 24 | sans | Gen 2 lead |
| `--fs-name` / `--lh-name` | 16 / 22 | sans | project row name, sprint name |
| `--fs-display-page` / `--lh-display-page` | 44 / 44 | display | page h1 (sign-in, projects, new project, later screens) |
| `--fs-display-section` / `--lh-display-section` | 28 / 32 | display | empty-state heading |
| `--fs-display-brand` / `--lh-display-brand` | 28 / 28 | display | wordmark |
| `--fs-display-compact` / `--lh-display-compact` | 34 / 34 | display | Gen 1 board and backlog h1, until they are re-mocked |
| `--fs-display-issue` / `--lh-display-issue` | 36 / 38 | display | the issue title (wave C, `issue-c-*` title option A, the owner's default); 28/32 (`--fs-display-section`) below 640 |

```css
--fw-regular: 400; --fw-medium: 500; --fw-ui: 550; --fw-semibold: 600;
--fw-strong: 650; --fw-bold: 700; --fw-display: 800;
--tracking-display: -0.005em;  /* page h1, card title */
--tracking-key: 0.04em;        /* key field */
--stretch-mono: 87.5%;
--stretch-chip: 92%;           /* Gen 1 sans chips (board, backlog, issue, desk) */
```

Every mono role and every `<time>` also sets `font-variant-numeric: tabular-nums`, as the mockups do in 340 places; it is a keyword, not a token, set once in `base.css` for `time` and in each atom that uses a mono role. The issue title (36/38) was added with the issue page in wave C; the request form h1 (40/44) and the footer wordmark (16/16) are added with their screens. The tile monogram (24) is an SVG `font-size` attribute, not CSS. `--stretch-mono` only works once the fonts load their width axis: `styles.css` imports `@fontsource-variable/instrument-sans/wdth.css` and `@fontsource-variable/martian-mono/wdth.css` instead of the default entry points (both files exist in `node_modules`); check the style budget after the switch.

Control heights:

```css
--control-sm: 28px;   /* segmented tab, crumb, column head */
--control-md: 32px;   /* nav pill, menu item, Gen 1 buttons, filters */
--control-lg: 36px;   /* Gen 2 buttons, search and quick-add field */
--control-xl: 40px;   /* text field, full-width submit, toast */
--control-xxl: 44px;  /* provider button, backlog row */
--bar-height: 64px;
```

Elevation. The four shadows stay colour tokens because their values differ per theme: `--card-shadow` (card), `--panel-shadow` (panel, menu), `--hover-shadow` (lifted free-standing card or tile, never a row inside a list card), `--toast-shadow` (toast). New ring and divider tokens name the inset idiom the mockups use 170 times:

```css
--ring-hairline: inset 0 0 0 1px var(--hairline2);
--ring-control: inset 0 0 0 1px var(--control-ring);
--ring-chip: inset 0 0 0 1px var(--chip-ring);
--ring-ink: inset 0 0 0 1px var(--ink-ring);
--ring-frame: inset 0 0 0 1.5px var(--hairline2);   /* empty state, dev banner */
--ring-selected: inset 0 0 0 2px var(--select-ring); /* template tile */
--ring-invalid: inset 0 0 0 1.5px var(--danger-text); /* app-designed */
--ring-gap: 0 0 0 2px var(--card);                  /* face in a stack, assigned face */
--ring-edge: 0 0 0 1px var(--face-edge);
--divider: inset 0 1px 0 var(--hairline2);          /* Gen 2 row divider */
--hover-veil: color-mix(in srgb, currentColor 7%, transparent); /* hover of a button, a disclosure, a select option (milestone 5 fix: one token for the three) */
--focus-ring: 2px solid var(--text);                /* outline, app-designed */
--focus-offset: 2px;
--focus-offset-inset: -2px;                         /* anything inside a clipping card */
```

The focus ring moves from `--accent` to `--text`: accent reaches only 3.05:1 on light `--canvas` and 3.30:1 on `--card`, and it would put orange on every keyboard stop while the owner wants orange rare; `--text` is above 14:1 on every background in both themes. It is shown to the owner in both themes with the motion recording before wave A merges. Anything inside an `overflow: hidden` card (list rows, tiles in a card) uses `outline-offset: var(--focus-offset-inset)`, because an outward ring would be clipped. A control on an ink surface (the toast) rings in `--on-ink` instead (`outline-color: var(--on-ink)`), because in light `--text` is the ink itself and the ring would vanish.

Z-index:

```css
--z-backdrop: 0;   /* sign-in rings and orbits */
--z-content: 1;    /* page content over a backdrop */
--z-bar: 2;        /* top bar */
--z-sticky: 10;    /* sticky column heads (board, later) */
/* CDK's .cdk-overlay-container sits at 1000; it is not overridden and needs no token */
--z-toast: 1100;   /* over menus: a failure is never hidden behind an open menu */
```

Layout:

```css
--page-wide: 1152px;   /* project list, people, tokens; border-box, includes gutters */
--page-form: 1040px;   /* new project, settings, request form */
--aside-width: 300px;  /* new-project aside, settings aside */
--rail-width: 340px;   /* issue page details rail */
--rail-width-compact: 320px; /* the rail on a window under 1280 (wave C, issue-c frame 05) */
--auth-width: 440px;   /* sign-in card */
--measure: 440px;      /* empty-state lead */
--dialog-width: 500px; /* confirm dialog (milestone 5) */
--gutter: 24px;
--gutter-narrow: 16px; /* narrow breakpoint */
--page-pad-top: 16px;
--page-pad-bottom: 48px;      /* wide pages: projects, as drawn */
--page-pad-bottom-form: 56px; /* form pages: new project, as drawn */
```

The third page width is "full" (board, backlog): no max width, gutters only, and the wide bottom padding. Both drawn bottom paddings are kept, because the projects page is owner-approved at 48.

Breakpoints. Custom properties cannot be read in `@media`, so breakpoints are literals with exactly two allowed values, defined once for Tailwind in `@theme` and checked by the token test everywhere else. They are named by intent and always point down (max-width), because the mockups are drawn wide and narrow is the exception; in Tailwind only the `tw:max-narrow:` and `tw:max-split:` variants are used, never the min-width `tw:narrow:` or `tw:split:`.

| Name | Query | What changes |
|---|---|---|
| (target) | 390 px viewport | the narrowest width every page is tested at; not a query |
| `narrow` | `(width < 640px)` | app-designed, no narrow mockup exists: gutters 24 to 16; template tiles one column; key row stacks; project row drops the "Yours" and faces columns; page-header actions wrap under the title |
| `split` | `(width < 900px)` | app-designed: split layouts put the aside under the main column; issue rail under the content. The existing `issue-page.ts:69` query `(max-width: 900px)` meant at most 900; it became `(width < 900px)` in step 2, because token-test rule 5 is not a ratchet. Wave C: under 900 the issue page is one column with Details right after the header (before the description and the history), and under 640 Details is a closed disclosure with a summary of the values (the owner's default, `issue-c` frame 09); between 640 and 900 it is the open rail under the header, capped at `--rail-width` and start-aligned so each value stays next to its chevron (app-designed). The issue rail's 340 to 320 step at 1280 (frame 05) takes no third breakpoint: its column is `clamp(var(--rail-width-compact), 28%, var(--rail-width))`, 340 at a 1280 window (with or without a classic scrollbar) and 320 at 1190 and below |

There is no wide breakpoint: `max-inline-size` already stops the wide container from growing and `margin-inline: auto` centres it.

Motion tokens are in section 4.1.

### 2.5 What the token test enforces, and how

`scripts/tokens.test.mjs` keeps its three existing tests and gains these. Each runs with `node --test` in the existing `pnpm test:tokens` CI step.

1. **Dark parity.** The two dark blocks declare the same names with the same values, and the light block declares the same names as the dark ones. For this to hold, step 2 moves `--font-sans`, `--font-mono` and `--font-display` out of the light colour block into the scale block (the font test only checks that they exist). Today only board tokens are checked, so a new token written twice and forgotten once would pass.
2. **Rule and edge faces.** The face loop maps `rule` to `--face-rule` and `--face-rule-ink`, and checks `--face-edge`, against `board-light.html` and `board-dark.html`.
3. **Scale presence.** Every name listed in 2.4 and 4.1 is declared exactly once outside the `@media (prefers-reduced-motion: reduce)` block (the parser strips that block before counting), and that block declares only the nine names listed in 4.3.
4. **No raw values in styles.** The test reads every `.css` file under `apps/web/src` except `tokens.css` (so `styles.css` is scanned), and every `styles:` value of every `.ts` file, both a single template literal and each literal in a `styles: [ … ]` array (18 `.ts` files use inline styles today). It skips at-rule preludes (`@media (width < 640px)`, `@import … prefix(tw)`, `@theme inline`), keyframe selectors (`from`, `to`, `50%`) and the contents of `url(…)`. For each remaining declaration whose property does not start with `--`, it fails on: a number with `px`, `em`, `rem`, `ms` or `s`; a numeric `font-weight`; a numeric `z-index` other than `0`. A custom-property declaration (`--strip-gap: 3px`, and every `--spacing-4: var(--space-4)` key inside `@theme`) is allowed: that is the component layer, and it is named and reviewable. Allowed without a token: `0`, percentages, unitless ratios (`opacity`, `flex`, `scale`), `1fr`, `100%`, `auto`.
5. **Breakpoints.** Every `@media` with a width uses `width < 640px` or `width < 900px`, and no style (CSS file or `styles:` literal) other than `tokens.css` contains `prefers-color-scheme` or `[data-theme`. No template uses Tailwind's min-width variants `tw:narrow:` or `tw:split:`, which point up.
6. **Reduced motion for loops.** Every file that contains `infinite` also contains `prefers-reduced-motion: reduce`.
7. **No static inline styles.** No `style="` in `.html` files or inline templates; `[style.--name]` bindings (dynamic component tokens such as a stagger index) are allowed.
8. **Contrast of declared pairs.** For each theme (light block, dark block), the test resolves `var()` references inside the same block, computes the WCAG ratio of opaque token pairs and fails below the floor: text 4.5:1 for `--text3` on `--canvas` and on `--card`, `--chip-warn` on `--card`; non-text 3:1 for `--focus-ring`'s colour (`--text`) on `--canvas` and `--card`, `--control-ring` on `--field`, `--select-ring` and `--select-dot` on `--card`, `--on-ink` on `--ink` (the ring of a control on an ink surface); since step 7 also `--danger-text` on `--canvas` and `--card` at 4.5:1 (the error line) and on `--field` at 3:1 (the invalid ring); since milestone 6 also `--danger-text` on `--panel` at 4.5:1 (a danger menu item, "Disable Piotr…", "Remove…"). Today's values pass (lowest: light `--chip-warn` on `--card` 4.56, light `--control-ring` on `--field` 3.41). `--ink` and `--ink-ring` on `--card` are deliberately not in the list: in dark they are 1.71 and 2.86, they equal the mockup, and they are only allowed where another cue (text, a filled background, the selection tokens) carries the meaning. Pairs with alpha (hairlines, shadows) are not checked; axe covers rendered text.
9. **Forbidden patterns.** No `::ng-deep` and no `ViewEncapsulation.None` anywhere; no `aria-describedby` in a template or `.ts` outside `ui/` (the form field and the atoms own it; feature-local parts that need one ask for a `ui/` part instead). `aria-live` stays a review item (section 9), because feature-local parts such as `KeyPreview` own a live region legitimately.
10. **No colour token redeclared** (wave C, Task 3 review fix). No style outside `tokens.css` declares a colour token of `tokens.css` (`--text2: currentColor` inside a part would repaint every atom under it): a parent changes a child's colour only through the public token the child documents (`--priority-glyph-color`, `--type-icon-color`, `--size-chip-color`, `--size-chip-ring`, `--value-label-quiet`), as 3.4 says.

Rules 4, 7 and 9 start as ratchets so every commit stays green: the test holds a `LEGACY` map of file path to the number of violations it has today, fails when a file gains one, and fails when a file drops below its number without the map being lowered. Every failure message prints the full expected map for the current tree, so updating it is copy and paste. The map starts with the files the audit lists (about 105 spacing and 53 type declarations across 18 components; `status-glyph.html` 23, `face.html` 20, `type-icon.html` 3, `priority-glyph.html` 1, `issue-list-page.html` 1 inline styles) and must be empty when the issue pages are migrated. New files under `ui/` are never in it.

Not enforceable by a script, and therefore on the review checklist (section 9): whether a component token should be a semantic one, whether the right semantic token was chosen (for example `--text3` for an error), and whether a value matches the mockup.

### 2.6 Gen 1 against Gen 2

| Thing | Ruling | Why |
|---|---|---|
| Card radius | 16 for page-level cards (`--radius-card`), 12 for panels, menus, tiles and Gen 1 cards inside a page (`--radius-panel`) | Gen 2 is the latest word for page cards; the board's dense cards keep 12 until re-mocked |
| Page h1 | 44/44 with `--tracking-display`; 34/34 only as the compact header of board and backlog | Gen 2 pages; spec asks for compact headers on the board |
| Lead | 16/24 | Gen 2 |
| Button | 36 high, padding 0 18, gap 8, 14px 600 is `size="lg"` (default); 32 is `md` for toolbars, nav and menus | both kept as sizes of one atom |
| Outline button | `line`: no background, `--ring-control` | Gen 2; the Gen 1 card-filled outline is the same in light and returns only if a re-mocked board needs it |
| Form field | 40 high, radius 10 (`shape="field"`); the 36 pill (`shape="pill"`) only for search and quick-add | Gen 2 for forms, Gen 1 pill for search |
| Key | prefix `--text3`, number 700, mono 12 (`sm`) | Gen 2; the issue pages change with it |
| Chip | padding 0 8, gap 6, 600 | Gen 2; Gen 1 icon chips are a later `size` of the same atom |
| Nav current | ink without ring | Gen 2 |
| Type icons | one drawing, Gen 1 (stroke 1.6), at every place | the difference is redraw noise and status glyphs are 1.6 too |
| Size chip padding | 0 5 | mockup |
| Switcher chevron | 10px, `M2 3.5 5 6.5 8 3.5` | mockup |
| Toast | mockup geometry (padding 0 18 0 16, gap 10), Dismiss kept | a message that never times out needs a way to close it |
| Selected tile | template tile: `--ring-selected` (2px `--select-ring`) on `--card`, checked dot `--select-dot` | Gen 2 in light; dark values app-designed for 3:1 (2.3); the request form's 1.5px text ring is decided with that screen |
| Face token names | `--face-1..4` kept, mapped to the mockup's anna, piotr, jan, tom by the test | existing, tested |

## 3. Style architecture

### 3.1 Files and layers

Tailwind v4 already declares `@layer theme, base, components, utilities`. wilco uses that order and adds nothing to it.

```
apps/web/src/
  styles.css              # the index: imports only, plus @theme
  styles/
    tokens.css            # unlayered: colour blocks, scale block, reduced-motion block
    base.css              # @layer base: body type, the default focus ring, [tabindex='-1'] without ring, one bold (700) for b and strong
    motion.css            # @layer components: keyframes and the shared motion classes
    prose.css             # @layer components: .prose (rendered Markdown)
    legacy.css            # unlayered: the old unprefixed globals, shrinking to empty (3.2)
  app/ui/atoms/button.css # @layer components: the CSS of an attribute-directive atom, next to its .ts
  app/ui/atoms/link.css
  app/ui/atoms/input.css
  app/ui/molecules/list.css
  app/ui/molecules/page-text.css # .wl-page-title and .wl-lead: shared by page header, page state and empty state (step 8); .wl-heading-small and .wl-quiet: the small section heading and the quiet small text pages share (G4 fix); .wl-heading-section: the section heading in the name size (the confirm dialog, the token list, the token form, the secret panel; milestone 5 fix)
  app/ui/molecules/card.css # .wl-card: the Gen 2 page card, shared by the sign-in card and the new-project form (step 11)
  app/ui/atoms/checkbox.css # .wl-checkbox (milestone 5)
  app/ui/atoms/menu.css     # .wl-menu-panel and .wl-menu-item: the look of the menu directives (milestone 6); .wl-option: the select's option, and the chosen option's colour through the atoms' public tokens (wave C)
  app/ui/atoms/radio.css    # .wl-radio (the radio dot, on appRadio or drawn by a tile) and .wl-choice-tile (the selection tile of the template tiles and the token form's projects), milestone 5 fix
  app/ui/molecules/dialog.css # .wl-veil and .cdk-overlay-pane.wl-dialog-pane, unlayered (CDK's overlay styles sit in a cascade layer); the pane rule also names CDK's class, because `.cdk-overlay-pane { max-width: 100% }` still won at equal weight in the built app (milestone 5; no gutter at 390 px before the review fix)
```

`styles.css` after wave A:

```css
@import 'tailwindcss' prefix(tw);
@import '@fontsource-variable/instrument-sans/wdth.css';
@import '@fontsource-variable/martian-mono/wdth.css';
@import '@fontsource-variable/big-shoulders';
@import './styles/tokens.css';
@import './styles/base.css';
@import './styles/motion.css';
@import './styles/prose.css';
@import './styles/legacy.css'; /* unlayered, shrinking, see 3.2 */
@import './app/ui/atoms/button.css';
@import './app/ui/atoms/link.css';
@import './app/ui/atoms/input.css';
@import './app/ui/atoms/checkbox.css';
@import './app/ui/atoms/radio.css';
@import './app/ui/atoms/menu.css';
@import './app/ui/molecules/dialog.css';
@import './app/ui/molecules/list.css';
@import './app/ui/molecules/page-text.css';
@import './app/ui/molecules/card.css';

@theme inline {
  --color-*: initial;            /* the existing colour map stays below */
  --spacing: initial;
  --spacing-*: initial;
  --spacing-4: var(--space-4);   /* … one line per --space-* step */
  --breakpoint-*: initial;
  --breakpoint-narrow: 640px;    /* used only as tw:max-narrow: */
  --breakpoint-split: 900px;     /* used only as tw:max-split: */
  --radius-*: initial;
  --text-*: initial;
  --shadow-*: initial;
  --ease-*: initial;
  --animate-*: initial;
}
```

Each shared CSS file wraps its own rules in `@layer components { … }` (or `base`), so the layer does not depend on how the importer handles `@import … layer()`.

Cascade result: tokens (unlayered) beat Tailwind's theme layer; utilities beat shared atom CSS, so a layout utility can adjust an atom's margin; Angular component styles are unlayered and scoped, so they beat everything, which is right for a part's own internals and is why a component must never restyle an atom from outside (it sets the atom's inputs or component tokens instead).

### 3.2 Where styles live

| Kind | Lives in | Example |
|---|---|---|
| Design decisions (values) | `styles/tokens.css` | `--space-16`, `--ring-control` |
| Element defaults | `styles/base.css` | `body` type, `:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-offset) }` |
| Look of an attribute-directive atom | `ui/<level>/<name>.css`, global, `@layer components`, classes prefixed `wl-` | `.wl-btn`, `.wl-btn--accent`, `.wl-input` |
| Look of a component atom, molecule, organism | the component's `styles` (or `styleUrl` above 40 lines) | `app-chip`, `app-project-tile` |
| Page layout | the page component's `styles`, or `tw:` layout utilities | `grid-template-columns` of the project row |
| Motion keyframes | `styles/motion.css` only | `@keyframes wl-enter` |

The `wl-` prefix marks every global class, so a global class can never be mistaken for a scoped one or a Tailwind utility. The old unprefixed globals (`.page`, `.page-title`, `.page-lead`, `.card`, `.pill*`, `.field`, `.menu-panel`, `.menu-item`, `.mono`) move unchanged in step 3 to `styles/legacy.css`, imported unlayered so their cascade does not change, and leave it class by class: `.pill*` in step 6, `.field` in step 7, `.page`, `.page-title` and `.page-lead` in step 8; `.menu-panel` and `.menu-item` left in wave C (the issue page's menus moved to the menu directives and the select); `.card` and `.mono` stay until the issue pages are migrated. `legacy.css` is in the `LEGACY` ratchet and is deleted when it is empty. The global `:focus-visible` default replaces the opt-in `.focus-ring` class (48 call sites), so no new control can ship without a ring; its rule is not moved but deleted in step 3, because an unlayered `.focus-ring:focus-visible` would beat the layered default and keep the ring orange, and the class stays in templates as a no-op until step 7 removes it; `[tabindex='-1']:focus { outline: none }` stays.

### 3.3 Tailwind

- `prefix(tw)`: utilities are written `tw:flex`, `tw:gap-8`. This stops the content scan from turning plain words into rules (the last build emitted `.grid`, `.hidden`, `.transition`, `.border` from prose and TS) and makes a utility visibly different from a component class. The four `sr-only` uses become `tw:sr-only`.
- Exposed theme keys: colours (existing map, for the rare page-level case), spacing (named steps only: `tw:p-16` is 16px, and an off-scale `tw:p-13` should compile to nothing; step 3 verifies both with a probe template before relying on it), breakpoints (`tw:max-narrow:`, `tw:max-split:`; the same probe checks that they compile to `@media (width < 640px)` and `(width < 900px)`). Everything else (radius, type, shadow, easing, animation) is reset to `initial`: those belong to atoms.
- Allowed use: layout on elements a template owns (flex, grid, gap, padding, margin, width, alignment, `sr-only`). Not allowed: colour, type, radius or shadow utilities; utilities on an atom's host to change its look.
- `@theme` keys must not equal the token they point at (`--radius-md: var(--radius-md)` is a cycle). That is why the scale uses `--space-*` and the Tailwind key is `--spacing-*`.

### 3.4 Angular component styles

- Default view encapsulation (emulated). No `::ng-deep`, no `ViewEncapsulation.None`.
- `:host` declares the display and the component tokens; internals read them: `:host { display: inline-flex; --strip-gap: 3px; } .bars { gap: var(--strip-gap); }`.
- A parent changes a child's geometry only through a component token that the child documents as public (for example `--button-height` on `.wl-btn`), set on the child element from the parent's styles. Anything else goes through an input.
- Component styles stay under 4 kB; a part that grows past it is split. Step 3 makes this a build error (section 10).
- Angular 22 makes `OnPush` the default (`ChangeDetectionStrategy.Eager` is the opt-out): nothing in `ui/` sets `Eager`. Host bindings and listeners go in `host: {}` metadata, never `@HostBinding` or `@HostListener` (the codebase uses neither today); step 3 turns on `@angular-eslint/prefer-host-metadata-property`, which the installed angular-eslint 22.8 ships.

### 3.5 Component, utility class or attribute directive

Decide in this order:

1. **Attribute directive** when the look belongs on a native element that must stay that element: a `button` or `a` that also carries `routerLink`, `cdkMenuTriggerFor` or `type="submit"`, an `input` or `textarea` inside a form. The directive adds host classes and ARIA; its CSS is a global `ui/*.css` file. Examples: `appButton`, `appLink`, `appInput`.
2. **Component** when the pattern owns DOM structure (an SVG, slots, several elements) or behaviour (ids, timers, keyboard). Examples: `app-form-field`, `app-project-tile`, `app-activity-strip`.
3. **Shared class** in `@layer components` when it is pure look with no inputs, no behaviour and no ARIA, used by two or more parts. Examples: `.wl-list` with `.wl-row`, `.wl-skeleton`.
4. **Tailwind utility** for one-off layout inside one template.
5. **Nothing** until a second use exists, except for parts the mockups already show more than once.

## 4. Motion system

The mockups contain no transitions; everything here except the sign-in backdrop is app-designed and must be shown to the owner (a short screen recording) before wave A merges. The styleguide's motion section replays only enter and exit and the toast, and its controls section shows the busy fade; the other patterns are recorded from the running app, as the list after the section 10 table says.

### 4.1 Tokens (fourth `:root` block)

```css
--dur-press: 80ms;        /* press feedback */
--dur-fast: 120ms;        /* hover, colour, small fades, exits */
--dur-base: 180ms;        /* enter of menus, toasts, panels, inline errors */
--dur-slow: 280ms;        /* page enter, list rows on first load */
--dur-stagger: 30ms;      /* per list item */
--stagger-max: 8;         /* items after the eighth start together */
--delay-busy: 300ms;      /* spinner and skeleton appear only if the wait lasts */
--dur-shimmer: 1400ms;
--dur-spin: 800ms;
--dur-pulse: 12s;         /* sign-in rings, from the mockup */
--dur-flow: 1600ms;       /* the connect empty state's dotted line, three times, then still (milestone 5) */
--curve-out: cubic-bezier(0.2, 0, 0, 1);    /* enter: fast start, soft landing */
--curve-in: cubic-bezier(0.4, 0, 1, 1);     /* exit */
--curve-move: cubic-bezier(0.4, 0, 0.2, 1); /* something that moves and stays */
--shift-sm: 4px;          /* enter offset of menus, toasts, rows */
--shift-md: 8px;          /* enter offset of pages and panels */
--lift: -1px;             /* hover lift of a free-standing card or tile, never a list row */
--press-scale: 0.98;
--transition-colors: color var(--dur-fast) var(--curve-out), background-color var(--dur-fast) var(--curve-out), box-shadow var(--dur-fast) var(--curve-out);
--transition-press: transform var(--dur-press) var(--curve-out);
```

The names avoid Tailwind's `--ease-*` and `--animate-*` namespaces. `--transition-colors` and `--transition-press` are composed on `:root`, so they resolve there and are inherited as finished values: the reduced-motion block works because it overrides the durations on the same `:root`, but a component that overrides `--dur-fast` on its host does not change them. A part that needs its own timing writes its `transition` from the duration tokens directly. The orbit periods (70, 95, 120, 150 s), radii and start angles of the sign-in backdrop are component tokens of `app-beacon-backdrop`.

### 4.2 Named patterns

All keyframes live in `styles/motion.css` and are prefixed `wl-`.

| Pattern | Implementation | Used by |
|---|---|---|
| enter | `@keyframes wl-enter { from { opacity: 0; transform: translateY(var(--shift-sm)); } }`; class `.wl-enter { animation: wl-enter var(--dur-base) var(--curve-out) both; }`; applied with Angular's `animate.enter="wl-enter"` | toast, inline error line, move panel, empty state, page-state messages |
| exit | `@keyframes wl-exit { to { opacity: 0; transform: translateY(var(--shift-sm)); } }`; `.wl-exit { animation: wl-exit var(--dur-fast) var(--curve-in) both; }`; `animate.leave="wl-exit"` | toast (the move panel leaves at once, wave C) |
| menu open | `.menu-panel` gets `transition: opacity var(--dur-base) var(--curve-out), transform var(--dur-base) var(--curve-out)` and `@starting-style { opacity: 0; transform: translateY(calc(var(--shift-sm) * -1)); }`; closing is instant because CDK removes the overlay | project switcher, user menu, issue page menus |
| press | `.wl-btn:active:not([aria-disabled='true']) { transform: scale(var(--press-scale)); }` with `transition: var(--transition-colors), var(--transition-press)` | every button |
| hover | colour or background change with `--transition-colors`. Rows inside a list card change background only (`--canvas`): no lift and no hover shadow, because the card clips with `overflow: hidden` and a lifted row would cut its 1.5px ring and shift the inset dividers. Free-standing cards and template tiles add `box-shadow: var(--hover-shadow)` and `transform: translateY(var(--lift))` | buttons, links, project rows (background), template tiles (lift) |
| list stagger | `.wl-stagger > * { animation: wl-fade-in var(--dur-slow) var(--curve-out) both; animation-delay: calc(min(var(--i, 0), var(--stagger-max)) * var(--dur-stagger)); }` with `[style.--i]="$index"`. Opacity only, no shift, so it does not stack a second movement on the page enter. The class stays on the list permanently: a CSS animation runs only when an element is inserted, and `@for (…; track project.id)` keeps existing rows' DOM, so a reload or a re-sort does not replay it. The list binds the class only when its `stagger` input is true, and the container sets that input once, to whether the store was still loading when the page first rendered: rows that arrive after a skeleton fade in, rows that are there with the page (cached data) arrive with the page enter and do not fade a second time. The longest delay is 240 ms whatever the row count. A later "load more" sets `--i` to the index within the batch that arrived | project list, later issue list and people list |
| page transition | `provideRouter(routes, withComponentInputBinding(), ...(VIEW_TRANSITIONS ? [withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated })] : []))`, where `VIEW_TRANSITIONS` is one exported boolean in `app.config.ts`: the kill switch if a browser's view-transition bug shows up after merge. The callback is `({ transition, from, to }) => { if (shouldSkipTransition(from, to, reducedMotion())) transition.skipTransition(); }`, and `shouldSkipTransition` is an exported pure function in `shell/view-transition.ts`: it walks both root snapshots (`ViewTransitionInfo.from` and `.to` are `ActivatedRouteSnapshot`s) to their leaf through `firstChild` and returns true when reduced motion is on, or when both leaves have the same `routeConfig` and equal `params` (only the query changed: filters live in the URL). CSS: `::view-transition-old(root) { animation: wl-fade-out var(--dur-fast) var(--curve-in) both; }`, `::view-transition-new(root) { animation: wl-enter-page var(--dur-slow) var(--curve-out) both; }` (`--shift-md`); the top bar has `view-transition-name: top-bar` so it stays still, and its own group, old and new run on `--dur-base` and `--curve-move` instead of the browser's default | every route |
| busy | button: `aria-busy="true"` keeps the label in the accessible name and, after `--delay-busy`, fades the label out (its `-webkit-text-fill-color`, not `color`, so a ghost's spinner, drawn in `currentColor`, stays visible) while a 14px ring spinner fades in in its place (`::after`, centred, border in the variant's text colour `--button-fg`, `animation: wl-spin var(--dur-spin) linear infinite`), so the button keeps its width and nothing beside it moves; because `aria-busy` is not reliably announced, the directive also announces its `busyLabel` ("Creating project…") politely through `announcePolitely` (`ui/atoms/announce.ts`) at the same moment, which also gives the frozen reduced-motion spinner its words | submit buttons |
| loading shimmer | `.wl-skeleton { background: linear-gradient(90deg, var(--strip-track), var(--field), var(--strip-track)); background-size: 200% 100%; animation: wl-fade-in var(--dur-base) var(--delay-busy) both, wl-shimmer var(--dur-shimmer) linear infinite; border-radius: var(--radius-md); }` | page-state loading rows |
| toast in and out | the toast host renders `@if (message(); as m)` with `animate.enter="wl-enter"` and `animate.leave="wl-exit"`, so a toast fades in when one appears and out when it is dismissed. A message replaced by another keeps the same element (`@if` has no `track`, and `ToastService` has no ids in wave A), so the text swaps without motion; a cross-fade waits for toast ids (deferred) and would render through `@for (t of current(); track t.id)` | `app-toasts` |
| disclosure (wave B) | instant open and close with no height animation; the revealed content enters with `wl-fade-in` (opacity only). A `grid-template-rows: 0fr` to `1fr` exception was considered and rejected: it animates layout | settings sections, "Show more" in activity |
| inline confirmation (wave B) | a short text ("Saved", "Copied") next to the control that caused it, `wl-enter` in, announced politely through `announcePolitely`; not a toast. As built for "Copied" (milestone 5): each copy renders a new element, so it enters and is said again; a failed copy takes it away at once, and otherwise it stays until the part leaves (a navigation, the panel's Done), with no exit motion and no timer | settings, token screen |
| reorder (wave B) | the move runs inside `document.startViewTransition` with `view-transition-name: row-<id>` on each row of that list only, so rows slide to their new place without animating layout; skipped under reduced motion; insert and remove use enter and exit | statuses editor |
| flow (milestone 5) | a dotted line that runs: `@keyframes wl-flow { to { transform: translateX(var(--flow-shift)); } }` in `motion.css`, on a strip of dots two periods longer than the line that clips it (`overflow: hidden`), `--dur-flow`, linear, three times, then still; still from the start under reduced motion (the part's own `animation: none`). Transform only: the first version animated `background-position` inside the component (review I6) | the connect empty state's drawing (`connect/assistant-art.ts`) |
| row leaves (milestone 5) | a row taken out of a list (a revoked token) leaves with `animate.leave="wl-fade-out"` (`.wl-fade-out` in `motion.css`: opacity only, `--dur-fast`, because the row sits in a clipping list card), so it fades before the rows below close up; the ended list it moves to shows it at once (app-designed, review M4) | token list |
| ambient | sign-in only: the pulse and orbit keyframes of the mockup (`pulse`, `spin`, `unspin`), renamed `wl-pulse`, `wl-orbit`, `wl-counter-orbit`, declared in the backdrop component because nothing else uses them | `app-beacon-backdrop` |

Not added: hover or press on non-interactive elements, motion on route changes inside a page (tabs, filters), parallax, or animation of numbers.

### 4.3 Reduced motion: one switch, two explicit cases

```css
@media (prefers-reduced-motion: reduce) {
  :root {
    --dur-press: 0.01ms; --dur-fast: 0.01ms; --dur-base: 0.01ms; --dur-slow: 0.01ms;
    --dur-stagger: 0ms; --shift-sm: 0px; --shift-md: 0px; --lift: 0px; --press-scale: 1;
  }
}
```

- This one block in `tokens.css` turns every transition, enter, exit, stagger and press into an instant change. `0.01ms`, not `0`, so `animationend` and `transitionend` still fire and Angular's `animate.leave` removes the element.
- Case 1, loops: a duration token cannot stop an `infinite` animation sensibly, so each looping part has its own `@media (prefers-reduced-motion: reduce)` block with `animation: none` and a static pose, enforced by token-test rule 6. Poses: backdrop pulses at `opacity: .07; transform: scale(.6)` and orbits frozen at their start angle (mockup); spinner a still three-quarter ring; skeleton a flat `--strip-track` block.
- Case 2, view transitions: skipped in `onViewTransitionCreated`, so the browser does not even snapshot the page.

### 4.4 Performance rules

- Animate `transform` and `opacity` only. Colour, background and box-shadow may transition on controls and rows (small paint areas) with `--dur-fast`; never on a whole page or a list container.
- No `will-change` in static CSS; the backdrop rings may set it while animating.
- No animation library and no `@angular/animations`: native CSS, `animate.enter`/`animate.leave` (in `@angular/core` 22) and the View Transitions API (`withViewTransitions` in `@angular/router` 22) cover every pattern.
- The backdrop is `pointer-events: none`, `aria-hidden="true"`, and contained (`contain: strict` on its box); it stops when the tab is hidden because CSS animations pause with the page.

### 4.5 Who adopts it in wave A

Buttons and links (hover, press, busy), menu panels (open), toasts (enter, exit), the project list (fade after a skeleton, row background hover), template tiles (hover, selected ring), form-field error line (enter), page transitions (all routes), skeleton rows (project list loading), sign-in backdrop (ambient). The issue pages get only what comes for free through the atoms; their own motion waits for their migration.

### 4.6 Testing motion

- Unit specs (Vitest through `ng test`) see no motion: `TestBed`'s `animationsEnabled` defaults to `false` in Angular 22, so `animate.enter` and `animate.leave` insert and remove at once. Specs assert the final DOM and never wait for `animationend` or `transitionend`.
- `shouldSkipTransition` is unit-tested as a pure function over hand-built snapshots (same leaf with another query, other params, other route, reduced motion). jsdom has no `document.startViewTransition`, so no spec tries to observe a transition through the router.
- Motion itself is verified only in Playwright: the styleguide's reduced-motion check (section 8) and the flows' focus check after a transitioned navigation (step 5).

## 5. Component inventory

Status: **exists** (today's file), **move** (exists, moves into `ui/` in wave A), **A** (new in wave A), **later** (a later wave; listed only so the system has a place for it). "App-designed" means the mockups do not draw it.

### 5.1 Atoms

| Part | Selector, kind | API | Projection | States | A11y contract | Tokens | Status, users |
|---|---|---|---|---|---|---|---|
| Button | `button[appButton]`, `a[appButton]`, directive | `appButton = input<'accent' \| 'ink' \| 'line' \| 'ghost' \| 'danger'>('line')` (`danger` since milestone 5, 5.5), `size = input<'sm' \| 'md' \| 'lg' \| 'xl'>('lg')` (28, 32, 36, 40; `sm` arrived with the segmented tabs and the copy button in milestone 5), `block = input(false)`, `busy = input(false)`, `busyLabel = input<string>()` | host content | idle, hover, active, focus-visible, disabled (native), busy, `aria-pressed` (toggle), `aria-current`, `aria-selected` (the chosen segmented tab, milestone 5: `--select-dot` fill, label in `--card`) | host stays the native element; `busy` sets `aria-busy="true"` and `aria-disabled="true"`, keeps focus, and after `--delay-busy` announces `busyLabel` politely (`announcePolitely`). Clicks are swallowed by a capture-phase listener, which `host: {}` cannot register: the constructor calls `host.addEventListener('click', swallow, { capture: true })` and removes it through `DestroyRef.onDestroy`; while busy, `swallow` calls `preventDefault()` (this also cancels the implicit submit when Enter is pressed in another field of the form) and `stopImmediatePropagation()` (so the consumer's `(click)` never runs). Specs cover both "click while busy" (unit) and "Enter in a field while busy" (the styleguide e2e, since jsdom has no implicit submission). A disabled `a` is not allowed (render text instead). Announcements go through `announcePolitely` (`ui/atoms/announce.ts`, shared with the form field): one visually hidden `aria-live="polite"` region (`#wl-announcer`, `tw:sr-only`) appended to the body on first use and removed with the app; each sentence empties the region and sets the text `ANNOUNCE_DELAY_MS` (100 ms) later, so the same sentence twice is said twice, a newer sentence replaces one still due, and nothing is set when the caller's `stillWanted` has turned false by then. Hand-written instead of CDK's `LiveAnnouncer`: even loaded lazily that cost about 8 kB of the initial bundle (step 8 decision, 388.52 kB before). `ghost` has no fill and no ring and takes its type and colour from where it stands (a face, the toast, a rail value). A label longer than its line wraps, centred, with `--space-6` above and below (0 on `ghost`), so it never touches the pill's edge; a part that must stay on one line (the project switcher) ellipsizes its own text. In a forced-colours theme a `line` button keeps its edge as a 1px outline | `--control-*`, `--space-14/18`, `--fs-body`, `--fw-semibold`, `--radius-pill`, `--ring-control`, `--ring-ink`, `--accent`, `--ink`, motion; public component tokens `--button-height`, `--button-pad`, `--button-pad-block` (0 in the segmented tabs, which stay 28 px), `--button-font` and `--button-gap` (the provider button sets 44, 15 px and 12, step 11); the current state (`aria-current`, `aria-pressed`) is ink and 600, as the Gen 2 nav pill is drawn; a `line` button that opens a menu (`aria-expanded="true"`, the issue's status pill) takes the hover veil and a 1.5 px `--select-ring` ring while the menu is open (component token `--button-open-ring`, wave C, `issue-c` frame 11) | A; replaces `.pill`, `.pill.accent`, `.pill.ink`, `.pill-outline` (15 button and link sites; the 16th, the read-only status of the issue page, is a `span`, drawn as glyph and name like the Details rail, without a ring, so it does not read as a control (app-designed)) and the ghost resets in user menu, toasts and the issue page's Details rail (the title button stays a page-local reset until the inline-edit controller) |
| Link | `a[appLink]`, `button[appLink]`, directive | `tone = input<'default' \| 'quiet' \| 'crumb'>('default')` | host content | idle, hover, focus-visible | underline with `text-decoration-color: var(--hairline2)`, offset 3px as component token; `display: inline-flex; align-items: center; min-block-size: var(--space-24)` so a 13px link with an 18px line still meets the 24 × 24 target of WCAG 2.5.8; `quiet` is the new-project mockup's Cancel: `--fs-body`, `--fw-medium`, `--text2`, underlined in its own colour; `crumb` is quiet without the underline, which comes on hover (new-project mockup, settled in step 12) | `--fs-small`, `--fs-body`, `--fw-semibold`, `--fw-medium`, `--text`, `--text2`; public `--link-pad` (room around the words of a link that stands alone: the activity card's "Show earlier changes") | A; crumb, Cancel, "Show more" (later), Gen 1 text buttons |
| Input | `input[appInput]`, `textarea[appInput]`, directive | `shape = input<'field' \| 'pill'>('field')`, `mono = input(false)` | none | idle, focus-visible, invalid (`aria-invalid`), disabled, readonly | reads `FIELD_CONTEXT` (optional) and binds `id`, `aria-describedby`, `aria-invalid`, `required` from it; outside a field it leaves the id and aria the page wrote alone | `--control-xl` (field), `--control-lg` (pill), `--radius-control`, `--radius-pill`, `--ring-control`, `--ring-invalid`, `--field`, `--fs-body`, `--fs-mono-md`, `--tracking-key`; public component tokens `--input-height`, `--input-pad`, `--input-pad-start` (a leading icon, quick-add), `--input-font` (the issue title) and `--input-resize` (a text area's grip: `none` for the move panel's note, frame 14) | A; sign-in email and name, new-project name, key and description, move-panel note, issue-page title, labels and description, quick-add (pill) |
| Chip | `app-chip`, component | `tone = input<'neutral' \| 'warn' \| 'count' \| 'role' \| 'label'>('neutral')` (`role` since milestone 6; `label`, an issue's label, since wave C: its word in `--text` at 550, never wider than its cell, where the chip ends it in an ellipsis itself: its content sits in its own box, laid out as if absent (`display: contents`) for every other tone; the caller gives the chip the whole label as `title`) | text and an optional leading icon | static | plain text; a count chip's text is the full sentence ("3 assigned to you"). `warn` only on `--card`, as drawn (the dev banner sits in the sign-in card), ringed in `--chip-warn` itself as the signin mockup draws it (component token `--chip-warn-ring`): `--chip-warn` passes 4.5:1 there (rule 8) and not on light `--canvas` (about 4.2:1). On the project list the count is the viewer's open issues assigned to them only, capped at "99+", never a project total; the owner prefers signals over counts, so this chip may later give way to a face or tick signal | `--fs-caption`, `--fw-semibold`, `--radius-pill`, `--ring-chip`, `--chip-warn`, `--ring-ink`, component `--chip-height: 22px` | A; "Development only", "N assigned to you"; later `ok`, `branch`, `danger` tones for board cards |
| Issue key | `app-issue-key`, component | `key = input.required<string>()`, `size = input<'xs' \| 'sm' \| 'md'>('xs')` (the default stays the 11 px the issue pages had; `md` is the key preview) | none | static | text only; prefix and number in one run so it reads as "FLT-449"; the Gen 2 look (prefix `--text3`, number 700) since step 12, on the issue pages too | `--fs-mono-*`, `--text3`, `--text`, `--fw-bold`, `--stretch-mono` | move (`parts/issue-key.ts`); issue list, issue page, toast, key preview |
| Face | `app-face`, component | `person = input.required<PersonRef>()`, `size = input<FaceSize>(22)` with `FaceSize = 16 \| 18 \| 20 \| 22 \| 24 \| 28 \| 30 \| 32 \| 34 \| 40` (40: the connect empty state's drawing), `drawing = input<1 \| 2 \| 3 \| 4 \| 'rule' \| null>(null)` (override), `decorative = input(false)` | none | photo, drawing, photo failed | `role="img"` with the name; `decorative` drops role and name and sets `aria-hidden` | `--face-*`, `--face-rule*`, `--radius-round` | move (`people/face.ts`, `face-index.ts`); inline styles of `face.html` become classes; user menu, issue page, activity list, face stack, backdrop |
| Status glyph, type icon, priority glyph, size chip | `app-status-glyph`, `app-type-icon`, `app-priority-glyph`, `app-size-chip`, components | unchanged | none | unchanged | unchanged (decorative status glyph, labelled type icon, size "Size M"; since wave C the size chip's `plain` leaves it as its letters, for a sentence that already says "size": the activity; the priority glyph's `always` shows every level, decorative beside a name, and with `named` as an image named "Medium priority" and so on, where no name stands beside it: the issue list's rows; both are boolean attributes) | `--st-*`, `--type-*`, `--hairline2`; size chip padding becomes the mockup's 0 5 | move (`parts/`); data-map rewrite later |
| Icon | `app-icon`, component | `name = input.required<IconName>()` (`chevron-down`, `chevron-left`, `plus`, `search`; milestone 5 added `chevron-right`, `check`, `copy`, `terminal`, `eye`, `eye-off`, `pen`, `clock`, drawn as in the connect mockup; milestone 6 added `lock` and `people`, drawn as in `filters-*` frame 10 (the private project's line and the Members link); wave C added `warning` (the conflict banner, `issue-c` frame 20); the two chevrons are on a 10 px grid, the rest on 14 px), `size = input<10 \| 12 \| 14 \| 16>(14)` | none | static | always `aria-hidden="true"`; the control around it carries the name | `currentColor` | A; switcher chevron (10px `M2 3.5 5 6.5 8 3.5`), crumb, quick-add plus |
| Mark | `app-mark`, component | `size = input<16 \| 24 \| 40>(24)`, `tone = input<'accent' \| 'quiet'>('accent')` (wave C: `quiet` draws it in `--text3` on a faint square, for a failure or a missing page, `issue-c-states` frames 02 to 08) | none | static | `aria-hidden`; the wordmark text or heading names it | `--accent`, `--on-accent` | A (built in step 8 with the empty state that draws it); top bar wordmark, empty state (40), later footer (16) |
| Project tile | `app-project-tile`, component | `project = input.required<{ id: string; key: string }>()`, `size = input<28 \| 48>(48)` (28: the token form's project picker, milestone 5; below 48 a key of five or more characters is left out, because it cannot be set legibly, and the label beside the tile prints the key) | none | static | `aria-hidden="true"` (the row's link names the project). The look comes from the key alone: `tileLook(key)` takes the FNV-1a `hash` shared with `faceIndex` (`face-index.ts`) and picks the motif (`hash mod 4`) and, independently, the tone (`(hash div 4) mod 4`), so there are 16 looks and a key keeps its tile everywhere; tone 3 has no face shade and uses `--tile-3-shade`. The mockup pairs each motif with its own tone (Fleet, Desk, Platform, Operations); real keys do not reproduce those four pairings. `keyType(key)` sets the key: 24 px for 2 or 3 characters, 19 for 4, 13 with `textLength="40"` and `lengthAdjust="spacingAndGlyphs"` for 5 to 10 | `--face-N`, `--face-N-ink`, `--face-N-shade`, `--tile-3-shade` | A; project list rows; later project switcher and settings header |
| Activity strip | `app-activity-strip`, component | `days = input.required<readonly number[]>()` (14, oldest first, last is today) | none | active day, empty day, today active, today empty | host `role="img"` with `aria-labelledby` pointing at a `tw:sr-only` span inside it whose text is one i18n ICU message: `{active, plural, =0 {No activity in the last 14 days} =1 {Active on 1 of the last 14 days} other {Active on {{active}} of the last 14 days}}`. An ICU in element text, not a computed `aria-label`, because `$localize` has no plural forms and Polish needs them. Bounded by 14, never a total of changes. The bars come from the exported pure `stripBars(days)`; label ids are `wl-strip-N` from a module counter, so two strips on a page differ. It does not say "last active today": the buckets are UTC days and the visible last-change text next to it carries recency in the viewer's zone | `--tick-person`, `--strip-track`, `--accent`, `--radius-bar`, component `--strip-gap: 3px`, `--bar-width: 3px`, `--strip-height: 20px` | A; project list; later people screen |
| Skeleton | `.wl-skeleton`, class in `styles/motion.css` | sized by the caller | none | waiting, shown after `--delay-busy`; under reduced motion a flat `--strip-track` block that still waits `--delay-busy` before it fades in (only the shimmer stops) | always inside an element with `aria-hidden="true"`; the page state carries `role="status"` and the text | `--strip-track`, `--field`, `--radius-md`, motion | A, app-designed; project list loading |
| Radio | `input[type=radio][appRadio]`, directive (`ui/atoms/radio.ts` + `radio.css`), milestone 5 fix | none: native `checked`, `name` | none | idle, checked, focus-visible (the global ring on the dot), forced colours (an edge, filled when chosen) | a native radio named by the `<label>` around it, which is its target; the 16 px dot is `appearance: none` with the control ring, checked a 5 px `--select-dot` ring. A tile that stretches a transparent radio over itself (`app-radio-tile`) draws the same dot on a span with `.wl-radio` and `.wl-radio--checked`. `radio.css` also holds `.wl-choice-tile`, the selection tile (2.6): `--field` with the control ring, chosen `--card` with `--ring-selected`, the focus ring round the tile; its public `--choice-tile-ring` lets a tile add a hover shadow | `--radius-round`, `--control-ring`, `--select-dot`, `--field`, `--card`, `--ring-control`, `--ring-selected`, `--radius-panel`; public `--radio-fill` | the token form's "All projects I can see" and "Only these", the radio tiles' dot; `.wl-choice-tile`: radio tiles, the token form's projects |

Not separate atoms, by the rule in 3.5: divider (the `--divider` token and `.wl-list`), spinner (inside the busy button), label and error line (inside the form field), nav pill (inside the top bar, one use).

Later atoms (no wave A use): beacon glyph ("changed since your last visit", 14×9, 16×11, 18×12), history strip and sprint meter (board, backlog), kbd, numbered step, customer face, menu directives (`appMenuPanel`, `appMenuItem` with one `MENU_POSITIONS` constant).

### 5.2 Molecules

| Part | Selector, kind | API | Projection | States | A11y contract | Tokens | Status, users |
|---|---|---|---|---|---|---|---|
| Form field | `app-form-field`, component | `label = input.required<string>()`, `hint = input<string>()`, `error = input<string \| null>(null)`, `optional = input(false)`, `hideLabel = input(false)` (wave C: the label stays the control's name, `tw:sr-only`, where a visible term beside it already says it: the Labels field in the issue's Details) | one control: `input[appInput]`, `textarea[appInput]`, or a custom control that injects `FIELD_CONTEXT` | idle, invalid, optional | renders `<label [for]>`; provides `FIELD_CONTEXT` `{ id, labelId, describedBy, invalid, required }` (`labelId` since milestone 5: the select names its trigger by the label and its value) with ids from a module-level counter in `field-context.ts` (`wl-field-1`, `wl-field-1-hint`, `wl-field-1-error`), chosen over CDK's `_IdGenerator` because that class is underscored (not public API) and the app has no server rendering that a counter would break; ids are per instance, so two fields with the same label on one page still get distinct ids, but such fields must sit in different `<fieldset>`s with their own `<legend>` so their names differ in context. The error line is not a live region: every error, client-side on submit or from the server through the `errors` input, is followed by the form focusing the first invalid field (`focus()` method), and the focused control's `aria-describedby` already includes the error, so it is spoken once. `focus()` waits for the next render (`afterNextRender`), so the error line exists and the control is described and `aria-invalid` when focus lands; when the control already has focus (Enter pressed in the invalid field), no focus event would fire, so `focus()` says the error politely through `announcePolitely` (`ui/atoms/announce.ts`) instead. The field marks its control `required` exactly when it is not `optional`, and keeps it so: a control inside a field does not set `required` itself | `--fs-body` 600 label, `--fs-caption` hint in `--text3`, `--fs-small` error in `--danger-text` (app-designed), `--space-6` gaps, enter motion for the error | A; sign-in dev form, new project, the move panel's note, the issue's Labels; later settings |
| Field group | `app-field-group`, component (`ui/molecules/field-group.ts`), milestone 5 fix | `legend = input.required<string>()`, `error = input<string \| null>(null)` | the controls of the group | idle, invalid | a `<fieldset>` named by its `<legend>`, described (`aria-describedby`) by its error line while there is one, so coming back into the group says it again; ids from a module counter. Whoever shows the error moves focus into the group and says it once through `announcePolitely` (the token form does both), as the form field does for its control. The error line is the shared `.wl-error`, under the controls, entering with `wl-enter`; public `--field-group-indent` lines it up with indented controls | `.wl-label`, `.wl-error`, `--space-2/8` | the token form's projects (review I4: rule 9 kept `aria-describedby` out of the feature, so the group had no description) |
| Radio tiles | `app-radio-tiles` + `app-radio-tile`, components | group: `legend = input.required<string>()`, `value = model.required<string>()` (`''` while none is chosen), `name` generated, `error = input<string \| null>(null)` and `focus()` (wave C: the error under the tiles in `.wl-error`, describing the fieldset and making it `aria-invalid`, not a live region; `focus()` puts focus on the checked radio or the first, or says the error when it already has it, as the form field does; the warning sign before the error is the tiles' own, as frame 12 draws it, and the form field's and field group's error lines stay without one until the owner rules it for every error line), `required = input(false)` (every radio native `required`, so the group says it before the first press: the move panel's resolution); public tokens `--radio-tiles-gap`, `--radio-tile-pad`, `--radio-tile-heading-size`, `--radio-tile-heading-line` and the radio atom's `--radio-box` (the move panel's compact tiles); a tile without a body, or whose body has no words (an `@if` that shows nothing), is not described; the heading's name breaks anywhere (`overflow-wrap: anywhere`, a project-defined name with no space in it at 390) with the dot on its first line; tile: `value = input.required<string>()`, `heading = input.required<string>()` (not `title`, which would also set the host's native tooltip) | tile body (description, status flow) | idle, hover, checked, focus-visible (on the tile via `:has(:focus-visible)`); disabled is not built until a screen needs it | a real `<fieldset>` and `<legend>`; each tile is a `<label>` around a native `<input type="radio">`, transparent and stretched over the whole tile (so a click, a tap or a test tool's `check()` reaches the real control; the drawn dot shows its state), with `aria-labelledby` pointing at the heading and `aria-describedby` at the body, so the name is "Software team" (not the whole tile text) and arrow keys and checked state are the browser's | `--radius-lg`, `--ring-control`, `--ring-selected`, `--select-dot`, `--field`, `--card`, `--fs-emphasis` 650 title, `--fs-small` text in `--text3`, the shared `.wl-choice-tile` and `.wl-radio` (`ui/atoms/radio.css`, since the milestone 5 fix) | A; new-project templates; the token form's Access (its description starts under the dot, at x 132 in an 80 px tile, where the connect mockup indents it under the heading at x 158 in a 72 px tile: listed for the owner, design review M3); later request form "What is it about?" (its own selected look, ruled in 2.6) |
| Status flow | `app-status-flow`, component | `statuses = input.required<readonly { name: string; color: string }[]>()` (`color` is the palette token name, as the contract's statuses carry it) | none | static | spans with `role="list"` and `role="listitem"`, because a `<ul>` may not sit inside the tile's `<label>`; the list has no `aria-label`, because inside a tile it is part of the radio's description, and a label would replace the status names there (G4 review I1); each chip is glyph plus name, never colour alone | `--fs-caption`, `--text2`, `--ring-hairline`, `--radius-pill`, component `--flow-chip-height: 22px` | A; template tiles; later settings workflow summary |
| Face stack | `app-face-stack`, component | `people = input.required<readonly PersonRef[]>()` (at most 3 shown, no "+N") | none | 0, 1, 2, 3 people | one `role="img"` on the host with "Recently active: Anna K., Piotr"; the faces inside are `decorative`; renders nothing for an empty list | `--ring-gap`, `--radius-round`, component `--stack-overlap: -4px`, face size 24 | A; project list; later people, settings |
| Empty state | `app-empty-state`, component | `heading = input.required<string>()`, `lead = input.required<string>()` | the action (`a[appButton]` or `button[appButton]`), and since milestone 5 an optional drawing with the `art` attribute that takes the mark's place (`ng-content` with the mark as its fallback content): the connect page's face, mark and assistant tile | with or without action | heading is an `h2`; the page h1 stays in the page header; enters with `wl-enter` when it replaces the loading state | `--ring-frame`, `--radius-card`, `--fs-display-section`, `--measure`, `--space-56/24/16/8`, the shared `.wl-lead` | A; project list (may create: "Start with your first project" with New project; may not create: "No projects yet", "Ask an Owner or Admin to create one.", app-designed text); later issue list, people, tokens |
| Page header | `app-page-header`, component | `heading = input<string>()`, `lead = input<string>()` | `[crumb]`, `[actions]`, a custom heading via `ng-content select="[heading]"` (issue page), and a custom lead via `[lead]` (the status page's live sentence) | with or without lead, crumb, actions; actions keep their own width on the heading's row and the heading takes the rest (a long heading wraps), until the heading would get narrower than `--page-header-heading-min` beside them, when they go under it (by default 0, so they never do: wave C fix, the issue list between 640 and about 850, where the heading broke inside its words); below `narrow` they always go under the heading, take its whole width and may shrink | exactly one of `heading` and a `[heading]` element is given: a dev-mode assertion in `ngAfterViewInit` counts the projected `[heading]` elements in the DOM (a content query cannot tell the slot attribute from the `heading` input of the hosts) and throws otherwise; the only `h1` of the page; it is the target `RouteFocus` focuses after a navigation. No motion of its own: it arrives with the page transition, and an enter of its own would stack a second movement on it (4.2) | `.wl-page-title` and `.wl-lead` (shared), `--space-28` margin through the public component token `--page-header-space` (0 inside a card that spaces its children: sign-in), the public `--page-header-align` (`flex-end` by default; `flex-start` puts the actions at the heading's top, the issue list, filters frame 10, wave C) and the public `--page-header-heading-min` (the issue list: 320 px beside Members and the quick-add), `--space-24` gap, `--space-16` under the crumb | A; projects, new project, sign-in, not-found, status, issue list; later every page |
| Page state | `app-page-state`, component | `look = input<'plain' \| 'framed'>('plain')` (wave C, `issue-c-states` frames 01 to 08: the loading sentence for screen readers only, because the placeholder is the page's own shape; failed and missing centred in the `--ring-frame` box under the quiet mark at 40, the missing heading in the section size; the issue page), `kind = input.required<'loading' \| 'failed' \| 'missing'>()`, `heading = input<string>()` (the page's h1 text, rendered `tw:sr-only` while loading or failed, in sight when missing; left out when the page shows its own header because it knows its heading while loading: the project list), `message = input.required<string>()` (the status sentence, the alert sentence, or the missing state's lead), `busy = input(false)` (the page is trying again), `retry = output<void>()` | loading placeholder (skeleton rows); `[action]` for the missing state's way back | loading, failed, missing | loading: `role="status"` with "Loading projects…", in the DOM at once and in sight after `--delay-busy` with the placeholder (its cards too, not only its skeleton blocks, so an answer faster than the delay flashes no empty card: wave C review); failed: `role="alert"` and a "Try again" `button[appButton]` that emits `retry`; while `busy` the failed state stays on screen and Try again is busy (`busyLabel` "Trying again…": keeps focus, swallows clicks, spinner and announcement after `--delay-busy`), and when the try ends the alert is rendered as a new element, so a failure that repeats the same sentence is said again (app-designed, shown at `/styleguide/pages/retrying`). Pages drive it with `Retry` (`ui/atoms/retry.ts`): one try at a time, `busy` until the answer has rendered, the page shows `failed` instead of its store's `loading` while it runs, and afterwards focus stays on Try again when it failed again, or goes to the page's h1 (`focusHeading`, shared with `RouteFocus`) when Try again left with the failed state, unless the person moved it meanwhile; a page that changes key calls `forget()`; when a change takes the focused control away (a row removed, a select turned into a badge, an editor closed after a 403 for the role), pages call `refocusAfterRender(injector, host, target?)` (`ui/atoms/refocus.ts`, M6): after the render, focus that fell to the body goes to `target()` or to the page's h1, and focus the person put elsewhere stays (people, members, issue list, issue page); missing: the page projects its own link back (the molecule imports nothing from `@angular/router`); exactly one h1 in every state. Failed and missing enter with `wl-enter` | `.wl-page-title`, `.wl-lead`, `--text2`, enter motion | A; project list (one header in every state; its lead and its New project only once the answer is known; Try again loads again), issue list and issue page (Try again loads again; they had "Reload the page to try again.") |
| List | `.wl-list` + `.wl-row`, class | none | rows | row idle, hover (background only), focus-visible (inset ring, `--focus-offset-inset`), active | rows are `a.wl-row` in a `div.wl-list` or `li.wl-row` in a `ul.wl-list` (an inset divider on an `li` would be painted over by a link's hover background inside it); a row link has no nested interactive element; a row that holds more than its name is a `div.wl-row` (or an `li.wl-row`, the issue list, wave C) whose name is its link (`a[appListRow]`), stretched over the row with `::after`, so the whole row takes the click, the hover background and the inset ring (`:has()`), and the link is named by the text it shows and described (`aria-describedby`) by the description and signal elements. Changed in step 10: the first contract (a whole-row link with `aria-labelledby` on the name) failed axe's `label-content-name-mismatch` (WCAG 2.5.3, label in name), because the visible label of such a link is all its text | `--radius-card`, `--card-shadow`, `--divider`, hover `--canvas` (app-designed: the mockup's `--field` hover equals `--card` in light and is invisible), `--transition-colors`; no lift, no hover shadow; the first and last rows take the card's corner radii, so the inset ring and the hover follow its corners instead of being cut by its clip | A; project list; later issue list, people, tokens |
| List row | `a[appListRow]`, directive (`ui/molecules/list-row.ts`) | `details = input<string>()` (the ids of the describing elements) | the name | as `.wl-row` | the link of a `div.wl-row`: adds `.wl-row-link` (stretched over the row in `list.css`) and wires `aria-describedby`, so a feature-local row (the project row) gets its description without writing `aria-describedby` outside `ui/` (token-test rule 9); its name is its own text | as List | A, step 10; project list, styleguide |
| Toast item | inside `app-toasts` | `ToastService.show(text, tone: 'failure' \| 'done' = 'failure')`; the default keeps today's seven callers, all failures, unchanged | none | shown, replaced (text swaps in place), dismissed | `failure` renders `role="alert"`, `done` (a confirmation such as "FLT-449 moved") renders `role="status"`, so confirmations do not interrupt; Dismiss stays (the mockup draws none, but a message that does not time out needs a way out). The mockup's beacon glyph and lead word are deferred with the beacon glyph atom, not dropped | mockup geometry: `--control-xl`, padding `0 var(--space-18) 0 var(--space-16)`, gap `--space-10`, `--ink`, `--ring-ink`, `--toast-shadow`, `--toast-text2`, `--z-toast` | exists; geometry, motion and the two tones in A; ids and a danger look later |
| Person label, status label, type label, priority label, size label | atoms `app-person-label` (`person: PersonRef \| null`, `size`, `empty` = "Unassigned" with the dashed empty face, `faceOnly` (wave C): the face alone, an image named by the person or by `empty`; the issue list's face column, which hides it behind the sentence "Assigned to Piotr"), `app-status-label` (`status`), `app-type-label` (`type`), `app-priority-label` (`priority`; `PRIORITY_NAMES` lives here), `app-size-label` (`size: Size \| null`, `name` (optional: by default the size's own words, and "None" for no size), `chipOnly`; `SIZE_NAMES` and `SIZE_NONE` live here) | value input, the empty wording built in | none | value, empty | a glyph or face (decorative) and the name as text; the status glyph and name never split (one nowrap run; in a cell the name is ellipsized, in a sentence it wraps between its words while the glyph or face stays with the first word, because the host never wraps and the break between them is the host's); the type icon is hidden so the type is said once; an unknown priority shows its raw value without a glyph | gap `--space-8`; public `--value-label-gap` (the activity's sentences draw 5), `--value-label-display` (`inline` runs the label in a sentence, so the words after it keep to its name instead of breaking after a box: the activity), `--value-label-white-space` (a select's options and the activity's sentences let names wrap; the status and person labels read it) and `--value-label-quiet` (the colour of "Unassigned", "None" and the empty face on a filled surface); the size label's chips sit in a `--size-label-slot` (26 px) column so names line up | built in wave C (Task 4, 3 review fix); the Details rail, the select's option template, the styleguide, the activity (Task 9); later the issue list |
| Inline text, load more, quick-add | | | | | | | later (issue pages) |

Feature-local molecules (live in the feature folder, not `ui/`, because one screen uses them): `KeyPreview` (`projects/key-preview.ts`: "Your issues will be called FLT-1, FLT-2, FLT-3 …" with `app-issue-key size="md"`; the label and the keys are one polite, atomic region, so a changed key is said whole; nothing at all while the key is not one, so it never says the unfinished "Your issues will be called" and takes no room under the field at 390 px; the region stays), `ProjectRow` (`projects/project-row.ts`: the cells of a row with `display: contents`, each on a named grid area of the row `ProjectList` draws, so the column head and the rows share one grid; its name is the `a[appListRow]` link to the project's issues, described by the other cells), `DevSignIn` (`sign-in/dev-sign-in.ts`, the dev banner form: `busy`, `waiting`, `submitted`). The template summaries of the new-project page (`projects/templates.ts`) mirror the API's templates; the software flow leaves out Reopened, a side state, as the mockup draws it.

### 5.3 Organisms

| Part | Selector | Contract | Status, users |
|---|---|---|---|
| Top bar | `app-top-bar` (`shell/`) | wordmark link (`app-mark` + "wilco", 28/28, the `-3px` optical nudge as component token `--wordmark-nudge`); signed in: nav with "Projects" (a `ghost` `md` button link; `aria-current="page"` on the list, `"true"` on the new-project page that the mockup also draws under it, none elsewhere; ink current state without ring, Gen 2), the project switcher only inside a project (a project or issue address, `shell/current-url.ts`), user menu; signed out: wordmark only. The wordmark is a link home. `z-index: var(--z-bar)`, `view-transition-name: top-bar`, gutter 16 at `narrow` | exists; nav and gutter in A |
| Project switcher | `app-project-switcher` | 32px trigger with name, key in mono 11 and the 10px chevron icon (mockup), padding `0 var(--space-10)`; menu open motion | exists; geometry in A |
| User menu | `app-user-menu` | 30px face trigger, theme radios, sign out; ghost trigger reset moves into `appButton="ghost"` | exists; button migration in A |
| Toast host | `app-toasts` | one message, enter and exit motion, `--z-toast` | exists; motion in A |
| Project list | `app-project-list` (`projects/project-list.ts`) | presentational: `projects = input.required<readonly ProjectListItem[] \| null>()` (`null` draws three placeholder rows of the same shape, used inside the loading page state), `stagger = input(false)` (set by the container, see the list stagger in 4.2); renders the column header (12px `--text3` on a 20 px line: "Project", "Yours", "Last 14 days", `aria-hidden` because each row's description says it all) and a `.wl-list` of `div.wl-row` rows, each holding a `ProjectRow` whose name is the row's link | A |
| Create project form | `app-create-project-form` (`projects/create-project-form.ts`) | presentational: inputs `busy`, `errors = input<{ name?: string; key?: string; description?: string }>({})`, `template = model<TemplateName>('software')` (the page's aside follows it); output `submitted = output<CreateProject>()`; owns name, key with suggestion, template, description (optional, `maxlength` 200, a hint and no counter: new-project-states mockup); validation with `createProjectSchema`, a blank description is sent as none; focuses the first invalid field whenever errors arrive, its own or the page's (an effect on the `errors` input, because the page's errors reach the form only with the next render) | A |
| Beacon backdrop | `app-beacon-backdrop` (`sign-in/beacon-backdrop.ts`) | decorative: rings, pulses and five orbiting decorative faces (four person drawings and the rule face, invented people only), values from the mockup; `aria-hidden`, `pointer-events: none`, `--z-backdrop`, reduced-motion pose; it reaches up by `--bar-height` behind the transparent top bar and clips itself, and its centre is the mockup's stage centre (between the bar and the page's foot); the faces fade out under the bar (a mask from `--bar-height` over `--space-48`), so none sits against the wordmark, animated or in the reduced-motion pose (G4 review: at 1280 the rule face's start angle lands on the wordmark; app-designed, for the owner) | A |
| Issue page parts (wave C, feature-local in `issues/`) | `app-issue-header`, `app-issue-title`, `app-status-control`, `app-details-rail`, `app-labels-property`, `app-description-card`, `app-activity-section`, `app-activity-list` | presentational (inputs and outputs, a `focus()` the page calls). The page is a grid of `head`, `rail` and `body` (`minmax(0, 1fr)` and the rail column, gaps 28 and 32), the rail after the header in the page's order. Header (`issue-c` frames 01 and 08): key line 20 high (type icon, key `sm`), the title 10 under it in `--fs-display-issue` (a button inside the `h1`; the hover veil is painted on a span inside it with `box-decoration-break: clone`, so each wrapped line gets its own, which the button itself cannot do because a button is always an inline block; the field is a text area in the heading's type and place, 2 above and 4 below the text, that wraps with `field-sizing: content` like the heading (frames 15 and 23) and holds one line of text: Enter saves, a line break typed or pasted becomes a space), the status row 16 under it, items 12 apart: the status control and "Assigned to" with the person label at 22 as text (its own line under 640). Status control (frames 10 and 11): a `line` `md` button named by the status alone (glyph, name, a 10 px chevron in `--text3` that turns up while open, `aria-hidden`) opening a CDK menu on `appMenuPanel` headed "Move to" (the heading is outside the `menu` role and names it), each move a `menuitem` with its target's glyph, wrapping in a 240 panel; the read-only status (a person who may not move it, or no move left) is the status label without a ring. Details rail (`issue-c-rail` frames 01 to 08): a card (`--radius-card`, `--card-shadow`, padding 16 16 14), rows of a `--rail-label` (96 px) term and the value, `--rail-row` high (28, 36 under 640; public to its parts), two hairlines grouping who, what and when; read-only values and the property selects' values start at the same x (both padded 8); Assignee, Type, Priority and Size are `app-select look="property"` with the value labels as their option template, `controlled` (the issue's value is drawn, so a refused choice goes back) and `fallback` (a person or type no longer offered); Labels are label chips with an Edit labels pen (ghost `sm`, `--rail-row` high) that opens the comma-separated field in place (a form field with a hidden label and the hint "Separate labels with commas. Enter saves, Escape cancels."; Enter saves and puts focus back on the pen, leaving saves, Escape cancels; the field's open state is kept apart from its draft, so a field nobody typed in shows the issue's labels as they are now, after a reload too, and closes without a write; a refused Enter goes through the form field's `focus()`, which says the error when the field already has focus); Created in mono 11. Under 640 the rail is a closed `app-disclosure` (level 2) whose summary shows status, assignee, type, priority and size, `aria-hidden` (the rows say it). Description card (frames 16 to 18): a page card (`.wl-card`, as the Details rail and the activity; padding 18 24 22, 16 16 18 under 640), heading 14/20 600, a quiet ghost Edit with the pen (named "Edit description"), the Markdown in `.prose` (`styles/prose.css`: 760 measure, headings two levels down at 14/20, quote as a rule, inline code with fill and hairline, a code block and a table that scroll inside themselves and take focus (the inset ring; the table in a box the renderer adds), words broken only where a line would overflow (`break-word`, as drawn: `anywhere` shrank table columns to single letters), a list that mixes tasks and plain items keeping its indent, task items as read-only checkbox boxes named "Done" or "Not done" because the sanitizer drops inputs), "No description." in `--text3`, the editor with Save (busy while the save is on its way: "Saving the description…") and Cancel and, for a draft that came back from storage, "Restored what you were writing." beside them, said once through `announcePolitely` (it goes when the editor closes: app-designed). Activity (frames 01, 07, 08): heading 16/22, lead 13/18 `--text2`, a page card of rows (face 24 ringed by `--ring-edge`, the System with the rule face and a ring of its rounded-square shape; the sentence in `--text2` with the actor and each value in `--text`, statuses, priorities and people as value labels running inline, sizes as plain chips, the actor's own photo when the sentence names the actor; the channel starts with a no-break space so it never stands alone; the other changes of a save under the first, then the notes; the time in its own column, under the sentence below 640) and "Show earlier changes" as a link in the card's foot under the row divider; while a page is on its way and the wait lasts it says "Loading earlier changes…" politely (no busy look of its own yet: app-designed, for the owner), and when the last page takes the link away focus goes to the first entry that arrived (rows take `tabindex="-1"`) | built in wave C (Tasks 6 to 9) |
| Move panel, conflict banner, issue skeleton (wave C, feature-local in `issues/`) | `app-move-panel`, `app-conflict-banner`, `app-issue-skeleton` | Move panel (`issue-c` frames 12, 14, 22): a page card in the header's column 24 under the status row (padding 20 24 22, 18 16 20 under 640), heading 15/20 650 with the target's glyph, the resolutions as compact radio tiles (the name only, two to a row, one under 640; the API sends no help line, so frame 12's lines are not built), "Choose a resolution." through the tiles' `error` with focus on the first radio, the note "Note (optional)" with the placeholder "What changed, for whoever reads the history" and no grip, Move (ink) and Cancel (line); enters with `wl-enter`, leaves at once. Conflict banner (frame 20, the owner's choice over the toast): above the key line in the header's column, `--radius-panel`, `--card` with a 1.5 px `--chip-warn` ring and `--card-shadow`, the warning sign, the pinned sentence as `role="alert"` and Dismiss; only a version conflict goes there, the other refusals stay toasts; it stays while the draft open when it came is open, and goes with Dismiss, the draft closing, a save that worked, another issue or a refusal for the role; whenever it goes with the focus on Dismiss, focus goes to the h1; each conflict renders its alert anew (the banner counts them), so a second one is said again while Dismiss keeps its place and its focus; at 390 the sentence wraps beside Dismiss (app-designed). Skeleton (`issue-c-states` frames 01 and 05): the key line, the title, the pill, eight rail rows, the description and two activity rows on the page's own grid areas, inside the framed loading state, in sight only after `--delay-busy`; under 640 it draws what the page shows there instead of frame 05's open rail (app-designed, for the owner): "Assigned to" on its own line, the closed Details with two summary lines, each entry's time under its sentence. The issue fades in (opacity, `--dur-slow`) only when the skeleton came into sight (the skeleton blocks' delayed `wl-fade-in` started), so a quick load arrives with the page enter alone (4.2). Missing (frame 04): the way back is "Issues in {project}" when the key's prefix names a project the person sees (read on the 404), and "All projects" otherwise (frame 08) | built in wave C (Tasks 10 and 11) |
| Issue list | `app-issue-list-page` | unchanged in A beyond atom swaps | exists; split later |

### 5.4 Layout primitives

| Part | Selector, kind | API | Contract | Status |
|---|---|---|---|---|
| Page | `app-page`, component | `width = input<'wide' \| 'form' \| 'full'>('wide')` | `:host { display: block; box-sizing: border-box; inline-size: 100%; max-inline-size: var(--page-wide); margin-inline: auto; padding: var(--page-pad-top) var(--gutter) var(--page-pad-bottom); position: relative; z-index: var(--z-content); }`; `form` uses `--page-form` and `--page-pad-bottom-form`, `full` has no max; gutter becomes `--gutter-narrow` at `narrow`. It is not a landmark: `<main>` stays in `app.html` | A |
| Split | `app-split`, component | none | two slots, `[main]` and `[aside]`; `grid-template-columns: minmax(0, 1fr) var(--aside-width)`, gap `--space-32`, `align-items: start`; one column at `split` with the aside after the main column in DOM and visual order | A; new project; later settings, issue page (with `--rail-width`) |
| Stage | `app-stage`, component | none | centred column filling the viewport under the bar (`min-block-size: calc(100dvh - var(--bar-height))`), padding `var(--space-24) var(--gutter) var(--space-24)` (`--gutter-narrow` below 640) with the mockup's 72 under the content column, `overflow-x: clip` (the backdrop clips itself and may reach behind the bar); the content column is capped at `--auth-width` (sign-in is the only user; a later not-found lifts the cap to a component token if it needs another width); slot `[backdrop]` behind the content, slot `[foot]` at the bottom across the stage, above the backdrop | A; sign-in; later not-found |

### 5.5 Wave B parts (contracts only)

These rows exist so the next screens (tokens and MCP, people, filters in the URL, project settings) compose named parts instead of inventing them inline. None was built in wave A, and each needs the Beacon mockup named in section 11 before it is built. Milestone 5 (the connect screen) built the rows marked **built (M5)** below, to the `controls-*` and `connect-*` mockups; the rest are still **later**. The CDK pieces named here are verified in the installed `@angular/cdk` 22.3.0. Level follows 3.5.

| Part | Level, selector | API sketch | A11y contract | Builds on | Mockup needed |
|---|---|---|---|---|---|
| Checkbox | atom, `input[type=checkbox][appCheckbox]` directive, **built (M5)** (`ui/atoms/checkbox.ts` + `checkbox.css`; a box drawn on a span takes `.wl-checkbox--checked` and, since wave C, `.wl-checkbox--disabled`: a description's task items) | native `checked`, `disabled` (`indeterminate` not built: nothing uses it) | native checkbox named by a `<label>` around it, which is its 24 px target; the box is 16 px, `appearance: none`, `--radius-xs`, the control ring; checked is `--select-dot` with the tick (a `::before` cut by `clip-path`) in `--card`, both themes; disabled is a `--strip-track` fill, a half-strength ring and a `--text3` tick; the global focus ring; in forced colours a 1 px border | none (`FIELD_CONTEXT` not needed: no form-field checkbox yet) | `controls-*` frame 01 |
| Switch | atom, `button[appSwitch]` directive | `checked = model(false)` | `role="switch"`, `aria-checked`; Space and Enter toggle; the label names the setting, not the state | `appButton` geometry | yes |
| Danger tone | atom variant, **built (M5)** | `appButton="danger"` (a line button with its words in `--danger-text`; under the pointer the `--chip-danger-bg` fill, `--chip-danger-text` and a 1 px `--danger-text` ring, component token `--button-danger-ring`), `appLink tone="danger"` (the danger colour, underlined at 40 % of it; the binding that made every non-default tone quiet now names `quiet` and `crumb`); the toast's danger look stays later (the two roles are enough) | text is the verb ("Revoke token"), never colour alone; busy keeps the width; rule 8 holds `--chip-danger-text` on `--chip-danger-bg` at 4.5:1, and `--danger-text` on `--card` was already in it | `--danger-text`, `--chip-danger-bg`, `--chip-danger-text` | `controls-*` frame 02 |
| Segmented tabs | molecule, `app-segmented`, **built (M5)** | `label` (names the tablist), `options: { value, label }[]`, `value = model.required<string>()`, `tabId(value)` and `tabPanelId(value)` for the page's panels | `role="tablist"` with `role="tab"` and `aria-selected`; the chosen tab alone has `tabindex="0"` (the first, when the value is none of the options, so the list stays reachable); both arrow pairs move and choose, wrapping, Right and Left following the reading direction (CDK `Directionality`), Home and End go to the ends, focus follows; the page renders every panel, unchosen ones `hidden`, so every `aria-controls` resolves (axe `aria-valid-attr-value` checks it). Tabs are `button[appButton="ghost"][size="sm"]` inside a pill with `--ring-hairline`; the chosen tab is the button atom's new `[aria-selected='true']` state: `--select-dot` fill with its label in `--card` (rule 8 pair at 4.5:1), so the dark theme gets a light pill. The radio-group form (a value without panels) is not built | button `size="sm"` (28 px, built with it) | `controls-*` frame 03 |
| Select menu | molecule, `app-select`, **built (M5)** | `options: { value, label }[]`, `value = model.required<T>()`, `disabled`, `disabledReason`; component token `--select-width` (240 px) | a 40 px trigger `button` with `aria-haspopup="listbox"` and `aria-expanded`; inside a field it takes the field's id and description and is named by `aria-labelledby` = the field's label and the value it shows ("Expires In 90 days"), so the visible text is in the name: `FIELD_CONTEXT` gained `labelId` and `app-form-field` gives its label that id. Enter, Space and both arrows open it on the chosen option; `CdkListbox` (roving focus) gives arrows with wrap, Home, End and type-ahead; Enter or a click chooses; Escape (CDK's connected overlay) or a click outside closes without a change; focus returns to the trigger. With `searchable` and something typed, the first Escape clears the search and the second closes (as built in milestone 6, kept on purpose: a person who mistyped keeps the list open). Tab and Shift+Tab in the list close it with focus put back on the trigger before the browser moves it, so Tab goes on to the next stop of the form (CDK closes nothing on Tab, and the list lives at the end of the page). Disabled is `aria-disabled` (it stays in the tab order) with the reason as a hint the trigger's `aria-describedby` names. The list is a `CdkConnectedOverlay` under the trigger and its width, above it when there is no room, with the menu open motion and `--menu-shadow`; the chosen option is ink with a check, the keyboard's option has the focus ring inside it. Since milestone 6: `searchable`, `searchLabel`, `label` (names it outside a field), `busy`, `placeholder`, `emptyLabel`; since wave C: `look: 'field' \| 'property'` (the property look is the Details rail's 28 px value, `--select-row`, transparent until hovered, its chevron always shown in `--text3`, none when disabled (app-designed); its panel at least `--select-menu-min` (240) wide, aligned to the trigger's end so it opens inside the rail), an option template (`ng-template[appSelectOption]`, `SelectOptionTemplate`, exported from `select.ts`: draws each option and the trigger's value, `aria-hidden`, while the option's `label` names it and drives type-ahead), `noMatch` (the sentence for a search that finds nothing: "Nobody matches “xyz”. Check the spelling."), `fallback` (the option drawn in the trigger for a value none of the options has, not offered in the list), `controlled` with the output `picked` (the parent sets the value; a choice is only told, so a refused one is never left drawn); the list scrolls inside itself past `--select-list-max` (`min(320px, 40dvh)`); Enter in the search field chooses the first option shown once something is typed; choosing the chosen option again (a click, Enter or Space) closes the list as any choice does. The option look is `.wl-option` in `menu.css`; inside the chosen option every glyph, icon, chip and quiet word takes the label's colour through the atoms' public tokens (token-test rule 10). Not built: the `aria-activedescendant` model of `issue-c-rail` frame 04 (focus stays in the search field): Arrow Down moves real focus into the list, as milestone 6 built it (open for the owner) | `CdkListbox`, `CdkConnectedOverlay`, `FIELD_CONTEXT` | `controls-*` frame 04, `connect-*` frame 13, `controls-m6-*` frame 01, `issue-c-rail-*` frames 01 to 06 |
| Multi-select menu | molecule, `app-filter-menu` | `options`, `values = model<readonly T[]>()` | `CdkMenu` with `CdkMenuItemCheckbox` items, Escape closes and returns focus to the pill | `CdkMenu`, `CdkMenuTrigger` | yes |
| Filter pill, group pill | molecule, `app-filter-pill` | `label`, `values`, faces for person filters, `clear = output()` | the pill is the menu trigger; its name includes the active values ("Assignee: Anna K., Piotr"); "Clear filters" is a `button`; no counts that grow with data | `app-face-stack`, multi-select menu | drawn in the board mockups (32px, padding 0 12 0 14 or 0 10 0 14, 13px 550); active and cleared states need a mockup |
| Result summary | pattern inside a filtered list | `summary = input<string>()` | one polite live region per list that says what changed ("Showing issues assigned to Anna K."), never a total; rows swap without motion on a filter change | `announcePolitely` | yes |
| Dialog, confirm | molecule, `ConfirmDialog` service (`ui/molecules/confirm-dialog.ts`) opened through `@angular/cdk/dialog` `Dialog`, **built (M5)** | `confirm({ heading, body, action, tone: 'default' \| 'danger' }): Promise<boolean>` | `role="dialog"`, `aria-modal`, named by its `h2` and described by its body; focus starts on Cancel (`autoFocus` is the selector `[data-autofocus]`, not `first-tabbable`), trapped, `restoreFocus` to the trigger; Escape and the backdrop answer false; a second question while one is open answers false at once. The card (`--dialog-width` 500 px, `--radius-card`, padding `--space-28`, heading in `--fs-name` 650, the action `danger` or `ink`) enters with `wl-enter`; the backdrop is `.wl-veil` (`--veil`, opacity on `--dur-base`) and the pane keeps the narrow gutter (`.wl-dialog-pane`), both in `ui/molecules/dialog.css`, unlayered because CDK's overlay styles sit in a cascade layer; the pane rule also names CDK's own class (`.cdk-overlay-pane.wl-dialog-pane`), because `.cdk-overlay-pane { max-width: 100% }` still won at equal weight in the built app (no gutter at 390 px until the review fix; the styleguide e2e now measures it), while the veil's transition already wins (measured). The card names the announcer in its `aria-owns` (`announcerId()` in `announce.ts` makes the region if it is not there yet), with a spec | `Dialog`, danger tone, `announce.ts` | `controls-*` frame 05 |
| Secret field | molecule, `app-secret-field`, **built (M5)** | `value`, `label` ("Token"), `description` (the warning, in a `tw:sr-only` span the field's `aria-describedby` names) | a read-only mono `textarea[appInput]` (`field-sizing: content`, one row, so the whole secret wraps at 390 px; a native field, so it can be selected and read, which the mockup's `div role="textbox"` could not), labelled by its own `<label for>` (a molecule may not use `app-form-field`), and an `app-copy-button` (`xl`, "Copy token"); when copying fails it focuses and selects the whole value and shows and says "Copy did not work. The token is selected: press Ctrl+C or ⌘C.", never the value. Selected text takes `--selection`. A read-only text area of the input atom no longer shows a resize handle. Since the review fix it names nothing of its own: `copyLabel` ("Copy token") and `failedMessage` ("Copy did not work. The token is selected: …") are inputs, `description` is optional (the secret panel leaves it out, because its heading just above says the same sentence), and a later copy that works takes the failure line away | copy button, input atom, `announcePolitely` | `controls-*` frame 08, `connect-*` frame 04 |
| Code block | atom, `app-code-block`, **built (M5)** | `code`, `label` (names the region and its Copy: "Copy Claude Code command"), `caption` (where the text goes, in the bar: "Terminal", "~/.zshrc"), `prompt` (draws "$ ", never copied); component token `--code-bar-height` (34 px) | a region named by `label` on `--canvas` with `--ring-hairline` and `--radius-panel`; a bar with the caption and an `app-copy-button` (`sm`, "Copied" before it); the code in a `pre` with `tabindex="0"`, `white-space: pre`, scrolling sideways inside itself; the focus ring is on the `pre`, inside the block (`--focus-offset-inset`), not on the block as the mockup draws it, because the keyboard walk checks the ring of the element that has focus. When copying fails it selects the code and says how to copy it by hand. Not built: the mockup's fade at the end of a line that scrolls (it needs a measured overflow) | copy button, icon | `controls-*` frame 09 |
| Copy button | atom, `app-copy-button`, **built (M5)** | `text` (copied; never rendered, put in an attribute or announced), `label` (the name, starting with the visible word: "Copy token"), `size: 'sm' \| 'xl'`, `confirm: 'start' \| 'end'` (the side "Copied" appears on, away from the edge, so the button never moves), `failed = output()` | the one home of the inline "Copied" confirmation (4.2): CDK `Clipboard` (no secure context needed); after a copy "Copied" (a `--chip-ok` check, the word in `--text`) enters beside it and is said politely, a new element for each copy so a second copy is shown and said again; a failed copy hides it and fires `failed`, and the part around it selects the text and says how to copy by hand; a copy that works fires `copied`, on which the part takes its failure line away. It leaves with the part (a navigation), not on a timer: the plan's `--delay-confirm` was not added | button, icon, `announcePolitely`, `Clipboard` | `controls-*` frame 07 |
| Relative time | pipe and function, `ui/format/relative-time.ts`, **built (M5)** | `relativeTime(at, now, locale)`, `RelativeTimePipe` (`relativeTime`, optional `now`, `NOW` by default) | "just now" within a minute either way; whole minutes under an hour and whole hours under a day, rounded down, both ways; a day or more ahead in whole days rounded up ("in 90 days"); a day or more back is `lastChange`'s ("12 Nov"), called, not copied, except "yesterday", its own lower-case message because the words sit inside a sentence ("Last used yesterday"; a cell that shows them alone capitalises the first letter with CSS); `Intl.RelativeTimeFormat` with `numeric: 'always'` in the page's language; the caller puts it inside `<time datetime>` | `NOW`, `lastChange` | no |
| Disclosure | molecule, `app-disclosure`, **built (M5)** | `heading`, `open = model(false)`; since wave C `level = input<2 \| 3 \| null>(null)` (the toggle is the heading of what it opens: `role="heading"` around the button) and a `summary` slot shown under the toggle only while closed (the issue's Details at 390) | a native `button` with `aria-expanded` and `aria-controls`, a 10-grid chevron (`chevron-right`) that turns 90°, 600 text, 32 px high, pulled back by its padding so the chevron lines up; the region stays in the page while closed (`hidden`), opens at once and fades in (`wl-fade-in`), indented `--space-20`; hover is the buttons' veil (app-designed) | icon | `controls-*` frame 06 |
| Settings nav | organism, `app-settings-nav` | `items` | `<nav>` with a label, `aria-current="page"` on the current link; at `split` it becomes a list above the content | link atom | yes |
| Reorderable list | molecule, `app-reorder-list` | `items`, `moved = output<{ from: number; to: number }>()` | drag with `CdkDropList` and `CdkDrag`; CDK drag-drop gives no keyboard reordering, so each row also has "Move up" and "Move down" buttons; every move is announced ("Moved to position 3") | `@angular/cdk/drag-drop`, `announcePolitely`, reorder motion (4.2) | yes |
| Colour swatch group | molecule, `app-swatch-group` | `value = model<StatusColour>()` | a radio group over the `--st-*` colours; each swatch shows glyph and name, never colour alone | radio pattern of `app-radio-tiles` | yes |
| Transition list | organism, `app-transition-list` | `statuses`, `allowed = model<ReadonlyMap<StatusId, readonly StatusId[]>>()` | per status, a fieldset of checkboxes for its allowed targets; chosen over a checkbox grid because it reads at 390 px and needs no 2D keyboard model | checkbox, disclosure | yes |
| Save bar | organism, `app-save-bar` | `dirty`, `busy`, `save = output()`, `discard = output()` | appears when there are unsaved changes, `role="region"` with a label; leaving with unsaved changes asks through the confirm dialog | button atom, confirm | yes |
| Role badge | atom variant, `app-chip tone="role"` | the role name as text | plain text | chip | with the people mockup |
| People row, token row | feature-local rows on `.wl-list` | person or token fields | the people row: same row link rules as the project row (later). The token row is built (M5) as `connect/token-row.ts` in `connect/token-list.ts`: a token row is not a link (nothing opens from it), so it is an `li.wl-row` of cells on the list's grid, and its one control, Revoke, is named "Revoke <token>" through `aria-labelledby` (its own id and the name's) | `.wl-list`, face (28 or 32), activity strip, relative time | people: yes; tokens: `connect-*` |

Not part of wave B unless a screen proves it needs it: inline rename of a status (a form field in the row is enough), a colour picker beyond the `--st-*` set.

## 6. Folder structure, naming and boundaries

### 6.1 Structure after wave A

```
apps/web/src/app/
  ui/                       # the design system: knows tokens, never stores, routes or HTTP
    atoms/                  # button.ts + button.css, link.ts, input.ts + input.css, field-context.ts,
                            # chip.ts, icon.ts, mark.ts, issue-key.ts, face.ts, face-index.ts,
                            # status-glyph.*, type-icon.*, priority-glyph.*, size-chip.ts,
                            # project-tile.ts, activity-strip.ts; milestone 5: checkbox.ts + checkbox.css,
                            # copy-button.ts, code-block.ts, radio.ts + radio.css (review fix)
    molecules/              # form-field.ts, radio-tiles.ts, status-flow.ts, face-stack.ts,
                            # empty-state.ts, page-header.ts, page-state.ts, list-row.ts,
                            # list.css, page-text.css, card.css; milestone 5: disclosure.ts,
                            # confirm-dialog.ts + dialog.css, segmented.ts, select.ts, secret-field.ts, field-group.ts (review fix)
    layout/                 # page.ts, split.ts, stage.ts
    format/                 # last-change.ts (pipe), now.ts (NOW token), relative-time.ts (milestone 5)
  styleguide/               # dev-only routes, see section 8
  toasts/                   # toast.service.ts and toasts.ts, moved from parts/: app-level, they inject SessionStore and Router
  shell/                    # unchanged, plus view-transition.ts (shouldSkipTransition)
  session/  api/  theme/  status/  not-found/          # unchanged places
  sign-in/  projects/  issues/  connect/                # features: pages (containers) + feature-local parts
```

`parts/` and `people/` disappear in wave A (moved into `ui/atoms`). Moving features under `features/` and services under `core/` as the component audit proposes is deferred: it is churn that makes the wave A diffs harder to review, and the boundary test below already gives the important guarantee.

### 6.2 Naming

- One part per file, file named after the part in kebab case, class named after the part without a suffix (`ProjectTile`, `FormField`, `ButtonDirective` is the one exception because `Button` reads like a component).
- Selectors: elements `app-<name>`, attribute directives `[app<Name>]` (the existing ESLint selector rules).
- Spec next to the file: `project-tile.spec.ts`.
- Global classes `wl-`, keyframes `wl-`, component tokens `--<part>-<thing>` (`--chip-height`, `--strip-gap`).

### 6.3 Public API

No barrel files. A part is imported from its own file (`import { Chip } from '../ui/atoms/chip'`). Everything a file exports is its public API; helpers stay unexported. Barrels hide cycles and pull unused parts into lazy chunks.

### 6.4 Dependency rule and how it is enforced

| Folder | May import |
|---|---|
| `ui/atoms` | Angular except `@angular/router` and `@angular/common/http`, `@angular/cdk`, `@wilco/contracts` (types and constants only), other `ui/atoms` |
| `ui/molecules` | the above plus `ui/atoms`; never another molecule (a look two molecules share is a shared class, as `.wl-page-title` and `.wl-lead`) |
| `ui/layout`, `ui/format` | Angular (same exceptions), `ui/atoms` |
| app services: `api`, `session`, `theme`, `toasts` | each other (no cycles), and for `toasts` (an app service that renders a component) `ui/atoms` and `ui/molecules`; never a feature |
| features (`sign-in`, `projects`, `issues`, `connect`, `people`, `status`, `not-found`), `styleguide` | anything in `ui/`, the app services, their own folder (`connect/` loads `GET /projects` itself for its picker instead of importing `ProjectsStore`; `people/` reads a project's detail itself for its members screen instead of importing the issue list's store) |
| `styleguide` (dev only, wave C Task 13) | the above, plus only the feature parts it shows, by name: `issues/details-rail.ts`, `status-control.ts`, `move-panel.ts`, `conflict-banner.ts`, `issue-list.ts`, `issue-row.ts` and the invented fixtures in `issues/testing.ts` (the list `STYLEGUIDE_SHOWS` in the boundary test); nothing else of a feature, so never a page (`*-page.ts`), a store (`*.store.ts`), a service that injects one (`issue-editor.ts`) or a client that calls the API, so the styleguide's axe, keyboard walk and 390 checks scan the real parts instead of copies; no feature imports the styleguide |
| `shell` | the above plus feature stores (it is the composition root: the project switcher reads `ProjectsStore` today) |
| a feature | never another feature's folder (shared things move to `ui/`) |

Enforced by `scripts/ui-boundaries.test.mjs` (Node, no new dependency), run by the same CI step as the token test (`"test:tokens": "node --test scripts/tokens.test.mjs scripts/ui-boundaries.test.mjs"`). It reads every non-spec `.ts` under `apps/web/src/app`, resolves each relative `import … from '…'` to a path, and fails on: a `ui/` file importing outside `ui/`; a `ui/` file importing `@angular/router` or `@angular/common/http` (a deny list on package specifiers: `appLink` needs no import because `routerLink` sits on the same host, put there by the page); an app service other than `toasts` importing `ui/`; an atom importing a molecule or layout file; a molecule importing layout or another molecule; a feature importing another feature; any import cycle (depth-first search over the resolved graph). Specs may import test helpers from anywhere. ESLint's `no-restricted-imports` was considered; relative paths make its patterns fragile, and `eslint-plugin-import` would be a new dependency.

## 7. SOLID in this codebase

- **Single responsibility.** A routed page is a container: it reads route inputs, owns the store provider, calls the store, maps outcomes to messages and navigates. Presentational organisms below it take inputs and emit outputs. Stores fetch and hold state; they do not show toasts or navigate.
- **Open/closed.** Variants are inputs with closed union types, and variations in content are content projection or a component token, not a string switch inside a parent. A new chip tone is one union member and one CSS rule; a provider button of 44px is the button with `--button-height: var(--control-xxl)`, not a new variant.
- **Liskov.** Attribute directives keep the native element's contract: `button[appButton]` is still a button (type, disabled, form submit), `input[appInput]` still works with `[value]` and `(input)`.
- **Interface segregation.** A presentational part receives the three fields it shows, not the store. Stores keep their writable signals private and expose read-only `computed` signals plus the few methods callers need. No interface per store: a single implementation needs no interface.
- **Dependency inversion.** Collaborators that tests must replace are injection tokens with a default factory, following the existing `LEAVE_APP` (`sign-in/sign-in-page.ts:19`): `NOW` (`InjectionToken<() => Date>`, default `() => new Date()`) for the "last change" text, `FIELD_CONTEXT` so the input atom does not depend on the form-field molecule. `ApiClient` is next, deferred: it should inject a fetch and a "what a 401 does" token instead of `SessionStore` and `Router`, and wave A code adds no new coupling to it in the meantime; the token shapes are decided when that work starts.

### 7.1 Worked example: the new-project page

Today `NewProjectPage` (`projects/new-project-page.ts:68-149`) injects the store, `Router`, `ToastService` and `PendingTasks`, holds the form signals, suggests the key, keeps the caret, validates with `createProjectSchema`, maps server codes to field errors, decides which failures become toasts, navigates, and focuses the first invalid field by `viewChild`. Its styles restate the label, the error line, the fieldset reset and the tile.

After:

```ts
// projects/create-project-form.ts: presentational, no injection of app services
export class CreateProjectForm {
  readonly busy = input(false);
  readonly errors = input<{ name?: string; key?: string; description?: string }>({});
  readonly template = model<TemplateName>('software');
  readonly submitted = output<CreateProject>();
  // name, key (suggestKey until edited), template, description as signals; validates with
  // createProjectSchema; on failure sets local errors and calls FormField.focus() on the first
}

// projects/new-project-page.ts: container
export class NewProjectPage {
  private readonly store = inject(ProjectsStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  protected readonly busy = signal(false);
  protected readonly errors = signal<{ name?: string; key?: string; description?: string }>({});
  protected create(project: CreateProject): void { /* store.create, map codes, navigate or toast */ }
}
```

```html
<app-page width="form">
  <app-page-header i18n-heading heading="New project" i18n-lead lead="…">
    <a crumb appLink tone="crumb" routerLink="/"><app-icon name="chevron-left" /><ng-container i18n>All projects</ng-container></a>
  </app-page-header>
  <app-split>
    <app-create-project-form main [busy]="busy()" [errors]="errors()" (submitted)="create($event)" />
    <aside aside>…</aside>
  </app-split>
</app-page>
```

What it buys: the form is specced without a router, a store or `fakeServer` (inputs in, `submitted` out); the page spec shrinks to the outcome mapping; the label, error line, ids and `aria-*` come from `app-form-field`; the template tiles are `app-radio-tiles`, so the request form can reuse them.

### 7.2 Worked example: save outcomes instead of toasts in the store

Today `IssueStore` injects `ToastService` (`issues/issue.store.ts:34`) and calls `this.toasts.show(reloaded)` or `this.toasts.show(NOT_SAVED)` inside its save queue (`issue.store.ts:178-181`). The page then has to recognise those messages by their text to take them away (`SAVE_TOASTS` at `issue.store.ts:27`, used in `issue-page.ts:446`), and every store test needs a toast service and a signed-in session because `ToastService` depends on `SessionStore` and `Router`.

After: the store depends on nothing in the UI and returns what happened.

```ts
export type SaveOutcome = { ok: true } | { ok: false; reason: 'conflict' | 'gone' | 'not_saved' };
update(change: IssueChange): Promise<SaveOutcome>;
move(to: StatusId, note?: string): Promise<SaveOutcome>;
```

The page (container) maps `reason` to a sentence through one `Record<SaveOutcome['reason'], string>` and owns the toast (with `tone: 'failure'`); a later toast id returned by `ToastService.show` removes the text comparison. The same shape is used by `ProjectsStore.create`, which already returns an `ApiResult` and is the model to copy. This one is scheduled with the issue page split, not wave A, but wave A code follows it from the start: no new store injects `ToastService` or `Router`.

## 8. Living style guide

- **Route.** `/styleguide`, lazy, unguarded, no API calls. Built in wave A: glyphs, controls (buttons and links), fields, page layout, project list atoms, new project, motion; milestone 5 added "Shared controls" (`styleguide/shared-controls.ts`: checkbox, radio and field group (with and without its error, added in the review fix), danger tone, segmented tabs, select menu, disclosure, copy button, secret field, code blocks, relative time, the confirm dialog), which the styleguide spec scans with the select's list and the dialog open; the tokens section and a replay button for every motion pattern are not built yet (section 10, Explicitly deferred). Sections: tokens (colour swatches per theme, scale, type roles, rings), atoms, molecules, layout, motion (each pattern with a replay button), each part in every state from section 5 with the edge data from section 10 (10-character key, all-zero strip, 99+, no faces, long names, long Polish and German words for wrapping).
- **Page-level samples.** A part that renders the page's h1 (page header, page state) or only makes sense as a page (empty state) is shown as a whole page at `/styleguide/pages/:sample` (`header`, `loading`, `failed`, `retrying`, `missing`, `empty`, `empty-member`, and `stage`, the stage layout with a card and a foot as sign-in uses it, added in step 13; an unknown name gets a page that says so, with its own h1), so every page, the styleguide included, keeps exactly one h1; the styleguide links each one. The `failed` sample counts the presses of Try again, so a test sees a press arrive.
- **Light and dark.** The styleguide has the user menu's theme switch in its header, and the spec runs every check twice with `page.emulateMedia({ colorScheme })`, as the existing flow does. Side-by-side themes were rejected: ring tokens resolve their colour on `:root`, so a dark wrapper inside a light page would show light rings.
- **Excluded from production by file replacement.** `app.routes.ts` spreads `...DEV_ROUTES` from `app/dev-routes.ts` (`[{ path: 'styleguide', loadChildren: () => import('./styleguide/styleguide.routes') }]`) before the `**` route. `angular.json` `production` configuration adds `"fileReplacements": [{ "replace": "src/app/dev-routes.ts", "with": "src/app/dev-routes.prod.ts" }]`, where the prod file exports `[]`. With the import gone, esbuild never sees `styleguide/`, so no chunk is emitted. The development configuration has no replacement, so `ng serve` includes the styleguide and no extra configuration is needed.
- **Proof it is excluded.** A CI step after `pnpm run build`: `! grep -rq 'wl-styleguide' apps/web/dist/web/browser` (the string is the styleguide root's host class, present in the chunk only).
- **How e2e reaches it.** The production compose image on port 3000 has no styleguide, so `e2e/playwright.config.ts` gains a second project, `styleguide`, with `testDir: './styleguide'`, `baseURL: 'http://localhost:4300'` and a `webServer` running `pnpm --filter @wilco/web exec ng serve --port 4300`. It needs no database and no API (the session load fails quietly and the route has no guard). The existing `chromium` project keeps running `flows/` against 3000. `scripts/e2e.sh` runs both projects.
- **What the spec does** (`e2e/styleguide/styleguide.spec.ts`, and since step 13 `e2e/styleguide/keyboard-and-narrow.spec.ts`): for each section, axe with the existing WCAG 2.2 AA tags in both colour schemes; keyboard walk (Tab order, visible focus on every interactive part, Space and arrows in radio tiles; Escape in menus is checked in the flows, `e2e/flows/issue-history.spec.ts`, because the menus live in the signed-in top bar and the styleguide may not import `shell/`); `page.emulateMedia({ reducedMotion: 'reduce' })` then assert `document.getAnimations().every(a => a.playState !== 'running' || Number(a.effect?.getTiming().duration) <= 1)`; viewport 390 × 844 with `document.documentElement.scrollWidth <= 390`. These four checks gate CI.
- **Screenshots are a PR artefact, not a gate, until the UI settles.** The spec saves (does not compare) a screenshot per section at 1280 and 390, light and dark, with reduced motion on, into the Playwright report; the PR links them next to the mockup PNGs. Pixel baselines across font rendering would cost more to maintain than they catch while every wave changes the look; committed `toHaveScreenshot` baselines are reconsidered after wave B.

## 9. Quality gates per part (reviewer checklist)

For every new or changed atom, molecule, organism or layout primitive:

- [ ] **Mockup.** The look is in a Beacon mockup the owner saw, or the part is marked app-designed in this document and in the PR.
- [ ] **Tokens.** No literal colour, length, weight, duration or z-index; component tokens are named after the part; a token used by two parts is semantic. Token test green without growing `LEGACY`.
- [ ] **Spec file** (`*.spec.ts` next to it) covers: every input value and its rendered effect; outputs fire with the right payload and not when busy or disabled; the a11y contract (role, accessible name, `aria-invalid`, `aria-describedby` pointing at an element that exists, `aria-busy` with its announcement, live regions only where the contract names one, unique ids with two instances on one page); edge data (empty, one, maximum, over maximum, very long text, 10-character key, null time); no console errors. Queries by role and label, not by class. No waiting for animation events (4.6).
- [ ] **Live regions.** A part outside `ui/` that adds `aria-live` or `role="status"` says why in the PR (token-test rule 9 covers `aria-describedby`, not this).
- [ ] **Styleguide.** Every state is in `/styleguide` in light and dark.
- [ ] **axe.** The styleguide section and every page that uses the part pass axe with WCAG 2.2 AA in light and dark.
- [ ] **Keyboard.** Reachable with Tab in visual order, operable with Enter or Space (arrows inside radio tiles and menus), Escape closes what opened, focus returns to the trigger, the focus ring is visible on every theme background, nothing traps focus.
- [ ] **Reduced motion.** With `reduce`, nothing moves and the final state is identical; any loop has a static pose.
- [ ] **390 px.** No horizontal scroll, text wraps (`overflow-wrap: anywhere` on names and titles), targets at least 24 × 24 px, actions reachable.
- [ ] **Light and dark screenshots** compared with the mockup PNG side by side for the page that uses the part; differences listed in the PR.
- [ ] **i18n.** Every visible string and every `aria-label` built in code is `$localize` or `i18n`; sentences are whole, not concatenated. An atom input that the template i18n lint ignores by name (`appButton`, `size`, `tone`, `shape`, `kind`, `drawing`) must be a closed union of keywords, never a free string, or prose could pass it unlinted.
- [ ] **Boundaries.** `ui/` part injects no store, router, API client or toast service; the boundary test is green.
- [ ] **Budget.** Component style under 4 kB and initial bundle under its error budget (both fail `ng build` from step 3); the PR states the initial size before and after.
- [ ] **Contrast.** A new colour pair that carries meaning (a ring, a selected state, a focus indicator) is added to token-test rule 8.

## 10. Wave A implementation sequence

Each step is one commit (or a short series) on its own branch with a pull request, and leaves `scripts/ci.sh` green. Status: all thirteen steps are done on `feat/a-design-system-and-pages` (committed as five groups, steps 2 to 4, 5 to 7, 8 and 9, 10 to 12, 13 with the wave A closure, instead of one pull request per step), except two parts of the styleguide that section 8 describes: the tokens section (swatches per theme, scale, type roles, rings) and a replay button for every motion pattern (the motion section replays enter and exit and the toast only). Both are listed under Explicitly deferred. Unit specs select by role and label, so most moves keep them passing; where a spec selects by class or tag the same commit updates it.

| # | Commit | What lands | Notes and edge cases |
|---|---|---|---|
| 1 | `docs: design system` | this document | |
| 2 | `feat(web): scale, motion, ring and layout tokens` | the fourth and fifth blocks in `tokens.css`; `--face-rule*`, `--face-edge`, `--tile-3-shade`, `--select-ring`, `--select-dot`; font tokens moved into the scale block; token test rules 1 to 3, 5, 6 and 8 | no DOM change; rule 3 passes with the reduced-motion block present |
| 3 | `feat(web): style layers and Tailwind prefix` | `styles.css` as an index; the old globals moved unchanged to `legacy.css`; `base.css`, `motion.css`, `prose.css`; `prefix(tw)` and the `@theme` resets; `sr-only` to `tw:sr-only`; global `:focus-visible` (the `.focus-ring` class stays as a no-op alias until step 7); width-axis font files; `theme-boot.js` and the colour-scheme meta; token test rules 4, 7 and 9 as ratchets with today's `LEGACY` counts; `prefer-host-metadata-property` on; `angular.json` budgets made binding: `initial` `maximumError` lowered from 500 kB to 420 kB and `anyComponentStyle` `maximumError` from 8 kB to 4 kB (a component over 4 kB today is split in this step first) | check the built CSS no longer contains `.grid`, `.hidden`, `.transition`; the probe template checks `tw:p-16`, `tw:p-13` and `tw:max-narrow:`; record the initial size |
| 4 | `refactor(web): move parts into ui/atoms` | `git mv` of `parts/*` (except `toast.service.ts` and `toasts.ts`, which go to `toasts/`) and `people/face*` into `ui/atoms`; imports updated; `face.html` and the size chip without inline styles (mockup padding 0 5); `ui-boundaries.test.mjs` with the table of 6.4; styleguide skeleton (route, production file replacement, CI grep, Playwright `styleguide` project with axe for the existing glyphs) | `LEGACY` shrinks for `face.html` |
| 5 | `feat(web): motion foundation` | `withViewTransitions` behind `VIEW_TRANSITIONS`, `shouldSkipTransition`; toast enter and exit, the `tone` parameter with `role="alert"` or `role="status"`; menu panel `@starting-style` (added to `.menu-panel` in `legacy.css`); toast geometry from the mockup | unit spec of `shouldSkipTransition` (4.6); toast spec: a replaced message swaps its text in the same element, `done` renders `role="status"`; flows e2e: after a transitioned navigation, focus is on the new page's h1 (`RouteFocus` runs in `afterNextRender` on the live DOM while the snapshot animates) |
| 6 | `feat(web): button and link atoms` | `ButtonDirective`, `LinkDirective`, `button.css`; 15 of the 16 pill sites and the ghost resets migrated (the issue page's read-only status `span` and its title button keep page-local looks, see 5.1); `.pill*` deleted from `legacy.css`; busy on sign-in and new project (quick-add has no button: its input keeps `aria-busy` and the page's in-flight guard) | busy: a click and an Enter in another field both send nothing, the consumer's `(click)` does not run, focus stays, spinner and the `busyLabel` announcement only after 300 ms; links are at least 24px high |
| 7 | `feat(web): input and form field` | `InputDirective`, `FIELD_CONTEXT`, `FormField`; sign-in, new project, move-panel note and issue-page textareas migrated; `.said` ×3, label ×3, textarea ×2, fieldset reset ×2 deleted; `.focus-ring` alias removed | two forms on one page get distinct ids; the error line is not a live region and focus moves to the first invalid field, for client and server errors; `aria-describedby` lists hint and error. The move panel's resolution group and the issue page's Labels are not form fields yet (5.2: later): their error lines take the shared `.wl-error` class instead of `.said` and keep their live region and their `aria-describedby` in `LEGACY` until they are |
| 8 | `feat(web): page layout, header, state and empty state` | CDK's `LiveAnnouncer` replaced by `ui/atoms/announce.ts` first (initial 388.52 to 381.14 kB, `a11y-prebuilt.css` dropped); `Page`, `Split`, `Stage`, `PageHeader`, `PageState`, `EmptyState`, `Mark` (pulled forward: the empty state draws it; the top bar uses it), `.wl-list`, `.wl-skeleton`, `.wl-page-title` and `.wl-lead`; not-found and status pages migrated; every other user of `.page`, `.page-title` and `.page-lead` moved to the new parts with the least change (project list header, states and empty state; new project header; sign-in in `Stage` with the header; issue list and issue page in `Page width="full"` with `PageState`, the issue title keeps a page-local h1 in `--fs-display-compact` until the issue page split), and the three classes deleted; `.card` stays (issue pages, sign-in card, project list rows until step 10) | exactly one h1 in every state; `RouteFocus` still finds it (app spec focus tests) |
| 9 | `feat(web): project list atoms` | `Chip`, `Icon` (the switcher chevron and the quick-add plus use it), `ProjectTile`, `ActivityStrip`, `FaceStack`, `Face` `drawing`, `decorative` and rule drawing, `lastChange` (a pure function on `Intl` parts, no `formatDate`) and its pipe with `NOW`; all in the styleguide | see edge cases below. A probe build with all of them in the eager `ProjectListPage` measured 403.22 kB initial (over the 400 kB warning): face stack +6.3 kB (it brings `Face` into main), tile +2.8, strip +2.0, last change +1.2, chip +1.0; step 10 needs a remedy (for example the face stack in `@defer`) |
| 10 | `feat(web): the project list in Beacon` | `ProjectListPage` (container) + `ProjectList` + `ProjectRow`, using the working-tree contract (`description`, `assignedToMe`, `activity`, `lastChangeAt`, `recentActors`); empty state for may-create and may-not-create; loading with skeleton rows; failed with "Try again"; top bar nav "Projects"; `openIssueCount` removed from the contract and API in the same PR | e2e flow keeps "Loading projects…" as the status text; rows fade only after a skeleton; the route became `loadComponent` (the eager atoms would have passed the 400 kB warning, about 404 kB): Initial total 390.70 to 374.95 kB |
| 11 | `feat(web): sign-in in Beacon` | `Stage`, `BeaconBackdrop`, the 440 card, provider button (`--button-height: var(--control-xxl)`, logo from `public/`), `DevSignIn` banner with the warn chip, footer; `SignInFlow` service split from the page; the `sign-in` route becomes `loadComponent`, so the backdrop and `Stage` leave the initial chunk | check the initial budget; states with no mockup (session ended lead, error alert, "Try again", busy, provider-only, dev-only) drawn in Beacon first: `signin-states-light/dark`. The mockup's hint "Accounts from example.com only." is left out: `/auth/methods` does not say which domains are allowed, and a public endpoint is not widened for it (open). Added in the G4 fix, app-designed and not drawn yet: the ways in loading (the page-state placeholder: a status sentence, in sight with a 44 px skeleton after `--delay-busy`), the ways in not read (`/auth/methods` failed: the alert and Try again, which reads them again), no way in turned on (a plain sentence), and a blank development field asked for in its error line (`novalidate`, as new project) |
| 12 | `feat(web): new project in Beacon` | `CreateProjectForm`, `RadioTiles`, `StatusFlow`, `KeyPreview`, description field, `Split` aside ("With the Software team template", "Who sees it", "Next") | template statuses and types are client constants mirroring spec section 5; the dark selection values, the description field and a refused key are drawn in `new-project-states-light/dark` |
| 13 | `test(e2e): styleguide keyboard and 390 px` | keyboard walks and 390 px checks for all wave A parts; screenshots saved as report artefacts | done for every part the styleguide shows: `e2e/styleguide/keyboard-and-narrow.spec.ts` tabs through the styleguide and every sample page (light and dark, 1280 and 390) and checks each stop's order, visual order, `:focus-visible` and a 2 px ring in `--text` (`--on-ink` on the toast); Space, Enter and arrows on toggles, radio tiles, links, Try again and the toast; no sideways scroll and targets of 24 × 24 px or more at 390 (a native radio is measured by its label, a row link by its row); axe at 390 in both themes; a screenshot per section and sample at 1280 and 390, light and dark, attached to the Playwright report. The `stage` sample was added so `Stage` is in the styleguide; the styleguide's theme labels became 24 px targets. Not walked by the spec: the parts the styleguide may not import (the top bar, project switcher and user menu in `shell/`, `BeaconBackdrop` and `DevSignIn` in `sign-in/`) and the open toast at 390. Escape in the two menus is in the flow (`e2e/flows/issue-history.spec.ts`); the rest was checked by hand on the production stack in the step 13 review, light and dark at 1280 and 390 (2 px `--text` rings, focus inside the menus, Escape returns it, no sideways scroll), and has no automated walk yet. Closure: `LEGACY` raw values went from 75 to 11 by exact token swaps in `legacy.css`, the issue pages, the user menu and the switcher (computed styles unchanged on every issue page state, light and dark, 1280 and 390); left: off-scale geometry (1 px hairline borders, a -2 px glyph nudge, the 360 px quick-add, the 22 px slot, a 3 px radio margin, the 96 px rail label column, the 240 px menu width) and the move panel's 18 px radio box, which is on the scale (`--space-18`) but is a box size, not a space (three box sizes did take spacing tokens, `--space-20`, `--space-24` and `--space-28`; all four get component tokens in the issue page split), the glyph templates' 27 inline styles and two `aria-describedby` outside `ui/`, all waiting for the issue page split and the icon rewrite. Initial total 377.06 kB |

Edge cases the project list parts must handle, each with a spec and a styleguide sample:

- `lastChangeAt` null: "No changes yet" in `--text3`, no `<time>`.
- Last change today: "Today, 14:35"; yesterday: "Yesterday"; within six days: "Mon 16 Nov"; older: "16 Nov"; another year: "16 Nov 2025". Computed in the viewer's time zone with `NOW`; the 14 `activity` buckets are UTC days, so the strip's "today" bar and the "Today" text can disagree for a viewer far from UTC around midnight. Wave A accepts and documents this; the fix (buckets in the viewer's zone) is an API change.
- `activity` all zero: fourteen 2px track bars, the last one track too, label "No activity in the last 14 days" (the `=0` branch of the ICU in 5.1). Bar height for an active day is `7 + round(11 × count / max)` px of the 14 days, so one busy day does not flatten the rest into invisibility beyond the 7px floor.
- `assignedToMe`: 0 shows "Nothing assigned to you" in `--text3`; 1 to 99 the count chip; 100 (the cap) shows "99+ assigned to you".
- `recentActors` empty: the cell is empty, no image role; at most 3 faces, no "+N".
- Key length: 2 to 3 characters at 24px (as drawn), 4 at 19px, 5 to 10 at 13px with `textLength="40"` (app-designed, shown in the styleguide with "FLEETOPS10" before it is accepted).
- Long name or description: name wraps to two lines at most, description one line with ellipsis; the full name stays the link's accessible name and the full description its description (`aria-labelledby` and `aria-describedby`, 5.2 List).
- At `narrow` (below 640): row becomes tile, name and description, then the strip and the last change on a second line; "Yours" and faces hidden (their information is not essential to choosing a project).

### App-designed states the owner has still to see

None of these is drawn in a Beacon mockup; each is in the styleguide, the G4 screenshots or the running app, light and dark, and goes to the owner with the motion recording before or soon after wave A merges.

- Motion: page transition (fade out 120 ms, the new page rises 8 px over 280 ms, top bar still), menu panel enter, toast and error line enter and exit, list fade after a skeleton, button press, tile hover lift. The styleguide replays enter and exit, the toast and the busy fade; the rest is recorded from the running app: the page transition from the project list to an issue list, the menu panel from the top bar's switcher, the list fade on the project list after its skeleton (a slow load), the press on any button and the tile lift on the new project page's template tiles.
- Controls: button hover veil, disabled at 0.5, busy (label fades, spinner after 300 ms, still under reduced motion), busy Try again, link and crumb hover, the `--text` focus ring (`--on-ink` on the toast), field invalid ring and error line, disabled and read-only fields, the "(optional)" label.
- Lists and atoms: row hover background and inset ring with rounded first and last rows, skeleton rows, tiles for 4 to 10 character keys, the strip's bar scale, "Nothing assigned to you", "No changes yet", the empty cell without faces.
- Pages: the 390 px layouts of the project list, sign-in and new project (row as tile, aside under the form, actions under the heading); the may-not-create empty state; the issue pages' loading, failed and missing states (visually hidden h1 while loading or failed); the issue page's read-only status as glyph and name; the toast at 390 px and its confirmation tone; the switcher trigger at 390 px on the project and issue pages, which ellipsizes a short name to "F FLT" and needs a narrow rule of its own (pre-existing).
- Sign-in: the ways loading, not read (alert and Try again), none turned on, the blank development field's errors, the orbit faces fading under the bar; mocked but not yet seen: `signin-states-*` and `new-project-states-*` (dark selection ring and dot, description field, refused key).
- Styleguide only: the `stage` sample.
- Wave C, the issue list (Task 12 and its review fix, not drawn in `issue-list-c-*` or `filters-*`): the private line under a header that also has the project tile (it starts under the tile); the waiting tile kept still after a failure (it shimmers only while loading); the tile and the actions on a long name's first line; between 640 and about 850 px Members and the quick-add under the heading instead of beside it (the heading would break inside its words); at 390 the quick-add as wide as the card and Members on its own line above it; the skeleton rows at 390 with a status bar and a second title line, as tall as the real rows; the key column as wide as the project key and four digits from the start, so Show more never moves the titles. The styleguide shows the move panel and the conflict banner on demand (buttons that open them), because the panel takes focus and the banner is an alert.
- Milestone 5, the connect screen (not drawn in `connect-*` or `controls-*`): the loading and failed states keep the page's own header and lead in sight (the mockup's loading frame hides the h1 as the plan's state table said; this document's page-state rule for a page that knows its heading wins, and the owner decides); the disclosure's and the select options' hover veil; the select's disabled state with its reason; the copy button's failure inside a code block at 390 px; the token row's Revoke busy after the dialog (drawn, frame 21) and focus moving to the heading that replaces the list after the last row is revoked (the empty state's h2, since no list is left); the secret panel's Check again busy; the create form's "Keep the name to 100 characters." and "The name has a character that cannot be kept. Remove it."; the expiry warning's chip and the "Never used" of an ended row are drawn (frame 09), the latter a wording the plan did not have. Added in the review fix, app-designed: the revoked row's opacity fade before the rows below close up; the plain radios of the token form drawn by the radio atom (unchanged look); the panel's secret field no longer repeats the heading's sentence as its description.

### Explicitly deferred

- Splitting `IssuePage` into header, status control, description card, details rail and activity section; select menu, inline-edit controller, load more, quick-add molecule, person, status, type and priority labels. With it: component tokens for the box sizes that now borrow spacing steps (the quick-add's 20 px "added" line, the rail's 28 px rows, the move panel's 24 px choice and 18 px radio), a value in the Details rail that ends in an ellipsis instead of being cut at the chip's edge (a 43-character label at 390 px), and a code block in a description that a keyboard user can scroll (axe `scrollable-region-focusable` on `.prose pre` with a long line; the Code block of B2, or a `tabindex` the Markdown renderer adds), all three pre-existing. Wave C (Tasks 2 to 7) did the split, the store outcomes, the select's property look, the value labels, the header, the status control and the Details rail with their tokens (`--rail-label`, `--rail-row`, `--select-menu-min`) and the ellipsized rail values; the description card, the activity and the focusable code block (Tasks 8 and 9) are built too; the move panel's box sizes went with Task 10 (`--radio-box`, the tiles' public tokens), and the issue page's states and the conflict banner with Task 11.
- Store outcome types instead of toasts (7.2), toast ids and the danger look (the two roles land in step 5), fetch and unauthorised-handler tokens for `ApiClient`, `RouteFocus` out of `app.ts`, typed permissions.
- Icon data-map rewrite of the status, type and priority glyphs and the removal of their inline styles (they stay in `LEGACY`).
- Done in milestone 6: the menu directives (`appMenuPanel`, `appMenuItem`, `MENU_POSITIONS`), and with them the project switcher's panel keeps under its trigger with a maximum block size (component token `--switcher-panel-max`) and scrolls inside itself, and the current project is marked in sight (its words in `--text`, semibold, and a check at the end) as well as by `aria-current`.
- Moving features under `features/` and services under `core/`.
- The styleguide's tokens section (colour swatches per theme, the scale, type roles, rings) and a replay button for every motion pattern of section 4 (section 8). Until then the owner checks dark parity on the pages and in the per-section screenshots, and the motion recording is made from the running app.
- `light-dark()` instead of three colour blocks (needs a token-test rewrite).
- Board, backlog, desk and request-form parts: beacon glyph (and with it the toast's glyph and lead word), history strip, sprint meter, kbd, numbered step, customer face (`--face-marta*`), drop area, the request form's selected-card look. Segmented tabs and filter pills are wave B contracts (5.5).
- Spec section 11 still says "white cards with a 12 px radius"; it is updated to "16 px for page cards, 12 px for panels and tiles" with the next spec edit.

## 11. Wave B: screens, parts and mockup prerequisites

By principle 8 no part in 5.5 is built before its Beacon mockup exists in light and dark (HTML and PNG in `docs/design/beacon/`) and the owner has seen it. Each screen is one series of pull requests in the order below, and each starts with its mockup commit.

| # | Screen | Mockups first | Parts from 5.5 | Notes |
|---|---|---|---|---|
| B1 | Shared parts | `controls-light/dark` (milestone 5: only what B2 uses: checkbox, danger button, segmented tabs, select menu, confirm dialog, disclosure, copy button and inline confirmation, secret field, code block); `controls-m6-light/dark` (milestone 6: the select with search, disabled with its reason, busy; the confirm dialog's default tone; the menu panel; the multi-select menu; the filter pill and the group pill; the result summary; the role badge and the search field) | Checkbox, Danger tone, Segmented tabs, Select menu, Dialog and confirm, Disclosure, Copy button, Secret field, Code block: built in milestone 5; the Switch and its mockup stay to do | built in the styleguide first; button `size="sm"` landed here |
| B2 | Tokens and MCP, "Connect your assistant" (built in milestone 5, `/connect`) | `connect-light/dark` and `connect-empty-light/dark` (named after the route, not `tokens-*`), with `connect-390-light/dark.png` | Secret field, Code block, Segmented tabs (assistant clients), token row, Relative time, confirm with danger tone (revoke), Empty state | the secret is shown once; "Copied" uses the inline confirmation; the code block scrolls inside itself at 390 px |
| B3 | People (`/people`) and a project's members (`/projects/<key>/members`) | `people-light/dark` with `people-390-light.png`, `people-members-light/dark` with `people-members-390-light.png` | people row and member row (`li.wl-row` with controls, never row links; face 32), Role badge, Select menu (role; searchable for "Add person"), Menu panel (the row's "More"), confirm (disable, role changes, remove) | the last active Owner's own role select is disabled (focusable, `aria-disabled`) with the reason in `aria-describedby`; an Admin sees an Owner's role as a badge with "Only an Owner can change an Owner." as visible text; no invite form, pending invite, removing a person or activity strip (milestone 6 decision 37: invitations do not exist in phase 1, people are disabled, never removed) |
| B4 | Filters in the URL (issue list, later board) | `filters-light/dark` (active, several values, cleared) with `filters-390-light.png`; the parts in `controls-m6-light/dark` frames 05 to 08 | Filter pill and group pill, Multi-select menu, Result summary | query-only navigation skips the view transition (4.2); rows swap without motion; the summary never states a total |
| B5 | Project settings | `settings-light/dark` (general, statuses, transitions) | Settings nav, Reorderable list, Colour swatch group, Transition list, Save bar, Disclosure, confirm ("move issues to …" when a status is removed) | reorder motion per 4.2; colour never alone |

## 12. Critique log

Two independent critiques of the first draft were applied. Ids: C1 is the first critique, C2 the second; B blocker, I improvement, M missing.

| Item | Decision | Why |
|---|---|---|
| C1-B1 token-test rule 3 against the reduced-motion block | accepted | rule 3 counts outside the reduced-motion block and limits that block to the nine names of 4.3 |
| C1-B2 list stagger cancelled by `afterNextRender` | accepted | the class stays permanently; `track` keeps rows' DOM, so only inserted rows animate (merged with C2-I2) |
| C1-B3 toast cross-fade relies on a `track` that `@if` lacks | accepted | wave A states that a replaced message swaps without motion; the step 5 spec asserts that |
| C1-I1 breakpoint direction collides with Tailwind | accepted | named by intent (`narrow`, `split`), max-width only, `tw:max-*` variants (present in the installed Tailwind); `issue-page.ts:69` normalised in step 2 |
| C1-I2 boundary test misses principle 7 | accepted | deny list for `@angular/router` and `@angular/common/http` in `ui/`; `toasts` may import atoms and molecules; page state's link is now projected |
| C1-I3 budgets not enforced | accepted in part | error budgets lowered to 420 kB and 4 kB, sign-in made lazy; the project list was to stay eager as the landing route, but with its atoms it would have passed the 400 kB warning, so step 10 made it lazy too (one more request on a first visit, 17 kB) |
| C1-I4 page-transition skip rule | accepted | `shouldSkipTransition(from, to, reducedMotion)` as an exported pure function, unit-tested without the router |
| C1-I5 busy button capture listener | accepted | `addEventListener` with `capture: true`, removed through `DestroyRef`, `preventDefault` plus `stopImmediatePropagation`, both cases specced |
| C1-I6 composed transition shorthands | accepted | noted in 4.1 |
| C1-I7 page header heading against the heading slot | accepted | `heading` optional, exactly one of the two, asserted in dev mode |
| C1-I8 activity strip label plurals | accepted | an ICU message in `tw:sr-only` element text referenced by `aria-labelledby`, because Angular i18n supports ICU in element content and a computed `$localize` label has no plurals |
| C1-I9 `ngDevMode` spread instead of file replacement | rejected | `fileReplacements` removes the import deterministically, while chunk emission for a dynamic import in a dead branch is a bundler detail; one `angular.json` entry is cheap and the CI grep stays |
| C1-I10 YAGNI trims (button `sm`, `--z-overlay`, screenshot baselines, `FETCH` code) | accepted | all four: `sm` moves to wave B, `--z-overlay` is a comment, screenshots are a PR artefact, the `ApiClient` tokens are one sentence |
| C1-I11 ratchet failure message | accepted | the failure prints the full expected map |
| C1-I12 rule 4 parser scope | accepted | at-rule preludes, keyframe selectors and `url()` skipped; `styles: [ … ]` arrays parsed |
| C1-I13 OnPush default and host metadata | accepted | `Eager` banned in `ui/`, `host: {}` only; the lint rule in the installed angular-eslint 22.8 is `prefer-host-metadata-property` (not "no-host-metadata-property"), and it is turned on |
| C1-M1 principles 2 and 3.4 unenforced | accepted in part | rule 9 bans `::ng-deep`, `ViewEncapsulation.None` and `aria-describedby` outside `ui/`; `aria-live` is a checklist item because feature-local parts own live regions legitimately |
| C1-M2 testing motion in Vitest | accepted | section 4.6 |
| C1-M3 form-field id strategy | accepted | module counter over the underscored `_IdGenerator`; duplicate labels need separate fieldsets |
| C1-M4 view transitions and `RouteFocus` | accepted | a flows e2e assertion in step 5 that focus lands on the h1 |
| C1-M5 view-transition kill switch | accepted | one `VIEW_TRANSITIONS` boolean in `app.config.ts` |
| C1-M6 `@theme` in the scan | accepted | `styles.css` is scanned; `@import` and `@theme` preludes are skipped and theme keys are custom properties |
| C2-B1 dark selected state below 3:1 | accepted | `--select-ring` and `--select-dot` with app-designed dark values, mocked before step 12; contrast rule 8 |
| C2-B2 inventory does not carry the later screens | accepted | section 5.5 contracts and section 11 sequence with mockup prerequisites |
| C2-I1 row lift inside a clipping card | accepted | rows change background only; lift and hover shadow are for free-standing cards and tiles |
| C2-I2 page enter plus stagger | accepted | stagger is opacity only and runs only when rows arrive after a skeleton |
| C2-I3 row link accessible name | accepted, then changed in step 10 | first `aria-labelledby` on the name and `aria-describedby` on description and signals; axe refused it (label in name), so the link now wraps the name alone and is stretched over the row, still described by the rest |
| C2-I4 form-field error announced twice | accepted | no live region on the error line; every error, client or server, moves focus to the first invalid field after the next render, and an error on a field that already has focus is said once through the polite announcer (amended after the step 7 review; CDK's `LiveAnnouncer` replaced by `ui/atoms/announce.ts` in step 8) |
| C2-I5 toast role | accepted with a different default | `tone` adds `role="status"` for confirmations, but the default stays `failure` (`role="alert"`) because all seven current callers are failures |
| C2-I6 `aria-busy` not announced | accepted | `busyLabel` announced politely (CDK's `LiveAnnouncer` until step 8, then `ui/atoms/announce.ts`) |
| C2-I7 target size at 390 px | accepted | `appLink` gets `min-block-size: var(--space-24)`; icon-only `sm` buttons follow in wave B |
| C2-I8 focus ring colour and clipping | accepted | `--focus-ring` uses `--text`; `--focus-offset-inset` inside clipping cards; shown to the owner |
| C2-I9 count chip contract | accepted | "open issues assigned to me only", may be replaced by a signal |
| C2-I10 mockup fidelity nits | accepted | both bottom paddings kept (48 wide, 56 form), `tabular-nums`, `--stretch-chip: 92%`, toast glyph and lead word deferred |
| C2-I11 `lg` breakpoint is not a query | accepted | dropped |
| C2-I12 frozen spinner says nothing | accepted | the `busyLabel` announcement carries the words |
| C2-I13 UTC against local "today" | accepted in part | the strip label no longer says "last active today"; the visual mismatch of the today bar stays documented until buckets are local (an API change) |
| C2-M1 tokens and MCP screen parts | accepted | 5.5 rows and B2 |
| C2-M2 people screen parts | accepted | 5.5 rows and B3 |
| C2-M3 filters in the URL | accepted | 5.5 rows and B4; rows swap without motion, a result summary without totals |
| C2-M4 project settings editors | accepted | 5.5 rows, reorder motion in 4.2, B5; transitions as a per-status list rather than a grid |
| C2-M5 checkbox, switch, dialog, danger tones | accepted | 5.5 rows and B1 |
| C2-M6 customer face token | accepted as a deferral | deferred with the desk and request form, stated in 2.3 |
| C2-M7 disclosure motion | accepted | instant with an opacity enter; the `grid-template-rows` exception rejected because it animates layout |
| C2-M8 inline "Saved" or "Copied" | accepted | the inline confirmation pattern in 4.2 |
| C2-M9 contrast check in the token test | accepted in part | rule 8, without `--ink` and `--ink-ring` on `--card`, which equal the mockup and fail in dark by design |
| C2-M10 wave B mockups as prerequisites | accepted | section 11 |

Open: the `--text` focus ring, the motion recording and the app-designed states listed after the section 10 table, for the owner; the five wave B mockup sets of section 11; the styleguide's tokens section and per-pattern motion replays, not built in wave A (section 10, Explicitly deferred). Settled: no component style is over 4 kB (the largest, the styleguide's, is about 2.1 kB minified; the build fails above 4 kB since step 3).
