# wilco

wilco is an open-source issue tracker that a team hosts itself and uses instead of Jira. The plan is Scrum and Kanban boards, a backlog with sprints, a small service desk with a public request form, a complete change history, and an MCP server so that the AI assistant a person already uses can do everyday issue work as that person. It is at an early stage: people sign in, create projects and work on issues whose every change is kept, plan sprints on a project's backlog, move cards on its Scrum and Kanban board, and connect Claude Code or Codex to work on those issues as themselves, and comment on them on the issue page or over MCP.

## What is here today

The repository holds the NestJS API, the Angular web app and the PostgreSQL setup. There are health endpoints (`/healthz` and `/readyz`), database migrations, a container image and CI. People sign in with Google or, in development, with the development sign-in, and have an organisation role (see [Sign-in](#sign-in)).

A person signs in, creates a project from the software or the simple template, adds issues from the issue list, and edits and moves them on the issue page (where "Send to <status>" beside the status moves an issue one step on), and every change is kept in the issue's history with who, how and when. The web app's pages are the project list (`/`), a new project (`/projects/new`), a project's issue list (`/projects/<key>`), its board (`/projects/<key>/board`), its backlog (`/projects/<key>/backlog`), its members (`/projects/<key>/members`), its settings (`/projects/<key>/settings`), the issue page (`/issues/<key>`), the people screen (`/people`), the organisation's settings (`/settings`, with its custom fields at `/settings/fields`), "Connect your assistant" (`/connect`), the sign-in page and a status page (`/status`). The API for them is under `/api/v1/projects`, `/api/v1/issues`, `/api/v1/fields`, `/api/v1/organisation` and `/api/v1/tokens`. A description is written in a WYSIWYG editor, on the issue page (Edit or `E`) and in the New issue dialog, with a toolbar, Markdown shortcuts and a "Markdown source" toggle; what is stored stays Markdown, and saving changes the stored text by what was typed and nothing else, line endings included (a block the editor cannot reproduce, such as raw HTML or a footnote, is shown and kept as its Markdown source). Alt+F10 goes from the text to the toolbar. The roadmap is in section 16 of [the design](docs/superpowers/specs/2026-11-19-wilco-design.md).

Projects have roles (Admin, Member, Viewer) and can be private, chosen when the project is created: a private project is visible to its members and to organisation Owners and Admins. A project's Admins give and take roles on its members screen, and Owners and Admins change organisation roles, disable and enable people on the people screen. The issue list filters by status, type, assignee, priority, label, sprint ("Backlog", the open issues outside every open sprint, or one open sprint) and text, and keeps the filters in the address, so a filtered list can be shared, reloaded and stepped through with Back (see [Who sees what](#who-sees-what)).

A project's Admins change its configuration on its settings: the name, description and who sees it, archiving (an archived project is read-only everywhere and listed under "Archived" at the end of the project list), its issue types and statuses (added, renamed, reordered, recoloured, and removed only after choosing where their issues go), the resolutions of its done statuses, the workflow (which statuses each status can be reached from), which of the organisation's custom fields it shows, for which issue types and whether they are required, and a list of every configuration change under "Changes". Everyone who reads the project sees its settings read-only. Organisation Owners and Admins define the custom fields once for every project in the Custom fields section of the organisation's settings (text, number, date, checkbox, select, multi-select, person); a field or an option is retired, never deleted, and keeps its values. The issue page shows and edits the project's fields in its Details rail.

Each project has one order of issues, set by hand, and its backlog shows it beside the project's sprints: the open issues in no running or planned sprint on the left, in that order, and the sprints on the right. Issues are added with New issue (or C), which opens the New issue dialog, reordered by drag, with Alt+ArrowUp and Alt+ArrowDown, or with a row's "Move to" menu (the way on a phone, where drag is off), and moved into a sprint the same ways; a row dragged near the window's edge scrolls the page, faster the nearer the edge. A sprint is planned with a first day and a length of one to four weeks, and every later one begins the day after the last one ends, so there is no button to begin a sprint: it is active from its first day, shows a meter of its working days, and ends after its last day, or earlier with "End sprint now". When it ends, its unfinished issues move to the next sprint, or back to the backlog when none follows. A planned sprint shows a tally of its issues' sizes instead of points. Every move is kept in the issue's history (folded into one line when one person moves an issue several times within ten minutes), and the issue page's Details rail shows and changes the issue's sprint. Members and Admins plan; Viewers see the backlog read-only. The running sprint is folded in the backlog to its header with "Open board": its issues are on the board. The backlog has the board's filter bar (the text, then Epic, Type, Assignee, Priority and Label) kept in the address, so a filtered backlog can be shared, reloaded, stepped through with Back and kept across the switch between Grouped by epic and One list: one filter narrows the backlog and every planned sprint, read from the server page by page, a list with nothing matching says "Nothing matches these filters.", every move made under a filter names the issue it lands next to, and "Open board" opens the board with the same filter.

Each project has one board (`/projects/<key>/board`, "Board" in the project nav) with two scopes chosen in the address: "Sprint 14" (`?scope=sprint`, the running sprint, with its goal, meter and working days left) and "All open" (`?scope=open`, every open issue; its done panel shows the last 14 days). There is one column per open status in the project's order and the done statuses in a panel on the right, with no counts; Closed cards show their resolution. A card shows who did what last and when, the title, the key, the size, the assignee, a history strip with a tick on each day the issue changed, and "4 days here, usually 1 day" when it has stayed in an in-progress status much longer than the project usually does. Cards move by drag (from 900 px wide; near the board's edges it scrolls, down, sideways and in the done panel), with Alt and the arrow keys (up and down within a column, left and right to the nearest column the workflow allows), and with each card's "Move to" menu, the way on a phone, where the board shows one column at a time with a "Column" select. A column the workflow does not allow says so while a card is dragged; a status that asks for a resolution opens the move panel, as does every status picked in "Move to", so a note is always possible. Moving a card between columns is a workflow transition and moving it within a column changes its place in the project's one order, both kept in the issue's history. A drop says where the card went and offers Undo after every drop: next to a card, across columns, within a column, through the move panel with a resolution, onto the done panel or the folded Done column. Undo puts back exactly what the drop wrote, the status, the card's place between the same two neighbours in the project's one order, the resolution and the day it was closed, as a second move kept in its history (`POST /api/v1/projects/<key>/undo` with the issue's key and the drop's own request id, which the move's answer names, and nothing else). It is refused, said and nothing changes when the card was moved or edited meanwhile by anyone, when the order around its old place changed, when the workflow no longer leads back, or when the person may no longer move cards; a comment does not refuse it. Where the project's workflow has no way back, the toast says so ("The workflow does not lead back to Review.") instead of offering Undo. The backlog's drags (a reorder, into a sprint, out of one, between two) say where the row went in the same toast with Undo, and put it back the same way. Keyboard and Move to moves keep their own way back and offer no toast; they, a later drop, Dismiss, the move panel and a navigation take a standing Undo back. The issue list's filters work on the board too, and on your next visit a line says when you were last there, marks the cards other people changed since then, and "Next changed" (or J, while focus is on the board) goes from one to the next; "Changed since my last visit" shows only those. Members and Admins move cards; Viewers see the board read-only. The board's cards and the issue list's rows, the backlog's included, carry each issue's labels in the order the issue itself has them (`GET /api/v1/projects/<key>/board` and `GET /api/v1/projects/<key>/issues`, and `search_issues` over MCP). A card shows its labels on one line under the title, as many as fit and then "+N", which opens all of them on a click or a tap; a click on a label filters the board by it (the Label filter and "Showing issues labelled X." follow, and a second click takes it off), and under a label filter the matching label is ringed. The backlog's rows show their labels after the title, and drop them on a phone; screen readers hear every label with the card or the row.

