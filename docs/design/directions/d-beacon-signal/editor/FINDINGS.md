# Description editor spike: findings

A throwaway spike: `prototype.html` is the clickable page, `roundtrip.mjs` the fidelity test, and the PNGs come from a Playwright run in Chrome (73 checks, no console errors). Measured on 2026-11-24.

## Packages (all MIT, none Pro)

| Package | Version | Why |
|---|---|---|
| @tiptap/core, @tiptap/pm | 3.35.0 | editor, ProseMirror |
| @tiptap/starter-kit | 3.35.0 | marks, blocks, Link, UndoRedo (Underline, TrailingNode and its Paragraph turned off) |
| @tiptap/extension-paragraph | 3.35.0 | replaced by one that escapes `1.`, `#`, `>` and `-` at a line start, and writes an empty paragraph as nothing instead of `&nbsp;` |
| @tiptap/markdown | 3.35.0 | parse and serialise; brings marked 17.0.6 |
| @tiptap/extension-list, -table, -image | 3.35.0 | TaskList/TaskItem, TableKit (not resizable), Image (inline) |
| @tiptap/extensions | 3.35.0 | Placeholder |
| marked | 18.2.1 | the read view (as `markdown.ts`) and the test's renderer |

3.35.0 was four days old when measured, so pin whatever is current at build time. The Tiptap docs still call `@tiptap/markdown` "an early release" that "may have edge cases", and do not promise round-trip fidelity.

## Bundle weight of a lazy editor chunk

Bundled with esbuild (ESM, minified): 502 KB minified, 158 KB gzip with Tiptap's own marked 17; 462 KB minified, 146 KB gzip with `marked` shared with the app's 18.2.1 (`Markdown.configure({ marked })`, same results on the corpus). The largest parts are core 98 KB, prosemirror-view 96 KB, @tiptap/markdown 62 KB, prosemirror-model 44 KB, prosemirror-tables 34 KB and linkifyjs 20 KB. The chunk must load on Edit or when the dialog opens, never in the main bundle.

## Round trip: 63 documents (`node roundtrip.mjs`; the page computes the same table live)

"Cosmetic" means different bytes that marked 18 renders to the same HTML. "Changed" means the rendered HTML differs.

**Tiptap alone** (load, then `getMarkdown()`): 2 identical, 51 cosmetic, 10 changed. A second round trip gives the same output for 61 of 63; the two that drift are the code block inside a list and the four-backtick fence.

Cosmetic changes: the final newline is dropped; `*` and `+` bullets become `-`; `__` becomes `**` and `_x_` becomes `*x*`; `1)` and `1. 1. 1.` become `1. 2. 3.`; Setext headings and closing `##` become ATX; `~~~` and indented code become a backtick fence; `***` becomes `---`; tables are re-padded; `<https://x>` and bare URLs become `[url](url)`; reference links are inlined and their definitions dropped; a `\` hard break becomes two spaces; runs of blank lines collapse; CRLF becomes LF; lazy quote lines gain `>`; a footnote's `[^1]` becomes `\[^1\]`.

Content changed or lost by Tiptap alone (10): a code block inside a list item gains a leading space on every line (parser bug); a four-backtick fence around a ``` fence closes early; a loose list becomes tight; a list mixing `[x]` and plain items splits into two lists; `<details>` and `<summary>` are dropped, keeping only their text; `<kbd>` is dropped and `<b>` becomes `**`; an HTML comment is deleted; `&copy;` becomes `&amp;copy;`; `<angle>` becomes `&lt;angle&gt;`; in stock 3.35, `1\. x` and `\# x` lose their escapes and come back as a list and a heading (the prototype's Paragraph override fixes this, and the numbers above include that fix).

## Mitigations, measured

1. **Opaque blocks.** A top-level block whose own round trip would change content opens as a "Kept as Markdown" source block: editable as text, saved verbatim. Rewriting everything else gives 2 identical, 60 cosmetic, 1 changed.
2. **Keep untouched blocks.** marked's top-level tokens keep their exact `raw`. On save, the document's blocks are matched to the loaded ones in order (LCS with ProseMirror `eq`), and only blocks that are new or changed are serialised. CRLF is kept. With no edit this is identical by construction (63 of 63).

With 1 and 2, an edit leaves no other line changed in:

| Edit | 1 and 2 | Tiptap alone |
|---|---|---|
| appending to the first paragraph | 36 of 37 | 25 of 36 |
| two paragraphs far apart | 10 of 12 | 6 of 12 |
| a list item | 8 of 16 | 7 of 18 |
| a table cell | 0 of 6 | 0 of 6 |

The edited top-level block is rewritten whole: a whole list (bullets, numbering) or a whole table (re-padded). The next step is the same matching one level down, per list item and per table row.

3. **Normalise once and tell the person.** Possible, because the output is a fixed point for 61 of 63, but the first typo fix would rewrite the style of the whole description. Not recommended.
4. **Plain Markdown source mode as a fallback.** With 1 and 2 no document needed it. The prototype keeps it as a toolbar toggle for everyone.

Not safe today, and the fix for each:

| Construct | Fix |
|---|---|
| raw HTML, comments | opaque block |
| code inside a list, four-backtick fences | opaque block; report upstream |
| entities, `<angle>` | opaque block |
| loose and mixed task lists | opaque block, or count them as cosmetic so they stay editable |
| reference links and footnotes | opaque block |
| escaped block starts, empty paragraphs | the Paragraph override |
| `javascript:` and `data:` links | survive in the Markdown, carry no href in the editor, refused when typed |
| pasted Markdown | parsed through the same block check, so pasted HTML and entities arrive as kept blocks |

## Decisions (made by the owner on 2026-11-24)

1. Keep the author's Markdown style; never normalise on save.
2. Raw HTML and other unsafe blocks are shown as "Kept as Markdown" source.
3. Two heading levels on the toolbar (`##` and `###`).
4. A quiet "Markdown source" toggle for everyone.
5. In the New issue dialog the editor is the same as in the issue's edit mode: the toolbar at the top, always visible (not the prototype's foot toolbar that fades in).

