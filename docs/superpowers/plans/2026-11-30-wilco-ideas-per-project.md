# wilco Ideas per project: implementation plan (2026-11-30)

**Design:** `docs/superpowers/specs/2026-11-30-wilco-ideas-per-project-design.md` (the owner's decisions of 2026-11-30: a project can have its own Ideas, reached beside Board; reading them means reading the project, inherited, never copied; the organisation's Ideas stays; Workspace › Ideas shows the places a person reads; an outsider meets "Project not found"; corrected the same day after a builder's check). Its sections are cited by name and its sentences, SQL and tables are copied from there, never rebuilt from memory. Where this plan and the design differ, the design wins; any difference a developer finds is reported, not decided. **Prototype:** `.superpowers/prototypes/views/` in the main checkout (`index.html`, `notes.md`, `research.md`; `http://127.0.0.1:4400/views/`).

**Branch and worktrees:** the design and this plan are on `docs/ideas-per-project`, in the worktree `wilco-labels`, cut from `main` at 2cda87d. Each delivery is built on its own branch cut from `main` after the merges it depends on, so each review sees one delivery's diff. Each then goes: its specs and flow run on its own test stack until green; one review against the merge bar written below; one fix pass; the flow once more; one full CI run (`WILCO_E2E_CHANNEL=chrome pnpm run ci`) alone on the machine; `main` moved by the controller. A finding outside the bar is a follow-up item, not a reason to hold the merge. No delivery is split during its review.

**Global constraints:** the conventions of `.superpowers/sdd/2026-11-21-wave-a-design-system-and-pages/constraints.md`, `implementer-protocol.md` and `reviewer-protocol.md` (Node through nvm, specs first with the failing run kept for the report, prettier on changed files, no commits by the developer, prose never hard-wrapped, invented data only: Dispatch DSP, Depot floor DPF, Anna K., Piotr, Jan S., Tom R., Maja W., Olek B., Ewa N.); every behaviour pinned by today's specs and flows stays unless a task lists the expectation it changes; tokens only, light and dark, 390 px, reduced motion, axe with no rule switched off; the initial bundle unchanged; `$localize` or `i18n` for every string, reusing sentences that exist.

**Commands.** API unit: `pnpm --filter @wilco/api test`; one e2e file: `pnpm --filter @wilco/api test:e2e -- test/ideas-leaks.e2e-spec.ts` (test DB on 127.0.0.1); types after the migration: `pnpm --filter @wilco/api db:types`. Web unit specs: `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null && pnpm --filter @wilco/web exec ng test --watch=false --include='src/app/ideas/**/*.spec.ts'`. Styleguide: `pnpm --filter @wilco/e2e exec playwright test --project styleguide`. One flow: `scripts/e2e.sh flows/ideas-per-project.spec.ts`. Bundle: `pnpm --filter @wilco/web run build` then `node scripts/initial-bundle.mjs apps/web/dist/web/browser`. Everything: `pnpm run ci`.

## Four deliveries

| Delivery | What the owner sees after it | Size |
|---|---|---|
| 0. The delivers leak | nothing new; a refusal about an idea he cannot open no longer names it, and says so in a sentence | about 80 lines |
| 1. The API | nothing new on screen; over MCP, `list_ideas` with `project` lists Dispatch's ideas, and the API serves a project's Ideas with inherited access | about 1,100 lines (about 450 code, 650 specs) |
| 2. The web and the seed | Dispatch › Ideas in the sidebar beside Board; Depot floor's started from its Settings with Undo; the same list, Briefing, idea page and preview there; "Project not found" for an outsider | about 950 lines (about 450 code and styles, 500 specs and flow) |
| 3. Workspace › Ideas as places (merges after 2) | as Anna, the organisation's and Dispatch's ideas as two places; as Olek, with one place, the list straight away; old `/ideas?…` links still land | about 550 lines (about 250 code, 300 specs and flow) |

About 2,700 lines in all. Between 1 and 2 a project's Ideas exists only through the API and MCP; between 2 and 3 Workspace › Ideas is still the organisation's list, and a project's Ideas is reached from its project. Both accepted: `main` is not released between deliveries.

## Order and overlap

- **0 now**, alone and first; it touches `issues/delivers.ts`, `ideas/delivered-by.ts` and `ideas-leaks.e2e-spec.ts`, none of which For you or views changes.
- **1 after 0, beside For you 1 to 4c and beside views A.** It changes no web file. Its files are not For you's (`access/still-active.ts`, `access/visible-projects.ts`, `tokens/token.service.ts`, `projects/`, `ideas/`, `fields/`, `mcp/`); For you 4a's mention rows gain the inheritance through `readersOf` without a change. Migration `0021_ideas_per_project`: For you takes 0017 to 0019, views 0020; whoever merges after a higher number renames its file and its registration in `migrations/index.ts` at rebase, nothing else. `grants.e2e-spec.ts` and `db.types.ts` are shared with both: the second to merge rebases and regenerates.
- **2 after 1 and after views delivery A** (both change `shell/project-views.ts` and `shell/project-nav.ts`). **Not beside views delivery B** (both change `ideas/ideas-page.ts`); it goes before B starts or after B merges. Whichever of 2 and views B lands second builds the views of a project's Ideas (design, "The web", the second bullet).
- **3 built beside 2 once 1 has merged; merged after 2.** Its rows and start lines open 2's route, task 3.3 grows 2's flow file, and its two places for Anna need 2's seed. They meet at `app.routes.ts`, `ideas/ideas.store.ts`, `issues/board-page.ts` and `issues/backlog-page.ts`: 3 rebases onto 2 and runs 2's flow with its own.
- **Files shared with For you:** `access-leaks.e2e-spec.ts` (task 1.3 here; For you 3.1 and 4c.2), `ideas/ideas.store.spec.ts` (task 2.3 here; For you 5.1). Additions only on both sides: the second to merge rebases and keeps both.
- **For you.** No delivery of its own here. If For you 2a or 5 merged before delivery 2, delivery 2 carries the place name in For you's row and the keyed foot-line read (about 60 lines in `for-you/for-you-row.ts` and the Ideas store's read, task 2.6); otherwise For you 2a and 5 take them as the design's "For you" says. Its design and plan wordings ("the Ideas project") are corrected by whoever builds For you 5, not here.
- **The machine:** at most two builds at once; a full CI alone.