The done panel folds to a narrow "Done" rail and opens again, remembered in the browser. A card dropped on the folded rail goes to the first done status exactly as a drop on that section of the open panel would: the same move, the move panel first when that status asks for a resolution, and the workflow's refusal said beside the rail when the card may not go there. The panel stays folded.

⌘K (Ctrl+K on Windows and Linux), the "Search or jump to" field at the top of the sidebar, or the search button in the slim top line under 900 px opens the command menu. Typed words find the pages of the project you are in, other projects and their pages, the workspace pages, issues by key in any project and by title across every project you can read (from two characters, at most 7 shown, the current project's first among those that arrive together, later ones joining below), and the issues you opened last in this browser under "Recent"; Enter opens the selected row and Escape clears the words, then closes. It also acts on what is on screen, for people who may change the project: New issue on every project page (on Issues, Backlog and Board it is the page's own dialog, and a missed search offers New issue with the words as its title), on the issue page Move (with the resolution step a status asks for), Assign, Add to a sprint, Copy the line for your assistant, Edit the description, Comment on it (which opens the comment composer with the caret in it, for people who may comment) and, for a project's Admins, Delete, on the backlog Plan a sprint (Plan next sprint once one is planned) and End the sprint, the theme, and Sign out; End the sprint, Delete and Sign out are found only by typing ("end sprint", "delete issue", "log out"), never in the empty list, and Delete asks in the app's confirm dialog with Cancel focused. Typing also finds the current project's settings sections (Issue types, Statuses, Workflow, Fields, Changes, and Deleted issues for its Admins) and "Issues assigned to…", a step that lists the project's people and opens the issue list filtered to the one chosen. The menu never saves from a row of the list. Move, Assign, Add to a sprint, End the sprint and Sign out are second steps: Enter on the row only opens the step, a held Enter never commits one, and End the sprint and Sign out open a confirm with the safe choice selected. New issue, Plan a sprint and Edit the description open the page's own dialog or editor, which ignores the Enter that opened it. Inside the description editor ⌘K still inserts a link, and the menu does not open over another dialog.

