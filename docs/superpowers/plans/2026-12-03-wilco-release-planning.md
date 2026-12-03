# wilco release planning: implementation plan (2026-12-03)

**Design.** `docs/superpowers/specs/2026-12-03-wilco-release-planning-design.md`, cited by its headings.

**Reference.** The prototype at `/path/to/wilco/.superpowers/prototypes/releases-plan/`. Serve it with `python3 -m http.server 4410 --bind 127.0.0.1 -d …/prototypes` and open `/releases-plan/`, in light and dark, at 1440 and 390. Its Releases page width is not the reference; the design's "The Releases page" is.

**Branches and landing.**

- Delivery 1 (the API) is built on `feat/release-planning` from `main`. Delivery 2 (the web) is cut from delivery 1's branch, because the strict contracts change shape: after delivery 1 alone the web does not typecheck, and `e2e/flows/releases.spec.ts` fails.
- So `main` moves once, after delivery 2, through the `land` skill with the targeted checks `scripts/affected.mjs` picks. Each delivery gets one review and one fix pass.
- Migration `0029_release_planning`.

**Rules for every task.**

- Specs first, with the failing run kept.
- Invented data only: Dispatch DSP, Anna K., Jan S., Tom R., Maja W., and dispatch-team with dispatch-web.
- Every string goes through `$localize` or `i18n`.
- Tokens only. Light and dark, 390, 1440 and 1920. Reduced motion. Axe with no rule off.
- `apps/api/src/issues/write-path.spec.ts` is unchanged.
- Checks go through `scripts/heavy.py`, as `CLAUDE.md` says.

## Delivery 1: the API, contracts, migration and MCP

After it, every route and MCP tool of the design answers, and nothing in the web has changed yet.

