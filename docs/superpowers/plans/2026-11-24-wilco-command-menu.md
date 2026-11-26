# wilco command menu ("Search or jump to"): implementation plan (2026-11-24)

**Design:** `docs/superpowers/specs/2026-11-24-wilco-command-menu-design.md` (final; direction C, "Actions first, with second steps", chosen by the owner on 2026-11-24). Its sections are cited below by name ("The panel", "Ranking while typing", "The actions of the first version", "Architecture in the Angular app", "Verification") and are not restated. Where this plan and the design differ, the design wins, except for the points listed under "Decisions made in this plan", which settle what the design leaves open or what the code forces; any other difference the implementer finds is reported, not decided. **Working prototypes:** `docs/design/directions/d-beacon-signal/command-menu/c-actions/index.html` (the look and the behaviour to build) and `recommended/index.html` (the fixes taken on top of C), each with `notes.md` and screenshots beside it; `docs/design/directions/d-beacon-signal/overlays.html` (.cmdk and .jump) is the approved panel. **Survey of what the app can do today:** `.superpowers/sdd/command-menu/brief.md`; the judges' scores and "mustNotHave" lists: `.superpowers/sdd/command-menu/judging.json`.

**Branch:** `feat/command-menu` from `main`, once `feat/description-editor` is merged into `main` (today `main` does not have the description editor, and the launcher's rule 3 and its spec rely on the editor's `'Mod-k'` binding in `issues/description-editor.ts`). That merge is the only thing part 1 waits for. Nine parts, built in order, one at a time in the main tree. Each part is built by one implementer and checked by one reviewer who did not build it; the controller commits after a green full CI (`pnpm run ci`, which ends with `scripts/e2e.sh`) and merges into `main` by fast-forward. Every part leaves the app working and the menu either absent (parts 1 and 2) or complete for what it offers (parts 3 to 9).

**Global constraints:** the conventions of `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/constraints.md`, `implementer-protocol.md` and `reviewer-protocol.md` (Node through nvm, specs first with the failing run kept, prettier on changed files, no commits by the implementer, prose never hard-wrapped, invented data only: Dispatch DSP, Depot floor DPF, Anna K., Piotr, Jan S.; the existing fixtures in `apps/web/src/app/issues/testing.ts` and `session/testing.ts` are reused as code); every existing behaviour pinned by specs and flows stays; tokens only; light and dark; 390 px; reduced motion; axe in flows with no rule switched off; budgets (initial bundle warning 396 kB, error 420 kB, about 383.7 kB today; `anyComponentStyle` 4 kB, an error); `$localize` or `i18n` for every string, with named placeholders, reusing sentences that already exist; a sentence with a count is an ICU plural in element text, never a pair of plain messages chosen in code (decision 3); the breakpoints are only `(width < 640px)` and `(width < 900px)` (`scripts/tokens.test.mjs`), so "620 px from 640 px up" is written as the 620 px default with a `(width < 640px)` override; `(pointer: coarse)` is allowed, the test checks width queries only. **Allowed edits under `docs/`** (the implementer protocol otherwise forbids them): `docs/design/design-system.md` (sections 5, 6.4 and 8, in the parts named below) and nothing else under `docs/`; `README.md` in part 9.

