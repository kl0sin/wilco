# wilco: For you, telling a person what needs them

Status: on 2026-11-30 the owner saw the working prototype in `.superpowers/prototypes/notifications/` (`index.html`, `notes.md`; the research behind it is `research.md`) and chose its take 1, "For you, and on the work", with the rules for reading and carrying over that it showed. He left one question open (which mentions wait until the person acts) and said the sentence on the work is built last. This document turns those decisions into a build. Where neither he nor the controller decides, the default is built and listed under "Calls made while writing", and, where the other answer would change what gets built, under "Open questions". The code was read on 2026-11-30 on `docs/for-you`, made from `main` (boards, backlog, epics, links, comments, Ideas, the issue preview with its docked pane and the board's modal); every path below is as it stands there, under `apps/web/src/app/` for the web unless it starts elsewhere. `.superpowers/` exists only in the main checkout, so its paths are given from there. The prototype was driven in Chrome as each person its bar offers (Anna K. with a lot after a day away, the next morning, Tom R. with nothing new, Olek B. who reads the Ideas board only) for the sentences and behaviour quoted here. Where the prototype's notes and the research disagree with the code, the code wins and the difference is said where it matters (the event index by project and time exists). The same day a builder checked this design against the code before the plan; its errors of fact are corrected in place, its answers stand where they belong, the points it left to settle are settled and listed as calls 38 to 52, and the three points only the owner can decide are open questions 1, 3 and 4 (question 2 stays from the first writing). The plan is `docs/superpowers/plans/2026-11-30-wilco-for-you.md`.

## Intent and why

wilco has no notifications. A person learns that something needs them only by opening a board (the "changed since your last visit" marks), an issue's Activity or the Ideas list. On a Monday morning Anna K. has to visit three boards and the Ideas list to find that Jan S. moved an issue to Review and asked them to read it, that Piotr asked them a question in a comment, that an issue was given to them and that their idea went At risk; and they cannot find at all that Tom R. answered the comment they wrote on Depot floor, because nothing marks a comment.

For you is one place that says, in words, what needs the person and what moved on what they follow, with the issue open beside it so they can answer, send it on or stop following without leaving. It is not an inbox to tidy: opening an issue anywhere is reading it, what a person follows is there for one look, only what still needs them carries over, and there is nothing to mark done and no number anywhere. Last, the same sentence appears on the work itself, at the foot of a board card and on issue and idea rows, so a board answers "what here needs me" without a visit to the page.

## Who uses it

- **Developers** (Piotr, Jan S., Tom R.): what was given to them, who asked them something in a comment, a blocker of their issue closed, an answer to their comment.
- **The product owner** (Anna K.): asked for reviews, mentioned across two projects and the Ideas board, the owner of ideas whose health and delivery they must hear about, and the person whose assistant works with their token over MCP.
- **The business side** (Olek B., Maja W.): reads the Ideas board only; hears about the ideas they own or raised, their health and their delivery, and nothing of a project they cannot read.
- **Assistants over MCP**: may read "what needs me" for their person, never mark anything read.
- **Builders of this design**: the sections from "The design" on are written for them.

## Goals

1. A For you row in the sidebar, under "Search or jump to", that carries the changed mark (never a number) when something reached the person since their last look.
2. Its page, one row per issue, each saying in words why it is there, in two parts: Needs you, and On what you follow; asks first, then newest; the order fixed for the visit.
3. J and K walk the rows with the issue in the docked preview pane beside, where the person answers (R), sends the issue on (the page's own Send to), stops following (F) or says there is nothing to answer (X); an act turns the row quiet in place, it never jumps or leaves during the visit.
4. Opening an issue anywhere (its page, the pane, the board's modal, a walk) is reading it.
5. Following: who follows by default, visible on the issue ("You follow it: you were mentioned."), changed by hand with Follow and Stop following.
6. Mentions: @ in the description and comment editor offers the people who can read the issue; stored in the reserved link form; drawn with the person's current name; a mention reaches only a reader.
7. Last: the same sentence at the foot of board cards and on issue and idea rows, with N for the next one in the view.
8. Nothing of this past the visibility rules, ever: a private project, a hidden epic on an idea, a deleted issue, an archived project, access removed after the event.
9. The shell grows by one row, one mark and a tiny probe; the page is a lazy route.

## Non-goals

Email, chat, push or any message leaving the app. Quiet hours and per-person settings. Live updates (server-sent events): the read runs on load, on navigation and when the tab returns to view. Snooze, Done, Archive, "mark all read", a list of what was dealt with. A follow list on the issue showing who follows it. Following a whole project, board or epic. Mentions of teams or groups, `@here`, mentions of customers (phase 4). Bare `@Name` or bare keys turned into the reserved form on save (the product design's "turning @handles into this form" is not built here; names are not unique). Issue references in the reserved form `[DSP-221](issue:<uuid>)`. Notifications about link events, attachments, rank, comment edits that add no mention, or another person's custom user field.

## Anti-goals

- A count, total or number anywhere: on the sidebar row, the mark, the page's headings, the parts, a toast ("3 new"), a title in the browser tab, a heading such as "Latest 50".
- A bell, a drop-down of notifications, a red dot, a badge.
- An inbox to keep: a Done button, "mark all read", a cleared list, a reason to tidy.
- A row that jumps, moves or leaves while the person is on the page; a list re-sorted under the person's hand.
- A box inside a box: no card around a row, no pill around a mention, no ringed key cap inside a ringed button; no coloured side edge, band, tinted row, glow or gradient on what needs the person; orange only on the mark (something new arrived) and on the caret.
- A sentence that explains the page's rules on the page ("Items you follow stay for one visit").
- A second issue drawn by hand in For you: the pane is the issue preview's own frame.
- A mention that tells someone about an issue they cannot open, or names a project, key, person or time from a project the reader cannot read.

## The owner's decisions

These bind. In his words as relayed on 2026-11-30, with what each means here.

1. **The take** (2026-11-30): the owner approved take 1 and liked how it looks. Take 1 of the prototype, "For you, and on the work": a For you row in the sidebar that carries a mark, never a number, when something is new to the person; its page with one row per issue that says in words why it is there, in two parts (Needs you; On what you follow), walked with J and K with the issue in the docked preview pane, where the person answers, sends the issue on or stops following; and the same sentence at the foot of board cards and on issue and idea rows when it is about the person. Take 3 ("on the work alone") is not built.
2. **Reading and carrying over** (2026-11-30): "2 - ok". Opening an issue anywhere is reading it; what a person follows is there for one look; only what still needs them carries over; there is no Done button, no counts, nothing to tidy.
3. **Which mentions wait until the person acts: not decided.** The owner hesitated here, because someone may tag a person in a comment with a question. A rule that clears a mention when it is opened would lose that question. Open question 1.
4. **Build order** (2026-11-30): part 4 comes at the end. The sentence at the foot of cards and on rows is built last.
5. **Standing rules**: consistency between views is a hard rule; no box inside a box (a pill inside a pill counts); no heavy outlines; writing fields show focus with the caret alone; orange only for "something is about to happen here"; no totals or counts anywhere; no coloured side edge, band, gradient, glow or tinted card; motion only with transform and opacity, subtle, reduced motion respected; nothing snaps, jumps, flickers or loses focus to the body; nothing that looks like a prototype; invented data only; and the work must move faster: deliveries one build, one review and one fix can carry.

**The controller's call on question 3, not the owner's.** Built by default unless he says otherwise, and kept changeable in one place because mentions are a late delivery: (c) a mention in a **comment** waits until the person answers on that issue (a comment of theirs, or a change they make to it) or releases it with one quiet act on the row and in the pane, "Nothing to answer"; a mention anywhere else (in a description; in a comment that comes with an assignment to them) clears when opened. A comment mention that comes with a move to another status (the prototype's "review request") waits as any comment mention does. The prototype he saw already carries this rule as its default ("A mention in a comment waits" in its bar).

**Where the build differs from the prototype he saw**, said plainly so nothing surprises him:

- The prototype's "asked for your review" becomes "moved it to Review and mentioned you" (the status's own name): wilco has no Review kind of status, only names a project chooses, so "review" would be guessed from a word. On a card's foot: "Moved it to Review and mentioned you · Jan S. · Fri 11:30" (call 9; open question 2).
- Olek's row "Billing export is done; it delivers this idea" (work in a project he cannot read) is not built: work in a project the reader cannot read never reaches For you, and the idea's people hear only of delivering work they can read. The hidden share stays on the idea's page, where the Ideas design's transparency exception already lives (open question 3).
- Following stands on the issue's own header line ("You follow it: you were mentioned." and the Following toggle), on the page, in the pane and in the board's modal alike, where the prototype put the toggle in the pane's head and on the page's line; the frame's head stays as built (call 14).
- A comment written in the pane shows no toast, as on the issue page today; the prototype toasted "Commented on DSP-221. Piotr will find it under For you." The row's own line says "You commented at 09:41" (call 15).
- The mark on the For you row clears when the page is shown, not when the last row has been opened (call 11): the board's own rule, a visit is a look; what still needs him stays bold on the page.
- Rows are drawn with the lists' own parts (the status glyph, the key, the title, the face, the app's relative time), so the time reads as the board's card foot reads it.

## What the code has today

Read on `docs/for-you`. Each point decides something below.

**The event model.**

- `issue_event` (`apps/api/src/db/migrations/0003_projects_and_issues.ts`, lines 100 to 129; typed as `IssueEvent` in `apps/api/src/db/db.types.ts`): one row per changed field, one save sharing a `request_id`. Columns: `id` (bigint identity), `issue_id`, `project_id`, `occurred_at` and `recorded_at` (stamped by the database, `stamp_issue_event`, which overwrites `occurred_at` unless `source` is set; `check (source is null or via = 'import')` ties a backdated row to the importer), `actor_id` (null for system rows), `actor_kind` (`user`, `automation`, `system`), `via` (the column's check allows `web`, `api`, `mcp`, `email`, `form`, `automation`, `import`, but the code writes only `web`, `mcp`, `import` and the system's `automation`: `apps/api/src/access/caller.ts` has `export type Via = 'web' | 'mcp' | 'import'`, and tokens reach `/mcp` only, so every token act is `via = 'mcp'`), `credential_kind` (`session`, `token`), `credential_id`, `client_name` (an MCP client's own name, untrusted), `request_id`, `kind`, `field_key`, `old_value`, `new_value` (raw JSON: a person is a user id), `old_display`, `new_display` (frozen words for renamable things; empty for people), `visibility` (`internal`, `public`: phase 4's customer side), `meta`, `source`, `external_id`; `comment_id` (0012) and `link_id` (0013).
- Kinds written today: `created` (`apps/api/src/issues/issue.service.ts` line 326, with no field values: the assignee at creation is set on the issue row only), `field_changed` with `field_key` among `title`, `description`, `type`, `assignee` (line 533), `priority`, `labels`, `size`, `color`, custom field ids (a custom field of type `user` holds a person, line 1488), `sprint`, `parent`, `rank`; `transitioned` (`apps/api/src/issues/transition-step.ts`, with `status` and `resolution`); `commented`, `comment_edited`, `comment_deleted` (`apps/api/src/issues/comment.service.ts`, `post` from line 69 inserting the comment at 141 and its event at 160; `edit` at 212 and `remove` at 244 through `command`; `event` at 346); `link_added`, `link_removed` (`link.service.ts`); `deleted`, `restored`. Never written: the attachment kinds and `moved_project`.
- Insert-only: a trigger and the grants forbid update, delete and truncate (0003, lines 131 to 139). No read state can live on the event row.
- Indexes on `issue_event`: `issue_event_issue (issue_id, occurred_at, id)` (0003); **`issue_event_project (project_id, occurred_at desc) include (actor_id, issue_id)`** (0004; the research and the prototype's notes say this index is missing, which is wrong); partial `issue_event_comment (comment_id)` (0012) and `issue_event_link (link_id)` (0013). None by actor, by field and person, or across projects by time alone.
- An assistant's write is the token owner's write with `via = 'mcp'`, `credential_kind = 'token'` and `client_name` (product design section 8: there is no separate actor for assistants). By the data, Anna's assistant working on their issue is Anna.
- System rows (the sprint settle) use `systemColumns` (`apps/api/src/issues/history-rows.ts`): no person, `via = 'automation'`.
- Imported history (`apps/api/src/issues/issue-import.ts`, lines 214 to 236) writes real people as `actor_id` with their past times and `via = 'import'`; the board counts those rows (`apps/api/test/board-signals.e2e-spec.ts`, lines 19 to 32, backdates this way). Importing a project with recent history would, unless excluded, fill everyone's For you.
- `apps/api/src/db/migrations/index.ts` sorts the names and kysely's `Migrator` refuses migrations out of order (no `allowUnorderedMigrations`): a database that ran 0019 refuses a later 0018.

**Comments and status updates.**

- `issue_comment` (0012): `id` (uuidv7), `issue_id`, `project_id`, `author_id`, `body` (Markdown, at most 50,000), `version`, `edited_at`, `deleted_at`, `deleted_by`; `health` (0016: `on_track`, `at_risk`, `off_track`, set on an idea's status update). No created time: the `commented` event's `occurred_at` is the comment's time. A deleted comment keeps no text. Its only index besides the keys is `issue_comment_updates (issue_id)` for updates (0016); nothing by author.
- `CommentService` (`comment.service.ts`): `add` and `postUpdate` share `post` (line 69), one transaction that locks the project with `lockVisibleProject(…, 'key share')` and checks `mayRead`; the text goes to `issue_comment.body` and "never to an event, an audit entry, a log line or an error" (line 42). So For you reads a comment's words from `issue_comment` at read time, and shows nothing for a deleted one.
- An idea's health is the newest live update's; "went At risk" is derived from two updates.

**"Changed since my last visit" on the board.**

- Stored in `board_visit (user_id, project_id, seen_at)` (0010), "a person's own read marker, not history: no issue_event, no audit_log"; the app role may insert the three columns and update `seen_at` only.
- Read in `BoardService.readIn` (`apps/api/src/issues/board.service.ts`, from line 80): one repeatable-read, read-only transaction whose first statement takes `now()`, answered as `readAt`; `lastVisit` from `board_visit`; `cardSignals(…, since: query.since ?? lastVisit)`.
- The rule, `cardSignals` (`apps/api/src/issues/board-cards.ts`, lines 61 to 140): a card is `changed` when an event after `since` is not a `rank` row, not by the viewer (`actor_id is distinct from viewer`), not a comment kind and not a link event (comments design, open question 11; links design, open question 8).
- Stamped by `POST /projects/:key/board/visit { readAt }` (`board.controller.ts`; `BoardService.visit`, line 191): `least(now(), readAt)`, never moving back (`greatest`). The web stamps once the whole unfiltered board was shown (`issues/board.store.ts`, `stampOnceWhole`) and keeps the visit in memory per person and project for the life of the loaded app (`issues/board-visits.ts`), so coming back keeps the marks and a reload starts a new visit.
- `issues/board-since.ts` draws "Changed since your last visit, 4 hours ago." with "Next changed" and its J; `board-page.ts` takes J (`jPressed`, line 869; `nextChanged`, line 767). The mark is `ui/atoms/changed-mark.ts`: the dot with two waves in `--accent`, an image named "Changed since your last visit", `tone="quiet"` for controls; it is not imported by the shell today.
- MCP's `get_board` never reads or writes a visit.

**Assignee, reporter, an idea's owner.**

- `issue.assignee_id` (nullable), `issue.reporter_id` (not null). Assignment writes `field_changed`, `field_key = 'assignee'`, the user ids in `old_value` and `new_value`, no display. The assignee must be a reader of the project (`readersOf`, `issue.service.ts` line 1962).
- Indexes on `issue`: `issue_assignee_open (assignee_id, project_id) where resolved_at is null and deleted_at is null` (0004); none by reporter.
- An idea is an issue of a project of `kind = 'ideas'` (0016; since Ideas per project, the organisation's and a project's own); its owner is the assignee and "Raised by" the reporter. A delivery is an `issue_link` of kind `delivers` from the work to the idea (`apps/api/src/issues/delivers.ts`), indexed by `issue_link_delivers_to` and `_from`.

**The visibility rules, in their four places.** A notification must never get past any of them:

1. `apps/api/src/access/ability.ts`: the CASL `read` rule (Owners and Admins read everything; Members read `organisation` and `organisation_read` projects, `READ_BY_ALL`, line 103, and those they hold a binding in).
2. `apps/api/src/access/visible-projects.ts`: `visibleProjectIds`, its exact SQL twin (with a token's project limit, `credential.projectIds`); `readersOf`, the active internal people with a role who can read a set of projects ("serves the assignee check, a project's people and `find_users`"); `readableProject`, where a hidden project answers exactly as a missing one; `drifted`, the loud failure when the two disagree. `apps/api/src/access/may-read.ts` handles a project made private while a command waits.
3. `apps/api/src/issues/link-rows.ts`: `visibleLinkEvent` (line 30), a link event only when its other end is visible and not deleted; the board's `openBlockers` follow the same rule.
4. `apps/api/src/ideas/ideas-rows.ts`: `hiddenDelivery` (line 399), the transparency exception: of an idea's delivering work in projects the reader cannot see, only the titles of live epics and whether other work exists; no key, status, person or time.

Beside them: a deleted issue (`issue.deleted_at`) reads as missing (`deleted-read.spec.ts`); an archived project (`project.archived_at`) is still readable but left out of the project list unless asked (`project.service.ts` line 278) and refuses writes. The leak tests are `apps/api/test/access-leaks.e2e-spec.ts` (a table of routes answering a hidden project's key exactly as a missing one), `board-leaks.e2e-spec.ts`, `comments-leaks.e2e-spec.ts`, `configuration-leaks.e2e-spec.ts`, `ideas-leaks.e2e-spec.ts` (the guard of the transparency exception: it walks the JSON for keys, project names, statuses, ids and counts of hidden rows), `links-leaks.e2e-spec.ts` and `planning-leaks.e2e-spec.ts`.

**Mentions: the reserved form, and nothing else.**

- The product design (`docs/superpowers/specs/2026-11-19-wilco-design.md`, section 6, line 180) reserves `[@Name](mention:user/<uuid>)`; its "as built" note (line 182) lists mentions as not in the editor.
- The editor (`issues/description-editor.ts`, Tiptap 3.35.0 in its own chunk) is used for the description and, in the `comment` look, for the composer and a comment's edit (`issues/comment-form.ts` imports `DescriptionField`). Neither `@tiptap/suggestion` nor a mention extension is installed (`apps/web/package.json`).
- The link mark allows only `SAFE_HREF` (`issues/description-schema.ts`, line 16: web, mail, same-site; `isAllowedUri`, line 425); the save path opens any block holding a link outside it as a "Kept as Markdown" block (`issues/description-save.ts`, `unsafeLink` at 127, used at 850). A stored mention would therefore open today as a Kept-as-Markdown block.
- The renderer (`issues/markdown.ts`): `LINK_ADDRESS` (line 13) keeps web, mail and scheme-less addresses; any other link is drawn as its text (`link`, line 83). A stored mention reads today as the plain text "@Anna K.", the name frozen as written. `issues/markdown-view.ts` binds `[innerHTML]`, so Angular's sanitizer has the last word: only `class`, `role`, `aria-*` and `tabindex` survive (`markdown.ts` line 53), and a `data-*` attribute never reaches the page.
- The schema already holds one inline atom: `Image.configure({ inline: true })`, whose block placement the save path handles (`description-save.ts` line 74). The editor's Markdown comes through `@tiptap/markdown` on the editor's own `Marked` instance (`description-schema.ts` line 450), which takes a marked inline extension (`markdownTokenizer`).
- `canonical()` (`issues/description-drawing.ts`), used by `showsAsDrawn` (`description-save.ts` line 882), compares the editor's DOM with plain marked's HTML; a block whose two drawings differ opens as "Kept as Markdown".
- The fidelity test `issues/description-corpus.spec.ts` (106 documents: the 63 of `description-corpus.json` and the review's hostile ones) judges by bytes; none contains `mention:`.
- The API has no Markdown parser (`marked` is a web dependency only); the contracts have no mention type; comment and description bodies are plain strings. The importer writes an imported mention as the escaped text `@Name` (`apps/api/src/import/adf-markdown.ts`).
- Who may be mentioned has a precedent: `GET /projects/:key/people` (`project.service.ts`, `people`, line 302) answers `readersOf` the project; the issue store already reads it (`issues/issue.store.ts`, line 285). `GET /users` lists every internal member to every member, so a name is never a secret; the issue is.

**The shell.**

- `app.html`: `<app-sidebar />`, `<main><router-outlet /></main>`, `<app-toasts />`. No top bar.
- The sidebar (`shell/sidebar.html`, `sidebar.ts`, eager): the brand row, "Search or jump to" (the command menu, Mod K), the project switcher and the project's views in `@defer (on immediate)`, the "Workspace" nav (`organisationLinks`, `sidebar.ts` from line 54: Ideas, Projects, People, Organisation, Connect your assistant, each a `wl-nav-link` with an `app-icon` and a label, `aria-current` when current), the fold to icons and the account row. Under 900 px a slim top line with the menu and search buttons, the sidebar sliding over the page. A current row is a card with the orange tick at the sidebar's edge (`shell/shell.css`, `.wl-nav-link`). The sidebar imports `Mark` (the brand's square), not `ChangedMark`.
- The budget (`apps/web/angular.json`, lines 44 to 49): the initial bundle warns at 396 kB (error 420); the controller measures about 391.8 kB. `scripts/initial-bundle.mjs` fails the build when a marked lazy chunk lands in `main`, and says (lines 2 and 3) that eager code importing `@wilco/contracts` statically puts zod in `main` (+50 kB). Component styles are a hard limit at 4 kB (`anyComponentStyle`: `maximumWarning` and `maximumError` both 4kB).
- Routes (`app.routes.ts`): every page is a lazy `loadComponent`.

**The issue preview, the lists and the keys.**

- `commands/preview-gesture.ts`: one injectable every view provides; `?peek=<key>` on the view's route; `open` pushes, `walk` replaces, `toPage` replaces with `/issues/<key>`; `install(root, …)` takes a plain click, Alt-click or Space on any `a[data-peek]` inside the view's root; under 900 px links go to the page. `walkKey` answers J and K through `opensOnKey` (`commands/page-keys.ts`).
- `issues/issue-preview.ts` hosts `app-issue-work` (`issues/issue-work.ts`, the page's own container shared by the page, the pane and the modal; output `shown(Issue)` "when it is ready and after each change" (line 698), `changed(Issue)` after a save). Ideas pass through it too: `IdeaPageState` "is provided by each app-issue-work" (`ideas/idea-page-state.ts` line 7), so an idea's page, the Ideas pane and the board's modal all draw in `issue-work`. No link-hover preview exists (`commands/preview-ref.ts` is only the modal's ref). A view hosts the pane as `issues/issue-list-page.html` does at line 142: `@defer (when peek(); prefetch on idle) { <app-issue-preview [key]="peek()" [frame]="'pane'" [seed]="seed()" [walk]="walkable()" … /> }`. `issues/issue-row.ts`'s `rowSeed` gives the seeded header.
- The lists' row parts: `ui/molecules/list-row.ts` (`appListRow`, the stretched link and the open row's fill), `ui/molecules/list.css`, `issues/issue-row.ts` (status glyph, type, key, title cell, epic tag), `ui/atoms/face`, the `relativeTime` pipe the card foot uses (`issues/board-card.html`, the `.last` line: `<b>{{ who }}</b> {{ words }}, <time>`).
- Single-letter keys taken today through `opensOnKey`: C (new issue; Ideas' adder), E (description), L (link), A (an idea's Attach), J and K (walking, and the board's "Next changed"); Ideas' rows take the arrows and U on their own, outside `opensOnKey` (`ideas/idea-row.ts` line 697). A search for handlers of F, R, X and N finds none: they are free.
- The command menu: `commands/command-registry.ts` (`VerbId`, line 15: move, assign, sprint, parent, colour, copy, edit, comment, post-update, link, delete, new-issue, new-idea, plan-sprint, end-sprint), rows in `shell/command-rows.ts`, the menu a lazy chunk.
- Toasts (`toasts/toast.service.ts`): one at a time, `show(text, tone, link?, action?)`, an action such as Undo; every completed navigation clears it.

**MCP and realtime.**

- MCP tools (`apps/api/src/mcp/tools.ts`): `list_projects`, `get_project_schema`, `search_issues`, `get_issue`, `get_issue_history`, `create_issue`, `update_issue`, `transition_issue` (line 578), `start_issue` (line 601: it assigns the issue to the caller, an `assignee` `field_changed` with the caller as actor, and from a to-do status moves it to the first in-progress status), `set_parent`, `move_issues_to_sprint`, `link_issues`, `unlink_issues`, `get_board`, `find_users`, `list_comments`, `get_comment`, `add_comment`, `edit_comment`, `delete_comment`, `post_status_update`, `list_ideas`; and the resource `issue_brief` (line 485, a resource, not a tool); text output in `apps/api/src/mcp/text.ts`. An assistant can write a mention once the form is accepted.
- No realtime: no event stream, socket or polling anywhere; `pg-boss` is not installed. The board reads again when the tab returns to view (`board-page.ts`, `visibilitychange`).

## Approaches considered

**Where a person is told** (the research's patterns, `research.md` part one; the prototype built three takes, one of them dropped after its review).

A. **A bell with a count, opening a drop-down.** Reachable from every page without leaving it. It trades the count for anxiety (people clear items to make the number go away), its list is a small scrolled panel that cannot hold the issue beside it, and wilco has no top bar to hang it on. Against the owner's no-counts rule outright; not built.

B. **An inbox to triage, with Done** (and often snooze). Read and done are separate, so a question opened and not answered is not lost; it gives filters and bulk acts. It trades that for a second backlog to keep tidy: a per-person state per item, a Done key, a done list, and the bankruptcy people describe when it passes a few hundred items. The owner rejected tidying (decision 2).

C. **A subscription feed** (everything on what you watch, newest first). Nothing to tidy, cheap to build. It drowns what is addressed to the person in what merely moved, and implicit following never ends. Kept only as the lower half of the chosen take: "On what you follow", there for one look.

D. **A morning sentence and letter** (the prototype's take 2, one written paragraph a day). Calm, an end state. Its phrases were written by hand and the line could name only a few things; on the next morning it still named Friday's items and missed Monday's new mention. Removed from the prototype after its review; it could come back later as a second view of the same read.

E. **On the work alone** (take 3): the sentence at the foot of cards and rows, N to the next one across views, no place of its own. No new place, the board answers by itself. It loses whatever lives on no board the person opens, and "On what you follow" has nowhere to live.

F. **For you, and on the work** (take 1, **chosen by the owner**, decision 1): a place of its own with the docked pane beside, the reason in words on each row, the two parts (what is addressed to the person, and what merely moved), reading by opening, carry-over of what still needs the person only, nothing to tidy; and the same sentence on the work, last. It is the only take that survived the prototype's week: Monday's seventeen issues, the next morning's short carry-over and a person with nothing all read right in it, and every act leaves its row in place. It costs one nav row, one lazy page and the read; the pane, the walk and the issue's parts are already built.

**How what reaches a person is stored.**

G. **A row per recipient per event, written when the event is written** (a `notification` table). It gives per-item state for free and a row to e-mail later. Its costs in wilco:
- Every writer must fan out: `issue.service.ts` (create, change, delete, restore), `transition-step.ts`, `comment.service.ts`, `link.service.ts`, `planning.service.ts`, `sprint-settle.ts`, `undo.service.ts`, and the importer must not. There is no job runner (`pg-boss` is not installed), so the fan-out runs inside the writer's transaction, under its project lock: a status change on an issue with fifteen followers writes fifteen rows before the lock is released, and a sprint settle of two hundred issues writes thousands. On a busy instance the table grows by the number of events times the followers; it needs pruning, and its index is hot on every write.
- Access changes after the write: a row written while Olek could read Dispatch, read after his binding was removed, leaks unless every read filters it again through `visibleProjectIds`, `visibleLinkEvent` and `hiddenDelivery`. The visibility rules then live in two places (the fan-out deciding who may hear, the read re-deciding), and the leak tests must cover both.
- A stored sentence goes stale: a renamed status, a deleted comment, a rename of a person, an issue deleted since. Each needs a clean-up the insert-only history cannot drive.

H. **Worked out when the person looks** (the prototype's model, **chosen**). The read is a query over `issue_event` and the person's involvement, since a marker, through the visibility rules at the moment of reading. What is stored is a handful of small facts about people and issues, never a row per notification: the person's last look (`for_you_look`), what they opened and released (`issue_seen`), what they chose to follow or stop following (`issue_follow`), and whom a text mentions (`issue_mention`, a fact of the text, written with it). Its costs: a read that must be indexed and bounded (below), a look stamp copied from the board's, and the honest limit the board has (an event committed between the read and the stamp can go unmarked).
- No writer changes, except the comment and description paths writing mention rows, which they must do anyway to know whom a text names.
- Visibility is true by construction: every read goes through `visibleProjectIds` with the reader's access as it is now, so a binding removed at 09:00 hides everything from 09:00 on, with nothing to clean up. A deleted issue, an archived project, a deleted comment and a hidden delivery are filtered the same way at read time.
- Its cost has two halves (corrected after the builder's check). Needs you is driven from the person's small sets (assigned, assignments to and from them, mentions, blockers of their work, their ideas, the issues they wrote on) into `issue_event_issue` over the horizon, so it grows with that person's involvement, not with the instance's traffic. On what you follow is driven from the window since the look through `issue_event_project` over the projects the person reads, with involvement checked per event, so it grows with the events in those projects since the look: a few thousand on a three-day look, at worst the whole horizon for a first look. Both are bounded (the horizon and the look), neither scans `issue_event`.
- Email later (phase 3) reads the same query "since my last letter"; server-sent events later only say "something changed for you" and the same read runs.

I. **A hybrid that writes rows only for what needs the person** (asks and assignments) and derives the rest. Halves G's fan-out but keeps both of its problems for the half it writes. Not built.

## The design

### What reaches a person, and what never does

The read answers, for one person P at one moment (the transaction's `now()`, `readAt`), a list of issues, each with the acts that reached P on it. An act is one `issue_event` (or, for an idea's health, one status update) on an issue P can read now, in a project that is not archived, that is not deleted; it reaches P in one of two parts, **Needs you** or **On what you follow**, by the table below. Everything else never reaches anyone.

**Never:**
- P's own acts, with one exception (below). By the data an act is P's when `actor_id = P`.
- Imported history (`via = 'import'`), in the read and in the probe: an importer's rows carry real people and past times and are no one's news.
- Rows with no person (`actor_id is null`: the sprint settle and other system rows), `rank` rows, link events (`link_added`, `link_removed`), attachment kinds, `comment_edited` and `comment_deleted` (an edit that adds a mention of P reaches as that mention; nothing else of an edit does), and `deleted` (the issue leaves the read: a deleted issue reads as missing).
- Anything in a project P cannot read now (`visibleProjectIds` with P's access, a token's project limit included), in an archived project, or on a deleted issue; anything whose sentence would name an issue P cannot read (a blocker in a hidden project is not announced at all, not even to say that it exists); and work in a project P cannot read that delivers P's idea (the transparency exception of the Ideas design stays in its two reads on the idea; open question 3).
- A mention of P written while P could not read the project (no mention row is written, below), or one whose comment has since been deleted or edited so that it no longer names P.
- A custom field of type user naming P (another person's field; it may come later as an assignment-like kind).

**The exception: P's own token over MCP.** An act with `actor_id = P`, `via = 'mcp'` on an issue assigned to P (or an idea P owns) reaches P under Needs you, and reads "**You** moved it to Review and commented, over MCP". An assistant acting with P's token did it without P at the keyboard: P should look at what it did on their work, as Activity already says "over MCP". Every act made with P's token is `via = 'mcp'` (tokens reach `/mcp` only; the REST routes are for session callers), so this one rule covers every token act; `start_issue` with P's token reads "**You** took it and moved it to In progress, over MCP". The client's own name is never shown (it is untrusted).

**Involvement** (who follows an issue by default), worked out at read time, each with the words "You follow it: …" uses:

| P is | Found by | Words |
|---|---|---|
| the assignee of an issue | `issue.assignee_id = P` | you are assigned |
| the owner of an idea (its assignee) | the same, in a project of kind ideas | you own it |
| the reporter of an issue | `issue.reporter_id = P` (new index) | you reported it |
| the raiser of an idea (its reporter) | the same, in a project of kind ideas | you raised it |
| a writer on it | a comment or update by P, live or deleted (`issue_comment.author_id`, new index) | you wrote on it |
| mentioned on it | an `issue_mention` row of P (delivery 4a writes them, 4c reads them) | you were mentioned |
| following by hand | `issue_follow.state = 'follow'` (delivery 3) | you chose to follow it |

A hand "Stop following" (`issue_follow.state = 'stop'`) ends the following whatever the table says, until P follows again by hand; it never stops Needs you (P cannot stop being asked or given work). An issue resolved before the horizon and not reopened is not followed (it is history; its Activity says the rest). After an issue is taken off P, P stops being its assignee and so, unless another row of the table holds, stops following it: P hears that act once.

**Per kind of act** (P not the actor unless said):

| Act | Part | Clears (Needs you only) |
|---|---|---|
| A comment by X mentioning P | Needs you | when answered or released (rule (c), "Which mentions wait") |
| A comment by X mentioning P, with a move of the issue by X | Needs you | when answered or released |
| A comment by X mentioning P, with X assigning the issue to P | Needs you | when opened |
| An edit of the description by X that adds a mention of P | Needs you | when opened |
| X assigns the issue to P (or creates it assigned to P: the created event carries no assignee, so the assignee at creation is the `old_value` of the first `assignee` change after the issue's `created` event, else the current `issue.assignee_id`; found through `issue_assignee` and `issue_assignee_open`, not the assignee event indexes); since 2026-12-18 (flow scan) only while the issue is not done (`resolved_at` null): an issue done by now is finished work, and a reopen makes the assignment count again | Needs you | when opened |
| X comments on an issue where the comment before X's is P's (not an update): the previous comment is one backward index step on `issue_comment`'s `unique (issue_id, id)` (0012; ids are uuidv7, ordered by time), skipping updates (`health is not null`) | Needs you ("answered you") | when opened |
| X comments on (or posts an update to) an issue assigned to P or an idea P owns | Needs you | when opened |
| X moves an issue into a status of the done category that blocks, by a live link, an open issue assigned to P, the blocker readable by P | Needs you | when opened |
| X posts a status update on an idea P owns or raised, its health At risk or Off track | Needs you | when opened |
| An epic or issue that delivers an idea P owns or raised moves into the done category (by `countingLink`), the work in a project P reads; work in a project P cannot read never reaches (open question 3) | Needs you | when opened |
| P's own act over MCP on an issue assigned to P or an idea P owns | Needs you | when opened |
| X takes the issue off P | On what you follow | there for one look |
| Any other act by X (a move, a comment, a status update, a field change, a creation, a restore) on an issue P follows | On what you follow | there for one look |

"With" means: by the same person on the same issue, in the same request or in the five minutes before the comment (`COMES_WITH = 5 minutes`, one constant). It looks back only and is decided when the comment is written (`issue_mention.source`): an assignment or move made after the comment leaves the mention a plain comment mention, which waits (call 43).

**Acts on another issue.** A closed blocker is an event on the blocker, and finished delivering work is an event on the work, not on the row's issue. Such an act is shown on the row of P's issue (the blocked issue, the idea) and counts as opened when that row's issue has `issue_seen` at or after the act. A blocker that blocks two of P's issues gives one act on each row.

### The sentence on each row

One row per issue. Its line under the title says why it is there: the acts that reached P on it, oldest first, folded into one honest sentence, the actor's face before it (the last actor's), and the newest comment's words quoted at the end when a comment is among them. Names of people are bold; "You" is bold when P's own token acted.

- Acts of one person in a row are joined: "moved it to Review and commented"; three as "changed the priority to High, added it to Sprint 14 and commented"; more than three as "…, … and made other changes".
- Different people are joined by "; ": "**Piotr** moved it to In progress; **Tom R.** commented: “…”". After three people: "; others changed it too".
- In Needs you, only the acts that need P are told (the rest of the issue's moves are in its Activity); in On what you follow, every act that reached P.
- The quote is the comment's text read from `issue_comment` at read time, as plain text: Markdown marks dropped, an escaped character as itself (`\[power\]` reads "[power]"), and an entity the editor writes as its character (`R&amp;D` reads "R&D"), a mention drawn as "@" and the person's current name (or the stored words for a person who has left or been disabled), a leading mention of P dropped, code as its text; at most 280 characters, cut at a word with "…". A deleted comment gives no quote. An update's quote is the update's text.

**Every sentence a person reads (for i18n).** `{X}` and `{person}` are names (bold), `{status}`, `{type}`, `{priority}`, `{size}`, `{sprint}`, `{epic}` and `{field}` are the current or frozen display words, `{key}` an issue key, `{q}` a quote, `{time}` the app's relative time, `{title}` an epic's or issue's title.

Needs you:
- `{X} mentioned you: “{q}”`
- `{X} moved it to {status} and mentioned you: “{q}”`
- `{X} assigned it to you and mentioned you: “{q}”`
- `{X} mentioned you in the description`
- `{X} assigned it to you`
- `{X} created it and assigned it to you`
- `{X} answered you: “{q}”`
- `{X} closed {key}, which blocked it`
- `{X} set it to At risk: “{q}”` and `{X} set it to Off track: “{q}”`
- `{X} closed {key}, which delivers this idea` (only work in a project P reads; open question 3)
- `You {acts}, over MCP` (the acts in the vocabulary below, with "you" as their subject), with the quote when a comment is among them
- Once opened and still waiting: `Waiting on your answer since {time} · {X} mentioned you: “{q}”`, with the quiet button `Nothing to answer` (key X)

On what you follow, and the acts vocabulary (also used after "You … over MCP"):
- `moved it to {status}`; `commented: “{q}”`; `posted an update: “{q}”`; `set it to On track: “{q}”`
- `renamed it`; `changed the description`; `changed the type to {type}`; `changed the priority to {priority}`; `changed the size to {size}`; `changed the labels`; `changed the colour`; `changed {field}` (a custom field)
- `added it to {sprint}`; `took it out of {sprint}`; `put it in {epic}`; `took it out of {epic}`
- `assigned it to {person}`; `took it off {person}`; `took it off you and gave it to {person}`; `took it off you`; `took it` (the actor assigned it to themselves, as `start_issue` does; after "You … over MCP" it reads "You took it")
- `created it`; `restored it`
- joiners: `{a} and {b}`; `{a}, {b} and {c}`; `{a}, {b} and made other changes`; `; others changed it too`

After P acts during the visit (the row's line in place of its reason): `You commented at {time}`; `You sent it to {status} at {time}`; `You changed it at {time}`; `You said there was nothing to answer at {time}`; `You stopped following it`; `You follow it again`.

The page: `For you` (title and nav row); `What needs you, and what moved on what you follow` (the header's lead); `Since your last look, {time}.` (the app's relative words: "Thursday at 17:40"); `This is your first look.`; `Needs you`; `On what you follow`; `Nothing needs you.`; `Older moves are in each issue's Activity.`; the hint `J K move, ↵ opens` (the issue list's own); the mark's name `Something new for you`.

The issue's follow line: `You follow it: you are assigned.`, `… you own it.`, `… you reported it.`, `… you raised it.`, `… you wrote on it.`, `… you were mentioned.`, `… you chose to follow it.`; `You do not follow it.`; the toggle `Following` / `Follow`.

Toasts: `You no longer follow {key}.` (Undo); `You follow {key}.` (Undo); `Nothing to answer on {key}.` (Undo); `Nothing else needs you here.` (Open: For you). Refusals use the page's existing words.

Mentions: the picker's heading `People who can read {project}`; `{person} cannot open {project} and is not offered.`; `Nobody by that name can read {project}.`; a mention drawn `@{name}`.

The command menu: `Go to For you`; `Follow {key}`; `Stop following {key}`; `Nothing to answer on {key}`; `Next for you`.

The foot line (delivery 5): the verb phrase of the row's newest Needs-you act, capitalised, `· {X} · {time}`: `Mentioned you · Piotr · 08:52`; `Moved it to Review and mentioned you · Jan S. · Fri 11:30`; `Assigned it to you and mentioned you · Maja W. · Fri 16:10`; `Closed DSP-219, which blocked it · Jan S. · Fri 15:45`; `Set it to At risk · Piotr · Fri 17:05`; `You moved it to Review and commented, over MCP · 07:30`; `Closed DPF-140, which delivers this idea · Jan S. · Fri 08:15`; once opened and waiting, `Waiting on your answer since Friday · Piotr`.

### Needs you, On what you follow, and their order

- An issue is in **Needs you** when at least one of its acts in the read needs P (by the table); otherwise in **On what you follow**. One row per issue, in one part only.
- **Needs you** lists first the rows with a mention waiting on P's answer (newest ask first), then the others by their newest act, newest first. **On what you follow**: newest first.
- The order is worked out once per visit, by the server, and the page keeps it: a row never moves, jumps or leaves while P is on the page, whatever P does in the pane.
- Each part shows at most 100 rows; when the read had more, the oldest are left out and the part ends with "Older moves are in each issue's Activity." (no number). The cap bounds the answer, not the meaning; on a real morning it is far away.

### Last look, opened, carried over, and what bounds the read

- **The last look** is one time per person, `for_you_look (user_id, seen_at)` (migration 0017), copied from `board_visit`: a person's own read marker, not history, no `issue_event`, no audit. `POST /me/for-you/look { readAt }` stamps `least(now(), readAt)` and never moves it back (`greatest`). The page sends it once per page entry, after the whole read was drawn, with the read's own `readAt`, as the board's `stampOnceWhole` does.
- **The visit's "since"**: as `BoardVisits` keeps a board's visit, the web keeps in memory, for the life of the loaded app, the look it found on P's first entry to the page; later entries in the same app session read with `?since=<that look>`, so coming back from an issue page, a re-render or a return to the tab never empties On what you follow; a reload starts a new visit from the stamped look, so F5 on `/for-you` empties On what you follow as a reload of the board clears its marks (call 52).
- **Opened** is any open of the issue that shows it to P: its page, the pane, the board's modal, a walk with J or K, from any view, an idea's page and the Ideas pane included (they draw in `issue-work` too). `issue-work.ts` sends `POST /issues/:key/seen` once per key, on the first ready state for that key (not on each `shown`, which fires after every save too; a walk loads a key, so it stamps), fire and forget, a failure ignored. The server stamps `issue_seen (user_id, issue_id, seen_at)` (0017) with `now()`, never moving back. A deleted issue's read-only page for an Admin does not stamp. MCP's `get_issue`, `get_board`, the `issue_brief` resource and any token read never stamp; neither do the REST reads of an issue: only this route does. The app role's grants on `issue_seen`: insert `(user_id, issue_id, seen_at)` and update `(seen_at)`; update `(released_at)` comes with that column (call 50).
- **An act counts as opened** when `issue_seen.seen_at ≥` the act's `occurred_at`. The board's honest limit applies: an act committed in the few hundred milliseconds between the issue's read and the stamp counts as opened without having been drawn.
- **Answered** (for a waiting mention): P has an act on the issue after the mention (any `issue_event` with `actor_id = P` except `rank`, any `via` but `import`), or P released it (`issue_seen.released_at ≥` the mention's time; the column comes with following's migration and is first used by the waits delivery). An act made with P's token over MCP is P's by the data, so it answers; the same act shows under Needs you as "You … over MCP", which tells P what was done (call 48). The release's Undo writes `previous` back exactly; "never moving back" holds for `seen_at` only.
- **What carries over to the next look**: the Needs-you acts still pending (one that clears when opened and was not opened since; one that waits and was neither answered nor released), from before the last look back to the horizon. What reached P under On what you follow is there for one look (the visit after it arrived) and leaves on the next, opened or not.
- **What bounds the read**: a horizon of six weeks (`FOR_YOU_HORIZON = 42 days`, one constant, injected so the end-to-end module can set it in seconds, as it can `COMES_WITH`): nothing older reaches P, so a person back from a long holiday sees six weeks, and the read's cost never depends on how long ago something was left unopened. The new window is `(greatest(look, readAt − horizon), readAt]`; the carry-over window is `(readAt − horizon, look]`, Needs-you acts only.

### The read, exactly

`GET /me/for-you[?since=<iso>][&project=<key>]`, any signed-in person, one repeatable-read, read-only transaction, its first statement `now()` as `readAt` (as `BoardService.readIn`). In `apps/api/src/for-you/for-you.service.ts`. The builder's check found the read buildable as written once the drive is fixed and the index shapes corrected; both are below, and what they cost is said under "Cost".

With `$R` = `readAt`, `$L` = the look (or `since`), `$H` = `$R − FOR_YOU_HORIZON`, `$W` = `greatest($L, $H)`, and `vis` = the projects in `visibleProjectIds(P)` that are not archived:

1. **Needs you, driven from P's small sets over the horizon** (`needs_src`, unioned): P's assigned issues (`issue_assignee`, below), assignment events to and from P within the horizon (`issue_event_assignee_new`, `issue_event_assignee_old`), P's mentions within the horizon (`issue_mention (user_id, occurred_at desc)`, from the mentions deliveries on), the issues that block P's open assigned issues by a live `blocks` link, P's ideas (owned or raised, in a project of kind ideas), the work that delivers them (`issue_link_delivers_to`, through `countingLink`), and the issues P wrote on (`issue_comment_author`, for "answered you"). For each distinct issue, not deleted and in `vis`, a lateral range scan on `issue_event_issue (issue_id, occurred_at, id)` over `($H, $R]` keeps the acts the shared classification calls `needs`, with `issue_seen` for P joined once per row issue.
2. **On what you follow, driven from the window since the look** (`follow_acts`): `issue_event_project (project_id, occurred_at desc) include (actor_id, issue_id)` (0004) over `($W, $R]` for each project in `vis` (short ranges: a three-day look is a few thousand events), each event's issue not deleted and followed by P (assignee or reporter on the issue row, a comment of P's by `issue_comment_author`, an `issue_mention` row, a hand follow; and no hand stop), the classification not `never`. An issue already in Needs you stays there.
3. **One classification, shared by the read and the probe** (`apps/api/src/for-you/classify.ts`, one SQL fragment, a `case` over `kind`, `field_key`, `actor_id`, `via` and the involvement flags, answering `needs`, `follow` or `never`): it drops `actor_id is null`, `via = 'import'`, `field_key = 'rank'`, `link_id is not null`, the kinds `comment_edited`, `comment_deleted` and `deleted`, and `actor_id = P` except `via = 'mcp'` on P's assigned issues or ideas; it sorts the rest by the reach table, using `issue_mention.source` and the list of waiting sources from `for-you/waits.ts` (passed in as a parameter, so the mention rule lives in that one file), the previous comment found through `issue_comment (issue_id, id)`, and the blocker's or idea's links. TypeScript only folds the classified rows into acts; it filters nothing (call 38).
4. **The filters at read time**, in the same SQL: a blocker act only when the link is live, the blocker not deleted and in `vis` (the rule of `visibleLinkEvent`); a delivery act only for work in `vis` (call 8; `hiddenDelivery` is never reached from this read); a comment mention only while its comment is live and its body still holds `(mention:user/<P>)`; a description mention only while the description still holds it.
5. **Pending and opened**: an act is opened when the row issue's `issue_seen.seen_at ≥` the act; a waiting mention is pending until answered (an `exists` on `issue_event_issue` for P's acts after it, not `rank`, not `import`) or released.
6. **Rows**: grouped per issue, part decided, order fixed, capped at 100 per part, with the issue's key, title, type, status (name, colour, category), project key and kind (`issue` or `idea`), and the people named (id, name, image) for faces and bold names; comment quotes read from `issue_comment` in the same snapshot.
7. **`?project=<key>`** (delivery 5's views): the same SQL with the project as one more filter, Needs you only, no cap (call 47). A hidden key answers as a missing one.

`readAt − horizon`, the look and every visibility filter are applied in SQL; nothing is filtered in TypeScript after the rows are read, so a cap never shortens a part to hide a filtered row. A row the SQL filter let through that the `read` rule refuses throws `drifted` (a 500), as everywhere.

**Indexes** (in the read delivery's migration, 0017): `issue_assignee (assignee_id, resolved_at) include (project_id) where deleted_at is null`; `issue_reporter (reporter_id, resolved_at) include (project_id) where deleted_at is null`; `issue_comment_author (author_id, issue_id)`; `issue_event_assignee_new ((new_value #>> '{}'), occurred_at) where field_key = 'assignee'` and `issue_event_assignee_old` the same on `old_value` (without `occurred_at` they would read every assignment of P ever made); the primary key `(user_id, issue_id)` on `issue_seen`. `issue_mention (user_id, occurred_at desc)` and `issue_follow`'s primary key come with their tables (call 44).

**The probe**, `GET /me/for-you/new` → `{ new: boolean }`: both drives above, through the same classification and the same visibility filters, as one `exists` for an act after the last look on an issue P has not opened since that act (it is a leak surface too, and in the leak tests). It reads no quotes and no names. A yes stops at its first row (a few milliseconds); a no, the usual answer, runs both drives to their end without quotes. A spec runs the probe and the read over the same fixtures and checks that the probe is true exactly when a part has a row new since the look and not opened (call 38).

**Cost, and the EXPLAIN target.** Estimated by the builder's check, warm cache, unmeasured: at 50 projects, 200,000 issues and 3,000,000 events, a three-day look reads about 12,000 events from `issue_event_project` (about 15 to 40 ms); Needs you for a heavy product owner is a few hundred issue probes plus the issues they wrote on, which grows with tenure (about 10,000 to 20,000 buffers for a prolific commenter); the whole read about 30 to 80 ms warm and a few hundred cold, the probe's no about 10 to 30 ms. The target, on a seeded instance of 300 people, 40 projects, 300,000 issues, 6,000,000 events and 400,000 comments, for a person involved in 4,000 issues with a look three days old: the read at most 80 ms and the probe at most 30 ms at the 95th percentile, warm; both plans show index scans only, no sequential scan of `issue_event`, `issue_comment` or `issue`. The delivery records the plans (`EXPLAIN (ANALYZE, BUFFERS)`) in its PR, from a seeding script `scripts/for-you-explain.mjs` run once by the builder (not in CI). The probe is asked at most once a minute per tab plus each return to the tab: about five a second for 300 active people, more with several tabs each. The visibility filter runs after the involvement lookup, so the probe's time grows a little with P's past involvement in projects P no longer reads; it says nothing about anyone else, and a hidden issue answers exactly as a missing one, because `vis` and `deleted_at` are in the same SQL.

### Following

- Default following is the involvement table above, never written.
- **Follow** and **Stop following**: `issue_follow (user_id, issue_id, state 'follow' | 'stop', changed_at)` (migration 0019, with `issue_seen.released_at`), one row per person and issue, written only by a hand choice. `PUT /issues/:key/follow { state: 'follow' | 'stop' | 'default' }` answers `{ following: boolean, why: FollowWhy | null }`; `default` deletes the row (Undo of a first choice puts back the default). `GET /issues/:key/follow` answers the same plus `waiting: { commentId, since } | null` (the comment whose mention of P still waits; always null until the waits delivery), read by `issue-work.ts` in the batch the store already reads in parallel; a failed follow read draws no follow line and never fails the issue. "Nothing to answer" is drawn beside that comment by `comment-entry.ts` when its id matches `waiting.commentId` (call 40). Anyone who reads the issue; not history, not audited, like `board_visit`.
- **Where the control stands**: on one line of the issue's own header (`issues/issue-header.ts`), under the status row: "You follow it: you were mentioned." (or "You do not follow it."), then the toggle, a ghost button with the eye glyph, "Following" pressed or "Follow", its F key cap beside it outside the button. The same line on the page, in the pane and in the board's modal, because the header is the page's own part in all three; an idea's page and frame draw it in `ideas/idea-sections.ts`'s head in the same place under the idea's title. Nowhere else: not in the frame's head, not on rows.
- **F** (through `opensOnKey`, with the holder rule E and L use) toggles following of the issue in focus's holder; on the For you page, of the open issue in the pane, else of the focused row. A toggle shows the toast "You no longer follow DSP-221." or "You follow DSP-221." with Undo, and on the For you page the row's line says "You stopped following it" (or "You follow it again") in place.
- The command menu gains the verb `follow` (`VerbId`), shown as "Follow DSP-221" or "Stop following DSP-221" on an issue's page and with a pane open.
- A stop holds until P follows again by hand; a later comment by P or a new mention does not undo it (Needs you still reaches P for the mention).

### The mark on the sidebar's row

- **The row**: `For you`, with its own glyph (a person with an arrow in; the prototype's review found that the beacon meant four things), the first row under "Search or jump to", above the project switcher, a `wl-nav-link` like the others, current (`aria-current="page"`) on `/for-you`. In the folded sidebar, its icon with the label as its tip; under 900 px, in the slide-over in the same place, and in the slim top line as an icon button "For you" between the wordmark and the search button.
- **The mark**: `app-changed-mark size="line"` at the row's end (in the folded sidebar and the slim top line, at the icon's top right), named "Something new for you" (the atom gains a `label` input, its default its current name). Shown when the probe answers `new: true`; never a number, never a dot with a count. Orange, as the board's changed mark is: something arrived.
- **When it is asked**: on app load once the session is known; on each completed navigation, at most once a minute; when the tab returns to view (`visibilitychange` to visible), at most once a minute. No polling timer: a person who stays on one page sees the mark on their next navigation or return to the tab, as the board shows another person's moves (plan decision 27); server-sent events can later ask it at once.
- **When it clears**: when the For you page has drawn its read and stamped the look (set false at once by the page, without asking); and by itself on the next probe once P has opened every issue that had something new. A probe still in flight when the page clears the mark could light it again: `session/for-you-probe.ts` keeps a generation counter that the page bumps when it clears, and an answer from an older generation is dropped (call 46).
- **Its cost**: one request of a few dozen bytes; a yes stops at its first row, a no runs both drives without quotes (about 10 to 30 ms, "Cost" above). The probe is eager code: it reads `{ new }` by hand and imports nothing of `@wilco/contracts` statically (a static import puts zod in `main`).

### The page

- **Route**: `/for-you`, a lazy `loadComponent` (`for-you/for-you-page.ts`, host class `wl-for-you`, a marker in `scripts/initial-bundle.mjs`), `title: 'For you'`.
- **Header**: `app-page-header` with the title "For you" and the lead "What needs you, and what moved on what you follow"; under it the showing line "Since your last look, Thursday at 17:40." (or "This is your first look."), with the issue list's own hint "J K move, ↵ opens" at its end, left out on devices without hover.
- **The two parts**: one sheet like the issue list's, each part a heading ("Needs you", "On what you follow") over a list (`ul`, labelled by its heading, rows as `li`). A part with nothing is left out, except Needs you, which says "Nothing needs you." under its heading when On what you follow has rows. With nothing in either: the page's calm state, "Nothing needs you." alone under the header, no since-line, no hint.
- **The row**, built from the lists' own parts (`appListRow` and `list.css`, the stretched link `a[data-peek]`, the open row's fill), never a card: the first line holds the status glyph, the key (`app-issue-key size="sm"`), the title and, at its end, the time of the newest act (`relativeTime`, mono as the issue list's); the second line holds the actor's face (`app-face`, 16) and the reason. A row whose newest act needing P is not opened yet, or whose mention still waits, has its title in the text weight of an unread row (600); the rest are 400 in `--text2`. A row of the page carries no mark (the beacon is the shell's and the board's alone). An idea's row draws the Ideas type glyph where an issue's has its status glyph. Nothing is cut: the title and the reason wrap. Under 560 px of list width (a phone, or the pane open on a mid-size window) the title takes the whole first line and the key and time go under it, before the reason.
- **Walking**: the page provides `PreviewGesture` and hosts the pane exactly as the issue list does: `@defer (when peek(); prefetch on idle) { <app-issue-preview [key]="peek()" [frame]="'pane'" [seed]="seed()" [walk]="walkable()" … /> }`, the walk order the page's frozen order (Needs you, then On what you follow). A plain click, Space or Alt-click opens the pane; J and K walk; Enter goes to the issue's page. The pane is the issue preview's own frame with `app-issue-work`: everything the page lets P do, P does there.
- **What an act in the pane does to the row** (the row stays in place, it never jumps, moves or leaves during the visit): opening it (a click, a walk) makes an opened row quiet (400, `--text2`) unless a mention still waits, whose reason becomes "Waiting on your answer since 08:52 · …" with "Nothing to answer"; a comment posted in the pane makes the line "You commented at 09:41" and answers a waiting mention; a status sent ("Send to", the pill, the move panel) "You sent it to Ready for QA at 09:42"; any other change "You changed it at 09:42"; "Nothing to answer" (X, or the button on the row or beside the asking comment in the pane) "You said there was nothing to answer at 09:43" with the toast and Undo; Stop following "You stopped following it". The page learns these from the pane's `changed(Issue)` output and from its own acts; it does not read the list again during the visit.
- **R** (Reply), with the pane open: focus goes into the pane's comment composer (the page's own composer, opened as the "Comment" verb opens it), the caret in it. ⌘/Ctrl Enter posts, then focus returns to the pane's title heading so J walks on at once; Escape in an empty composer returns focus to the pane, never closing it on the same key.
- **X** (Nothing to answer), on the open issue in the pane, else the focused row, only when a mention waits on P there; otherwise nothing happens.
- **Loading** without a flash: the page draws nothing but its header until the read answers; only after the app's busy delay (300 ms, `--delay-busy`) a skeleton of rows (the issue list's skeleton rows) fades in, and the rows then replace it only if it was seen (the issue page's `waitSeen` rule).
- **Failure**: the app's page state for a failed read (`ui/molecules/page-state.ts`) with its own words and Try again; the sidebar's mark is left as it was.
- **A business reader** (Olek B., Ideas only): the same page, holding ideas only, because nothing else is in his read; the pane is the Ideas pane as built (the reader form when he is not on the board). Nothing of a project he cannot read appears anywhere: rows, names, the picker.
- **At 390 px** (under 900): there is no pane; a tap on a row goes to the issue's page (or the idea's), as every view; Back returns to For you with the visit kept, the row now quiet. Comments, following and Nothing to answer work on the page.
- **Focus**: on entry, the page's heading; after a walk, on the walked row; never the body after an act, a toast, an Undo or a failure.
- **Motion**: the rows fade in on first draw only (opacity, `--dur-base`), none under reduced motion; a row turning quiet changes its colour with the app's colour fade on text, no movement.

### Keyboard

| Key | Where | Does |
|---|---|---|
| J / K | For you (rows or pane) | next / previous row, the issue in the pane |
| Space, Alt-click | a row | the pane on that issue; Space on the open row closes it |
| Enter | a row, the pane | the issue's page |
| Escape | the pane | the preview's ladder (a picker, then a field, then the pane) |
| R | For you with the pane open | the caret into the pane's comment |
| F | an issue's page, a pane, the modal, a focused For you row | Follow or Stop following, with Undo |
| X | the open or focused issue with a mention waiting on P | Nothing to answer, with Undo |
| @ | in the description or a comment | the mention picker |
| ⌘/Ctrl Enter | in a comment | post (as today) |
| N | the board, the issue list, the backlog, Ideas (delivery 5) | the next card or row in this view with a foot line about P |

Every key goes through `opensOnKey` with the holder rule, so none fires in a field, a menu, a dialog or another holder; on the board with nothing open J stays "Next changed".

### Mentions

**Writing.** Typing `@` in the description editor or a comment (both are `description-editor.ts`) opens the picker under the caret, in the editor's lazy chunk:
- **Who is offered**: the people who can read the issue's project, `GET /projects/:key/people` (`readersOf`), already in `IssueStore.people`; the current assignee and the issue's writers first, then by name; P too (a person may note themselves). As P types after the `@`, the list narrows by name (start of any word, case and accents ignored); at most eight rows show, the list scrolls.
- **Named, not offered**: the organisation's people (`GET /users`, read once on the first `@` of the app session) who match the typed name but cannot read the project are not offered; one quiet line under the list says "Olek B. cannot open Dispatch and is not offered." (the first two such, one line each). With nobody offered: "Nobody by that name can read Dispatch."
- **Keyboard**: ↑ ↓ choose; Enter or Tab inserts the chosen person; Escape closes the picker only (the typed `@text` stays as text, the editor stays open: the preview's Escape ladder yields to it, as to any open field); a space after a name that matches nobody closes it; Backspace right after a mention removes the whole mention, which is one atom (never a half name).
- **Drawn in the editor** as `@` and the name in the text's weight 600, no pill, no colour; the caret moves over it as over one character.
- **Built with** `@tiptap/suggestion` at 3.35.0 (the editor's pinned version), added to the editor's lazy chunk only, and a `mention` node of our own in `description-schema.ts` (inline, atom, attributes `id` and `label`), following the inline Image's path through the schema and the save path's block placement; not the packaged mention extension, whose rendering and Markdown we would replace anyway. The way in from Markdown is a marked inline extension (`markdownTokenizer` of `@tiptap/markdown`, on the editor's own `Marked` instance) that matches `[@label](mention:user/<uuid>)` before the built-in link tokenizer runs, so the Link mark, `isAllowedUri`, `SAFE_HREF` and `unsafeLink` stay untouched. `canonical()` (`description-drawing.ts`) learns that the node's element and plain marked's `<a href="mention:user/…">` are the same text; without it, `showsAsDrawn` would open every block holding a mention as "Kept as Markdown". The corpus spec gains cases for exactly this.

**Storing.** `[@Anna K.](mention:user/<uuid>)`, the product design's reserved form, in the description and the comment's Markdown. The label is the name as written; `]` and `\` in it are escaped. `packages/contracts/src/mentions.ts` holds the one parser both sides use: `mentionsIn(markdown) → uuid[]`, outside fenced code, indented code and code spans, a strict uuid. One property test runs `mentionsIn` against what marked's lexer, with the mention tokenizer, finds over the 106-document corpus and the new mention fixtures (indented code inside lists, HTML blocks, reference-style links, a mention inside link text, a Kept-as-Markdown block); they must agree, because a disagreement is a ghost ask or a silent miss (call 42). The editor's node writes a mention back as the form with its stored label, so an untouched mention in an edited paragraph keeps its bytes; the save path keeps working by blocks.

**On save, the server** (in the same transaction as the text, after `mayRead`):
- a comment (`post`, and `edit` for the mentions an edit adds): for each uuid in `mentionsIn(body)` that is a reader of the project now (`readersOf(projectIdIs(project))`) and not the author, one `issue_mention` row (migration 0018, with the mentions-in-text delivery, so no mention written once the form is accepted goes unheard later; call 41: `id`, `issue_id`, `project_id`, `user_id`, `author_id`, `comment_id`, `source`, `occurred_at`, `request_id`; indexes `(user_id, occurred_at desc)` and `(comment_id)`; insert-only by grants); `source` is `comment_with_assignment` when the author assigned the issue to that person with it, `comment_with_move` when the author moved the issue with it, else `comment` ("with": the same request or the five minutes before, looking back only; call 43);
- a description change (`issue.service.ts`, the `description` change, also from `create`): rows only for the uuids the new description has and the old one did not (`source = 'description'`), so saving a description again never mentions anyone again; an Undo that puts back a description holding a mention adds that mention again and so writes a new row (accepted: the person is asked again);
- a uuid that is not a reader (another organisation's, a disabled person, a person without access): no row and no refusal; the text keeps the form as written. A mention can never tell anyone about an issue they cannot open.
- Text written over the API and MCP (`add_comment`, `edit_comment`, `create_issue`, `update_issue`, `post_status_update`) goes through the same paths, so the same rows. A bare `@Name` is text, never a mention.

**Reading.** `markdown.ts`'s renderer takes a names map (id to current name, from the issue store's people) and draws a link whose address is the reserved form, before sanitising, as `<span class="wl-mention">@Current name</span>` (text, never a link) when the id is in the map, or as `<span class="wl-mention wl-mention-left">@Stored label</span>` when it is not (a person who has left, been disabled, or no longer reads the project), in `--text2`. The uuid never reaches the DOM, so Angular's sanitizer, which drops `data-*`, has nothing to remove; `markdown-view.ts` passes the map in. Weight 600, no pill, no colour. MCP's text output (`text.ts`) prints a mention as "@" and the current name, or the stored label.

**When the mentioned person loses access or is disabled**: their row stays in the table and is never read for them (the read goes through `visibleProjectIds` of their access now; a disabled person has no session). The text keeps their stored name. A person who gets access back sees a mention that is still within the horizon, as any act.

**The documents already stored**: the corpus test (106 documents) must pass unchanged, byte for byte; the delivery adds documents with mentions (alone, in a list item, in a table cell, beside a link, escaped labels, a mention-shaped link inside code, which stays code) to the same test and to `e2e/flows/description-fidelity.spec.ts`. Imported text holds no mention links and is unchanged.

**Which mentions wait.** `apps/api/src/for-you/waits.ts` is the one place:

```ts
// The mentions that wait for P's answer (owner's question 3, open question 1; built as the controller's rule (c)).
export const WAITING_SOURCES: readonly MentionSource[] = ['comment', 'comment_with_move'];
export const waitsFor = (source: MentionSource): 'answer' | 'open' =>
  WAITING_SOURCES.includes(source) ? 'answer' : 'open';
```

The classification (`for-you/classify.ts`) takes `WAITING_SOURCES` as a parameter of its SQL, and the web only reads `waits` on a row and `waiting` from the follow read, so nothing else holds the rule. Rule (a) ("only a review request waits") is `['comment_with_move']`; rule (b) ("every comment mention waits") is `['comment', 'comment_with_move', 'comment_with_assignment']`. Changing the rule is changing this list and its spec (`waits.spec.ts`, and the cases of `for-you-read.e2e-spec.ts` marked as the rule's); the stored `source` needs no migration, and "Nothing to answer" is offered wherever a mention waits.

### The foot line on the work (built last)

- **Which sentence**: the row's newest Needs-you act's verb phrase, capitalised, with "· {X} · {time}" (list above); for a mention still waiting after it was opened, "Waiting on your answer since Friday · Piotr". Only Needs you: what merely moved on what P follows is not said on the work.
- **What it replaces**: on a board card, the `.last` line of `board-card.html` ("**Maja W.** moved this to Review, Fri 14:41"; it never says "commented": `cardSignals`' last change leaves out comment, rank and link rows, `board-cards.ts`) for as long as the card has a Needs-you item in the read; the actor's face stays first. The board's changed mark at the card's corner, the since-line and "Next changed" (J) are untouched and stand beside it. On an issue list and backlog row (`issue-row.ts`), a second line under the title, in the title cell, 13 px `--text2` with the verb phrase in 600, only on rows about P (the prototype's list). On an Ideas row (`ideas/idea-row.ts`), a line under the owner's line, in the same words.
- **Its data**: each view reads `GET /me/for-you?project=<key>` with its own data (when it loads and when it reads again): the same SQL with the project as one more filter, Needs you only, no cap, keyed by issue (call 47). The Ideas list reads it with the key of the Ideas the person has open (the organisation's `IDEA`, or a project's own such as `DSPI`). The views do not stamp the look.
- **N, "Next for you"**: on the board, the issue list, the backlog and Ideas, N moves to the next card or row of this view with a foot line (in the view's order), opening it in the view's frame when one is open, else focusing it; past the last, the toast "Nothing else needs you here." with Open to For you. The command menu offers "Next for you" on those views. No button is added.

### The API and the contracts

| Route | Body / answer | Who |
|---|---|---|
| `GET /me/for-you?since=&project=` | → `ForYou { readAt, look, needs: ForYouItem[], follow: ForYouItem[], older: { needs: boolean, follow: boolean } }` (with `project`, `follow` is empty and `needs` uncapped) | any signed-in person |
| `GET /me/for-you/new` | → `{ new: boolean }` | the same |
| `POST /me/for-you/look` | `{ readAt }` → 204 | the same; session callers |
| `POST /issues/:key/seen` | → 204 | a reader of the issue |
| `GET /issues/:key/follow`, `PUT /issues/:key/follow` | `{ state: 'follow' \| 'stop' \| 'default' }` → `{ following, why, waiting: { commentId, since } \| null }` | a reader of the issue |
| `POST /issues/:key/release`, `POST /issues/:key/release/undo` | → `{ previous: iso \| null }`; `{ previous }` → 204 | a reader of the issue |

- `ForYouItem`: `issue` (`key`, `title`, `kind`, `type`, `status` with name, colour and category, `projectKey`), `at` (newest act), `opened` (boolean), `waits` (`{ since, by: PersonRef, commentId }` or null), `acts` (oldest first, at most twelve, then `more: true`): each `{ kind, actor: PersonRef | null, viaMcp, at, status?, field?, value?, person?, blocker?: { key }, health?, delivery?: { key } }`, `kind` one of `mentioned`, `mentioned_in_description`, `assigned_you`, `created_assigned_you`, `took_off_you`, `took`, `answered`, `commented`, `updated`, `moved`, `changed`, `blocker_closed`, `health`, `delivered` (visible work only), `created`, `restored`; and `quote` (`{ commentId, text }` or null). The words are built in the web from these (`session/for-you-words.ts`, `$localize`, in a service area so the shell, the page and delivery 5's `issues/` and `ideas/` views reach it without a door; call 39), so i18n lives in one place; MCP's text builds its English from the same shape.
- In `packages/contracts/src/for-you.ts` (zod/mini, strict objects), `mentions.ts`, and the follow and release bodies; specs beside them.
- A hidden or missing issue key on the issue routes answers 404 exactly as a missing one (`readableProject` then the issue), and these routes join the leak table.

### MCP

- **`get_for_you`** (read-only): the same read, as text ("Needs you:" and "On what you follow:", one line per issue: key, title, the sentence, the time, "waiting on your answer" where it waits). It never stamps the look or "opened", as `get_board` never stamps a visit, and a token limited to projects sees only those (it goes through `visibleProjectIds`). Yes, an assistant should read what needs its person: "what needs me this morning" is a natural question, the read is already built, and nothing it can do with it marks anything read.
- **`get_issue`** adds one line: "You follow it: you were mentioned." or "You do not follow it."
- `add_comment`, `edit_comment`, `create_issue`, `update_issue` and `post_status_update` accept the reserved form; their descriptions say to find the person with `find_users` and write `[@Name](mention:user/<id>)`. No tool to follow, release or stamp: those are the person's own acts in the app.

### What must not change

- The board's since-line, its words, its changed marks, "Next changed" and J; the board's read and its visit stamp.
- The issue page and the preview's frames, except: the follow line in the issue's header (in all three holders), the `seen` stamp (invisible), with mentions the picker in the editor and mentions drawn in the text, and with the waits delivery the quiet "Nothing to answer" beside the one comment whose mention of P still waits (`comment-entry.ts`, from the follow read's `waiting`).
- Every existing route's answer and the `issue_event` table; the description corpus byte for byte.
- No other view gains anything before delivery 5.

## Constraints

- **The initial bundle** (warning at 396 kB, about 391.8 kB used, so about 4 kB of room): the shell gains only the For you row (one entry and its glyph in the icon set), `ChangedMark` (not in `main` today), the slim top line's button and `session/for-you-probe.ts` (a signal, the `GET /me/for-you/new` call, the once-a-minute guard, the `visibilitychange` listener). Together under 1.5 kB; each delivery's PR records `main-*.js` before and after. The page (`for-you/for-you-page.ts`, its rows, its keys, the pane's host), the words (`session/for-you-words.ts`, imported only by lazy code) and the picker (inside the editor's chunk) are lazy. `scripts/initial-bundle.mjs` gains the marker `wl-for-you` (the page's host class) and `wl-mention-picker` (the picker's host class, which must be in the editor's chunk and in neither `main` nor a view's chunk). The budget is not raised.
- **Component styles under 4 kB each, a hard limit (the build fails)**: `for-you-page.ts`, `for-you-row.ts`, the picker; the follow line adds to `issue-header.ts` (check its size before and after).
- **`scripts/ui-boundaries.test.mjs`**: a new feature area `for-you/`, added to `FEATURES` (line 9); one new door, `for-you/for-you-page.ts → issues/issue-preview.ts` (the page defers the frame, as `ideas/ideas-page.ts` does); the probe, the read client and the words in `session/` (a service area, importing nothing of a feature), so the shell, `issues/` and `ideas/` reach them without a door; `for-you/for-you-row.ts` joins `STYLEGUIDE_SHOWS`. The test's own cases gain the door and a refused neighbour (another `for-you/` file importing `issues/issue-preview.ts`).
- **`scripts/tokens.test.mjs`**: no new colour token; lengths from scale tokens; no colour literal, no `::ng-deep`.
- **No counts anywhere**, and the design system corrected: `docs/design/design-system.md` principle 5 says "a personal count capped at 99+" is allowed, which the owner's rule contradicts; delivery 2a rewrites it to "Show signals that stay useful at any size: recency, a 14-day shape, the last few faces, a mark that something is new. Forbids any count or total, a personal one included ('99+'), an uncapped badge, and any counter above content." A flow checks the shell, the mark and the page's headings for digits and number words (times and keys excepted), as the prototype's `noCounts` does.
- **The visibility invariant**: nothing reaches a person past the four places, at the moment of reading. `apps/api/test/for-you-leaks.e2e-spec.ts` covers the read and the probe for: an issue in a private project P does not read; a binding removed after the event (the row gone at once); a blocker in a hidden project (no row, no sentence); an idea's delivering epic or issue in a hidden project (nothing: no row, no time, no lit mark), walked over the JSON as `ideas-leaks.e2e-spec.ts` walks it; a deleted issue; an archived project; a token limited to projects (`get_for_you`); a mention of a non-reader (no row written); a mention whose comment was deleted or edited away; a disabled person. `access-leaks.e2e-spec.ts` gains the issue routes (`seen`, `follow`, `release`) and `GET /me/for-you?project=` for a hidden key against a missing one. The specs copied for the cases are `ideas-leaks.e2e-spec.ts`, `links-leaks.e2e-spec.ts` and `planning-leaks.e2e-spec.ts`.
- **Index builds**: the new indexes on `issue_event`, `issue_comment` and `issue` are built in their migration's transaction, as wilco's migrations do (0008's note: fine at self-hosted sizes); the release notes of deliveries 1 and 4a say that a large instance can build them beforehand with `create index concurrently` under the same names, which the migration then skips (`if not exists`).
- **Migration numbers are merge order**: kysely refuses a migration older than one already run. Planned: `0017_for_you` (delivery 1), `0018_issue_mention` (delivery 4a), `0019_issue_follow` (delivery 3: `issue_follow` and `issue_seen.released_at`). A delivery whose migration would merge after a higher number renames its file to the next free number when it rebases for its merge; nothing else changes (call 53).
- **The history stays insert-only**: no new kind and no new column on `issue_event`; `apps/api/src/issues/write-path.spec.ts` (which guards writes to `issue`, `issue_event`, `issue_comment` and `issue_link` to their one path) is unchanged: the new tables are outside it, and the mention rows are written inside the comment and description transactions that already pass it.
- **Motion** only with transform and opacity, none under reduced motion; no height or layout animation.
- **The tests' ways**: web unit specs beside each part, the clock faked wherever time matters (the busy delay, the once-a-minute probe, "Waiting on your answer since"); API end-to-end specs against PostgreSQL, never sleeping: the database stamps every live row's time, so the horizon, the carry-over, `COMES_WITH` and "answered" are tested against live rows with `FOR_YOU_HORIZON` and `COMES_WITH` injected as a few seconds in the end-to-end module, and the look and seen markers moved through the test's owner connection; only the board-like "new since the look" cases use backdated rows (`via = 'import'` with a `source`, as `board-signals.e2e-spec.ts` does), where nothing needs a person, and a case proves those rows reach no one; browser flows wait for the server's answer (`waitForResponse`) or for what the page draws, never for a fixed time, and stamp what they make (unique titles per run); a builder runs its flows on its own test stack with `WILCO_E2E_SLOT` (`scripts/e2e.sh`, `e2e/playwright.config.ts`) so two worktrees never share a database; 127.0.0.1 for the test databases.

## Left to the builder

The internal names of signals, functions and private helpers (the files, routes, tables and components named here are fixed); the SQL's exact shape within the EXPLAIN target and the two drives of "The read, exactly" (fixed: Needs you from P's small sets, On what you follow from the window since the look); the i18n ids; the styleguide's samples beyond those under "Verification"; the order of a PR's commits; the exact expression of the person id in the two assignee indexes (as `old_value` and `new_value` hold it), with `occurred_at` second as stated. Anything stated exactly here is not left.

## Calls made while writing

Defaults taken where neither the owner nor the controller decided, each with its reason:

1. **Worked out at read time; no row per notification** (approach H): no writer fans out under its lock, visibility is true by construction after access changes, nothing goes stale, and the cost is bounded by the horizon and the look: Needs you grows with a person's involvement, On what you follow with the events in the projects they read since their look. The small stored facts are a look, opened and released stamps, hand follow choices and mention rows.
2. **A horizon of six weeks** for everything, one constant: it bounds the read's cost and the carry-over; a long holiday fits in it; older is in each issue's Activity.
3. **An archived project never speaks**: it is finished and read-only, and the project list already leaves it out.
4. **A deleted issue leaves the read silently**, with no "was deleted" row: the issue reads as missing for everyone but its project's Admins, and a sentence about it would be the only place it still showed.
5. **P's own token over MCP reaches P under Needs you, on an issue assigned to P or an idea P owns**: an assistant decides without P at the keyboard. Every token act is `via = 'mcp'` (corrected after the builder's check: there is no `via = 'api'`; tokens reach `/mcp` only). The prototype's rule, kept as he saw it.
6. **Link events never reach anyone; a blocker reaches only by being closed**: the board excludes links for the same reason (a link to an issue a reader cannot see); "your blocker was closed" is the one link moment that needs a person.
7. **"Answered you" is a comment right after P's own comment** (not an update): wilco has no threads; that is the nearest honest reading of a reply.
8. **A delivery reaches the idea's people only when the delivering work is done, and only work in a project they read**: the done moment is the one that needs them; the Ideas design's transparency exception reveals a hidden epic's title and nothing else, in exactly two reads, and a row with a time, an order and a lit mark would reveal its status and when it changed (corrected after the builder's check; open question 3).
9. **No "review request" kind; the sentence names the status the writer moved it to** ("moved it to Review and mentioned you"): wilco's statuses are names a project chooses, so "review" would be guessed from a word (open question 2).
10. **"With" is the same person on the same issue in the same request or the five minutes before**: the board's move and the comment are two requests today; five minutes holds the prototype's case and no unrelated one.
11. **The mark clears when the For you page is shown**, as the board's marks clear with a visit, and otherwise once every new thing was opened: a visit is a look, and what still needs him is bold on the page, where he is. (The other answer, the mark staying until every new Needs-you row was opened, is a few lines in the probe.)
12. **The probe runs on load, on navigation and on return to the tab, each at most once a minute; no timer**: a timer would cost a query per person per minute all day for a mark that can wait for the next click; server-sent events later make it instant.
13. **"Opened" is stamped by `POST /issues/:key/seen` from `issue-work.ts` when an issue is shown, with the server's `now()`**: the issue's reads stay read-only and shared with MCP, which must never stamp; the few hundred milliseconds between the read and the stamp are the board's honest limit.
14. **Follow stands on the issue header's own line in all three holders**, not in the frame's head: the header is the one renderer of the page, the pane and the modal, so the control is in the same place everywhere (consistency between views), where the prototype had it in two places.
15. **No toast after a comment in the pane**: the pane is the page's container and the page shows none; the row's own line ("You commented at 09:41") says it in place.
16. **A hand "Stop following" holds until changed by hand; Needs you still reaches**: a mute that a later comment silently undoes is the complaint the research names; a person cannot opt out of being asked or given work.
17. **An issue resolved before the horizon and not reopened is not followed**: a reporter of thousands of old issues would otherwise pay for them on every read.
18. **At most 100 rows per part**, with a sentence and no number when the read had more: it bounds the answer's size; a real morning is far below it.
19. **The words are built in the web from structured acts** (`session/for-you-words.ts`, `$localize`), MCP building its English from the same shape: i18n in one place, and the API answers data, as everywhere else.
20. **The picker is `@tiptap/suggestion` (pinned) with our own mention node**: the trigger, position and IME handling are subtle and that package is the editor's own; the packaged mention extension would be replaced in rendering and Markdown anyway.
21. **A mention of a non-reader writes no row and refuses nothing**: the text is the author's; telling the author "Olek cannot open Dispatch" in the picker is enough, and a refusal would make an assistant's comment fail for a name.
22. **No bare `@Name` turned into a mention, over any path**: names are not unique; the picker and `find_users` give the id.
23. **A description mentions only the people an edit adds**: saving a description again must not ask anyone again.
24. **Mention rows are insert-only and checked against the current text at read time**: an edit that removes a mention, or a deleted comment, stops it reaching without deleting history.
25. **`get_for_you` for assistants, read-only, never stamping**: "what needs me" is a natural question for an assistant; marking read stays the person's act. It comes with delivery 3, once the sentences have settled in the web, so its English is written once from settled words (call 55).
26. **The foot line says only Needs you and replaces the card's last-change line while it does**: what merely moved is the board's own since-line's job; two foot lines would be a box of sentences.
27. **N walks the view only, ends with a toast linking to For you, and has no button**: crossing views is For you's job; the board's header already holds "Next changed".
28. **The server orders the rows once per read; the web freezes the order for the visit**: nothing moves under the person's hand.
29. **A custom field of type user does not reach the person it names**: it is not the assignee; it can be added later as its own kind.
30. **"Answered" is any act of P's on the issue after the mention except a reorder or an import**: a status sent, a field changed or a comment are all answers; dragging a card's rank is not.
31. **Following is read by its own `GET /issues/:key/follow`**, not added to the issue's answer: the issue's contract, its specs and every view's fixtures stay as they are; the store reads it in its existing parallel batch.
32. **For you sits under "Search or jump to", above the project switcher**, as in the prototype, and as an icon button on the slim top line under 900 px: it is the person's own place, not a project's or the organisation's.
33. **For you has its own glyph** (a person with an arrow in): the prototype's review found the beacon meaning four things.
34. **A quote is at most 280 characters, cut at a word**: nothing is cut mid-word, and a long comment is read in the pane.
35. **The visit's "since" is kept in memory for the app session, like `BoardVisits`**: a return to the page keeps what it showed; a reload starts a new visit.
36. **Design system principle 5 is rewritten in delivery 2a**: the owner's rule outranks "a personal count capped at 99+"; the project list's "N assigned to you" chip is named as the one known exception until he decides (open question 4, call 49).
37. **Every comment on what P is assigned to or owns is Needs you, and every At risk or Off track update on P's idea reaches P, changed or not**: the prototype's `reach()` as he approved it (Tom's comment on Olek's idea under Needs you); the assignee is the person a comment on their work is for.

Settled after the builder's check (its "minor" points), each binding the plan:

38. **The classification is one SQL fragment** (`for-you/classify.ts`), shared by the read and the probe, with TypeScript only folding classified rows into acts; one spec runs the probe and the read over the same fixtures and checks probe = (a part has a row new since the look and not opened): two copies of the rule would drift and light the mark over an empty page.
39. **The words file is `session/for-you-words.ts`**: delivery 5's `issues/` and `ideas/` views must reach it without a feature door, and `session/` is a service area.
40. **`GET /issues/:key/follow` also answers `waiting: { commentId, since } | null`**, still one request in the store's parallel batch, and `comment-entry.ts` draws "Nothing to answer" beside the comment whose id matches: no other route tells `issue-work` which comment waits. Listed under "What must not change" as the one addition beside comments.
41. **The `issue_mention` table and its writes come with mentions in the text (delivery 4a, migration 0018)**, so that the waits delivery only reads them: the form can be written over MCP as soon as 4a merges, and mentions stored before their rows existed would never reach anyone.
42. **One property test makes `mentionsIn` agree with marked's lexer** (with the mention tokenizer) over the 106-document corpus and the new mention fixtures: a disagreement is a ghost ask or a silent miss, only ever to a reader.
43. **"With" looks back only and is decided at write time**: an assignment or move made after the comment leaves a plain comment mention (it waits); an Undo that puts a mention back into a description writes a new row (the person is asked again). Both are accepted and stated.
44. **Index shapes**: the assignee expression indexes carry `occurred_at` second, so the horizon bounds them; `issue_reporter` and `issue_assignee` carry `resolved_at` and include `project_id`, so a long-tenured reporter is read from the index alone, without heap reads for every old issue.
45. **An act on another issue (a closed blocker, finished delivering work) counts as opened by the row's own issue's `issue_seen`**; a blocker of two of P's issues is one act on each row: the row is what P opens.
46. **The probe keeps a generation counter** that the page bumps when it clears the mark, and drops older answers; its cost is stated honestly (a yes stops early, a no runs both drives).
47. **Delivery 5's views read `GET /me/for-you?project=<key>`** (the same SQL, the project as a filter, Needs you only, no cap) with their own data: each view calling the whole capped read on every load would be unthrottled, and past 100 rows a foot line would go missing silently.
48. **An act made with P's token over MCP answers a waiting mention**: by the data it is P's; the same act shows under Needs you as "You … over MCP", which tells P what was done.
49. **Principle 5's rewrite names the project list's "N assigned to you" chip as the one known exception**, and delivery 2a does not touch the chip (open question 4).
50. **Grants on `issue_seen`**: insert `(user_id, issue_id, seen_at)`, update `(seen_at)`, and update `(released_at)` with that column; the release's Undo writes `previous` back exactly, and "never moving back" holds for `seen_at` only.
51. **A page-keys spec fails when two holders claim one key**: F, R, X and N are free today by a search, and Ideas' rows take U outside `opensOnKey`, so only a spec keeps them free.
52. **A reload starts a new visit**, emptying On what you follow after F5 on `/for-you`: it matches `BoardVisits`, and consistency between views wins. If it annoys him, the other answer is to stamp the look when the page is left.

And from the plan's split:

53. **Migration numbers are merge order, renamed at rebase when needed** (planned 0017 for delivery 1, 0018 for 4a, 0019 for 3; 1 merges before 4a, whose builds overlap): kysely refuses out-of-order migrations, and tying Following to the mentions piece's merge would queue it behind the riskiest delivery.
54. **Eight deliveries in place of six** (1, 2a, 2b, 3, 4a, 4b, 4c, 5): the first cut's 2,300-, 2,800- and 2,400-line deliveries were each two reviews, against the owner's "one build, one review, one fix".
55. **`get_for_you` comes with delivery 3**, not with the read: it needs the English sentences, which settle in the web in 2a and 2b; delivery 1 is checked by its API specs alone.

## Open questions

**What gets built unless he says otherwise: each recommendation below.** None blocks the start; each names the delivery it lands in and what the other answer costs.

1. **Which mentions wait until the person acts?** (his question 3; lands in delivery 4c, one list, `for-you/waits.ts`.) Recommendation, built: the controller's rule (c). A mention in a comment waits until the person answers on the issue (a comment or a change) or says "Nothing to answer" (X, with Undo); a mention in a description, or in a comment that comes with an assignment to them, clears when opened. His worry, a question in a comment lost once opened, is what (c) keeps: it stays, with "Waiting on your answer since Friday", on the next morning too. The price is the quiet "Nothing to answer" for a mention that asks nothing ("thanks, @Anna K."). Other answers: (a) only a comment that comes with a move waits, every other mention clears when opened (loses his example); (b) every comment mention waits, including one with an assignment. Either is a one-line change of `WAITING_SOURCES` and its spec; nothing is built for this before 4c.
2. **"Moved it to Review and mentioned you" in place of "asked for your review"** (call 9; from delivery 2a on rows, delivery 5 on cards). He saw "Asked for your review · Jan S." on the prototype's card. Recommendation, built: the status's own name, because wilco has no Review kind of status and the words would be guessed. Other answer: a per-project setting naming the statuses that ask for a review, about a day in delivery 4c.
3. **Work he cannot read that delivers his idea** (call 8; delivery 1). The prototype showed Olek "Billing export is done; it delivers this idea · Fri 08:15" for an epic in a project he cannot read. The row would carry a time, an order newest first and a lit mark, so it would reveal the hidden epic's status (done) and when it changed, which the Ideas design's transparency exception does not allow ("the title, and nothing else", "in exactly two reads … Nowhere else"). Recommendation, built: work in a project the reader cannot read never reaches For you; the idea's people hear of visible deliveries only, and the hidden share stays on the idea's page. Other answer: keep the row, which needs a stated third read in the Ideas design, with no time on the row, ordered last and left out of the probe (about half a day in delivery 1 and its leak cases).
4. **The project list's "N assigned to you" chip against "no counts anywhere"** (call 49; delivery 2a). The chip ships today, capped at "99+", and principle 5 allows it. Recommendation, built: the chip stays out of this feature; delivery 2a rewrites principle 5 to his rule and names the chip as the one known exception, and its removal is its own small change when he asks. Other answer: remove the chip in 2a (the project list and its specs; about 200 lines more).

## Verification

**API end-to-end** (`apps/api/test/for-you-read.e2e-spec.ts`, `for-you-leaks.e2e-spec.ts`, `for-you-follow.e2e-spec.ts`, `mentions.e2e-spec.ts`), against PostgreSQL:
- every row of the reach table, each in its part, with its acts and quote; every "never" (own acts, system rows, rank, links, comment edits without a mention, a deleted issue, an archived project, a custom user field); the MCP exception; imported rows (`via = 'import'`) never reaching;
- the windows: new since the look; the carry-over of each Needs-you kind unopened; one opened (gone next look); a waiting mention answered by a comment, by a status change, by a field change, not by a rank; released and its undo; the horizon's edge (an act at 42 days less a second and more);
- following: each involvement row; Stop following holding through a later comment, Needs you still reaching; an issue taken off P heard once then not followed; resolved before the horizon not followed;
- order and cap: asks first, then newest; 101 rows give 100 and `older`;
- the look stamp (`least`, `greatest`), the `since` parameter, the seen stamp and its 404 for a hidden key; the probe true and false for each case above;
- mentions: rows written only for readers, not for the author, not again on a re-saved description, `source` for each "with" case; a deleted or edited-away comment stops reaching; the parser's cases in `packages/contracts/src/mentions.spec.ts` (code fences, code spans, escaped labels, malformed uuids);
- the classification: the probe and the read over the same fixtures agree (call 38); the agreement of `mentionsIn` and marked (call 42);
- the leak table and the cases under "Constraints"; `get_for_you` and `get_issue`'s line in `apps/api/src/mcp/tools.spec.ts` and `text.spec.ts`;
- the EXPLAIN target, recorded in the PR from `scripts/for-you-explain.mjs`.

**Web unit specs** (faked clock): `session/for-you-probe.spec.ts` (load, navigation once a minute, return to the tab, cleared by the page, an older generation's answer dropped, failure leaves the mark); `session/for-you-words.spec.ts` (every sentence above from its acts, the joiners, the quote's cut, a visible delivery, "You … over MCP", "You took it"); `for-you/for-you-page.spec.ts` (the states, the frozen order, an act in the pane turning a row quiet in place with each line, R, F, X, N's toast, the busy delay without a flash, 560 px); `for-you/for-you-row.spec.ts`; `shell/sidebar.spec.ts` (the row, its mark and name, the folded and slim forms, no digit); `issues/issue-header.spec.ts` (the follow line and toggle, F per holder); the editor's mention node and picker (offered, named not offered, keys, Escape keeping the text, Backspace removing the atom); `markdown.spec.ts` and `markdown-view.spec.ts` (current name, stored label quiet); `description-corpus.spec.ts` unchanged and extended.

**Browser flows** (`e2e/flows/for-you.spec.ts`, `following.spec.ts`, `mentions.spec.ts`, `foot-line.spec.ts`), at 1440, 1100 with the pane, and 390 × 844 with touch, light and dark: a second person's acts make the mark appear on navigation and on return to the tab; the page lists them in words; J walks with the pane, each row turning quiet in place; R and ⌘ Enter answer a waiting mention; X releases it, Undo brings it back; F with Undo; the next look (a new app session) keeps only what still needs the person; Olek sees only ideas and is named-not-offered in a Dispatch picker; at 390 a tap goes to the page and Back returns to the visit; no sideways scroll, no cut text, no count, focus never on the body; axe on the page, the picker and the follow line; reduced motion moves nothing.

**The styleguide**: "For you: the row" (new, opened, waiting with Nothing to answer, acted, an idea, a visible delivery, at 390) and "Mentions" (in text, a person who has left, the picker with the not-offered line), checked at 1440 and 390, light and dark.

**What a reviewer compares with the prototype** (`http://127.0.0.1:4400/notifications/`, take 1, Anna, Monday and the next morning, Tom, Olek): the row's two lines, its weights and wrapping, the parts and their headings, the pane beside, the since-line, the mark on the sidebar's row; where this design differs on purpose (the review words, the follow control's place, no toast after a comment, the mark clearing on the page, no row for hidden delivering work), the reviewer checks the design.

**The merge bar of each delivery**, fixed in its plan before the review starts: `WILCO_E2E_CHANNEL=chrome pnpm run ci` green on the branch (lint, types, unit, the API suite, the web build with its budgets, the flows, axe); the delivery's checks above written and passing; one review by someone who did not build it, at 1440, 1100 and 390 in both themes.

## Build order

Eight deliveries (call 54; the plan, `docs/superpowers/plans/2026-11-30-wilco-for-you.md`, holds their tasks and merge bars), each one build, one review and one fix, each mergeable alone with a green CI and leaving the product whole; sizes are lines changed, code and tests together. Each delivery's read has only the branches whose tables exist: delivery 1 reads assignments, reports, writings, blockers and ideas; 3 adds hand follows and stops; 4c adds mentions, waits and releases.

| Delivery | What the owner sees after it | Size (estimate) | Runs |
|---|---|---|---|
| 1. The read, the look and "opened" (API, contracts, `0017_for_you`: `for_you_look`, `issue_seen`, the indexes; the classification; `GET /me/for-you`, `/new`, the look and seen stamps; `issue-work.ts` sending the seen stamp; the import exclusion; the injectable horizon and `COMES_WITH`; the leak tests; the EXPLAIN) | nothing; opening an issue now stamps it, unseen | M to L, about 1,800 lines | first; its build beside 4a's, merged before it |
| 4a. Mentions in the text (`mentionsIn` and its agreement with marked; the editor's node through a marked tokenizer; `canonical` taught the node; `markdown.ts` drawing current names; the corpus extended; MCP's text and tool descriptions; `0018_issue_mention` and its rows) | a mention written in the stored form (by his assistant, or kept in a pasted text) is drawn with the person's current name and survives an edit; no @ picker yet | M to L, about 1,400 lines | beside 1, merged after it (it owns `COMES_WITH`) |
| 2a. For you in the shell and its page (the row, glyph, mark, probe and its generation guard; the slim top line's button; the lazy page with the two parts, rows, states and 390; Enter to the issue's page; principle 5 rewritten) | For you in the sidebar with its mark; the page saying in words what needs him and what moved; a row opens the issue's page | M, about 1,500 lines | after 1, beside 4b |
| 4b. The @ picker (`@tiptap/suggestion`, the readers offered, the people named but not offered) | @ in the description and comments, readers offered and others named | M, about 1,000 lines | after 4a, beside 2a or 2b |
| 2b. The pane on For you (the pane hosted as the issue list does, J, K, Space, R, the act lines in place, the busy skeleton) | J and K walk For you with the issue beside it; answering in the pane turns the row quiet in place | M, about 1,300 lines | after 2a, beside 3 |
| 3. Following (`0019_issue_follow` with `issue_seen.released_at`; the routes with `waiting`; the line and toggle in the header and the idea's head; F; the command verb; `get_for_you`; `get_issue`'s line) | "You follow it: …" on every issue and idea, Follow and Stop following with Undo; his assistant answers "what needs me" | M, about 1,400 lines | after 2a, beside 2b |
| 4c. Mentions reach and wait (`waits.ts` with rule (c); the mention branches of the read; the release routes; X, "Nothing to answer" on the row and beside the comment, "Waiting on your answer since"; the mention kinds in `get_for_you`'s text and "you were mentioned" in the follow line's `why`) | mentions in For you; a question in a comment waits until he answers or says there is nothing to answer | M, about 1,300 lines | after 2b, 3 and 4a |
| 5. The foot line and N (`?project=`; board card, issue list and backlog rows, Ideas rows; N and its toast; the command row; README, the design system's component table, "As built") | the board, the lists and Ideas say "Mentioned you · Piotr · 08:52" on what needs him, N to the next | M, about 1,400 lines | merges last (his decision 4); may be built beside 4c |

About 11,100 lines in all. Two worktrees at a time: 1 beside 4a, then 2a beside 4b, then 2b beside 3; 4c alone or beside 5's build. They share only `scripts/initial-bundle.mjs` markers, `scripts/ui-boundaries.test.mjs` and the contracts' index exports, which are trivial rebases. 4c and 5 both touch `session/for-you-words.ts`; 5 rebases onto 4c.

## Later

- Email and chat (phase 3): a job reading the same read "since my last letter", and quiet hours, once a per-person settings table exists.
- Server-sent events saying "something changed for you", so the mark appears without a navigation.
- A per-project choice of statuses that "ask for a review" (open question 2's other answer).
- A custom field of type user reaching the person it names.
- Following a project, an epic or a board.
- The morning letter as a second view of the same read (take 2, rebuilt from the read rather than written by hand).
- Mentions of teams, and bare `@Name` or keys turned into the reserved forms where a single match exists.

## As built

Written after the eight deliveries (1, 4a, 2a, 4b, 2b, 3, 4c, 5). Each point is a difference between this design and what was built, with the reason; the design above is left as it was written, except where the Ideas per project design asked for its wording to say "a project of kind ideas" (lines 101, 197, 199, 298 and 403).

**The read and the stamps (delivery 1)**

- **The EXPLAIN.** `scripts/for-you-explain.mjs` seeds the design's instance (300 people, 40 projects, 300,000 issues, 6,000,000 events, 400,000 comments; the person is involved in 5,208 issues, a look three days old). The first build's run, with every node timed, recorded the read at a 95th percentile of 136 ms (target 80), the probe's yes at 67 ms and its no at 75 ms (target 30), and no sequential scan of `issue_event`, `issue_comment` or `issue`. The review's two runs of that build recorded the read at 237 and 104 ms, the probe's yes at 97 and 60 ms and its no at 71 and 129 ms (95th percentile, nodes timed). Delivery 1's fix made both cheaper (statuses joined by text and hashed once, the assignee at creation read only for creations, the person's issues read once and hashed against the projects, the window's moved issues read once for drive 2 and the probe) and timed the runs with node timing off; its commit records, warm, the read's median at about 40 ms and the probe's at about 17 ms. The delivery's files hold no 95th percentile measured after the fix.
- **The probe decides each row's part from all its acts in the horizon**, as the read does, so a followed move on an ask still unopened from before the look no longer lights the mark over a page with nothing new (call 38). It reads only the person's issues with an event since the look, each over its whole horizon, with the blockers and deliveries whole; a yes costs what a no does.
- **Migration numbers.** `0017_for_you` and `0018_issue_mention` kept their numbers; following's migration is `0023_issue_follow` (not 0019), because Ideas per project (`0021`) and saved views (`0022`) merged before it (call 53).
- **`GET /me/for-you` takes `visit`** beside `since`: when the page's visit began. A Needs-you act carried over from before the look and opened since then stays in the read for the visit, so Back never loses a row the person just opened; it comes back quiet. Known limit: an act opened before the visit and opened again during it comes back quiet too.

**Mentions in the text (delivery 4a)**

- A mention inside bold, italic, struck or link text is part of that run both ways, so Ctrl+B over a sentence with a mention saves it inside the marks and opens again drawn, not kept; a code mark never takes one. `mentionsIn` reads a mention's own span first, as marked's extension does; the agreement spec holds the two together over the corpus, the mention documents and every corpus document with a mention put at the start and end of its lines.
- The editor's own clipboard carries the person in a data attribute the page never draws, so a cut and paste inside the editor keeps the mention.
- A status update's sentence on the idea's stream, its head and the Ideas rows says a mention as "@" and its label.

**The shell and the page (deliveries 2a and 2b)**

- **The mark and the probe load with the sidebar's deferred block** (`shell/for-you-mark.ts`), not eagerly: `main` grew by 1,112 bytes (342,097 to 343,209) for the row, the glyph, the slim button and the route, against 3,821 bytes with the probe in `main`. The mark appears once that block is in, a moment after the shell.
- **One key hint at a time**: with the pane open, only the pane's "J K walk" shows, not the page's "J K move, ↵ opens" beside it.
- **While the pane is docked a row keeps its line counts**: the title and the reason keep the lines they had with the pane closed, cut with an ellipsis (the whole sentence stays in the link's description), and the narrow row is chosen by the room the list has with the pane closed, so no row grows, shrinks or moves when the pane opens.
- **The desk replaced the two parts (2026-12-21).** The For you home design (`2026-12-21-wilco-for-you-home-design.md`, delivery 2) made the page one table: Needs you, the person's work in five groups and Moved on what you follow (which was On what you follow), each issue once, with the strip of what is coming above it. The ellipsis beside the pane is gone with the list: beside the pane the table folds its Plan column and, under 720 px of card, stacks each row with every word whole; the page scrolls by how far the clicked row moved, so it stays under the hand.
- **An acted row keeps its reason's room unseen** and draws what the person did over it, so it keeps its height.
- **Two holders claiming one key** are caught by `scripts/ui-boundaries.test.mjs`, which scans the app for single-letter key claims and holds them to a table (`KEY_CLAIMS`), not by a page-keys spec (call 51).

**Following (delivery 3)**

- **The follow answer carries `hand`**, the stored hand choice or null, so the toast's Undo puts back exactly the choice from before (a stop or a hand follow hidden behind a default reason was lost without it).

**The @ picker (delivery 4b)**

- The picker's panel is placed again after every change of what it lists, so as letters narrow or widen the list it stays under the line being typed.

**Mentions reach and wait (delivery 4c)**

- **A release where nothing waits answers 409** and writes nothing; two releases at once take the row's lock before the check, so the second is refused.

**The foot line and N (delivery 5)**

- **Which rows carry a line.** The design says "for as long as the card has a Needs-you item in the read". The read's Needs you also holds items opened since the look that do not wait; the line and N go by the prototype's rule: a row not opened since its newest act, or one whose mention still waits (`footsIt` in `session/for-you-words.ts`). An opened row keeps the card's last-change line.
- **Opened in the view's own frame, a line changes in place.** When the board's modal or the list's or backlog's pane (or Ideas' pane) shows an issue, at the moment the seen stamp is sent, every view's lines read before it take that issue as opened (`ForYouClient.current`): its line goes quiet, or says the wait while a mention waits, and N passes it, as For you's row goes quiet in place and the prototype's `needs()` clears it. The view's next read takes the server's word again, so an act made after the opening brings the line back. A list row whose line goes quiet loses that line's height and the rows under it move up once; the pane is open beside it then, and the row says less, not more.
- **The rows inside an issue say no foot line.** The issue's container (`issue-work.ts`) provides `FOOT_LINES` as none, so an epic's children drawn in the list's or the backlog's pane carry no line, as on the epic's own page and in the board's modal (invariant 6).
- **The sentence** is the newest run of acts by one person (so "Assigned it to you and mentioned you", two acts, is one phrase), capitalised and strong, then "· {X} · {time}" with the newest act's time; a run can join acts made at different times ("Created it and assigned it to you and set it to At risk"). Its time is said as For you's row says a wait: the clock today ("08:52"), else the app's relative words ("yesterday", "Fri 27 Nov"), where the design's examples wrote "Fri 11:30" and "since Friday".
- **The views provide their lines through an injection token**, `FOOT_LINES` (in `session/for-you.client.ts`), which the board's cards, the issue rows and the Ideas rows read for their own key, not through an input threaded through the board's columns, the backlog's lists and the Ideas groups. So `ideas/idea-row.ts` draws the line itself from the same words (`footOf`), the verb phrase strong, with the actor's face, rather than from a string input; `ideas/` still imports nothing of `issues/`. On an Ideas row the line is read after the idea's facts, not in the title link's description: the title there is a plain link, and `aria-describedby` is kept in `ui/` (`scripts/tokens.test.mjs`).
- **On an issue-list or backlog row the line wraps in whole words**, beside the pane too, as the title does: the owner's rule is whole words over rows that keep their height (2026-12-01, 2026-12-05; changed for 0.1.1, where it was one line cut with an ellipsis).
- **N sees the cards and rows loaded**: with a next page left (Show more), it can say "Nothing else needs you here." while a later page holds one; J on the board and the list read the next page first.
- **The Ideas list reads its lines by the board's own key**: beside the board by the place's key (or the organisation's as the session names it), and again by the key the board answered when they differ (an address may carry the parent project's key).
- **"Next for you" in the command menu** is offered on the board, the issue list and the backlog always, and on Ideas once its list is drawn; on the organisation's Ideas, which has no project, it stands among the workspace rows with New idea. Its key cap's hidden words, "(N on this page)", are a sentence the design's list did not have.
- **N on the backlog** goes through the rows as the page draws them (the sprints and the backlog); with the pane open, a row in another list makes that list the walk's.
- **A comma before "and" after a clause.** "Piotr closed DSP-2, which delivers this idea, and set it to At risk": a phrase ending in a clause of its own ("…, which blocked it", "…, which delivers this idea") takes a comma before the "and" after it, in the web's words and in MCP's text.
- **A quote's mention of another person** is drawn with their current name, read in the read's own snapshot among the readers of the row's project now, and with the stored words for anyone else (a person who has left, been disabled or no longer reads it), as the issue draws a mention. Before, a quote kept the stored words for everyone.
- **An idea's place on For you's row** ("in Dispatch's ideas", Ideas per project) stands on the row's first line before the time, not after the reason, where after a quoted update it read as part of the quote. Under 560 px of the list's room a long place breaks onto a second line under the key rather than run past the row's edge; the time stays whole. With the pane docked (`kept`) the place and the time take at most 40% of the row on one line, the place cut with an ellipsis as the title and the reason are and the time whole, so the title keeps its room and the row its height.
- **"Nothing to answer" wrapped to a line of its own** starts on the reason's column at 390 (it kept a 6 px start margin and stood indented).

**The bundle**

- `main-*.js` before delivery 1: 342,097 bytes (as delivery 2a measured it on deliveries 1 and 4a). After 2a: 343,209 bytes. After delivery 5: 343,467 bytes, as it stood before 5 (measured both times on this branch: delivery 5 added nothing to `main`). Of the 258 bytes between 2a's figure and 5's, Ideas per project's delivery 2 recorded 178 for its route; the rest came with the work merged between and was not measured apart. `wl-for-you` and `wl-mention-picker` are out of `main`, the picker in the editor's chunk; no zod in `main`.

**The open questions, as they stand**

1. Which mentions wait: built as rule (c), one list in `apps/api/src/for-you/waits.ts`; not decided by the owner.
2. "Moved it to Review and mentioned you" in place of "asked for your review": built, the status's own name; not decided.
3. Work in a project the reader cannot read that delivers their idea: never reaches For you; not decided.
4. The project list's "N assigned to you" chip: kept, named in principle 5 as the one known exception; not decided.
