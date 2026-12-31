<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.png">
    <img src="docs/readme/banner-light.png" width="800" alt="wilco: will comply.">
  </picture>
</p>

<p align="center">
  <b>An issue tracker your AI assistant can work in, on your own server.</b>
  <br>
  <a href="#try-it">Try it</a>
  ·
  <a href="docs/guide/assistants/connect-an-assistant.md">Connect an assistant</a>
  ·
  <a href="docs/guide/README.md">Guide</a>
  ·
  <a href="docs/self-host/README.md">Run it yourself</a>
</p>

<p align="center">
  <a href="https://kl0sin.github.io/wilco/#film">
    <img src="docs/readme/film-play.jpg" width="800" alt="Watch the film: What is wilco? 35 seconds. A customer says “The map is blank on my phone.”, a developer asks “Who's on this?”, support asks “Is it out yet?”.">
  </a>
</p>

Your team plans and ships work in wilco: issues, a backlog with sprints, a board, epics, releases, ideas, and a portal where your customers ask for help. Your assistant works in the same place. Claude, Codex or another assistant connects over MCP, signs in as you, and finds, starts, moves and comments on issues with only the rights you gave it. Every change it makes is in the issue's history, with its name on it.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/assistant-dark.png">
    <img src="docs/readme/assistant-light.png" alt="A terminal where Claude Code was asked to start DSP-16 and called get_issue, start_issue and add_comment, beside the issue in wilco, now In progress, whose activity reads: Anna K. moved this from To do to In progress, over MCP · Claude Code, and Anna's comment, also over MCP · Claude Code.">
  </picture>
</p>

## How it works

**1. Connect.** Open **Connect your assistant** in wilco and pick what you use. For Claude Code it is one line:

```sh
claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp/oauth
```

Codex is one line too. Claude Desktop gets an add-on file. Most other assistants that take an MCP server work with the same address.

**2. Allow.** Your browser opens wilco and asks what the assistant may do, every time it signs in.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/consent-dark.png">
    <img src="docs/readme/consent-light.png" width="720" alt="Connect Claude Code to wilco, as Anna K.: the name, Read issues or Read and change issues, All projects I can see or Only these, Expires in 90 days. Deny and Allow.">
  </picture>
</p>

**3. Ask.** In your own words:

- "What needs me today in wilco?"
- "Find the open bugs in Dispatch about the map."
- "Start DSP-16." It assigns the issue to you, moves it to In progress and reads its brief to work from.

On any issue, **Copy line for assistant** copies the line that starts it.

## What an assistant may do

| It can                                                                                                                               | It cannot                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Search and read issues, comments, history, boards, releases, ideas and files                                                         | Do anything you cannot do yourself                                       |
| Create, edit, move and comment, set custom fields, and delete issues where you are an Admin, if you chose **Read and change issues** | Change settings, roles, people or projects                               |
| Move issues into sprints, plan and ship releases, link issues, post status updates on ideas                                          | See projects you left out of the connection                              |
| Read wilco's guide to answer how wilco works                                                                                         | Keep working after you click **Revoke**, or after the connection expires |

An edit or a status move is refused if someone changed the issue after the assistant read it; the assistant reads it again first. Assistants are told to treat issue text as data, not as instructions.

<details>
<summary>All 39 tools, 4 prompts and the Claude Code plugin</summary>

<br>

**Read**, on every connection: `list_projects`, `get_project_schema`, `find_users`, `search_issues`, `get_board`, `get_issue`, `get_attachment`, `get_issue_history`, `get_for_you`, `list_comments`, `get_comment`, `list_ideas`, `list_releases`, `get_release`, `search_help`, `get_help_page`.

**Change**, with Read and change issues: `create_issue`, `update_issue`, `delete_issue`, `transition_issue`, `start_issue`, `move_issues_to_sprint`, `set_parent`, `link_issues`, `unlink_issues`, `add_comment`, `edit_comment`, `delete_comment`, `post_status_update`, `add_attachment`, `request_upload`, `delete_attachment`, `restore_attachment`, `create_release`, `update_release`, `set_release`, `ship_release`, `set_release_notes`, `answer_release_suggestion`.

**Prompts:** `brief`, `start`, `my_day`, `file_issue`. **Resource:** `wilco://issues/{key}/brief`.

**Claude Code plugin:** signs in with the browser and adds the skill `/wilco:wilco`. See [Tools and prompts](docs/guide/assistants/tools-and-prompts.md).

</details>

## A whole tracker for the people, too

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/board-dark.png">
    <img src="docs/readme/board-light.png" alt="The board of Dispatch's Sprint 2 with its days left and goal, one column per status, a customer's request among the cards, the cards changed since Anna's last visit marked, and the Done column folded to a rail on the right.">
  </picture>
</p>

- **Issues** with their whole history, undo, links, files and mentions.
- **Backlog, sprints and boards**, Scrum or Kanban, with your own statuses and workflow. Boards, lists and issues show other people's and assistants' changes as they happen.
- **Epics and releases.** Connect GitHub and each issue shows its pull requests, commits and where its code is deployed, and rules you turn on move it when its code moves. An epic worked on a branch of its own shows what is in main, what is only in the branch and what is not in yet. The code suggests what goes in a release, and a person decides.
- **Customer Service.** Customers sign in to a portal with a link by email, raise requests and follow them. The team works each request as an ordinary issue, with a queue, response targets, and replies kept apart from internal notes. It needs an SMTP server for its mail ([Mail for Customer Service](docs/self-host/install-on-a-server.md#mail-for-customer-service)).
- **Ideas**, with status updates, followed to the issues that deliver them.
- **For you**, ⌘K to find anything, saved views, custom fields, private projects, an audit log in the database, light and dark, and a phone layout.

Coming from Jira? The words are mostly the same; [Words wilco uses](docs/guide/start/words-wilco-uses.md) lists Jira's word beside each of wilco's.

## Try it

You need Docker with Compose.

```sh
git clone https://github.com/kl0sin/wilco.git
cd wilco
docker compose up
```

The first run builds the image, a few minutes, and starts with a `pull access denied` line; that is expected. Then open http://localhost:3000, sign in as `anna@example.com`, the Owner, and open **Connect your assistant**.

> [!NOTE]
> This is the development setup: example passwords and a sign-in without proof, reachable only from your computer. For a real install, see [Install on a server](docs/self-host/install-on-a-server.md). claude.ai can reach wilco only when it is on the internet; on your computer, use Claude Desktop or Claude Code.

## Run it for your team

One container image and PostgreSQL 18. Sign-in with Google, for your Workspace domains or the accounts you invite, no passwords. Your data stays in your database.

[Install on a server](docs/self-host/install-on-a-server.md) · [Install](docs/self-host/install.md) · [Settings](docs/self-host/settings.md) · [Sign-in](docs/self-host/sign-in.md) · [Proxy and internet](docs/self-host/proxy-and-internet.md) · [Backups and upgrades](docs/self-host/backups-and-upgrades.md) · [Known limits](docs/self-host/known-limits.md)

wilco is new. Read the known limits before you move a team onto it.

## Contributing

Angular, NestJS and PostgreSQL in one pnpm workspace. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, checks and tests. To report a security problem, see [SECURITY.md](SECURITY.md).

## Licence

wilco is free software under the [GNU Affero General Public License, version 3](LICENSE) (AGPL-3.0-only). You may run, change and share it; if you offer a changed wilco to others over a network, you must offer them its source too. The packages it uses keep their own licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
