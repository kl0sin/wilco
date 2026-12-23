# wilco: the Ideas board

Status: on 2026-11-27 the owner reviewed round four of the working prototype in `.superpowers/prototypes/ideas/` (`index.html` and `notes.md`; round two is `index-v1.html` and `notes-v1.md`) and decided: the list with the row "1. Two zones" ("it is really fine"); "Briefing" as the list's second tab and no table view; Impact and Effort visible from the start; further fields and list options added by anyone on the board; status updates optional, added from the row and from the idea's page; everyone on the board sees and edits everything, a person not on the board reads everything and edits nothing; a person's view is theirs and anyone on the board may make it the board's default; no notification when a health goes off track. This document turns those decisions into a build. Where neither the owner nor the prototype decides, the default is built and listed under "Calls made while writing" and, when the other answer would change what gets built, under "Open questions". The code was read on `docs/ideas` (`main`: links, epics and the test hardening built). Two features are being built elsewhere at the same time: filters on the backlog, and deleted issues with migration `0015_deleted_issues`; this design takes the next free migration number when it is built (`0016_ideas` if both land first) and rebases onto both. The links design (`2026-11-26-wilco-issue-links-design.md`) and the epics design (`2026-11-26-wilco-epics-design.md`) are the nearest precedents and are read beside this one; their rules hold unless this document says otherwise. The same day a builder checked this design against the code and the prototype; the corrections are made in place (the delivers rule under deletes and archives, the fields' stored roles, the update's body rule and retry, the hidden epic's title alone, the done idea's page, who adds people) and the build is planned in `plans/2026-11-27-wilco-ideas.md`.

## Intent and why

The business side of the company asks for things in sentences ("drivers can work a whole shift without signal") and wants to follow how far each one has come, without reading tickets, epics and sprints. Today that happens in a wide table in another product, grouped by stage, a column per field, wider than the screen, with counts on every group and a coloured edge on the rows that matter now; the developers then retype what was asked into the tracker. The owner's words: "On the Ideas board we put ideas and can follow progress on different things without the technical, developer view: detailed tickets, epics and so on. It is simply a list of ideas, to which we can attach epics or issues. The business says that we must build feature A and follows all progress from this view, and we developers split it into tasks on our board." He decided to build it before the service desk because it gives the business the larger first impression of wilco.

wilco already has most of what an idea needs: an issue has a title, a description, an owner (assignee), a stage (status), custom fields with history, comments, links across projects and a hand-set order; an epic has a share done. What is missing is the place: one list made for reading by people who do not plan sprints, a way to say "this epic builds that idea" and see the idea's share move, and a signed sentence on how each idea is going. This design adds those three and reuses everything else.

## Who reads it

- **The business side** (Olek B. in the prototype): reads the list every week, puts ideas in, posts a status update on the ideas he owns, comments. Often a member of no delivery project.
- **The product owner** (Anna K.): orders the list, places ideas on a horizon, takes ideas over and specifies them, makes the board's default view.
- **Developers** (Jan S., Piotr): attach the epics and issues that build an idea, post an update when their work changes its course; read the idea an epic serves from the epic's page.
- **Builders of this design**: the sections from "Data" on are written for them.

## Goals

