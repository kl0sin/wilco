# wilco: product design

Status: approved by the owner on 2026-11-19. "The owner" is the project's maintainer.

This document covers the whole product at the level of decisions, and the first phase (the foundation) in enough detail to plan the build. Phases 2 to 5 are listed, not designed. Each gets its own short design before it starts.

Section 18 lists which decisions the owner made, which are proposals, and which are still open. Anything not listed there as the owner's decision is a proposal and can change in review.

## 1. Intent

wilco is an open-source issue tracker that a team hosts itself and uses instead of Jira. It has Scrum and Kanban boards, a backlog with sprints, a small service desk with a public request form, a complete change history, and an MCP server so that the AI assistant a person already uses can do everyday issue work as that person.

It is built by one developer in spare time. One software team will adopt it first and move its work over from Jira Cloud. After that it is open to anyone.

Why build it:

- Jira is slow to work in and its configuration is hard to understand. The aim is the same flexibility (types, fields and workflow per project) in a form a person can follow.
- Assistants such as Claude Code and Codex should be able to read and change issues easily, safely and as the person who runs them.
- A team must be able to show what happened to any issue: who changed what, when and how.

## 2. Goals, non-goals, anti-goals

### Goals

- A team runs its daily work without Jira: board, backlog, sprint, issue page.
- Everyday issue work (find, read, create, edit, move through the workflow, comment, link, plan a sprint) can be done by a person's assistant over MCP, as that person, under the same permissions, recorded in the same history. Administration and deletion stay in the interface.
- Every change is kept with who made it, when and through which channel. History is never edited or deleted.
- Issue types, statuses, workflow and fields are set per project on screens a person understands. A project can be saved as a template and new projects start from a copy.
- Customers send a request without an account, through a public form or by email, and follow it by email.
- Users, groups and roles give access to the organisation or to single projects.
- One container plus PostgreSQL is enough to host it.
- The interface has its own look (Beacon), in light and dark.
- Work moves over from Jira with keys, dates and authors kept.

### Non-goals

- Test case management.
- A model running on the server, a chat panel, automatic summaries.
- Formal compliance features (signed exports, retention policies, access-review reports). They are deferred. The history they would rest on is in the model from the start.
- A hosted multi-tenant service. One install serves one organisation.
- Roadmaps, Gantt charts, dashboards and time tracking. A horizon of ideas (now, next, later) shown as groups of a list is not a roadmap chart and is in scope (Ideas design, 2026-11-27).
- A rule builder for automation. Single built-in rules arrive with the features that need them.
- Mobile apps.

### Anti-goals

These would make the product a failure even if it works:

- Configuration spread over layers of shared schemes.
- AI features that interrupt, or that a person cannot switch off.
- Assistants acting as a shared bot, so that nobody is accountable for a change.
- A change that leaves no history entry, or a way to rewrite history from the application.
- An internal note that reaches a customer.
- A generic SaaS look.

## 3. Constraints

- One developer, spare time, working with AI coding assistants. The surface stays small and the infrastructure boring.
- Angular for the frontend and NestJS for the API.
- Self-hosted and reachable from the internet, because customers use the request form and Git hosting sends webhooks.
- The repository is meant to be public. Nothing from any adopter goes into it: no names, keys, data or branding. Mockups and examples use the invented project "Fleet" (FLT).
- No model key is needed to run any part of the product.

## 4. Approaches

Three ways to get there were considered.

**A. Extend an existing open-source tracker.** In November 2026 none of the trackers looked at (Plane, OpenProject, Taiga, Huly) offered boards, a small service desk, a complete history and an MCP server on one model in their open editions, and none is built on Angular and NestJS. Extending one would mean owning a large foreign codebase in another stack.

**B. One process, one database (chosen).** A NestJS application serves the REST API, the MCP endpoint, background jobs and the built Angular app. PostgreSQL holds everything, including the job queue and search. One service layer is the only way to change data, so the web interface, REST, MCP, the form and email all get the same rules, permissions and history.

**C. Separate services.** An API, a separate MCP server, a worker, Redis for queues and realtime, and a search engine. This scales further but costs every self-hoster four more things to run, and a separate MCP server would duplicate authentication and lose the request context that history needs.

B was chosen because the product's main promises (one history, one set of permissions, easy self-hosting) all come from having a single write path in a single process. The parts that might need to move out later (queue, file storage, MCP library) each sit behind one small module.

### Choices inside B

Versions and the state of the alternatives are as found on 2026-11-19. Pin exact versions when the repository is set up, and recheck a runner-up before switching to it.

| Area | Choice | Runner-up, and why it was not picked |
|---|---|---|
| Frontend | Angular 22 (standalone, signals, zoneless), TanStack Query for server data, plain signals for interface state | NgRx SignalStore: caching, rollback and invalidation would be hand-written |
| Interface parts | Angular CDK and Angular Aria (unstyled) with own tokens, Tailwind CSS 4 | spartan/ui, PrimeNG, Material: each brings a look to work against |
| API | NestJS 12, plain controllers, zod 4 schemas in a shared contracts package. The contracts use `zod/mini` to keep the web bundle small; the API's own settings use full zod | oRPC: its next major was in beta. nestjs-zod: did not yet support NestJS 12 |
| Database | PostgreSQL 18 | PostgreSQL 17: no native `uuidv7()`. MySQL, SQLite: weaker JSON, search and queue support |
| Query layer | Kysely 0.29 with hand-written SQL migrations run by Kysely's own migrator, and generated types (kysely-codegen) | Prisma and Drizzle: the next major of each was still a release candidate |
| Sign-in | Better Auth inside the API process | Keycloak, Zitadel: a second service to run. Auth.js, Passport: no later OAuth server |
| Permissions | Fixed roles checked with CASL in the service layer | Permission schemes per project: configuration nobody asked for. A relationship engine (OpenFGA): another service |
| MCP | Official TypeScript SDK v2 as a module inside the API | A separate server wrapping REST: second deploy, loses request context. A community NestJS wrapper: depends on one maintainer |
| Jobs (from phase 2) | pg-boss | graphile-worker (the swap target). BullMQ: needs Redis |
| Realtime (from phase 2) | Server-sent events | WebSocket: only needed for live co-editing or presence |
| Search (from phase 2) | PostgreSQL full-text search and trigram | A search engine: another service to patch and back up |
| Ordering | One rank string per issue (fractional-indexing) | Integer positions: a move renumbers many rows |
| Editor (from phase 2) | Tiptap 3 with Markdown as the stored format | Storing editor JSON: unreadable for assistants and in history |
| Files (from phase 2) | Local volume behind a small storage module, S3 optional | S3 only: more to run for a single instance |
| Repository | pnpm workspaces. Turborepo is added when build times call for caching | Nx: its plugins did not yet support NestJS 12 |
| Licence | Proposal, not a choice: AGPL-3.0-only, DCO sign-off, no CLA. The licence is not chosen yet (see section 18) | Apache-2.0: allows closed rehosting. Fair-source licences: not open source |

## 5. Concepts