Still open: whether loose and tight lists count as the same, so those lists stay editable.

## Risks for the real build (Angular 22 zoneless, strict CSP)

- **CSP.** With `injectCSS: false` and non-resizable tables there are no violations under `style-src 'none'`. Ship the ProseMirror base CSS in the app's styles.
- **Zoneless.** Create the editor outside Angular's rendering and bridge `transaction` events to signals; debounce serialisation, because `getMarkdown()` plus the matching on every keystroke is too much at 50,000 characters; destroy the editor with the component.
- **CDK dialog.** The focus trap must allow the link popover, which should be a CDK overlay inside the dialog; Escape closes the popover first, then the dialog; Mod-Enter must beat HardBreak's binding (the prototype uses a priority-1000 keymap).
- **Draft across a reload.** Store the Markdown and the loaded baseline, per issue and version, so "keep untouched" still works after a restore.
- **Version conflict.** The draft keeps its baseline. A three-way merge per top-level block is feasible because the blocks carry their raw source.
- **Accessibility.** Done in the prototype: `role=textbox` with `aria-multiline`; a toolbar with one roving tab stop and arrow, Home and End keys; `aria-pressed` and `aria-keyshortcuts`; focus returns to the text after a button. Still to do: labels for the task checkboxes, an accessible name for the kept blocks, screen-reader testing.
- **i18n.** Labels, tooltips, the placeholder, the popover and "Kept as Markdown" need `$localize`. Shortcut hints switch between ⌘/⌥ and Ctrl/Alt.
- **Mobile.** At 390 px the toolbar scrolls inside itself with an edge fade. A virtual keyboard covering the toolbar is untested.
- **Paste heuristic.** Plain text is parsed as Markdown when it looks like Markdown, and this can misfire.
- **Upstream churn.** Most minors fix Markdown bugs. Pin exact versions and run the corpus in CI on every upgrade.

## What the prototype fakes

No API (Save is local, and "Create issue" only shows the Markdown); no draft storage, no conflict flow, no real CDK focus trap; the read view is a copy of `markdown.ts`; packages come from a CDN; the corpus table is computed on page load; nothing is debounced.

## Recommendation

Build it with Tiptap 3 and `@tiptap/markdown`, lazy-loaded at about 146 KB gzip with `marked` shared. Save by matching blocks and writing untouched ones back byte for byte; show blocks the editor cannot reproduce as "Kept as Markdown" source; add the Paragraph override. Before shipping, extend the matching to list items and table rows. Pin versions and keep the corpus as a CI test. Never normalise on save: assistants and the API write these descriptions too.
