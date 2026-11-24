# wilco: a WYSIWYG editor for issue descriptions

Status: the approach and the open choices were decided by the owner on 2026-11-24 after he tried the prototype in `docs/design/directions/d-beacon-signal/editor/prototype.html`. This document records them; the build follows it.

## Intent and why

Descriptions are edited today as raw Markdown in a text area. The owner wants "a simple way of entering content": a person formats text as in an ordinary editor, without knowing Markdown, in both places where a description is written: editing it on the issue page, and creating an issue in the New issue dialog. The spec planned this for phase 2 ("plain Markdown editing in phase 1, the rich editor in phase 2").

## Goals

1. One editor component used in both places, looking and behaving the same.
2. What is stored stays Markdown, exactly as today: the REST API, the history and assistants over MCP read and write the same text.
3. Fidelity: opening a description and changing one thing changes nothing else in the stored text.
4. The editor loads only when someone edits; reading an issue costs nothing more than today.

## Non-goals

Uploading images or attachments (the product stores no files; an image by URL shows and survives as today). Mentions of people. A slash menu. Inserting new tables from the toolbar (tables already in a description stay editable cell by cell). Comments. Changing the API, the contracts or the 50,000-character limit.

## Anti-goals

An editor that rewrites or loses what it does not understand. A stored format that only this editor can read. A generic rich-text bar that looks pasted in. The editor in the initial bundle.

## Approaches considered

A. A true WYSIWYG on Tiptap 3 (ProseMirror) with the official `@tiptap/markdown` extension, storing Markdown. Chosen by the owner: the only one that gives a person who does not know Markdown a simple way to write.
B. Markdown source with live formatting: no round-trip risk, but still marks in the text for a non-technical person.
C. A text area with a toolbar and a preview: cheapest, not WYSIWYG.

## What the spike found (2026-11-24, 63 Markdown documents)