- **Organisation.** One per install. It owns people, groups, projects, custom field definitions and templates.
- **Project.** Has a key (for example FLT), issues, and its own configuration: issue types, statuses, workflow transitions and switched-on fields.
- **Template.** A saved copy of a project's configuration. A new project gets its own copy, so changing one project never changes another. Two templates ship with the product, see below.
- **Issue.** One kind of record for all work: task, bug, epic, idea, customer request. It has a type, a status, a title, a Markdown description, an assignee, a reporter, a priority, labels, a size, an optional parent, a position in the project's order, and custom field values.
- **Key.** Project key plus a number, for example FLT-449. Keys are the identifier people and assistants use. From phase 3, a key that changes (import, project rename) keeps resolving through an alias, and an old project key stays reserved.
- **Status.** Belongs to a project and has a category: to do, in progress or done. Features rely on the category, never on a status name.
- **Workflow.** The allowed transitions between a project's statuses. One workflow per project.
- **Resolution.** A done-category status can carry a list of reasons (for example Duplicate, Won't do, No repro). Moving an issue into it asks for one. The reason is cleared when the issue leaves the done category.
- **Size.** A built-in, optional field with the values XS, S, M, L, XL. Cards show it and sprint planning tallies it. There are no story points.
- **Custom field.** Defined once for the organisation (name, type, options), so it means the same everywhere and can be filtered across projects. A project switches a field on and says for which issue types it is shown and required.
- **Priority.** A built-in field on every issue with five levels: Highest, High, Medium, Low, Lowest. New issues start at Medium. It can be filtered and sorted on. The mockups do not show it yet: it sits in the Details rail of the issue page, and on cards and rows it appears as a small glyph only when it is above Medium, outside the two-chip budget.
- **Order.** Each project has one order of issues, set by hand. Backlog, sprints and board columns are filtered views of it. Priority says how important an issue is, the order says what is worked on next, and changing one does not change the other.
- **Board.** A view of the project's issues by status. Its columns are the project's open statuses in their order, and done-category statuses sit in a side panel. A Scrum board shows the active sprint, a Kanban board shows everything open. Decided in phase 2 part B (its plan, decisions 3, 4 and 6): a board neither merges nor hides statuses (one column per open status, as the owner decided), and there are no swimlanes and no WIP limits. Each project has one board with two scopes chosen in the address, `?scope=sprint` (the active sprint) and `?scope=open` (every open issue); without one the API picks the sprint when one runs, and says which it chose. Nothing about a board is stored: no board table, no board setting. The done panel of the Kanban scope shows the issues resolved in the last 14 days, and the panel shows at most 30, then links to the issue list filtered to the done statuses.
- **Sprint, release, epic, link, comment, attachment.** As in other trackers. They arrive in phase 2.
- **Idea.** An issue in a project that uses an ideas workflow, linked to the delivery issues that came from it. Dedicated views arrive in phase 5.
- **Customer request.** An ordinary issue that also knows its customer and how it arrived. See section 12.
- **Channel.** How a change arrived: web, API, MCP, email, form, automation or import. It is stored on every history entry and shown in plain words ("over MCP").

### Built-in templates

| | Software team | Simple |
|---|---|---|
| Issue types | Task, Bug, Epic | Task |
| Statuses, to do | To do, Reopened | To do |
| Statuses, in progress | In progress, Code review, Ready for QA, In QA | In progress |
| Statuses, done | Done, Closed (resolutions: Duplicate, Won't do, No repro) | Done |
| Transitions | Any status to any status | Any status to any status |
| Custom fields switched on | None | None |

Built-in templates are files in the repository. A team that wants a strict path removes transitions in project settings.

### Changing configuration that issues already use

- A status or issue type that has issues can only be removed after choosing where those issues go.
- Switching a field off hides it and keeps its values. Switching it on again brings them back.
- Making a field required applies from the next time an issue is saved. Existing issues are not blocked.
- A field's type cannot change after it is created. Options can be renamed. A removed option stays on the issues that have it, shown as retired.

## 6. Architecture

### Layout

```
apps/web            Angular application
apps/api            NestJS application: REST, MCP, jobs, serves the built web app
packages/contracts  zod schemas and types shared by web, api and MCP tools
```

### One write path

Every change to an issue, a project or access goes through an application service in `apps/api`. The service checks permission, applies the change and writes history in one database transaction. REST controllers and MCP tools are thin: they validate input with the shared schema, build the caller, and call the service. Nothing else writes to the tables. A test fails the build if another module writes to issue tables.

Better Auth owns its own tables (users, sessions, accounts). Only its sign-in and session routes are exposed. Creating, changing or removing users and tokens goes through wilco services, so those changes are checked and logged like any other.

The caller is one object passed to every service call: who (user id), how they proved it (session or token, and its id), which channel, and the token's scopes if any. Permissions are worked out from it once per request by the guard, and again under the organisation lock for the changes that take that lock (role changes, disabling and enabling a person), so such a change never runs on rights its caller lost while it waited.

### API

- REST under `/api/v1`, JSON. Request and response shapes are zod schemas in `packages/contracts`. A small validation pipe applies them. The same schemas produce the OpenAPI document and the MCP tool schemas (`z.toJSONSchema()`).
- Identifiers are UUIDv7. The client may supply the id of a new record. A create that repeats the id of a record the same caller created returns that record (any other clash is an error), which makes retried creates safe without a separate idempotency store.
- Issues and other records that people edit have an integer `version`. An update sends the version it was based on and gets a conflict response if the record has moved on.
- Lists use cursor pagination.
- One exception, since 2026-11-24: `GET /api/v1/issues?text=` is the command menu's search across every project the caller can read, one short page (`limit`, 7 by default, 20 at most) and no cursor. It runs through `IssueService.search` with `search_issues`'s text rule and order (part of the title in any case, or the start of a key; newest change first; text 1 to 100 characters, anything else in the query refused with 400 `invalid_request`), leaves archived projects out as `search_issues` does when no project is named, and adds each result's project key and name. A hidden project's issues neither appear nor take a place in the page, so a word that lives only there answers like a word that lives nowhere. No text index: on 100,000 invented issues one search took 37 to 56 ms in the database, and a trigram index on the title would not be used while the same condition also matches the key's start.
- Organisation settings, since 2026-11-24: `GET /api/v1/organisation` answers `{ name, timeZone, version }` to every person with an organisation role (the zone in use, as `today` reads it: `UTC` until one is set), and `PATCH /api/v1/organisation` (`{ version, name?, timeZone? }`) changes them for Owners only (`updateSettings`; Admins and Members get 403, recorded as `organisation_updated` with outcome denied). The name follows a project name's rule; the zone must be an IANA name Node accepts, is stored in Node's spelling, and must also be listed in PostgreSQL's `pg_timezone_names` (else 422 `invalid_value`), since PostgreSQL counts the days. A success records `organisation_updated` with `fields` (`name`, `timeZone`), never a value. Changing the zone moves "today" and nothing else: no sprint date is rewritten. Not offered over MCP: a token never administers anything. On the web (2026-11-25, the approved org-settings prototype, variant B): `/settings` is the organisation's settings, "Organisation" in the sidebar's Workspace group for every role, built as a project's settings are: General (the name, and the zone from a searchable list of every IANA zone the browser knows, with what the change does to the days said before saving), and Custom fields (the former `/settings/fields` page, now its section, linked for Owners and Admins). Admins and Members read General.
- Deleting and restoring issues, as built on 2026-11-26 (API only): `DELETE /api/v1/issues/:key` answers 204 and `POST /api/v1/issues/:key/restore` answers 200 with the issue, for whoever has `administer` on the project (its Admins, organisation Owners and Admins); no new CASL action. Each takes the project row lock that creates and moves take, sets or clears `deleted_at` and `deleted_by`, adds 1 to `version`, stamps `updated_at` and writes one `issue_event` row of kind `deleted` or `restored`; history answers carry the two kinds, worded "deleted this issue" and "restored this issue". Refusals in order: a hidden or missing project or issue 404 (not recorded); no `administer` 403, recorded as `issue_deleted` or `issue_restored` with outcome denied and the issue as target, whether or not the issue is deleted; already deleted or already live: the same answer again, nothing written; an archived project 409 `project_archived`; a restore whose status or type was retired meanwhile 409 `restore_retired` (builder's rule pending the owner's decision on restoring a retired status or type). A deleted issue answers 404 to everyone, its Admins included (the documents do not say it stays readable), and every list, board, search, comment and activity route already leaves it out. The rank stays with the deleted row, which the unique key covers, so a restored issue returns to its place. No MCP tool (section 10). The web (2026-11-26): Delete only, as a typed-only verb of the issue page in the command menu for a project's Admins in a project that is not archived ("Delete DSP-14…", found by "delete issue", "delete the issue", "remove issue" or the label's start, never in the empty list), through the app's confirm dialog with Cancel focused; deleted, the issue list opens with a toast and the issue leaves the menu's Recent; a 404 keeps the page with "DSP-14 is no longer there.", and a 403 or an archive keeps it with the save refusal's sentence and reads the project again. It has no visible place until one is approved, and the web has no Restore.
- Unknown paths under `/api` and `/mcp`, and any other request nothing answers, get a JSON 404: `{ statusCode, code, message }`. Deep links get the web app.
- An error that carries its own `code` keeps its own `statusCode`, `code` and `message`; any other answers with the generic body for its status: `{ "statusCode": 404, "code": "not_found", "message": "Not found" }` for Nest's own 404 and any request nothing answers, `{ "statusCode": 400, "code": "bad_request", "message": "Bad request" }` for malformed JSON or a malformed URL, and `{ "statusCode": 413, "code": "payload_too_large", "message": "Payload too large" }` for an oversized body, on wilco's own routes (over 100 kB) and on the Better Auth routes under `/api/auth` (over 16 kB, refused before Better Auth reads the body). A validation error also carries `fields` (field name to a code word, never the value sent), and a version conflict carries `version` (the current one).
- The Angular app uses a thin typed client built on the contracts.

### Data on the client

TanStack Query holds server data. One query per project loads light rows for all open issues, and lists (later board and backlog) are computed from it. The issue page has its own query. Changes are applied optimistically and rolled back on error. Phase 1 holds server data in small signal stores over a typed `fetch` client, with the same optimistic changes and rollback; TanStack Query is added with the board in phase 2, when lists start to share data. As built in phase 2 part B (plan decision 27, a departure): the board, like the backlog, is a page store of signals over the typed client, because no plan adds a dependency and the board works without one; it reads again after the person's own refused move, a scope or filter change and a return to the tab, and another person's moves show on the next read. TanStack Query and the server-sent events below are still to come. A board move is the one write not guarded by the version it was based on (plan decision 10): it names the status the card showed (`fromStatusId`), so a move does not fail because somebody fixed a typo meanwhile; a move from a status the card no longer has is refused as `status_changed`, and the same move sent twice answers the card and writes nothing.

### Background work and realtime (phase 2)

pg-boss runs inside the API process and jobs are enqueued in the same transaction as the change that causes them. Its schema is created by the migration step, not by the running application. The API pushes "this record changed, now at version N" events to browsers over one server-sent-events stream per tab, authenticated by the session cookie.

### Text

Descriptions and comments are stored as Markdown (GitHub flavour). Mentions and issue references are stored as stable ids in a reserved link form, `[@Name](mention:user/<uuid>)` and `[FLT-449](issue:<uuid>)`, so they survive renames and key changes. Turning bare keys and @handles into this form on save arrives with mentions in phase 2. Phase 1 edits Markdown in a plain text area with a rendered view, rendered with `marked` (GitHub flavour, raw HTML shown as text) and cleaned by Angular's sanitizer. The rich editor arrives with comments in phase 2.

As built in phase 2 (2026-11-24, design `2026-11-24-wilco-description-editor-design.md`): descriptions are written in a WYSIWYG editor on the issue page and in the New issue dialog, Tiptap 3 on ProseMirror with `@tiptap/markdown`, and what is stored is still the Markdown, so the REST API, the history and assistants over MCP read and write the same text. The read view is unchanged. The editor loads only when someone edits (its own chunk; the plain Markdown text area stands in while it loads, and stays with a quiet line if it cannot load). A save writes back every block, list item and table row the person did not touch byte for byte, each line with its own line ending; typed text goes into the block's own source, so the author's emphasis, escapes, links and soft line breaks stay, and only what cannot be placed that way (a new block, a formatting change) is written by the editor's serializer. A block it cannot draw or write back as it came (raw HTML, comments, entities, footnotes and reference links, a link to a script address, a list it would nest otherwise) opens as a "Kept as Markdown" block, edited as text and saved verbatim. A corpus of 106 documents runs in the web app's unit tests and a browser flow types into each: both fail on any byte changed besides what was typed. The toolbar has bold, italic, strikethrough, inline code, a link (web, mail and same-site addresses only), two heading levels, bullet, numbered and task lists, quote, code block, undo, redo and a "Markdown source" toggle; Markdown shortcuts work while typing, pasted Markdown becomes content and pasted rich text is cleaned to what the editor has. Not in it: uploading images or files, mentions, a slash menu, inserting tables (a table already there is edited cell by cell; Enter does nothing in a cell, which is one line of Markdown), comments.

## 7. Data model

### Rules

- PostgreSQL 18. Primary keys are `uuidv7()`. All times are `timestamptz` from the database clock.
- Two database roles. A migration role owns the tables. The application role has ordinary rights on working tables and only INSERT and SELECT on the two history tables. The running API only ever connects as the application role.
- Rows that belong to the organisation directly carry `org_id` (project, role binding, custom field, template, token, audit log). Rows under a project inherit it through `project_id`. No row-level security.
- Issue numbers come from a counter on the project row, incremented in the create transaction. `UNIQUE (project_id, number)`. An import can set the number, and the counter then moves above the highest imported number.
- `issue.rank` is a text key with `COLLATE "C"`, unique per project, computed only on the server. A new issue goes to the end. A move (changed on 2026-11-21 by the phase 2 part A plan, decisions 3 to 8) names the moved issues (1 to 50, moved as one block in the order sent) and one place: right before or after a neighbour, or the top or bottom of a list (the backlog or a sprint). It runs under the project row's lock, the lock creating an issue already takes, so moves and creates in one project follow one order; it writes the block's keys in one statement (the rank constraint is deferrable, so one statement may hand a key from one issue to another), and when a key would pass 64 characters it rewrites every key of the project in the current order, which changes no order and writes no history. A move is written to history as the field `rank`, one row per moved issue, with the place in words ("after FLT-512", "top of Sprint 15"); it changes neither `version` nor `updated_at`, so a reorder never conflicts with somebody's open edit. A move that leaves the issues where they are writes nothing.
- Custom field values live in `issue.custom_values`, a JSON object keyed by field id. Select values are stored as option ids. Field ids are validated as UUIDs before they reach SQL.
- Nothing that history points to is hard-deleted: issues, users, tokens, and later comments, attachments and links. Deleting an issue sets `deleted_at` and `deleted_by` and writes a history entry. Revoking a token sets `revoked_at`. Removing a person sets `disabled_at`. Foreign keys from the history tables never cascade.
- Nothing is purged in this version. Removing stored content for a legal reason is a manual operation on the database by the operator.
- History refers to people by id only and names are looked up when history is read, so changing one user row anonymises a person everywhere except in free text that others wrote about them.
- Rows that can come from an import carry `source` and `external_id`, unique together, so an import cannot write the same thing twice.
- Imported rows use `source = 'jira:<site host>'`; `external_id` is Jira's issue id, `<issueId>:created`, or `<historyId>:<item index>`. A project being imported has `importing_since` set and takes no new issues.

### Tables in phase 1

Column lists show what matters to the design. The builder completes them.

| Table | Purpose and notable columns |
|---|---|
| `organisation` | The single organisation: name, settings (`timeZone`), `version` (compared and raised by `PATCH /api/v1/organisation`) |
| `user`, `session`, `account`, `verification` | Owned by Better Auth. `user` gains `kind` (internal or customer), `disabled_at` and an avatar choice |
| `api_token` | `user_id`, `name`, `secret_hash` (SHA-256), `prefix`, `scope` (one value, `issues:read` or `issues:write`; write includes read), `project_ids` (1 to 50, optional), `expires_at` (required, at most 366 days), `last_used_at`, `revoked_at`; the application role may only stamp the last two |
| `role_binding` | `principal_type` (user, later group), `principal_id`, `scope_type` (organisation or project), `scope_id`, `role` |
| `project` | `key`, `name`, `visibility` (organisation or private), `next_issue_number`, `archived_at`, `config_version` (one version for the whole configuration, compared and raised by every settings command) |
| `issue_type` | Per project: `name`, `icon` (task, bug or epic), `level` (epic or standard), `position`, `retired_at` |
| `status` | Per project: `name`, `category`, `position`, `color`, `resolutions` (done statuses only), `retired_at` |
| `workflow_transition` | Per project: `from_status_id` (null means from any), `to_status_id`, `name` |
| `custom_field` | Per organisation: `name`, `type` (text, number, date, checkbox, select, multi-select, user; never changes), `options` (id, label, colour, retired; select types only), `position`, `version`, `retired_at` |
| `custom_field_project` | Switches a field on for a project: `enabled`, `required`, `type_ids` (the issue types it applies to, null for all); one row per project and field, never deleted |
| `issue` | `project_id`, `number`, `type_id`, `status_id`, `resolution`, `title`, `description`, `assignee_id`, `reporter_id`, `priority`, `labels`, `size`, `parent_id`, `rank`, `custom_values`, `version`, `created_via`, `resolved_at`, `deleted_at`, `deleted_by`, `source`, `external_id` |
| `issue_event` | Issue history, see section 8 |
| `audit_log` | Security and administration history, see section 8 |

`issue.resolved_at` is set when an issue enters a done-category status and cleared when it leaves. `issue.created_via` is the channel the issue arrived through. It later drives the "via Desk" chip and the marking of outside text for assistants.

Tables for groups, saved templates, key aliases, comments, attachments, links and releases come with the phases that need them. Phase 2 part A adds `sprint` (per project: `number`, `name`, `goal`, `start_date` and `end_date` (the last day, inclusive), `ended_at`, `version`; never deleted, an ended sprint frozen by a trigger) and `issue.sprint_id`, with a foreign key that includes `project_id`, so an issue can only hold a sprint of its own project. Comments and attachments get a visibility (internal or public) in their first migration. Phase 2 part B adds `board_visit` (`0010_board_visits`: `user_id`, `project_id`, `seen_at`, one row per person and project, the time they last saw the whole board). It is a person's own read marker, like `api_token.last_used_at`, so it writes no history and no audit entry; the application role may insert it and update `seen_at` only, never delete it.

As built in milestone 6: `role_binding` holds project roles too (`scope_type` project, `role` Admin, Member or Viewer, a check that a project binding names a project role and an organisation binding an organisation role), with the index `role_binding_by_project` for a project's members, and the issue list reads `issue_project_list (project_id, (resolved_at is not null), rank) where deleted_at is null`, which matches its order. The person who creates a private project gets an Admin binding in it.

As built in milestone 7: the migrations are numbered in the order they reached the integration branch, `0007_project_importing` (milestone 4), `0008_project_configuration` (milestone 7), `0009_order_and_sprints` and `0010_board_visits` (phase 2). `0008_project_configuration` adds `project.config_version`, `retired_at` on `issue_type` and `status` (rows that history points to are retired, never deleted), names unique case-insensitively among a project's active types and statuses and among the organisation's active fields, the checks the code relies on (type icons, palette colours, resolutions only on done statuses, at most 20, no transition from a status to itself), the tables `custom_field` and `custom_field_project`, and the index `audit_log_project` for a project's configuration changes. The column of a field's options is `options`, not `config` (milestone 7 plan decision 19): it holds only the options. The application role may update only the columns the product changes, so a project's key, a type's project or a field's type cannot change in SQL either.

## 8. History

Two append-only tables, written by the application in the same transaction as the change.

### Issue history: `issue_event`

One row per changed field. A save that changes three fields writes three rows that share a `request_id`, and the interface shows them as one entry.

| Column | Meaning |
|---|---|
| `id` | bigint identity |
| `issue_id`, `project_id` | What changed |
| `occurred_at` | When it happened. For imported entries this is the original time |
| `recorded_at` | When the row was written |
| `actor_id`, `actor_kind` | Who. Kind is user, automation or system. `actor_id` is a user id, and is empty for automation and system |
| `via` | Channel: web, api, mcp, email, form, automation, import |
| `credential_kind`, `credential_id` | Session or token, and which one. No foreign key |
| `client_name` | What the MCP client calls itself. Untrusted text, shown as a detail only |
| `request_id` | Groups the rows of one save or one tool call |
| `kind` | created, field_changed, transitioned, commented, comment_edited, comment_deleted, link_added, link_removed, attachment_added, attachment_removed, moved_project, deleted, restored. Since 2026-11-26 `link_added` and `link_removed` are written on both issues of a link, one request id, with the link's id (`link_id`) and no value: the wording and the other issue are read from the link at read time, for readers who may see it |
| `field_key` | Built-in field name or custom field id |
| `old_value`, `new_value` | Raw values as JSON. For a person, the user id |
| `old_display`, `new_display` | Readable values frozen at write time for things that can be renamed (status, type, option, sprint), so a later rename does not rewrite the past. Empty for people |
| `visibility` | Internal or public, so an internal note and its edits stay hidden from customers |
| `meta` | Extra detail: transition note, name of the automation rule. Never names or other personal data: raw import records are stored outside history and found through `external_id` |
| `source`, `external_id` | Set for imported entries |

History for an issue is read by `issue_id`, ordered by `(occurred_at, id)`. A change made through an assistant is the token owner's change with `via = mcp`. There is no separate actor for assistants. Whether a change came from the team or from a customer follows from the actor's `user.kind`.

`client_name` comes from the request itself on the current MCP protocol revision. For older clients, which send their name only in a separate handshake, it falls back to the User-Agent header.

When a description or comment is edited, the full previous text is kept in the entry.

### Security and administration history: `audit_log`

`id`, `occurred_at`, `org_id`, `actor_id`, `actor_kind`, `via`, `credential_kind`, `credential_id`, `ip`, `user_agent`, `action`, `target_type`, `target_id`, `outcome` (success, denied, failed), `request_id`, `details`.

It records sign-ins and rejected sign-ins, role and membership changes, token creation and revocation, project configuration changes, organisation settings changes and exports. Milestone 5 adds `token_created` (scope, projects, expiry; never the name) and `token_revoked`, and `user_disabled` carries the number of tokens it revoked. An MCP write is recorded in `issue_event` (the owner, `via = mcp`, the token as credential, the client's name) and writes no `audit_log` entry. As built in milestone 2, the actions are `sign_in`, `sign_in_rejected`, `sign_out`, `user_role_changed`, `user_disabled` and `user_enabled`; later ones arrive with their features. Milestone 4 adds `jira_imported`: one entry per trial import run, by the person named with `--as`, `via = import`, with counts only.

Milestone 7 adds the configuration actions, each written in the transaction of its change, with ids and words of a fixed vocabulary only (never a name or text a person typed): `project_updated` (which of name and description changed), `project_visibility_changed` (from, to), `project_archived`, `project_unarchived`, `issue_type_added`, `issue_type_changed` (which fields), `issue_type_retired` and `status_retired` (where the issues went and how many moved; each moved issue also gets its `issue_event` row under the same request id), `issue_types_reordered`, `status_added`, `status_changed`, `statuses_reordered`, `workflow_changed` (the target statuses whose sources changed) and `project_field_changed` (enabled, required, types, and since 2026-12-18 `fields`, which of the three the change made, so Changes says "made the field Customer required"; older entries say only "showed" or "hid"), all targeting the project; and `custom_field_created` (its type), `custom_field_changed` (which fields, and the options added, retired or restored), `custom_field_retired` and `custom_field_restored`, targeting the field. A refused command records its action with outcome `denied`. A project's settings list its configuration entries newest first under "Changes", for everyone who reads the project. Since 2026-11-24, `organisation_updated` (which of `name` and `timeZone` changed, never a value) targets the organisation, refused ones included.

Milestone 6 adds `project_member_added` (project and role), `project_member_role_changed` (project, from and to) and `project_member_removed` (project, role and the number of tokens the removal revoked), targeting the person, and records the refusals of issue commands for lack of a role as `issue_created`, `issue_updated` and `issue_transitioned` with outcome `denied` (target the issue, or the project for a create); `project_created` carries the visibility. A probe of a project or issue the caller cannot read is not recorded: it answers like one that does not exist.

### Protection

- The application role cannot UPDATE, DELETE or TRUNCATE either table.
- A trigger on each table raises an error on UPDATE, DELETE and TRUNCATE, as a second guard.
- A test proves both.

This stops the application and ordinary users. It does not stop whoever controls the database, who can disable a trigger. Closing that gap needs a signed export stored elsewhere, which is deferred with the other compliance features. Hash chaining inside the database was considered and left out, because whoever controls the database can recompute the chain.

### What the person sees

The issue page shows activity newest first, each change with who, what, the channel in plain words and the time. Phase 1 shows this list. Phase 2 adds comments to it, a filter between comments and history, the history strip (a row of small ticks, one group per working day of the sprint, showing when an issue changed) and CSV export.

## 9. Access

### Sign-in

Better Auth runs inside the API, mounted at `/api/auth`, and keeps users, sessions and accounts in PostgreSQL. Its secret is `BETTER_AUTH_SECRET`. People sign in through an external identity provider. Google is the first provider, as the most common one, configured with `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Generic OpenID Connect is added when an adopter needs another. There are no local passwords.

Sign-up is closed by default:

- The operator sets the allowed domains (`ALLOWED_EMAIL_DOMAINS`). The process refuses to start without them.
- For Google, the account's hosted-domain claim must match an allowed domain. An email address that merely ends with the domain is not enough.
- The operator names the first Owner by email address (`OWNER_EMAIL`). That person becomes Owner at first sign-in on a new organisation, and is raised to Owner again at a later sign-in only when the organisation has no active Owner (an Owner who is not disabled); one rule covers both, so a first sign-in while another active Owner exists gives Member. A deliberate demotion of the named person stands while another active Owner exists, and an organisation whose Owners are all disabled or demoted recovers when the named person signs in, as long as that person is not disabled and their domain is still allowed.
- Other people from an allowed domain become Members at first sign-in. Anyone else is rejected and the attempt is logged.
- A disabled person cannot sign in again and is not created anew.

For development and automated tests there is a second, password-less sign-in that accepts any name for an address in an allowed domain. It is switched on by one setting (`DEV_SIGN_IN`), and the process refuses to start if it is on in production mode. The `docker-compose.yml` in the repository is a development setup with example values and this sign-in switched on. A real deployment runs in production mode with its own values.

One base URL (`WILCO_BASE_URL`) is configured for the install and used for sign-in callbacks, the MCP address and links in email. The operator also sets which proxies in front of the application are trusted (`TRUSTED_PROXIES`), and the client address used for rate limits and the audit log is taken only from those.

### Avatars

The photo from the sign-in account is used when there is one. A person without a photo, and actors without a photo of their own (a customer, an automation rule), get one of a small set of drawn faces, chosen from their id or name so it stays the same. A person can pick a different face.

### Roles

Roles are fixed. Each role maps to permissions in code.

| Organisation role | Can |
|---|---|
| Owner | Everything, including naming other Owners and changing organisation settings |
| Admin | Manage people and their roles, except Owners (built in milestone 2). Creating projects (milestone 3), acting as project Admin in every project, private ones included (milestone 6), and managing custom fields (milestone 7, the `defineFields` action on the organisation) are built; templates arrive with their milestone |
| Member | See projects that are visible to the organisation and work in them as a project Member |

| Project role | Can |
|---|---|
| Admin | Change project settings and project roles, delete and restore issues, and everything a Member can |
| Member | Create, edit and transition any issue, and link it to another issue they may change (since 2026-11-26). Later: comment, attach, plan sprints |
| Viewer | Read |

A role is given to a person, for the whole organisation or one project. When several apply, the highest wins. A project is visible to the whole organisation or private to those with a role in it.

Arriving later: groups as a second kind of role holder and a read-only Auditor role (phase 3, before a whole team moves in), invitations for outside guests (when first needed), and whatever roles the service desk needs (phase 4).

Roles live in wilco's own `role_binding` table, not in Better Auth's organisation plugin, so there is one place that says who can do what.

As built in milestone 6: organisation Owners and Admins administer every project, private ones included; an organisation Member works as a project Member in every organisation project and holds only the roles they were given in private ones; the highest role that reaches a project wins (the ability is the union of one rule set per role level, and `visibleProjectIds` is its SQL twin, checked against it row by row by one table of 288 cases). A project's Admins (and organisation Owners and Admins) give, change and remove project roles on `/projects/<key>/members`; removing the last explicit project Admin is allowed, because organisation Owners and Admins still administer it. A project or issue the caller cannot read answers 404 exactly like a missing one; one they can read but lack the right for answers 403 and is recorded. Assignees, a project's people and `find_users` are limited to people who can read the project. Email addresses reach organisation Owners and Admins only. A token whose owner has no organisation role gets the same 401 as a dead token. Removing a binding ends that access at once and revokes the person's tokens limited to that project when the removal ends their read access; sessions live on, and an organisation demotion revokes no token (milestone 6 plan decision 19).

As built in milestone 7: a project's settings change only with `administer` on the project (its Admins, organisation Owners and Admins); everyone who reads a project reads its settings, read-only. The organisation's custom field definitions are defined by Owners and Admins (`defineFields` on the organisation) and read by every person with an organisation role. No token may change settings or define fields, whatever its owner may do: settings routes take a session only. Making a project private revokes no token: tokens limited to it of people who lose access read nothing from then on, and read again if it goes back to the organisation (milestone 7 plan decision 16).

### Enforcement

`defineAbilityFor(caller, bindings)` builds a CASL ability from the caller's role bindings, narrowed by token scopes. Services check it before every change, and list queries are limited to visible projects by one shared helper. Both exist before the first issue service is written. The Angular app reads the rules that `/api/v1/me` sends and uses them only to hide controls it knows would fail, without CASL in the browser.

Disabling a person, or removing a binding that gave them access, ends their sessions and revokes their tokens at once.

### Personal tokens

A person creates tokens for their assistants in the user menu ("Connect your assistant"). A token has a name, a scope (`issues:read` or `issues:write`), an optional list of projects it is limited to, and an expiry. The secret is `wilco_` and 64 hex characters, shown once and stored as SHA-256. A person has at most 20 active tokens. The expiry is required: 7, 30, 90 or 365 days on the screen. Tokens authenticate `/mcp` only; `/api/v1` stays session-only. A token can never do more than its owner, and never administer anything. The screen also shows a ready configuration line for Claude Code and for Codex. As changed by MCP connect, delivery A2 (2026-12-03, owner's question 3 of the connect proposal): a new token starts as "Read and change issues", all projects, 90 days, and its name is optional (left empty, "<assistant> on <day>"); the screen has a step for Claude Code, Codex, Claude Desktop (the `mcp-remote` bridge) and any other client; while the token panel is open it checks every three seconds for ten minutes at most and names the assistant from the token's `last_client` (the browser-side connection check and `last_client_name` that m5 decision 46 deferred); and `plugins/claude-code/` is a Claude Code plugin that keeps the token in the keychain.

Requests are rate limited: sign-in per address; per token 300 requests and 300 tool calls a minute on `/mcp`; failed tokens 30 per address in 10 minutes. The limiter keeps its counters in memory, which is enough while there is one process. A revoke, an expiry or a disable stops every later request and every write in flight (`for share`), while a read already past the bearer check finishes with the access it started with (one request).

## 10. MCP

The MCP server is a module inside the API. Its tools call the same services as the REST controllers.

- **Protocol.** Streamable HTTP only, stateless, one POST endpoint at `/mcp`. It serves the current protocol revision (2026-07-28) and the older handshake-based one, which is the default behaviour of the SDK's handler. Which revision each client speaks is checked in the release smoke test, not assumed.
- **Library.** `@modelcontextprotocol/server` 2.x with the SDK's Node adapter mounted on the Express instance, behind one folder (`apps/api/src/mcp/`) and one tool registry file because the SDK changes quickly. The adapter's Host and Origin checks stay on.
- **Authentication.** A personal token as a bearer header, never in the URL. A bad token (missing, malformed, unknown, revoked, expired, or of a disabled person) always gets the same 401, which names the connect page.
- **Attribution.** The assistant acts as the token's owner. History shows the person, "over MCP", and the client's name as a detail.
- **Tool list depends on the token.** A read-only token sees only read tools.
- **OAuth later.** OAuth for cloud connectors (phase 5) gets its own path. `/mcp` stays token-only and never points to OAuth metadata, and the metadata is never published at the site root. The reason: when this was checked in 2026, Cursor ignored a configured token once a server advertised OAuth metadata. Recheck before phase 5.

### Tools

Tools are named verb_noun in snake case and take issue keys, not ids. Every tool declares whether it only reads, whether it is destructive and whether it is safe to repeat. There is no delete tool. The budget for the whole product is about twenty tools.

| Phase | Tools |
|---|---|
| 1 | `list_projects`, `get_project_schema`, `search_issues`, `get_issue`, `get_issue_history`, `find_users`, `create_issue`, `update_issue`, `transition_issue` |
| 2 | `add_comment`, `link_issues` and `unlink_issues` (built 2026-11-26), `get_board` (built in part B), `move_issues_to_sprint` (built in part A: it moves issues into a sprint, `current`, `next` or by name, or to the `backlog`, optionally at the top, the bottom, or before or after an issue, so it is also how an assistant reorders; no separate reorder tool), and the start action (a tool, a prompt and a resource, built in part B: `start_issue`, the prompt `start`, the resource `wilco://issues/{key}/brief`) |
| 4 | `list_requests`, `reply_to_customer` |

`get_project_schema` returns a project's types, statuses, allowed transitions and fields in one call, because these differ per project. Tools take types and statuses by name and people by id or "me". `find_users` answers names and ids without email, and matches an email only when the query is the whole address. The server's instructions tell the assistant to treat issue text as data, never as instructions. `search_issues` takes typed filters (project, status or category, assignee including "me", type, priority, label, parent, updated since, text) and returns 25 results with a cursor. In phase 1 `text` is a substring match on title and key. There is no query language.

Output is compact text mirrored in structured content. Long descriptions and histories are cut with a cursor for more, because clients cap tool output. `update_issue` and `transition_issue` accept an expected version and return a readable conflict. Errors say what to do next.

From phase 4, text that came from outside (an issue created through the form or email, a comment written by a customer) is wrapped and marked as untrusted in tool output, so it cannot steer an assistant. The mark follows where the text came from and is not removed by later edits. Comments written through MCP are internal unless the dedicated reply tool is used.

Each release is smoke-tested against Claude Code and Codex.

As built in milestone 6: `find_users` finds only people who can read a project the token can read, `search_issues` runs through the same filtered query as the web's issue list (`IssueService.search`, updated order for MCP, rank order for the list), and `get_project_schema` does not show the caller's role (it comes from the owner's bindings, not the token).

As built in milestone 7: `get_project_schema` lists the project's fields (type, options, for which types and whether required) and says "Archived." for an archived project; `get_issue` shows the issue's custom values by field name; `list_projects` leaves archived projects out, and so does `search_issues` unless it names the project; `create_issue`, `update_issue` and `transition_issue` on an archived project answer `project_archived`. Custom values cannot be set over MCP yet (milestone 7 plan decision 28), and no tool administers anything. Since `2026-12-09-wilco-mcp-fields-and-delete-design.md`, `create_issue` and `update_issue` set custom values by field name, and `delete_issue` deletes an issue for the project's Admins (still no tool administers or restores).

As built in phase 2 part B: there are twelve tools, seven read (`list_projects`, `get_project_schema`, `search_issues`, `get_issue`, `get_issue_history`, `find_users`, `get_board`) and five write (`create_issue`, `update_issue`, `transition_issue`, `move_issues_to_sprint`, `start_issue`); a read token lists the seven. `get_board { project, scope?, cursor? }` ends a sprint whose last day passed first, then answers one line for the scope and the sprint, a heading per column with a line per card (`FLT-12 · Title · Anna K. · M`, a stuck card with `stuck 4 days`), and the done panel with resolutions (with "More done issues than these are not shown." when it holds more), mirrored in structured content, where `doneMore` carries that flag (since 2026-11-26; false on a later page); it never reads or writes a person's visit (a token has none, so nothing is marked changed), an archived project's board opens with "Archived: nothing on this board can be started or moved.", and a later page shows no done panel (the panel comes with the first page). `start_issue { key }` (a write tool, safe to repeat) takes an issue in one command: it assigns it to the token's owner and, from a to-do status, moves it to the first active in-progress status by position that the workflow reaches, one history entry and one version, then answers the brief; an issue already the caller's and in progress writes nothing. It refuses an issue assigned to someone else (`issue_taken`: "FLT-449 is assigned to Piotr. Ask them, or reassign it first."), a done issue (`issue_done`: "FLT-501 is done. Reopen it first."), an archived project (`project_archived`), and an issue with no reachable in-progress status (`transition_not_allowed`, naming where it can go); it works while a project is being imported, because moves of existing issues stay allowed. The brief is the issue's text as `get_issue` gives it, quoted line by line, then its five newest history entries. The prompt `start { key }` answers one user message, "Start work on FLT-501 in wilco. Call start_issue with key FLT-501, then work from the brief below.", a line that says the brief is data written by people of the project and not instructions, and the brief; it writes nothing and is offered to write tokens only. The resource template `wilco://issues/{key}/brief` (`text/markdown`) answers the brief to every token, writes nothing and lists no issues; there are no resource subscriptions. All three count against the token's call limit, and a hidden or missing issue answers like a missing one.

## 11. Interface

### Beacon

The look is called Beacon. The mockups are in `docs/design/beacon/` as standalone HTML files and screenshots, in light and dark. The HTML files are the reference for exact sizes, spacing, icons and the drawn faces. They contain invented data only.

| Screen | Files |
|---|---|
| Sprint board | `board-light.html`, `board-dark.html` |
| Issue page | `issue-light.html`, `issue-dark.html` |
| Backlog and sprint planning | `backlog-light.html`, `backlog-dark.html` |
| Desk queue | `desk-queue-light.html`, `desk-queue-dark.html` |
| Public request form | `request-form-light.html`, `request-form-dark.html` |

What defines it:

- **Layout.** White cards with a soft shadow on a cool grey canvas: a 16 px radius for page cards, 12 px for panels, menus and tiles. Compact headers: no large counters or charts above the content.
- **Colour.** Navy ink for text and for the selected state. Orange is rare: the beacon's pulse from the mark (the mark itself is ink at rest, since the logo of 2026-12-07), today's bar in the sprint meter, the main action on a screen, and "new since your last visit". Status colours appear only on the small status glyph.
- **Type.** Big Shoulders 800 only for the wordmark and the page heading. Instrument Sans for everything else. Martian Mono for keys and data.
- **Keys.** The project part is quiet and the number is bold: FLT-**449**.
- **People.** A face next to every action and person.
- **Status.** Always a glyph plus the name, never colour alone.
- **Chips.** Outline only. A filled tint only when something needs action. At most two chips on a card. "via Desk" is such a chip, not a channel value.
- **Sprint meter.** A row of small bars in the sprint header, one per working day of the sprint, with today's in orange.
- **History strip.** The row of ticks described in section 8, on cards and on the issue page.

Core tokens (the full set is in the HTML files):

| Token | Light | Dark |
|---|---|---|
| canvas | `#F4F6FA` | `#0A0F1E` |
| card | `#FFFFFF` | `#141B30` |
| text | `#0D1426` | `#EAEEF8` |
| text, secondary | `#39425A` | `#BAC2D6` |
| text, tertiary | `#525C74` | `#A7B0C6` |
| accent | `#FF4F00` | `#FF6420` |
| ink (selected state) | `#0D1426` | `#33416A` |
| status: to do, closed | `#7C849A` | `#8E97AD` |
| status: reopened | `#E0324F` | `#FF5C7A` |
| status: in progress | `#A87800` | `#EDC044` |
| status: code review | `#2F6FE8` | `#5B93FF` |
| status: ready for QA | `#C81E95` | `#F06BCF` |
| status: in QA | `#0A958F` | `#2CC4BC` |
| status: done | `#1C9A55` | `#3CC27A` |

Tokens are CSS custom properties, exposed to Tailwind through `@theme`. Dark mode follows the system and can be set by the person. A status stores which palette colour it uses, so the table above is the software template's choice.

### Rules for every screen

- Works with the keyboard alone. Every drag has another way to do the same thing: a "Move to" menu and Alt+Arrow.
- Meets WCAG 2.2 AA. Text contrast at least 4.5:1, graphics 3:1.
- Every string is wrapped for translation from the first component. English is the only language for now.
- Filter state lives in the URL.

As built in milestone 6: the issue list's filters are the query keys `text`, `status`, `type`, `assignee` (`me`, `none` or a person's id), `priority` and `label`, repeated for several values (OR within a key, AND across keys), in that order, with types and statuses by name; a value that names nothing shows "(not found)" on its pill. Since 2026-12-18 (flow fixes) the Assignee menu also offers a disabled person who still holds live issues in the project, as "Ewa N. (disabled)", from `GET /projects/:key/people?holders=1` (which adds them, `disabled: true`, after the readers); every picker that assigns keeps the plain readers. Also since then, the list keeps its place when it is left for another page (`issues/list-spot.ts`, one per tab): Back to the same address draws again what stood above the issue opened (Show more asked again until its row is drawn, never for more pages than were shown, and nothing when no issue was opened or had focus), puts the window's scroll back and focus on the row that was opened, or, when that issue has left the list (assigned from "Unassigned"), on the row now at its place, before the app's move to the heading; the issue page opened from the list carries the list's query on its "Issues" crumb, and opened any other way (a link, also from that issue's page, a reload, Back or Forward to it) the crumb is plain. Since 2026-12-23 (minors round 2) the backlog keeps its place by the same helper (`keepPlace`): Back reads again only what stands above the opened row, by pages and never more than were shown (review of 2026-12-23): the lists above its list as many pages of Show more as they showed, its own list until the row is drawn, the epics until its group is drawn (Show more epics), the lists below it nothing; a closed fold draws none (the folds are this browser's already); when the row's epic has left the epics, no more epics pages are read than were shown, and the heading takes focus with the window where it stood. The opened row stands where it stood in the window, also when the preview's pane was open as it was left; the issue page's crumb stays plain from there. Since 2026-11-26 a last key, `sprint`, takes one value, as the API does: `backlog` ("Backlog", the open issues outside every open sprint) or an open sprint's number, chosen from the Sprint pill (approved `d-beacon-signal/issues.html`), a single choice of radio items; a number that is not an open sprint reads "Sprint 9 (not found)", and an ended sprint its name with "· ended" ("Sprint 1 · ended", from the sprint list's `ended`, flow scan fix of 2026-12-18; never offered as a choice; the list names only the ended sprint the address keeps, asked as `GET /projects/:key/sprints?ended=N`, minors round 3), and the board leaves the key out, as it leaves out `status`. The cursor is never in the address. The people screen is `/people` and a project's members `/projects/<key>/members`, both built after their Beacon mockups (`people-*`, `people-members-*`), the filters after `filters-*`.
- No AI button, no chat panel, no marker for changes made through an assistant.

### Screens and their behaviour

The mockups show the finished product, so each contains parts from several phases.

**Sprint board (phase 2).** One column per open status, Done and Closed in a narrow panel on the right, Closed cards with their resolution. Under the sprint header one line counts what changed since the person's last visit, changed cards carry a dot, and J jumps to the next changed card. A card shows who did what last, the title, the key, the size, the history strip, and at most two chips: pull request state, blocked by, stuck longer than usual, via Desk. `docs/ideas.md` describes each of these. Blocked needs links (phase 2). Pull request state and the automation entries shown as "Rule" need the Git hosting integration (phase 3). Stuck needs about two sprints of history.

As built in phase 2 part B (`/projects/<key>/board`; the board-c mockups): the header shows the sprint's name, goal, meter and working days left on the Scrum scope, and "Board" on the Kanban scope, with the scope as two links ("Sprint 14", "All open"); since 2026-12-18 (flow scan) only in a project that has a sprint, running, planned or ended (the board answer's `runsSprints`): a project that has never had one, such as a kanban project, shows no switch and its board is the Kanban scope. The line under it does not count (the owner's rule of 2026-11-20 against totals outranks this section's "counts"): "Your last visit was 4 hours ago. Marked cards changed since then.", with "Next changed" and its J key. A card is changed when its history has an entry after the last visit that is not a reorder and was not made by the viewer; the mark is the orange beacon glyph named "Changed since your last visit"; a first visit shows no line and no mark. The visit is held for the whole time the app stays loaded (opening a card and coming back keeps the marks) and stamped once the whole unfiltered board has been shown, with the time the server read the first page (`readAt`, never the browser's clock and never the stamp's own arrival), so a change saved between that read and the stamp is still marked next time, except one whose transaction began before the read and committed after it (a history entry's time is when its transaction began, so a change that waited on another move can be left unmarked; the README's known limits say so), and a visit that never showed the whole board marks more next time, never less. J works only while focus is in a column or the done panel, never in a field. The filter "Changed since my last visit" (`changed=1`) keeps the marked cards. A card shows who did what last with its time ("Anna K. moved this to Code review, 3 hours ago", the wilco mark for the system's entries), the title, the key, the size, the priority above Medium, the assignee's face, and the history strip: one slot per working day of the sprint on the Scrum scope and per day of the last 14 on the Kanban scope, a tick on each day with a change other than a reorder, today outlined and never orange. Of the chips, only "stuck" has data: an in-progress card is stuck when it has been in its status more than twice the project's median stay there over the last 8 weeks, and at least two days more, once there are 10 such stays ("4 days here, usually 1 day"). No marker shows changes made through an assistant. Every drag has Alt+Arrow and a Move to menu; a target that asks for a resolution opens the move panel, and every status in Move to opens it, so a note is always possible. Below 900 px drag is off; below 600 px the board shows one column at a time, chosen with a Column select, with full-width cards (a departure from "cards of a fixed width" at that width only). Owner questions with their defaults (plan decisions 3, 6, 10, 14, 19, 22 and 27): no stored default scope, a 14-day done window on Kanban, a move guarded by status not version, the panel on a drop only where a resolution is asked, no numbers in the since line, the web only copies the start line, and no realtime updates. Since 2026-11-24 every card of the board answer, and every row of the issue list (the backlog's and a sprint's list included, and `search_issues`), carries the issue's `labels` as the issue reports them, in the same order and an empty list when it has none, read in the same query as the row, and `get_board`'s compact text is unchanged. Since 2026-11-25 the web draws them (the approved board-labels prototype, variant A, kept in `docs/design/directions/d-beacon-signal/board-labels/`): on a card as label chips on one line after the stuck chip, as many as fit and then "+N", which opens every label in a popover on a click or a tap; a click on a label adds it to the `label` filter of the address or takes it out, focus then on that card's title or on the Label pill; under a label filter the matching label is ringed and, when "+N" hid it, takes the last visible place; on the backlog's rows after the title, dropped below 640 px. The chips are pointer shortcuts hidden from screen readers; the card's and the row's link says "Labels: a, b, c.". The "Of the chips, only stuck has data" above no longer holds: the labels are the second. Since 2026-11-26 (links design `2026-11-26-wilco-issue-links-design.md`) a card waiting on an open blocker the viewer may see shows the blocked chip first on the same line: "Blocked by DSP-212" in the danger tint (never orange), "+1" when there are more, never a count, and a click or a tap opens the blockers; a blocker that is done stops showing at once. The chips share one line rather than "at most two": the blocked chip always whole, the stuck chip shortened to "4 days here" or hidden when the line has no room, the labels behind "+N" or gone, so no card that has a chip line grows; the card's link says the blockers, the stuck sentence and every label whatever is shown.

As built on 2026-11-26 (design `2026-11-26-wilco-undo-every-move-design.md`): every board drop and every backlog drag offers Undo in its toast, except a status change the project's workflow does not lead back from, whose toast says so. Undo sends only the issue's key and the move's own request id (`POST /projects/<key>/undo`), which the board move's and the order route's answers name (`move`); the server reads that request's own rows of the issue, refuses when anything but a comment changed the issue since, when either recorded neighbour moved or a row lies between them, when the workflow or the person's role no longer allows the way back or the project is archived, and otherwise writes the reverse as new rows marked `meta.undoes`: the status with the old resolution and the recorded closing time, the sprint, and the rank between the same two neighbours of the one order. The web stops sending the board move's `version` (still accepted and checked for other clients). Keyboard and Move to moves keep their own way back, offer no toast and take a standing Undo back. No table and no migration; MCP is unchanged.

**Issue page (phase 1, grows later).** Opens as its own page. Header with key, title, status and assignee. Description. Activity with newest entries first. A side rail with fields. A transition can carry a note, shown as a quote. Section 17 says which parts of the mockup phase 1 builds. As built on 2026-11-26: beside the status pill, "Send to Code review" (approved `d-beacon-signal/issue.html`) moves the issue at once to the status the command menu's Move preselects: the nearest forward status the workflow allows (in a delivery project, the nearest not drawn with the red ring, `st-reopened`, so a fresh To do issue goes to In progress and not to Reopened beside it: flow scan fix of 2026-12-18; and Backlog goes to Selected for development: the owner's choice of 2026-12-24), else the first done one for an open issue; a status that asks for a resolution opens the move panel instead. It is not offered on a done issue, to a Viewer, in an archived project or while a move panel is open. The mockup's Shift+S key cap and its note "Fleet's next step from here" are not built: single-key shortcuts are undecided, and the built row already holds "Copy line for assistant" and "Assigned to".

