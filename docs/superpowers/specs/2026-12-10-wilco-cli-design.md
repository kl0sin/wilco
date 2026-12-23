# wilco: the wilco command for the terminal

Status: first version built 2026-12-10; the complete CLI (browser sign-in, several addresses, the keychain, a command for every tool, completion, ready for npm) built the same night on `feat/cli-complete`. The owner agreed to the first version on 2026-12-10 after Tom, a developer, asked for a way to work on wilco from the terminal, like `gh`, and then asked for the complete one ("kompletnego CLI, tak aby każdego zadowolić"). The server is unchanged.

## Why

People who live in a terminal leave it to open wilco in a browser for every small step: see what is theirs, read an issue, move it, say something on it. An assistant already does all of that through `/mcp`; a person at a shell prompt has nothing. The first version was for that everyday work; the complete one reaches every tool an assistant has, and scripts and CI (`--json` fields, `WILCO_TOKEN`, the exit codes).

## Decisions

1. **A thin client of `/mcp`, no new server API.** `/mcp` already takes personal tokens and offers every tool the work needs; the REST API takes sessions only. The CLI calls the tools over the streamable HTTP transport with `@modelcontextprotocol/client` 2.4.0 (already in the repo), so it can do exactly what an assistant with the same token can, under the same checks, history and limits. Nothing in `apps/api` changes.
2. **A package of its own.** `packages/cli`, `@kl0sin/wilco` (the owner's choice, 2026-12-11; `@wilco` on npm is not his), bin `wilco`, TypeScript built to plain Node 24 ESM with `tsc`. One runtime dependency, the MCP client. Arguments are read with `node:util` `parseArgs`; no colour library.
3. **Signing in, the file and the environment.** `wilco login` signs in through the browser (decision 13), or with `--with-token`, which reads a personal token from stdin or asks for it without echo (a piped token with no flag is still taken, as the first version did). Either is checked with `list_projects`. The config is `$XDG_CONFIG_HOME/wilco/config.json` (default `~/.config/wilco/config.json`), mode 0600 in a 0700 folder, written as a new 0600 file renamed over the old one, so an old file open to others is never written into and a link at its place is replaced, not followed; it is removed when no address is left in it. A file that cannot be read is never written over: `wilco login` moves it aside as `config.json.broken` (0600; `-2` and on when that name is taken), keeps the addresses in it that can still be read, signs out of the others and takes their tokens out of the keychain once the new file is written (an address is found in a file that is no JSON by its quoted name before a colon), and says so; a first-version file whose address holds a name and password counts as one that cannot be read. A file that cannot be opened at all (no permission, a folder in its place) is refused with how to fix it, before anything is asked or made in wilco, and nothing changes (minors round 3). `wilco login` takes the address only from `--url` or the prompt, never from `WILCO_URL` (a folder's `.envrc` could set it): with `WILCO_URL` set and no `--url`, it says so and asks on a terminal, and refuses in a script with the `--url` to pass. `WILCO_TOKEN` is used over the file, with `WILCO_URL` or the active address; when both are set the file is not read at all. `WILCO_URL` alone takes a kept token only for that address; any other address needs `WILCO_TOKEN`, so an `.envrc` in a cloned repository cannot send a kept token elsewhere. An `http://` address of another computer is refused, since the token would cross the network in clear, unless `wilco login --insecure` took it (kept with the address) or `WILCO_ALLOW_HTTP=1` is set. An address with a name and password in it is refused. An address without a scheme is `https://`, except `localhost`, `127.0.0.1` and `[::1]`, which are `http://`; a pasted `/mcp` or `/mcp/oauth` is dropped.
4. **The token is never shown.** No `--token` option exists, so it never lands in argv or shell history. It travels only in the `Authorization` header. Every line the command prints, errors included, is scrubbed of every token the run has seen (`src/output.ts`). A token with a character that is not visible ASCII is "not valid" before anything is sent.
5. **Who you are.** No tool answers "who am I". `whoami` and `login` read it from what `/mcp` tells every client first (its instructions: "You work as Tom R., who owns this token", whether the token only reads, which projects it reaches). If an older or other server words it differently, they fall back to saying "Signed in" without the name.
6. **What it prints.** Plain text sized to the terminal: aligned columns two spaces apart, the last column wrapped in whole words under itself, no box drawing. Where the last column would have under 20 columns (an issue list at 40), it goes under its row, two spaces in, and the row's other columns break between them, at the same cells in every row and the header (worked out once from the column widths), so no line runs wider than the terminal. A cell too wide for the room after the two spaces wraps by words, and a line the indent would push past the end starts without it; only a title's word wider than the whole line stays whole two spaces in (minors round 5). Widths are counted in the columns a terminal gives: a wide character (Chinese, Japanese, Korean, an emoji) counts two, and text without spaces breaks between its wide characters. In a pipe or a file nothing wraps. Bold and dim only on a terminal, never with `NO_COLOR` or `TERM=dumb`. Dates as the app writes them (`lastChange`: "Today, 14:35", "Yesterday", "Mon 7 Dec", "16 Nov"; a day as "12 Dec"), in the computer's zone. Descriptions and comments are Markdown shown as plain text (headings, lists, links, mentions as @name, pictures as [picture: name]). No totals or counts. Everything wilco answers is text people wrote, so every control character is removed from what is printed (C0 but line break and tab, DEL, C1; escape sequences lose their introducer and print as plain characters), on stdout and stderr alike; on a terminal only the CLI's own bold and dim stay. `--json` escapes DEL and C1 as well as what JSON escapes.
7. **Rendered from the structured answers, with two exceptions.** The tools' text is written for an assistant (ids, versions, "call again with cursor"), so tables and the issue view are built from `structuredContent`. History and For you reuse the tool's own sentences, which say what happened in the app's words, with their UTC times turned into the app's dates.
8. **Errors.** One plain sentence on stderr, in wilco's own words where it gave them (`structuredContent.error.message`, not the text, which adds steps for an assistant), and an exit code: 1 when wilco refused, 2 for a command used wrongly, 3 when it cannot sign in or reach wilco. A refused HTTP request (a bad token, the Host guard, a rate limit) is caught by a `fetch` wrapper so the answer's own message is shown, not the SDK's. A refused move names the statuses the issue can go to; a move to the status the issue is in is no failure ("DSP-12 is already in In progress."). `create` checks the project key, the priority and the parent and connects before it opens the editor; when sending fails after the editor, what was typed is kept and its file named.
9. **An older wilco.** When a call fails without wilco's own error, the CLI lists the tools: a missing one is "This wilco does not have X yet. Ask whoever runs it to upgrade it."; when no tool that writes is listed, the token only reads, and it says so and how to get one that writes.
10. **Open issues.** `search_issues` takes one status category, so "open" is two searches (to do, in progress), merged newest change first, each paged up to `--limit`.
11. **History names the client** by its User-Agent, `wilco-cli`: "Tom R., over MCP (wilco-cli)".
12. **Distribution: staged on npm, approved by the owner.** `package.json` names the package `@kl0sin/wilco`, the owner's choice of 2026-12-11 (the README, the guide and apps/web's `CLI_PACKAGE` name it too). `engines.node` is `>=24` (nothing needs a later 24.x API), `files` hold `dist`, the README and the licence (a copy of the repository's AGPL-3.0 text, since npm takes it only from the package's folder), with `bin`, `repository` (its `url` is `https://github.com/kl0sin/wilco`, which npm's trusted publishing compares with the workflow's repository), `homepage` and `publishConfig.access`. The runtime imports only `@modelcontextprotocol/client` and Node; `@wilco/contracts` is not imported at run time. `.github/workflows/cli-publish.yml` runs on a release tag (`v*`, as the image and the site) with npm's trusted publishing (2026-12-11): the Trusted Publisher on npmjs.com names the user `kl0sin`, the repository `wilco` and this workflow, with "Allow npm publish" off, so the job, with `id-token: write` and no secret, may only stage. It refuses a tag whose commit is not on `main` (a full checkout, then `git merge-base --is-ancestor "$GITHUB_SHA" origin/main`), installs a pinned npm 11.x (staged publishing needs npm 11.15.0 or later and Node 22.14.0 or later) and only the CLI's own dependencies (`pnpm install --frozen-lockfile --filter ./packages/cli...`) with no dependency cache, since the job holds `id-token: write`, type-checks, tests, builds, and runs `npm stage publish` through `scripts/cli-stage.mjs` unless that version is on npm already; provenance comes with trusted publishing. `scripts/cli-publish.test.mjs` fails if the workflow runs a plain `npm publish`, names an npm token, grants more than `contents: read` and `id-token: write`, pins npm below 11.15.0, or loses the three guards above (2026-12-11). A run for a version already staged and waiting ends green with a notice and a line in the job's summary ("@kl0sin/wilco <version> is already staged and waits for approval …"): npm refuses a second stage of one version and an OIDC token cannot list the staged ones first, so the script reads npm's refusal, a 409 on the stage request (`POST …/-/stage/package/…`) or the registry's words that the version is already staged, and keeps any other failure red with npm's output and code (owner, 2026-12-11; `scripts/cli-stage.test.mjs` runs it against a fake npm). npm 11.19.1 has no handling of its own for that refusal, so the 409 is the expected answer, not one seen from the registry: if the registry answers otherwise the run stays red, as before. A pre-release version would need `--tag` on `npm stage publish`; left for now (owner, 2026-12-11). Nothing is public until the owner approves the staged version with 2FA: npmjs.com → the package → Staged Packages → Approve, or `npm stage approve <id>`.
13. **Sign-in through the browser, as `gh auth login`.** wilco's own OAuth server (design 2026-12-03): the CLI reads `/.well-known/oauth-authorization-server/mcp/oauth`, requires the issuer to be `<address>/mcp/oauth`, every endpoint on the same origin and `S256` among the challenge methods, so a server cannot send the code or the token anywhere else. It registers once by dynamic registration (`client_name` "wilco CLI", `redirect_uris` `http://127.0.0.1/callback`, public client) and keeps the `client_id` with the address, so signing in again from this install replaces its earlier token (the OAuth design's decision 8) and **Connect your assistant** lists it once. A wilco that no longer knows the kept client (a database reset) shows its page that the link is not valid and sends nothing back, so the kept id is dropped from the file before the browser opens and put back on any answer: a sign-in stopped there (Ctrl-C) or timed out registers anew next time, at once rather than after the five minutes (minors round 3). While it waits, the CLI says "If the page says the link is not valid, stop with Ctrl-C and run wilco login again.", as that page's own advice names Claude Code's /mcp (minors round 5). CIMD is not used: it needs a public https document, and a loopback client is what DCR is for. The authorize address carries PKCE S256, a random `state`, the scope `issues:read issues:write` and `resource` = the issuer; the person chooses the scope and the lifetime on the consent page. The redirect is a listener on `127.0.0.1` on a port the system picks (the server ignores a loopback redirect's port); it answers only `GET /callback`; an answer with another `state` (a stale tab, a forged link) gets the mismatch page and the listener keeps waiting for its own; for its own it checks `iss`, shows a page of fixed words (signed in, denied, a mismatch, failed), and closes the moment it has answered, or after 5 minutes ("No answer came from the browser in 5 minutes. Nothing was saved. Run wilco login again."). Discovery, registration and the token exchange follow no redirect (`redirect: 'error'`): a 3xx is refused with "answered with a redirect, which the sign-in does not follow". The browser opens with `open`, `xdg-open` or `rundll32 url.dll,FileProtocolHandler`, never through a shell, and the address is always printed to copy; `--no-browser` only prints it, and `--web` asks for the browser when stdin is not a terminal. An address over `http://` to another computer has no OAuth (404), and the CLI says to use `--with-token`.
14. **The token's lifetime.** OAuth here gives no refresh token, and `expires_in` is the lifetime chosen on the consent page (7 to 365 days). The CLI keeps the day it ends: after it, every command says "Your sign-in to <address> ended on <day>. Run wilco login again." before calling anything, and a 401 on a browser sign-in says "wilco no longer takes your sign-in to <address>: it ended or was revoked. Run wilco login again." A pasted token has no known end and keeps the first version's "This token is not valid" wording.
15. **Several addresses, as gh keeps hosts.** The file is `{ active, hosts: { <address>: { auth, user, scope, clientId, expiresAt, insecure, token | keychain } } }`. The first version's `{ url, token }` is moved into it on the first read and written back. `--url` on any command picks one of the kept addresses for that run; `auth status` lists them all (how each was signed in, what it may do, until when, where the token is); `auth switch ADDRESS` makes another active; `logout [--url]` forgets one, and the next one left becomes active.
16. **The keychain, the file as fallback.** macOS: `/usr/bin/security`, service `wilco-cli`, account = the address. The secret never goes into a child process's argv: the command line `add-generic-password -U -a … -s wilco-cli -w …` is written to `security -i` on stdin, and since `security -i` exits 0 even when a command fails, the CLI reads the item back and compares (exit 44 is "not found"). Linux: `secret-tool store` reads the secret on stdin; it is used when `secret-tool` is on the PATH. Windows has no keychain here: its credential store needs a native module or a PowerShell bridge, and this version has neither, so the token stays in the 0600 file there and the guide says so. When the keychain refuses (no keyring running, a locked one), the token goes to the file and `login` says why. `--insecure-storage` keeps it in the file anywhere, as in gh. Every spawn has no shell, a 15-second limit and its input on stdin.
17. **A command for every tool, grouped as gh groups them.** Two words, group then action (`issue list`, `release ship`); the first version's commands stay as short forms (`issues`, `issue KEY`, `create`, `edit`, `move`, `start`, `comment KEY`, `projects`), and `auth login`/`auth logout` are `login`/`logout`. `src/tools.ts` maps each tool to its command, and the e2e spec checks the map against the server's `tools/list`, so a new tool without a command fails a test. Custom fields are typed from `get_project_schema` (`--field Hours=3`, `--field Areas="North, South"`, `--field Customer=` empties). A file is sent inline in base64 up to 256 KB, and larger through `request_upload` and a `PUT` the CLI sends itself; a download goes to the file's own name and never over a file without `--clobber`. Every link wilco answers for a file must be on the signed-in address, or nothing is sent, and the upload and the download follow no redirect. A download is saved under the file's name cut to its last part with no leading dots, else the id typed cut the same way, else `download`: nothing wilco answers is a path. A large file added `--to description` reads every part of the description (`descriptionCursor` until `descriptionNextCursor` is null) before it appends the link, so nothing past the first 10,000 characters is lost. `issue delete`, `comment delete` and `release ship` ask on a terminal (type the key or name back) and need `--yes` in a script.
18. **`--json` fields without jq.** `--json=key,title`, or `--json key,title` when the next word is not an argument the command still needs, keeps those fields of the first list (by its rows) or record that has every field asked for: `issues` of `issue list`, `issue` of `issue view`, `comments` of `issue view --comments` (which puts them first), `attachments` for fields only files have; a dot reaches inside (`status.name`). A field the answer does not have is a usage error that names the fields it has.
19. **Completion is static.** `wilco completion bash|zsh|fish` prints a script built from the same table as help: the first words, each group's second words and every command's options. zsh loads the bash function through `bashcompinit`; fish gets `complete` lines with what each command does. Project keys and statuses are not completed (they would need a call to wilco at every Tab).

## Commands

Each tool and the command that calls it (`src/tools.ts`):

| Tool | Command |
| --- | --- |
| `list_projects` | `project list` (`projects`); also `login` and `whoami` check the token with it |
| `get_project_schema` | `project view KEY`; also `issue create`/`edit` for `--field` |
| `find_users` | `user find QUERY [--limit]` |
| `search_issues` | `issue list` (`issues`) `[--project --status --assignee --search --type --priority --label --epic --sprint --release --updated-since --resolved-since --resolved-before --all --limit]` |
| `get_board` | `board PROJECT [--all]` |
| `get_issue` | `issue view KEY` (`issue KEY`); also reads the version before `edit`, `move`, `delete` |
| `list_comments` | `issue view KEY [--comments]` |
| `get_issue_history` | `issue history KEY`, `issue view KEY --history` |
| `get_for_you` | `for-you` |
| `get_comment` | `comment view ID` |
| `create_issue` | `issue create` (`create`) `--project --title [--type --assignee --priority --parent --label... --size --sprint --field... --body --body-file]` |
| `update_issue` | `issue edit` (`edit`) `KEY [--title --type --assignee --priority --add-label... --remove-label... --size --field... --body --body-file]` |
| `transition_issue` | `issue move` (`move`) `KEY STATUS [--resolution --note]` |
| `start_issue` | `issue start` (`start`) `KEY` |
| `delete_issue` | `issue delete KEY [--yes]` |
| `add_comment` | `issue comment` (`comment KEY`) `[TEXT] [--body-file] [--as-text]` |
| `edit_comment`, `delete_comment` | `comment edit ID [TEXT] [--as-text]`, `comment delete ID [--yes]` |
| `link_issues`, `unlink_issues` | `issue link KEY RELATION OTHER`, `issue unlink KEY OTHER` |
| `set_parent` | `issue parent EPIC\|none KEY...` |
| `move_issues_to_sprint` | `sprint move SPRINT KEY... [--top --bottom --before --after]` |
| `add_attachment`, `request_upload` | `attachment add KEY FILE [--name --to issue\|comment\|description --comment]` |
| `get_attachment` | `attachment get ID [--output --clobber]`; `get_issue` for `attachment list KEY` |
| `delete_attachment`, `restore_attachment` | `attachment delete ID`, `attachment restore ID REMOVAL` |
| `list_releases`, `get_release` | `release list PROJECT`, `release view PROJECT NAME\|next`, `release suggestions PROJECT [NAME]` |
| `create_release`, `update_release` | `release create PROJECT [--name --target]`, `release edit PROJECT NAME [--name --target]` |
| `set_release` | `release set RELEASE\|none KEY...` |
| `set_release_notes` | `release notes PROJECT NAME [--body --body-file]` (reads them without either) |
| `ship_release` | `release ship PROJECT NAME --unfinished move\|out [--yes]` |
| `answer_release_suggestion` | `release answer KEY move\|keep` |
| `list_ideas` | `idea list [--project --search --health... --owner... --stage... --group --sort]` |
| `post_status_update` | `idea update KEY HEALTH [TEXT]` |
| `search_help`, `get_help_page` | `docs search QUERY [--category]`, `docs view PATH` |

Without a tool: `login`, `logout`, `whoami`, `auth status`, `auth switch`, `open KEY` (prints `<url>/issues/KEY` or `/projects/KEY` and opens it on a terminal), `completion`. Not offered: restoring a deleted issue, which has no tool (an Admin restores it in the app's Settings › Deleted issues); adding it would be a server change.

`--json` on every command prints the structured answer (for `issue list`, `{ issues }` merged; for `board`, every part joined), and `--json=FIELDS` those fields (decision 18). The description of `create` comes from `--body`, `--body-file FILE` (`-` for stdin), or `$VISUAL`/`$EDITOR` when both ends are a terminal; a comment's text from its argument, `--body-file`, piped stdin or the editor. Nothing reads stdin unless asked, so a script never hangs.

Mentions in a comment (role scan fix, 2026-12-20): `issue comment` and `comment edit` turn a bare `@Name` into wilco's form `[@Name](mention:user/<id>)` when the words after the @ start with the whole name, in any case, or are the email address, of exactly one person who can read the issue's project (`find_users` with `project`, once per first word of a name; an older wilco without `project` is asked without it). Code (fenced, indented, spans), an @ inside a word or a link, a lone @ and a mention already written are left as they are. An @ that names no one, or several people of that name, stops the command when a person is at the terminal (both ends a terminal): exit 2, a line for each on stderr and nothing sent; `--as-text` sends those as plain text. Anywhere else (a pipe, `--body-file`, an argument in a script or an assistant's shell) it goes as plain text with one stderr line each ("@types names no one who can read DSP: sent as plain text.") and exit 0, so a commit message with `@types/node`, a decorator or `@here` never stops a script (review B1, 2026-12-20). On a customer's request the command says the comment is an internal note (`hiddenFrom` of the answer).

## A session

Real sessions against the API on a test database filled by `scripts/demo-seed.mjs` (Dispatch, invented people), run as Tom R. in an 80-column terminal (`script`, `NO_COLOR=1`), with `--insecure-storage` so no keychain on the build machine was touched. The local address (`http://localhost:<port>`) and the config path are shown as they would be on a real install. The first, the sign-in through the browser, had its consent given by a script as Tom (the e2e spec's way); output is as printed, but that run's stdin was not a terminal, hence `--web`:

```text
$ wilco login --web --no-browser --insecure-storage --url https://wilco.example.com
Go to this address and allow wilco CLI:
  https://wilco.example.com/connect/authorize?response_type=code&client_id=5Hd6nJyP0OZybyWSIJiMkAQr33qUTdVT&redirect_uri=http%3A%2F%2F127.0.0.1%3A50568%2Fcallback&code_challenge=gIAEjs-s_4aezjRr2YedSLye4rTBoVsv4b2vUAg28YA&code_challenge_method=S256&state=BDXWKR1-3Ftcy1RkRSnh3Q&scope=issues%3Aread+issues%3Awrite&resource=https%3A%2F%2Fwilco.example.com%2Fmcp%2Foauth
Waiting for the browser (Ctrl-C to stop)…
Signed in to https://wilco.example.com as Tom R.
The sign-in lasts until 10 Mar 2027.
The token is kept in /home/tom/.config/wilco/config.json, readable by you only.
```

The rest ran on a second, freshly seeded database, signed in with a personal token:

```text
$ wilco login --with-token --insecure-storage --url https://wilco.example.com < token.txt
Signed in to https://wilco.example.com as Tom R.
The token is kept in /home/tom/.config/wilco/config.json, readable by you only.

$ wilco auth status
https://wilco.example.com (active)
  Signed in as Tom R. with a pasted token.
  The token reads and changes issues.
  It is kept in /home/tom/.config/wilco/config.json.

$ wilco issue list --project DSP --limit 4
KEY     STATUS       UPDATED       TITLE
DSP-14  In progress  Today, 23:04  Filter the map by vehicle type
DSP-12  Reopened     Today, 23:04  Signature photo uploads fail on slow
                                   connections
DSP-29  To do        Today, 23:04  Driver app works offline in tunnels and car
                                   parks
DSP-27  To do        Today, 23:04  Timeline scrolls back to 06:00 after every
                                   save

$ wilco issue view DSP-12
DSP-12  Signature photo uploads fail on slow connections

Type         Bug
Status       Reopened
Assignee     Tom R.
Priority     High
Epic         DSP-29 Driver app works offline in tunnels and car parks
Sprint       Sprint 2
Size         M
Labels       mobile
Customer     Oakline Haulage
Due          12 Dec
Reporter     Tom R.
Updated      Today, 23:04
Can move to  To do, In progress, Code review, Ready for QA, In QA, Done, Closed

Drivers at Oakline's rural drops cannot finish a delivery: the signature photo
upload times out and the stop stays open.

- Retry in the background
- Let the driver close the stop while the photo is queued

$ wilco issue comment DSP-12 "Retry with backoff is on staging."
Commented on DSP-12.

$ wilco issue move DSP-12 "Code review"
Moved DSP-12 from Reopened to Code review.

$ wilco issue edit DSP-12 --add-label offline --priority highest
Updated DSP-12: priority, labels.

$ wilco attachment add DSP-12 trace.csv --to comment --comment "Trace from a slow line."
Added trace.csv to DSP-12 (id 01a261fe-2619-70d1-ac99-e69190b2cc18).

$ wilco issue view DSP-12 --json=key,status.name,labels
{
  "key": "DSP-12",
  "status": {
    "name": "Code review"
  },
  "labels": [
    "mobile",
    "offline"
  ]
}

$ wilco release set 1.1 DSP-27
DSP-27 is planned for 1.1.

$ wilco release view DSP next
1.1, planned, target 16 Dec, 22% done, 55% in progress

KEY     STATUS       TITLE
DSP-5   In progress  Recalculate ETAs when a stop is skipped
DSP-6   Done         Push notification arrives twice when a route is reassigned
DSP-7   In progress  Live driver positions refresh every 15 seconds
DSP-9   Done         Stop list jumps to the top after marking a delivery
DSP-12  Code review  Signature photo uploads fail on slow connections
DSP-13  In progress  Offline queue for proof of delivery in the driver app
DSP-14  In progress  Filter the map by vehicle type
DSP-15  To do        Audit trail for manual ETA overrides
DSP-27  To do        Timeline scrolls back to 06:00 after every save

Notes

Drivers keep working without a signal, and the planner follows skipped stops.

$ wilco docs search "ship a release"
Plan and ship a release  plan/plan-and-ship-a-release
  Name the next release, give it a target date, put issues in it, watch how far
  it has got, and ship it.

Read one: wilco docs view PATH

$ wilco logout
Signed out of https://wilco.example.com.
The token itself works until you revoke it under "Connect your assistant" in wilco.
```

## Checks

- Unit tests (`pnpm --filter ./packages/cli run test`): arguments, groups, short forms and usage errors; `--json` fields; table widths and whole-word wrapping, `NO_COLOR` and a pipe, dates, Markdown as text; the config file (several addresses, the move from the first version's file, modes, the environment over the file, expiry); the keychain through stand-in `security` and `secret-tool` scripts that log their argv (no secret in it); the browser sign-in against a stand-in OAuth server (discovery, a foreign issuer or endpoint, PKCE, the listener's state, `iss`, denial and timeout); every tool's command and the arguments it sends; the large-file upload and the download; completion run through bash itself, and bash and zsh reading the scripts.
- `apps/api/test/cli.e2e-spec.ts` builds the CLI and runs it as a child process against the API on a test database, behind a port of its own that is also the app's base URL (so every address wilco answers points back to it): the browser sign-in driven without a browser (consent through the API as the page sends it), a second sign-in replacing the first, a denied one; a second address (auth status, `--url`, `WILCO_URL`, auth switch, logout `--url`); `--with-token`; every group of commands; `--json` fields; that every tool in `tools/list` has a command; and the first version's checks (no token in any output, an older wilco, a bad token, an address nothing answers).
- Every `wilco` line of the three guide pages, the README and this page was run through the built CLI against a local wilco with the demo seed (2026-12-10), the browser sign-ins aside, which only had their options checked. Those that failed did so for the state the earlier lines left (a closed issue cannot move to a sprint; no suggestion waits for an answer) or as documented (`--yes` in a script).
- Root `pnpm run typecheck|lint|test` and the CI cover the package; `scripts/land.sh` checks it in its quick and units steps.

## Later

- The Windows credential store (needs a native module or a PowerShell bridge).
- Restoring a deleted issue from the terminal (needs a `restore_issue` tool on the server).
- Completion of project keys, statuses and issue keys (a call to wilco at Tab).
- Paging with a cursor beyond `--limit`, and a quiet mode.
- A Connect page tile for the CLI (web work).
- Editing a description in `$EDITOR` with its current text.
