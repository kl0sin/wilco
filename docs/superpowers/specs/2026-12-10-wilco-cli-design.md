# wilco: the wilco command for the terminal

Status: first version, built 2026-12-10. The owner agreed to it on 2026-12-10 after Tom, a developer, asked for a way to work on wilco from the terminal, like `gh`. Small enough that the build follows this page directly; there is no plan file.

## Why

People who live in a terminal leave it to open wilco in a browser for every small step: see what is theirs, read an issue, move it, say something on it. An assistant already does all of that through `/mcp`; a person at a shell prompt has nothing. The first version is for that everyday work. Scripting and CI come later, but `--json` and the exit codes are their seed.

## Decisions

1. **A thin client of `/mcp`, no new server API.** `/mcp` already takes personal tokens and offers every tool the work needs; the REST API takes sessions only. The CLI calls the tools over the streamable HTTP transport with `@modelcontextprotocol/client` 2.4.0 (already in the repo), so it can do exactly what an assistant with the same token can, under the same checks, history and limits. Nothing in `apps/api` changes.
2. **A package of its own.** `packages/cli`, `@wilco/cli`, bin `wilco`, TypeScript built to plain Node 24 ESM with `tsc`. One runtime dependency, the MCP client. Arguments are read with `node:util` `parseArgs`; no colour library.
3. **Signing in.** `wilco login [--url]` asks for the address and the token (the token is typed without echo on a terminal, or read from stdin when piped), checks it with `list_projects`, and keeps `{ url, token }` in `$XDG_CONFIG_HOME/wilco/config.json` (default `~/.config/wilco/config.json`), mode 0600 in a 0700 folder; it is written as a new 0600 file renamed over the old one, so an old file open to others is never written into and a link at its place is replaced, not followed. `WILCO_TOKEN` is used over the file, with `WILCO_URL` or the saved address. `WILCO_URL` alone takes the saved token only when it is the saved address; any other address needs `WILCO_TOKEN`, so an `.envrc` in a cloned repository cannot send the saved token elsewhere. An `http://` address of another computer is refused, since the token would cross the network in clear, unless `wilco login --insecure` took it (kept in the file) or `WILCO_ALLOW_HTTP=1` is set. An address with a name and password in it is refused. `wilco logout` removes the file and says the token works until it is revoked on the Connect page. An address without a scheme is `https://`, except `localhost`, `127.0.0.1` and `[::1]`, which are `http://`; a pasted `/mcp` or `/mcp/oauth` is dropped.
4. **The token is never shown.** No `--token` option exists, so it never lands in argv or shell history. It travels only in the `Authorization` header. Every line the command prints, errors included, is scrubbed of every token the run has seen (`src/output.ts`). A token with a character that is not visible ASCII is "not valid" before anything is sent.
5. **Who you are.** No tool answers "who am I". `whoami` and `login` read it from what `/mcp` tells every client first (its instructions: "You work as Tom R., who owns this token", whether the token only reads, which projects it reaches). If an older or other server words it differently, they fall back to saying "Signed in" without the name.
6. **What it prints.** Plain text sized to the terminal: aligned columns two spaces apart, the last column wrapped in whole words under itself, no box drawing. In a pipe or a file nothing wraps. Bold and dim only on a terminal, never with `NO_COLOR` or `TERM=dumb`. Dates as the app writes them (`lastChange`: "Today, 14:35", "Yesterday", "Mon 7 Dec", "16 Nov"; a day as "12 Dec"), in the computer's zone. Descriptions and comments are Markdown shown as plain text (headings, lists, links, mentions as @name, pictures as [picture: name]). No totals or counts. Everything wilco answers is text people wrote, so every control character is removed from what is printed (C0 but line break and tab, DEL, C1; escape sequences lose their introducer and print as plain characters), on stdout and stderr alike; on a terminal only the CLI's own bold and dim stay. `--json` escapes DEL and C1 as well as what JSON escapes.
7. **Rendered from the structured answers, with two exceptions.** The tools' text is written for an assistant (ids, versions, "call again with cursor"), so tables and the issue view are built from `structuredContent`. History and For you reuse the tool's own sentences, which say what happened in the app's words, with their UTC times turned into the app's dates.
8. **Errors.** One plain sentence on stderr, in wilco's own words where it gave them (`structuredContent.error.message`, not the text, which adds steps for an assistant), and an exit code: 1 when wilco refused, 2 for a command used wrongly, 3 when it cannot sign in or reach wilco. A refused HTTP request (a bad token, the Host guard, a rate limit) is caught by a `fetch` wrapper so the answer's own message is shown, not the SDK's. A refused move names the statuses the issue can go to; a move to the status the issue is in is no failure ("DSP-12 is already in In progress."). `create` checks the project key, the priority and the parent and connects before it opens the editor; when sending fails after the editor, what was typed is kept and its file named.
9. **An older wilco.** When a call fails without wilco's own error, the CLI lists the tools: a missing one is "This wilco does not have X yet. Ask whoever runs it to upgrade it."; when no tool that writes is listed, the token only reads, and it says so and how to get one that writes.
10. **Open issues.** `search_issues` takes one status category, so "open" is two searches (to do, in progress), merged newest change first, each paged up to `--limit`.
11. **History names the client** by its User-Agent, `wilco-cli`: "Tom R., over MCP (wilco-cli)".
12. **Distribution in this version:** from the source, `pnpm --filter @wilco/cli run build` and `node packages/cli/dist/main.js`. `package.json` is ready for npm (`bin`, `files`, `engines`, `repository`, `publishConfig.access`) but keeps `"private": true` as a guard until the owner chooses the name and the channel. The name was not checked against npm.