**Commands the parts use.** Unit specs of one area: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && pnpm --filter @wilco/web exec ng test --watch=false --include='src/app/shell/command-*.spec.ts'` (change the glob). Unit specs run in jsdom, which does no layout and evaluates no media query: what CSS and media queries produce (the viewport, the pointer, forced colours, reduced motion, real sizes) is checked in the styleguide Playwright project or in a flow. A unit spec may stub a measurement (an element's height, `matchMedia`) to test the logic that uses it. Node checks: `pnpm run test:tokens`. Styleguide: `pnpm --filter @wilco/e2e exec playwright test --project styleguide` (it starts the development server on port 4300 itself). Flows: `scripts/e2e.sh` (it runs every file in `e2e/flows/` and takes no arguments; it uses port 3100 and the database `wilco_e2e`, never 3000). Bundle: `pnpm --filter @wilco/web run build` then `node scripts/initial-bundle.mjs apps/web/dist/web/browser`. Everything: `pnpm run ci`.

## Why nine parts

The design's build order has six steps, but three of them are each more than an hour to review. The split follows four rules. First, the sidebar field ships only with a working menu (shell design), so the launcher, the field, the narrow button and the container's root level land together in part 3, and nothing before part 3 shows anything outside the styleguide. Second, `COMMAND_MARKER` must be found in some production chunk or the bundle check proves nothing; the panel alone is reachable only from the dev-only styleguide, so the marker lands with the launcher in part 3. Third, row 1 of the empty list must not change meaning after people have learnt it: New issue is row 1 on Issues, Backlog and Board, so it comes right after part 3 (part 4), and only the one merge of part 3 has the Issues page as row 1 there. On the issue page row 1 changes twice by necessity: Issues in part 3, the menu's own New issue in part 4, Move (or Assign) in part 7, when the verbs that belong there exist. Fourth, every part that changes data adds exactly one family of safety rules, so a reviewer checks one safety story at a time: the dialogs that ignore the menu's Enter (part 4), the step machinery with the harmless Sign out confirm (part 6), the issue page's three steps (part 7), the sprint dialog and the sprint end (part 8). Mechanical moves (helpers to new homes, tokens, a tile size) go first and alone, so their diff is reviewed as a move and nothing else.

| Part | What a person can do after it | Size | Review time |
|---|---|---|---|
| 1 | nothing new: moves, the `commands/` service, tokens, the 16 px tile | S, about 400 lines changed, most of them moved | 20 min |
| 2 | see every state of the panel in the styleguide | M, about 700 lines | 45 min |
| 3 | open the menu with ⌘K, the field or the narrow button; jump to pages and projects; switch the theme | L, about 1,250 lines | 60 min |
| 4 | New issue from every project page: the page's own button on Issues, Backlog and Board, by way of Issues elsewhere | M, about 500 lines | 35 min |
| 5 | open an issue by key in any project, by title in the current one, or from Recent; New issue “…” on a miss | M, about 850 lines | 45 min |
| 6 | second steps; Sign out through a confirm | M, about 550 lines | 40 min |
| 7 | move, assign, plan, copy and edit the issue on screen | L, about 900 lines | 60 min |
| 8 | plan a sprint and end the running one from the backlog | S, about 350 lines | 30 min |
| 9 | the whole journey checked at 1440 and 390, docs, budgets | S, about 350 lines | 40 min plus the browser comparison |

Sizes and times are estimates. Parts 3 and 7 are the largest; if either runs past an hour of review, its pure first tasks (3.1 and 3.2, the ranking and the root rows; 7.1 and 7.2, the move order and the handlers that answer a boolean) are merged first as a part of their own, as part 1 is: they change nothing on screen and have only unit specs.

## Decisions made in this plan

Each is binding for the parts below; the design either leaves it open or the code forces it.

1. **`endNow` is built from two steps.** Today `BacklogPage.endSprint` runs the store call inside `ConfirmDialog`'s `run`, so the confirm stays busy until the answer, and the toasts, the focus and the sentence follow. The design's "the rest becomes `endNow`" would move the store call out of the confirm. So `endNow` is `afterEnd(await sendEnd(sprint))`, and `endSprint` keeps `run: () => sendEnd(sprint)` followed by `afterEnd` (task 8.2).
2. **Placement of the card.** The design does not say where the pane's top, width and sidebar offset live. The CDK pane covers the viewport and the container's own component styles place the card, so no menu style enters the initial CSS; a global rule in `ui/molecules/dialog.css` is the measured fallback (task 3.3). The card's width comes from its container (the molecule never reads `100vw`), so the styleguide can show it in flow.
3. **Counts are ICU plurals in element text.** A computed string has no plural forms, and Polish needs them (the repo's rule: `ui/atoms/activity-strip.ts`, `projects/project-row.ts`, `issues/filter-bar.ts`). So the result count ("12 results", "1 result", "No results") and the step's counts ("3 results, 4 not allowed from Code review") are ICU messages in the container's template, in an element with `hidden`, and the live region is given that element's `textContent` after render (task 3.3, task 6.1). A sprint's "working days left" is drawn by the panel from a number, `CommandRowView.daysLeft`, with the sprint card's ICU copied word for word from `issues/sprint-card.ts`, so extraction is expected to yield the same message id and the existing translation is reused, as the design asks (checked in part 2) (task 2.1, task 7.3); "Last day" and "Begins on …" stay plain meta strings, reused.
4. **The pages get a handle on their New issue button, and the dialogs hold the menu's Enter.** None of Issues, Backlog and Board has a `viewChild(NewIssueButton)` today, and `NewIssueButton.open()` takes no arguments; both are added (tasks 4.1, 4.2). The New issue dialog has two Enter paths (the title's `(keydown.enter)="titleKey($event)"` and the form's native submit) and the sprint dialog one (the form's native submit into `send`), so the guard is one capture-phase keydown listener on the dialog host that swallows a plain Enter until the dialog is armed, not a check in a submit handler (task 4.1). The sprint dialog has no Mod+Enter today and gets none; from the menu its Plan button works at once (task 8.1).
5. **The new tokens are listed in the token test.** `scripts/tokens.test.mjs` checks only the names in its `SCALE` list; the five `--command-*` tokens are added to it (task 1.5).
6. **No spec edits.** The design's build order ends with "spec updates"; `docs/superpowers/specs/` is not edited by this plan. What changed against the design is said in the part reports and in this section.
7. **The empty list hugs its rows.** The design says "the empty list is at the cap on every page that has a project". That holds only when the rows fill 420 px: a person with one project and no recent issues on the board has six Dispatch rows and two General rows under two labels, about 364 px. The list is never padded to the cap (padding is the empty card both judges named as a defect); it hugs its rows like every other list. This changes one half of the design's reconciliation of the judges, which is the owner's question 8: the part 3 report puts the 364 px case to the owner with that question.
8. **Which closes restore focus.** The design's "Focus return" decides per verb, and `CommandVerb` has no field for it, so the container decides by verb id and row kind. A plain close (focus back to the opener) for: Copy the line, the theme rows, a row marked Current (it only closes, and the router is not called), a jump whose path is the path on screen (only the query changes, as "All matches in Dispatch" from Issues: `app.ts` moves focus only when the path changes), a committed step option of Move, Assign and Add to a sprint, Stay signed in's way out (it goes back one step, and closing from there is a plain close), and a failed Sign out. A close without restoring focus for: any other jump, Edit the description (focus goes into the editor), New issue and Plan a sprint (the dialog takes focus and returns it by its own rule), End the sprint (the page puts focus on the sprints' heading), and a successful Sign out (the sign-in page). After a committed Move, Assign or Add to a sprint the page calls `refocusAfterRender`, so an opener the change took away (the status pill with no move left) hands focus to the heading.
9. **No scope note that is not yet true.** Part 3 shows no scope note at the root ("Titles in Dispatch, keys anywhere" and "Keys in any project" arrive in part 5 with the search that makes them true); the footer keeps its hints.
10. **The step's Enter rule is `event.repeat`.** The menu acts on keydown, and a step is entered synchronously inside the keydown that chose its row, so every later keydown "happened while that step was shown"; a token stamped on entering could never refuse anything. The design's rule ("an Enter held or bounced on the row that opened the step never commits it") is met by ignoring `event.repeat`; a second, separate press is the design's own ⌘K ↵ ↵, which must work on Move.
11. **The card drops by `--shift-sm`.** The design's 6 px drop has no token; `--shift-sm` (4 px) is the menus' enter offset and is zeroed under reduced motion. The 2 px difference is recorded here and in the part 2 report.
12. **The menu's own New issue is decided by route.** It is offered on the issue page, Members and Settings of a project; on Issues, Backlog and Board the row appears only when the page registers its verb, so a page still loading never sends you away from the button it is about to show (task 4.3).

## Invariants every part keeps

A reviewer refuses a part that breaks any of these, whatever else it does.

1. **Enter on a search row never changes data.** A row of the root list (search results and the empty list) either navigates, opens a dialog or an editor, copies to the clipboard, switches the theme, or opens a step. Only an option inside a step commits, and only through `commit`.
2. **Data changes only at the end of a step**, through the page's own handler (`IssuePage.move`, `pick`, `plan`, `BacklogPage.endNow`, `SessionStore.signOut`), so the page says refusals exactly as today. The menu adds only the success sentence, and only when `commit` answers true, which means saved: a no-op is false.
3. **A confirm preselects its safe choice** (`back: true`: Keep it running, Stay signed in). Assign and Add to a sprint opened as row 1 of an empty query select nothing; the Move step never preselects a backward status; the resolution step preselects nothing. An Enter with `event.repeat` never acts (decision 10). A dialog opened from the menu ignores plain Enter until it is armed (decision 4).
4. **No menu code in the main chunk.** Eager code is only the launcher (`shell/command-launcher.ts`), the sidebar field and the narrow button. Nothing eager imports `@angular/cdk/dialog`, `ProjectsStore`, `IssueStore`, `commands/`, `issues/` or anything under `ui/molecules/command-panel*`. `node scripts/initial-bundle.mjs` passes with the `wl-command-menu` marker from part 3 on, and the initial bundle stays under 396 kB with its growth recorded in each part's report (expected under 2 kB in total).
5. **Module boundaries** (`docs/design/design-system.md` 6.4, `scripts/ui-boundaries.test.mjs`): `ui/` never imports `commands/`, a feature, the router or HTTP; `commands/` is an app service and imports only Angular, `@wilco/contracts` types and other services; `shell/` imports `ui/`, services and feature stores only (never `issues/new-issue.ts`, `issues/board-words.ts`, `issues/move-order.ts` or a page); a feature never imports `shell/`; a molecule never imports another molecule. The view-model types of the panel live in `ui/molecules/command-panel.ts`, and `shell/command-menu.ts` maps the registry's commands onto them (including `icon: string` to `IconName`).
6. **Focus in the field is the caret alone**, in `--accent`: no outline, no ring, no underline, no fill. Back and Close are `wl-icon-button` ghosts (the global class of `shell/shell.css`, loaded by `styles.css`) with the app's focus-visible ring. Nothing in the input row has a fill at rest; the breadcrumb is flat text.
7. **Size comes from tokens**: `--command-width` 620, `--command-top` 96, `--command-input` 56, `--command-row` 38, `--command-list-max` 420, `--radius-nav` 9 for rows, `--radius-sheet` 16 for the card, `--control-xl` 40 for the footer, `--space-*` for every gap and padding, motion only from `--dur-*`, `--curve-out`, `--shift-sm`, `--shift-md`. A length with no token (the 58 px key column, the 3 × 16 px bar and its 8 px inset if the switcher's own rule cannot be reused, the 2 px forced-colours outline, the underline offset) is a component custom property declared on the host (`--key-col: 58px`), which `rawValues` in `scripts/tokens.test.mjs` allows; no raw length, duration or colour in a declaration. Heights are never animated; the highlight moves by `transform` only.
8. **Key caps only for keys that exist**: ⌘K / Ctrl K on the field and the narrow button, Esc in the input row, C on New issue where the page's C works (Issues, Backlog, Board), E on Edit the description. No G-chords, P, `[`, `/` or Z. Caps are `aria-hidden`; controls carry `aria-keyshortcuts`; options carry hidden text ("(C on this page)") and no `aria-keyshortcuts`.
9. **Only today's API.** No new endpoint, no contract change. Anything that would need one is under "Not in this plan".

## Existing code to reuse (do not re-implement)

| Need | Reuse | Path |
|---|---|---|
| Combobox pattern, `aria-activedescendant`, options with `tabindex="-1"` in a scroll container, the current project's check | the project switcher | `apps/web/src/app/shell/project-switcher.ts`, `.html`, `.css` |
| Recent projects, the same-view switch, the empty and typed project lists | `readRecent`, `rememberRecent`, `switchTarget`, `switcherRows`, `RECENT_MAX` | moved in part 1 from `shell/project-switcher.ts` to `shell/recent-projects.ts` |
| Whether the current project counts as shown | `projectShown(key, projects, failed)` | `shell/project-nav.ts` |
| Project views' labels, icons and links | the list in `ProjectNav.links` | extracted in part 1 to `shell/project-views.ts` |
| Workspace pages | `organisationLinks(path, definesFields)` | `shell/sidebar.ts` (eager; importing it from the lazy chunk costs nothing) |
| The current project and address | `projectKeyOf`, `currentUrl` | `shell/current-url.ts` |
| The panel look and the selected row | `[appMenuPanel]`, `menu.css`, the switcher's active row (`--hover` fill, `--ring-hairline`, accent bar) | `ui/atoms/menu.ts`, `ui/atoms/menu.css`, `shell/project-switcher.css` |
| Veil | `.wl-veil` | `ui/molecules/dialog.css` |
| Key caps and platform keys | `KeyCap`, `shortcutCaps('Mod K')`, `shortcutAria('Mod K')`, `ON_MAC` | `ui/atoms/key-cap.ts`, `ui/atoms/shortcut.ts` |
| Row glyphs | `StatusGlyph`, `IssueKey` (`size="sm"`), `Face`, `ProjectTile` (gains 16 in part 1), `Icon` | `ui/atoms/status-glyph.ts`, `issue-key.ts`, `face.ts`, `project-tile.ts`, `icon.ts` |
| Live region | `announcePolitely`, `announcerId` (for the dialog's `aria-owns`) | `ui/atoms/announce.ts` |
| Focus after render | `refocusAfterRender`, `focusHeading` | `ui/atoms/refocus.ts`, `ui/atoms/retry.ts`, used by `app.ts` |
| Pending requests that `whenStable()` awaits | `trackPending(tasks, work)` | `api/pending.ts` (every store uses it) |
| Toasts | `ToastService.show(text, tone, link?)` | `toasts/toast.service.ts` |
| Theme | `ThemeService.set`, `.resolved`, `.choice`, `themeOptions()` | `theme/theme.service.ts` |
| Session | `SessionStore.person`, `.can`, `.signOut()` | `session/session.store.ts` |
| Projects | `ProjectsStore.ensure()`, `.projects()` (null until the first answer), `.failed()` | `projects/projects.store.ts` |
| API | `ApiClient.get(path, schema)`, `issueListSchema`, `issueSchema` | `api/api-client.ts`, `@wilco/contracts` |
| New issue | `NewIssueButton.open`, `openNewIssue`, `NewIssueData` | `issues/new-issue.ts`, `issues/new-issue-dialog.ts` (from `issues/` only: the shell never imports `new-issue.ts`, which pulls in the CDK Dialog) |
| Sprint dialog | `openSprintDialog`, `SprintDialogData` | `issues/sprint-dialog.ts` |
| The issue page's handlers | `IssuePage.move`, `pick`, `plan`, `editDescription`, `settle` | `issues/issue-page.ts` |
| The backlog's handlers | `BacklogPage.planSprint`, `endSprint`, `mayPlan` | `issues/backlog-page.ts` |
| Lanes and moves | `lanesOf`, `targetsOf` | `issues/board.ts` |
| Copy line | `copyLine(key)`, the board's done toast, CDK `Clipboard` | `issues/board-words.ts`, `issues/board-page.ts` (`copyFor`) |
| Sprint words | `SPRINT_ACTIVE`, `daysLeft`, `formatDay`, "Last day", "Begins on", the "working days left" ICU | `issues/property-options.ts`, `ui/atoms/sprint-meter.ts`, `issues/sprint-card.ts` |
| Role | `mayWork` | moved in part 1 to `session/project-role.ts` |
| Fake server in specs | `fakeServer`, `ANNA`, `PIOTR`, `FLEET`, `fleetIssue`, `listItem`, `SPRINTS`, `PEOPLE` | `api/testing.ts`, `session/testing.ts`, `issues/testing.ts` |
| Flows | `checkAccessibility`, `moving`, `createIssue` | `e2e/accessibility.ts`, `e2e/motion.ts`, `e2e/issues.ts` |

## Part 1: groundwork (no visible change)

Goal: every later part imports from the right place. Nothing on screen changes, and every existing spec and flow passes untouched apart from import paths.

**Task 1.1: `mayWork` moves to `session/`.**
- Move `apps/web/src/app/issues/project-role.ts` to `apps/web/src/app/session/project-role.ts`, and `project-role.spec.ts` with it, as plain file moves (no `git mv`: the implementer does not touch the index; the controller stages the moves). The function is unchanged: `export const mayWork = (project: Pick<ProjectDetail, 'role' | 'archivedAt'> | null | undefined): boolean`.
- Update the five importers: `issues/issue-page.ts`, `issues/backlog-page.ts`, `issues/issue-list-page.ts`, `issues/issue.store.ts`, `issues/board-page.ts`.
- Add one spec case: a `ProjectListItem` (with `role` and `archivedAt`) is accepted, so the menu can gate its own New issue with it in part 4.

**Task 1.2: the switcher's helpers move to `shell/recent-projects.ts`.**
- Move `RECENT_MAX`, `MATCHES_MAX`, `readRecent`, `rememberRecent`, `switchTarget`, `switcherRows` (and the private `RECENT_KEY`, `recentKey`, `VIEWS`) unchanged. `shell/project-switcher.ts` imports them.
- Move the spec cases that test these functions from `shell/project-switcher.spec.ts` to `shell/recent-projects.spec.ts`; the component's cases stay.
- The design asks for this move. The report says plainly that it is for tidiness (the menu imports helpers, not a component file), not for bundle size: the switcher is loaded `@defer (on immediate)` for every signed-in person, so either way costs no bytes.

**Task 1.3: the project views in one place.**
- New `shell/project-views.ts`:
  ```ts
  export type ProjectViewId = 'issues' | 'backlog' | 'board' | 'members' | 'settings';
  export interface ProjectView { id: ProjectViewId; label: string; icon: IconName; link: readonly string[]; paths: 'exact' | 'subset' }
  /** Issues, Backlog, Board, Members, Settings of `key`, in sidebar order, with the sidebar's labels, icons and router links. Which one is current is each caller's own rule. */
  export function projectViews(key: string): readonly ProjectView[];
  ```
- `shell/project-nav.ts` builds its links from it. Its `current` computation stays in the component, including its rule that an issue page counts as Issues, which the menu does not follow (design, "Open for the owner" 6). `project-nav.spec.ts` passes unchanged.

**Task 1.4: the `commands/` service.** Spec first: `commands/command-registry.spec.ts`, `commands/recent-issues.spec.ts`.
- `commands/command-registry.ts`: the types `PageCommands`, `VerbId`, `CommandVerb`, `CommandValue`, `CommandStep`, `CommandOption` exactly as the design's "Architecture in the Angular app" writes them, and `CommandRegistry` with `page` and `provide(commands, destroyRef)`. `newIssueRequest` is added in part 4, not now.
- `commands/recent-issues.ts`, on the pattern of `session/drafts.ts`:
  ```ts
  export interface RecentIssue { key: string; title: string; status: { name: string; color: string; category: StatusCategory } }
  export const RECENT_ISSUES_MAX = 5;
  /** Newest first, at most 5; nothing stored, unreadable or blocked storage is none. Key `wilco.recent-issues.<person>`. */
  export function readRecentIssues(person: string | null | undefined): RecentIssue[];
  /** Puts `entry` first, replacing an older entry of the same key. */
  export function rememberIssue(person: string | null | undefined, entry: RecentIssue): void;
  ```
  The category tells the ranking whether a recent issue is open. No assignee is kept: a recent row shows no face.
- Specs assert: `provide` sets `page`; destroying the provider sets it to null; A destroyed after B provided leaves B; recents are per person, at most 5, newest first, the same key once, a malformed stored value (an entry without a category included) and a throwing `localStorage` read as none and never throw.
- `scripts/ui-boundaries.test.mjs`: `SERVICES` gains `'commands'`; one allowed case (`commands/x.ts` importing `../session/session.store`) and one refused case (`commands/x.ts` importing `../ui/atoms/icon`).
- `docs/design/design-system.md` 6.4: the services row lists `commands`, with one sentence on what it holds.

**Task 1.5: tokens.** In `apps/web/src/styles/tokens.css`, outside the reduced-motion block, next to the other component sizes: `--command-width: 620px; --command-top: 96px; --command-input: 56px; --command-row: 38px; --command-list-max: 420px;`. Add the five names to the `SCALE` list of `scripts/tokens.test.mjs` (the test asserts each scale token is declared exactly once; without the entry the new tokens are not checked).

**Task 1.6: the project tile at 16 px.** `ui/atoms/project-tile.ts`: `size = input<16 | 28 | 48>(48)`; at 16 it draws its motif and tone and no letters. Spec first in `project-tile.spec.ts`: at 16 there is no `text` element; at 28 and 48 nothing changes. Styleguide: the project atoms list in `styleguide/styleguide.html` shows the 16 px tile.

**i18n:** no new messages; the moved labels keep their text, so their message ids do not change.

**Part 1 done when:** `pnpm run test:tokens` and the web unit suite pass; each moved function is byte-for-byte the old one (compare with `git show HEAD:apps/web/src/app/issues/project-role.ts` and `git show HEAD:apps/web/src/app/shell/project-switcher.ts`, read-only); `pnpm run ci` is green; the reviewer finds no behaviour change.

## Part 2: the panel, in the styleguide only

Goal: the whole look, every row kind and every state of the design's "The panel", as a presentational molecule driven by a plain view model, compared with the prototypes in the styleguide before any wiring.

**Task 2.1: the view model and the molecule.** Spec first: `ui/molecules/command-panel.spec.ts`. New `ui/molecules/command-panel.ts` (template and styles may sit in `command-panel.html` and `command-panel.css`). It imports only atoms: `Icon`, `StatusGlyph`, `IssueKey`, `Face`, `ProjectTile`, `KeyCap`.

```ts
export type CommandGlyph =
  | { kind: 'icon'; name: IconName }
  | { kind: 'status'; name: string; color: string }
  | { kind: 'person'; person: PersonRef | null; size: 16 | 20 }
  | { kind: 'project'; project: { id: string; key: string } };
export type CommandRowKind = 'action' | 'issue' | 'project' | 'page' | 'option' | 'lookup' | 'loading' | 'more' | 'create';
export interface CommandRowView {
  id: string;
  kind: CommandRowKind;
  start: CommandGlyph;
  label: string;
  /** Matched ranges in `label`, or in `issueKey` when the key matched: underlined, never bold or coloured. */
  marks?: readonly (readonly [number, number])[];
  keyMarks?: readonly (readonly [number, number])[];
  issueKey?: string;                 // issue and lookup rows: the key column
  sub?: string;                      // "in Dispatch", the transition's name, "Sprint 8"
  value?: { glyph?: CommandGlyph; text: string }; // the current value at the row's end
  otherProject?: { id: string; key: string; name: string }; // an issue of another project
  meta?: string;                     // "Asks for a resolution", "Last day", "Opens Issues in Dispatch"
  daysLeft?: number;                 // drawn with the sprint card's "working days left" ICU (decision 3)
  keyCap?: 'C' | 'E';
  hidden?: string;                   // visually hidden: "(C on this page)", "(current)", "not allowed from Code review"
  chevron?: boolean;
  current?: boolean;                 // the word "Current"
  checked?: boolean;                 // the switcher's check for the current project
  locked?: boolean;
  busy?: boolean;                    // "Ending the sprint…" after --delay-busy
}
export interface CommandGroupView { id: string; label: string; labelKey?: string; rows: readonly CommandRowView[] }
export interface CommandPanelView {
  crumbs: readonly string[];         // empty at the root
  fieldLabel: string;                // "Search or jump to", "Move DSP-14 to: Pick a status"
  placeholder: string;
  query: string;
  groups: readonly CommandGroupView[];
  selected: string | null;
  message: { text: string; detail?: string } | null;
  scope: string;
  enterVerb: 'open' | 'next step' | 'choose' | 'run' | 'close' | null;
  escapeVerb: 'back' | 'clear' | 'close';
  /** The height in px the list keeps as its minimum (see "List height"); 0 for none. */
  listMin: number;
  /** A step entering: which side it slides from. */
  slide: 'forward' | 'back' | null;
  busy: boolean;
}

@Component({ selector: 'app-command-panel', host: { class: 'wl-command-menu' }, ... })
export class CommandPanel {
  readonly view = input.required<CommandPanelView>();
  readonly typed = output<string>();          // every input event, the raw value
  readonly keys = output<KeyboardEvent>();    // keydown in the field; the container decides
  readonly choose = output<string>();         // a click or tap on an option that is not locked
  readonly point = output<string>();          // pointermove over an option with movementX or movementY not zero
  readonly back = output<void>();
  readonly dismiss = output<void>();          // Close
  focusField(): void;
  /** The list's rendered content height, for the container's height rule ("List height"). */
  contentHeight(): number;
}
```

What the molecule does, asserted in its unit spec (jsdom):
- ARIA of "Accessibility": the field is `role="combobox"` with `aria-expanded="true"`, `aria-autocomplete="list"`, `aria-controls` the listbox, `aria-activedescendant` the selected option and no attribute when `selected` is null, `aria-describedby` the message element and the scope note, `autocomplete="off"`, `spellcheck="false"`, its `aria-label` from `fieldLabel`; the listbox `role="listbox"` named "Results"; each group `role="group"` with `aria-labelledby` its label, the label `role="presentation"`; every row `role="option"` with an id, `aria-selected`, `tabindex="-1"`, and `aria-disabled="true"` with the hidden text when locked; exactly one `aria-selected="true"` or none; no text node inside the listbox outside an option or a group label.
- The message element sits between the input row and the listbox, outside the listbox, and is empty when `message` is null.
- Back renders only when `crumbs` is not empty, with `aria-label` "Back" and `aria-keyshortcuts="Escape"`; the crumbs are flat text joined by a 12 px chevron icon, not buttons. Back and Close are `wl-icon-button` ghosts; the Esc cap and Close are both in the DOM, Close with `aria-label` "Close".
- The outputs: `typed` on input, `keys` on keydown in the field, `choose` on a click on an unlocked option and nothing on a locked row, a label, the message or the footer, `point` only when `movementX` or `movementY` is not zero, `back`, `dismiss`.
- `pointerdown` anywhere in the card except the field, Back and Close has its default prevented, so the field keeps focus.
- Scrolling: when `selected` changes (never on first render), the molecule sets the list's own `scrollTop` so the option is inside the list's visible part, comparing the option's `offsetTop` and height with the list's `scrollTop` and `clientHeight`, and taking the group label in when the row is its group's first. Nothing else scrolls: no `scrollIntoView`, so neither the styleguide page nor the overlay moves. The spec stubs the list's sizes and asserts the `scrollTop` it sets, and that the first render sets none.
- Footer: "↑ ↓ move", "↵ " plus `enterVerb` (left out when null), "Esc " plus `escapeVerb`, all `aria-hidden`, and the scope note at the end.
- `daysLeft` is drawn with the sprint card's ICU, word for word (decision 3).

What the molecule does, checked in the styleguide Playwright project (task 2.3), because jsdom has no layout and no media queries:
- From 640 px with a fine pointer the Esc cap shows and Close is `display: none` (so not in the tab order); under 640 px, or with `hasTouch` (`pointer: coarse`), Close shows and the cap does not. Under 640 px or coarse pointer the footer's hints go and the scope stays, rows show no key caps, the current value's text drops and its glyph stays, and the breadcrumb truncates at 55 % of the row.
- The highlight: one element under the rows, moved by `transform: translateY` on `--dur-fast` `--curve-out`, hidden when nothing is selected, its height never transitioned.
- The list: `min-block-size` from `listMin`, `max-block-size: var(--command-list-max)` (under 900 px the cap reads `--command-list-cap`, a property the container sets on the host), `overscroll-behavior: contain`.
- Motion: the card enters by fading and dropping `--shift-sm` from `--press-scale` over `--dur-base` `--curve-out` (decision 11); a step view slides by `--shift-md` from `slide`'s side with opacity; nothing else moves; under reduced motion nothing translates and the highlight jumps, checked with `moving` from `e2e/motion.ts`.
- Forced colours (`forcedColors: 'active'` emulation): the selected row draws a 2 px `Highlight` outline, the bar is `Highlight`, locked rows `GrayText`.

The card itself: `--card`, `--radius-sheet`, `--menu-shadow`; `inline-size: 100%` with `max-inline-size: var(--command-width)`, so its width comes from its container and the molecule never reads the viewport; input row `var(--command-input)` with `--divider-below`; rows `var(--command-row)`, `--radius-nav`, `--space-10` start and `--space-20` end padding; group labels `--fs-caption` (12 px) `--fw-medium` `--text3`, `--space-10` above and `--space-4` below; footer `var(--control-xl)` on `--canvas` with a hairline above. Lengths without a token are component custom properties on the host (invariant 7): `--key-col: 58px`, and the bar, outline and underline offset if the switcher's active-row rule cannot be reused as it is. Placement on the screen (top, the sidebar offset and the narrow gutter) belongs to the container (part 3), not to the molecule.

**Task 2.2: the style budget.** Run the build once after the molecule and read the component style sizes. `anyComponentStyle` is an error at 4 kB. If the panel's styles pass about 3.6 kB, move the row styles into a new atom `ui/atoms/command-row.ts` (one option row, inputs `row: CommandRowView`, `selected: boolean`), as the design names, and say so in the report.

**Task 2.3: the styleguide section.** New `styleguide/command-parts.ts` (selector `app-command-parts`), added to `styleguide/styleguide.ts` imports and to `styleguide/styleguide.html` under its own `<h2 id="styleguide-command" i18n>Command menu</h2>`. Invented data only (Dispatch DSP, Depot floor DPF, Anna K., Piotr, Jan S.; DSP-14 "Arrival window shows in the wrong time zone"). The states of the design's styleguide list: the board's empty list; the issue page's empty list with current values; a typed list with matched letters and late rows; the Move step with locked statuses; the resolution step; the Add to a sprint step with days left; the End sprint confirm with Keep it running selected and its note; the no-match message with New issue “…”, selected and not selected; a missing key; the lookup row. There is no separate narrow sample: the styleguide's existing 390 px run shows every sample at 390, with Close.
- The styleguide's existing Playwright checks (`e2e/styleguide/styleguide.spec.ts`, `keyboard-and-narrow.spec.ts`) cover the new section: axe in both themes, the keyboard walk, no horizontal scroll at 390. Add the section id wherever those specs list sections. A new `e2e/styleguide/command-panel.spec.ts` holds the layout and media checks of task 2.1 (cap and Close at 1280 and at 390 and with `hasTouch`, forced colours, reduced motion, the highlight's transform).
- `docs/design/design-system.md` section 5 (inventory): one entry for `app-command-panel` with its inputs and outputs and the rule that the container owns every key.

**i18n:** new, in the molecule: "Results", "Back", "Close", the footer hints ("move", and the Enter and Escape verbs "open", "next step", "choose", "run", "close", "back", "clear"), "Current", "(current)". Reused: the sprint card's "working days left" ICU (same text, same id). Everything else the panel shows comes in through the view model, localised by its owner. The styleguide's invented words are not marked for translation, as in the other sections.

**Part 2 done when:** the molecule spec and the styleguide project pass; the build prints no budget warning; `ng extract-i18n` (output to a scratch folder, not committed) lists the "working days left" ICU once, with the sprint card and the panel as its two sources (if the ids differ, the report says so and the panel takes the card's id explicitly); the reviewer compares the styleguide section with `c-actions/index.html` and `recommended/index.html` at 1440 and 390 in both themes (input row, breadcrumb, rows, highlight, footer, locked rows, messages) and finds only the differences the design calls for (tokens 620/96/38/9, the switcher's highlight, flat breadcrumb, Close on touch) and the 4 px drop of decision 11.

## Part 3: the menu opens and jumps

Goal: ⌘K / Ctrl+K, the sidebar field and the narrow button open a working menu that lists and ranks the client rows: the current project's pages, other projects and their pages, the workspace pages, the theme rows, and any verbs a page registers (none yet). No issues, no steps. The field appears only now, with the menu.

**Task 3.1: the ranking, pure.** Spec first: `shell/command-rank.spec.ts` (no DOM, no TestBed).

```ts
export type GroupId = 'subject' | 'project' | 'issues' | 'recent' | 'pages' | 'projects' | 'workspace' | 'general';
export interface RankRow {
  id: string;
  kind: 'action' | 'page' | 'project' | 'issue' | 'general';
  group: GroupId;
  order: number;                    // its place in the empty list; ties keep it
  text: string;                     // the label plus its sub ("Board in Depot floor")
  altText?: string;                 // a project's key
  synonyms?: readonly string[];
  phrases?: readonly string[];      // typed-only by phrase: End the sprint, Sign out, Use the Auto theme
  typedOnly?: boolean;              // never in the empty list
  ofCurrentProject: boolean;        // the current project's verbs and pages
  ownProjectRow?: boolean;          // the current project's own project row (−40)
  newIssue?: boolean;               // +40
  current?: boolean;                // the page you are on
  locked?: boolean;                 // never selected
}
export interface Ranked { row: RankRow; score: number; marks: readonly (readonly [number, number])[] }
/** Trimmed, runs of spaces made single, lower case, at most 100 characters. */
export function normaliseQuery(raw: string): string;
/** The four label tiers (300, 230, 180, 120) and the synonym tier (90, from 2 characters, only when the label misses); null when nothing matches. */
export function scoreText(query: string, text: string, synonyms?: readonly string[]): { score: number; marks: readonly (readonly [number, number])[] } | null;
/** Rows that match, scored with the kind, current-project, New issue and own-project terms, in groups ordered by their best row with General last; the empty query gives the empty list in its fixed order with typed-only rows left out. Row 1 of an empty query is the first row of this result that is not locked. */
export function rank(query: string, rows: readonly RankRow[]): { group: GroupId; rows: Ranked[] }[];
```

Cases (each one `it`): every score of the design's table for client rows; a row with no text match is never shown whatever its bonuses; synonyms ("done" finds Move) only when the label misses; "new" ranks New issue above New project; "board" on the board ranks the current Board first, marked current; "dpf" finds Depot floor by its key; typed-only rows absent from the empty list; the phrase rows match only from 3 characters and only as a phrase start ("end", "end spr", "finish" find End the sprint; "sprint", "route" do not; "log", "logout" find Sign out; "auto theme" finds Use the Auto theme) and mark no letters; General is last; at most 5 pages and 5 projects; actions never capped; ties keep the empty-state order; row 1 of `rank('', …)` for each context of the design's empty-state table (a verb first when the page has one, else the current project's first page, else the first project).

**Task 3.2: the root rows, pure.** Spec first: `shell/command-rows.spec.ts`.

```ts
export interface RootSources {
  url: string;                                   // the current address
  projectKey: string | null;                     // projectKeyOf(url) when projectShown(key, projects, failed), else null
  projects: readonly ProjectListItem[] | null;   // ProjectsStore.projects(): null until the first answer
  projectsFailed: boolean;                       // ProjectsStore.failed()
  recentProjects: readonly string[];             // readRecent(person)
  page: PageCommands | null;                     // the registry's
  can: { defineFields: boolean; createProject: boolean };
  theme: { resolved: 'light' | 'dark'; choice: ThemeChoice };
}
/** Every client row the root level offers, with its group and empty-list order, following "What an empty query shows". */
export function rootRows(sources: RootSources): RankRow[];
```
Plus the data each row carries to be drawn (its `CommandRowView` fields) and to run (`{ kind: 'navigate'; url: string } | { kind: 'close' } | { kind: 'theme'; to: ThemeChoice } | { kind: 'verb'; verb: CommandVerb }`), kept in a map by row id inside the container. A row marked Current runs `close`.
- The current project follows the sidebar's `projectShown`: while the list is null or failed, a project address still has its project, so the current project's pages are listed (named by the key until the list names the project), and Other projects is empty. Once the list is known, a project not in it has no project group.
- Cases: the empty list on the board, the backlog, Issues, Members and Settings, and on Projects, People, Custom fields, Connect and Status matches the design's table row for row, apart from the rows later parts add (Recent, verbs); the same on the board with the list null and with it failed; the page you are on is marked Current and runs `close` (Settings counts for its sections; on an issue page Issues is not marked); Other projects is `switcherRows(projects, recent, '')` without the current one, first 4; workspace pages, Custom fields and New project are typed-only while a project is current and follow `can`; the theme row offers the opposite of `resolved`; Use the Auto theme is typed-only and absent while `choice` is 'system'; jump targets use `switchTarget(url, key)` for projects (Board stays Board).

**Task 3.3: the container.** Spec first: `shell/command-menu.spec.ts` with TestBed, `fakeServer`, a stubbed `SessionClient` (as the page specs do) and a fake `CommandRegistry` page.
- New `shell/command-menu.ts`:
  ```ts
  export interface CommandMenuHandle { close(): void; readonly closed: Promise<void>; waiting(): boolean }
  /** Opens the menu (the lazy chunk's entry). `returnTo` is the element that had focus. */
  export function open(injector: Injector, returnTo: HTMLElement | null): CommandMenuHandle;
  ```
  and the component `CommandMenu` that renders `<app-command-panel [view]="view()" ...>`. It opens through `injector.get(Dialog)` with `role: 'dialog'`, `ariaModal: true`, `ariaLabel` "Search or jump to", `disableClose: true`, `closeOnNavigation: true`, `hasBackdrop: true`, `backdropClass: 'wl-veil'`, `restoreFocus: false`, `autoFocus` on the field, and the host's `aria-owns` set to `announcerId(injector)` (as `ConfirmDialog` does).
- **Placement.** The pane covers the viewport (`width: '100%'`, `height: '100%'`, `maxWidth: '100%'`, `panelClass: 'wl-command-pane'`), the host draws nothing, and the container's own component styles place the card: from 900 px at `top: var(--command-top)` and centred on the sheet (the window centre offset by half of `--sidebar-width`, or `--sidebar-collapsed` when `#wl-sidebar` had `wl-collapsed` at open); under 900 px at `calc(var(--control-xxl) + var(--sheet-inset))`, centred on the window; under 640 px the container's padding-inline is `--sheet-inset`, so the card's `inline-size: 100%` is the sheet's width. A `pointerdown` on the host outside the card is the veil click. This keeps every menu style out of the initial CSS. If CDK's pane styles win in the built app (as they did for `.wl-dialog-pane`), one unlayered rule `.cdk-overlay-pane.wl-command-pane` goes into `ui/molecules/dialog.css` next to it, measured and said in the report.
- Reads `CommandRegistry.page`, `ProjectsStore.ensure()`, `.projects()`, `.failed()`, `SessionStore`, `ThemeService`, `ToastService`, `Router` (`currentUrl()`, `projectKeyOf()`, its events), `readRecent`, the announcer. Holds `query`, the selection by row id, `movedHighlight` (true once arrows or a real pointer move changed it).
- Placeholder: "Search Dispatch, or jump anywhere" with a current project, "Search or jump to" without one and under 640 px. A placeholder is an attribute, so the container reads `matchMedia('(width < 640px)')` once on open, as the sidebar's collapsed state is read once, and keeps it until close.
- Keys at the root, on keydown: ↑ ↓ move and wrap and skip locked rows; Enter runs the selected row (decision 8: a jump to another path closes without restoring focus, then `navigateByUrl`, and when that answers false or throws, focus goes to the remembered element; a jump whose path is the one on screen, and a row marked Current, are a plain close, a Current row with no navigation at all; theme rows close, then `ThemeService.set`); Enter with `event.repeat` does nothing; Escape clears the text, else closes (plain close); Home, End, Page Up, Page Down are left to the field; Tab is the CDK focus trap's (field and Close).
- Closing: a plain close restores focus to the opener; when the opener is gone or hidden, to the first visible element with `data-command-opener` (the sidebar field, its folded icon button, or under 900 px the narrow button; task 3.5), checked with `checkVisibility()`. `NavigationStart` while open closes without restoring focus.
- The selection after a re-rank stays on its row id; when that row is gone, row 1 unless `movedHighlight`, else nothing. The page's commands changing while open re-rank the same way.
- List height ("List height" in the design, and decision 7): the list hugs its rows up to the cap, never animated; the container gives the panel `listMin` (0 in this part, as no search is pending yet; parts 5 and 6 use it).
- Under 900 px: a `visualViewport` resize listener (added on open and removed on close) sets `--command-list-cap` on the panel host to `min(420px, height − card top − input − footer − 120px)`, computed in code.
- Live region: the result count, 300 ms after typing settles and 500 ms after opening, as decision 3 says: an ICU in a `hidden` element of the container's template (`{count, plural, =0 {No results} =1 {1 result} other {{{count}} results}}`), whose `textContent` goes to `announcePolitely` after render.
- Footer: no scope note at the root yet (decision 9). Escape hint: "clear" with text, "close" without. Enter verb from the selected row.
- Verbs from the registry: rows drawn from `CommandVerb` (icon, label, value, key cap only from `keys`), always in the fixed order of the design whatever order the page gives them in; Enter on a verb with `open` closes the menu by decision 8 for that verb id and then calls `open` with `returnTo` (for New issue and Plan a sprint, after the menu's `closed` emits). A verb with `step` is not offered until part 6 (the container leaves it out, and a spec pins that).
- Spec cases: Escape order at the root; held Enter does nothing; focus return to the opener, to the first `data-command-opener` element when the opener is gone (jsdom cannot judge CSS visibility, so the spec checks presence and order; the 3.7 flow checks the narrow button at 390), none after a jump, back to the opener when the navigation is cancelled (a `canDeactivate` that answers false in the test router); a Current row closes with focus on the opener and the router's `navigateByUrl` never called; close on `NavigationStart`; a click on a row runs it; `pointerdown` in the card keeps focus in the field; selection kept by row id when the page's commands change; the selection rule after a row vanishes; verbs drawn in the fixed order when the page gives them shuffled; the theme row closes and switches; New project and Custom fields follow `can`; the placeholder with and without a project, and "Search or jump to" with `matchMedia` stubbed to match `(width < 640px)`; the count announcement's text for 0, 1 and 12.

**Task 3.4: the launcher, eager.** Spec first: `shell/command-launcher.spec.ts`.
- New `shell/command-launcher.ts` (eager; imports nothing from the menu, `issues/`, CDK dialog, stores or `commands/`):
  ```ts
  /** What Mod+K means now, by the design's four checks in order; null for any other key. */
  export function menuKey(event: KeyboardEvent, menu: { open: boolean; waiting: boolean }, doc: Document): 'open' | 'close' | null;
  /** Loads the chunk on first use and opens it; a failed load says "Search could not be loaded. Reload the page and try again." in a toast. */
  export function openCommandMenu(injector: Injector, returnTo: HTMLElement | null): Promise<void>;
  /** Starts loading the chunk early (pointerenter or focus on the field or the narrow button). */
  export function preloadCommandMenu(): void;
  ```
  It keeps the open handle itself, so the toggle and the "waiting" rule do not depend on the DOM. The overlay test is exactly `doc.querySelector('.cdk-overlay-container .cdk-overlay-pane:not(:empty)')`, checked only when the menu is not open. `ToastService` is already eager (the toasts are in the app shell), so the failure toast costs nothing. Why Mod+K is safe in text fields is the design's argument (`opensOnKey` keeps bare letters out of fields); the launcher does not import `opensOnKey`, which lives in `issues/new-issue.ts` next to the CDK Dialog.
- Cases: Mod+K (Meta on macOS, Ctrl elsewhere, using `ON_MAC`) opens from a text input; not with Alt or Shift, `repeat`, `isComposing`, `defaultPrevented`; not while a pane has a child (a dialog, a popover); it opens after a popover was opened and closed (an empty pane left in the container); it closes the open menu; it is ignored while the menu waits; the browser's default is prevented when it acts; a rejected import gives the toast.

**Task 3.5: the sidebar field and the narrow button.** Spec first: additions to `shell/sidebar.spec.ts`.
- `shell/sidebar.html`: under the brand row and before the `@defer` with the switcher, a `<button type="button" class="jump" data-command-opener>` with `app-icon name="search"` 14 px, the words "Search or jump to" (`i18n`), and `app-key-cap` per `shortcutCaps('Mod K')` (`aria-hidden`), `aria-keyshortcuts` from `shortcutAria('Mod K')`. Folded: an icon button the size of a nav icon row with `data-tip` "Search or jump to", `aria-label` and `data-command-opener`. In the top line under 900 px, at its end, a `wl-icon-button` with `aria-label` "Search or jump to", the same `aria-keyshortcuts` and `data-command-opener`.
- `shell/sidebar.ts`: `host` gains `'(document:keydown)': 'commandKey($event)'`, active only while `person()`; the field's click closes the slide-over first with `hide(false)` and then opens; ⌘K from the slide-over does the same; `pointerenter` and `focus` call `preloadCommandMenu()`.
- Styles: the look of `.jump` in `overlays.html` (nav row height, `--radius-nav`, `--field`, inset `--hairline2`, `--text3`, the control ring on hover, the nav links' focus-visible ring). Measure `sidebar.css` (about 3 kB today) after adding them; if it passes 3.6 kB, the field's rules go to `shell/shell.css` next to `.wl-nav-link`. No class in either file contains `wl-command-menu`.
- Cases: the field and the narrow button render only signed in, each with `data-command-opener`; the field's name is "Search or jump to" with `aria-keyshortcuts`; Mod+K calls the launcher only signed in; the field in the slide-over closes it without returning focus to the menu button.

**Task 3.6: the bundle marker.** `scripts/initial-bundle.mjs` gains `export const COMMAND_MARKER = 'wl-command-menu'` checked like the other three (in some chunk, in no `main-*.js`, reason "the command menu is in the initial bundle: only the launcher loads it, with import()"); the header comment and the success line name the menu. `scripts/initial-bundle.test.mjs` gains the same cases.

**Task 3.7: the first flow.** New `e2e/flows/command-menu.spec.ts` on the pattern of `backlog.spec.ts` (one long `test()`; later parts add their journeys to it): sign in, then create two projects through the API with generated keys (`D` and `P` plus seven characters from the clock; the journeys below say Dispatch and Depot floor for them). Journeys in this part: open with ⌘K / Ctrl+K (by platform) and from the sidebar field; "bac ↵" opens the Backlog; on the board, the other project's key ↵ opens its board; Escape clears, then closes, and focus is back on the opener; a jump puts focus on the new page's heading; at 390 × 844 with touch, the narrow button and the field in the slide-over open it, Close is visible and closes, and after a close opened from the slide-over's field focus is on the narrow button; with the sidebar folded at 1440, a close whose opener is gone puts focus on the folded icon button; axe in light and dark on the open state, at 1440 and at 390.

**i18n:** new: the field's words, the dialog's label, the placeholders "Search Dispatch, or jump anywhere" (named placeholder for the project) and "Search or jump to", the count ICU, "in ${project}:project:", "Use the Auto theme", the phrase and synonym lists as one comma-separated message each, "Search could not be loaded. Reload the page and try again.". Reused: the theme rows' words (`sidebar.ts`'s `themeLabel` sentences), the user menu's "follows your system" note, the page and workspace labels (`project-views.ts`, `organisationLinks`).

**Part 3 done when:** all specs above pass; `node scripts/initial-bundle.mjs` passes with the new marker; the initial bundle's growth is recorded in the report and the build prints no budget warning; `scripts/e2e.sh` passes; the report states decision 7's 364 px case for the owner; the reviewer runs the "fast key paths" of the review checklist that apply to this part (jumps, theme, Escape) in the browser.

## Part 4: New issue from every project page

Goal: New issue (C) on Issues, Backlog and Board through the page's own button, as row 1 of the empty list there; the menu's own New issue on the issue page, Members and Settings, through Issues; the dialog ignores the menu's Enter.

**Task 4.1: the dialog takes a title and holds the menu's Enter.** Spec first in `issues/new-issue.spec.ts` and a new `issues/menu-enter.spec.ts`.
- New `issues/menu-enter.ts`: `holdMenuEnter(host: HTMLElement, destroyRef: DestroyRef): void` adds a capture-phase `keydown` listener on the dialog host that, until the dialog is armed, calls `preventDefault()` and `stopPropagation()` on a plain Enter (no Ctrl, Meta or Alt), repeated or not, so neither a field's own Enter handler nor the form's native submit sees it. Any keydown other than Enter, or a `pointerdown` inside the host, arms it; an Enter never arms it. Once armed it does nothing at all, so a held Enter in the description or any multi-line field behaves as today. Mod+Enter passes untouched. The sprint dialog uses the same function in part 8.
- `NewIssueData` gains `title?: string` and `fromMenu?: true`. The dialog starts with the title and its caret at the end. Given `fromMenu`, it calls `holdMenuEnter` on its host; this covers both Enter paths, the title's `(keydown.enter)="titleKey($event)"` and the form's submit. Without `fromMenu`, nothing changes.
- `openNewIssue(dialog, returnTo, data)` is unchanged; `NewIssueButton.open(how?: { title?: string | null; returnTo?: HTMLElement | null; fromMenu?: true }): Promise<void>`: `returnTo` when given and still in the document, else its own button. Its "a dialog is already open" check stays.
- Cases: from the menu, the first Enter in the title creates nothing, and neither does a second one or one with `repeat` (an Enter never arms); Mod+Enter creates at once; typing a letter, then Enter, creates; a pointer press in the dialog, then Enter, creates; the typed title is there with the caret at its end; opened by the button or C, Enter creates as today. `menu-enter.spec.ts` covers the same rules on a bare host with a form.

**Task 4.2: the three pages register New issue.** `issues/issue-list-page.ts`, `issues/board-page.ts`, `issues/backlog-page.ts` gain `private readonly newIssue = viewChild(NewIssueButton)` (none has it today) and `provide` a `new-issue` verb when the button is shown: label "New issue", `keys: 'C'`, synonyms "create, add, bug, task, story", `open: (how) => this.newIssue()?.open({ title: how.title, returnTo: how.returnTo, fromMenu: true })`. The container calls `open` after its own `closed` emits. Specs in each page's spec: the verb is there for a Member and gone for a Viewer and in an archived project.

**Task 4.3: the menu's own New issue and the request.** Spec first in `commands/command-registry.spec.ts`, `shell/command-menu.spec.ts` and `issues/issue-list-page.spec.ts`.
- `CommandRegistry` gains `readonly newIssueRequest: WritableSignal<{ projectKey: string; title: string | null } | null>` and the navigation rule: it survives the navigation that carries it, and is cleared when that navigation is cancelled or fails, or when a later navigation starts (the registry injects `Router` and watches its events by navigation id).
- The container adds its own New issue only on the issue page, Members and Settings of the current project (decision 12), and only when the project's `ProjectsStore` list item is known and passes `mayWork`; with the list null or failed it is not offered. No key cap. `open` sets the request and calls `navigateByUrl('/projects/KEY')`. On Issues, Backlog and Board the container never adds it: the row appears when the page registers its verb.
- `issues/issue-list-page.ts`: an effect reads the request, the store's project and `newIssue()`; when the project is loaded and its key matches, it clears the request, and if `mayWork` it calls `open({ title, returnTo: null, fromMenu: true })` once the button exists; if not, it clears it and says nothing.
- Cases: the request is taken once; cleared after a second navigation; cleared with no dialog for a Viewer; the menu's own verb follows `mayWork` on the list item, is absent with the list null and with it failed, and is never offered on Issues, Backlog or Board, also while their project is loading.

**Task 4.4: flow.** In `e2e/flows/command-menu.spec.ts`: on the board, ⌘K ↵, wait for the New issue dialog to be visible, ↵ leaves it open and creates nothing, type a title, ↵ creates it; ⌘K ↵ on Members opens Issues with New issue; axe on the dialog opened from the menu in both themes.

**i18n:** new: "(C on this page)", the New issue synonyms. Reused: "New issue", the dialog's own messages.

**Part 4 done when:** specs and the flow pass; the reviewer checks by hand that no Enter path from the menu creates an issue, and that ⌘K ↵ on the board and the backlog opens New issue in place.

## Part 5: issues by key, by title and from Recent

Goal: the design's "Ranking while typing" for issues and "Server rows: when, and how they join", the Recent group, and New issue “…” on a miss.

**Changed since this plan was written (2026-11-25): titles in every readable project.** The API now has `GET /api/v1/issues?text=`: the title contains the text or the key starts with it, across every project the person can read, newest change first; `limit` 7 by default and 20 at most, no cursor; each row is an issue list row plus `project: { key, name }` (`issueSearchQuery` and `issueSearchSchema` in `@wilco/contracts`). Part 5 therefore searches titles in all readable projects with that one request, not only in the current project. The current project's matches come first, then the others, each with its project shown on the row as the design draws issue rows from other projects. The scope note and the no-match wording say so. Every safety rule of the design stays: late rows never move the selection, and there is no fast Enter away from the project while a search is pending. Where tasks 5.1 to 5.5 name the per-project list search, the part 5 builder reads them with this change and reports each difference. As built: one request, `GET /issues?text=<the query, normalised>&limit=20`, 150 ms after the last keystroke, with the lookup beside it for a whole key or a bare number; `parseKey` names no project (the search finds key prefixes everywhere) and answers `{ key }` (null for a prefix such as "dpf-"); the Issues group puts an exact key first, then the current project's issues, then the others, each by score, and `steady` keeps the rows shown in place when late rows land, at most 7; "All matches in Dispatch" shows when the answer is full (20 rows) or the current project has more than 7 matches; without a current project titles are searched too, so "Keys in any project" is gone and a 1-character query is the only miss shown at once; the scope note is "Issues in every project, Dispatch first" or "Issues in every project", the wait "Searching every project…", the miss's line "Issue titles and keys are searched in every project you can see."; the flow's request held by a route is `**/api/v1/issues?*`. Item 1 of "Not in this plan" no longer holds.

**Task 5.1: keys and issue scores, pure.** Spec first, in `shell/command-rank.spec.ts`.

```ts
/** What a query says about keys: a whole key (`[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*`, any case) upper-cased in `key`; a key prefix ("dpf-") with `key` null; a bare number of 1 to 6 digits read in the current project (`bare`). `project` is the project the key or prefix names. Null otherwise. */
export function parseKey(query: string, projectKey: string | null): { project: string; key: string | null; bare: boolean } | null;
export interface IssueRankInput { key: string; title: string; open: boolean; recent: boolean; inCurrentProject: boolean }
/** Exact key 10,000; key prefix 520 − 4 × key length from 2 characters; title 260 / 200 / 110 from 2 characters; +18 open, +45 recent, +8 current project. */
export function scoreIssue(query: string, issue: IssueRankInput, exact: string | null): { score: number; marks: ...; keyMarks: ... } | null;
/** Whether row 1 may be selected while a search is pending: the lookup row, an issue row, a row of the issue on screen or of the current project, or a project whose whole key is the query. */
export function selectableWhilePending(row: RankRow, query: string): boolean;
```
`RankRow` gains `issue?: IssueRankInput` and `lookup?: true`. A recent issue is open when its stored status category is not done. Cases from the design's "Verification" for `command-rank.ts`: exact key first in any case, upper-cased; a whole key and the prefix search merged by key with the exact one first; a bare number as the current project's key marking only its digits, titles below from 2 digits; a key prefix searched in its own project; while pending, "dep" on the Dispatch board selects nothing (Depot floor shown), "dpf" selects Depot floor, "bac" selects Backlog, "log" and "dark" select nothing; issues group at most 7 rows; "Issues in Dispatch" or "Issues" by the projects present.

**Task 5.2: search and lookup in the container.** Spec first, in `shell/command-menu.spec.ts`, with `fakeServer` answering `GET /api/v1/projects/:key/issues` and `GET /api/v1/issues/:key`.
- A title search from 2 characters, 150 ms after the last keystroke, `limit=12`, in the current project or the key's project when you see it. A whole key or a bare number also runs the lookup on the same debounce, so a whole key sends two requests (design, "Exact key"). Each request carries a sequence number; an answer for an older query or after close is dropped. Requests go through `ApiClient.get` with `issueListSchema` and `issueSchema`, wrapped in `trackPending` (`api/pending.ts`) as every store does, so `whenStable()` awaits them. The debounce timer is not a pending task: the specs advance it with fake timers.
- Pending: from the keystroke through the debounce to the answer. While pending: the list keeps its last height as `listMin` and grows only if the rows shown need it; row 1 is selected only if `selectableWhilePending`; Enter with nothing selected says "Still searching" in the live region; with no row shown, "Searching titles in Dispatch…" after `--delay-busy`.
- Late rows never move: rows shown keep their place, server rows join the Issues group after the groups shown and before General, the selection stays on its row id, and if nothing is selected and the highlight was not moved, row 1 is selected when the answer lands. The rows of the last answer that still match a longer query stay while the new one is on its way.
- The lookup row ("DPF-11 Looking up this key…", first and preselected) becomes the issue's row in place with the same id; a 404 removes it and shows "No DPF-99. It does not exist, or you cannot see it." with nothing selected; a network failure keeps it as "Open DPF-11". Enter on it before the answer opens `/issues/DPF-11`.
- More than 7 matches or a `nextCursor`: the group ends with "All matches in Dispatch", opening `/projects/DSP?text=<query>` (`issues/filters.ts` already reads `text`). From Issues of the same project this is a same-path jump: a plain close (decision 8).
- No match: only after the search answered with nothing, or at once when nothing can be searched (1 character, or no current project and no key). Message "Nothing matches “zzqx”" with the scope line under it. A failed search adds nothing and says nothing when rows are shown; with none, "Titles could not be searched. Keys still open issues."
- Footer scope from this part on, as the design writes it ("Titles in Dispatch, keys anywhere", "Keys in any project"); live sentences for the missing key, the miss, the failure.
- Cases: the selection kept by row id when late rows arrive; the list never shrinks while pending and takes its own height when the answer lands; the lookup row turns into the issue row or the missing message with nothing selected; stale answers dropped; the debounce: "dpf-11" typed fast sends exactly one lookup (`/issues/DPF-11`) and one list search (`/projects/DPF/issues?text=DPF-11&limit=12`), both after the last keystroke, and nothing for d, dp, dpf or dpf-1; "Still searching" and the failed-search message; a fast `dpf-11 ↵` navigates before the answer; "All matches in Dispatch" from Dispatch's Issues closes with focus on the opener.

**Task 5.3: Recent.** The menu reads `readRecentIssues(person)`. Empty list: "Recent", up to 4, newest first, any project, without the issue on screen (part 7 provides the subject; until then the issue on screen is the one in the address). Recent rows show the status glyph, the key and the title, and no face. While typing, matching recents join the Issues group by key prefix and title, scored with +45. Without a project, Recent comes first and row 1 is the most recent issue.
- `issues/issue-page.ts`: an effect calls `rememberIssue(person, { key, title, status: { name, color, category } })` when the issue is ready and after each change the store applies (it reads `store.issue()`). Spec in `issue-page.spec.ts`: showing an issue writes it first; a move updates its status in the list.

**Task 5.4: New issue “…” on a miss.** In the container and `command-rows.ts`: after the no-match state, one row "New issue “zzqx”" in Dispatch (at most 40 characters shown, the full text up to 100 sent as the title), offered only with a current project you may create in, for free text (not a key, a bare number or a pending lookup), never inside a step. On Issues, Backlog and Board it runs the page's `new-issue` verb with the title and is preselected; on the issue page, Members and Settings it runs the menu's own New issue of part 4 with the title, has meta "Opens Issues in Dispatch" and is not selected. Spec cases from "Verification": offered for free text and never for a key, a missing key, a Viewer, an archived project or without a project; preselected only on the three pages; not shown before the search answered.

**Task 5.5: flow.** In `e2e/flows/command-menu.spec.ts`: a fast `DPF-n ↵` from the Dispatch board opens that issue; a missing key shows the message with nothing selected and Enter does nothing; a title word finds an issue of the current project; the issue just opened is in Recent; on the board, ⌘K zzqx, wait for the miss, ↵, wait for the New issue dialog with "zzqx" in its title, ↵ creates nothing, Mod+Enter creates it; from the issue page the no-match row is not selected, and picking it goes through Issues and opens the dialog with the title; while a title search is pending the card's height never drops below its height before the keystroke (measured with `boundingBox` before and during the request, the request held by a route); axe on the no-match and missing-key states in both themes.

**i18n:** new: "Looking up this key…", "Open ${key}:key:", "Loading ${key}:key:…" (used in part 7), the missing-key, no-match, scope, searching, still-searching and failed-search sentences, "All matches in ${project}:project:", "Issues in ${project}:project:", "Issues", "Recent", the two scope notes, "New issue “${title}:title:”", "Opens Issues in ${project}:project:".

**Part 5 done when:** specs and flows pass; the reviewer types "dpf-11 ↵" and a bare number fast in the browser, and confirms rows do not move when the answer lands and that no row outside the project is selected while searching.

## Part 6: second steps, with Sign out

Goal: the level stack, Back, the breadcrumb, the step rules of "Opening and closing" and "Accessibility", proved with the one step that needs no page: Sign out.

**Task 6.1: the step machinery.** Spec first, in `shell/command-menu.spec.ts`, using a fake page registered in the spec whose verbs have steps (a two-level step with `next`, a confirm with `back` and `waits`).
- Levels: the root, then each `CommandStep` (from `verb.step()` or `option.next()`). Entering keeps the root's query and selection to restore on Back; the panel gets `crumbs`, the step's `placeholder`, `fieldLabel` "<crumb>: <placeholder>", `scope`, the note in the message element, `slide`. Entering a step drops any search answer still on its way: it never changes the step, and going Back shows the root without it until a new search runs.
- Options filtered by label plus sub with the label tiers, ordered by score then by their order; no match says "No option matches “…”. Clear the text to see every choice." and offers nothing.
- Preselection: `step.preselect`, except that a committing option is cleared when the verb was row 1 of an empty query and is not `move` (decided by the container, which knows how the verb was reached); a `back` option is always kept. Enter with nothing selected says `step.nothingSelected`.
- Enter acts on keydown and never with `event.repeat` (decision 10).
- An option with `back` goes back one step. An option with `commit` and no `waits` closes the menu at once (plain close) and awaits `commit()`; true announces `said`. An option with `waits` keeps the menu open with the row busy ("…" after `--delay-busy`) and ignores Escape, the arrows, Enter, the veil, Close and ⌘K (`handle.waiting()` true) until the answer, then closes by decision 8: a waiting option of a page's verb (End the sprint) closes without restoring focus whatever the answer; the container's own Sign out closes without restoring focus on true and by the plain-close rule on false.
- Escape: in a step, back one step with the earlier query and highlight restored; Backspace in an empty field goes back one step, only in a step, never on `repeat`. The Escape hint says "back" in a step.
- List height: on entering or leaving, the taller of the two heights is kept as `listMin` for `--dur-base` while the views slide, then dropped without animation.
- Live region on entering or leaving a step: the field's label, the note, the counts ("Move DSP-14 to: Pick a status. 3 results, 4 not allowed from Code review."); the counts are ICU plurals in the container's hidden element (decision 3), the label and note plain text before them.
- Tab reaches Back, the field and Close in DOM order.
- Cases: the Escape order (step, then text, then close) and Backspace only in a step; a held Enter (`repeat`) on the row that opened a step commits nothing; a verb at row 1 of an empty query opens with nothing selected unless it is Move; the same verb reached by typing keeps its preselection; a confirm preselects `back`; commit false announces nothing; while waiting, Escape, ⌘K, the veil and Close do nothing; type "as" (search pending), open a step, let the search answer, and the step's options and selection are unchanged, and Back shows the root without the late rows; the step announcement's text with 1 and with several locked options.

**Task 6.2: Sign out.** A General row of the container, typed only by its phrases ("sign out", "log out", "logout"). Its step: crumb "Sign out of wilco?", placeholder "Confirm", scope "Signed in as Anna K." (the person's name), note "Unsaved description drafts on this browser are dropped.", options Stay signed in (`back`, preselected) and Sign out (`commit: () => session.signOut()`, `waits`). False shows the user menu's sentence "Could not sign out. Try again." as a failure toast and closes by the plain-close rule. Spec cases for each.

**Task 6.3: flow.** Every "↵ ↵" journey here and in the later parts asserts the intermediate state before the second Enter (the step's breadcrumb, or the dialog visible), so it cannot pass with the first Enter doing nothing; and a General row is not selected while a title search is pending, so the flow waits for the search to settle (the count announcement or the list's settled rows) before the first Enter. In `e2e/flows/command-menu.spec.ts`: "log out", settle, ↵ shows "Sign out of wilco?" with Stay signed in selected, ↵ leaves the person signed in on the same page; Tab from the field reaches Back in the step; axe on the confirm step in both themes. In a new file `e2e/flows/command-menu-sign-out.spec.ts`, with its own sign-in in its own browser context, so that ending the session never depends on the order of other journeys (`POST /sign-out` ends that browser's session, and the flows run with one worker): "log out", settle, ↵ ↓ ↵ signs out and shows the sign-in page.

**i18n:** new: "Confirm", "No option matches “${query}:query:”. Clear the text to see every choice.", the step announcement's ICU with named placeholders, "Sign out of wilco?", "Signed in as ${name}:name:", "Unsaved description drafts on this browser are dropped.", "Stay signed in". Reused: "Sign out" and "Could not sign out. Try again." from the user menu.

**Part 6 done when:** specs and flows pass; the reviewer checks the safe-choice rule and the held-Enter rule by hand in the browser.

## Part 7: the issue page's verbs

Goal: Move (with the resolution step), Assign, Add to a sprint, Copy the line, Edit the description on the issue page, as the design's actions table writes them.

**Task 7.1: the move order, pure.** Spec first: `issues/move-order.spec.ts`. New `issues/move-order.ts`, next to `move-panel.ts`:

```ts
export interface MoveTarget { status: Status; transition: Transition; direction: 'forward' | 'done' | 'back' }
export interface MoveTargets {
  allowed: readonly MoveTarget[];   // forward (nearest first), then done, then back (nearest first)
  locked: readonly Status[];        // the project's other statuses, the current one left out
  preselect: string | null;         // a status id
}
/** Orders the issue's allowed targets by position in `project.statuses`, using `lanesOf` for open and done, one per target status. From a done status every open target is backward. */
export function orderTargets(project: ProjectDetail, issue: Pick<Issue, 'status' | 'transitions'>): MoveTargets;
```
The API sends a transition from any status (`fromStatusId` null) and one from the current status side by side when both exist, ordered by target (`apps/api/src/issues/issue.service.ts`), so one target can come twice: it gets one row, and the transition from the current status wins over the any-status one (its name is the sub). Cases: forward first, then done, then back; the current status left out; the rest locked; the first forward target preselected; a done target only for an open issue; nothing when only backward moves exist or the issue is done; a transition with `fromStatusId` null counts; two transitions to the same status give one target, carrying the current status's transition.

**Task 7.2: the page's handlers answer whether they saved.** Spec first in `issues/issue-page-outcomes.spec.ts`. `IssuePage.move(target: Status, extra: { resolution?: string; note?: string }): Promise<boolean>`, `pick(change): Promise<boolean>`, `plan(sprint: number | null): Promise<boolean>`. They still call `settle`, so refusals are said as today, and the template's bindings ignore the value. The two rules are separate, because `MoveResult.closed` and `EditResult`'s `closed` mean different things:
- `move` answers `result !== null && result.outcome.ok`. Null (`IssueEditor.move` answers it while the same target is already saving) is false. `MoveResult.closed` says whether the move panel closed, which is true on a real save, and is not read here.
- `pick` and `plan` answer `result.ok && !('closed' in result)`. `IssueEditor.pick` and `plan` answer `CLOSED` (`{ ok: true, closed: true }`) without sending anything when the value is the one the issue already has, and that is not a save.
- Cases: `move` true on ok, false on each refusal, false on null; `pick` with a new assignee true, with the current assignee false and nothing sent; `plan` with another sprint true, with the issue's own sprint false and nothing sent; false on each refusal; existing outcome specs unchanged.

**Task 7.3: the issue page registers its commands.** Spec first in `issues/issue-page.spec.ts` (reading `inject(CommandRegistry).page()` in the test).
- `issues/issue-page.ts`: in the constructor, `inject(CommandRegistry).provide(computed(() => this.commands()), inject(DestroyRef))`, where `commands` reads `store.issue()`, `store.project()`, `store.people()`, `store.sprints()`, `canUpdate()`, `editor.editingDescription()`, `editor.moving()` and the session's person. Before the issue is ready: `subject: { key: this.key(), title: null }, loading: true, verbs: []`.
- Each committing option's `commit` calls the handler, and when it answers true calls `refocusAfterRender(this.injector, this.host)` before answering, so focus that fell to the body when the change took the opener away goes to the heading (decision 8).
- Move: label "Move DSP-14 to…", value the status glyph and name, synonyms from one localised comma list, present when `canMove()`, the issue has transitions, and the page's own move panel is not open (`editor.moving()` is null: a menu move would close that panel and lose its typed note). Its step from `orderTargets`: group "From Code review, the workflow allows" with each target named by its status, the transition's name as sub when it differs, meta "Back a step" for backward ones and "Asks for a resolution" with a chevron for a target with resolutions (`next` gives the resolution step: crumb "Move DSP-14 to › Done", placeholder "Pick a resolution", scope "Done asks how it ended", the resolutions in order, nothing preselected, `nothingSelected` "Choose a resolution." reused from `move-panel.ts`); group "Not from Code review" with the locked statuses (`locked` "not allowed from Code review", icon `lock`). `commit` calls `this.move(status, { resolution })`; `said` "Moved DSP-14 to Ready for QA." (", Fixed" with a resolution). Scope "Now Code review".
- Assign: label "Assign DSP-14 to…", value the face and name or "Unassigned" (the rail's word), present when `canUpdate()`. Step: group "People who can read Dispatch": "Unassigned" first when someone is assigned, then you with "(you)", then the others as `store.people()` lists them, the current assignee left out; filtered client-side; preselect you when you are not the assignee; `nothingSelected` "Pick a person."; scope "Now Piotr" or "Now unassigned"; `commit` calls `this.pick({ assigneeId })`; `said` "Assigned DSP-14 to you." or "DSP-14 is unassigned.".
- Add to a sprint: label "Add DSP-14 to a sprint…", value the sprint's name or "Backlog", present under the rail's `sprintEditable` rule (may update, sprints read, not resolved). Step: group "Sprints in Dispatch": "Backlog" first when the issue is in a sprint, then the open sprints except its own, the running one named with `SPRINT_ACTIVE`, sub "Sprint 8", and the sprint's days: `daysLeft` from `ui/atoms/sprint-meter.ts` as the row's `daysLeft` number (drawn with the sprint card's ICU, decision 3), or the meta "Last day" or "Begins on Mon 30 Nov" (`formatDay`), reusing the existing messages, by the sprint card's own rule; preselect nothing; `nothingSelected` "Pick a sprint."; scope "Now in Route stability" or "Now in the backlog"; `commit` calls `this.plan(n | null)`; `said` "Added DSP-14 to Route stability." or "Moved DSP-14 to the backlog.".
- Copy the line for your assistant: present when `canUpdate()` and the issue is not done. `open` copies `copyLine(key)` with the CDK `Clipboard` (injected by the page) and shows the board's done toast "Line for DSP-14 copied. Paste it to your assistant." (reused), or, when `copy` answers false, the new failure toast "The line could not be copied. Copy it from the issue's header.". Either way the menu's close is a plain close.
- Edit the description: present when the card's Edit is shown (`canUpdate()` and not editing); `keys: 'E'`; `open` calls `this.editDescription()`; the menu closes without restoring focus.
- Cases (permissions from "Verification"): a Viewer and an archived project have none of the five; no transitions, no Move; Move absent while the page's move panel is open; a done issue has no Copy; a resolved issue has no Add to a sprint; Copy with `Clipboard.copy` stubbed true shows the done toast, stubbed false the failure toast; a committed move to a status with no transitions out ends with focus on the heading; going from DSP-14 to DSP-15 on the same page instance updates the subject and the verbs.

**Task 7.4: the container's subject group.** The group "DSP-14 Arrival window…" (key in the mono face plus the title, truncated) holds the page's verbs; while `loading`, one "Loading DSP-14…" row on which Enter does nothing. Row 1 follows the fixed verb order; ⌘K ↵ ↵ on an issue with a forward move moves it. Spec cases: row 1 is Move when present, else Assign opened with nothing selected; a Viewer on DSP-14 gets no subject group, row 1 is Issues, and ⌘K ↵ opens Issues; Loading row inert; "assign ↵" from typing preselects you.

**Task 7.5: flows.** On a fresh issue with a forward status: ⌘K ↵ shows the Move step with the forward status selected, ↵ moves it forward and the pill and the history show it; move to a status with resolutions (the flow sets one up through the API), Enter with nothing selected says "Choose a resolution.", then a resolution moves it; on a done issue ⌘K ↵ ↵ changes nothing; ⌘K ↓ ↵ ↵ assigns yourself, typing a name assigns someone else, and with you already the assignee ⌘K ↓ ↵ ↵ changes nothing and says no success sentence; add the issue to a sprint active today (created through the API) and take it back to the backlog; ⌘K x ↵ stays on the issue; a 409 on a move (the issue changed through the API first) shows the page's conflict banner; axe on the Move step in both themes.

**i18n:** new: the five verb labels with `${key}:key:`, their synonym lists, the step placeholders "Pick a status", "Pick a resolution", "Find a person", "Pick a sprint", the group labels, "Back a step", "Asks for a resolution", "not allowed from ${status}:status:", the scope notes, "(you)", "(E on this page)", the success sentences, "The line could not be copied. Copy it from the issue's header.". Reused: "Choose a resolution.", "Unassigned", "Backlog", `SPRINT_ACTIVE`, "Last day", "Begins on ${day}:day:", the "working days left" ICU, the board's copy toast.

**Part 7 done when:** specs and flows pass; the reviewer drives each verb in the browser, checks that no backward status is preselected, that Assign as row 1 selects nothing, and that a no-op Assign says nothing.

## Part 8: the backlog's sprint verbs

Goal: Plan a sprint (or Plan next sprint) and End the sprint from the menu on the backlog.

**Task 8.1: the sprint dialog holds the menu's Enter.** Spec first in `issues/sprint-dialog.spec.ts`. `SprintDialogData` gains `fromMenu?: true`; given it, the dialog calls `holdMenuEnter` (task 4.1) on its host, which covers its one Enter path, the form's native submit into `send`. The dialog has no Mod+Enter and gets none (decision 4). `BacklogPage.planSprint(how?: { fromMenu?: true }): Promise<void>` passes it through `openDialog` to `openSprintDialog`. Cases: from the menu, the first Enter in Name plans nothing, and neither does a second one or one with `repeat`; typing a letter, then Enter, plans; a pointer press, then Enter, plans; the Plan button plans at once; opened by the page's own button, Enter plans as today.

**Task 8.2: `endNow`.** Spec first in `issues/backlog-page.spec.ts`. Today the store call runs inside `ConfirmDialog`'s `run` (the confirm stays busy until the answer), and the toasts, the focus to `#wl-sprints-pane` and the `ended()` sentence follow. Split it so the confirm keeps that order:
```ts
/** Ends the sprint now: the store call, then the page's toasts, focus on the sprints' heading and the ended() sentence; answers whether it ended. */
endNow(sprint: Sprint): Promise<boolean>;
```
built from two private steps, `sendEnd(sprint): Promise<SprintOutcome>` and `afterEnd(outcome): boolean`; `endSprint` keeps its confirm with `run: () => sendEnd(sprint)` and then calls `afterEnd`; `endNow` is `afterEnd(await sendEnd(sprint))`. The existing backlog specs pass unchanged. Cases: `endNow` answers true on ok and false on each refusal, with the same toasts.

**Task 8.3: the backlog registers its verbs.** `issues/backlog-page.ts` extends the commands of part 4: Plan a sprint or Plan next sprint, with the words of the button the page shows and present exactly when it shows one (`mayPlan()` and fewer than the cap of open sprints), `open: () => this.planSprint({ fromMenu: true })`; End the sprint, typed only by its phrases, present when `mayPlan()` and a sprint is active, label "End Route stability now…", its days as in task 7.3, its step a confirm: crumb "End Route stability now?", placeholder "Confirm", scope "Route stability ends on Fri 27 Nov", note the page's confirm body (reused), options Keep it running (`back`, preselected) and End Route stability now (`commit: () => this.endNow(sprint)`, `waits`). After the answer the menu closes without restoring focus; the page has put focus on the sprints' heading.
- The container closes the waiting menu synchronously when `commit` settles, before the render in which `refocusAfterRender` moves focus to `#wl-sprints-pane`; a spec pins that focus ends on the heading.

**i18n:** new: "End ${name}:name: now…", "Keep it running", "End ${name}:name: now", "${name}:name: ends on ${day}:day:", the End the sprint phrases. Reused: "Plan a sprint", "Plan next sprint", "End ${name}:name: now?", the confirm bodies, "Ending the sprint…", `ended()`'s sentences and the toasts.

**Task 8.4: flows.** On the backlog, ⌘K plan, settle, ↵, wait for the sprint dialog, ↵ plans nothing, then the Plan button plans; "end sprint", settle, ↵ shows the confirm with Keep it running selected, ↵ keeps it running; "end sprint ↵ ↓ ↵" ends it, with the page's sentence and focus on the sprints' heading; axe on the confirm in both themes.

**Part 8 done when:** specs and flows pass; the backlog flow (`e2e/flows/backlog.spec.ts`) passes unchanged; the reviewer checks "route ↵ ↵" and "end ↵ ↵" never end the sprint.

## Part 9: the whole journey, docs and budgets

Goal: the design's "Verification" complete, and the documents brought up to date.

**Task 9.1: the rest of the flow.** In `e2e/flows/command-menu.spec.ts`: the whole journey from the keyboard only, with Tab reaching Back and Close; at 390 × 844 with touch, the open state, a step and a typed list, no horizontal scroll, Close always visible; at 390 × 500 (an on-screen keyboard's viewport) Close and some veil stay visible; reduced motion: no running animation longer than 1 ms (with `moving` from `e2e/motion.ts`); axe in light and dark on the open state, a step, the no-match and missing-key messages and 390.

**Task 9.2: docs.** `docs/design/design-system.md`: section 5 gains the command menu (the container, the launcher, the field) next to the panel entry of part 2; section 8 names the styleguide section; 6.4 already lists `commands`. `README.md`: ⌘K / Ctrl+K and what the menu does, one paragraph.

**Task 9.3: budgets.** Build, record in the report the initial bundle (against about 383.7 kB before part 3), the menu chunk's size, and the component style sizes of the panel, the container and the sidebar.

**i18n:** no new messages; the reviewer greps the new files for user-facing strings outside `$localize` and `i18n`.

**Part 9 done when:** `pnpm run ci` is green and the review checklist below has been run in full by the reviewer.

## Review checklist

For the independent reviewer of each part (the items that apply to that part) and in full after part 9. **Fast key paths that must be safe** (type them fast, with key repeat on, in the browser; for each "changes nothing", also do it slowly and look at the step or dialog the first Enter opened, so a path that does nothing at all is not mistaken for a safe one):
- On DSP-14 (open, forward move allowed): ⌘K ↵ ↵ moves it forward. On a done issue: ⌘K ↵ ↵ changes nothing. On an issue with only backward moves: ⌘K ↵ ↵ changes nothing and says "Pick a status.".
- On an issue whose status has no transitions (so there is no Move row and Assign is row 1): ⌘K ↵ ↵ assigns nobody, because Assign opens with nothing selected.
- ⌘K ↓ ↵ ↵ assigns you; done again it changes nothing and says nothing.
- Holding Enter after ⌘K on DSP-14 commits nothing.
- On the backlog: "end ↵ ↵", "finish ↵ ↵" and "route ↵ ↵" never end the sprint; "plan ↵ ↵" plans nothing.
- On the board: ⌘K ↵ ↵ and "zzqx ↵ ↵" leave New issue open and create nothing.
- On DSP-14, Members and Settings: "x ↵" stays on the page.
- "dep ↵", "log ↵" and "dark ↵" typed before the search answers do nothing; "bac ↵" opens the Backlog; "dpf ↵" opens Depot floor's same view; "dpf-11 ↵" opens DPF-11 before the lookup answers.
- "log out ↵ ↵" keeps you signed in.
- ⌘K inside the description editor's formatted text inserts a link; from its Markdown source text area it opens the menu and the draft stays.
- ⌘K with the project switcher open does nothing; Escape, then ⌘K, opens the menu.

**Accessibility:**
- The dialog's name, `aria-modal`, `aria-owns` with the announcer; the combobox attributes; `aria-activedescendant` absent when nothing is selected; one `aria-selected="true"` at most; locked options `aria-disabled` with their reason in hidden text; no text without a role inside the listbox; messages outside it and named by `aria-describedby`.
- With a screen reader (VoiceOver on macOS): opening says the name and the count; a step says its label, note and counts; Enter with nothing selected says the step's sentence; a commit says its success sentence once.
- Tab: Back, field, Close only; Tab never changes the results.
- Focus return by every close path; none after a jump; the opener after a cancelled jump (Settings General with unsaved changes, choosing to stay), after a Current row and after a same-path jump; the heading after a move that takes the status pill away.
- Forced colours (Chrome's emulation): the selected row's outline, the bar, locked rows.
- Reduced motion: nothing slides, the highlight jumps.
- axe clean in the flows with no rule switched off.

**Comparison with the prototypes:** open the app beside `docs/design/directions/d-beacon-signal/command-menu/c-actions/index.html` and `recommended/index.html` in Chrome, at 1440 and 390, in light and dark. Compare the card (620 wide, top 96, radius 16, shadow), the input row (56, caret only, flat breadcrumb, Back and Close ghosts), the rows (38, radius 9, glyphs, the 58 px key column, values at the end, chevrons, caps), group labels, the highlight (the switcher's look with the accent bar) and its motion, the step slide, the list hugging its rows, the footer, the messages, the 390 sheet with Close. Check every row of the design's empty-state table against the running app on each page it names. Differences from C must each be one the design lists (its "Approaches considered" and "Calls made while writing") or one of this plan's decisions.

**Bundle:** `node scripts/initial-bundle.mjs apps/web/dist/web/browser` passes with the four markers; the initial bundle is under 396 kB and its growth over 383.7 kB is under 2 kB; the menu is its own chunk; the build prints no budget warning; `sidebar.css` and every new component's styles are under 4 kB; no eager file imports `commands/`, `issues/`, `ProjectsStore`, `IssueStore` or `@angular/cdk/dialog` (read `shell/sidebar.ts` and `shell/command-launcher.ts` imports).

## Not in this plan

What the design lists under "Later", and its non-goals:
- Title search across all projects for the web (needs a web endpoint; only the MCP `search_issues` tool has it).
- Search results by relevance, and a `pg_trgm` index on `issue.title` if the menu's search is measured slow.
- A lighter lookup than `GET /issues/:key`.
- The count of open issues in the End the sprint confirm.
- Issues assigned to a person, per project through the list's `assignee` filter, and across projects with new API.
- Move, Assign or Add to a sprint of another issue from the board or the backlog ("Open for the owner" 1).
- A note on a move; comments and custom field values as actions.
- Settings sections (Types, Statuses, Workflow, Fields, Changes) as typed pages.
- Folding the sidebar from the menu.
- Typed prefixes (`#`, `>`, `@`), a preview pane, G-chords or any new single-key shortcut.
- An abort signal on `ApiClient.get`.
- Recent issues with their live status or assignee.
- Mod+Enter in the sprint dialog (built later, on 2026-11-26: Ctrl/⌘+Enter sends from any field, the Goal included, at once also when the menu opened it, and the action carries `aria-keyshortcuts`; no key cap is drawn on it).
- Every question under the design's "Open for the owner" (⌘K inside the editor, C's ringless highlight, the resolution default, the Move step's names, what "Current" marks, Sign out on Enter, a fixed card height, a bare number's reading): the first version builds the conservative choice the design names, and a change is a later part.

## As built (2026-11-25)

Where the menu as built departs from this plan or settled what it left open, taken from the part reports, the review fixes and the three integration reports (`.superpowers/sdd/command-menu/`). The plan above is not rewritten; where it and this section differ, this section says what is in the code.

### Delivery A: parts 1 to 3 (c8ea006, e0a3211, 710f377, e75e855, 080643c)

Built: the groundwork (`mayWork` in `session/`, the switcher's helpers in `shell/recent-projects.ts`, `shell/project-views.ts`, the `commands/` service, the five `--command-*` tokens, the 16 px project tile); the panel as a molecule with its rows in the atom `ui/atoms/command-row.ts` from the start (task 2.2's split: the panel's styles alone measured 3.73 kB), and the styleguide's "Command menu" section; the launcher, the sidebar field, its folded form and the narrow button, the container with the ranking and the root rows, and the bundle marker.

Changed after the reviews and the first browser runs:
- A veil click closes the menu only when the press began on the veil (the design's "a click or tap on the veil"), not on `pointerdown` as task 3.3 says; an Escape that ends an IME composition does nothing.
- The launcher checks again for an open overlay once the chunk has loaded, so a C typed right after the first Mod+K opens New issue and the menu does not open over it.
- The listbox has `tabindex="-1"`: Chrome made the scrolling list a Tab stop of its own.
- "Other projects" is labelled "Projects" when it holds the current project; a row's value words are clipped to 1 px on narrow and touch screens instead of `display: none`, so screen readers keep them; on narrow and touch screens the footer drops its key hints and keeps only the scope note, and it goes entirely only when a view has no scope note.
- The highlight is placed again when the fonts have loaded (it sat 1 px low under the mono group label).
- The input row's glyph and text line up with the rows' icon and label columns; a long value shrinks before the title does; the issue group label's gap is one space plus `--space-6`; the folded field's key cap is hidden by a rule in `sidebar.css` (the `@layer components` rule lost to the cap's host style).
- The no-match state says "Nothing matches “…”" in the message element.
- The panel uses `effect` and `afterNextRender` instead of `afterRenderEffect`, which had pulled 1.9 kB of `@angular/core` into main.
- The field's styles are `.wl-jump` in `shell/shell.css` (task 3.5's fallback), next to `.wl-nav-link`, from the start; `sidebar.css` holds only the folded cap's rule. No global rule for the pane was needed: the container's own styles place the card.

### Delivery B: parts 4 and 5 (efff85e, b9ec4c2, 41895ba, 04d624d, 0022ce6)

Built: New issue from every project page (the page's own dialog on Issues, Backlog and Board; the menu's own New issue through Issues elsewhere, carried by `newIssueRequest`), the dialog's hold on the menu's Enter (`issues/menu-enter.ts`), issues by key, by title and from Recent, New issue “…” on a miss. Part 5 searches titles in every readable project with one request (`GET /issues?text=`), as the bullet under Part 5 records; "Keys in any project" is gone and "Not in this plan" item 1 no longer holds.

Changed after the reviews and the first browser runs:
- While a search is pending only an issue row of the current project or a recent one may be selected, never another project's server row; recent rows of another project show its tile and name.
- Escape empties the field at once, not at the next render, so a key typed right after it starts new text.
- The miss's message shows with its New issue “…” row; the missing key is a title and a quiet line ("No DSP-999" over "It does not exist, or you cannot see it."), said whole.
- The card keeps its height through a miss while typing on (the kept minimum covers the message too), and "Searching every project…" lies over the held list instead of adding to it.
- New issue opened from a miss keeps the guard on typed words: Escape asks "Discard this issue?".
- Mod+Enter in the menu does nothing; the dialog's hold also stops a repeated Mod+Enter held since the menu, while a fresh Mod+Enter in the dialog still creates at once.

### Delivery C: parts 6 to 8 (46e568d, edb54e3, 12d5675, 7ad3024, ba21607)

Built: the step machinery with Back, the breadcrumb and Sign out by a confirm; the issue page's Move (with the resolution step), Assign, Add to a sprint, Copy the line and Edit the description; the backlog's Plan a sprint (or Plan next sprint) and End the sprint.

Changed after the reviews and the first browser runs:
- In a confirm (End the sprint, Sign out) typed text never selects the committing option: the way back stays selected while it matches, otherwise nothing is, and Enter says the step's sentence. Other steps keep their own preselected choice while it still matches the text, and otherwise select the first match ("ja" selects Jan S.).
- An Enter with nothing selected right after entering a step is said together with the step's entry sentence, not overwritten by it; a waiting option says its busy words ("Ending the sprint…") after the busy delay.
- The field takes a new level's text at once on Enter and on Escape, so "move", Enter, "closed" filters for "closed", not "moveclosed".
- Back is centred on the rows' icon column and the breadcrumb starts on the label column, so nothing shifts sideways between levels.
- In a step the field keeps the room of its placeholder, and under 640 px only the last crumb is shown, so a long key never clips "Pick a sprint" through a letter.
- A sprint's sub "Sprint n" shows only when the sprint has a name of its own; Add to a sprint is offered only when its step has a choice.

### Delivery D: part 9

- `e2e/flows/command-menu.spec.ts` gained the rest of task 9.1: a typed list and the Move step at 390 × 844 with touch (Close visible, no sideways scroll, axe, Tab over the field, Close and Back, Enter on Close closes and moves nothing), the whole journey from the keyboard only at 1440, once the page's New issue and the project list are there (arrows wrap, Tab at the root changes nothing, a typed key opens its issue, Tab reaches Back in a step and Enter on it goes back, Escape gives focus back to the heading), 390 × 500 (Close in sight and at least 100 px of veil under the card, empty and typed), and reduced motion (one sample right after the open, an arrow, entering and leaving a step and the close). The other states the task names were already scanned by axe (open at 1440 and 390, the Sign out and End the sprint confirms, the Move step, the New issue dialog opened from the menu, the miss, the missing key). Written and typechecked; not run in this delivery.
- `docs/design/design-system.md` (5.2, 5.4.1, 8) and `README.md` describe the menu as built. The i18n grep of the menu's files found no user-facing string outside `$localize` and `i18n`.

### Budgets (task 9.3, measured 2026-11-25 on this branch, a production build)

- Initial total 391.10 kB (main 345.32 kB, styles 45.28 kB), 4.9 kB under the 396 kB warning. Before part 3 it was 383.79 kB. Of the 7.31 kB, about 4.7 kB is the menu (388.47 kB after delivery B, nothing added to main by delivery C) and about 2.6 kB came with main's own commits since (the organisation settings, the labels popover). The plan's "under 2 kB in total" is not met and cannot be while the field, its key cap and the key listener are eager: core APIs used only by a lazy chunk stay in main (about 1.9 kB), and the key cap atom, the launcher, `shortcut.ts`, the sidebar's two buttons and `.wl-jump` came to about 4.6 kB at the end of delivery A.
- The `command-menu` chunk: 52.91 kB (15.58 kB transferred).
- Component styles, as the build's own budget check counts them: the panel 3.75 kB, its rows (`command-row.ts`) 1.94 kB, the container 402 bytes, `sidebar.css` 2.26 kB; all under the 4 kB error.

### Open for the owner

The design's "Open for the owner" and the questions the three integrations left, each with the call that is built. A change to any of them is a later part.

1. Move, Assign and Add to a sprint of another issue from the board or the backlog. Built: not offered; the verbs act only on the issue on screen.
2. Mod+K inside the description editor. Built: it inserts a link there, and the menu never opens over the New issue dialog or any other overlay.
3. The highlight. Built: the project switcher's look (a `--hover` fill with a hairline ring) plus the accent bar, not C's ringless fill.
4. The resolution step's default. Built: nothing preselected, as the move panel's "Choose a resolution."; the resolution rows draw a plain check, not the target status's glyph.
5. The Move step's names. Built: each target named by its status, the transition's name as a quiet sub when it differs.
6. What "Current" marks. Built: the page you are on; on an issue page Issues is not marked, so Enter on it opens the list.
7. Sign out and the theme from a typed word. Built: Sign out through a confirm with Stay signed in preselected; the theme rows act on Enter; neither is selected while a title search is pending.
8. Card height. Built: the list hugs its rows (about 364 px on a board with one other project and no recent issues, never padded to 420 px), never shrinks while a search is pending, and keeps its earlier height with only "Searching every project…" in it until the answer.
9. A bare number. Built: read as a key of the current project and preselected, with titles searched too from two digits; a fast "2026 ↵" can open a missing issue page.
10. The card's centre from 900 px. Built: the window's centre offset by half the sidebar, as the design's formula and the recommended prototype have it, which is 4 px right of the sheet's true centre; moving it is one line.
11. The initial bundle's baseline. Built: 391.10 kB, over the plan's "under 2 kB" growth (Budgets above); the owner decides whether this is the new baseline.
12. Another project's issue at 390 px. Built: its tile and name take up to half the row, so a matched word can sit in the title's ellipsis; dropping the name there, as the value words drop, is one rule.
13. Late rows. Built: they land below the rows already shown, so the current project's issues come first only among rows that land together (the design's rule that rows never move under a fast Enter).
14. A missing key. Built: no New issue row for it (the recommended prototype drew one).
15. The search's reach. Built: on an archived project's pages its own titles are not found (the search leaves archived projects out), and the scope note there still says the project's issues come first; the cross-project search answers at most 20 rows, and "All matches in Dispatch" leads to the rest.
16. Escape in New issue opened from a miss. Built: the typed words count as typed, so it asks "Discard this issue?".
17. Text in a confirm. Built: typing never selects the committing option; only an arrow or a click does.
18. A deeper step under 640 px. Built: the breadcrumb names only the last step ("‹ Closed  Pick a resolution"); the field's label keeps the whole path for screen readers. The field keeps its placeholder's room in a step (0.8ch per character, which a translation with wide letters could still clip at 390).
19. Back's place. Built: centred on the rows' icon column, as the recommended prototype draws it.
20. A sprint's sub and an empty sprint step. Built: "Sprint n" is dropped when it equals the name, and Add to a sprint is hidden when its step would offer nothing.
21. A confirm's note. Built: in the message element's semibold style, as the styleguide's End sample; the prototype drew it as a quiet caption.
22. Add to a sprint's icon. Built: the app's sprint icon, not the prototype's calendar.
23. After a failed End from the menu. Built: the menu closes and the Sprints heading shows its focus ring, by the page's existing rule for focus placed from the keyboard.
24. The failed lookup's row. Built: "Open DSP-6" when the lookup fails on the network; it is rarely seen, because the title search answers key prefixes too and the found issue's row stands in for it.
25. A missing key's answer before the search's. Built: when the 404 lands first, its message shows above a list still held at its minimum, so the card grows by the message for that moment.