1. **Contracts** (`packages/contracts/src/code.ts`, `code.spec.ts`).
   - Schemas: `planned`, the summaries, `how`, `group`, `unfinished`, suggestions and evidence, nullable `cutAt`, and the plan, patch, ship, issues and answer bodies.
   - `codeIssueEnvironmentsSchema` (planned state, the picker's releases, the suggestion), and `next` and `none` refused as names.
   - The new refusals, and `releaseRisk(target, counts, today)`.
   - The MCP inputs and outputs in `mcp.ts` and `mcp.spec.ts`: `listReleases*`, `getRelease*`, `createRelease*`, `updateRelease*`, `setRelease*`, `shipRelease*`, `setReleaseNotes*`, `answerReleaseSuggestion*`, and `searchIssuesInput.release`.
   - Spec: `releaseRisk`'s window (3 days before: none; 2 days before: in 2 days; on the day: today; a day after: none; nothing not started: none), and the bodies' refusals.
   - Then `pnpm --filter @wilco/contracts run build`.
2. **Migration** (`apps/api/src/db/migrations/0029_release_planning.ts`, its entry in `index.ts`, and `db.types.ts`), as the design's "The migration" says: columns, check, index, the two tables, the trigger, grants, and the next row per delivery project.
   - `test/grants.e2e-spec.ts` covers the new column grants, and that the app role cannot update `name` on a shipped release.
   - The trigger is covered there too:
     - a delete from a shipped release is refused;
     - an insert into a shipped release is refused unless `added = 'moved'`;
     - a move out of an open release is refused.
   - The migration's next row is tested on a database seeded before it runs, with three projects: one with an open 2.4 (gets 2.5), one with none (gets 1.0), and an ideas project (gets none).
3. **Every reader of `cut_at` and `shipped_at`** in `apps/api/src/code/` (grep both).
   - `list`, `releaseOf` (the previous release, `from`, `compareUrl`, the name rule's newest), the `toISOString()` calls, the `shipped_at is null` checks, and `environments.service.ts`'s "a release uses it".
   - `releases.spec.ts` covers `nextReleaseName` over planned and cut releases, and taken names being skipped.
4. **`apps/api/src/code/release-scope.ts`** (new): `factSet` (today's `doneSet` and `cutSet`, minus excluded issues), `scopeOf(release)` (stored rows plus the fact set for the next release), the groups, the counts, and the "how" fields.
   - Unit spec over a fake row set: plan wins, exclusion sticks, a reopened planned issue stays, and a reopened fact issue leaves.
5. **`apps/api/src/code/suggestions.ts`** (new):
   - `suggest(trx, projectId, issueIds)`, with the target, strong or weak from `code_issue_link`, and the evidence snapshot;
   - the keep rule (a branch or pull request link first seen after `answered_at` reopens);
   - `answer` and `undo`.
   - Called from `arrivals.ts` (on reaching `cutFrom`), from membership, and from Ship or Cut.
   - `grow` leaves out excluded issues.
   - Unit spec: strength, target with and without an open release, keep sticks for the same evidence, and a new pull request asks again.
6. **`releases.service.ts` and `releases.controller.ts`**:
   - list (reshaped), get (`next` alias), plan, patch (description, name, target, version);
   - `ship` by real name only, with the design's step order and `unfinished`;
   - membership in bulk (keys or epic, with the stayed list);
   - answering a suggestion, and Keep's Undo;
   - the locks, project then `cutFrom`;
   - history rows (`field_changed`, `release`, with `meta`) and the audit actions.
   - The next row ensured after Ship or Cut. The Details read (`issueEnvironments`) carries the planned releases and the issue's suggestion.
7. **Project creation** (`apps/api/src/projects/project.service.ts`) inserts the next row for a delivery project, in the same transaction.

   **Undo** (`apps/api/src/issues/undo.service.ts` with its spec): `field_key = 'release'` restores `meta.before` and the exclusion, reopens the suggestion of a Move, and refuses with `moved_meanwhile`. Ship or Cut changes are not undone. The trigger exemption (a `moved` row back to its `from_release_id`) is covered in `grants.e2e-spec.ts`.
8. **Audit** (`apps/api/src/audit/audit-log.service.ts` with its spec): the four new actions in `AuditDetails` and the details-keys map, `code_release_cut`'s `details.unfinished`, and `audit-log.e2e-spec.ts`.
9. **History words** (`apps/api/src/mcp/text.ts`): the `release` field in history lines, `get_issue`'s "Planned for release 2.6." and the suggestion line. Covered in `text.spec.ts`.
10. **MCP** (`apps/api/src/mcp/tools.ts`):
    - read tools `list_releases` and `get_release` for every token;
    - write tools `create_release`, `update_release`, `set_release`, `ship_release`, `set_release_notes` and `answer_release_suggestion` inside the `issues:write` block;
    - `search_issues`' `release` filter through `scopeOf`.
    - Specs: `tools.spec.ts` (the tool lists by scope), `text.spec.ts` (each answer's words, with no counts), `structured.spec.ts` (outputs parse).
11. **API e2e.**
    - `test/releases.e2e-spec.ts`, rewritten:
      - plan, rename and target;
      - set and take out (exclusion sticks), and planning again (exclusion gone);
      - the epic add with stayed;
      - Ship by Done with move, and with out (they join again);
      - Cut by environments with move;
      - `release_not_next`, `nothing_to_cut` and `release_open`;
      - a suggestion appearing from a signed push (`test/support/github.ts`): strong, and weak from a message only;
      - Move into an open release and after it shipped, Keep, and asking again on a new pull request;
      - Undo of a Move (back in P, suggestion pending), of a take-out (exclusion gone), and `moved_meanwhile`; Keep's Undo;
      - `ship` with `next` as the name gets 404; planning a release named `next` gets 422;
      - the history rows; `search_issues` with `next` and `none` against the page's scope; each MCP tool once.
    - `test/releases-leaks.e2e-spec.ts`, extended:
      - a Viewer cannot plan, ship or answer;
      - a token without the project gets unknown;
      - a read token is not offered the write tools;
      - a private project's issue cannot be set into another project's release;
      - a deleted issue is in no group, suggestion or answer;
      - evidence is not shown to a non-reader.
    - `test/releases-races.e2e-spec.ts` (new):
      - two Ships at once: one ships, the other gets `release_not_next` or `nothing_to_cut`;
      - set_release during Ship: the issue ends up shipped or moved, never in no release unseen;
      - an arrival during a plan: the suggestion is written either way;
      - two plans with the default name: two names;
      - two answers at once: one recorded.

Files owned: `packages/contracts/src/{code,mcp}.ts` and their specs, `apps/api/src/code/**`, `0029`, `index.ts`, `db.types.ts`, `project.service.ts` (the one insert), `audit-log.service.ts`, `mcp/{tools,text}.ts` and their specs, and the four e2e specs.

Merge bar:

- The plan is never moved by code.
- The trigger holds when the service is bypassed.
- The leak and race cases pass.
- No answer carries a count beyond its rows.

## Delivery 2: the web

After it: the Releases page (two panes from 900), the release page (Details in place, groups, suggestions, adder, epic menu, the dialog), the issue's picker and "From the code", the command row and the project command, and the history words.

1. **`ui/molecules/share-bar.ts`** (new), from `issues/issue-header.ts`'s share markup and `epic-share.ts`. The epic header uses it, unchanged in looks, and the existing epic specs pass. Spec: floored words, 0 % and 100 % only when true, the `role="img"` name.
2. **`code/code.store.ts` and `code/testing.ts`**: the reshaped reads, the plan, patch, ship, membership and answer writes, and fixtures for both modes. The fixtures are 2.5 next with a target, 2.6 and 2.7 later, DSP-247 with a strong suggestion, DSP-250 weak, and a kept one.
3. **`code/releases-page.{ts,html,css}`**:
   - two panes on the Backlog's grid (`minmax(0, 1fr)` and `var(--side-panel)`), stacked under `@media (width < 900px)`;
   - the Next card with the bar, the target, the risk word, and Ship or Cut (or "Cut 2.6 once 2.5 has shipped");
   - Later releases with "Plan a later release";
   - On dev with "in 2.5";
   - Every release with the state at the row's end from 640.
   - Spec covers each mode, and that a Viewer gets no buttons.
4. **`code/release-page.{ts,html,css}`** and `code/release-rows.css`:
   - Details name and target in place;
   - the header state and bar;
   - "From the code" entries;
   - the groups with how-words and the row menu (Move to, Take out);
   - the adder, the epic menu and its toast;
   - "Copy line for assistant";
   - every membership toast with Undo through the existing undo route, and Keep's Undo through the suggestion route.
   - Spec covers each.
5. **`code/ship-dialog.ts`** (new): `ConfirmDialog` with a `fieldset` of two radios (`ui/molecules/confirm-dialog.ts`, `radio.css`). It is used by both pages and by the project command. Spec: preselected Move, the new-release wording, the plain confirm without unfinished issues, focus on Cancel, and the stacked actions under 640.
6. **The issue** (`issues/details-rail.html` and its `.ts`): the Release `app-select` like Sprint, with None's hint, read-only in an open or shipped release, and the row for every delivery project. "From the code" goes under it with Move and Keep. Covered in `details-rail` and `issue-page` specs.
7. **The commands** (`issues/issue-commands.ts`): `add-to-release` with its "Pick a release" step, and the project command "Ship 2.5…" / "Cut 2.5…" wherever project commands are registered. Spec in `issue-page-commands.spec.ts`.
8. **History words**: `issues/board-words.ts`, `activity-list.ts`, `activity-fold.ts` and `session/for-you-words.ts` where it words fields, with their specs, for the field `release`.
9. **Styleguide** (`styleguide/code-parts.ts`, `e2e/styleguide/code/`): the next-release card, a later row, the suggestion entry (strong, weak, kept), the ship dialog (with and without unfinished issues), and the share bar (`styleguide/planning-parts.ts`, its category).
10. **Flows**:
    - `e2e/flows/releases.spec.ts` (rewritten):
      - by Done: plan a later release, set an issue through the picker, and Ship with Move to 2.6;
      - by environments: a signed push makes a suggestion, then Keep and Move with Undo, and Cut with "Take out".
      - Each at 390, with axe.
    - `e2e/flows/command-menu.spec.ts` gains "Add DSP-… to a release…".

Files owned: `apps/web/src/app/code/**`, `ui/molecules/share-bar.ts`, `issues/{issue-header,details-rail,issue-commands,board-words,activity-list,activity-fold}.*`, `session/for-you-words.ts`, `styleguide/{code,planning}-parts.ts`, `e2e/styleguide/code/`, and the two flows.

Merge bar:

- Matches the prototype's screens in both themes at 1440 and 390.
- At 1920 the Releases page fills the sheet with its two panes, with no empty band on the right, and the release page is centred like the issue page (the `ui-check` skill, all three widths).
- The two panes are also checked at a window of about 1000 px with the sidebar open, where the main pane is narrowest beside the 380 px pane. The Next card's button and the rows must not cut words there. If they do, the stacking point moves up only through the existing `split` breakpoint rule, never a third breakpoint.
- The two-pane Releases page is new, not in the approved prototype: it is shown to the owner before the merge.
- Orange only on Ship or Cut and the target's due dot.
- No counts.
- Nothing animates other than transform and opacity.
