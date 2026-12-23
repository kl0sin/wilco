# wilco CLI

`wilco` does your wilco work from a terminal, as `gh` does for GitHub: issues, comments, files, links and epics, sprints, releases, ideas, projects and people. It is a thin client of wilco's MCP server at `/mcp`, so it can do exactly what an assistant signed in as you can, and nothing the server does not already offer.

How to use it is in the guide: [Install wilco in the terminal and sign in](https://github.com/kl0sin/wilco/blob/main/docs/guide/assistants/use-wilco-from-the-terminal.md), [Everyday commands](https://github.com/kl0sin/wilco/blob/main/docs/guide/assistants/terminal-everyday-commands.md) and [Scripts and CI](https://github.com/kl0sin/wilco/blob/main/docs/guide/assistants/terminal-scripts-and-ci.md). Why it is built this way is in its design: [docs/superpowers/specs/2026-12-10-wilco-cli-design.md](https://github.com/kl0sin/wilco/blob/main/docs/superpowers/specs/2026-12-10-wilco-cli-design.md).

## Install

Node 24 or later.

```sh
npm install --global @kl0sin/wilco
```

The name is not final: `package.json` is the one place it is set, and it is not published yet. From the source, with the workspace's pnpm:

```sh
pnpm install
pnpm --filter ./packages/cli run build
node packages/cli/dist/main.js help
```

```text
$ wilco login --url https://wilco.example.com
Opening wilco in your browser. If it does not open, go to this address and allow wilco CLI:
  https://wilco.example.com/connect/authorize?response_type=code&client_id=…
Waiting for the browser (Ctrl-C to stop)…
If the page says the link is not valid, stop with Ctrl-C and run wilco login again.
Signed in to https://wilco.example.com as Tom R.
The sign-in lasts until 10 Mar 2027.
The token is kept in the macOS keychain.
$ wilco issue list --project DSP
KEY     STATUS       UPDATED       TITLE
DSP-14  In progress  Today, 23:04  Filter the map by vehicle type
DSP-12  Reopened     Today, 23:04  Signature photo uploads fail on slow
                                   connections
$ wilco issue move DSP-12 "Code review"
Moved DSP-12 from Reopened to Code review.
```

## Commands

`wilco help` lists them; `wilco GROUP --help` and `wilco GROUP COMMAND --help` say what each takes.

| Group                             | Commands                                                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Sign in                           | `login [--with-token --no-browser --insecure-storage]`, `logout [--url]`, `whoami`, `auth status`, `auth switch URL` |
| `issue`                           | `list`, `view`, `create`, `edit`, `move`, `start`, `comment`, `history`, `link`, `unlink`, `parent`, `delete`        |
| `comment`, `attachment`           | `view`, `edit`, `delete`; `list`, `add`, `get`, `delete`, `restore`                                                  |
| `sprint`, `release`               | `move`; `list`, `view`, `create`, `edit`, `set`, `notes`, `ship`, `suggestions`, `answer`                            |
| `idea`, `project`, `user`, `docs` | `list`, `update`; `list`, `view`; `find`; `search`, `view`                                                           |
| Alone                             | `board`, `for-you`, `open`, `completion bash\|zsh\|fish`                                                             |

The first version's commands stay as short forms: `wilco issues`, `wilco issue KEY`, `create`, `edit`, `move`, `start`, `comment KEY`, `projects`. Every command takes `--json` (wilco's structured answer; `--json=key,status.name` keeps those fields), `--url` (one of the addresses you are signed in to) and `--help`.

## Comments and mentions

- `issue comment` and `comment edit` turn `@Name` into a mention when the words after the @ are the whole name (`@Tom R.`, `@piotr`) or the email address of exactly one person who can read the project (`find_users` with the project). Code, an email address, a link and a mention already written are left alone. In a reply the customer sees, `comment edit` leaves every @ as words: a reply mentions nobody, as in the app.
- An @ that names no one, or several people, stops the command when a person is at the terminal (both ends a terminal): it says which on stderr, exits 2 and sends nothing, and `--as-text` sends such an @ as plain text. Anywhere else (a pipe, `--body-file`, an argument in a script) it goes as plain text, with one line on stderr for each, and the command exits 0. For one of several people with the same name, write `[@Name](mention:user/ID)` with the id `wilco user find` prints.
- On a customer's request a comment is an internal note: the customer does not see it, and the command says so ("Added an internal note on DSP-47. Lena P. (the customer) does not see it."). `--json` has it as `hiddenFrom`. Replies to a customer are written in the app.

## Signing in and the token

- `wilco login` signs in through the browser: wilco's OAuth server (discovery, dynamic registration as "wilco CLI", PKCE S256) answers on a one-time listener at `http://127.0.0.1:<port>/callback`. There is no refresh token; when the sign-in ends, the command says "Run wilco login again."
- `wilco login --with-token` reads a personal token from stdin, or asks for it without echo.
- The config (`$XDG_CONFIG_HOME/wilco/config.json`, 0600 in a 0700 folder) keeps one entry per address and the active one; the first version's single entry is moved over on first read. A file that cannot be read is never written over: `wilco login` keeps it as `config.json.broken`, keeps the addresses in it that can still be read, and says which to sign in to again. A file that cannot be opened (no permission, a folder in its place) is refused with how to fix it, and left as it is.
- The token goes to the macOS keychain (`/usr/bin/security`, service `wilco-cli`, account = the address) or the Linux Secret Service (`secret-tool`), and is never in a child process's arguments. Windows has no keychain here: the token stays in the file. `--insecure-storage` keeps it in the file anywhere.
- `WILCO_URL` and `WILCO_TOKEN` are used over the file by every command but `wilco login`, which takes the address only from `--url` or the prompt. `WILCO_URL` alone takes the kept token only for that address. `http://` is taken for this computer only, unless `wilco login --insecure` or `WILCO_ALLOW_HTTP=1`.
- The token is sent only as the `Authorization` header, never taken as an argument, and removed from anything the command prints. Control characters in wilco's answers are removed before they reach the terminal, and escaped under `--json`.

## Exit codes

0 done; 1 wilco refused (or anything else failed); 2 the command was not used right; 3 it cannot sign in or reach wilco.

## Checks

- `pnpm --filter ./packages/cli run test`: the unit tests (arguments, output, config and keychain, the browser sign-in against a fake OAuth server, every tool's command, completion).
- `apps/api/test/cli.e2e-spec.ts`: builds the CLI and runs it as a child process against the API on a test database, the browser sign-in included; it also checks that every tool the server lists has a command (`src/tools.ts`).

## Publishing

`.github/workflows/cli-publish.yml` stages `@kl0sin/wilco` on npm on a release tag, through npm's trusted publishing (OIDC from GitHub Actions, no token or secret, provenance included); a version already on npm is skipped. The Trusted Publisher on npmjs.com allows staging only, so nothing reaches people until the owner approves it: after the tag's workflow passes, open npmjs.com → the package → **Staged Packages** → Approve (with 2FA), or run `npm stage list @kl0sin/wilco` and `npm stage approve <id>`.

If the workflow runs again for a version that is already staged and waiting, it ends green with a note that the version waits for approval; nothing is staged twice or published.