## Invariants every delivery keeps

A reviewer refuses a delivery that breaks any of these, whatever else it does.

1. **The matrix and the leak tables grow with the rule.** `ability-matrix.spec.ts`, `access-agreement.e2e-spec.ts` and the leak specs (`access-leaks`, `ideas-leaks`, `links-leaks`) gain a case for every place the rule lives (the bindings helper, the trigger, `readersOf`, the token limit) and for every new read or route (each keyed route, the start route, `GET /ideas/places`, `Me.ideasBoards`), in the delivery that adds it.
2. **Nothing unreadable answers differently from nothing.** A private project's Ideas, its key, its ideas and its name answer exactly as a missing one, in status, code, body and query shape; every 409 that names a project comes after the read check. The one known signal is the key oracle (design, open question 2), pinned in `ideas-leaks.e2e-spec.ts`.
3. **Inherited, never copied.** No `role_binding` row is ever written for a project's Ideas; its visibility and name are only ever written by the trigger.
4. **The organisation's Ideas unchanged** for everyone who uses it: the design's "What must not change", every address and route listed there included.
5. **Each builder runs its flow and the whole styleguide on its own test stack before it reports**, and reports both runs.
6. **Flows stamp what they make and wait for the sign-in's answer**: every project, idea and key a flow creates carries the run's stamp, so runs never meet another's data, and no step acts before the sign-in's response has arrived.
7. **No count anywhere**: not in the sidebar, the places, the Settings part, a sentence, MCP's text or an API answer.
8. **One look.** No box inside a box (no card around a place row, no pill in a pill), no heavy outline, focus in a writing field by the caret alone, orange only where something is about to happen, no coloured edge, band, gradient, glow or tinted card; motion by transform and opacity only; nothing snaps, flickers or drops focus to the body. Dispatch's Ideas is drawn by the built Ideas page, never a variant.