## Commands

| Command | Tools |
| --- | --- |
| `login [--url]`, `whoami`, `logout` | `list_projects`; the server's instructions |
| `issues [--project --status --assignee me\|name\|none\|anyone --all --limit]` | `search_issues` |
| `issue KEY [--history]` | `get_issue`, `list_comments`; `get_issue_history` |
| `create --project --title [--type --assignee --priority --parent --body --body-file]` | `create_issue` |
| `edit KEY [--title --type --assignee --priority --body --body-file]` | `get_issue`, `update_issue` |
| `move KEY STATUS [--resolution --note]` | `get_issue`, `transition_issue` |
| `start KEY` | `start_issue` |
| `comment KEY [TEXT] [--body-file]` | `add_comment` |
| `open KEY` | none: prints `<url>/issues/KEY` (or `/projects/KEY`) and opens it on a terminal |
| `projects`, `board PROJECT [--all]`, `for-you` | `list_projects`, `get_board`, `get_for_you` |

`--json` on every command prints the structured answer (for `issues`, `{ issues }` merged; for `board`, every part joined). The description of `create` comes from `--body`, `--body-file FILE` (`-` for stdin), or `$VISUAL`/`$EDITOR` when both ends are a terminal; a comment's text from its argument, `--body-file`, piped stdin or the editor. Nothing reads stdin unless asked, so a script never hangs.

## A session

A real session against a local wilco with the demo seed (Dispatch, invented people), run as Tom R. in an 80-column terminal; the address and the config path are shown as they would be on a real install.

