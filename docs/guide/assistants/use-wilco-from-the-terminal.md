---
title: Use wilco from the terminal
summary: The wilco command lists, reads, creates, edits, moves and comments on issues from a terminal, signed in with a token.
for: Developers and anyone who works in a terminal. Changes need a token with Read and change issues.
also: CLI, command line, terminal, shell, console, gh, token, script, JSON, wilco login, wilco issues
---

# Use wilco from the terminal

The `wilco` command does everyday issue work from a terminal: see your issues, read one, create one, comment, move it and change it. It works as you, through the same tools an assistant uses, so it never does more than you can in the app. Every change shows in the issue's history as "over MCP · wilco-cli".

## Get it

This first version runs from a copy of wilco's source, with Node 24:

```sh
pnpm install
pnpm --filter @wilco/cli run build
node packages/cli/dist/main.js help
```

To type `wilco` instead, add an alias to your shell, for example `alias wilco="node ~/src/wilco/packages/cli/dist/main.js"`.

## Sign in

1. In wilco, open **Connect your assistant** and create a token under **Connect with a token instead**. Choose **Read and change issues** to change issues, or **Read issues** to only read. See [Use a token](connect-an-assistant.md#use-a-token).
2. Copy the token. wilco shows it only once.
3. Run `wilco login`. It asks for your wilco's address and then the token. The token does not show while you paste it.

```sh
$ wilco login
wilco's address: https://wilco.example.com
Token (create one under "Connect your assistant" in wilco):
Signed in to https://wilco.example.com as Tom R.
```

`wilco whoami` says who you work as and what the token may do. `wilco logout` forgets the token on this computer. The token itself works until you revoke it on the **Connect your assistant** page, where it is listed with your other connections.

The token is kept in `~/.config/wilco/config.json`, a file only you can read. In a script or CI, set `WILCO_URL` and `WILCO_TOKEN` instead: they are used over the file. The saved token goes only to the address you signed in to.

An `http://` address works for wilco on your own computer only, since the token would cross the network unencrypted. On a network you trust, sign in with `wilco login --insecure`.

## Your issues

`wilco issues` lists the open issues assigned to you, the most recently changed first.

| To see                         | Type                                            |
| ------------------------------ | ----------------------------------------------- |
| One project                    | `wilco issues --project DSP`                    |
| One status                     | `wilco issues --status "In progress"`           |
| Someone else's, or nobody's    | `wilco issues --assignee "Maja W."`, `--assignee none` |
| Everyone's                     | `wilco issues --assignee anyone`                |
| Done ones too, of anyone       | `wilco issues --all`                            |
| More than 25                   | `wilco issues --limit 100`                      |

`wilco for-you` says what needs you, as **For you** in the app does. `wilco board DSP` shows the board of the running sprint; `--all` shows every open issue.

## Read an issue

`wilco issue DSP-12` shows its fields, where it can move, its description as plain text and its three latest comments. `wilco issue DSP-12 --history` shows what changed on it. `wilco open DSP-12` opens it in your browser.

## Change issues

| To                                 | Type                                                                 |
| ---------------------------------- | -------------------------------------------------------------------- |
| Create an issue                    | `wilco create --project DSP --title "Map tiles stay blank"`          |
| Take an issue and start it         | `wilco start DSP-12`                                                 |
| Move it                            | `wilco move DSP-12 "Code review"`                                    |
| Close it with a resolution         | `wilco move DSP-12 Closed --resolution Duplicate`                    |
| Comment                            | `wilco comment DSP-12 "Fixed on staging."`                           |
| Change fields                      | `wilco edit DSP-12 --priority high --assignee Piotr`                 |

`create` also takes `--type`, `--assignee`, `--priority` and `--parent` (an epic's key). The description comes from `--body "…"`, from a file with `--body-file notes.md`, or from stdin with `--body-file -`. Without one, in a terminal, your editor opens (`$EDITOR`). `edit` takes `--title`, `--type`, `--assignee`, `--priority`, `--body` and `--body-file`; `--assignee none` unassigns.

`comment` takes the text as its argument, from a file with `--body-file`, from stdin when you pipe it in, or from your editor.

`start` assigns the issue to you and moves it to the first in-progress status. When a move is not allowed, `wilco` says where the issue can go.

## For scripts

Every command takes `--json` and prints wilco's answer as JSON instead of text. When the output goes to a file or another command, nothing is wrapped or coloured. `wilco` exits with:

- 0 when it worked,
- 1 when wilco refused, such as a move the workflow does not allow,
- 2 when the command was not used right,
- 3 when it cannot sign in or reach wilco.

## If it does not work

| You see                                          | Do this                                                                                  |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| "You are not signed in"                          | Run `wilco login`.                                                                       |
| "This token is not valid"                        | The token was revoked or has expired. Create a new one and run `wilco login` again.      |
| "This token only reads"                          | Create a token with **Read and change issues** and run `wilco login` again.              |
| "This wilco does not have … yet"                 | Your wilco is older than the command. Ask whoever runs it to upgrade it.                 |
| "Cannot reach wilco"                             | Check the address. A wilco on your own computer is `http://localhost:3000`.              |

## Related

- [Connect Claude or another assistant](connect-an-assistant.md)
- [Tools and prompts](tools-and-prompts.md): the tools the command uses.