## Existing code to reuse (do not re-implement)

| Need | Reuse | Path |
|---|---|---|
| Who reads which project | `visibleProjectIds`, `readersOf`, `readableProject`, `lockVisibleProject` | `apps/api/src/access/visible-projects.ts`, `may-read.ts` |
| Bindings, snapshot and live | `bindingsOf`, `bindingRows`, `stillActive`, `lostRights` | `apps/api/src/people/membership.service.ts`, `access/still-active.ts` |
| The one board | `ideasBoardOf`, `lockBoardFor`, `IdeasService.board()`, `readBoard` | `apps/api/src/projects/ideas-board.ts`, `ideas/ideas.service.ts` |
| The template | `IDEA_FIELDS`, `ideasFields`, `freeFieldName`, `create`'s inline rows (extracted, not copied) | `apps/api/src/projects/templates/ideas.ts`, `project.service.ts` |
| Settings commands, archive | `config-command`, `archiving()` | `apps/api/src/projects/config-command.ts`, `project-settings.service.ts` |
| Fields on a board | `changeOnBoard`, `field_shared` | `apps/api/src/fields/custom-field.service.ts` |
| Delivers rules | `checkDelivers`, `countingIdeas`, `refusedWords` | `apps/api/src/issues/delivers.ts`, `apps/web/src/app/ideas/delivered-by.ts` |
| Leak walks | the JSON walk of hidden keys, names, titles, ids | `apps/api/test/ideas-leaks.e2e-spec.ts`, `links-leaks.e2e-spec.ts` |
| The Ideas page | `IdeasPage`, `IdeasStore`, Briefing, the adder, the preview pane | `apps/web/src/app/ideas/` |
| Project rows and menu | `projectViews`, `boardFree`, `command-rows.ts` | `shell/project-views.ts`, `shell/project-nav.ts`, `shell/command-rows.ts` |
| Settings › General | `general-section.ts` | `settings/` |
| A row of a list, page states | `appListRow`, `app-page-state` | `ui/molecules/list-row.ts`, `ui/molecules/page-state.ts` |
| Toasts with Undo | `ToastService.show(text, 'done', undefined, { label, run })` | `toasts/toast.service.ts` |
| Fixtures | `session/testing.ts`, `ideas/testing.ts`, `ideas/page-testing.ts`, `shell/testing.ts` | `apps/web/src/app/` |

## Delivery 0: the delivers leak

Goal: the design's leak 1. It leaks today when `IDEA` is private.

**Task 0.1.** Spec first: additions to `apps/api/test/ideas-leaks.e2e-spec.ts` (with `IDEA` private and Tom R. outside it, Tom's attach of DSP work that already delivers an idea answers 409 `delivers_another` with no `idea`, and the walk finds neither the idea's key nor its title; the same for 422 `epic_delivers`; a reader still gets `idea`) and `ideas/delivered-by.spec.ts` (`refusedWords` without `idea`: the two sentences). Then `issues/delivers.ts`: `checkDelivers(trx, workId, ideaId, access)`, the reader passed to `countingIdeas`, `idea` left out when not `visible`; its callers pass `access`. `ideas/delivered-by.ts`: "{key} already delivers an idea you cannot open." and "{key} is in an epic that delivers an idea you cannot open.".

**Merge bar.** CI green and the review finds none of: the hidden idea's key, title or id anywhere in the refusal; a refusal code changed; the rule no longer refusing; a reader losing `idea`; a sentence missing from i18n. Deferred: delivery 0 was built with no web file, so its two sentences and their spec are delivery 2's Task 2.8.

## Delivery 1: the API