```text
$ wilco login --url https://wilco.example.com < token.txt
Signed in to https://wilco.example.com as Tom R.
The token is kept in /home/tom/.config/wilco/config.json, readable by you only.

$ wilco whoami
Tom R. on https://wilco.example.com
This token reads and changes issues.
It reaches every project Tom R. can see, now and later.

$ wilco issues --project DSP
KEY     STATUS       UPDATED       TITLE
DSP-14  In progress  Today, 19:18  Filter the map by vehicle type
DSP-12  Reopened     Today, 19:18  Signature photo uploads fail on slow
                                   connections
DSP-29  To do        Today, 19:18  Driver app works offline in tunnels and car
                                   parks
DSP-27  To do        Today, 19:18  Timeline scrolls back to 06:00 after every
                                   save

$ wilco issue DSP-12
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
Updated      Today, 19:18
Can move to  To do, In progress, Code review, Ready for QA, In QA, Done, Closed

Drivers at Oakline's rural drops cannot finish a delivery: the signature photo
upload times out and the stop stays open.

- Retry in the background
- Let the driver close the stop while the photo is queued

$ wilco comment DSP-12 "Reproduced on a throttled 3G profile: the upload gives up after 30 s."
Commented on DSP-12.

$ wilco move DSP-12 "In progress"
Moved DSP-12 from Reopened to In progress.

$ wilco move DSP-12 Shipped
DSP-12 cannot move to "Shipped". It can move to: To do, Reopened, Code review, Ready for QA, In QA, Done, Closed.
(exit 1)

$ wilco edit DSP-12 --priority highest --assignee Piotr
Updated DSP-12: assignee, priority.

$ wilco create --project DSP --title "Retry signature uploads in the background" --type Task --priority high --parent DSP-29 --body "Queue the photo and let the driver close the stop."
Created DSP-42: Retry signature uploads in the background
https://wilco.example.com/issues/DSP-42

$ wilco start DSP-42
Started DSP-42: In progress, assigned to Tom R.

$ wilco board DSP
Sprint 2, 10 Dec to 23 Dec

STATUS        KEY     ASSIGNEE  TITLE
To do         DSP-15  Anna K.   Audit trail for manual ETA overrides
              DSP-16  Anna K.   Morning summary of late deliveries for depot
                                managers
Reopened
In progress   DSP-5   Jan S.    Recalculate ETAs when a stop is skipped
              DSP-7   Jan S.    Live driver positions refresh every 15 seconds
              DSP-12  Piotr     Signature photo uploads fail on slow connections
              DSP-13  Olek B.   Offline queue for proof of delivery in the
                                driver app
              DSP-14  Tom R.    Filter the map by vehicle type
Code review   DSP-10  Piotr     Webhook for route changes
Ready for QA  DSP-8   Maja W.   Reassign a route from the driver’s card
In QA

Done          DSP-6   Tom R.    Push notification arrives twice when a route is
                                reassigned
              DSP-9   Olek B.   Stop list jumps to the top after marking a
                                delivery
              DSP-11  Maja W.   Highlight late stops in amber on the timeline
Closed        DSP-17  Jan S.    Route distance counts the return leg twice

$ wilco issue DSP-12
DSP-12  Signature photo uploads fail on slow connections

Type         Bug
Status       In progress
Assignee     Piotr
Priority     Highest
Epic         DSP-29 Driver app works offline in tunnels and car parks
Sprint       Sprint 2
Size         M
Labels       mobile
Customer     Oakline Haulage
Due          12 Dec
Reporter     Tom R.
Updated      Today, 19:18
Can move to  To do, Reopened, Code review, Ready for QA, In QA, Done, Closed

Drivers at Oakline's rural drops cannot finish a delivery: the signature photo
upload times out and the stop stays open.

- Retry in the background
- Let the driver close the stop while the photo is queued

Latest comments

Tom R., Today, 19:18
  Reproduced on a throttled 3G profile: the upload gives up after 30 s.

$ wilco issue DSP-12 --history
Today, 19:18  Tom R., over MCP (wilco-cli): reassigned this from Tom R. to Piotr
Today, 19:18  Tom R., over MCP (wilco-cli): changed the priority from high to
              highest
Today, 19:18  Tom R., over MCP (wilco-cli): moved this from Reopened to In
              progress
Today, 19:18  Piotr, web: moved this to 1.1
Today, 19:18  Tom R., web: added signature-trace.zip
Today, 19:18  Maja W., web: added rotation-riverside.mp4
Today, 19:18  Maja W., web: moved this from Done to Reopened, note "Still fails
              on a weak signal at the depot gate."
Today, 19:18  Piotr, web: moved this from Code review to Done
Today, 19:18  Tom R., web: moved this from In progress to Code review
Today, 19:18  Tom R., web: moved this from To do to In progress
Today, 19:18  Piotr, web: moved this to Sprint 2
Today, 19:18  Piotr, web: moved this in the order, after DSP-11
Today, 19:18  Piotr, web: set the epic to DSP-29
Today, 19:18  Tom R., web: changed a field
Today, 19:18  Tom R., web: changed a field
Today, 19:18  Tom R., web: created this issue

$ wilco projects
KEY   NAME
DSP   Dispatch
DSPI  Dispatch's ideas
IDEA  Ideas
DPF   Depot floor

$ wilco open DSP-42
https://wilco.example.com/issues/DSP-42

$ wilco issue DSP-42 --json | head -8
{
  "issue": {
    "key": "DSP-42",
    "projectKey": "DSP",
    "projectKind": "delivery",
    "title": "Retry signature uploads in the background",
    "description": "Queue the photo and let the driver close the stop.",
    "type": {

$ WILCO_TOKEN=wl_not_a_real_token wilco issues
This token is not valid. Create a new one in wilco under "Connect your assistant": https://wilco.example.com/connect.
(exit 3)

$ wilco logout
Signed out: /home/tom/.config/wilco/config.json is removed.
The token itself works until you revoke it under "Connect your assistant" in wilco.
```

## Checks

- Unit tests (`pnpm --filter @wilco/cli run test`): arguments and usage errors, table widths and whole-word wrapping, `NO_COLOR` and a pipe, dates, Markdown as text, the config file (modes, the environment over the file, a missing or broken file), and the tool calls (wilco's own words, an older wilco, a token that only reads, a failed connection).
- `apps/api/test/cli.e2e-spec.ts` builds the CLI and runs it as a child process against the API on the test database: login with the token from stdin, whoami, create, issues, issue, comment (argument and stdin), move and a refused move, edit, start, board, history, for-you, `--json`, a read token over the environment, a bad token (exit 3, no token in any output), an address nothing answers, an older wilco (a stand-in server without `start_issue`), logout. `scripts/affected.mjs` runs it for any change under `packages/cli`.
- Root `pnpm run typecheck|lint|test` and the CI cover the package; `scripts/land.sh` checks it in its quick and units steps.

## Later

- Sign in through the browser (OAuth device sign-in on `/mcp/oauth`) instead of a pasted token.
- Scripting and CI: `--jq`-style fields, a quiet mode, paging with a cursor, `--text` search, more filters.
- Publishing on npm under the chosen name, and a Connect page tile for the CLI (web work, not in this version).
- Shell completion for commands, project keys and statuses.
- Editing a description in `$EDITOR` with its current text.