1. One Ideas board per organisation, reached from "Ideas" in the sidebar's Workspace group, made from a new "Ideas" project template.
2. The list draws every idea as the "Two zones" row: the idea on the left (title, pitch, the owner, Impact and Effort in fixed slots, any further shown field), its state as a zone of its own on the right (the health at one x down the list, the delivery share as a thin bar with "37% done, from 27% a week ago", who said the latest update and when, the sentence, and Update on every row that can take one).
3. Anyone on the board posts a status update (a health, and a sentence if there is something to say) from the row and from the idea's page; the newest one is the idea's health everywhere.
4. Someone on the board attaches epics and issues of any delivery project to an idea; the idea's share counts every issue under those epics and every issue attached on its own, once each, across projects, and moves as their statuses do.
5. Anyone on the board adds a field and edits the options of the board's list fields; the field shows on the list at once.
6. A person's columns, grouping and sort are theirs and kept on the server; anyone on the board makes their view the board's default; anyone goes back to it.
7. Filters (Horizon, Health, Owner, Area, Segment, and the board's other fields under "More") in the address; a Showing line that says what is shown in words.
8. "Briefing", the list's second tab: the week as a short written update in the list's own groups.
9. The idea's page: the pitch large, why it matters, the share and the latest update under it, Status updates, Delivered by, comments, a quiet history, Details.
10. An epic's or issue's page names the idea it delivers in one line under its title.
11. Transparency: everyone in the organisation reads the board; a reader who may not open a delivery project still sees an idea's share and the names of the epics that deliver it, and nothing more of that project.
12. REST and MCP say the same with the same rules; MCP clients read the board and post updates.
13. Nothing of Ideas enters the initial bundle beyond the shell's share: the sidebar's entry and its glyph, the session's `ideasBoard`, and the switcher's and the current-marking's reads of its key (about 1 kB).

## Non-goals

A second Ideas board in one organisation (the cost is under "What an idea is"). Votes on ideas. A notification of any kind (an off-track health, a new idea, a mention). Undo of a field's value, of a new idea or of an attach beyond what this design names. Filtering, sorting or grouping the delivery projects' issue lists by custom fields. Writing custom field values over MCP (see "Later"). Importing ideas from the old product. A per-person setting for the filters (they stay in the address). Ideas on boards or in sprints. A "stale" mark on an old update.

## Anti-goals

- Scoring formulas (impact over effort as a number) and any rank computed from fields: the order is set by hand.
- Timelines and Gantt charts: Start and Target are fields said in words ("by the end of January, in two months"). A horizon (now, next, later) shown as groups is a grouping of a list, not a roadmap chart, and the product specification says so (edited with this design).
- A table view, in any width: the row is the one shape of an idea on the list.
- Per-field or per-idea permission: on the board edits everything, off the board reads everything.
- A saved-views manager: one view per person and one default; a link with filters is the saved view.
- Totals and counts anywhere a person reads: no number of ideas on a group, a tab or the Showing line, no three-part tally, no "12 of 30". A share and a few words.
- A coloured side edge, band, gradient, glow or tinted row or card for "now", for a health or for anything else; "Now" leads because it is the first group, its name in the display face.
- A box inside a box; heavy outlines; a placeholder word ("Set", "None", "No update") drawn at rest on a row.
- Orange anywhere except where something is about to happen (the main action New idea, a drop target, a field's caret).
- Anything that snaps, jumps, flickers or drops focus to the body; motion other than transform and opacity.

## The owner's decisions

1. The list's row is "1. Two zones" (2026-11-27). "2. A latest line" is not built.
2. Briefing is the list's second tab; no table view (2026-11-27).
3. Impact and Effort are in the board's default view; further fields are added by anyone on the board and shown on the list; list fields' options are edited the same way, so a team that wants an "Urgent" horizon adds it (2026-11-27).
4. Status updates are optional, posted from the row and from the idea's page; a change of health alone is an update (2026-11-27).
5. Everyone added to the board sees and edits everything; activity is logged; no per-field permission; anyone on the board adds people to it (the approved prototype: "You can read everything here; anyone on the board can add you to change it."; its notes: "The roles are gone; the one switch left is on the board or not"). A person not on the board reads everything and edits nothing. A reader outside the delivery projects sees an idea's progress and the names of the epics that deliver it ("we bet on transparency for now; rules we may add one day if needed") (2026-11-27).
6. A person's columns, grouping and sort are theirs and kept; anyone on the board may make their view the board's default ("an admin does not decide for everyone; that will be fair, I think") (2026-11-27).
7. No notification when a health goes off track ("the list is enough for now, we have no notifications") (2026-11-27).
8. Being explored separately: a preview of an issue without leaving a list (a side panel or a dialog). This design does not decide it: opening an idea navigates to its page, and "The preview's hook" names the one place a preview would replace.
9. Standing rules: consistency between views is a hard rule; no totals; no coloured edge, band or tint; no box inside a box; writing fields show focus with the caret alone; orange only for what is about to happen; light and dark; 390 px; reduced motion; nothing that looks like a prototype.

## What the code has today

Read on this tree; each point decides something below.

- **Templates.** `projects/templates/template.ts` has types and statuses only, no fields; `TEMPLATES` is `{ software, simple }` and `templateNameSchema` is `['software', 'simple']`. The template is used once, at create (`ProjectService.create`), and **not stored**: no column says what a project was made from, so nothing can find "the Ideas project" today. `scripts/templates.test.mjs` keeps the new-project page's copy (`projects/templates.ts` in the web) in step with the API's templates.
- **Types.** `issue_type.icon` is checked to `task`, `bug`, `epic` (0008); `level` is `epic` or `standard`.
- **Statuses** have a category (`todo`, `in_progress`, `done`) and a palette colour; a category changes only while no live issue uses the status. `resolved_at` is set on entering the done category, cleared on leaving it, kept between two done statuses. A transition takes an optional `note` (2,000 characters), stored in the `transitioned` event's `meta.note`.
- **Visibility and roles.** `project.visibility` is `organisation` or `private`. `projectRoleOf`, `defineAbilityFor`, `visibleProjectIds` and `readersOf` say one rule four times: an organisation Owner or Admin is project Admin everywhere; an organisation Member is a project **Member** of every `organisation` project and reads a `private` one only with a binding (Viewer, Member or Admin). So neither value gives "everyone reads, only the board writes". A Viewer reads and cannot comment.
- **Custom fields** are the organisation's (`custom_field`: name unique per organisation among active fields, type `text | number | date | checkbox | select | multi_select | user`, up to 50 options `{ id, label, color, retired }`, never deleted, only retired), defined by `defineFields` (organisation Owners and Admins) through `CustomFieldService`, and switched on per project in `custom_field_project` (`enabled`, `required`, `type_ids`) by a project Admin through `ProjectSettingsService.setField`. Values live in `issue.custom_values` (jsonb, keyed by field id); every change writes a `field_changed` row with the field id as `field_key`, the values and their displays, read back with the field's current name. The issue page edits them in the Details rail (`custom-field-property.ts`). MCP `get_issue` prints them; **MCP `update_issue` cannot write them** (`updateIssueInput` has no custom values).
- **Links** (`issue_link`, 0013): kinds `blocks`, `duplicates`, `relates`, five wordings; one live link per pair (`issue_link_pair`); cross-project; `update` on both ends to link or remove; a link to an issue the reader cannot see is not listed anywhere, not in history, not in a refusal; link events are left out of board cards, the project list's activity and Undo.
- **Epics and shares** (0014): `parent_id` same project, `children` counts on an epic (`issueSchema.children`), `epic-share.ts` in the web: floored, a non-zero share never 0 %, 100 % only when all are done, "No issues yet".
- **Comments** (0012): `issue_comment` with `author_id`, `body` (a live body is non-empty, a deleted one is `''`), `version`, `edited_at`, `deleted_at/by`; a deleted comment is final (trigger); events `commented`, `comment_edited`, `comment_deleted` name the comment; the writer edits, the writer or a project Admin deletes; comment events are left out of board cards, the project list's activity and Undo; a comment does not change the issue's `version` or `updated_at`.
- **The issue list** (`GET /projects/:key/issues`) filters by built-in fields only (`issueListQuery` is strict: status, type, assignee, priority, label, epic, sprint, text), has **no sort parameter** (open first, then rank; cursor `[done, rank]`) and no grouping. A list row (`issueListItemSchema`) carries no custom values, no description and no rank.
- **Per-person state**: `board_visit` (0010) is the precedent of a per-person, per-project row with column grants; the backlog's view and folds are kept per browser.
- **The shell**: the sidebar's Workspace group is static (`organisationLinks`: Projects, People, Organisation and the MCP connection page); the project switcher and the Projects page list every project the person reads.
- **Budgets**: initial bundle warning at 396 kB (about 393 kB used), component styles 4 kB (error); `scripts/tokens.test.mjs`, `scripts/ui-boundaries.test.mjs`, `scripts/initial-bundle.test.mjs`, `issues/write-path.spec.ts`, the grants test and `db/role-guard.ts` guard what they guard.
- **The demo seed** (`scripts/demo-seed.mjs`) writes through the public API only, as six invented people, at the moment it runs.

## What an idea is

**An issue of the type "Idea" in the organisation's one Ideas project**, made from a new template `ideas` and marked as such by a new column, `project.kind = 'ideas'`. The prototype's notes argued this; the code confirms it, with two corrections: the project's kind must be stored (the template is not), and "not on the board" needs one new visibility value (below).

What comes free with an issue: the title, the description (the pitch and why it matters), the stage as the status with its history, the owner as the assignee, "Raised by" as the reporter, custom fields with history and the rail that edits them, comments with their rules, links across projects, the hand-set order (rank) for "Our order", the command menu's search, history over every channel, MCP's reads. What a separate `idea` table would cost: its own comments, history, permissions, fields, search, MCP commands and import, which is every feature wilco has built, twice. A project of its own also keeps ideas out of the delivery projects' boards and backlogs.

- **One per organisation, for now.** A partial unique index allows one project of kind `ideas`, archived or not: an archived board is unarchived, never replaced. While it is archived, `/ideas` says "The Ideas board is archived." and, to its Admins, links to its Settings › General, where Unarchive is; everyone else reads "An Admin of Ideas can unarchive it." A second (one per product line) would cost: dropping that index, a board key in the Ideas address (`/ideas/:key`) and in `GET /ideas`, the sidebar entry becoming a short list, the delivers rule unchanged (it already names "a project of kind ideas"), and the default view per board, which the view table already keys by project. About three days; nothing here has to be undone for it.
- **Created** by an organisation Owner or Admin (today's `create` on Project), from the new-project page's third template "Ideas" while no Ideas project exists, or from "Start the Ideas board" on `/ideas` when there is none. Key `IDEA` and name "Ideas" are proposed and editable as for any project. A second create answers 409 `ideas_board_exists`.
- **What the kind decides**, and nothing else: the template it was made from; that only its issues can be delivered by other work and take status updates; that it is left out of the project switcher and the Projects page (it is in Workspace); that its backlog and board addresses lead to `/ideas`; that its issue page lazily adds the idea's sections. Its Settings (types, statuses, workflow, fields, members, changes) are a project's Settings, reached from a quiet "Settings" in the Ideas header for its Admins. Its plain issue list (`/projects/IDEA`) stays, as "every idea, as a plain list", reached from the Shipped and Not doing groups' "Older ideas".

### Stages and their plain names

The template's statuses, one name each, used everywhere (groups, Details, the briefing, the adder, toasts, history, MCP):

| Status | Category | Colour token | What it says on a group |
|---|---|---|---|
| New, waiting to be looked at | `todo` | `st-todo` | Nobody has placed these yet |
| Being worked out | `todo` | `st-review` | Talking to customers before anyone builds |
| Being built | `in_progress` | `st-progress` | The work is under way in the delivery projects |
| Shipped | `done` | `st-done` | In customers' hands |
| Not doing | `done` | `st-closed` | Decided against, with the reason |

Transitions `any`. An Admin of Ideas may rename, add or reorder statuses in Settings as in any project; every page reads the names from the project, never from this table. The words of a done idea are the `note` of the newest transition into its current done status, signed by whoever moved it and when. Every stage change of an idea goes through the move panel the issue page already uses for a transition (`issues/move-panel.ts`), never a second prompt. Moving to "Not doing" opens it with its note labelled "Why not? Everyone on the board reads this." and required: the panel gains one input, `noteRequired`, which keeps Move unavailable while the note is blank and says "Write why first" once if Move is tried (the panel's first required note; today a note is always optional there). Moving to "Shipped" opens it with the note labelled "What changed for customers?", optional. The server requires nothing new: a note is optional on every transition, as today, so an API or MCP caller may move an idea to Not doing without one, and the row then says "Not doing" with no reason. No new field.

### The idea's own fields

Built in (the issue's own): the title; the description, whose first paragraph is the **pitch** (derived on the server in `ideas-rows.ts` with the description's own Markdown parser: the first top-level block if it is a paragraph, its text with marks dropped, at most 280 characters; when the first block is a heading, a list or code, or the description is empty, the pitch is empty and the row shows the title alone) and whose rest is "Why it matters, and for whom" on the page; the status as the stage; the assignee as the owner; the reporter as "Raised by"; "Last comment" (when, never how many: the time of the newest `commented` event of a live comment whose `health` is null, so neither a status update nor a deleted comment counts) and "Updated" (the issue's `updated_at`). Derived, never stored: Health (the newest status update's), Latest update, Delivery (the share).

The template's custom fields, created as organisation fields and switched on in Ideas for the type Idea, each with its **role**:

| Field | Role | Type | Options, in order | Drawn |
|---|---|---|---|---|
| Horizon | `horizon` | select | Now, Next, Later (option roles `now`, `next`, `later`) | the list's groups by default; "Not placed" when empty |
| Impact | `impact` | select, look `scale` | very low, low, medium, high, very high | five upright ticks filled to the level, then the word |
| Effort | `effort` | select, look `scale` | very low, low, medium, high, very high | as Impact |
| Category | `category` | select | Quick win, New feature, Large bet, Unblocks the team | a quiet outlined chip |
| Confidence | `confidence` | select | Low, Medium, High | the word |
| Area | `area` | select | none at first | the word |
| Customer segments | `segments` | multi_select | none at first | the words joined |
| Customers | `customers` | multi_select | none at first | the words joined |
| Goal | `goal` | text | | the text, one line |
| Start | `start` | date | | "26 Oct" |
| Target | `target` | date | | "29 Jan"; on the page "by the end of January, in two months" |

Area, Customer segments and Customers start with no options, and each board adds its own through the field's Options (`PATCH /ideas/fields/:id`). A template must not carry one company's vocabulary: until 0.1.1 Area and Customer segments came with the demo company's areas and segments (Driver app, Billing, Parcel carriers, Pharma), and the first company that started a board saw a logistics firm's words in its own fields. Boards made before 0.1.1 keep the options they have. The demo seed adds its areas and segments to the board itself, before it sets the ideas' values. A **scale** is a select field drawn as ticks: as many ticks as the field has active options, filled to the chosen option's position among them, the option's label beside them in lower case. The look is per project, a new nullable column `custom_field_project.look` (`'scale'` or null), set by the template for Impact and Effort; it cannot be chosen from "Add a field" in this design.

**Roles.** Anyone on the board may rename these fields and their options, so nothing finds a field or an option by its name. The template stores what each field is for in a new nullable column `custom_field_project.role` (the eleven values above, unique per project while set), and what each Horizon option is for in `custom_field_project.option_roles` (a jsonb object from the option's id, which the server generates, to `now`, `next` or `later`). Both are set once by the template and changed by nothing in this design; a field added from the board has no role. Every place that needs a particular field or option reads the role: the Horizon groups and Briefing (`horizon`, and its option roles for the group sentences and Briefing's sections), the default view's Impact and Effort, the page's "Raised by … for parcel carriers" (`segments`), "the Target in words" (`target`), and the Details order (the roles in the order of "The web: the idea's page"). A field whose role is retired or switched off is simply absent wherever it was read: Briefing then groups by stage, the Raised-by line ends after the name, the share line leaves out the target.

**Names.** The template always creates its own eleven fields and switches them on in Ideas only, so none of them is shared when the board is made and the board changes their options from the start. When an active organisation field already has a template field's name, whatever its type, the template's field is named "<name> (Ideas)" (and "<name> (Ideas 2)" on, if that is taken too); nothing is reused.

### The delivers link

A fourth stored link kind, `delivers`, read as two new wordings: `delivers` from the delivery end and `delivered_by` from the idea.

| Wording (`as`) | Words | Stored `kind` | `from_issue_id` | `to_issue_id` |
|---|---|---|---|---|
| `delivers` | Delivers the idea | `delivers` | this issue (an epic or issue of a delivery project) | the idea |
| `delivered_by` | Delivered by | `delivers` | the other | this issue (the idea) |

Rules, checked by `LinkService.add` after both issues are read and visible (the links design's steps 1 to 5), before the pair's existing link:

1. The `to` end is an issue of the Ideas project (any type, so an Admin's added type still works); the `from` end is an issue of a project that is not of kind `ideas` (else 422 `validation_failed` with `{ other: 'not_idea' }` or `{ other: 'is_idea' }` from whichever end the request named).
2. **One idea per delivery issue, among live ideas.** Under a lock on the delivery issue (`select … for no key update` on its `issue` row, taken before the pair's link is read, so two attaches of one epic run one after the other), the service counts the issue's live `delivers` links whose idea is live (`deleted_at is null`). One already: 409 `delivers_another` with that idea's key and title, which the caller may read since every organisation member reads the board. There is no unique index: a link whose idea was deleted stays (the deleted-issues design keeps links on delete and refuses their removal meanwhile, `link_not_found`), so an index would tie the epic to an idea nobody can see.
3. **The epic rule.** A standard issue whose live parent epic delivers a live idea other than this one is refused: 422 `validation_failed` `{ other: 'epic_delivers' }` with that idea's key and title ("DSP-221 is in an epic that delivers “Customers see a live arrival window”."). Attaching it to the idea its epic already delivers is allowed and changes nothing in the share (each issue once). The rule is checked only at attach: a later parent change (an issue moved into an epic that delivers another idea, or an epic attached after its child was) can make an issue count in two ideas' shares. That is accepted and said in the "Delivered by" lead's tooltip; nothing refuses a parent change because of an idea.
4. **Which link counts.** Restoring an idea never refuses, so an issue can have more than one live link to a live idea (its epic was attached elsewhere while the first idea was deleted, then the first idea was restored). Then only the **newest** live link to a live idea counts (by the link's `created_at`, then its id): in the shares, in `issueSchema.delivers` and in rule 2's `delivers_another`. The older ones are inert (listed on neither page, counted nowhere) until the newer link is removed, when the next newest counts again. Nothing is rewritten on restore.
5. **Archived ends.** Work in an archived delivery project keeps counting in the share. The links' rule refuses a link change when either end's project is archived (409 `project_archived`); for `delivers` one exception, named in `LinkService.remove`: when only the delivery end's project is archived, the link may be removed from the idea's side, with `update` on the idea only (the delivery issue cannot be changed while archived, and the idea's people must be able to say "this is not ours any more"). Attaching work of an archived project stays refused. An archived Ideas board refuses every link change on its ideas, as any archived project.

Every other links rule holds: one live link per pair, `update` on both ends (except rule 5's removal), both histories get `link_added`/`link_removed`, no version change, no loop walk (only `blocks` walks), Undo after a remove is a plain link again.

Where it shows: on the idea's page under "Delivered by" and in the share; on the delivery issue's page as one line under the title, "Delivers the idea [title]" linking to the idea; in MCP. `issueSchema.delivers` is the issue's **own** counting link only: a child of an attached epic has none and its page draws no line (its epic's page does). Not in the issue page's "Linked issues" section (both wordings are left out of its groups, since the two places above draw them), not in the link picker's wordings (attaching is done from "Delivered by"), not on board cards.

### The share

For an idea, the **delivery set** is: every live (not deleted) issue at the `from` end of a counting `delivers` link to it (live, and the issue's newest live link to a live idea, rule 4), of standard level; plus every live child of standard level of every live epic at the `from` end of such a link (the epics read rule: the parent a live epic). Each issue once, whatever the number of ways it is reached, in whichever project. An attached epic counts its children, never itself.

Counted by category in one grouped query: `todo`, `inProgress`, `done`, and `doneWeekAgo` = issues of the set with `resolved_at <= now() - interval '7 days'`. The server turns them into whole percentages by `epic-share.ts`'s rule (floored, a non-zero share never 0 %, 100 % only when all are done), moved to `packages/contracts/src/ideas-view.ts` as `shareOf` so the epic page, Ideas and MCP use one function; for an idea the counts never leave the server (see the exception).

| Delivery | Words on the row and the page |
|---|---|
| Nothing attached | nothing on the row, except "Nothing attached yet" on an idea in the in-progress stage ("Being built"), the developers' cue; the page says "Not in delivery yet: someone on the board attaches the work that builds it." |
| Attached, the set empty, or nothing in progress or done | "Not started" in `--text3` |
| In progress, nothing done | "Started", the bar's in-progress part only on the page |
| Some done | "37% done" |
| All done | "Delivered" |

**"From 27% a week ago"** is the share of today's delivery set that was already done seven days ago and has stayed done since: `floor(100 × doneWeekAgo / n)` by the same rule. It is shown only when it is above 0 and lower than today's share: never "from 0% a week ago" (a board younger than a week, or everything finished this week, says "37% done" alone), never an equal or higher figure. It is honest in one stated sense: it measures progress on the work as it stands today by each issue's `resolved_at`, so work finished before this week counts as done a week ago whenever it was attached (an old done epic attached on Monday raises the figure a week ago too), an issue that is not done today never counts, and an issue that was reopened and finished again within the week counts as not done then (its `resolved_at` is this week; conservative). It is not "the number this page showed a week ago", which would need the set's membership a week ago (from link `created_at`/`removed_at` and `parent` rows) and the statuses then; that costs a history walk per issue and is not worth it for a "how is it moving" phrase. It is affordable: one more filtered count in the same query, no history read. The tooltip of the phrase (its `title`) says "Of the work attached today, 27% was done a week ago."

### The transparency exception, exactly

With the visibility below, every organisation member reads the board, so the only readers who may not open a delivery issue are people outside a **private** delivery project and tokens whose project limit leaves that project out. For them, and for the idea's delivery only, the links' rule "a link to an issue you cannot see does not exist" gives way:

| Revealed to a reader who cannot read the delivery project | Not revealed |
|---|---|
| The idea's share, counted over the whole delivery set, visible or not, answered as whole percentages (done, in progress, done a week ago), never as counts | Counts of hidden issues, epics or links |
| For each hidden attached **epic**: its title, and nothing else (the owner's words: "the names of the epics that deliver it") | Its own share, key, project, colour, status, assignee, children, dates, description, history, address |
| That hidden attached **issues** exist, as one line "and other work you cannot open" (no number; a call, see "Calls made while writing" 7) | Their titles, keys, projects, statuses |
| | The hidden link events in the idea's Activity (they stay hidden, as the links design says), the picker, refusal bodies and timing, the audit log |

Counts would leak more than percentages do: an idea's counts minus its visible items' counts give the hidden ones exactly. So for ideas the API answers shares, not counts, to everyone: `ideaShareSchema` is `{ attached, empty, done, inProgress, doneWeekAgo }` in whole percent, computed on the server by `shareOf` (floored, a non-zero share never 0 %, 100 % only when all are done). A visible delivery item keeps its usual fields (an epic's `children` counts, as the epic page has them), because the reader may open it. **The true limit**: whole percentages beside a visible epic's counts can imply small hidden counts (an idea at 50 % done with one visible epic at 1 of 2 done, and nothing else visible, says the hidden work is as done as the visible), so the exception reveals the share's arithmetic and is accepted as such; it never reveals a hidden issue's identity, title or state. This applies in exactly two reads: `GET /ideas/:key` (the idea's delivery) with the list's per-idea share in `GET /ideas`, and MCP's `get_issue` and `list_ideas` for an idea. Nowhere else: `GET /issues/:key/links` on an idea lists only visible ends, and the delivery issue's own page needs a read of its own project. The hidden epics are read by one statement that selects only their `title` (and, for the idea's share, every hidden issue's category inside the one grouped count), without the `visibleProjectIds` filter and without `allowed(read)` (which would correctly refuse them and fail as `drifted`); every other read of the idea keeps both. Two tests: one walks the answer's JSON and fails on any key, project name, status, id or count of a hidden row; one compares the whole answer for a reader without Dispatch on a fixed fixture with the exact JSON expected.

### Status updates

**What one is.** A signed entry of its own kind on an idea: the health at that moment (On track, At risk, Off track), an optional sentence or two, by a person, at a time. The newest live one is the idea's health and the list's state; all of them, newest first, are the idea's Status updates; each is one quiet line in the history. A health alone is an update and reads "Set to Off track". Nothing else sets the health. Deleting the newest falls back to the one before; with none, the idea has no health ("No update yet"). Nobody is expected to post; nothing turns grey with age; each update says its day.

**The model: a comment with a health.** `issue_comment` gains `health`; a comment whose `health` is set is a status update. Argued against the other answer, a field change with a note (a "Health" select field whose `field_changed` rows carry the sentence in `meta`):

- History is insert-only (0003's trigger and grants). A field change cannot be edited or deleted, but the owner's prototype and the comments' rule give the writer an edit and a delete; a field row would make "edited" and "deleted an update" impossible or a second mechanism.
- A field would be editable by everyone on the board (the fields' rule) from the rail and the list, so the health could change with no sentence and no signature beside it, which is what the row's state zone says it never does.
- A comment already has the author, the time and channel (its event), its own version and `edited_at`, the delete that leaves a line, the events left out of board cards, the project list's activity and Undo, and MCP's comment commands. The update reuses all of it; the only new thing is one column and a filter.
- The health is read from the newest live update, never stored twice, so the list cannot disagree with the stream.

The newest live update is the one whose `commented` event is newest (`occurred_at`, then the event id); the comment's own id is not used for the order, because a client may send it. `issue_comment_updates` (on `issue_id`, live updates only) finds an idea's live updates, and the lateral orders them through `issue_event_comment`/`issue_event_issue` by (`occurred_at`, event id); an idea has tens of updates, so that sort is small, and the board read's `EXPLAIN` on 1,000 ideas is recorded.

**The body.** An update's sentence is **plain text**, not Markdown: trimmed, at most 2,000 characters, `''` allowed (a health alone), and drawn as text with its line breaks kept on the row (cut at two lines), in the stream and in Briefing alike. The rule is the same on post and on edit: `PATCH /comments/:id` and MCP `edit_comment` read the comment first and check an update's body by `updateBodySchema` (the post's rule), a comment's by `commentBodySchema` as today, so an edit can never make an update 50,000 characters of Markdown.

**A retry.** A post with an id already used counts as a repeat, answered 200 with the stored update and nothing written, only when that update is still live (`deleted_at is null`), on the same idea, by the same author, with the same health and the same body. Anything else with that id, a deleted update included (a health-only update has body `''`, as a deleted comment has, so the comments' "a deleted body is never a body sent" does not hold for updates), answers 409 `id_conflict`.

Edit and remove work as comments do: the writer edits the sentence of their own update and it shows "edited" (the health is fixed once posted: a new health is a new update, so the course reads straight down); the writer, or an Admin of the board, deletes it, which leaves "Olek B. deleted an update" in the stream. This is deliberately not "everyone edits everything": a field is the board's shared record, an update is a person's signed word. The toast's Undo after posting deletes the update the same way, so the stream keeps that line: history in wilco is append-only, and the course of an idea should say that someone took a word back.

Only an idea takes updates: the service refuses one on an issue of another kind (422 `validation_failed` `{ key: 'not_idea' }`). An update does not change the idea's `version` or `updated_at`, as a comment does not.

## Approaches considered

**What an idea is.**

A. An issue of type Idea in one project of kind `ideas` (chosen, above).

B. A new `idea` entity with its own table. Every feature an idea needs (comments, history, fields, permissions, search, MCP, order) would be built a second time. Rejected.

C. Ideas as epics of a delivery project with a flag. An idea spans projects and belongs to none; the business would land in a delivery project's backlog and board, which is what the owner wants them kept out of. Rejected.

**Who is on the board.**

D. A third visibility value, `organisation_read`: every organisation member reads the project as a Viewer, and an explicit binding (Member, Admin) puts a person on the board (chosen). It is a value of a setting that exists, spoken by the four functions that already say the rule together; nothing new to keep in sync when people join.

E. A `private` Ideas project with a Viewer binding for every organisation member. Bindings would have to follow every person who joins, is disabled or rejoins: a sync job that drifts. Rejected.

F. An `organisation` Ideas project. Everyone is a Member, so everyone is on the board and "not on the board" does not exist, which the owner's decision keeps. Rejected.

**Status updates.** G, a comment with a health (chosen); H, a field change with a note (rejected); both argued under "Status updates".

**How the list reads.**

I. One read of the whole board (every open idea and the done ones of the last 90 days, at most 1,000 open), with each idea's state; filtering, grouping and sorting in the browser by one pure module that MCP's `list_ideas` uses too (chosen). An Ideas board holds tens of ideas, the prototype's worst case sixty; changing the view then sends nothing, groups are exactly their ideas, and "Show more" inside a group shows what is already there. Past 1,000 open ideas the answer says `truncated: true` and the list says "This board has more open ideas than the list shows at once; the plain list has them all." with a link to `/projects/IDEA`. That is the known ceiling, named in "Later".

J. Filtering, sorting and grouping by custom fields on the issue list API, paged per group as the epics' backlog is. It is the general feature, and it would cost a sort parameter, a cursor per sort, a group parameter, per-group paging and a query plan per custom field (jsonb paths, an index per field once measured slow), to serve a list that fits in one answer. Rejected for Ideas; it stays the delivery lists' feature for later.

**Where views are kept.** K, a row per person per board and one default row on the server (chosen, below); L, the browser, as the backlog's view is: a board default that everyone opens on needs the server anyway, and the owner wants a person's view to follow them. Rejected.

## The design

### Data

**Migration** `0016_ideas` (the next free number when built), added to `migrations/index.ts`:

```sql
-- What a project is for. Delivery projects are today's; one Ideas board per organisation.
alter table project add column kind text not null default 'delivery' check (kind in ('delivery', 'ideas'));
create unique index project_one_ideas on project (org_id) where kind = 'ideas';

-- Everyone in the organisation reads; only the people bound to it change it.
alter table project drop constraint project_visibility_check;
alter table project add constraint project_visibility_check
  check (visibility in ('organisation', 'organisation_read', 'private'));

-- The idea's glyph.
alter table issue_type drop constraint issue_type_icon;
alter table issue_type add constraint issue_type_icon check (icon in ('task', 'bug', 'epic', 'idea'));

-- A field drawn as a scale on this project's lists (set by the template; nothing else writes it yet).
alter table custom_field_project add column look text check (look in ('scale'));
-- What a template field is for, and what each Horizon option is for (set by the template; nothing else writes them).
alter table custom_field_project add column role text check (role in
  ('horizon', 'impact', 'effort', 'category', 'confidence', 'area', 'segments', 'customers', 'goal', 'start', 'target'));
alter table custom_field_project add column option_roles jsonb;
create unique index custom_field_project_role on custom_field_project (project_id, role) where role is not null;

-- Work that builds an idea. "One idea per issue" is the service's rule under a lock (only live ideas count), not an index.
alter table issue_link drop constraint issue_link_kind_check;
alter table issue_link add constraint issue_link_kind_check
  check (kind in ('blocks', 'duplicates', 'relates', 'delivers'));
-- An idea's delivery, by the idea; and an issue's own delivers links, by the issue.
create index issue_link_delivers_to on issue_link (to_issue_id)
  where kind = 'delivers' and removed_at is null;
create index issue_link_delivers_from on issue_link (from_issue_id)
  where kind = 'delivers' and removed_at is null;

-- A status update is a comment with a health. A live update may have no text; a deleted one keeps its health so the stream can say what was deleted.
alter table issue_comment add column health text check (health in ('on_track', 'at_risk', 'off_track'));
alter table issue_comment drop constraint issue_comment_check1; -- the body rule of 0012, by its generated name (checked at build time)
alter table issue_comment add constraint issue_comment_body
  check (case when deleted_at is null then (body <> '' or health is not null) else body = '' end);
create index issue_comment_updates on issue_comment (issue_id)
  where health is not null and deleted_at is null;

-- A person's view of a board, and the board's default (user_id null).
create table board_view (
  project_id uuid not null references project(id),
  user_id uuid references "user"(id),
  columns text[] not null check (cardinality(columns) <= 60),
  group_by text not null,
  sort_by text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid not null references "user"(id),
  unique nulls not distinct (project_id, user_id)
);
revoke insert, update, delete, truncate on board_view from <app>;
grant insert (project_id, user_id, columns, group_by, sort_by, updated_by) on board_view to <app>;
grant update (columns, group_by, sort_by, updated_at, updated_by) on board_view to <app>;
grant delete on board_view to <app>;
grant insert (health) on issue_comment to <app>;
```

Notes for the builder, each exact:
- The two `drop constraint` names are generated by PostgreSQL in 0003, 0008, 0012 and 0013; read them from the catalogue when writing the migration and name the new checks explicitly. No check on `health` after a delete is needed: 0012's trigger already makes a deleted comment final.
- `health` is a column grant on insert only: an edit never changes it (the service writes `body`, `version`, `edited_at` only). `custom_field_project` already has a table-level INSERT (0008), so `look`, `role` and `option_roles` need no grant, and its UPDATE list stays `enabled, required, type_ids` (nothing updates the three new columns). The grants test gains `'health'` in `issue_comment`'s INSERT list and a `board_view` entry with the lists above. `role-guard.ts` is unchanged: its delete check names a fixed list of tables whose rows history points to, and `board_view` stays off that list on purpose (a reset deletes a person's row: a preference, not a record).
- `board_view.columns` holds column ids: the built-ins `health`, `update`, `delivery`, `owner`, `stage`, `raised`, `comment`, `updated` and `field:<uuid>`; `group_by` is `stage`, `owner`, `health`, `none` or `field:<uuid>` of a select or person field; `sort_by` is `rank`, `health`, `delivery`, `update`, `title`, `updated` or `field:<uuid>`, each with the direction the Sort menu gives it (below), and `field:<uuid>:reverse` for a field's other direction.
- **A stored view never breaks the list.** On write the service refuses only malformed ids (422); ids of fields that are not shown in Ideas (unknown, retired, switched off) are dropped silently and the answer is the view as kept, so a page loaded before an Admin retired a field still saves. On read, a column id of a field not shown is skipped; a `group_by` naming such a field falls back to the board default's group, else `stage`; a `sort_by` naming one falls back to `rank`. Nothing is rewritten in the table, so a restored or switched-on-again field comes back in every view that still holds it.
- `issue_comment_updates` serves the list's newest update per idea (a lateral `limit 1` ordered through the events) and the page's stream.
- No backfill: no project is of kind `ideas`, no link of kind `delivers`, no comment has a health.
- `db/db.types.ts` is regenerated (`pnpm --filter api db:types`), never edited by hand.
- `issues/write-path.spec.ts` adds `board_view` to `writesTo(...)` under `src/ideas` (the new module, below). The template's default view is written by a function of `src/ideas` (`writeBoardDefault(trx, projectId, view, by)` in `ideas/board-views.ts`) that `ProjectService.create` calls in its transaction, so the rule holds.

### Permissions and visibility

**The visibility value.** `organisation_read`, worded in Settings › General as "Everyone in the organisation reads it; its members change it". The Ideas template creates the project with it; the API accepts it for any project (it is a value, not an Ideas rule), and the general section offers it for every project. Changes, made together in the four places that already say the rule together, and in their specs:

- `projectRoleOf`: for an organisation Member, `organisation_read` starts at `Viewer` (where `organisation` starts at `Member`); explicit bindings raise it as today.
- `defineAbilityFor`, Member branch: `read` on Project with `{ visibility: { $in: ['organisation', 'organisation_read'] } }` and `read` on Issue with `{ projectVisibility: { $in: [...] } }`; `plan`, `create`, `update`, `transition` stay conditioned on `'organisation'` alone, plus the explicit Member bindings as today. `narrowForToken` intersects only conditions on `id`/`projectId` and keeps the visibility condition as it is, so a token's limit still applies.
- `visibleProjectIds`: `project.visibility in ('organisation', 'organisation_read')` for a Member.
- `readersOf`: the "open" branch takes both values, so anyone in the organisation can be an idea's owner or a Person field's value.
- `ability-matrix.spec.ts` and `ability.spec.ts` gain the rows: a Member reads and cannot comment, update, transition or plan in an `organisation_read` project; with a Member binding they can; a token's limit leaving it out hides it.

**"On the board"** is project Member or Admin of the Ideas project: an explicit binding, or an organisation Owner or Admin (Admin everywhere). **Anyone on the board adds people to it** (the owner's decision 5): on a project of kind `ideas`, `ProjectMembersService` accepts `plan` on the project, in place of `administer`, for adding a Member binding and for removing one; adding, changing or removing an Admin binding stays `administer`, as everywhere. A refusal is 403, recorded, as today. The Members page of Ideas shows "Add people" to everyone on the board and the role choice only to its Admins. The not-on-board line, on the list and on an idea's page, is the prototype's: "You can read everything here; anyone on the board can add you to change it."

| Action | On the board (Member, Admin) | Not on the board (organisation Member) | `issues:read` token | `issues:write` token |
|---|---|---|---|---|
| Read the list, ideas, updates, comments, shares, delivery | yes | yes | yes, inside its limit | yes, inside its limit |
| Put in an idea, edit any idea's fields, stage, owner | yes (`create`, `update`, `transition`) | no (403) | no | as its owner, inside its limit (`create`, `update`, `transition`) |
| Order ideas by hand | yes (`plan`) | no | no | no (a token keeps only `read` on Project, so never `plan`) |
| Add or remove a person on the board as a Member | yes (`plan`, Ideas only) | no | no | no |
| Post a status update, comment | yes (`update` on the idea, as a comment) | no | no | as its owner |
| Edit or delete one's own update or comment; delete anyone's as an Admin of Ideas | yes, as comments | no | no | own, as its owner |
| Attach or detach delivery | `update` on the idea and on the delivery issue; detach with `update` on the idea alone when the delivery issue's project is archived (rule 5) | no | no | as its owner |
| Add a field, change a board field's name and options | yes (`plan` on the Ideas project, see below) | no | no | no (a token never changes configuration) |
| Retire or restore a field, switch a field on or off, change a shared field | organisation Owners and Admins (`defineFields`), project Admins for the switch, as today | no | no | no |
| Change their own view; reset it | yes | yes: a reader's own view is theirs too | no (no view over MCP) | no |
| Make their view the board's default | yes (`plan`) | no | no | no |
| Statuses, types, workflow, members, visibility, archive | project Admins, as today | no | no | no |

An archived Ideas board reads and changes nothing (409 `project_archived`), as any project.

**Fields and options.** "Anyone on the board" adds a field and edits options: the check is `plan` on the Ideas Project row, which `defineAbilityFor` already grants "wherever the project's issues may be updated" (a Member binding, an Admin binding, an organisation Owner or Admin), so no new CASL action. What stays Admin-only and why: retiring and restoring a field and switching it on, off or required (an organisation decision, since the field is the organisation's), and any change to a **shared** field, one with a `custom_field_project` row in any project other than Ideas (its options mean something in a delivery project the board does not own). The template's fields are never shared at creation ("Names" under "The idea's own fields"); a board field becomes shared the moment an Admin switches it on elsewhere; from then on its options are changed in Organisation settings › Custom fields, and Columns says so beside it ("Shared with Dispatch: an Admin changes its options."). Names stay unique in the organisation: a taken name answers 422 `validation_failed` `{ name: 'taken' }`, and the form says "Another field is called Region. Pick another name, or ask an Admin to show that one here."

### API

The Ideas reads and the view and field commands live in a new module, `apps/api/src/ideas/` (`IdeasService`, `IdeasController`, `ideas-rows.ts` for the board's SQL); status updates are `CommentService`'s; the delivers kind is `LinkService`'s; the template and the kind are `ProjectService`'s. Nothing outside `src/issues` writes `issue_comment` or `issue_link`, and nothing outside `src/ideas` writes `board_view` (`write-path.spec.ts`).

**Contracts** (`zod/mini`), new in `packages/contracts/src/ideas.ts` and exported from the index unless named:

```ts
// In comments.ts (ideas.ts imports comments.ts, never the other way; the existing health.ts is the readiness probe's and is not used):
export const ideaHealthSchema = z.enum(['on_track', 'at_risk', 'off_track']);
export type IdeaHealth = z.infer<typeof ideaHealthSchema>;
// commentSchema gains `health: z.nullable(ideaHealthSchema)`: every comment read and every Activity comment item carries it.
// An update's sentence: plain text, trimmed, '' for a health alone (the post's rule and the edit's).
export const updateBodySchema = z.string().check(z.trim(), z.maxLength(2000), storable());

// In ideas.ts. A status update: a comment whose health is set.
export const statusUpdateSchema = z.extend(commentSchema, { health: ideaHealthSchema });
export const postUpdateSchema = z.strictObject({
  id: z.optional(z.uuidv7().check(z.toLowerCase())), // a retry of a live update with the same health and body answers it
  health: ideaHealthSchema,
  body: z._default(updateBodySchema, ''),
});
export const statusUpdatesSchema = z.object({ items: z.array(statusUpdateSchema), nextCursor: z.nullable(z.string()) });

// An idea's delivery as whole percentages, never counts (the transparency exception).
const percent = z.int().check(z.minimum(0), z.maximum(100));
export const ideaShareSchema = z.object({
  attached: z.boolean(),                     // any live delivers link, visible or not
  empty: z.boolean(),                        // attached, but the delivery set has no issue yet
  done: percent, inProgress: percent, doneWeekAgo: percent,
});

// One row of the board.
export const ideaRowSchema = z.object({
  key: z.string(), title: z.string(),
  pitch: z.string(),                         // the description's first paragraph, plain, at most 280 characters
  status: statusSchema,                      // the stage
  owner: z.nullable(personRefSchema), raisedBy: personRefSchema,
  customValues: z.record(z.string(), customValueSchema),
  latestUpdate: z.nullable(z.pick(statusUpdateSchema, { id: true, health: true, body: true, author: true, occurredAt: true, editedAt: true })),
  doneWords: z.nullable(z.object({ note: z.nullable(z.string()), by: personRefSchema, at: z.iso.datetime() })), // a done idea's transition note
  delivery: ideaShareSchema,
  lastCommentAt: z.nullable(z.iso.datetime()), updatedAt: z.iso.datetime(), createdAt: z.iso.datetime(),
  version: z.int(),                          // for editing a field in place
});

export const columnIdSchema = z.union([
  z.enum(['health', 'update', 'delivery', 'owner', 'stage', 'raised', 'comment', 'updated']),
  z.templateLiteral(['field:', z.uuid()]),
]);
export const boardViewSchema = z.object({
  columns: z.array(columnIdSchema).check(z.maxLength(60)),
  group: z.string(),                         // 'stage' | 'owner' | 'health' | 'none' | 'field:<uuid>' of a select or person field
  sort: z.string(),                          // 'rank' | 'health' | 'delivery' | 'update' | 'title' | 'updated' | 'field:<uuid>' with an optional ':reverse'
});
export const boardFieldSchema = z.extend(customFieldSchema, {
  look: z.nullable(z.literal('scale')),
  role: z.nullable(fieldRoleSchema),         // the eleven roles of the template, null for a field added from the board
  optionRoles: z.record(z.string(), z.enum(['now', 'next', 'later'])), // {} unless the horizon field
  shared: z.boolean(),                       // switched on in another project: its options are an Admin's
});
export const ideasBoardSchema = z.object({
  project: z.object({ key: z.string(), name: z.string(), archived: z.boolean() }),
  you: z.object({ onBoard: z.boolean(), admin: z.boolean() }),
  statuses: z.array(statusSchema), fields: z.array(boardFieldSchema),
  view: z.extend(boardViewSchema, { mine: z.boolean() }), boardView: boardViewSchema,
  items: z.array(ideaRowSchema),             // in the one order (rank): "Our order" is the answer's order
  truncated: z.boolean(),
});

// An idea's delivery as the page draws it, with the transparency exception.
export const deliveryItemSchema = z.union([
  z.object({ visible: z.literal(true), level: z.enum(['epic', 'standard']), issue: issueListItemSchema,
             project: z.object({ key: z.string(), name: z.string() }), children: z.nullable(childCountsSchema), linkId: z.uuid() }),
  z.object({ visible: z.literal(false), level: z.literal('epic'), title: z.string() }), // the title, nothing else
]);
export const ideaStateSchema = z.object({
  latestUpdate: ideaRowSchema.shape.latestUpdate, doneWords: ideaRowSchema.shape.doneWords,
  delivery: ideaShareSchema, items: z.array(deliveryItemSchema), otherHiddenWork: z.boolean(),
});
```

Changed contracts:
- `templateNameSchema` gains `'ideas'`; `visibilitySchema` gains `'organisation_read'`; the project schemas gain `kind: z.enum(['delivery', 'ideas'])`; `TYPE_ICONS` (`projects.ts`, behind `typeIconSchema`) gains `'idea'`, so Settings › Types offers the idea glyph in every project, as it offers the other three (a glyph, not an Ideas rule).
- `issueSchema` gains `projectKind` (so the issue page knows an idea without another read) and `delivers: z.nullable(z.object({ key, title }))`, the idea this issue's own counting link builds (rule 4) when the reader may read the board (always, for a person; a limited token may not); null on a child of an attached epic.
- `linkAsSchema` gains `'delivers'` and `'delivered_by'`; the link refusal bodies gain `delivers_another` and `epic_delivers` with `{ idea: { key, title } }`.
- `commentSchema` gains `health` (above). `historyChangeSchema` is unchanged: it has no comment kinds (comments reach Activity as `activityItemSchema` items of type `comment`, and `/history` leaves comment events out). Activity's `everything` view draws a comment item whose `health` is set as one line, "posted a status update: At risk"; its `comments` view and `GET /issues/:key/comments` filter `health is null`; MCP's history text reads the same field.
- `fieldRoleSchema = z.enum(['horizon', 'impact', 'effort', 'category', 'confidence', 'area', 'segments', 'customers', 'goal', 'start', 'target'])`, in `ideas.ts`.
- `customFieldTypeSchema` is unchanged; `createBoardFieldSchema = z.strictObject({ name, type: z.enum(['text', 'number', 'date', 'select', 'multi_select', 'user']), options: z.optional(...) })` reuses `createFieldSchema`'s parts (no checkbox from the board).
- `packages/contracts/src/ideas-view.ts`: pure functions with no imports beyond types, `ideaMatches(row, filters, fields)`, `sortIdeas(rows, sort, fields)`, `groupIdeas(rows, group, fields, statuses)`, `shareOf(counts)` (moved from the web's `epic-share.ts`, which then imports it; the API computes ideas' shares with it). The web and MCP's `list_ideas` call the same code, so the list, the briefing and MCP group and filter identically.

**Endpoints.** Errors are `apiErrorSchema` bodies with the neighbours' codes.

| Method and path | Request | Answer | Refusals |
|---|---|---|---|
| `GET /ideas` | none | 200 `IdeasBoard`: every live open idea (at most 1,000 by rank, `truncated` past it) and every idea resolved in the last 90 days, with the caller's view or the board's | 404 `ideas_board_not_found` (none, or the caller cannot read it) |
| `GET /ideas/:key` | none | 200 `IdeaState` for one idea, with the exception | 404 `issue_not_found` (hidden, deleted, missing, not an idea) |
| `PUT /ideas/view` | `BoardView` | 200 the view as kept (ids of fields not shown in Ideas dropped), `mine: true` | 422 `validation_failed` (a malformed column, group or sort id; a group on a multi-select, text, number or date field) |
| `DELETE /ideas/view` | none | 200 the board's view, `mine: false` | none beyond 404 |
| `PUT /ideas/view/default` | `BoardView` (the caller's current view) | 200 the board's new view | 403 `forbidden` (recorded), 409 `project_archived`, 422 as above |
| `POST /ideas/fields` | `CreateBoardField` | 201 `BoardField`, added to the caller's view's columns | 403 (recorded), 409 `project_archived`, 422 `{ name: 'taken' }` and the field rules of `POST /fields` |
| `PATCH /ideas/fields/:fieldId` | `{ version, name?, options? }` as `PATCH /fields/:id` | 200 `BoardField` | 403 (recorded); 404 `field_not_found` (not shown in Ideas); 409 `field_shared`; 409 `version_conflict`; 422 as `PATCH /fields/:id` |
| `POST /issues/:key/updates` | `PostUpdate` | 201 `StatusUpdate`; 200 with the stored one when that id is a **live** update on this idea by the caller with the same health and body | as `POST /issues/:key/comments`, plus 422 `{ key: 'not_idea' }`; 409 `id_conflict` for any other use of the id, a deleted update included |
| `GET /issues/:key/updates` | `cursor`, `limit` 1 to 50 (20) | 200 newest first, deleted ones as their line | 404 |
| `PATCH /comments/:id`, `DELETE /comments/:id` | as today; the body is checked after the row is read: an update's by `updateBodySchema` (plain, trimmed, `''` allowed, 2,000), a comment's by `commentBodySchema` | as today | as today |
| `GET /issues/:key/comments` | as today | comments only (`health is null`) | as today |
| `POST /issues/:key/links` | `as: 'delivers' \| 'delivered_by'` | as today | as today, plus 422 `{ other: 'not_idea' \| 'is_idea' \| 'epic_delivers' }`, 409 `delivers_another` `{ idea: { key, title } }` (rules 1 to 3) |
| `DELETE /issues/:key/links/:id` | as today | as today; a `delivers` link whose delivery end's project is archived is removed with `update` on the idea alone (rule 5) | as today |
| `PUT /projects/:key/members/:userId`, `DELETE /projects/:key/members/:userId` | as today | as today | on a project of kind `ideas`, a Member binding is added or removed with `plan`; an Admin binding still needs `administer` (403, recorded) |
| `POST /projects` | `template: 'ideas'` | 201 the project, kind `ideas`, visibility `organisation_read` unless given; its eleven fields (with roles, never reused), and the board's view in the same transaction | as today, plus 409 `ideas_board_exists` (also when the one board is archived) |

- `GET /ideas` is one read transaction (`repeatable read`, read-only, as the board's): the ideas by `issue_project_list`; for their ids, the newest live update each (a lateral `limit 1` on `issue_comment_updates`, ordered through the events), the done ideas' transition notes (a lateral on `issue_event_issue`, `kind = 'transitioned'`, newest), the newest live comment's time (`health is null`), and the delivery shares from one grouped query over `issue_link_delivers_to`, `issue_parent_list` and the issues: about five statements whatever the board's size. The shares include issues the caller cannot read (the exception); nothing else of them is selected, and only percentages are answered.
- `GET /ideas/:key` reads the visible delivery through `listRows` (the list's row reader, through `allowed(read)`), and the hidden epics in a second statement that selects only their `title`; whether hidden issues are attached is one `exists`.
- `PUT /ideas/view/default` writes the `user_id is null` row and records `board_view_default_changed` in the audit log with the project as target, so it shows in Settings › Changes ("Anna K. made their view the board's default: Health, Latest update, Delivery, Impact, Effort, Owner; grouped by Horizon; our order", the columns named, never counted). Last write wins; nobody's own row changes.
- The field commands run as `CustomFieldService`'s (the organisation row for share, the field `FOR UPDATE`, the version) with `plan` on the Ideas project in place of `defineFields`, recording `custom_field_created`/`custom_field_changed` as today, plus `project_field_changed` for the switch, so the board's own history of its fields is in Settings › Changes.

### MCP

What MCP clients can do with ideas and nothing new: `search_issues` with `project: "IDEA"` (title, stage as status, owner as assignee, `parent` unused); `get_issue` on an idea (fields with their values, comments' count is not printed, links); `create_issue` in IDEA (title and description; the default type is Idea); `transition_issue` (the stage, with `note` as the reason); `add_comment`, `edit_comment`, `delete_comment` (on updates too, by id; `edit_comment` on an update checks its text by the update's rule, as REST does); `link_issues` with the new wordings (`delivers`, `delivered_by`), checked as REST. What they cannot: set a custom field (`update_issue` takes none; see "Later").

Changed: `get_issue` on an idea adds, after the fields, "Health: At risk, Jan S. on Tue 17 Nov: Photos pile up…" (or "Health: no update yet."), "Delivery: 37% done, from 27% a week ago" (or "Nothing attached yet."), and "Delivered by:" one line each ("DSP-180 Driver app works offline in tunnels and car parks (epic, 40% done)"; a hidden epic: "An epic you cannot open: Handheld scanners keep scanning without network"; "and other work you cannot open"); its output gains `idea: z.nullable(ideaStateSchema)`. On a delivery issue it adds "Delivers the idea IDEA-3 Drivers can work a whole shift without signal."

New, both worth their place because they are the board's two everyday acts:
- `post_status_update { key, health, text?, id? }` (`issues:write`), as `POST /issues/:key/updates`; answers "Posted on IDEA-3: At risk." `idempotentHint: true` with an id.
- `list_ideas { text?, health?, owner?, stage?, fields?: { [field name]: option names }, group?: field name or "stage" | "owner" | "health" | "none", sort?: "our order" | "health" | "delivery" | "latest update" | "title" | field name }` (every token), the board read through `ideas-view.ts`: one line per idea under its group heading ("Now", "Not placed", …), "IDEA-3 Drivers can work a whole shift without signal: On track, 37% done, Jan S.". Without `group` and `sort` it uses the token owner's view. Its description says counts are not given and why.

`issue_brief` for an idea is not changed (ideas are not started from a card).

The two new wordings in every place that words a link: Activity says "attached this to the idea IDEA-3" or "attached DSP-180 to this idea", and "detached …" (a hidden end stays hidden, as the links design says); MCP's history text likewise; `link-order.ts` and the Linked issues section leave both wordings out (drawn elsewhere); the brief's "Other links" leaves them out and adds "Delivers the idea IDEA-3 …" on a delivery issue; `get_issue`'s `links` lists them like any wording, visible ends only.

### The web: where Ideas sits

- **Sidebar, Workspace**: "Ideas" is the first entry (glyph `idea`), above Projects, for everyone with an organisation role, whether or not the board exists. It is current on `/ideas` and on an idea's page. The shell reads a project's key from the address (`projectKeyOf` in `current-url.ts`) and knows nothing of its kind, so the session's answer gains `ideasBoard: { key } | null` (the board the person reads, a few bytes); with it the shell marks Ideas current on `/issues/<board key>-…` and leaves out the project views it shows for a delivery project. The shell's share (the entry, the glyph's path, `ideasBoard`, the switcher's filter and the current-marking, which read only `ideasBoard.key`) is about 1 kB of the initial bundle; the redirects of `/projects/IDEA/backlog` and `/board` live in those lazy routes, and the issue page's `projectKind` gate never imports `ideas-view.ts`.
- **`/ideas`**, lazy (`ideas/ideas-page.ts`), title "Ideas – wilco". With no board: one empty state, "No Ideas board yet. It is where the business puts ideas and follows them to delivery." with "Start the Ideas board" for organisation Owners and Admins (it creates the project from the template and opens it), and "An Admin of the organisation starts it." for everyone else.
- **An idea's page is the issue page** (`/issues/IDEA-3`), one address for an issue as everywhere; the parts only an idea has load as one deferred chunk (`ideas/idea-sections.ts`, `@defer` on `projectKind === 'ideas'`), as the epic section does. Crumbs: "Ideas › Drivers can work a whole shift without signal".
- **The project switcher and the Projects page** leave out the project of kind `ideas`. `/projects/IDEA/backlog` and `/projects/IDEA/board` redirect to `/ideas`; `/projects/IDEA` (the plain issue list) and `/projects/IDEA/settings` stay.
- **Command menu**: a row "Ideas" (`/ideas`) in its existing Workspace group (`command-rank.ts`' `workspace`, beside the other Workspace pages); search results that are ideas show the idea glyph (the type's icon) and open the idea's page; on an idea's page one verb more, "Post an update…" (`id: 'post-update'`, after Comment), which scrolls to and focuses the composer, for people on the board; on `/ideas`, "New idea" (C) focuses the adder.
- **A delivery issue's page**: under the title, one line in `--text2`, the idea glyph, "Delivers the idea" and the idea's title as a link, cut with an ellipsis at the column's width. Nothing on board cards or rows.

### The preview's hook

Every way of opening an idea from the list and the briefing goes through one function, `openIdea(key, from)` in `ideas/idea-open.ts`: the row's title (an `<a>` with the idea's address, so a middle click and "open in a new tab" still work; a plain click calls `openIdea`), Enter on a focused row, a briefing title. Today it navigates to `/issues/:key`, and the list keeps its scroll and the focused row for Back (the router's scroll restoration and the store's `focusedKey`). A preview, when the owner picks one (side pane or sheet, `.superpowers/prototypes/issue-preview/`, which draws an Ideas row among its views), replaces that function's body and nothing else on the list; the idea's page stays the full view. Briefing's titles and the "Just put in" link go through the same function; the command menu's search, which lives in the shell, opens an idea's page as it opens any issue.

### The web: the list

**The header.** "Ideas" in the display face, a vertical hairline, the lead "What the business asked for, and how far each thing has come." in `--text2`; on the right the segmented control "List | Briefing" (`?tab=brief` for the second), then "New idea" with its key cap C (the one orange control), and, for Admins of Ideas, a quiet "Settings". Under it the filter bar (left) and Group, Sort and Columns (right, quiet text buttons with their current value in semibold: "Group: Horizon", "Sort: Our order"), then the Showing line, then one card holding the adder and the groups (the list's own surface, no card inside it).

**The row, "Two zones".** Exactly as the prototype's take 1, with these numbers as component tokens built from scale tokens:

```
┌ idea (flex 1, min 0) ─────────────────────────────┐ 64 ┌ state (420) ─────────────────────────────┐
│ Drivers can work a whole shift without signal     │    │ ◉ On track   ▬▬▬▬────  37% done  from 27% a week ago │
│ The driver app keeps the day's stops, photos and  │    │ (J) Jan S.  Tue 24 Nov            ❝ Update │
│ signatures, and sends them the moment signal is…  │    │ Tunnel test passed at the Northgate depot; │
│ (J) Jan S.     Impact ▮▮▮▮▮ very high   Effort ▮▮▮▮▯ high │    │ car parks are next week.                   │
└───────────────────────────────────────────────────┘    └──────────────────────────────────────────┘
```

- Left: the title (15/22 semibold, as the prototype's take 1, `--text`, two lines at most, the row's one tab stop, a link); the pitch (14/20, `--text2`, two lines at most, cut with an ellipsis); one facts line in fixed slots: the owner (face and name, 140 px), then each shown field in the view's order (a scale: the label in `--text3`, the ticks, the word, its slot as wide as its widest word so the ticks line up down the list; other fields as wide as their value, label first except Horizon, Stage and Owner, which name themselves). While an idea has no update, its stage is a fourth line, a quiet word ("New, waiting to be looked at").
- Right, the state zone, 420 px: line one, the health at one x for the whole list (the dial glyph and the word; On track `--text2` at 500, At risk `--chip-warn` at 600, Off track `--danger-text` at 600; with no update, "No update yet" in `--text3` at the same x, no dial), then the share at a fixed x: a 64 px bar drawing done only (`--st-done` on the track), "37% done", and "from 27% a week ago" in `--text3` (wrapping under the bar when the zone is narrow, never past its edge). Line two, the signature: the update's writer's face (16 px), name (semibold), day ("Tue 24 Nov"; "Today", "Yesterday" for those), "edited" when edited; then Update at the zone's right edge (speech-mark glyph and the word, `--text2`, always drawn on a row the person may update, at one x). With no update, "Raised by Olek B., Fri 13 Nov" in `--text3` takes the signature's place. Line three, the sentence (13/19, `--text2`, two lines at most, cut, never cutting the signature); a health alone reads "Set to At risk".
- A done idea's state zone: Shipped shows the dial glyph of done and "Shipped", the share as it is (usually "Delivered"), the signature of whoever moved it and its note; Not doing shows "Not doing", no share, and the reason signed. Neither shows Update, as the prototype draws it (Update is on every row that can take an update, and an update is for an idea in motion; see "Open questions" 6). Horizon is read-only on a done idea's row and page (the prototype's `mayEdit`); its other fields stay editable.
- No row is coloured, edged or filled; hover draws the list's row hover (`--surface-hover`) and reveals, at the end of the facts line, the empty shown fields one may fill ("Area", "Target" in `--text3`), without moving anything already drawn.
- Editing in place: the owner and each shown field open the rail's property menus (`app-select` with `look="property"`, the same options, search for people), saved by `PATCH /issues/:key` with the row's `version` and its custom values, through one queue per row; a 409 reads the idea again and says "Someone changed this idea meanwhile; it shows their change now." No toast on a save, as the rail has none; a refusal is said in a toast and the value put back.

**Groups.** A group head is the backlog's fold head: the chevron (the fold's button, `aria-expanded`), the group's name in the display face (21/24), and its sentence in `--text3` when it has one. No count, no share, no line under the head. Groups, in order: by the grouping field's active options in their order, then any retired option still held by an open idea, under the option's name, in the field's stored order; then the ideas with no value, named "Not placed" for the horizon-role field and "No <field name in lower case>" for every other field ("No area"); then, whatever the grouping, the done ideas as two last groups by their status, "Shipped" (the first done status) and "Not doing" (the others), folded closed by default. Sentences, keyed by role and never by label: Not placed "Waiting for a place on a horizon", Shipped "Delivered lately", Not doing "Decided against, with the reason", and the Horizon options by their option role (`now` "Being built, or about to be", `next` "Agreed, starting after what is now", `later` "Worth doing, not planned yet"), whatever they are renamed to; an option added from the board has its name alone. Grouped by stage, the open statuses each a group with the stage's sentence from the table above while the status keeps its template name. Grouped by health: Off track, At risk, On track, No update yet. Grouped by owner, or by a person field: names A to Z, then "Nobody" for the owner and "No <field>" for a person field. Grouping by a multi-select, text, number or date field is not offered (an idea would be in several groups, or in as many groups as values). A retired option held by an idea also stays in its filter menu, after the active ones, while any loaded idea holds it. Folds are remembered per browser (`wilco:ideas:closed`, the groups' option ids or built-in names, in `try`/`catch`).

A group shows its first twelve ideas, then "Show more" (no number) for the next twelve, all already loaded; the Shipped and Not doing groups end with "Older ideas are in the plain list" linking to `/projects/IDEA` filtered to that status.

**Sort.** One choice for the whole list, applied inside each group: Our order (rank; the default), Health, worst first (Off track, At risk, On track, no update); Delivery, furthest first (done share, then in progress, then attached, then nothing); Latest update, newest first; Title; Updated, newest first; and each shown field: a scale highest first, with "lowest first" offered beside it ("Effort, lowest first"), a date soonest first, a select in its options' order, a person by name, a number highest first, text A to Z; empty values last always. While the sort is not Our order, rows cannot be reordered by hand and the Sort button says so in its menu ("Back to our order to move ideas by hand"). In Our order an idea is moved by Alt+↑/↓ on its title within its group, sent as `POST /projects/IDEA/order` `before`/`after` the neighbour, announced, as the backlog does; no drag in this design.

**Filters.** `app-filter-bar` cannot host these (its keys are fixed and it takes a `ProjectDetail`), so the list has its own `ideas/ideas-filter-bar.ts` built from the same parts: the bar's text field (`app-search-field`), `app-filter-pill` and `app-filter-menu`, with the bar's history rule (the first change after a menu opens pushes, the next replace; the text pushes once after focus, 250 ms rest). "More" is the one new pill: a quiet pill with no value that opens a menu of the filters not shown in the bar. The pills: "Find an idea" (text, part of the title or the pitch), Health, Owner, then up to three list fields shown in the view, in column order (by default Horizon, Area, Customer segments), then "More" with Stage and the board's other select, multi-select and person fields; a filter picked from More, or in use from the address, becomes a pill in the bar. Values are OR within a filter, AND across. The address: `text`, `health` (`on_track`, `at_risk`, `off_track`, `none`), `owner` (ids, `none`), `stage` (status names), `f-<field id>` (option ids, `none`); unknown keys and values are dropped. The bar never wraps at 1440; below 900 it scrolls inside itself (as the board's does), never the page.

**The Showing line.** One sentence, the backlog's and the board's component (`app-result-summary`, `ui/atoms/result-summary.ts`, with the board's `.summary` rules): "Showing all ideas." / "Showing ideas in Billing." / "Showing ideas placed in Now." / "Showing ideas that are at risk." / "Showing the ideas Tom R. owns." / "Showing ideas for Pharma."; with two or more filters, "Showing ideas by your filters." with "Clear filters" (never a number of filters or ideas). After it, when the person has their own view: "Your view." then "Reset to the board's" and, for people on the board, "Make this the board's default", quiet words that underline on hover and focus. It comes at once with the page, never after a delay.

**Columns.** A menu panel from "Columns": every column in the view's order, drawn by `reorder-list` (`ui/molecules/reorder-list.ts`, its grip and its Alt+↑/↓ with focus kept, as the settings' lists use it) with a checkbox per column (shown or not), and "Options" beside a board list field (Horizon, Category, Area, Customer segments, Customers, Confidence, Impact, Effort and new list fields); Health says "names fixed"; a shared field says "Shared with Dispatch: an Admin changes its options." The title is "always first". The column that is the grouping is not drawn on the rows and the panel says "Shown as the groups". At the foot, "Add a field" (for people on the board): a name, a kind (Text, Number, One of a list, Several of a list, Person, Date) and, for a list, its options one per line; Create sends `POST /ideas/fields`; the field is then a shown column in the adder's view, in Columns for everyone (not shown in their views until they tick it), its empty slot named on every row for that visit, and for a list or a person its menu opens on the first row. "Options" opens the settings' option editor (`settings/field-form.ts`, lazily, the same form): rename, add, reorder (grip, Alt+↑/↓), retire (an option in use is retired, never deleted, and stays on the ideas that hold it); Save sends `PATCH /ideas/fields/:id` with the version. The order of a field's options is the order of its groups and menus, for everyone at once ("Urgent" added to Horizon and moved first leads the groups and the briefing).

Any change to columns, grouping or sort is the person's view at once (`PUT /ideas/view`, debounced 400 ms, the last change wins; a failure keeps the view on the page and says "Your view was not kept. Try again." in a toast). Reset sends `DELETE /ideas/view`; "Make this the board's default" sends `PUT /ideas/view/default` with the view on the page and says "Everyone who has not changed their own view now opens on this one." in a toast. A person whose view equals the board's still has their own row; the "Your view." line shows whenever they have a row.

**Putting an idea in.** The adder is the card's first line, for people on the board: a plus glyph and one writing field, "Put in an idea: what, then a sentence on why. Enter puts it in.", focus shown by the caret alone, the key cap ↵ "puts it in" at its right end. As one types, the field's first sentence (to the first `.`, `?` or `!` followed by a space, or a line break; at most 255 characters) is the title and the rest the description, shown under the field in two quiet lines ("Title: …", "Why: …") once there is a second sentence. Enter sends `POST /projects/IDEA/issues` (type Idea, the first status, no fields), clears the field and keeps focus in it, and says under it "Just put in: Weekly delivery summary for each customer, under Not placed." with the title as a link; the row fades in (opacity) where it lands, in a group that is open (a closed group opens). No Undo, as no create has one in wilco; the idea can be moved to Not doing. A refusal keeps the text and says why under the field.

### The web: the composer

Opened by Update on a row (or a click on the health, or U on a focused row), by "Post an update" on the idea's page, and always open at the head of the page's Status updates for people on the board. On a row it opens inside the state zone, under the line holding Update, in place of the sentence (the row grows; nothing above it moves):

```
◉ On track   ▬▬▬▬────  37% done  from 27% a week ago
(J) Jan S.  Tue 24 Nov                        ❝ Update
( ◉ On track )   ◒ At risk   ⊖ Off track
┌ What changed? Or only a new health.                  ┐
└──────────────────────────────────────────────────────┘
Post ↵    Cancel Esc
```

- The three healths are a radio group on one line, the idea's current one picked; with no update yet, none is picked and Enter says "Pick a health first" under the field.
- The field is a **plain text field**, not the comment composer: an update's sentence is plain text (see "Status updates"), so the composer is `ideas/update-composer.ts` with a native `textarea` in the app's input look, where Enter posts and Shift+Enter breaks a line, as the prototype has it. The comment composer (`issues/comment-form.ts`, the description editor, Ctrl/⌘+Enter) is unchanged and is not used for updates. The field grows to four lines, 2,000 characters, the app's input edge and the caret as focus. Enter or Post sends `POST /issues/:key/updates` with a new UUIDv7 (a retry is the same update); Cancel or Esc closes it and gives focus back to Update.
- Posted: the row shows the new health, signature and sentence at once (from the answer; the request is short, and while it runs the composer's Post shows the app's busy state and nothing moves); focus returns to Update; the toast says "Posted on “Drivers can work…”" or "Set to Off track on “…”" with Undo, as every toast offers it (no key, no key cap: the undo design builds no Z), which deletes the update (`DELETE /comments/:id`) and puts the previous state back; the stream then keeps "Jan S. deleted an update". A refusal keeps the text and says why under the field.
- **Editing an update** is in place in that same plain field, opened from the stream row's menu on the idea's page (Edit), with Enter to save and Esc to cancel, never in `comment-entry.ts`'s editor.
- With reduced motion it opens and closes without the height animation.

### The web: Briefing

The list's second tab, the week as a short written page for a Monday meeting's screen; the same address with `tab=brief`, the same filters, the same board read, nothing sent on switching. Always grouped by the horizon-role field (by stage when no field of the board has that role, it being retired or switched off), in that field's option order and the list's names, so an option moved first leads both. Sections by option role, never by label: the `now` option in full, each idea a paragraph, with a sub-heading per open stage inside it (Being built, then Being worked out, then New); an option with no role (one added from the board, such as "Urgent") in full as `now` is, without sub-headings; the `next` option in short lines; the `later` option the newest six by latest change, then "The rest of Later is in the list" (a link switching tabs with that group open). A full paragraph: the title (a link through `openIdea`), then the health and the share with its "from" phrase on one line, then the latest sentence, signed ("Jan S., Tue 24 Nov"); a short line: the title, the health (and the share for `next`), the latest sentence signed; Not placed the titles and who raised them; Shipped the title, the day and the shipping note; Not doing the title and the reason, signed. Every sentence in it is signed, Next and Later included. No columns, no editing, no Update; the adder sits at its foot for people on the board. Each Briefing section holds exactly the list's group of that option under the same filters (a test, on Now and on an added "Urgent").

### The web: the idea's page

The issue page's frame (header, main column, the Details rail) with the idea's parts:

```
Ideas › Drivers can work a whole shift without signal
◐ Being built · Driver app
Drivers can work a whole                                   ┌ Details ───────────────┐
shift without signal              (display face, 46/48)    │ Health   ◉ On track     │
The driver app keeps the day's stops, photos and           │ Stage    ◐ Being built  │
signatures, and sends them the moment signal is back.      │ Horizon  Now            │
────────────────────────────────────────────────────       │ Owner    (J) Jan S.     │
▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬─────────────────────  37% done    │ Raised by (O) Olek B.   │
20% in progress · from 27% a week ago · by the end of January, in two months │ ─────  │
◉ On track (J) Jan S. Tue 24 Nov              Post an update │ Category Large bet │
Tunnel test passed at the Northgate depot; car parks are next week. │ Impact ▮▮▮▮▮ very high │
                                                           │ …  Key IDEA-3           │
Why it matters, and for whom                               └─────────────────────────┘
Status updates
Delivered by
Comments            (Show the history)
```

- **Header**: the stage (glyph and name, the status control for people on the board) and, after a middle dot, the value of the first shown list field that is not the grouping (Area by default) as a kicker; the title in the display face; the pitch at 17.5/28 in `--text2`, at most 62 characters a line; a hairline; the share drawn by the epic page's share part at the same size (the bar with done and in progress, "37% done"), and one line under it: "20% in progress", "from 27% a week ago", the Target in words, joined by middle dots, each left out when empty. With nothing attached, one muted line instead: "Not in delivery yet: someone on the board attaches the work that builds it." Then the latest update: health, face, name, day, and "Post an update" at the right (for people on the board; it scrolls to and focuses the composer), the sentence under it. With no update: "No update yet." and "Post the first update".
- **Why it matters, and for whom**: the description after its first paragraph, as the issue page's description card draws it; its Edit opens the description editor on the whole description, the first paragraph (the pitch) included, labelled "The first paragraph is the pitch on the list." Left out when there is nothing after the pitch; then one line under the pitch says "Raised by Olek B. for parcel carriers and grocery." (the `segments`-role field's values when set).
- **Status updates**: the heading, the lead "Anyone on the board posts one: the health now, and a sentence or two if there is something to say. The newest is what the list shows."; one card: the composer as its first row (signed with your face), then the stream, newest first, 20 a page with "Show more": the health in a fixed 132 px column on the left with "from At risk" under it where it changed, then the face, name and day (in the text face), "edited" when edited, and the sentence; a row's menu (Edit and Delete for its writer, Delete for an Admin of Ideas, Copy link). A deleted update is one line, "Olek B. deleted an update", in the stream's place.
- **Delivered by**: the heading and the lead "The share at the top counts every issue under these epics and every issue attached on its own, once each, in whichever project; an issue counts as done when it is in a done status. It is rounded down, so 100% means everything is done." (with nothing attached: "The epics and issues of the delivery projects that build this idea."). One card: a row per visible item, the epic's tag (or, for an issue, its status glyph, type glyph and key) and title as a link, the project's name in `--text3`, and at the right a short bar with "40% done" (the epic page's share part at its row size) (an issue: its status name); a hidden epic: the epic glyph and its title in plain text (no tag colour, no project, no link, no share); "and other work you cannot open" as the last row when hidden issues exist. "Attach an epic or issue" (with the key cap A) at the card's foot for people who may update the idea: it opens the links' picker in the card (find by key or words across the delivery projects the person may change, ideas left out), Enter attaches (`POST /issues/IDEA-3/links` `as: 'delivered_by'`), toast "DSP-180 now delivers this idea." with Undo (removes the link). A row's menu has "Detach" for people who may update both (or the idea alone, when the row's project is archived: rule 5), toast with Undo (links again). A refusal `delivers_another` says "DSP-180 already delivers “Customers see a live arrival window”. Detach it there first."; `epic_delivers` says "DSP-221 is in an epic that delivers “Customers see a live arrival window”." The lead's last sentence carries a tooltip (`title`): "An issue counts in this share once. If its epic delivers another idea too, it counts there as well."
- **Comments**: the Activity section (`IssueService.activity`'s one stream, in which a comment is one entry at its `commented` event): its `comments` view leaves out comments that have a health, which Status updates draws; its `everything` view shows each update as one change line, "Jan S. posted a status update: At risk" (no sentence; edits fold in as for comments; a delete reads "deleted a status update"); its `changes` view leaves them out as it leaves comments out. The section shows comments by default, its composer first, and "Show the history" as a fold at its foot (the same section's `everything` view, history lines in their quiet form; status updates appear there as "posted a status update: At risk").
- **Details**: Health (the dial and word, read-only; a click opens the composer), Stage (read-only text here: the stage changes by the status control in the header, as the prototype's checks say), Horizon, Owner, Raised by; a hairline; the scales and Category, Confidence; a hairline; Goal, Area, Customer segments, Customers; a hairline; Start, Target; a hairline; Key in mono. These are found by role, so a renamed field keeps its place; a role-field retired or switched off is left out. Then any further board field in the order of the board's view. Empty ones read nothing at rest and "Set" only on hover or focus, for people on the board.
- **The issue page's own parts on an idea.** Hidden: Type (an idea is always the one type), Priority, Labels, Size, Sprint, the Parent row and the epic on the key line, and "Send to" in the command menu. Kept: the key line, the status control and the move panel (the one way the stage changes, with its note as under "Stages"), "Linked issues" for `blocks`, `duplicates` and `relates` (the `delivers` wordings are drawn by Delivered by), the description editor, Activity, and the deleted-issues design's "⋯" on the key line for Admins. The command menu's verbs on an idea are the issue page's minus those hidden, plus "Post an update…".
- **A done idea's page**, as the prototype draws it. Shipped: the share block as it is, the state line with the Shipped mark and the shipping note signed (no "Post an update"), no composer at the head of Status updates (the stream stays), Attach stays at Delivered by's foot (work that shipped it may still be added). Not doing: the share block only when work is attached (as the prototype draws it: the work may have started before the decision), never the "Not in delivery yet" line, no state line, the reason signed under the header, no composer, no Attach (rows can still be detached). On both, Horizon is read-only.
- **Not on the board**: the same page with no composer, no "Post an update", no attach, no menus; the not-on-board line under the header, as on the list.

### The web: states

Sketches where the prototype does not settle them; 1440 unless said.

```
Loading                                   Empty board (on the board)
Ideas │ What the business asked for…      Ideas │ What the business asked for…
[ skeleton filter bar           ]         Find an idea  Health  Owner  Horizon …
┌──────────────────────────────┐          Showing all ideas.
│ + Put in an idea …           │          ┌──────────────────────────────────────┐
│ ▭▭▭▭▭▭▭▭▭        ▭▭▭  ▭▭▭▭▭▭ │ ×6 rows  │ + Put in an idea: what, then a …  ↵  │
│ ▭▭▭▭▭▭▭▭▭▭▭▭▭▭   ▭▭▭▭▭▭▭▭▭▭▭ │          │  No ideas yet. Put the first one in  │
└──────────────────────────────┘          │  above: what, then why.               │
                                          └──────────────────────────────────────┘
```

- **Loading**: the header and the filter bar drawn at once from the route (no data needed), the card with the adder and six skeleton rows of the row's height (125 px) and the two zones' shapes, under one group head's room; nothing moves when the board arrives except the skeleton giving way to rows.
- **Empty**: as sketched; for a reader not on the board, "No ideas yet." alone. With filters and nothing matching: "No idea matches these filters." with "Clear filters".
- **One idea**: one group (its horizon, or Not placed), the rest of the groups not drawn (an empty group is not drawn; Shipped and Not doing included).
- **Sixty ideas, forty in Later**: Now and Next in full (each under twelve), Later twelve and "Show more"; the page about 6,000 px; nothing loads on scroll; "Show more" moves focus to the first new row.
- **An idea with no update**: the state zone's "No update yet" at the health's x, "Raised by …" as its signature, Update; the stage as the fourth line on the left.
- **An idea with no delivery**: no share drawn on the row (the zone's line one ends after the health), except "Nothing attached yet" while it is Being built.
- **Shipped / Not doing**: their groups, closed by default, rows as described above.
- **A failed read**: the header and filter bar stay; the card says "The ideas did not load." with Try again (focus to it), nothing else; a failed view save is a toast; a failed post keeps the composer and its text.
- **390 px**: the row stacks: the idea (title, pitch, facts wrapping onto two lines, the owner first), then the state zone full width under it with 12 px between; Update keeps a 44 px hit area by padding; the filter bar scrolls inside itself; Group, Sort and Columns become one "View" menu; the composer full width; no horizontal page scroll anywhere (a check).
- **Between 640 and 900**: the gutter shrinks to 32 and the state zone to 340 px (the prototype's breakpoints); below 640 the stacked form.
- **Dark**: the tokens' dark values; the health words keep their tokens (`--chip-warn`, `--danger-text`), already measured for both themes.
- **Reduced motion**: no fade-in for a new idea, no height animation for the composer or folds; the theme switch and toasts as the app does.
- **Keyboard**: each row is one tab stop, its title; ←/→ move between the row's own controls (title, owner, each shown field, health, Update) with a roving tab index; ↑/↓ move to the same control of the row above or below, across group heads; U on a focused row opens the composer (a small "U" key cap shows beside Update while the row has focus); Enter on the title opens the idea; Alt+↑/↓ on the title moves it in Our order; C focuses the adder; group heads are buttons in the Tab order; Esc in the composer closes it.
- **Screen readers**: a row's title link is named "Drivers can work a whole shift without signal. On track, 37% done, from 27% a week ago. Jan S., Tue 24 Nov: Tunnel test passed…"; the ticks are hidden and their word read ("Impact: very high"); every toast is the app's live region; the composer's radio group is named "Health".

### The demo seed

`scripts/demo-seed.mjs` gains the Ideas board after Dispatch and Depot floor, through the public API as today: the project from the template, then the Area and Customer segments options it uses, added through `PATCH /ideas/fields/:id` (only the labels the field lacks, so a board a flow made first gets them too); Anna K., Olek B., Piotr, Jan S., Tom R. and Maja W. as Members (each of them posts or owns something in the prototype's data); one more invented person, Ewa N., an organisation Member left off the board, the reader the not-on-board form is checked with; the twenty-one ideas of the prototype's data across every stage and horizon, with owners, fields and descriptions; status updates by several people over the seeded days (the seed posts them in order, so the stream's course reads On track › At risk › On track on IDEA-3); the delivers links from Dispatch's and Depot floor's epics and two issues (one idea by an epic in each project, one by an epic and a bug, one by a single Depot floor issue, one by an epic with no issues yet); a declined idea with its reason; two shipped. Because the seed writes at the moment it runs, no issue is done seven days before, so "from … a week ago" does not show on seeded data; `demo-seed.test.mjs` says so, and the browser flows that need it set `resolved_at` back through the owner role in their own fixture, never in the seed. A second run skips the board when it exists.

## Constraints

- **The initial bundle** (warning at 396 kB, about 393 kB used): only the shell's share enters it, budgeted at about 1 kB: the sidebar's entry (a label, a path and the `idea` glyph's path data), the session's `ideasBoard`, the switcher's and Projects' filter and the current-marking on an idea's address, all reading `ideasBoard.key` alone. The first web delivery records `main-*.js` before and after; if the warning would be passed, that delivery says so before merging rather than raising the budget. Everything else is lazy: `/ideas` is its own route chunk; the composer, Columns with its field form, Briefing and the option editor are deferred inside it; the idea's sections are one `@defer` chunk on the issue page; `ideas-view.ts` is imported by the Ideas chunk only, never by the shell or `app.ts`. `scripts/initial-bundle.test.mjs` gains the Ideas chunk's marker, as the epic section's was added, and fails when it is in `main`. The PR records `main-*.js` before and after.
- **Component styles, 4 kB each** (error): the row, the state zone, the composer, the group head, Columns, Briefing, Delivered by and the stream each carry their own styles; the scale ticks (`ui/atoms/scale-ticks.ts`) and the health (`ui/atoms/health.ts`, the dial and word, used by the list, the page, Details and Briefing alike) are atoms with their own.
- **`scripts/tokens.test.mjs`**: no new colour token (the health words use `--chip-warn` and `--danger-text`, the share `--st-done` and `--st-progress`); the row's lengths (140, 64, 420, 340, 32, 132 and the bar's 64) are component tokens on the host built from scale tokens, and any new scale token joins the scale list; no colour literal, no `::ng-deep`.
- **`scripts/ui-boundaries.test.mjs`**: the two atoms import no feature, router or HTTP; `openIdea` lives in `ideas/`.
- **`scripts/templates.test.mjs`** covers the third template (its statuses' names, categories, colours, the type's icon) against the new-project page's copy.
- **The hardening's test ways**: API end-to-end against PostgreSQL on 127.0.0.1 with the grants test and the role guard; web unit specs beside each part; browser flows one file per delivery (`e2e/flows/ideas-*.spec.ts`) at 1440 and at 390 × 844 with touch, light and dark, axe on each page; the flaky-flow list unchanged.
- **The migration number** is taken when built; `0015_deleted_issues` adds what deleting an issue needs, and every read here filters `deleted_at is null` as today, so a deleted idea leaves the list and a deleted delivery issue leaves every share. Whichever of the two lands second rebases and runs the other's tests.
- **`db/db.types.ts`** regenerated, `db:types:verify` green.

## Left to the builder

The skeleton's exact shapes; the motion tokens of the composer and the fade-in (the defined ones); the internal names of functions, signals and components; the SQL shape of the board read (one statement with laterals or a few over the page's ids, whichever its `EXPLAIN` shows walking the named indexes); the styleguide's entries for the health, the ticks, the row and the composer; the i18n ids; the copy of refusals not quoted here, in the app's voice. Anything this document states exactly is not left.

## Calls made while writing

Defaults taken where neither the owner nor the prototype decides:

1. The project's kind is a stored column (`delivery` or `ideas`), because the template is not stored and the app must find the board.
2. "Not on the board" is a third visibility value, `organisation_read`, rather than bindings for everyone or an open project; offered for every project since it is a value of an existing setting.
3. A status update is a comment with a health; its health is fixed once posted; Undo of a post deletes it and the stream says so.
4. Health is not a custom field, so its names are fixed and it cannot be set from the rail or the row's facts; only an update sets it.
5. An issue delivers at most one live idea, by the service under a lock, not by an index; when restores leave more than one live link, the newest counts. An issue whose epic delivers another idea cannot be attached directly; a later parent change may still make it count twice, and that is accepted.
6. The share a week ago is today's work done by seven days ago and still done (by `resolved_at`), shown only when it is above 0 and lower than today's.
7. Hidden delivery: an epic's title only (the owner's "names of the epics"); hidden issues only as "and other work you cannot open", a call beyond his words kept because without it a reader sees a share that the visible rows cannot explain; nothing else, in two reads only. Percentages can imply small hidden counts; accepted.
8. The board read loads every open idea (up to 1,000) and the last 90 days of done ones, and the browser filters, groups and sorts by one pure module shared with MCP.
9. Group heads carry no count and no share; done ideas are always the last two groups, closed by default.
10. Group sentences exist only for the built-in groups and the template's options, found by their stored option role; an option added from the board shows its name alone. Template fields carry a stored role and are never found by name.
11. Filters stay in the address; the bar holds Health, Owner and up to three shown list fields; the rest are under More.
12. Making the default is recorded in Settings › Changes; last write wins.
13. The idea's page is the issue page with a deferred idea part, at the issue's address.
14. A done idea's words are its transition note; Not doing requires one in the web's move panel (its first required note), never on the server.
15. Adding a field from the board offers six kinds (no checkbox) and no scale look; Impact and Effort are scales by the template.
16. Moving an idea by hand is Alt+↑/↓ in Our order; no drag on the list in this design.
17. The template always creates its own fields; a name taken by any active field gets " (Ideas)", so the board's fields are never shared at creation.
18. A status update's sentence is plain text, written in a plain field with Enter, and edited in place in that field; comments keep their editor.
19. Archived: an archived board blocks a second one and must be unarchived; work in an archived delivery project keeps counting and can be detached from the idea's side.
20. Views: on write, ids of fields not shown are dropped, not refused; on read, a group or sort on such a field falls back (the board's group, else stage; our order).

## Open questions

Each is built as the default named; the other answer's cost follows.

1. **Who adds people to the board.** Settled by the approved prototype ("anyone on the board can add you"): anyone on the board adds and removes Members; Admins stay an Admin's. Kept here only so the change from the first draft is visible.
2. **Who attaches delivery.** Built: `update` on the idea and on the delivery issue, the links' rule, so a developer who is not on the board cannot attach his epic. Other answer, `update` on the delivery issue and `read` of the idea: one exception in `LinkService.add` for `delivers`; half a day; it lets anyone in a delivery project change what an idea's share says.
3. **One idea per delivery item.** Built: at most one live idea (rule 2). Other answer, several: drop rule 2's count and rule 4's newest-wins, the delivery issue's line lists the ideas, the share counts an issue in each; a day.
4. **The share a week ago.** Built: today's work, done a week ago and still done. Other answer, the share as it stood a week ago: membership and statuses read from history at that moment per idea; about three days and a heavier read.
5. **Older done ideas.** Built: the list holds the last 90 days of Shipped and Not doing; older ones are in the plain list. Other answer, all of them: drop the bound, at the cost of a board read that grows forever.
6. **Updates on done ideas.** Built: none (no Update on Shipped or Not doing rows; the API still takes one). Other answer, allowed: draw Update on done rows; small.
7. **Custom field values over MCP.** Built: not writable (as today). Other answer, `update_issue` gains `fields: { name: value }` checked as REST's custom values; about a day, for every project, not only Ideas.
8. **The view's default for a reader not on the board.** Built: readers keep their own view too. Other answer, readers always see the board's default: the view commands refuse them; nothing else changes.

## Verification

API, end-to-end against PostgreSQL (`apps/api/test/ideas.e2e-spec.ts` and additions to existing files):
- The template: an Ideas project has the type, the five statuses, the fields switched on for Idea with the scale look on Impact and Effort, the board's default view, visibility `organisation_read`, every field's role and Horizon's option roles; a second answers `ideas_board_exists`, also while the first is archived; a name taken by an active field of any type gives "<name> (Ideas)", and none of the eleven is shared.
- Visibility: an organisation Member reads the board, its ideas, updates, comments and shares, and is refused (403, recorded) every write: create, update, transition, order, comment, update, attach, field, default view, adding a person; with a Member binding each is allowed, and adding or removing a Member is too, never an Admin; an `organisation_read` delivery project behaves the same; a token's limit hides the board; a write token cannot order; `readersOf` lists every member as a possible owner.
- The delivers link: both wordings; refused from an idea, to a non-idea, a second live idea for the same issue (`delivers_another`), a child whose epic delivers another idea (`epic_delivers`), and by the links' rules (both ends' `update`, archived, hidden as missing); two attaches of one epic to two ideas at once, one refused; history on both ends. Deleted and restored: delete an idea, attach its epic to another idea (allowed), restore the first idea (allowed), the newest link counts in the shares and in `delivers`, the older is inert, removing the newer lets the older count. Archived: work in an archived project keeps counting; detaching it from the idea's side with `update` on the idea alone succeeds; attaching it is refused. A child of an attached epic has `delivers: null`; a later parent change counting an issue in two ideas is not refused.
- The share: the set counted once across an epic's children and the same issue attached on its own, across two projects, without the epic itself; deleted issues and deleted epics left out; the four words' boundaries; `doneWeekAgo` against `resolved_at` set by the owner role, with its boundaries: 0 (no phrase), equal to today's (no phrase), a board younger than seven days, an old done epic attached today (counts as done a week ago), a reopened-and-redone issue (does not).
- The exception: a reader without Dispatch sees the share over the whole set, a hidden epic's title alone, "other work" when a hidden issue is attached, and no other column of a hidden row in the answer, by two tests: one walks the JSON for keys, project names, statuses, ids and counts of hidden rows; one compares the whole answer on a fixed fixture with the exact JSON expected. `GET /issues/IDEA-3/links` still lists only visible ends; Activity shows no hidden link event; the same for a limited token over MCP.
- Status updates: post with and without a sentence, the newest is the health (by the event, not the id), delete falls back, edit changes the body only and by the update's rule (`''` allowed, 2,001 characters refused, a comment's edit still by `commentBodySchema`), the writer and an Admin delete, a Member not the writer cannot; a retry of a live update with the same id, health and body answers it; post a health alone, delete it, retry the same id: 409 `id_conflict`; refused on a non-idea; comments list without updates; `lastCommentAt` ignores updates and deleted comments; Activity's comment items carry `health`.
- Views: mine, reset, default by a board member and refused for a reader; malformed ids refused, ids of a retired field dropped on write with 200; a stored column, group or sort of a retired field skipped or fallen back on read and back again once the field is restored; ideas holding a retired option grouped after the active options; the audit entry.
- Fields: a board member creates a field and changes a board field's options; refused on a shared field (`field_shared`), for a reader and for a token; retire stays Admin-only.
- The board read: every open idea in rank order, the 90-day bound, `truncated` past 1,000, its statements counted (at most six) and its `EXPLAIN` on 1,000 ideas with 5,000 delivery issues recorded in the PR.
- MCP: `get_issue` on an idea and a delivery issue; `post_status_update` against its REST twin; `list_ideas` grouping and filtering as the web's module does (the same fixtures); `link_issues` with `delivers`.
- Contracts: the new schemas; `ideas-view.ts` against a table of rows for every filter, sort and group.

Web unit specs: the row in every state above (no placeholder at rest; the health at one x is a style test of the zone's grid); the ticks; the health atom; the composer (pick a health first, Enter, Esc, Undo); the adder's split of sentences; Columns (show, move, add a field, options); the view's line and its three words; the Showing line's sentences; the filter bar's More; the briefing's sections and their signatures; the page's sections, its not-on-board form, Delivered by with hidden rows; `openIdea` called by every opener.

Browser flows (`e2e/flows/ideas-*.spec.ts`): the list at 1440 and 390, light and dark, with today's and sixty ideas, no horizontal scroll; a row's composer by mouse and by U, posting a sentence and a health alone, Undo; a field added and set on a row, its filter from More; "Urgent" added to Horizon and moved first leading the groups and the briefing; a view changed, kept after a reload, reset, made the default and opened by another person; the briefing's Now equal to the list's; two sentences and Enter putting an idea in; the idea's page: an update posted, edited and deleted, an epic attached by search and Enter and detached with Undo, the share moving when its child is done; the epic's line back to its idea; a reader not on the board (no adder, no Update, no editing); a reader without Dispatch on IDEA-3; keyboard: one tab stop per row, arrows, U, Enter; reduced motion; axe on each page.

Budgets: the initial bundle before and after (only the shell's share, about 1 kB); every component style under 4 kB.

A reviewer who did not build it compares the running app with the prototype (`row=1`, the list, an idea, the epic, on and not on the board, today's and sixty, both themes, both motions) at 1440 and 390, and checks that no row has a coloured edge, tint or count.

The merge bar for each delivery: `pnpm run ci` green on the branch; the delivery's checks above written and passing; one review by someone who did not build it, its findings fixed or answered before merge.

## Build order

Five deliveries, each with one review and one CI run; the plan (`plans/2026-11-27-wilco-ideas.md`) holds their tasks, merge bars and sizes.

1. **The model, the reads and MCP.** The whole migration; `organisation_read` in the four places and their specs; the template with roles, the kind, one per organisation, and the members rule; the delivers kind with rules 1 to 5; status updates in `CommentService` (body rule, retry, `health` on comments, the filters); the share, `GET /ideas`, `GET /ideas/:key` with the exception; `issueSchema`'s `projectKind` and `delivers`; MCP (`get_issue`, `post_status_update`, `list_ideas`, the wordings, `edit_comment`'s rule); `ideas-view.ts`; the web only where the contracts force it.
2. **The list you can show.** The sidebar entry, `/ideas` with its states, the row in both zones reading real state and share, groups and folds by the board's view, Show more, the adder, `openIdea`; the switcher and Projects page leaving the board out; the redirects; the command menu's rows; the demo seed.
3. **The row at work, filters and Briefing.** The composer on the row with Undo; editing owner and fields in place; Our order by Alt+↑/↓; the keyboard; `ideas-filter-bar` and the Showing line; Briefing.
4. **The idea's page and the way back.** The deferred idea sections, the done and not-on-board forms, the parts hidden on an idea, the move panel's required note, "Post an update…", the delivery issue's line, the Members page for people on the board.
5. **Views and fields.** The view and field commands; Group, Sort and Columns with Options and Add a field; the view's line with Reset and Make default; the 390 View menu; then the README, the design system's component table, and this design's "As built" notes.

## Later

- Filter, sort and group the delivery projects' issue lists by custom fields (approach J), with per-field indexes when measured slow.
- Paging the board when one organisation passes 1,000 open ideas.
- Custom field values over MCP (open question 7).
- The share as it stood a week ago (open question 4).
- A preview of an idea from the list, through `openIdea`, once the owner picks the shape.
- More than one Ideas board.
- A scale look chosen from "Add a field".

## As built (2026-11-28)

What the five deliveries built differently from this document, as their build reports record it, and the measured figures. Where the owner has still to choose, it says so.

**Delivery 1, the model, the reads and MCP.**
- The pitch is a first-block reader in `ideas-rows.ts`, not "the description's own Markdown parser": the API has no Markdown parser and no dependency was added. It takes the first block when it is a paragraph, drops images to their alt text, links to their text, code spans and emphasis, keeps escaped characters, and cuts at 280 characters with an ellipsis. The idea's page derives its pitch in the browser with `marked`'s lexer and does not cut it.
- No `ideas.module.ts`: the controller and the service join `AppModule` as every other module's parts do.
- `groupIdeas` and `sortIdeas` take the people's names as an optional argument, because a person field holds an id only. A group carries a key, a name, a sentence key and whether it is done.
- `listIdeasInput` takes `health`, `owner` and `stage` as arrays and `fields` as a record of arrays. `list_ideas` refuses an unknown field, option, stage, group or sort name with 422 naming the argument.
- On the board a Viewer binding stays an Admin's to give or take; a board Member adds and removes Member bindings only.
- The template's option colours, which this document leaves open: Horizon's Now `st-progress`, Next `st-review`, Later `st-todo`, every other option `st-todo`. The template records each of its eleven fields as `custom_field_created` by the person who made the board.
- `/me`'s `ideasBoard` names the board while it is archived, so the list can say it is archived.
- `GET /issues/:key/comments` does not exist: the Activity `comments` view, which MCP's `list_comments` reads, leaves updates out. `GET /issues/:key/updates` on an issue that is not an idea answers an empty page.
- `attached` counts only counting links whose work is live; `doneWeekAgo` is answered as the plain percentage, and the "from" phrase's rule (above 0, below today's) is applied where it is worded.
- `get_issue` says the day in the health line in UTC ("Tue 17 Nov"), as this document writes it.
- For the owner: "Being worked out" is stored with `st-review` as written here, but the status settings refuse `st-review` on a to-do status, so an Admin who renames it without sending a colour has it reset to `st-todo`. Either the colour becomes `st-reopened` or the settings gain an exception. Also open: whether the board should refuse the visibility `organisation` everywhere (the API takes any visibility for it, as written here).

**Delivery 2, the list.**
- Health weights are this document's 500 and 600, not the prototype's 550, 650 and 700; the signature's name is 600.
- Row hover is `--hover`, the backlog row's veil: `--surface-hover` does not exist and no colour token was added.
- The state zone is 420 px down to 900 px and 340 px below it, by the `(width < 900px)` rule (the plan asked for 340 at 1000).
- "Raised by" uses the idea's day of creation; "Started" and "Delivered" follow the prototype where this document is silent.
- The list's scroll and focused row are restored for Back inside the Ideas chunk, not by the router's scroll restoration, which would change every page and the initial bundle.
- No Undo after putting an idea in; a new idea lands at the end of Not placed (the API ranks a new issue last). "Show more" and "Older ideas" are the app's link buttons.
- The group head copies the backlog fold's markup and tokens (a feature never imports another); the backlog's slide of the groups below a fold is not ported.
- The adder and New idea show while the board loads; for a reader not on the board they leave once the answer says so and the card moves up once.
- The demo seed fills a board that exists without its ideas and gives Depot floor an epic. Every seeded day reads "Today", because the seed writes through the public API at the moment it runs; backdating needs database writes, which the owner has still to allow or decline.

**Delivery 3, the row at work, filters and Briefing.**
- A field changed in place says so in a toast with Undo ("Owner of “…”: Piotr."), which this document's "No toast on a save" does not have. The owner has still to confirm which he wants.
- The composer fades in by opacity and the rows under it slide to their new place by transform; nothing above it moves.
- The filter bar wraps at narrow widths as the app's other bars do; it does not scroll inside itself. Its pills are the app's (hairline edge, active ring), labelled with the field's own name ("Customer segments").
- Which list fields are pills: the shown non-scale list fields in column order, then the Area and Customer segments role fields, three at most. Scales and the rest are under More. More is always drawn.
- Showing line sentences this document does not quote follow the prototype, or read "Showing ideas with no update yet.", "Showing the ideas nobody owns.", "Showing ideas with no area.". The owner's empty choice is "Unassigned", as the app's assignee menus say it.
- The people menus, the history rule, the debounce, the move sentence and the board's `.summary` rules are written again in the Ideas chunk in the same words, because a feature never imports another.

**Delivery 4, the idea's page.**
- The idea's key line is stage control, kicker and "⋯"; the key is in Details. The kicker is the Area-role field's value.
- Details: Impact and Effort before Category, the board's further fields in a group of their own before Key, empty rows kept with "Set" on hover or focus, no option glyphs and no chevron at rest. Impact and Effort are words there, not ticks.
- The share is the epic page's part at its size (a 220 px bar, 13 px words). The frame, the rail and the title wrap are the issue page's.
- Delivered by uses the links picker's rows; the "Delivers the idea" line's words are `--text2` and its link the app's link. Detach and the Undo of an attach say "DPF-41 no longer delivers this idea.".
- The stream keeps updates on a Not doing idea; "X deleted an update" in every case; Edit is a `textarea` (Enter saves, Shift+Enter breaks a line).
- The issue page's own chunk grew by 8.15 kB raw for the gates, the crumbs and the header's idea branch; the idea's sections are their own chunk.

**Delivery 5, views and fields.**
- The Changes sentence says "made their view the board’s default", not "her view": the app has no pronoun for a person. The column that is the grouping is left out of its columns; the health never is.
- An own view saves on an archived board (no 409 is listed for `PUT` or `DELETE /ideas/view`); the default and both field commands answer 409 `project_archived`.
- "Shared" means set up in another project: any `custom_field_project` row outside Ideas, switched on there or off, as "Fields and options" defines it. Switching a field off in Dispatch does not hand its options back to the board, because its issues there still hold its option ids. Columns says "Shared with another project: an Admin changes its options." and does not name it: `boardFieldSchema.shared` is a boolean, and naming the project could tell a reader the name of a project they cannot open.
- A field added from the board is switched on for the project's default type (the first active standard type), bumps the board's configuration version, and is recorded with the board as target when refused.
- A known race is marked in the code: an Admin switching a board field on in another project while a board member edits its options can both commit. The upgrade is to lock the field row when switching.
- A change is drawn at once; the server's answer is then what is drawn, and a failure puts back the last view the server answered with "Your view was not kept. Try again.".
- Columns rows are 34 px (the prototype's), a `dense` mode of `reorder-list`; the settings lists are unchanged. The panel is pushed into the window when it does not fit under its button, so at 390 its foot (Add a field) can be reached.
- Group, Sort and Columns carry no glyphs, the find field is 196 px and a long value is cut at 120 px, so with no filter the controls share the pills' line at 1440. From 640 px they always show with their values; when the pills leave no room they take their own right-aligned line under the pills, as the prototype's bar wraps, so picking a filter can move the list down by that line. The one View menu takes their place below 640 px only.
- Options is the settings' field form (one option editor) in an embedded mode inside the 340 px panel, whose width never changes: the panel's head names the field beside "‹ Columns", the form's heading is for screen readers, the type and the colours' explanation are left out, option rows are plain (no frame), each colour is one glyph button opening the app's colour panel (all eight colours), Retire and Remove are quiet text buttons of one width, and the prototype's sentence closes it ("For everyone on the board, at once…"). The inputs keep the app's 40 px height (the prototype's are 32), as the Add a field form beside them does. The panel is placed again whenever its height changes, so Options and Add a field stay inside the window's 16 px margins.
- After Add a field, every kind's empty slot is named at the facts line's end on every row for that visit. Only a "One of a list" field also gets its menu opened on the first row, because the row edits single-choice list fields only. **For the owner:** the design says a Person field's menu opens on the first row too (and "a list" could include Several of a list). The row cannot do this yet. A person field's value is not drawn on the row at all, because the board's answer carries person ids and no names. Doing it means adding names to the board read (a contract change), or reading the board's people on load, and building a several-choice row control. Until then, Person, Several of a list, Text, Number and Date are filled on the idea's page.
- A new field becomes a pill of the person's bar when it is among the first three list columns of their view; otherwise it is under More.
- A label and its value inside a field's menu button on the row are spaced as a read-only fact's are ("Region North").

**The polish (after delivery 5).**
- The view's line follows what is true: "Your view.", Reset and Make default show only while the person's own view differs from the board's default (same columns in the same order, grouping and sort). After Make default the line leaves; it comes back if someone makes another default. This replaces "the 'Your view.' line shows whenever they have a row" under "The web: the list": a person whose view equals the board's still has their own row, but no line says so. Delivery 5's note on Person fields above is answered by the fourth point.
- An archived board changes no view: `PUT /ideas/view` and `DELETE /ideas/view` answer 409 `project_archived`, as the default and the field commands do (this replaces delivery 5's note that an own view saves on an archived board). The list says "The Ideas board is archived: your view stays as it was." in a toast and puts the controls back; a refused Reset keeps the line and focus on Reset.
- Columns names the projects a shared field is set up in: `boardFieldSchema.sharedWith` holds those projects' names, in the board read only, and only when the reader may read every one of them (by `visibleProjectIds`, inside the fields statement, so the board read stays six statements); otherwise it is empty and Columns says "another project". The rule: no project name reaches a reader who cannot read that project, so a field set up in Dispatch and Depot floor names neither to a reader without Dispatch. The field commands' answers carry `sharedWith: []`. Pinned in `ideas-leaks.e2e-spec.ts`.
- The board's answer carries `people`: the people the rows' person field values name, among the board's readers (its people), never the board's whole people; a seventh statement only when a person field holds a value. A person who no longer reads the board (disabled) is left out and the row says "Someone", as the rail does. A Person field's value is drawn on the row as the owner is drawn (the field's name, then the face and name) and changed in place with the owner's select (the board's people, found by typing, Clear last while it holds someone, as the rail's person field). After Add a field a Person field's menu opens on the first row, once the board's people are read. "Several of a list" is read on the row as words joined on one line, cut with an ellipsis at 240 px, the whole of it in the title; it is changed on the idea's page, so its menu does not open on the first row after Add a field and Columns stays open.
- An idea's Details draw Impact and Effort (the board's scale fields) as the scale's ticks with the word, as the list's rows do, in the property select's trigger and read-only; the options stay words, as on the row. The flag is the idea part's (`IdeaRailRow.scale`); a delivery issue's rail is unchanged. Horizon and Category stay words: an outlined chip inside the property select's rounded hover and open field would be a box inside a box.
- A move saved on the idea's page whose state read then fails no longer keeps the old stage's form: the idea's part says "The idea could not be read." with Try again (the page's ordinary failed state, where the share stands), and the state is read once more when the window is next focused. A first read that fails says the same.

**Measured.**
- The board read (`GET /ideas`), 1,000 ideas with 5,000 delivery issues, 1,100 delivers links, 3,000 updates and 1,000 comments, median of seven after a warm run: 35.7 ms as a board Member without one delivery project, 32.7 ms as the Owner; `GET /ideas/IDEA-3` 7.4 ms and 7.1 ms. Per statement as the Member: board 0.013 ms, statuses 0.028 ms, fields 0.121 ms, views 0.007 ms, ideas 16.6 ms, shares 8.2 ms; the idea's lookup 0.022 ms, its row 0.123 ms, its share 0.123 ms, the visible delivery 0.113 ms (it starts from the idea's links and probes `issue_pkey`, down from 5.5 ms), the hidden statement 0.047 ms, child counts 0.033 ms.
- With stored views (500 other people's views, the default and the reader's own), the views statement is two index probes on `board_view_project_id_user_id_key`, 0.021 ms; the upsert of a view 0.049 ms. The whole read was then 68.2 ms with an own view and 65.2 ms without, on a rebuilt fixture on a busier machine, so not like for like with the 35.7 ms above.
- The initial bundle: 395.40 kB before the board, 395.93 kB with the shell's share (`main-*.js` 345,905 to 346,428 bytes, +523 B), 395.75 kB after delivery 4's integration (`main-*.js` 346,255 bytes), unchanged by delivery 5 (395.75 kB, `main-*.js` 346,255 bytes). The warning is at 396 kB. The Ideas page chunk is 111,175 bytes after delivery 5 (76,340 before it); the field form is deferred in its own chunk. No component style passes 4 kB.
