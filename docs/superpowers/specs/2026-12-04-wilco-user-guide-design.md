# The wilco guide: proposal (2026-12-04)

**Approved 2026-12-04, with these decisions:** English only. Every screenshot that helps goes in. The self-host pages are not part of the in-app guide: they live in `docs/self-host/`, linked from the README, and no guide page links to them. The start with the app should be as pleasant as possible. The guide is in `docs/guide/` (a folder per category: start, issues, views, plan, ideas, assistants, admin; pictures in `docs/guide/images/`); `scripts/guide.test.mjs` checks it.

User documentation before new people are invited: Markdown pages in the repository on how to set wilco up, how everything works and where things are. Easy to search, in the repository, in the app and through an assistant. Plain, consistent help a person can find, with real screenshots.

This is step 1: the inventory, the structure, the style, how screenshots are made, how people search, and two finished sample pages to judge the quality by. Nothing else is written until the owner approves.

The samples:

- [Plan and ship a release](../../guide/plan/plan-and-ship-a-release.md), 4 screenshots
- [Connect Claude or another assistant](../../guide/assistants/connect-an-assistant.md), 4 screenshots

They link to pages that do not exist yet; the links name the pages of the list below.

## 1. What exists today

| Source                                     | What it is                                                                                                       | Use for the guide                                                                                                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `README.md` (393 lines, 83 kB)             | Developer-facing. One very long paragraph per feature, mixing what a person sees with routes and status codes.   | The facts. Its Run it, Sign-in, Settings, Backups and Jira import parts become the self-host pages. It has nothing on releases, saved views, Settings › Code, per-project Ideas. |
| `docs/superpowers/specs/*` (19 designs)    | What was decided and why, for builders. Long, with the owner's words.                                             | The exact behaviour and the exact UI words. Never copied: the guide says what a person does, not what was decided.                          |
| The web app (`apps/web/src/app/*`)         | The truth for every word on screen (`$localize` and `i18n`).                                                     | Every bold UI word in the guide is checked against it.                                                                                       |
| The MCP server (`apps/api/src/mcp/*`)      | 32 tools, the prompts `brief`, `start`, `my_day` and `file_issue`, and the resource `wilco://issues/{key}/brief`.                                | The assistant parts of each page and the tools reference.                                                                                    |
| `scripts/demo-seed.mjs`                    | Dispatch (DSP, scrum), Depot floor (DPF, kanban), the Ideas board, Dispatch's ideas, 7 people, files.             | The data in every screenshot. It has no releases yet: the samples add them (see 5).                                                         |
| `docs/release/mcp-smoke.md`                | A manual checklist for Claude Code and Codex.                                                                    | Troubleshooting lines.                                                                                                                       |

### Every user-facing feature

Everyone, day to day:

- Sign in (Google, or the development sign-in), the sidebar (Search or jump to, For you, the project's places, Workspace), the theme, the phone layout.
- For you: Needs you, On what you follow, the changed mark, N for the next one, Follow and Stop following, mentions with Nothing to answer.
- The command menu (⌘K): pages, projects, issues by key and title, Recent, and acts on what is on screen.
- Issues: New issue (C), the issue page, Send to the next status, the move panel and resolutions, the Details rail (assignee, priority, size, sprint, release, parent, labels, custom fields), the description editor (toolbar, Markdown shortcuts, Markdown source, Alt+F10), Copy line for assistant, Copy branch name.
- Comments: the Activity stream and its filter, writing, editing, deleting, drafts kept, Copy link.
- Mentions with @.
- Files: attach to an issue or a comment, pictures in a description, the viewer, removing with Undo.
- Linked issues: blocked by, blocks, duplicates, relates to; L; loops refused; blockers on cards.
- Preview: the docked pane and the board's modal, J and K, `?peek=`, the choice of what a click does.
- History: every change with who, how (web, over MCP · client) and when.
- Undo after every drop and move.
- Deleted issues: delete with Undo; restore from Settings › Deleted issues (Admins).
- The issue list's filters in the address; saved views on Issues, Board, Backlog and Ideas.
- The board: Sprint and All open scopes, columns by status, the done panel and its folded rail, drag, Alt+arrows, Move to, the stuck chip, labels, blockers, since your last visit with Next changed (J).
- The backlog: one order, drag, Alt+arrows, Move to, sprints with a first day and a length, End sprint now, unfinished issues carried, Grouped by epic or One list, filters.
- Epics: colour, Parent, the epic's page with its share, the backlog's groups.
- Releases: the next release, later releases, targets, planning issues in, Ship (by Done) or Cut (by environments), code suggestions, release notes.
- Code: the Code section of an issue (pull requests, branches, commits), the Environment row and its card.
- Ideas: the Ideas board and per-project Ideas, putting in an idea, Update (U) with a health, Briefing, Delivered by (A), Group, Sort, Columns, Your view and the board's default.
- Assistants: Connect your assistant, the consent page, the Connected page, tokens, the Claude Code plugin, the tools and prompts.

Leads and project Admins:

- Create a project (software, simple, Ideas template), private or organisation-read visibility, archive.
- Members and project roles (Admin, Member, Viewer).
- Settings: General, Issue types, Statuses, Resolutions, Workflow, Fields, Code and environments, Changes, Deleted issues.

Organisation Owners and Admins:

- People: organisation roles, disable and enable.
- Organisation settings: name and time zone; custom fields (retire, restore).
- GitHub: create and install wilco's GitHub App, pick repositories, the branch prefix, environments.
- Start the Ideas board.

People who self-host:

- Install with Docker Compose; what a real deployment must change (secrets, `NODE_ENV`, `WILCO_BASE_URL`, two database roles).
- Every setting (`DATABASE_URL` … `TRUSTED_PROXIES`, `WILCO_PUBLIC`, `ATTACHMENT_MAX_MB`, `ATTACHMENTS_DIR`, `GITHUB_URL`, `GITHUB_API_URL`).
- Google sign-in; who becomes Owner; allowed domains.
- Behind a proxy; reachable from the internet (claude.ai, GitHub webhooks).
- Backups of the database and the files volume; upgrades and migrations.
- The audit log; rate limits; known limits.
- The trial import from Jira.

## 2. Who it is for

| Reader                    | Comes with                                                    | Pages                     |
| ------------------------- | ------------------------------------------------------------- | ------------------------- |
| Everyone                  | "Where is…", "How do I…", "Why does it say…"                  | Start, Issues, Views, Ideas, Assistants |
| Leads (Members who plan)  | Sprints, epics, releases, the Ideas board                     | Plan, Ideas               |
| Admins                    | Projects, roles, fields, workflow, GitHub                     | Admin                     |
| People who self-host      | Install, settings, sign-in, backups, upgrades                 | Self-host                 |

Every page says who can do it, in its front matter and its first lines, so a Viewer never follows steps that end on a disabled button.

## 3. Where it lives and what it holds

`docs/guide/` in the repository, one task per file, short pages. A folder per part. A file name is the page's task in a few words, in kebab-case (`plan-and-ship-a-release.md`; `connect-an-assistant.md` for "Connect Claude or another assistant"), and never changes once other pages and the help tools link to it. Images are in `docs/guide/images/`, named `<page>-<what>.png`.

Each page starts with a small front matter, used by search (the app's and the assistant's) and shown as a table on GitHub:

```yaml
title: Plan and ship a release
summary: One sentence, shown under the title in search results.
for: Who can do it.
also: version, fix version, milestone, release notes  # the words people search with, Jira's included
```

Then: the title as the task, one or two sentences on what it is, a screenshot when it helps, the task in numbered steps, what you see after, the limits, "With an assistant" when tools exist, and "Related".

### The pages

`README.md`: the home page. "What do you want to do?", the tasks grouped as below, one line each.

**Start** (`start/`)

- Sign in and find your way
- See what needs you (For you, following, mentions)
- Find anything with ⌘K
- Keyboard shortcuts (reference)
- Words wilco uses (a glossary, with Jira's word for each: fix version is a release, story points are a size)

**Issues** (`issues/`)

- Create an issue
- Write a description
- Change an issue's details
- Move an issue through the workflow
- Comment and mention people
- Attach files
- Link issues
- Preview an issue without leaving the list
- See who changed what
- Undo a change
- Delete and restore an issue

**Views** (`views/`)

- Filter the issue list
- Save a view
- Work on the board (scopes, moving cards, the done panel, since your last visit)

**Plan** (`plan/`)

- Plan a sprint
- Order the backlog
- Group work into epics
- Plan and ship a release (sample)
- See the code of an issue

**Ideas** (`ideas/`)

- Put in an idea
- Follow an idea to delivery (status updates, Delivered by)
- Read the week's briefing
- Arrange the ideas list (group, sort, columns, views)
- Give a project its own ideas

**Assistants** (`assistants/`)

- Connect Claude or another assistant (sample)
- What to ask your assistant (the copy lines, `start`, `my_day`, `file_issue`, good questions)
- Tools and prompts (reference, generated from the server's tool list, and the Claude Code plugin)

**Admin** (`admin/`)

- Create a project
- Give people a role in a project
- Change statuses, types and the workflow
- Add custom fields
- Manage people and organisation roles
- Set the organisation's name and time zone
- Connect GitHub and set environments
- Start the Ideas board
- Archive a project
- Who sees what (the roles, side by side)

**Self-host** (`self-host/`)

- Install wilco
- Settings (reference)
- Set up Google sign-in
- Run behind a proxy
- Let Claude reach your wilco from the internet
- Back up and restore
- Upgrade wilco
- The audit log
- Try an import from Jira
- Known limits

53 pages with the home page; 2 are written.

The README then keeps what developers need (Develop, tests, design links) and links to the guide for the rest, so a fact lives in one place.

## 4. How pages are written: the style sheet

Each rule with a sentence from this product, bad then good.

1. **The title is the task, in the reader's words, verb first.**
   Bad: "Release management". Good: "Plan and ship a release".
2. **Say what it is in one or two plain sentences, then who can do it.**
   Bad: "wilco's powerful release planning lets teams seamlessly coordinate delivery." Good: "A release is a set of issues that go out together, such as **1.1**."
3. **Steps are numbered, one action each, the place before the act.**
   Bad: "You can ship the release from either page by using the button." Good: "1. On **Releases**, click **Ship 1.1**."
4. **UI words in bold, exactly as the screen writes them,** case, ellipsis and key included. Never paraphrase a control.
   Bad: "use the add-to-release option". Good: "choose **Add DSP-14 to a release…**".
5. **Say what you see after,** quoting the app's message.
   Bad: "The release will be shipped successfully." Good: "wilco says "Shipped 1.1. 1.2 is the next release now.""
6. **Short sentences, present tense, "you".** No filler and no sales words: never "simply", "just", "easily", "powerful", "seamless", "leverage", "robust", "note that", "it's worth noting", "in order to".
   Bad: "Simply click the button in order to easily revoke access." Good: "**Revoke** stops it at once."
7. **Say the limits plainly, and what to do instead.**
   Bad: "Releases can be managed flexibly." Good: "A release cannot be deleted: rename it, or leave it empty."
8. **Explain the rule once, where the reader meets it, not the implementation.**
   Bad: "Rows with `added = 'cut'` are written at Ship from the fact set." Good: "An issue in no release joins the next release when it is Done."
9. **The product's words, always the same.** Done, not finished or closed; Viewer, not read-only user; next release, not upcoming version. Jira's word goes in `also:` and in the glossary, not in the text.
10. **Examples from the demo data only:** Dispatch, DSP-14, Piotr, Maja W., `wilco.example.com`. Never a real company, person or address.
11. **A screenshot only where it helps find something or check a result.** Every image has alt text that says what is in it, because assistants and screen readers get only that. Numbered marks are explained in a list right under the image.
12. **Keys for both systems the first time on a page:** "⌘K (Ctrl+K on Windows and Linux)", then "⌘K".
13. **Tables for "you see → it means" and "you see → do this".** Troubleshooting is always a table, the symptom first, in the words the person sees.
14. **Only what is built.** No "coming soon", no plans, no history of decisions. A page that would describe something not built is not written.
15. **One paragraph per line in the source,** no hard wrap; at most about 1,200 words a page, or it is split.

## 5. Screenshots

- **Where they come from:** a script, `e2e/guide/shots.mjs` (sample in this branch), against a test stack on a free slot filled by `scripts/demo-seed.mjs`. Never port 3000, never the database `wilco`. The script refuses a URL that is not a loopback test stack.
- **The state:** made by the script through the public API, as the seed does (for the samples: 1.0 shipped, 1.1 planned with a target, 1.2 with an epic's issues, two issues Done). Dates are relative to the day of the run, so "in 6 days" stays true. Proposed: move the release state into the demo seed, so the demo shows releases too.
- **The look:** light theme, 1440 wide, at 2x, reduced motion, fonts loaded, signed in as one seeded person (Piotr, a Member, so pages show what most people see).
- **The crop:** the part the text talks about, found by role and text (`getByRole('heading', …)`), never by pixels, so a layout change moves the crop with it. An overview is at most the sheet without the sidebar (about 1,130 px); every other shot is a card, a dialog or a pane.
- **Marks:** numbered circles drawn into the page before the shot, in the page's own ink (`var(--ink)`, `var(--on-ink)`, `var(--font-sans)`), never orange. Used only on overview shots.
- **Kept current:** a page's shots are taken again whenever its screen changes. Proposed: make the script a Playwright project `guide`, so `scripts/e2e.sh` brings the slot up and tears it down (`WILCO_E2E_SLOT=y pnpm run e2e guide/ --project guide`), and `scripts/affected.mjs` names the guide pages a diff touches.
- **Checked:** a script test, `scripts/guide.test.mjs`: every link and image resolves, every image is used, every page has its front matter, and every bold UI word exists in the web's source.

## 6. How people search

| Way                          | What the person does                                        | Cost                                                                                                     |
| ---------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| A. The repository            | Reads `docs/guide/` on the git host, which renders Markdown and searches it. | None: it comes with the pages.                                                                           |
| B. Ask an assistant (MCP)    | Asks Claude "how do I plan a release in wilco?"            | Two tools, `search_help(query)` and `get_help_page(page)`, for every token, read ones included.           |
| C. In the app                | Types "release" in ⌘K and sees **Help: Plan and ship a release**; opens it on a Help page in the app. | A Help page (a new look: a prototype first) and help rows in the command menu.                          |
| D. A docs website            | Opens a generated site.                                     | A new dependency and a host. Not proposed: A, B and C cover it.                                         |

**Recommendation: A now, B next, C after a prototype.**

- **B, tools rather than resources.** An answer to "how do I…" needs the model to look it up by itself. Tools are called by the model; MCP resources are attached by the app or the person, so Claude would not find a page unless someone attached it. The pages may also be offered as resources (`wilco://help/{page}`) later, at little cost.
- `search_help` answers the five best pages (title, summary, page) by a plain score over the title, the `also:` words, the headings and the text; no index library. `get_help_page` answers the page's Markdown with images replaced by their alt text. The server's instructions gain one line: "For how wilco works, call search_help."
- **The pages come from the running image,** so the help matches the version installed. Today `.dockerignore` leaves out `docs`: it gains `!docs/guide`, the Dockerfile copies `docs/guide` next to the API, and `scripts/e2e.sh`, which hashes the image's inputs without `docs`, gains the same exception so a changed page rebuilds the test image.
- **C** shows the same Markdown with the app's reading styles at `/help/<page>`, images served from the image. The command menu searches the same front matter. Being a new look, it is shown first as a prototype in light and dark, at 1440 and 390.

## 7. Sizes, in clock hours

An estimate, not a measurement: the two samples with their shots, the screenshot script and the slot took about 2 hours of one agent together with the inventory. A page with its shots is put at 30 to 45 minutes, reference pages less.

| Part                                                                                   | Hours |
| -------------------------------------------------------------------------------------- | ----- |
| Shots as a Playwright project; release state in the demo seed                         | 2     |
| `scripts/guide.test.mjs` (links, images, front matter, UI words)                      | 2     |
| The home page                                                                          | 0.5   |
| Start (with the glossary), Issues, Views (19 pages)                                   | 9.5   |
| Plan, Ideas, Assistants (11 pages left)                                                | 6     |
| Admin (10 pages)                                                                       | 5     |
| Self-host (10 pages), and the README cut to what developers need                       | 6     |
| One review of the whole guide against the style sheet, one fix round                  | 3     |
| B: `search_help` and `get_help_page`, the image change, specs and one e2e check       | 4     |
| C: prototype of the Help page and the command menu rows                                | 2     |
| C: built, after approval                                                               | 6     |

The pages: about 32 lane-hours, so one night with three lanes, or about four working days with one lane. B fits one lane in a day. C waits for the prototype's approval.

## 8. Open points

1. **The consent and connections shots use a stand-in client.** The script registers a client named "Claude Code" with a loopback return address, as the e2e flow `connect-authorize` does. A real Claude Code's name and return host were not seen.
2. **The connect screenshots show the local variant.** The test stack runs on `http://localhost`, so the shots show "This wilco runs on this computer", `localhost:3340` in the lines, and claude.ai as "Not with this wilco". A shot of a public install (**Add to Claude**) needs a stack started with `WILCO_PUBLIC=true` and an `https` address. Proposed: a second guide stack with those settings, about 1 hour.
3. **Cut, environments and code suggestions are not shot.** The demo projects have no GitHub connection. The release page's "When the project has environments" part is written from the design and the web's words, not seen in a browser. A fake GitHub (the e2e flows have one in `e2e/github.ts`) could feed the shots later.
4. **Self-host in the guide or in the README.** Proposed: in the guide, with the README linking to it. The README keeps Develop.
5. **English only.** The app is translatable; the guide is written in English. A Polish guide would double the writing and the shots.
6. **The consent page's Name field** draws a thick dark outline in the shot (it has focus when the page opens). The UI rules say writing fields show focus with the caret only. Worth a look; not changed here.
7. **Ideas appear twice in Dispatch's sidebar** after the seed (the project's own Ideas and Workspace › Ideas). That is how per-project Ideas work, but the guide's first screenshot of the sidebar should say why.