Goal: "The data", "The access rule" with its five leaks closed (leak 1 is delivery 0's), "Keys", "Fields", "The API" without `GET /ideas/places` and `Me.ideasBoards`, "MCP". No web file changes.

**Task 1.1: the migration.** Spec first: `apps/api/test/ideas-schema.e2e-spec.ts` (the column, the check, a parent of kind ideas refused, both unique indexes, a second Ideas per project refused, the organisation's `IDEA` untouched) and `grants.e2e-spec.ts` (`update (parent_id)` refused to the app role). Then `0021_ideas_per_project.ts` and `migrations/index.ts` exactly as the design's "The data", the triggers included; `db.types.ts` regenerated.

**Task 1.2: the trigger and the children locked.** Spec first: additions to `project-settings.e2e-spec.ts` and `apps/api/test/access-races.e2e-spec.ts` (Dispatch made private, renamed, archived and unarchived: its Ideas follows in the same statement; a comment on `DSPI-1` begun before Dispatch goes private waits and is then refused). Then `projects/project-settings.service.ts`: the visibility, name and archive commands lock `select id from project where parent_id = $p for update` before their update (leak 2); `archiving()` cascades and unarchive brings back what it archived, bumping the child's `config_version`.

**Task 1.3: the bindings helper, `readersOf`, the token limit.** Spec first: `ability-matrix.spec.ts` and `access-agreement.e2e-spec.ts` (the design's matrix for Jan, Olek, Ewa and an Admin against the three visibilities, SQL and rule agreeing), `visible-projects.e2e-spec.ts` and `access-leaks.e2e-spec.ts` (Jan's binding removed: Dispatch's Ideas gone at the next read; `readersOf` on `DSPI` equal to Dispatch's), `token-auth.e2e-spec.ts` and `tokens.e2e-spec.ts` (a token limited to Dispatch reaches `DSPI`, one limited to Depot floor does not; naming `DSPI` at create is `projectIds: 'not_found'`). Then the left-join helper in `access/still-active.ts` used by `bindingRows` and `MembershipService.bindingsOf`; `readersOf`'s binding branch; `token.service.ts` `authenticate` (line 87) and `create`'s readable projects with `parent_id is null`; ability.ts' "change all four together" comment.

**Task 1.4: members and settings on a child.** Spec first: `project-members.e2e-spec.ts` (`GET /projects/DSPI/members` lists Dispatch's people; put and remove answer 409 `ideas_follow_project` to a reader and `project_not_found` to an outsider), `project-settings.e2e-spec.ts` (PATCH name or visibility on `DSPI` the same; unarchive while Dispatch is archived 409 `project_archived`). Then `project-members.service.ts` (`members(db, parent_id ?? id)`, the 409 after `lockVisibleProject` and the read check, the board members rule for the organisation's Ideas only) and the settings command (leak 3).

**Task 1.5: the resolver, the keyed routes and the one-board finders.** Spec first: `ideas.e2e-spec.ts` and `ideas-views.e2e-spec.ts` (each route under `/projects/:key/ideas` on `DSP`, `DSPI` and `IDEA`; `project_not_found` and `ideas_board_not_found`; every `/ideas…` route unchanged), `projects.e2e-spec.ts` (`POST /projects` with template `ideas` still refused beside `IDEA`, no longer refused because `DSPI` exists), `ideas-leaks.e2e-spec.ts` (each keyed route walked for Ewa with Dispatch private). Then `ideasBoardAt(db, access, key)` in `projects/ideas-board.ts`; `ideasBoardOf`, `lockBoardFor`, `board()`, `readBoard` and `create`'s pre-check with `parent_id is null`; the routes in `ideas.controller.ts`.

**Task 1.6: starting.** Spec first: `apps/api/test/ideas-per-project.e2e-spec.ts` (new: Admin only; `DSPI`, then `{K}I2` when `{K}I` is taken, cut to ten characters, `ideas_key_taken`; fields reused by role, no "Horizon (Ideas)"; Undo by archive and start again unarchives; a live one 200 unchanged; an archived parent 409; two starts at once give one board; audit `ideas_started` on the parent) and `ideas-template.e2e-spec.ts` (create's rows unchanged after the extraction). Also: after Undo, `GET /projects/DSP/ideas` answers 404 `ideas_board_not_found` as one never started (design call 10). Then the template rows out of `ProjectService.create` into one function both call; `POST /projects/:key/ideas` in `projects.controller.ts` with the parent `for share`, the race handling and the key candidates (the key oracle pinned in `ideas-leaks.e2e-spec.ts`, leak 5).

**Task 1.7: shared fields.** Spec first: `ideas-fields.e2e-spec.ts` (the organisation's Ideas renames Horizon and edits its options while `DSPI` uses it; `DSPI` gets `field_shared`; the organisation's Ideas still gets `field_shared` on a field a delivery project shows; no answer on the organisation's Ideas changes because `DSPI` exists). Then the exists in `custom-field.service.ts` (leak 4) and the API sentence.

**Task 1.8: MCP.** Spec first: `mcp-ideas.e2e-spec.ts` and `mcp/text.spec.ts` (`list_ideas` with `project` `DSP` and `DSPI`, without it the organisation's, an unreadable key the usual not-found; `list_projects` prints "Dispatch's ideas"; the wordings). Then `mcp/tools.ts` and `mcp/text.ts` (line 329) with the design's words.

**Merge bar.** CI green with the specs above, and the review finds none of:
- a `role_binding` row for a project's Ideas, or a child's visibility or name written by anything but the trigger;
- `projectRoleOf`, `defineAbilityFor`, `visibleProjectIds`, `narrowForToken` or a subject check changed;
- the snapshot and the live read of bindings differing on any case;
- an answer to an outsider that differs from a missing key in status, code, body or query shape, a 409 that names a project before the read check;
- a write on a project's Ideas committing after its parent went private or was archived;
- a change to any answer of the organisation's Ideas, `/ideas…`, `Me.ideasBoard` or `list_ideas` without `project`;
- template rows written in two places;
- a web file or a contract the web fixtures type changed;
- a count in any new answer.

## Delivery 2: the web and the seed

Goal: "The web" without Workspace › Ideas; `Me.ideasBoards`; "The demo seed".

**Task 2.1: `Me.ideasBoards`.** Spec first: `me.e2e-spec.ts` (every Ideas the caller reads, the organisation's first; absent for Ewa when Dispatch is private) and `session/testing.ts` gaining the field with a default. Then `packages/contracts/src/access.ts` and `access/session.controller.ts`.

**Task 2.2: the project's row.** Spec first: `shell/project-nav.spec.ts` and `shell/command-rows.spec.ts` (Ideas after Board, before Members, only with a live entry for the project; current on `/projects/DSP/ideas`; with views drawn below). Then `shell/project-views.ts`, `shell/project-nav.ts` (`boardFree` from `Me.ideasBoards`).

**Task 2.3: the page keyed.** Spec first: `ideas/ideas.store.spec.ts`, `ideas/ideas-page.spec.ts` (the keyed reads, the lead with the project's name, the crumbs "Dispatch › Ideas", `onBoard` from the entry; without Ideas the Admin's start and the reader's sentence) and `issues/board-page.spec.ts`, `backlog-page.spec.ts` (the child's redirects). Then `app.routes.ts` (`projects/:key/ideas`), `ideas/ideas.store.ts`, `ideas/ideas-page.ts`, the crumbs in `issues/issue-work.ts`, the `/projects/DSPI…` redirects, "Project not found" for an unreadable key through `app-page-state`.

**Task 2.4: Settings.** Spec first: `settings/general-section.spec.ts` (the Ideas part per role; on `DSPI` the follow sentence in place of visibility, no archive act; "Stages and fields" on Dispatch). Then `settings/general-section.ts` and `.html`; Start goes to the page with the caret in the adder and the toast with Undo; Undo archives and returns.

**Task 2.5: the views of a project's Ideas**, only if views B is on `main`; otherwise views B builds it. Spec first: the views specs for `GET /projects/DSP/views` returning its Ideas' views under `DSPI`'s id. Then the views service and `savedViews`' link to `/projects/DSP/ideas?view=`.

**Task 2.6: For you's place name and keyed read**, only if For you 2a or 5 is on `main` (Order and overlap). Spec first: `for-you/for-you-row.spec.ts` and `ideas/ideas.store.spec.ts`. Then the row's "in Dispatch's ideas" when more than one Ideas is read, and `forProject` with the open Ideas' key.

**Task 2.7: the seed and the flow.** `scripts/demo-seed.mjs` `seedIdeas` as the design says. New `e2e/flows/ideas-per-project.spec.ts`, at 1440 and 390 × 844 with touch, light and dark, on projects the flow makes and stamps itself (never the seeded ones, so a second run starts clean): Anna makes a stamped project and starts its Ideas from Settings, the caret in the adder, an idea in, Undo, start again; Jan, bound Member, opens its Ideas from the sidebar, the list, Briefing, the idea's page and the preview; Olek, bound Viewer, reads without the adder; the project made private, Ewa pastes its `/ideas` and `/issues/{K}I-1` and meets "Project not found" with nothing naming it; axe; no digit in the sidebar outside the stamped names and keys. Styleguide: the Settings part's sample and its checks in `e2e/styleguide/`.

**Task 2.8: handed over by the review of deliveries 0 and 1.** Delivery 0 was built without its web half (no web file in deliveries 0 and 1), so its merge bar's "a sentence missing from i18n" is deferred here: `ideas/delivered-by.ts` `refusedWords` gains "{key} already delivers an idea you cannot open." and "{key} is in an epic that delivers an idea you cannot open.", `$localize`-marked, for a `delivers_another` or `epic_delivers` without `idea` (today it falls to the toast "{key} was not attached. Try again."), with their case in `ideas/delivered-by.spec.ts`. And `connect/tokens.store.ts` reads `GET /projects` without a kind filter, so a project's Ideas (a second "Dispatch", `DSPI`) is offered in the token form and refused with 422 `projectIds: not_found`: the picker leaves out a project's own Ideas, with its spec. `GET /projects` does not say today which Ideas has a parent (its item has `kind`, no parent), so either the item gains the parent's key or the picker leaves out the keys `Me.ideasBoards` gives with a project.

**Merge bar.** CI green, the flow and the styleguide run green on the builder's stack, the initial bundle unchanged, and the review finds none of:
- a page or part that differs between Dispatch's Ideas and the organisation's but the name, the lead and the crumbs;
- an outsider's page that names the project, or an address rewritten;
- the row, the part or the toast as a card, a pill, a ring, a tinted box or in orange;
- anything moving by height or layout, a flicker on load, focus on the body after Start or Undo;
- a count anywhere;
- a sentence outside i18n;
- a change to the organisation's Ideas or its addresses.

## Delivery 3: Workspace › Ideas as places

Goal: "The API"'s `GET /ideas/places` and "The web"'s Workspace › Ideas.

**Task 3.1: the places read.** Spec first: `ideas.e2e-spec.ts` (order, `readers`, `latest`, `startable` without archived and without projects that have Ideas; declared before `/ideas/:key`) and `ideas-leaks.e2e-spec.ts` (a private project's place absent for Ewa, no trace in the walk). Then `IdeasService.places` and the route; the contract in `packages/contracts`.

**Task 3.2: the page and the addresses.** Spec first: `ideas/ideas-page.spec.ts` or a new `ideas/ideas-places.spec.ts` (one place goes straight in, two or more draw the rows with their three sentences, the start lines at the foot, today's empty state with none) and `issues/board-page.spec.ts`, `backlog-page.spec.ts`, `shell/sidebar.spec.ts` (`/projects/IDEA/board` and `/backlog` to `/projects/IDEA/ideas`; `/ideas` with any query to `/projects/IDEA/ideas` with the query as it is; the Workspace row current on the organisation's Ideas, not on a project's). Then the places page in the Ideas chunk with `appListRow`, the route and the redirects.

**Task 3.3: the flow.** Additions to `e2e/flows/ideas-per-project.spec.ts`, on stamped projects: as Anna, the organisation's and a stamped project's places, each opens; as a stamped person who reads only the organisation's Ideas, the list straight away; a pasted `/ideas?stage=…&tab=brief` lands on the organisation's list with its filters and Briefing; a start line on a new stamped project starts and its place appears; axe; no digit on the page outside the stamped names.

**Merge bar.** CI green, the flow and the styleguide green on the builder's stack, and the review finds none of: a place a person cannot read, or its name; a count; a card or a box in a box around a row; an old address or query that no longer lands where it did; the Workspace row current on a project's Ideas; a sentence outside i18n.