A project's Admins (and organisation Owners and Admins) delete an issue with `DELETE /api/v1/issues/<key>` (204, no body) and bring it back with `POST /api/v1/issues/<key>/restore` (200, the issue). A delete is soft: the issue keeps its number, its place in the order, its sprint and its history, which gains a "deleted this issue" entry, and a restore a "restored this issue" entry. A deleted issue answers 404 to everyone, its Admins included, and is left out of every list, board, search and the command menu; its comments and activity answer 404 too. A repeated delete or restore answers as the first did and writes nothing. Members and Viewers get 403, recorded in the audit log as `issue_deleted` or `issue_restored` with outcome denied; an archived project refuses both with 409, and a restore whose status or issue type was retired after the delete is refused with 409 `restore_retired`. There is no MCP tool for either: deletion stays in the interface. In the web a project's Admins (and organisation Owners and Admins) delete from the issue page with "More for DSP-14", the "⋯" at the end of the key line, whose menu holds "Delete issue…" alone, or by typing "delete issue" in the command menu, which selects "Delete DSP-14…" (a shorter start such as "del" finds it too, below the Admins' "Deleted issues in Settings") and never shows it in the empty list. Both ask in the app's confirm dialog with Cancel focused, saying that an Admin can restore the issue from Settings, Deleted issues (and, for an epic, that its issues show no epic until it is restored); once deleted the issue list opens with the toast "DSP-14 deleted." and Undo, and the issue leaves the menu's Recent. Undo restores it and opens its page again, or, when the person has gone elsewhere meanwhile, leaves them there with "DSP-14 restored." and Open. An issue already gone (404) keeps the page with "DSP-14 is no longer there.". A project's Admins find every deleted issue of the project in its settings under "Deleted issues" (shown to them only, last in the nav and in the command menu's settings entries), newest first with who deleted it and when, "Show more" for older ones, and restore any of them from its row, with a toast and Undo, which deletes it again; a row whose status or type was retired after the delete says "Cannot be restored". An Admin who opens a deleted issue's address sees its page read-only under a banner saying who deleted it and when, with Restore; everyone else gets the same "Issue not found" as for a key that never existed. Over `/api/v1` an Admin lists them with `GET /projects/<key>/deleted-issues` (newest first, `cursor` and `limit`) and reads one with `GET /issues/<key>/deleted`; both answer anyone else as if there were nothing (404) and are never cached.

`GET /api/v1/issues?text=<text>` finds issues across every project you can read, for the command menu: a part of the title (in any case) or the start of a key (`DSP-1` finds DSP-1, DSP-10 …), 1 to 100 characters, newest change first, 7 results by default and at most 20 (`limit`), with no cursor and no count. Each result carries the key, the title, the status with its category and colour, the assignee, the type, the priority, the size, the labels and its project's key and name. Archived projects and private projects you are not in are left out, so a word that exists only there answers exactly like a word that exists nowhere; `search_issues` over MCP searches the same way.

The organisation's name and time zone are read with `GET /api/v1/organisation` (`{ name, timeZone, version }`, by everyone with an organisation role; the zone reads `UTC` until one is set) and changed by Owners with `PATCH /api/v1/organisation` (`{ version, name?, timeZone? }`). The name follows a project name's rule (1 to 100 characters, trimmed); the zone is an IANA name such as `Europe/Warsaw` that both Node and PostgreSQL know, stored as Node spells it, so `europe/warsaw` is kept as `Europe/Warsaw` and an offset such as `+01:00` is refused. A change based on an old version is refused with 409 and the current version, the same values again change nothing, and each change is recorded in the audit log as `organisation_updated` with which of the two changed, never the values. The zone is the one "today", sprint days and the board's days are counted in. Admins and Members get 403, recorded too. On the web it is the General section of "Organisation" in the sidebar's Workspace group (`/settings`): an Owner changes the name and picks the zone from every zone the browser knows (searched by a city, a region or an offset such as `+5:30`, the person's own zone suggested, each with its offset and the time there now), and before saving the page says when days will end in the new zone, which day "today" becomes, and that a running sprint whose last day is today ends when the new zone is already on tomorrow. Admins and Members read the name and the zone there. A saved zone shows on every board, backlog and issue list the next time it is opened, with no reload; a board or backlog already open in another tab keeps the old "today" until it is opened again.

"Copy line for assistant", in an open card's "Move to" menu and beside the status on the issue page, copies `Start FLT-501 in wilco: call start_issue with key FLT-501, then work from its brief.` and changes nothing. Pasted into an assistant connected with a token that may change issues, it calls `start_issue`, which assigns the issue to you, moves it from a to-do status to the first in-progress status the workflow allows, and answers the issue brief.

A person creates personal tokens on "Connect your assistant" and connects Claude Code or Codex over `/mcp`. There the nine phase 1 tools (`list_projects`, `get_project_schema`, `find_users`, `search_issues`, `get_issue`, `get_issue_history`, `create_issue`, `update_issue`, `transition_issue`) and `move_issues_to_sprint` (it moves issues into a sprint, `current`, `next` or by name, or to the `backlog`, optionally at the top, the bottom, or before or after an issue, so it is also how an assistant reorders), `get_board` (a project's board in compact text: the scope, the sprint, each column's cards and the done panel), `start_issue` (assigns an issue to you, moves it to the first in-progress status and answers its brief; it refuses an issue assigned to someone else), `set_parent` (gives issues an epic of their project, or takes them out of one, keeping their place), and `link_issues` and `unlink_issues` (one link between two issues: blocked by, blocks, duplicates, duplicated by or relates to, made and removed where you may change both, never naming an issue you cannot see) work as that person; `get_issue` and the brief also name an issue's links and its open blockers. The server also offers the `start` prompt (the brief and the one step to take it, for tokens that may change issues) and the resource `wilco://issues/{key}/brief` (the brief, for every token). Everything is narrowed by the token's scope and projects, and every change shows in the issue's history as "over MCP" with the client's name (see [Connect an assistant](#connect-an-assistant)).

People comment on issues. On the issue page the Activity card shows comments and changes in one stream, newest first, with a filter for Everything, Comments or Changes that is remembered per person in the browser; its first row is where one writes, in the same editor as the description (toolbar on top, Ctrl/⌘+Enter to send, Escape to drop), and what is being written is kept in the tab's session storage, so it survives a reload. A comment's "⋯" offers Edit to its writer, Copy link to everyone and Delete… to its writer and the project's Admins; an edit that meets a newer version keeps what was typed and says so above the page header, and a deleted comment leaves a line saying who deleted it, its text gone for everyone. Viewers and archived projects read comments and see why they cannot write. Over `/api/v1` a signed-in person reads the stream at `GET /issues/<key>/activity` and one comment at `GET /comments/<id>`, adds with `POST /issues/<key>/comments` (with an optional client id, so a repeated send makes one comment), and edits and deletes with `PATCH` and `DELETE /comments/<id>`; assistants do the same over MCP with `list_comments`, `get_comment`, `add_comment`, `edit_comment` and `delete_comment` (their own comments only, marked destructive), and a comment written there shows its channel and client in the stream. Comments do not change the issue's version or its last update, and board cards, the project list and `GET /issues/<key>/history` show changes only.

Issues link to each other: one issue is blocked by, blocks, duplicates, is duplicated by or relates to another, one link per pair, across projects only where a person may see and change both. On the issue page "Linked issues" sits between the description and Activity, grouped by kind with open blockers first; "Link an issue" (or L, or "Link DSP-214 to an issue…" in the command menu) opens a picker under the links, where the words are chosen, a key or a few words typed and Enter links; a link that would close a loop of blockers is refused naming the chain. Remove takes a link away with Undo in the toast. On the board a card waiting on an open blocker shows "Blocked by DSP-212" first on its one chip line ("+1" when there are more, never a count), and a click or a tap opens its blockers; the stuck chip shortens or hides and the labels give way so no card grows, while screen readers hear the blockers, the stuck sentence and every label with the card. A blocker stops counting once it is done, and an issue a person cannot see is never named nor hinted at. Over `/api/v1` links are read, made and removed at `GET` and `POST /issues/<key>/links` and `DELETE /issues/<key>/links/<id>`, and over MCP with `link_issues` and `unlink_issues`; each link and each removal is kept in both issues' history, and changes neither issue's version.

Issues group into epics: an issue of an epic-level type (the software template's Epic) is a parent, and each standard issue of its project may be in one epic. The epic shows as one tag everywhere it is named, a tinted pill with the outlined epic glyph and its name, in one of five colours (indigo, violet, plum, olive, moss) given in turn when the epic is made; a project's Admins change it on the epic's page, from its Colour row in Details or "Colour…" in the command menu. An issue's Parent row in Details (or "Parent…" in the command menu, or the New issue dialog's Parent) puts it in an epic, moves it or takes it out, with Undo in the toast; a parent change alone moves neither the issue's place in the order nor its version. The backlog opens grouped by epic, in the epics' own order with "No epic" last and each group in the one order, with "One list" beside it (the view and the closed groups are remembered in the browser); a drop on another group, Move to, or Alt+Arrow inside a group moves rows by the same one rule, and each group's head shows its share done as a bar and a percentage, never a count. The board and the issue list filter by epic (`?epic=DSP-180`, or `none`), and a click on a card's tag filters the board. An epic's page shows its share under the status, then "Issues in this epic" by sprint and then not planned, with what is done behind "Show what is done" and a field that creates a new issue in the epic or brings an existing one in. Over `/api/v1` the epics are listed at `GET /projects/<key>/epics`, a parent is set with `parent` on `POST /projects/<key>/order` and `parentId` on create, and a colour with `epicColor` on `PATCH /issues/<key>`; over MCP `create_issue` takes `parent`, `search_issues` takes `parent` (a key or `none`), and `get_issue` and `get_board` name an issue's epic.

## Run it

You need Docker with Compose.

```sh
docker compose up
```

This builds one image, runs the migrations once as a separate database role, and starts the app. Open http://localhost:3000. Check that it is ready at http://localhost:3000/readyz. In this setup anyone who reaches the port can sign in with any address in an allowed domain, without proof: see [Sign-in](#sign-in).

The compose file is a development setup. Every password in it and in `docker/postgres/init.sql` is an example value. A real deployment sets its own. Compose publishes its ports on loopback only (`127.0.0.1`); a public instance sits behind a reverse proxy with its own settings.

There are two database roles. `wilco_migrator` owns the tables and runs the migrations. `wilco_app` is what the running API uses, and it cannot change the schema. The API refuses to start as a role that can.

PostgreSQL is published on host port 54320, on loopback only. Address it as `127.0.0.1`, never `localhost`: `localhost` dials `[::1]` first, where nothing listens, and because 54320 is inside the ephemeral port range such a dial now and then leaves from port 54320 itself, connects to itself and hangs until the connect timeout. The tests refuse a `localhost` database URL. `docker/postgres/init.sql` runs only when the data volume is empty. After you change it, recreate the volume with `docker compose down -v`, which deletes the data.

To build and check the whole stack in one go, run `./scripts/smoke.sh`. It prints `smoke ok` when the stack builds, starts and answers, and a person signs in through the development sign-in as `anna@example.com` and is Owner. It needs `curl` and a free port 3000, and it ends with `docker compose down`, which also stops a running `db`.

The stack and the development API below both use port 3000. Stop one before starting the other.

## Connect an assistant

Open the user menu (your face, top right) and choose "Connect your assistant". "Create token" asks for a name (say where it runs, so you can tell your tokens apart), the access ("Read issues", or "Read and change issues", which also creates, edits and moves issues), the projects (all you can see, now and later, or only the ones you tick) and when it expires (in 7, 30, 90 or 365 days). The token is shown once, right after it is made: copy it then, because wilco keeps only a hash of it. A person has at most 20 active tokens.

The panel under the token prints the lines for your assistant with the token filled in. For Claude Code, one line in a terminal:

```sh
claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp --header "Authorization: Bearer <your token>"
```

Then run `/mcp` in Claude Code: wilco shows as connected. For Codex, put the token in your shell profile (`~/.zshrc` or `~/.bashrc`):

```sh
export WILCO_TOKEN="<your token>"
```

and add wilco to `~/.codex/config.toml`:

```toml
[mcp_servers.wilco]
url = "https://wilco.example.com/mcp"
bearer_token_env_var = "WILCO_TOKEN"
```

Then open a new terminal, start `codex` and run `/mcp`. The address is `WILCO_BASE_URL` with `/mcp`, so the screen prints the one your install uses. "Check again" on the panel says when the assistant has used the token. The list shows each token's access, projects, last use and expiry, warns a week before it expires, and "Revoke" ends a token at once; ended tokens stay listed under "Ended tokens" for 30 days.

A token never does more than its owner, and never administers anything: it reads, and with "Read and change issues" it creates, edits and moves issues, in the projects its owner can see and the token allows. It stops when it is revoked, when it expires, and when its owner is disabled. `/mcp` takes only a bearer token in the `Authorization` header, never a session cookie, and a token works nowhere else.

## Sign-in

People sign in with Google, or with the development sign-in where it is on. Better Auth runs inside the API at `/api/auth`. There are no passwords.

**The compose file is a development setup.** The development sign-in is on and `NODE_ENV` is `development`, so anyone who can reach port 3000 can post `anna@example.com` (the configured `OWNER_EMAIL`) to the development sign-in and become Owner. That is why compose publishes its ports on loopback only. A real deployment replaces the example passwords of the two database roles and sets its own `DATABASE_URL` and `MIGRATION_DATABASE_URL` (the connection string of the migrate command, which embeds the migration role's password), sets `NODE_ENV=production` (the API then refuses to start with `DEV_SIGN_IN=true`), `WILCO_BASE_URL` with `https`, its own `BETTER_AUTH_SECRET` of at least 32 characters, its own `ALLOWED_EMAIL_DOMAINS` and `OWNER_EMAIL`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and runs behind a reverse proxy with `TRUSTED_PROXIES` set to match it.

With `NODE_ENV=production` the API also refuses every example secret this repository publishes (in the compose file, this README and the test settings) as `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET` or the password in `DATABASE_URL`, and in any environment it refuses `DEV_SIGN_IN=true` together with an `https` `WILCO_BASE_URL`, because an `https` address marks a real host.

### Google

In the Google Cloud console, create an OAuth client of type "Web application" with the authorised redirect URI `<WILCO_BASE_URL>/api/auth/callback/google`, for example `https://wilco.example.com/api/auth/callback/google`. Put its client id and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Only accounts whose Google Workspace domain (the hosted-domain claim) is in `ALLOWED_EMAIL_DOMAINS` get in. A personal Google account is refused even when its address ends with an allowed domain. A refused attempt is logged with its domain, never its address. wilco keeps no Google token after sign-in.

### Who gets in, and with which role

The person named in `OWNER_EMAIL` becomes Owner at their first sign-in on a new organisation, and is raised again at a later sign-in only when the organisation has no active Owner. An Owner can demote them while another active Owner exists, and the demotion stands; when every Owner has been disabled or demoted, signing in as the named person is the way back in, as long as that person is not disabled and their domain is still in `ALLOWED_EMAIL_DOMAINS`. A named person who signs in for the first time while another active Owner exists becomes a Member. Everyone else from an allowed domain becomes a Member at their first sign-in. A disabled person cannot sign in again.

- **Owner**: everything below, in every project, and the only role that can make someone Owner, change an Owner's role, or disable or enable an Owner.
- **Admin**: everything a Member does, creates projects, changes the roles of Members and Admins, and disables and enables them. Never an Owner.
- **Member**: lists people (without their email addresses), sees every organisation project and the private ones they were given a role in, and creates, edits and moves issues where their project role allows.

Nobody can disable themselves, and the organisation always keeps at least one active Owner. Disabling a person ends their sessions at once.

Owners and Admins do this on the people screen (`/people`, "People" in the top bar): a role is a select on each person's row, and "More for Piotr" holds Disable and Enable. Making someone an Owner, lowering an Owner and lowering yourself are asked first, as is disabling. The last active Owner's own role cannot be changed, and the select says why. Members see the list without email addresses or controls. The screen uses the people API (`GET /api/v1/users`, `PATCH /api/v1/users/:id/role`, `POST /api/v1/users/:id/disable` and `POST /api/v1/users/:id/enable`). A change through the people API, and a sign-out, must come from the origin of `WILCO_BASE_URL`.

### Who sees what

A person has an organisation role (Owner, Admin, Member) and, in some projects, a project role (Admin, Member, Viewer). The highest of the roles that reach a project wins.

- Organisation Owners and Admins see and administer every project, private ones included. "Private" hides a project from organisation Members only.
- An organisation project is visible to everyone who signs in, and every organisation Member works in it as a Member. A private project is visible to its members and to organisation Owners and Admins, and nobody else can tell it from a project that does not exist: it answers "Project not found", appears in no list and no count, and its people and labels stay hidden.
- In a project, a **Viewer** reads its issues and their history, a **Member** also creates, edits and moves issues, and an **Admin** also gives, changes and takes away roles on the project's members screen (`/projects/<key>/members`, "Members" on the issue list). The person who creates a private project becomes its first member, as its Admin.
- An issue can be assigned only to someone who can read its project, and the assignee picker lists only them.
- A token never does more than its owner, and never more than its projects allow: a token limited to a project its owner can no longer read reads nothing there. Removing a person's role in a private project they then can no longer read revokes their tokens limited to it.

### The development sign-in

`DEV_SIGN_IN=true` adds `POST /api/auth/dev/sign-in`, which takes `{"email": "...", "name": "..."}` and signs that person in without any proof, for any name and any address in an allowed domain. It is for local work and automated tests. `docker compose up` has it on, with `anna@example.com` as Owner: open http://localhost:3000 and use the form on the sign-in page. The API refuses to start with it when `NODE_ENV=production`, because it lets anyone in an allowed domain sign in as anyone.

### Behind a proxy

`TRUSTED_PROXIES` names the proxies in front of the API, as a hop count or a list such as `loopback, 10.0.0.0/8`. The client address in the audit log and for the sign-in rate limit is taken from `X-Forwarded-For` only through those. Without it, the address is the socket's, so behind a proxy every entry shows the proxy's address. The sign-in rate limit (20 Google sign-in starts per 10 seconds per address, kept in memory per process) then counts everyone behind the proxy as one address. A hop count must equal the real number of proxies: a larger count lets a client choose its own address through `X-Forwarded-For`.

The proxy must pass the original `Host` header (nginx: `proxy_set_header Host $host;`), because `/mcp` accepts only the hostname of `WILCO_BASE_URL`. `TRUSTED_PROXIES` must match the proxies really in front: the limit on failed tokens counts per client address, and a hop count with no proxy in front trusts a forged `X-Forwarded-For`.

### What the API refuses

Besides missing or wrong settings, the API refuses to start when any of these is set in its environment:

- `MIGRATION_DATABASE_URL`: the migration role's credentials stay with the migrate command.
- `BETTER_AUTH_SECRETS`: Better Auth reads it on its own and it would replace `BETTER_AUTH_SECRET`.
- `BETTER_AUTH_TRUSTED_ORIGINS`: Better Auth reads it on its own and it would add origins past `WILCO_BASE_URL`.
- `BETTER_AUTH_TELEMETRY_ENDPOINT`: Better Auth reads it on its own and it would let telemetry send.

At run time, a bearer token on `/api/v1` is refused (those routes take the session only), and every bad token on `/mcp` (missing, malformed, unknown, revoked, expired, or of a disabled person) gets the same 401, which names the connect page. `/mcp` answers 429 past 300 requests or 300 tool calls a minute per token (each call of a batch counts) and past 30 failed tokens from one address in 10 minutes. The failed-token limit keeps log noise and lookups down; it is not what protects a token, which is 256 random bits.

### The audit log

The `audit_log` table records sign-ins, rejected sign-ins, sign-outs, role changes, disables and enables (a disable with the number of tokens it revoked), project creations, project member changes (a removal with the number of tokens it revoked), project configuration changes (settings, archiving, types, statuses, the workflow, the fields a project shows) and custom field definitions, token creations and revocations, with who, when, from which address and with which outcome, and the refusals of project creation, role changes, disabling and enabling, member changes, configuration changes and issue commands (create, edit, move, delete, restore) for lack of permission. A change an assistant makes over MCP is in the issue's history (the owner, "over MCP", the token and the client's name), not in `audit_log`. People appear only by id, never by address or name. It is append-only: the application role cannot update, delete or truncate it, a trigger refuses the same to the table's owner, and the API refuses to start as a role that could change it. Whoever controls the database (the table's owner or a superuser) can still disable the trigger; only a signed export stored elsewhere would close that, and it is deferred.

### Known limits

- Web sessions have no rate limit, so a Viewer's deliberate script can append refused-command entries to the audit log without bound. A per-person limit is the fix when it is needed.
- Removing a role ends that access at once and revokes only the person's tokens limited to that project; their sessions live on.
- Lowering an organisation Owner or Admin to Member revokes no token: their tokens limited to a private project they lost read nothing, and read again if they are raised back.
- The people screen loads everyone at once and finds by name in the browser, which stays quick to about 2,000 people.
- Making a project private revokes no token: the tokens limited to it of people who lose access read nothing from then on, and read again if it goes back to the organisation.
- Custom field values cannot be set over MCP yet, nor when an issue is created: they are set on the issue page (or with `PATCH /api/v1/issues/<key>`), and assistants read them with `get_issue`.
- A required field is enforced when a save clears it, not when an issue is created, so existing issues are never blocked.
- A removed (retired) status or issue type cannot be restored; its name can be used again. Retired custom fields and options can be restored.
- A deleted issue whose status or issue type was retired after the delete cannot be restored (409 `restore_retired`) until it is decided where it would go; Settings, Deleted issues and its page say so. Deleted issues cannot be searched or filtered in that list, and a deleted issue's page shows no links or activity until it is restored.
- `assignee=me` in a shared filter link means whoever opens it.
- An `https:` image in a description is loaded from its host by every reader's browser (the Content-Security-Policy allows `img-src https:`), so whoever writes a description can see the readers' IP addresses and when they read it. wilco does not proxy remote images yet.
- A sign-in should not be relied on beyond seven days. Renewal while using the app is not implemented, and how long a session really lasts was not measured. When a session ends while the app is open, the next request sends the person to the sign-in page and back to the same page afterwards. A description being written is kept in the browser tab until it is saved or cancelled, with the version it was written against, so a change somebody else saved meanwhile meets the conflict banner instead of being overwritten; other unsaved input (a title or labels being edited, a move's note, the new-project form) is lost.
- Better Auth prints unexpected errors in its own routes to the console, with the whole error. A database error's detail can echo an email address, so treat the API's console logs as personal data.
- Google sign-in has never been tried against real Google, only against a stubbed token endpoint in the tests.
- The rate limits of `/mcp` are kept in memory, per process: two API processes count separately.
- The `/mcp` rate limit counts in fixed windows, so a client that sends at the end of one window and the start of the next can make up to twice the limit within one window's length.
- `search_issues` and `GET /api/v1/issues?text=` read every live issue of the projects you can see, without a text index: measured on 100,000 invented issues in three projects, one search took 37 to 56 ms in the database (about 5 ms at 10,000). A trigram index on the title alone would not change that, because the same search also matches the start of the key; it is left until an instance needs it.
- The Claude Code line stores the token in `~/.claude.json`, and pasted into a terminal it is kept in the shell history: start the line with a space if your shell leaves such lines out, or remove it from the history afterwards. "Keep it out of files" on the panel shows the line for the shell profile and a `.mcp.json` that names the variable, never the token.
- A token's name and last use are visible to its owner only.
- A token that may change issues lets an assistant act on text other people wrote (titles, descriptions, notes), which can carry instructions meant for the assistant. The server tells assistants to treat issue text as data, but prefer read tokens, and limit a token to the projects it needs.
- A request to `/mcp` is capped at 100 kB, so a description near the 50,000-character limit written in a non-Latin script does not fit in one `update_issue` call.
- A sprint ends when somebody next reads or plans in its project after its last day (the backlog, the board, the issue list's sprint filter, `get_project_schema`, `search_issues` with a sprint, `get_board`), not at midnight: there is no job runner yet. The history and the audit log record it at that moment, written by wilco.
- Changing the organisation's time zone moves "today" at once, and nothing else: sprint days stay the dates they were, a sprint whose last day has now passed ends on the next read, and one that already ended stays ended when the zone moves back.
- Another person's moves on the backlog show when the page is next loaded, and on the board when it is next read (after your own refused move, a scope or filter change, or a return to the tab): there are no live updates yet.
- "Since your last visit" lasts until the app is loaded again: opening a card and coming back keeps the marks, a reload or a new tab starts a new visit. A visit is stamped only once the whole board has been shown without filters, so a visit that never showed every card marks more next time, never less. A change saved in the moment between the board's read and its stamp can be left unmarked when it waited on another move (its time is when it began).
- The board reads 200 cards a page with one "Show more" for the whole board, the done panel shows at most 30 issues (then links to the issue list filtered to the done statuses), and "Changed since my last visit" filters the cards already loaded.
- The "stuck" chip is worked out on every board read from the project's last eight weeks of moves, without a cache; with 200,000 history rows in one project it was measured at about 55 ms.
- A card whose status was removed after the board was loaded is not shown until the board is read again.
- Escape cancels a drag on the board or the backlog while the card is lifted, as letting go outside every column does: the card flies back to where it was and nothing moves.
- `get_board` shows no "changed since" marks (a token has no visit), shows no done panel on a later page (the panel comes with the first), and says nothing while a project is being imported. A board visit is recorded in an archived project too.
- A request to `/api/auth` may carry at most 16 kB of body. A larger one is answered with the JSON 413 before Better Auth reads it; wilco's own routes under `/api/v1` keep their limit of 100 kB.
- A comment, like a description, is sent in one request under the 100 kB body limit of `/api/v1` and `/mcp`, so a comment near 50,000 characters of non-Latin text can be refused as too large.

## Develop

You need Docker, Node 24.15 or newer (`.nvmrc` holds `24`) and pnpm 12.4.1. `corepack enable` gives you the pnpm version pinned in `package.json`.

```sh
corepack enable
pnpm install
pnpm --filter @wilco/contracts build
docker compose up -d --wait db
```

`pnpm build` builds every package, so it can replace the third command. Now apply the migrations as the migration role:

```sh
MIGRATION_DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api migrate
```

Start the API on port 3000 as the application role, with the development sign-in on. `WILCO_BASE_URL` is the dev server's address, because the browser talks to the API through it:

```sh
DATABASE_URL=postgres://wilco_app:wilco_app@127.0.0.1:54320/wilco WILCO_BASE_URL=http://localhost:4200 BETTER_AUTH_SECRET=dev-only-secret-change-me-dev-only-secret ALLOWED_EMAIL_DOMAINS=example.com OWNER_EMAIL=anna@example.com DEV_SIGN_IN=true pnpm --filter @wilco/api start
```

In a second terminal, start the web dev server on http://localhost:4200. It proxies `/api`, `/healthz`, `/readyz` and `/mcp` to the API (see `apps/web/proxy.conf.json`). Open it and sign in as `anna@example.com`.

```sh
pnpm --filter @wilco/web start
```

The database types in `apps/api/src/db/db.types.ts` are generated from the migrated database and committed. After a migration changes the schema, regenerate them with the migration role, then check them:

```sh
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api db:types
DATABASE_URL=postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco pnpm --filter @wilco/api db:types:verify
```

`pnpm run ci` runs everything CI runs: install, format, build, lint, type checks, tests, the generated types check, the image build and the end-to-end flow. It starts the `db` container and leaves it running, and like `pnpm run e2e` below it needs a free port 3100. It leaves the development app on port 3000 and its database `wilco` as they were. The API's e2e tests (`pnpm --filter @wilco/api test:e2e`) and `pnpm run ci` wipe the database `wilco_test`.

```sh
pnpm run ci
```

### Demo data

`pnpm demo:seed` fills a running development instance with two invented projects to show the product with: "Dispatch" (DSP), a scrum project with an ended, an active and a planned sprint and a backlog, and "Depot floor" (DPF), a kanban project with its own statuses and a narrowed workflow. It works through the public API only: it signs in through the development sign-in as six invented people (`anna@example.com`, who must be the Owner, and `piotr`, `jan`, `tom`, `maja` and `olek` at `example.com`), so every issue has a real history made by several people. It refuses an instance without the development sign-in, and it is idempotent: a project whose key already exists is skipped, so running it again creates nothing. It also adds the organisation fields "Customer" and "Due" when they do not exist yet. `WILCO_URL` names the instance (default `http://127.0.0.1:3000`); writes are sent with the origin of `WILCO_BASE_URL`, which the script finds itself for `localhost` and `127.0.0.1`, or takes from `WILCO_ORIGIN`.

```sh
pnpm demo:seed
```

### MCP smoke test

`pnpm --filter @wilco/api run smoke:mcp` checks a running wilco's `/mcp` with the SDK client in both protocol eras: the revision each negotiates, the tool list, the projects and, with `WILCO_SMOKE_PROJECT` set, creating an issue and moving it. It reads `WILCO_MCP_URL` and `WILCO_TOKEN` from the environment only and prints neither. Before a release it is run together with the manual checklist for Claude Code and Codex in [docs/release/mcp-smoke.md](docs/release/mcp-smoke.md).

### End-to-end test

`pnpm run e2e` builds and starts its own compose stack (below), signs in as `anna@example.com` through the development sign-in and runs the flows in `e2e/flows/`: it creates projects with a new key in every flow, adds an issue, edits it, moves it to Closed and reads its activity; makes a read-only token on "Connect your assistant", copies it, lists the nine read tools over `/mcp` with it and revokes it (each run names its own token and revokes it, also when the run fails); works the filters, the Details rail, people and a private project; changes a project's settings (a rename, archiving, issue types, statuses and resolutions, a status removed with its issue moved, the workflow, every section at 390 px); plans on a backlog (three issues added, reordered with Alt+ArrowUp, a sprint planned, issues moved into it with Move to and a real mouse drag, the issue's Sprint row used with the keyboard, a second sprint with its size tally, the first ended early, Move up at 390 px, the page scrolled by a row held near the window's edge and dropped where the preview stood, and in a project of its own a reorder, a drag into a sprint, out of one and between two each put back with Undo from the keyboard with the order read from the API, and an Undo refused after another person's move; the projects are archived at the end); works the board in five projects of its own, each archived at the end (both scopes, a card moved with Alt and the four arrows, Move to from a card and from a done row through the move panel, real mouse drags within a column and across, the strip scrolled down and sideways by a card held near its edges and dropped where the preview stood, a drop into Closed with its error, Cancel and Move, a release outside every column that writes nothing, a move the narrowed workflow refuses, drops into an empty column, within a column and next to a card in another put back with Undo from the keyboard, sending only the drop's own move, and an Undo refused after another person's move and after their edit, a second person's changes marked on the next visit with Next changed, J and the changed filter with Back and Forward, that person as a Viewer, the copy line read back from the clipboard, the backlog's Open board, reduced motion, and one column at a time at 390 px); types into the description editor's corpus and the review's documents and actions with the keyboard, in four kinds of line endings, and checks that no other line changed, that the stored Markdown draws as the editor showed it, and that a description saved untouched sends nothing (`WILCO_DESCRIPTION_MATRIX=full` runs every document with every edit, some 5 minutes); and takes two custom fields from their definition to an issue (each run names its own fields and retires them at the end, also when the run fails, because fields belong to the whole organisation and are never deleted); each with an accessibility check (axe, WCAG 2.2 AA) on the pages it visits in light and in dark. The flows never run against the development app: `scripts/e2e.sh` drops the database `wilco_e2e` and creates it empty, starts the compose services `migrate-e2e` and `app-e2e` (profile `e2e`) on port 3100 with the same development settings, refuses to go on unless that app is on `wilco_e2e`, runs the flows and then removes both containers and drops `wilco_e2e` again. `e2e/playwright.config.ts` refuses a `WILCO_E2E_URL` on port 3000. The development app on port 3000 and its database `wilco` are not touched, so a running `docker compose up` stays up during and after the run. It needs Docker and a free port 3100.

```sh
pnpm run e2e
```

The first run downloads Playwright's Chromium. On Linux, install the browser's system libraries once with `pnpm --filter @wilco/e2e exec playwright install --with-deps --only-shell chromium`. To use an installed Google Chrome instead, which skips the download, set `WILCO_E2E_CHANNEL=chrome`: `WILCO_E2E_CHANNEL=chrome pnpm run e2e`, and the same for `pnpm run ci`.

The flow needs `anna@example.com` to be an Owner or Admin. That holds on a new database, and on a kept one unless another active Owner demoted her; then that Owner raises her again through the people API (`PATCH /api/v1/users/:id/role`), since there is no people screen yet.

## Trial import from Jira

The trial import reads one Jira Cloud project, its issues and their history, into a wilco project of the same key, so that the history model can be checked against real data before anything else builds on it (spec section 13). It runs on a development instance only: the command refuses to start unless `NODE_ENV` is `development` or `test`. Run it first on a throw-away database. People are matched by display name, which can attribute history to the wrong person, and history cannot be corrected once written.

Before the run:

1. Create a wilco project with the Jira project's key from the software template. It must be empty, or hold only issues imported from the same Jira site.
2. Ask the people who should be matched to sign in to wilco once. Each Jira account is matched to the one wilco person whose name equals its display name; every other account gets a disabled placeholder.
3. Set the environment in the terminal you run it from: `DATABASE_URL` as the application role (the command refuses the migration role, and refuses to start when `MIGRATION_DATABASE_URL` is set), `JIRA_EMAIL` (the Jira administrator's email) and `JIRA_API_TOKEN`. Use a classic API token, without scopes: a scoped token is not supported. Read the token with `read -rs JIRA_API_TOKEN && export JIRA_API_TOKEN`, so it is never written into a file or the shell history, and run `unset JIRA_API_TOKEN JIRA_EMAIL` as soon as the run ends, so no later command in that shell inherits them. The command takes it from the environment only; it has no option for it.

Then run, in a plain terminal and not inside an agent session, because the report it prints names people from Jira:

```sh
NODE_ENV=development pnpm --filter @wilco/api import:jira -- --site https://your-site.atlassian.net --project FLT --as anna@example.com --size-field customfield_10016
```

`--site` is required and has no default; it must be the bare `https://` address of the site. `--as` is the email of a wilco person who is Admin of the project, recorded as the one who ran the import. `--size-field` is optional: the id of the field that holds the size or the story points. Find it in Jira's list of fields (`/rest/api/3/field` on the site, opened in a browser where you are signed in) by its name, "Story point estimate" in team-managed projects or "Story Points" in company-managed ones; its id has the form `customfield_` and digits. Story points are not converted to sizes: the report lists them.

The command first fetches everything into a run folder, then imports from it. The folder is `~/.wilco-import/<KEY>-<time>-<hex>/` by default, or under `--out <folder>`. `--out` and `--replay` take absolute paths only: pnpm runs the script in `apps/api`, so a relative path would land inside the checkout, and the command refuses it. The folder holds every response Jira sent, as files (emails blanked), and the reports. It contains people's names and avatar addresses from Jira, so keep it out of the repository, git and any build context, and delete it after the trial. `.gitignore` and `.dockerignore` list `.wilco-import` in case it ends up inside the checkout anyway.

To rework the mapping without asking Jira again, start a fresh database and replay the folder: `NODE_ENV=development pnpm --filter @wilco/api import:jira -- --replay /absolute/path/to/the/run/folder --project FLT --as anna@example.com`. A replay needs no Jira variables. Running the import again, or replaying it, writes nothing that is already there.

What can go wrong:

- A stop while fetching (Jira answers 401 or 429, an error, a timeout, a redirect) writes nothing to wilco. The message names the request; for a 429 it gives Jira's `Retry-After` and reason. Run again later; a fetch is never resumed.
- An issue the database refuses (a value it cannot store, a time in the future) is skipped and named in the report, and the run goes on. So is an issue the mapping cannot handle.
- While the import runs, the project takes no new issues. Any other failure leaves it locked; run again with `--replay` of the same folder to finish. If a replay keeps failing, clear the lock as the migration role: `update project set importing_since = null where key = 'FLT';`.

Placeholders are disabled people without a role. They cannot sign in, do not appear on the people screen, and show only in imported history and as imported assignees. They can be renamed only with SQL on the database (no screen or route does it), and never deleted, because history refers to them.

The report ends with what looked wrong in the history model. Copy its numbers, never names, keys or text from Jira, into [docs/release/import-trial-findings.md](docs/release/import-trial-findings.md).

## Settings

| Variable                      | Used by         | Meaning                                                                                                                                                                                                            |
| ----------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                | API             | PostgreSQL URL of the application role. Required                                                                                                                                                                   |
| `PORT`                        | API             | Port to listen on, 1 to 65535. Default 3000                                                                                                                                                                        |
| `NODE_ENV`                    | API             | `development`, `test` or `production`. Default `development`; `test` turns the logger off                                                                                                                          |
| `WEB_DIST`                    | API             | Directory with the built web app (it must contain `index.html`). When unset, the API serves no web app                                                                                                             |
| `MIGRATION_DATABASE_URL`      | migrate command | PostgreSQL URL of the migration role. The API refuses to start when it is set                                                                                                                                      |
| `APP_DB_ROLE`                 | migrate command | The role that migrations grant table access to. Default `wilco_app`                                                                                                                                                |
| `TEST_DATABASE_URL`           | tests           | Application role URL for the test database. Default `postgres://wilco_app:wilco_app@127.0.0.1:54320/wilco_test`                                                                                                    |
| `TEST_MIGRATION_DATABASE_URL` | tests           | Migration role URL for the test database. Default `postgres://wilco_migrator:wilco_migrator@127.0.0.1:54320/wilco_test`                                                                                            |
| `WILCO_BASE_URL`              | API             | The address people open, as an origin with no path. Used for sign-in callbacks and the origin check. Must be `https` when `NODE_ENV=production`. Required. Example `https://wilco.example.com`                     |
| `BETTER_AUTH_SECRET`          | API             | Signs the session cookies. At least 32 characters, not Better Auth's public default, and in production not an example value from this repository. Required. Example: the output of `openssl rand -base64 32`       |
| `ALLOWED_EMAIL_DOMAINS`       | API             | Comma-separated domains whose people may sign in. Required. Example `example.com,example.org`                                                                                                                      |
| `OWNER_EMAIL`                 | API             | The person who becomes Owner at first sign-in on a new organisation, and again at a later sign-in only when the organisation has no active Owner. Its domain must be allowed. Required. Example `anna@example.com` |
| `GOOGLE_CLIENT_ID`            | API             | Google OAuth client id. Set with `GOOGLE_CLIENT_SECRET`, or neither. Example `1234567890-abc.apps.googleusercontent.com`                                                                                           |
| `GOOGLE_CLIENT_SECRET`        | API             | Google OAuth client secret. Set with `GOOGLE_CLIENT_ID`, or neither. Example `GOCSPX-example`                                                                                                                      |
| `DEV_SIGN_IN`                 | API             | `true` turns on the development sign-in. Refused when `NODE_ENV=production` or with an `https` `WILCO_BASE_URL`. Default `false`. Example `true`                                                                   |
| `TRUSTED_PROXIES`             | API             | Which proxies to take the client address from: a hop count, or a list of `loopback`, `linklocal`, `uniquelocal`, addresses and CIDR ranges. Default: none. Example `loopback`                                      |

For the API and the migrate command, an empty value counts as unset. At least one sign-in method must be on: `DEV_SIGN_IN=true`, or both Google settings.

## Design

- [The product design](docs/superpowers/specs/2026-11-19-wilco-design.md)
- [The implementation plans](docs/superpowers/plans/)
- [The Beacon mockups](docs/design/beacon/)

## Licence

The licence has not been chosen yet.