- Tiptap alone is not safe: load then save leaves 2 documents identical, 51 cosmetically different and 10 with content changed or lost (raw HTML and comments dropped, a code block inside a list damaged, entities and `<angle>` text rewritten, loose lists made tight, lists mixing task and plain items split).
- Two measures make it safe: (1) on save, blocks the person did not touch are written back from their original source, byte for byte, and only new or changed blocks are serialised; (2) a block the editor cannot reproduce opens as an opaque "Kept as Markdown" source block that is shown, editable as text and saved verbatim. With both, load and save without edits is identical for 63 of 63, and adding a word to a paragraph leaves every other line unchanged in 36 of 37 documents (25 of 36 with Tiptap alone).
- The weak spot: an edited top-level block is rewritten whole, so editing one list item rewrites the list's markers and numbering (8 of 16 clean) and editing one table cell re-pads the table (0 of 6). The same matching one level down, per list item and per table row, is required before this ships.
- Two bugs of the stock packages are fixed by a replaced Paragraph extension: escaped block starts (`1\.`, `\#`) losing their escapes, and empty paragraphs saved as `&nbsp;`.
- Weight: about 462 kB minified, 146 kB gzip as a lazy chunk when `marked` is shared with the read view (the app's 18.2.1 gives the same results on the corpus). With `injectCSS: false` and non-resizable tables there is no Content-Security-Policy violation.
- Packages, all MIT, none Pro: `@tiptap/core`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/markdown`, `@tiptap/extension-list`, `@tiptap/extension-table`, `@tiptap/extension-image`, `@tiptap/extensions`, at one exact pinned version (3.35.0 in the spike; pin what is current at build time and run the corpus on it). The docs still call `@tiptap/markdown` an early release, which is why the corpus runs in CI.

## The owner's decisions

1. The author's Markdown style is kept; nothing is normalised on save.
2. Raw HTML and other blocks the editor cannot reproduce are shown as "Kept as Markdown" source blocks, never converted with loss and never stripped.
3. The toolbar offers two heading levels.
4. A quiet "Markdown source" toggle is available to everyone.
5. In the New issue dialog the editor is the same as in the issue's edit mode: the same toolbar in the same place, always visible while the description is shown (the spike's foot toolbar that faded in on focus is dropped), so the two places look and work alike.

## The design

- One component, the description editor, loaded lazily (on Edit on the issue page; when the New issue dialog opens), with the Markdown string as its value and the loaded baseline kept beside it. While its chunk loads, the place shows the plain text area as today, so nothing blocks typing; if the chunk fails to load, the plain text area stays and a quiet line says so.
- Toolbar, one tab stop with arrow keys, tooltips with shortcuts, pressed states: bold, italic, strikethrough, inline code, link (a small popover to enter, edit or remove the address; `javascript:` and `data:` refused), heading 2 and heading 3 (stored as `##` and `###`; the read view keeps shifting levels so the page has one h1), bullet list, numbered list, task list, quote, code block, undo, redo, and the quiet "Markdown source" toggle at its end.
- Markdown shortcuts while typing; pasted Markdown becomes formatted content; pasted rich text is cleaned to the supported set; pasted or loaded blocks that fail the block check arrive as "Kept as Markdown" blocks.
- Saving: the block-keeping save of the spike, extended one level down to list items and table rows; the stored string keeps the author's line endings and style.
- The read view is unchanged (`marked` plus the existing sanitising and prose styles); the editor's content styles match it so that entering and leaving edit mode does not shift the text.
- On the issue page everything the description card does today stays: Edit and its shortcut, Save and Cancel, Ctrl/⌘+Enter and Escape, the draft that survives a reload or an ended session (now the Markdown and its baseline, per issue and version), the version-conflict flow that keeps what was typed, the read-only state after a lost role, focus return, announcements.
- In the New issue dialog everything it does today stays: the leave guard counts the description, Ctrl/⌘+Enter creates, Escape closes the link popover first and then asks to leave, the dialog's focus trap includes the popover, "Create another" clears the description.
- Accessibility: the editing area is a labelled multi-line text box; task checkboxes are labelled; "Kept as Markdown" blocks have an accessible name; axe-clean in both themes; reduced motion; 390 px with the toolbar scrolling inside itself.
- i18n for every label, tooltip and message; shortcut hints follow the platform.

## Verification

The round-trip corpus of the spike, extended with list-item and table-row edits, runs as a test in CI on the pinned versions and fails on any change or loss of content, and on any other line changing after an edit in a paragraph, a list item or a table cell. Unit specs for the save logic and the component; browser flows for both places (type, format with toolbar and shortcuts, link, a description with a table and raw HTML edited and saved with the stored Markdown asserted, the draft across a reload, a version conflict, the dialog); budgets (the initial bundle does not grow; the editor chunk's size recorded); a reviewer who did not build it checks it in the browser against the prototype.

As built after the review (fix round 1, 2026-11-24): the corpus judges bytes, not lines, and holds the spike's 63 documents and the review's 43 hostile ones (CRLF, mixed line endings, hard-wrapped paragraphs and items, lazy quotes, autolinks, `<br>` in a table, `*` and `+` nested lists, `[X]`, escapes, footnotes). A document opened and saved untouched comes back byte for byte with no request sent; text typed into a paragraph, the middle of one, any list item or any table cell changes the stored text by exactly that text; a new list item adds its own line; a ticked box changes its own box. A browser flow (`e2e/flows/description-fidelity.spec.ts`) types into every document of both sets in Chrome and asserts the stored bytes the same way. Typed text is put into the block's own source and checked by reading it back, so the author's emphasis, escapes, links, soft line breaks and spacing stay; a soft line break is its own node, so the browser never turns it into a hard one. Lists open formatted when the editor nests them as marked does, loose or tight, with any bullet and indent; "Kept as Markdown" stays for raw HTML, comments, entities, footnotes and reference links, script links, fences of four backticks, and lists the editor would nest or number otherwise.

As built after the second review (fix round 2, 2026-11-24): every writer of a description (the editor's save, the Markdown source text area, and the plain text area shown while the editor's chunk loads or when it cannot load) gives line endings back through one function, `restoreEndings` in `line-endings.ts`: a line that was there keeps its own ending (CRLF, LF, CR, or a mix), a new line takes the description's ending when it has one kind. An edit changes its smallest unit only (a top-level block, one item of a top-level list, one row of a table): a list is never written whole while one of its items is untouched, two edits in one block stay in that block, and a 950-item list saves in a few milliseconds while typing. Before a save is stored, the whole text is read back the way the read view draws it and compared with what the editor shows; a block written in this save that would draw otherwise is mended (a typed line of dashes or equals signs, a typed entity name, a bare address, two new lists that would run into one take other bullets). A paragraph made a code block keeps its soft line breaks as lines, a heading turns them (and a line break) into spaces, and back loses nothing; a task item wrapped over two lines opens formatted; an emptied item is stored as its marker alone. Two ordered lists one right after the other are stored apart (other delimiters) and drawn apart by the read view, but open again as one "Kept as Markdown" block, because the editor's list reader runs them into one. Read-only after a lost role, the text stays a tab stop with its caret, to read and select by keyboard, with `aria-readonly`, and takes no change; Tab leaves it. The task box passes Ctrl/⌘+Enter, Escape and Alt+F10 to the editor, Tab goes round inside the link popover, and the popover stays on the screen at 390 px.

The browser flow `e2e/flows/description-matrix.spec.ts` holds the review's 52 documents (`e2e/description-documents.json`) and its formatting and structure actions, typed with the keyboard in Chrome in LF, CRLF, mixed and CR-only endings, to two checks with no expected text written per case (`e2e/description-oracle.ts`): no line outside the touched unit changed, its ending included, and the stored Markdown drawn as the read view draws it equals what the editor showed at the save; and every document opened and saved untouched, or with everything typed undone, sends no PATCH. CI runs a fixed sample (every document once, its edit and its endings turning, and every action once); `WILCO_DESCRIPTION_MATRIX=full` runs every pair once.

As built after the third review (fix round 3, 2026-11-24): the save's read-back and the browser flows' oracle compare one strict canonical drawing (`description-drawing.ts`): a code block's text verbatim, link addresses and which text is a link, a line break apart from a soft wrap, block types, list nesting and list boundaries, task states. A code block's text is opened as marked reads it (the editor's own list reader leaves a space more inside an ordered item), and a block whose drawing in the editor would still differ from what marked draws of its source opens as "Kept as Markdown". Each unit writer reads its own unit back that way and escapes inside it what marked would read as more than was typed (a bare web or email address, an entity name, a number and a dot at an item's start), so a failed check no longer rewrites the whole list or table around one item or row. A paragraph is written without the spaces at its start and before a soft wrap (they would move an item's content or make a line break), a code block's fence is longer than any run of backticks in it, and what is left of an ordered list after an item leaves it is numbered again from its start, only the numbers changing. A table cell holds one line of Markdown: the block actions are unavailable there and a block shortcut typed in a cell stays text. Two lists of one kind that an edit puts side by side are joined in the editor when Markdown will read them as one (each list remembers the marker it had in the source, and lists of other markers stay apart); a bullet list and a task list side by side are written with different bullets; an empty paragraph the editor shows between two lists that would otherwise run together is stored as `&nbsp;` and opens again as an empty paragraph. A line that survives an edit keeps its own line ending in all three writers.

## Build order

1. The editor component with the save logic, the corpus test in CI and the styleguide entry.
2. The issue page's description card on the editor.
3. The New issue dialog on the editor.
4. Flows, README, spec and design-system updates.