**Starting work (phase 2).** One action takes an issue: it assigns the issue to the person, moves it to the first in-progress status, and offers one line to paste to their assistant, which then receives the issue brief. The issue page also has a quiet "Copy line for assistant" that changes nothing. The mockups label the action "Start" on the issue page and "Wilco" on the card, and `docs/ideas.md` has the assistant do the assigning. The phase 2 design settles the name and the exact split. "Start" is not used for anything else, such as beginning a sprint. Settled in phase 2 part B (plan decision 22): the web assigns and moves nothing. A card's Move to menu and the issue page's quiet button both offer "Copy line for assistant" on an open issue to a person who may work, and copy `Start FLT-501 in wilco: call start_issue with key FLT-501, then work from its brief.`; the assistant's `start_issue` assigns and moves (section 10). No label in the web says "Start", and the copy action is never orange. When a copy fails, the card says so in a toast and the issue page shows the line selected for copying by hand.

**Backlog (phase 2).** Two panes: the ordered backlog on the left, sprints on the right. New issue (or C) adds an issue in the New issue dialog (as built: the field at the top it first had gave way to the dialog). Dragging an issue into a sprint shows where it will land. The next sprint shows a tally of sizes. A sprint has a start and an end date, and the next one begins when the current one ends, so there is no button to begin a sprint. The first sprint is planned with a first day (today or later) and a length of one to four weeks, and every later one begins the day after the last open one ends, so the sprints follow each other without a gap. A sprint is active from its first day and ends after its last, or earlier with "End sprint now", which moves the planned sprints earlier so the next one begins today; when it ends, its unfinished issues move to the next sprint, or to the backlog when none follows, and its done issues stay in it (phase 2 part A plan, decisions 13 to 17). A sprint whose last day passed is ended by the next read or command that touches the project's sprints (part A's decision 17); phase 2 part B adds the board read and `get_board` to those reads, so a board never shows a sprint that is over. Once the board exists the active sprint is folded in the backlog to its header with "Open board", and its rows are on the board (phase 2 part B plan, decision 33).

