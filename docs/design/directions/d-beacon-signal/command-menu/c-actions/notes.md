# C. Actions first, with second steps

**Optimises for** doing things without the mouse. The top group belongs to the page you are on. On DSP-14 it offers Move, Assign, Assign to me, Add to sprint, Copy line and Edit. On the board and the backlog it offers New issue, Move or Assign an issue, Add an issue to a sprint, Plan a sprint and End the sprint. An action that needs a value slides to a second step, or a third for a resolution, with a breadcrumb in the input; Backspace or Escape goes back. Each row shows its current value: the status dial, the face, the sprint. Search and jump sit underneath, and as you type the groups are re-ranked by their best match.

**Weak where** the top group changes from page to page, so muscle memory is weaker than with a fixed list. On the board, "Move an issue" is two steps (the issue, then the status), and dragging or Alt+Arrow is faster for a card you can see. Key caps show only the shortcuts that exist today, C and E; the mockup's G chords, P, S and / are not drawn.

**Existing API:** `GET /projects/:key/issues?text=` (a title that contains the text or a key that starts with it, current project only), `GET /issues/:key` (an exact key in any project, plus its `transitions` for the status step), `GET /projects`, `GET /projects/:key/people`, `POST /issues/:key/transition`, `PATCH /issues/:key` (assign), `POST /projects/:key/order` (sprint), `POST /projects/:key/board/move` and `POST /projects/:key/sprints/:n/end`.

**Needs new API:** title search across projects. Only MCP `search_issues` has it, and the menu's empty state and footnote say so.

**Needs new code, not API:** the ⌘K / Ctrl+K handler; a shell-to-page hook so New issue and End sprint run from any page; New issue with its title taken from the query; reading the open sprints outside the backlog; a bare "14" read as DSP-14.

**Size in the Angular app:** about 2 to 3 days. Only the sidebar button, the key listener and a small action registry that each page fills are eager (under 2 kB). The panel is a lazy chunk on CDK Dialog with a combobox using `aria-activedescendant`, like the project switcher. The steps reuse the existing stores, `ProjectDetail.statuses` (for the locked rows) and the move panel's resolution rule. Most of the time goes on the per-page action providers and their specs.
