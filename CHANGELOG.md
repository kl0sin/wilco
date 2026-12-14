# Changelog

What changed in each version of wilco. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Before 1.0.0, a new minor version (0.2.0, 0.3.0) may ask for a step when you upgrade: a new setting, a changed one, or an assistant tool that changed its name or its input. That step is the first thing under the version. A patch version (0.1.1) never asks for one. How to upgrade is in [Back up, restore and upgrade](docs/self-host/backups-and-upgrades.md).

## [Unreleased]

### Added

- **Sign in by invitation.** An Owner or Admin invites a person by their email address with an organisation role, and that person signs in with any Google account of that address, a Gmail one too, and joins with the role. No email is sent and no link is made. Allowed domains work as before beside it. `ALLOWED_EMAIL_DOMAINS` may now be left empty, for a team with no Google Workspace: then `OWNER_EMAIL` may be any address and becomes the first Owner, and everyone else comes by invitation. Owners and Admins invite from **People** (**Invite**); the invited people stand at the top of its table until they sign in, and can be cancelled there. To let in accounts outside your Workspace, the Google consent screen must be External and published. When you upgrade, `migrate` adds the table `invitation` ([Set up sign-in](docs/self-host/sign-in.md#invitations)).
- wilco gives assistants and browsers its own icon: over MCP it names its icons and its address (`icons` and `websiteUrl`, on the install's own address) for an assistant app that shows a connector's icon, and it serves `/favicon.ico` to anything that asks a site for its icon.
- Live updates: the board, the backlog, the issue list and views, and an issue's page and preview show another person's or an assistant's change as it happens, with their face and name on the card or field for a few seconds, and the sidebar's For you mark lights without a reload.
- Live updates on a phone: with an issue's Details folded, its header shows who changed it just now beside the status.
- Presence: while someone else has the same issue open, a line under its title says who ("Maja W. is looking at this issue."), with their faces; choose the faces for everyone. Nothing about it is stored.
- Live updates on a phone: on the board's one column, a card someone else moves to another column first says who moved it and where, for a moment, then slides out.
- **Use wilco from the terminal** in the command menu (⌘K, typed only: "terminal", "CLI", "command line") opens **Connect your assistant** with the **wilco CLI** chosen and its steps in view.
- **Rules that move issues with their code.** A project's Admin turns on rules in **Settings › Code and environments › Rules**, such as "When a pull request is merged into `main`, move it to Ready for QA": a branch named with the key pushed, a pull request opened as a draft, ready for review, asked for review, merged or closed, and code reaching an environment. wilco suggests a set from the project's statuses, each off until ticked, and **On recent code** shows what a rule would do now. A rule moves an issue only through the workflow, forward unless told otherwise, never an epic, and never after a person moved it; a key only in a description or a commit message never moves anything, and a merge waits for the issue's other open pull requests. The issue's Activity says "wilco moved this … by the rule Merged into main", with **Put back**; assistants read the rules in `get_project_schema`. When you upgrade, `migrate` adds the tables `code_rule` and `code_rule_run` ([Move issues with their code](docs/guide/admin/move-issues-with-their-code.md)).

- A rule can hear **A branch named with the key is deleted** ("Branch deleted"): when a branch is deleted while no pull request for the issue is open or merged, from it or from another branch, its work was given up, and the rule moves the issue, typically back to To do. With such a pull request the issue stays, and the rule's Recent says why; a branch wilco first hears of at its deletion moves nothing. When you upgrade, `migrate` widens two checks on `code_rule` and `code_rule_run` ([Move issues with their code](docs/guide/admin/move-issues-with-their-code.md)).

- **Organisation › GitHub shows the connection's health:** when wilco last heard from GitHub, the last delivery that failed, and **Recent deliveries** as GitHub keeps them, with what GitHub got back for each and a link to redeliver one on GitHub ([Connect GitHub and set environments](docs/guide/admin/connect-github-and-environments.md#read-recent-deliveries)).

### Changed

- The sign-in page says "Sign in with your Google account.", and a refused account reads "This Google account has no access to this wilco. Ask an Owner or Admin to invite it." A refusal is logged as `not_invited` now, where it was `domain_not_allowed`.
- **Settings use the width of the screen.** On a wide window (from 1100 px beside the open sidebar) a project's **Settings** and **Organisation › Settings** take the whole page: Workflow's statuses and the fields stand in two columns, Code and environments puts GitHub and Branch names beside Environments and Rules, Issue types and Statuses show **Add** beside the list, and the note on what settings change sits under the section. On a narrower window nothing changes.
- GitHub is connected in **Organisation › GitHub** now, once for the whole organisation, by an organisation Owner or Admin: creating and installing the GitHub App, **Manage on GitHub**, and the repositories wilco hears with the projects that use each. A project's **Settings › Code and environments** keeps its own repository ticks, branch prefix and environments, and says in one line when GitHub is not connected yet. Old connect and install links still work and come back to Organisation › GitHub ([Connect GitHub and set environments](docs/guide/admin/connect-github-and-environments.md)).

### Fixed

- Assistants may write `me` in any case for a person field too (`"Reviewer": "Me"`), as they already could for an assignee, instead of hearing "No one named Me".
- An assistant may write a person's id in upper case for a person field too, as it already could for an assignee, instead of the id being looked up as a name.
- When an assistant's create or update is refused for a built-in field and a custom one together, the answer says both, not only the custom field's sentence.
- Creating or changing an issue with a type the project does not have is refused for the type alone, instead of also refusing custom values checked against another type.
- A rule on **A branch named with the key is pushed** hears a branch that wilco first heard of when it was deleted and that is then made and pushed again.
- A mention an assistant writes with the person's id in upper case (`[@Anna K.](mention:user/019AA0C0-…)`) is a mention: it is saved in lower case, so the person is told and the text shows their name.
- When the connection breaks after the wilco CLI sent a change, it says the change may have been made and to look before running the command again, instead of only "Cannot reach wilco".

## [0.1.1] - 2026-12-11

An install on `ghcr.io/kl0sin/wilco:0.1` takes only 0.1 patch releases: for a new minor version, change the tag in `WILCO_IMAGE` in `.env` to the new line before `docker compose pull` ([Upgrade](docs/self-host/backups-and-upgrades.md#upgrade)). 0.1.0 has no update notice to tell you.

When you upgrade, `migrate` adds when each person was last seen (`user.last_seen_at`) and builds a new index on the issue history (`issue_event`); while the index is built, changes to issues wait, a few seconds for each million history rows. A large instance can build it first, with the app running, as the migration role: `create index concurrently if not exists issue_event_actor on issue_event (actor_id, project_id, occurred_at desc) where actor_id is not null;`.

### Added

- **wilco in the terminal.** The `wilco` command does your wilco work from a terminal, as `gh` does for GitHub: a command for every tool an assistant has, in groups (`wilco issue list|view|create|edit|move|start|comment|history|link|unlink|parent|delete`, `comment`, `attachment`, `sprint`, `release`, `idea`, `project`, `user`, `docs`, `board`, `for-you`), with the short forms `wilco issues`, `wilco issue KEY`, `create`, `edit`, `move`, `start`, `comment KEY` and `projects`. `wilco login` signs in through the browser (wilco's own OAuth, PKCE, a one-time answer on `127.0.0.1`) for as long as you choose on the Allow page, or with a token (`--with-token`); several wilco addresses are kept side by side (`wilco auth status`, `auth switch`, `logout --url`, `--url` on any command), and the token is kept in the macOS keychain or the Linux keyring where there is one, else in a file only you can read. `--json` prints wilco's answer, and `--json=key,title` only those fields; `WILCO_URL` and `WILCO_TOKEN` sign in a script or CI; `wilco completion bash|zsh|fish` prints a completion script. It needs Node 24 or later and works through `/mcp` with your rights, so the server is unchanged. It is installed with `npm install --global @kl0sin/wilco`, or run from the source ([Install wilco in the terminal and sign in](docs/guide/assistants/use-wilco-from-the-terminal.md)).
- **Connect your assistant** offers the **wilco CLI** beside the assistants: pick it and the page gives its three lines, install, sign in to this wilco's own address through the browser, and a first command, each with Copy. A connection the CLI makes reads "wilco CLI" in **Your connections** and on **People** ([Connect an assistant](docs/guide/assistants/connect-an-assistant.md#the-wilco-cli)).
- Assistants set custom fields, such as an idea's Horizon, Impact, Effort and Area, when they create or change an issue (`create_issue` and `update_issue` take `fields` by the field's name), with the same checks as the issue page. `POST /api/v1/projects/<key>/issues` takes `customValues` too.
- Assistants delete an issue with `delete_issue`, as the app's **Delete issue…** does: only the project's Admins can, and they restore it in Settings › Deleted issues. A connection with **Read and change issues** deletes issues in the projects where its person is an Admin.
- **Connect your assistant** is a dark button under the search in the sidebar while none of your assistants is connected, its beacon gently sending (at rest under reduced motion). Once an assistant connects, it goes and the plain row under **Workspace** is back, without a reload; it comes back when all your connections are revoked or have expired ([Connect an assistant](docs/guide/assistants/connect-an-assistant.md)).
- Owners and Admins see **People** as a table: each person's role, when they were last here ("Today", "3 days ago", "Never signed in"), the assistant they used most recently, their projects and the day they joined. Projects shows up to three project tiles, where the person worked last first, and "and more"; selecting them lists every project with the person's role there, with Find a project when the list is long, and an Owner or Admin reads "Every project". `GET /api/v1/users/<id>/projects` gives the list to Owners and Admins. A column's name sorts it, and the chips show only those with no assistant yet, those not seen for two weeks, or those disabled. Members see the list as before, and the API sends them none of this ([Manage people](docs/guide/admin/manage-people.md#see-who-is-here-and-who-has-an-assistant)).
- The **New issue** dialog takes screenshots and files, as an issue's description does: paste or drop a picture into the description and it shows where the caret or the pointer is, **Attach a file** in its toolbar picks one, and any other file becomes a link. The files are sent when the issue is created, and **Create issue** waits for them. A file too large is said then, as the dialog has no issue to read the limit from. From **Create issue** until the files are sent, closing or reloading the tab asks first. A file dropped anywhere on the dialog, or a picture pasted in Title, goes into the description ([Attach files](docs/guide/issues/attach-files.md#put-a-file-in-a-text)).
- A project opens on the page you used last in it, such as its Board, Backlog, Ideas or Releases, and on Issues the first time. Your browser remembers it for you until you sign out. The issue list has its own address, `/projects/<key>/issues`; links and bookmarks to `/projects/<key>` with the list's filters still open the list with them ([Open a project](docs/guide/start/sign-in-and-find-your-way.md#open-a-project)).
- wilco knows its own version and asks GitHub once a day whether a newer release is out. While one is out, Owners and Admins see a quiet line in the sidebar that takes them, from any page and on a phone too, to the steps in the organisation's Settings; an install whose `WILCO_IMAGE` names a full version (such as `0.1.1`) is told which tag to change it to before the pull; an install made from 0.1.0's files adds `WILCO_IMAGE` to `compose.yml` for that. `WILCO_UPDATE_CHECK=false` turns the check off ([what it sends](docs/self-host/proxy-and-internet.md#updates)).

### Fixed

- People who use wilco every day are no longer signed out a week after they signed in. A session is renewed while it is used; one not used for seven days ends, and none lasts more than 30 days after its sign-in.
- Connect Claude Code says the step people missed: in a new Claude Code session, type `/mcp`, choose wilco, then Authenticate.
- A new Ideas board starts with Area and Customer segments empty, instead of sample options from another company.
- A Member who opens New project is told that only Owners and Admins create projects, instead of being sent back to Projects without a word.
- A list field with no options says where they are added, to the people who may add them: Columns on the Ideas list for a board's own field, Organisation › Custom fields for the organisation's fields.
- The line under an issue row's title, who did what and when, wraps in whole words beside the preview pane and in the backlog's Sprints pane, instead of ending in "…".
- Starting the Ideas board when another project already uses the key IDEA says so and how to start it with another key, instead of only "Try again".
- Small wording fixes: the board's and backlog's keyboard hint names the Move button as it is called, the ⌘K sign-out note says comment drafts are dropped too, and two sentences gained their full stop or the page's wording.
- The image's `latest` tag goes only to the highest release, so a patch to an older line never moves it back.
- An issue's title closes as soon as its save answers, instead of staying open until the history is read again, so a second Enter in that moment is no longer lost.
- A board card's last change ("Piotr moved this to Ready for QA, 2 hours ago") wraps in whole words instead of ending in "…", with the person's face beside its first line.
- Assistants may write `me` in any case ("Me", "ME") for themselves, as an assignee, a person field or an idea's owner, instead of hearing "No one named Me"; `none` is taken in any case too when they search by assignee or owner.
- Development tooling takes the fixed versions of `cross-spawn` and `minimatch`. Neither is in the image.

### Documentation

- [Run behind a proxy and on the internet](docs/self-host/proxy-and-internet.md#behind-cloudflare) says how to run wilco behind Cloudflare.
- The guide and these documents were checked against the product: what an assistant may do and its limits, who may do what, and every setting. An install made from 0.1.0's `deploy/` files turns the update check off by adding the setting to its `compose.yml` ([Updates](docs/self-host/proxy-and-internet.md#updates)).

## [0.1.0] - 2026-12-09

The first release. wilco is new: read [Known limits](docs/self-host/known-limits.md) before you move a team onto it.

### Added

- **Assistants over MCP.** Claude, Codex and other assistants that take an MCP server connect to wilco's address ending in `/mcp/oauth`, over https or on your own computer. An assistant signs in in the browser as you, and you choose what it may do every time: read issues, or read and change them; all your projects, or only some; for how long. Every change it makes is in the issue's history, with its name on it. An edit or a status move is refused if someone changed the issue after the assistant read it. Scripts, and assistants that cannot open a browser, use a token instead.
- **What an assistant can do.** Search and read issues, comments, history, boards, releases, ideas and files; create, edit, move and comment on issues, put them into epics, attach files; move issues into sprints, link them, plan and ship releases, post status updates on ideas; read wilco's guide. Prompts: `brief` for every connection; `start`, `my_day` and `file_issue` with read and change.
- **Connect your assistant.** One line for Claude Code and for Codex, an add-on file for Claude Desktop, and a Claude Code plugin with the skill `/wilco:wilco`. **Copy line for assistant** on an issue copies the line that starts it. Revoke a connection at any time.
- **Issues.** A description editor that keeps Markdown, comments and mentions, files with a viewer, links (blocked by, blocks, duplicates, relates to), the whole history of every issue, undo, and delete and restore. Preview an issue without leaving the list.
- **Backlog, sprints and boards.** Your own statuses, types and workflow. Order the backlog by dragging or from the keyboard, plan and end sprints, and move cards on a board of the running sprint or of every open issue. The board marks the cards changed since your last visit.
- **Epics.** Group issues into epics, and see the backlog grouped by epic.
- **Code and releases.** Connect GitHub and each issue shows its pull requests, branches, commits and where its code is deployed. The code suggests what goes in a release, and a person decides. Ship a release with its notes.
- **Ideas.** An Ideas board with status updates and a briefing, each idea followed to the issues that deliver it. A project can have its own ideas.
- **Finding work.** For you, with what needs you and what you follow; ⌘K to find anything; filters kept in the address; saved views; keyboard shortcuts.
- **Projects and people.** Projects from templates, private projects, project roles and organisation roles, custom fields, the organisation's name and time zone, an audit log in the database, and archived projects.
- **Help in the app.** The guide opens from every screen that has a page in it, and an assistant can search and read it too.
- **Light and dark, and a phone layout.**
- **Running it.** One container image and PostgreSQL 18. `docker compose up` starts a development setup; [Install wilco](docs/self-host/install.md) says what a real install changes. For a server, the image is published as `ghcr.io/kl0sin/wilco`, and `deploy/` holds a compose file with https through Caddy and one `.env` to fill in: see [Install wilco on a server](docs/self-host/install-on-a-server.md). Sign-in with Google Workspace, no passwords. The image reports its health on `/readyz`. Every server setting is an environment variable.
- **A trial import from Jira.** One Jira Cloud project, its issues and their history, into a development instance only.