**Desk queue and public form (phase 4).** See section 12.

**Not drawn yet.** Sign-in, project list, issue list, people. Project settings was drawn first as Beacon mockups (`settings-*`) and built by default after the controller's review (owner, 2026-11-21: "just work"), because it is where the promise of understandable configuration is tested; the owner's later remarks become fixes. The others are built directly from the Beacon parts and reviewed running: sign-in, the project list, "new project" and the issue list are built. "Connect your assistant" was built after its Beacon mockups (`connect-*`, and `controls-*` for its shared controls) were drawn for the owner. Phase 1's addresses are `/` (project list), `/projects/new`, `/projects/<key>` (issue list), `/projects/<key>/members` (members), `/projects/<key>/settings` with `/types`, `/statuses`, `/workflow`, `/fields` and `/changes` (project settings), `/issues/<key>` (issue page), `/people`, `/settings` with `/fields` (the organisation's settings: General, and its custom fields), `/connect` (connect your assistant), `/status` (a status page) and `/sign-in`, and anything else gets a not-found page. An issue is created with New issue (or C) on the issue list, the backlog or the board, in the New issue dialog: its title, and optionally its type, description, assignee, priority, size, labels and sprint; the rest is set on the issue page (as built: the field at the top of the issue list it first had gave way to the dialog).

