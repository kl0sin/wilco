# wilco CLI

`wilco` works on wilco issues from a terminal: list your issues, read one, create, edit, move, start and comment on them. It is a thin client of wilco's MCP server at `/mcp`, signed in with a personal token, so it can do exactly what an assistant with that token can, and nothing the server does not already offer.

How to use it is in the guide: [Use wilco from the terminal](../../docs/guide/assistants/use-wilco-from-the-terminal.md). Why it is built this way is in its design: [docs/superpowers/specs/2026-12-10-wilco-cli-design.md](../../docs/superpowers/specs/2026-12-10-wilco-cli-design.md).

## Run it from the source

Node 24 and the workspace's pnpm:

```sh
pnpm install
pnpm --filter @wilco/cli run build
node packages/cli/dist/main.js help
```

```text
$ wilco login --url https://wilco.example.com < token.txt
Signed in to https://wilco.example.com as Tom R.
$ wilco issues
KEY     STATUS       UPDATED       TITLE
DSP-14  In progress  Today, 19:15  Filter the map by vehicle type
DSP-12  Reopened     Today, 19:15  Signature photo uploads fail on slow connections
$ wilco move DSP-12 "In progress"
Moved DSP-12 from Reopened to In progress.
```

## Commands

| Command                                                                    | What it does                                                                            |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `wilco login [--url ADDRESS]`                                              | Asks for the address and the token (or reads the token from stdin), checks it, keeps it |
| `wilco logout`                                                             | Forgets the token on this computer                                                      |
| `wilco whoami`                                                             | Who the token works as, and what it may do                                              |
| `wilco issues [--project --status --assignee --all --limit]`               | Open issues assigned to you, or as the options say                                      |
| `wilco issue KEY [--history]`                                              | One issue, its description and latest comments; or its history                          |
| `wilco create --project KEY --title TEXT [...]`                            | Creates an issue                                                                        |
| `wilco edit KEY [--title --type --assignee --priority --body --body-file]` | Changes an issue                                                                        |
| `wilco move KEY STATUS [--resolution --note]`                              | Moves an issue by status name                                                           |
| `wilco start KEY`                                                          | Assigns the issue to you and starts it                                                  |
| `wilco comment KEY [TEXT]`                                                 | Comments, from TEXT, `--body-file`, stdin or `$EDITOR`                                  |
| `wilco open KEY`                                                           | Prints the address of an issue or project, and opens it                                 |
| `wilco projects`                                                           | The projects you can see                                                                |
| `wilco board PROJECT [--all]`                                              | The board of the running sprint, or every open issue                                    |
| `wilco for-you`                                                            | What needs you                                                                          |

Every command takes `--json` (wilco's structured answer) and `--help`.

## The token

`wilco login` keeps `{ url, token }` in `$XDG_CONFIG_HOME/wilco/config.json` (`~/.config/wilco/config.json` without it): the file is 0600 in a 0700 folder. `WILCO_TOKEN` is used over the file; `WILCO_URL` alone takes the saved token only for the saved address. `http://` is taken for this computer only, unless `wilco login --insecure` or `WILCO_ALLOW_HTTP=1`. The token is sent only as the `Authorization` header, is never taken as an argument, and is removed from anything the command prints. Control characters in wilco's answers are removed before they reach the terminal, and escaped under `--json`.

## Exit codes

0 done; 1 wilco refused (or anything else failed); 2 the command was not used right; 3 it cannot sign in or reach wilco.

## Checks

- `pnpm --filter @wilco/cli run test`: the unit tests (arguments, output, config, the tool calls).
- `apps/api/test/cli.e2e-spec.ts`: builds the CLI and runs it as a child process against the API on a test database.

## Publishing

Not published yet. `package.json` is ready for npm (`bin`, `files`, `engines`, `publishConfig`) but keeps `"private": true` until the owner decides the name and the channel.
