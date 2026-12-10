# MCP smoke test: Claude Code and Codex

## Why

Spec section 10 says each release is smoke-tested against Claude Code and Codex, and that which protocol revision each client speaks is checked here, not assumed. CI never depends on either client: the end-to-end tests drive `/mcp` with the SDK's own client in both eras. This checklist is run by hand before a release, on a machine where the person owns the compose stack, and its results go into the table at the end.

## Setup

1. From a clean checkout, `docker compose up` and wait until the app answers on `http://localhost:3000`.
2. Sign in as Anna K. (`anna@example.com`) with the development sign-in. Create the project Fleet (FLT) from the Software team template, and in it the issue FLT-1 "Smoke target".
3. Open **Connect your assistant** in the sidebar (the dark button under the search on a fresh stack) and, under **Connect with a token instead**, create two tokens: "smoke write" (Read and change issues, All projects I can see, In 7 days) and "smoke read" (Read issues, Only these: Fleet, In 7 days). Copy each secret from its panel before pressing Done; it is not shown again.
4. Put both in the shell that runs the checks: `export WILCO_TOKEN=…` (the write token) and `export WILCO_READ_TOKEN=…` (the read token). Never paste a secret into a file that is committed.
5. Work in a throwaway directory outside any repository, so a client's project scope or `.mcp.json` touches nothing real. Name the servers `wilco-smoke` and remove them at the end.

## The script

Run `WILCO_MCP_URL=http://localhost:3000/mcp WILCO_SMOKE_PROJECT=FLT pnpm --filter @wilco/api run smoke:mcp` from the checkout. It must exit 0 and print, for the legacy and the modern era, the protocol it negotiated (`2025-11-25` and `2026-07-28` expected), the tools it was given (every tool in "The tools" below, in any order), `list_projects`, `get_project_schema FLT` with its statuses, `create_issue` and `transition_issue`. Record both revisions in the results table. Then run it once with `WILCO_TOKEN=$WILCO_READ_TOKEN` and `WILCO_SMOKE_PROJECT` unset: only the tools that read, exit 0. With `WILCO_SMOKE_PROJECT=FLT` and the read token the create step fails and the script says so and exits 1. The script reads the address and the token from the environment only and prints neither.

## The tools

What `/mcp` offers, by token. `scripts/mcp-smoke.test.mjs` fails when this list and the tools in `apps/api/src/mcp/` differ, so a new tool is added here in the same change.

### Read (every token)

- `list_projects`: List projects.
- `get_project_schema`: Get a project's schema.
- `find_users`: Find people.
- `search_issues`: Search issues.
- `get_board`: Get a project's board.
- `get_issue`: Get an issue.
- `get_issue_history`: Get an issue's history.
- `get_attachment`: Get a file.
- `get_for_you`: What needs you.
- `list_comments`: List an issue's comments.
- `get_comment`: Get a comment.
- `list_ideas`: List ideas.
- `list_releases`: List a project's releases.
- `get_release`: Get a release.
- `search_help`: Search wilco's help.
- `get_help_page`: Read a page of wilco's help.

### Change (tokens with "Read and change issues")

- `create_issue`: Create an issue (custom fields included).
- `update_issue`: Update an issue (custom fields included).
- `transition_issue`: Move an issue.
- `start_issue`: Start work on an issue.
- `move_issues_to_sprint`: Move issues to a sprint or in the backlog.
- `set_parent`: Put issues in an epic.
- `delete_issue`: Delete an issue (a project's Admins only; people restore it in Settings › Deleted issues).
- `add_comment`: Comment on an issue.
- `edit_comment`: Edit a comment.
- `delete_comment`: Delete a comment.
- `post_status_update`: Post a status update on an idea.
- `link_issues`: Link two issues.
- `unlink_issues`: Unlink two issues.
- `request_upload`: Get a link to upload a file.
- `add_attachment`: Add a file to an issue.
- `delete_attachment`: Delete a file.
- `restore_attachment`: Bring back a deleted file.
- `create_release`: Plan a release.
- `update_release`: Rename or re-target a release.
- `set_release`: Put issues in a release.
- `set_release_notes`: Write a release's notes.
- `ship_release`: Ship or cut the next release.
- `answer_release_suggestion`: Answer the code's suggestion.

## Claude Code

1. Record `claude --version`.
2. On the connect page, copy the Claude Code line of a new panel, or build it from the screen's text with your own token, and change the server name to `wilco-smoke`: `claude mcp add --transport http --scope user wilco-smoke http://localhost:3000/mcp --header "Authorization: Bearer $WILCO_TOKEN"`.
3. `claude mcp list` shows `wilco-smoke` connected.
4. `claude -p "Using the wilco-smoke tools: list projects, get the FLT schema, create an issue in FLT titled 'Smoke from Claude Code', move it to In progress, then show its history." --allowedTools "mcp__wilco-smoke"`. The issue exists, and its activity on the issue page shows Anna K. "over MCP" with Claude Code's client name: record the name.
5. Ask it to update FLT-1 with a version older than the current one: the answer is a readable conflict that says which version to apply the change to.
6. Re-add the server with `$WILCO_READ_TOKEN`: only the tools that read are listed, a create is impossible or refused, and a search outside FLT returns nothing.
7. Revoke "smoke read" on the connect page. The next call fails, and the client shows the 401 message that names the connect page: record how.
8. `claude mcp remove wilco-smoke`.

## Codex

1. Record `codex --version`.
2. Copy the `config.toml` block from the connect page's Codex tab, rename the table to `[mcp_servers.wilco-smoke]` and put it in the throwaway directory's `.codex/config.toml` (a trusted project) or in `~/.codex/config.toml` (removed afterwards). `export WILCO_TOKEN=…` in the shell that starts Codex.
3. `codex mcp list` shows `wilco-smoke`.
4. `codex exec "Using the wilco-smoke tools: list projects, create an issue in FLT titled 'Smoke from Codex', move it to In progress."`. Note the approval setting the MCP tool calls needed in non-interactive mode.
5. The same history, read-only and revoke checks as for Claude Code, with Codex's client name recorded.
6. Check whether `codex mcp add wilco-smoke --url http://localhost:3000/mcp --bearer-token-env-var WILCO_TOKEN` works on this release. If it does, record it: the connect page may then print it (plan decision 40).

## Both clients

1. The API log's `mcp request` lines give each client's era and protocol version: compare them with what the clients report.
2. Whether either client asked for `/.well-known/oauth-protected-resource` after a 401 (wilco's JSON 404 in the log).
3. A loop of reads past 300 a minute gets 429, and how each client shows it. When the smoke script itself runs into a 429, its modern era prints "Version negotiation failed: the server did not offer pinned protocol version 2026-07-28 …": that is the rate limit, not a protocol problem; the legacy era prints the 429 itself.
4. `audit_log` holds `token_created` and `token_revoked` for both tokens.

## Cleanup

Revoke "smoke write" on the connect page, remove both client entries, and stop the stack with `docker compose down`.

## Results

One row per release and client. Steps: script, connect, create, move, history and client name, conflict, read-only, revoke, 429, OAuth probe.

| Date | wilco commit | Client and version | Revision seen (era, version) | Script | Connect | Create | Move | History and client name | Conflict | Read-only | Revoke | 429 | OAuth probe | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| | | Claude Code | | | | | | | | | | | | not run yet |
| | | Codex | | | | | | | | | | | | not run yet |