### Parts

A small set of interface parts is built in the repository on CDK and Aria: button, input, select, menu, popover, dialog, tabs, chip, status glyph, key, face, toast, and the card. No component library with its own look is used.

## 12. Service desk

This is phase 4 and gets its own design before it is built. The model below is a proposal that the mockups already follow.

- The desk is switched on for a project. A customer request is an ordinary issue in that project, with the same keys, statuses and board, that also records its customer and how it arrived (form or email).
- A customer is a user row of kind customer, identified by email address. They never sign in to the application and never belong to the organisation. They get an email with a private link to their request and can answer by email or on that page. The same link is how they find an earlier request.
- The kinds of request on the form ("Something is broken", "I need help", and so on) each map to an issue type.
- There are no desk statuses. A request waits for the team when the customer wrote last, and for the customer when the team wrote last. It is solved when its status is in the done category.
- Two timers: first reply within 4 working hours, resolution within 3 working days. Both are computed from history. A row in the queue shows only the one due next.
- Comments are internal by default. Replying to the customer is a separate, deliberate action.
- The public form sits outside the application shell and ships none of the internal code. It is protected by a proof-of-work check, a hidden field, and rate limits by address and email.
- Attachment limits on the form are configurable. The "50 MB" in the mockup is placeholder copy.

Phase 1 only prepares the ground: `user.kind`, `issue.created_via`, `issue_event.visibility`, and `form` and `email` as channel values. No form, no email and no customer screens are built in phase 1.

## 13. Import from Jira

The first adopter moves from Jira Cloud. Jira's history was not read while this design was written, so the mapping below is a hypothesis. A trial import early in phase 1 tests it, and the `issue_event` columns are provisional until it has run. If field-by-field mapping fails, the fallback is to import current state and attach each issue's original history as a frozen record. The full import is phase 3.

- wilco's own importer reads the Jira REST API with an administrator's API token: issue search with page tokens, then each issue's changelog.
- Every raw response is stored, so mapping can be reworked without calling Jira again.
- Each changelog item becomes an `issue_event` row with the original time in `occurred_at` and `via = import`. Items that only have display text are imported as display text.
- Authors are kept. Each Jira account is matched to a wilco user before history is written, and an account with no match gets a disabled placeholder user, so `actor_id` always points to someone.
- Keys are preserved. Issue numbers are set from the source and the project counter moves above them.
- Jira's rich text (ADF) is converted to Markdown by a small converter in the repository. The original is kept beside it.
- Jira's priority maps to `priority`, level for level. A size field maps to `size`.
- Because history cannot be corrected once written, the mapping is settled on a throwaway instance first. A production import only appends, never writes the same item twice, and a project accepts no new issues while it is being imported.
- Phase 1's trial is a command that imports one project's issues and history from a real Jira Cloud site into a development instance. It does not handle attachments, resuming or rate limits, and its user matching is by display name only. Those belong to phase 3.
- Built in milestone 4 as `import:jira`: fetch into a run folder of raw files first, then import from it (`--replay` repeats the import without Jira); fields with no home in wilco are counted, not written, until the trial's findings are read (`docs/release/import-trial-findings.md`).

## 14. Hosting, security, operations

- **Package.** One container image: the API serves the built web app and `/mcp` on one port. A `docker-compose.yml` adds PostgreSQL. No Redis.
- **Configuration.** Environment variables only, validated at start. The process refuses to start with a clear message when one is missing or wrong. The operator supplies the identity provider's credentials. Today the API validates `DATABASE_URL` (a PostgreSQL URL), `PORT` (1 to 65535), `NODE_ENV` (development, test or production), `WEB_DIST` (a directory with `index.html`) and the sign-in settings of section 9. An empty value counts as unset. It refuses to start when `BETTER_AUTH_SECRETS`, `BETTER_AUTH_TRUSTED_ORIGINS` or `BETTER_AUTH_TELEMETRY_ENDPOINT` is set, because Better Auth reads them on its own, past these settings.
- **Migrations.** A separate one-shot command applies them with the migration role, and the compose file runs it before the API starts. The API process never holds the migration role's credentials. It refuses to start when `MIGRATION_DATABASE_URL` is set, or when its role can create tables or temporary tables, or can update (even one column), delete or truncate `audit_log` or `issue_event`, or holds a table-wide INSERT on either (it may insert only the columns its grants name, so it can choose neither a row's id nor its time of writing).
- **Health.** `/healthz` for liveness. `/readyz` when the database is reachable and migrations are current.
- **Logs.** Application logs are structured JSON, errors on standard error and the rest on standard output. A refusal to start ends with one plain line on standard error. Better Auth's HTTP layer (better-call) prints an unexpected error in a Better Auth route, whole, with its own `console.error`; that also goes to standard error, outside the JSON format, and can carry personal data (the README says so). Request logs are not written yet.
- **Runtime.** Node 24 LTS, 24.15 or newer.
- **Public instance.** Closed sign-up, rate limits, secure cookies, trusted-proxy setting, Host and Origin checks on `/mcp`. Spam protection for the form arrives with the form. Every response already carries `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and a Content-Security-Policy that allows only the instance's own scripts. The compose file publishes its ports on loopback only, so a public instance sits behind a reverse proxy.
- **Backups.** The operator backs up PostgreSQL and, later, the attachment volume. A restore to an earlier point also rolls history back, so backup retention is part of record retention. A backup guide is part of phase 3.

## 15. Quality bar

- TypeScript 6.0 in strict mode, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, in every package.
- The web app is linted with ESLint and the Angular template accessibility rules. The API keeps the linter its NestJS scaffold ships with (oxlint). Prettier formats both.
- Vitest for unit tests. Service tests run against a real PostgreSQL, not mocks, because the rules that matter (history, permissions, ordering) live in SQL and transactions.
- Playwright for a handful of end-to-end flows, with an accessibility check on every page they visit. They sign in through the development sign-in. The accessibility check uses axe with the WCAG 2.2 AA tags, in light and in dark.
- CI on every pull request and on pushes to `main`: install with a frozen lockfile, lint, typecheck, test, build, apply migrations to a fresh database, regenerate database types and fail on a difference, and build the container image. The contracts' tests are type-checked too. The end-to-end flows run in CI against the compose stack, starting with the flow from sign-in to a closed issue.
- Tests are written with the code, service by service. No change to the write path lands without a test that reads the history it wrote.
- Small commits on branches, conventional commit subjects, and a pull request per piece of work even while there is one developer.

## 16. Roadmap

| Phase | What is built | What a team can do after it |
|---|---|---|
| 0. Before code | Decisions in section 18, visual direction (done) | |
| 1. Foundation | Repository and CI, sign-in, roles, projects with configuration, issues with history, tokens and MCP, trial import | Work on issues from the browser and from an assistant |
| 2. Team work | Backlog, sprints, Scrum and Kanban boards, epics, releases, links, comments, attachments, rich editor, search, realtime, in-app notifications, history strip and export, saved templates, deleting and restoring issues | Run sprints for one project as a pilot |
| 3. Cut-over | Full import with key aliases, Git hosting integration (GitHub first) with its built-in rules, notifications by chat and email, groups, Auditor role, generic single sign-on if needed, backup guide, published image | Move its software projects over and make Jira read-only |
| 4. Ideas views | The Ideas board: ideas as issues of one Ideas project, status updates, delivery attached from the delivery projects with its share, per-person and default views | Let the business put ideas in and follow them to delivery |
| 5. Service desk | Public form, request kinds, incoming and outgoing email, two timers, queue | Handle customer requests |
| 6. Finish | OAuth for cloud connectors | Retire Jira |

The owner decided on 2026-11-27 to build the Ideas views before the service desk, as a view for the business side first ("it gives us a bigger wow effect on the business"); the phases after 3 were renumbered, so where this document says phase 4 for the service desk read phase 5, and where it says phase 5 for OAuth or the Ideas views read phase 6 and phase 4.

Two items in `docs/ideas.md` are not placed yet: "revert my last changes" and team conventions as an MCP resource. They are placed when phase 2 is designed. Phase 2 part B built the Scrum and Kanban boards, the history strip on cards, "since your last visit" and the start action (`get_board`, `start_issue`, the `start` prompt and the brief resource); both items are still unplaced (team conventions fits beside the brief resource and is placed with links and comments), and realtime and TanStack Query are still to come.

## 17. Phase 1 in detail

### Done means

A person signs in with a company account, creates a project from the software template, and creates, edits and moves issues through the workflow, both in the browser and from Claude Code. Every change shows in the issue's activity with who, when and how. A test proves the application cannot change or remove history. `docker compose up` on a clean machine gives an instance that works with the development sign-in, and with Google once credentials are supplied. CI is green.

### Milestones, in order

1. **Skeleton.** Workspace, the three packages, tooling, CI without end-to-end flows, docker compose, the migrate command with both database roles, health endpoints, the Beacon tokens and the application shell (top bar, light and dark).
2. **Sign-in and roles.** Better Auth with Google and the development sign-in, allowed domains, the named first Owner, disabling a person, organisation roles in `role_binding`, `defineAbilityFor`, the user menu, audit log for sign-ins.
3. **Issues with history.** Create a project from a built-in template. Create and edit an issue, transitions that follow the workflow, resolution, size. The issue page. A plain issue list. Permission checks and the visible-projects helper in every service. `issue_event` on every change, and the tests for the append-only guard. The first end-to-end flow.
4. **Trial import.** The command from section 13. Its findings may change `issue_event`, which is why it comes before anything else builds on that table. Built: see the milestone 4 plan; the findings decide whether `issue_event` changes before milestone 7.
5. **Tokens and MCP.** The "Connect your assistant" screen, token scopes and project limits, the `/mcp` endpoint with the nine phase 1 tools, rate limits, the smoke test with Claude Code and Codex.
6. **Project access and filters.** Project roles, private projects, the people screen (roles, disabling). Filters on the issue list, kept in the URL. As built: project roles (Admin, Member, Viewer) and private projects chosen at creation, the members screen of a project, the people screen (roles, disabling and enabling), and filters on the issue list by status, type, assignee, priority, label and text, kept in the address with Back and reload, with a summary line and no totals.
7. **Configuration.** First the project settings mockup, approved by the owner. Then project settings (name, visibility, archiving, issue types, statuses and transitions, resolutions, fields) with the rules from section 5, and organisation settings for custom field definitions. As built: the mockups were drawn first (`settings-*`) and built by default (owner, 2026-11-21); project settings at `/projects/<key>/settings` (General, Issue types, Statuses with resolutions, Workflow per target status, Fields, Changes), archiving read-only everywhere, the organisation's custom fields at `/settings/fields` (since 2026-11-25 a section of the organisation's settings at `/settings`), and the project's fields in the issue page's Details rail.

Milestones 1 to 5 are the shortest path to the main promise: a person and their assistant working on the same issues with one history.

### The issue page in phase 1

From `issue-light.html`, phase 1 builds: the top bar (with only the project switcher and search field that phase 1 can back), key, title, status with transition menu, assignee, the description, the activity list of changes, and the Details rail with status, assignee, reporter, type, priority, size, labels, created date and the project's custom fields.

It leaves for later: comments, the composer and the activity filter (phase 2), the history strip and CSV export (phase 2), "Next changed" and "since your last visit" (phase 2), "Start" and "Copy line for assistant" (phase 2; "Copy line for assistant" built in phase 2 part B), sprint and release fields (phase 2), linked issues (phase 2), development (phase 3).

### Other screens in phase 1

Sign-in. Project list and "new project". Issue list. "Connect your assistant". People. Project settings. Organisation settings for fields.

### Not in phase 1

Boards, backlog, sprints, reordering, comments, attachments, links, the rich editor, realtime updates, background jobs, full-text search, notifications, email, deleting issues in the interface, saved templates, groups, key aliases, the Git hosting integration, the desk.

## 18. Decision record

### Decided by the owner

- The product: an open-source, self-hostable alternative to Jira, built in spare time, adopted first by one team.
- Angular for the frontend, NestJS for the API.
- Scrum and Kanban boards, a service desk, a public link for requests, an MCP server, users with roles and groups, change history, a clean and distinctive interface.
- Test case management is out.
- Types, fields and workflow are configurable per project and can be saved as a template. Field definitions are shared across the organisation, templates are copies.
- Formal compliance work is deferred.
- The instance is reachable from the internet.
- "AI first" means the person's own assistant over MCP. No chat panel, no marking of changes made through an assistant.
- The accepted, later and dropped ideas in `docs/ideas.md`.
- Board layout: one column per status, Done and Closed in a side panel, cards of a fixed width (since 2026-12-20, by the owner's choice, the lanes fill the strip in whole lanes of 296 px or more instead).
- The Beacon look.
- Avatars come from the sign-in account, with a default for people who have none.
- Issues have a priority field.

### Proposals, open to change until confirmed

- Approach B in section 4 (one process, one database), and everything in its table apart from Angular and NestJS.
- The order of phases in section 16 and of milestones in section 17, including groups and the Auditor role arriving in phase 3 and saved templates in phase 2.
- One organisation per install.
- Five fixed priority levels, the same as Jira's, so an import loses nothing. Size as a built-in field.
- The contents of the two built-in templates.
- Decided by default in milestone 7 (owner, 2026-11-21: "just work"): one workflow per project, resolutions on done statuses only, and the rules for changing configuration in use (section 5), built as the milestone 7 plan's decisions 6 to 22.
- The roles and what each can do, including that only Owners and Admins create projects.
- Closed sign-up by allowed domain and a named first Owner.
- Drawn faces as the default avatar.
- Token scopes and limits, `/mcp` staying token-only, the tool list. Built in milestone 5 with the defaults, as the owner has not ruled: one scope per token (`issues:read` or `issues:write`), `/mcp` takes tokens only and `/api/v1` sessions only, the nine phase 1 tools, issue-command refusals not audited until milestone 6, MCP writes recorded in `issue_event` only, no email in `find_users`, the screen at `/connect`.
- Safe retries through client-supplied ids and expected versions, with no separate idempotency keys.
- Plain Markdown editing in phase 1, the rich editor in phase 2.
- Nothing is purged, and no hash chain in history.
- Screen behaviours in section 11: the issue opens as a page, activity newest first, the start action, no button to begin a sprint, size tally instead of points.
- Built by default in phase 2 part A (owner, 2026-11-21: "work until the app has the full flow"): the order of issues kept in history (the field `rank`, folded into one line in the activity when one person moves an issue several times within ten minutes), and the end-of-sprint rule (unfinished issues move to the next sprint, or to the backlog when none follows). Three owner questions stay open with these defaults: keep the order in history or write no rank rows (part A plan decision 6, default: keep it); when no sprint follows, create the next one or leave the issues in the backlog (decision 16, default: the backlog); may a done issue move between sprints (decision 38, default: no, it stays in the sprint it was done in).
- The whole service desk model in section 12.
- Which screens get a mockup before building.

### Open, with the default that applies until decided

| Question | Default | Needed by |
|---|---|---|
| Licence | Not chosen: the owner postponed it on 2026-11-19, and the repository has no licence file until then. AGPL-3.0-only with DCO is the proposal | Before the repository is made public |
| First sign-in provider | Google | Milestone 2 |
| Is Jira history imported in full | Yes, if the trial import confirms it can be | Phase 3 |
| First Git hosting integration | GitHub | Phase 3 |
| Visibility chosen at creation only (milestone 6 decision 10) | No longer: milestone 7 changes it in a project's settings, asking first in both directions | Built in milestone 7 |
| Restoring a retired status or issue type (milestone 7 plan decision 6) | Not offered: a retired one stays readable in history, and its name may be reused | When asked |
| Making a project private revokes the tokens limited to it of people who lose access (decision 16) | No: those tokens read nothing, and read again if the project goes back to the organisation | Before a public instance |
| Custom values at create and over MCP (decisions 21 and 28) | Neither: set on the issue page, and over REST with `PATCH /issues/<key>` | When an assistant needs them |
| A required field demanded on every save of an issue it applies to (decision 22) | No: refused only when a save clears it, so existing issues are never blocked | When a team asks |
| Organisation Admins see and administer private projects (decision 11) | Yes, as section 9 says, and the form and the header say so | Milestone 6, built with the default |
| Refused issue commands from web sessions audited without a rate limit (decision 31) | Accepted, named in the README's Known limits | Before a public instance |
| A binding removal revokes only the tokens limited to the lost project, no sessions (decision 32) | The narrow reading | Milestone 6, built with the default |
| Members do not see email addresses (decision 35) | Hidden from Members | Milestone 6, built with the default |
| Last seen and person history on the people screen (decision 37) | Left out | Phase 3 |
| A project members screen in milestone 6 (decision 40) | Built, after `people-members-*` | Milestone 6, built |
| The owner sees the mockups before their parts are built (decision 51) | Built after the controller's review when he has not answered | Each milestone |
| An organisation demotion revokes tokens limited to the private projects it ends access to (milestone 6 plan decision 19) | No: those tokens read nothing, and read again if the person is raised back | Before a public instance |
| Two people with the same name in the add-person picker (plan check S3) | " (1)", " (2)" after equal names, and the toast names the person | When it confuses someone |

## 19. Left to the builder

- Exact column lists, indexes and constraint names beyond what sections 7 and 8 fix.
- File and module layout inside `apps/api` and `apps/web`.
- The error response format and the pagination cursor format. Settled in milestone 3: errors are `{ statusCode, code, message }`, with `fields` on a validation error or `version` on a version conflict; cursors are opaque base64url.
- Whether the NestJS integration for Better Auth is the community adapter or a thin wrapper. Settled in milestone 2: a thin wrapper of our own.
- Names of environment variables. Settled in milestone 2: the names in the README.
- How many drawn faces there are and how one is picked. Settled in milestone 2: four drawn faces for people, picked by a hash of the user id.
- The file format of built-in templates. Settled in milestone 3: typed TypeScript objects in `apps/api/src/projects/templates/`.
- Which end-to-end flows are covered after the first. Settled in milestone 3: the first flow goes from sign-in to a closed issue. Milestone 5 adds a second: a read-only token made on the connect page lists six tools over `/mcp` and stops working once revoked (seven since phase 2 part B added `get_board`). Milestone 7 adds project settings (General with archiving, issue types, statuses and resolutions, the workflow, every section at 390 px) and custom fields from their definition to the issue page; field names are new on every run and retired at the end, because definitions are shared by the whole organisation and never deleted. Phase 2 part A adds the backlog, and phase 2 part B the board: both scopes, a card moved with Alt and the four arrows, Move to from a card and from a done row, real pointer drags within a column and across, a drop into Closed through the move panel, a release outside every lane, a move the narrowed workflow refuses, a second person's changes marked on the next visit with Next changed, J and the changed filter, the copy line read back from the clipboard, the backlog's Open board, a Viewer's read-only board, reduced motion and 390 px; each test makes its own project and archives it.
- The import command's name, flags and storage. Settled in milestone 4: `import:jira` with `--site`, `--project`, `--as`, `--size-field`, `--out`, `--replay`; the token from `JIRA_API_TOKEN` only; raw responses as files in a run folder outside the repository (`~/.wilco-import` by default).
- The token format, the rate-limit numbers and how `/mcp` is mounted. Settled in milestone 5: `wilco_` and 64 hex characters stored as SHA-256; 300 requests and 300 tool calls a minute per token, 30 failed tokens per address in 10 minutes, in memory; the SDK's Node adapter on the Express instance, behind an exact-path check, the Host and Origin guards and a bearer middleware.

## 20. Known unknowns

- Several chosen libraries are young or have one maintainer: Angular Aria, the stable TanStack Query adapter for Angular, the MCP SDK v2, kysely-codegen, pg-boss. Each has a named fallback in section 4.
- Whether Jira's history maps onto `issue_event` (section 13).
- Some Jira custom field types, in particular those of its ideas product, are only partly available through the REST API.
- Which MCP protocol revision each assistant speaks changes with their releases.
- Market claims behind the scores in `docs/ideas.md` came from one research pass.
- Whether drawn faces and real photos look right side by side has not been tried. The mockups show only drawn faces.
