---
title: Scripts and CI with the wilco command
summary: Sign in from the environment, read wilco's answers as JSON with only the fields you want, and act on the exit code.
for: Developers who script wilco or run it in CI.
also: CLI, script, CI, JSON, jq, --json, WILCO_TOKEN, WILCO_URL, exit code, automation, pipeline, GitHub Actions
---

# Scripts and CI with the wilco command

The `wilco` command works the same in a script as at a prompt. It never asks a question there: a command that would ask first, such as `issue delete`, needs `--yes`. First [install wilco](use-wilco-from-the-terminal.md).

## Sign in from the environment

In CI, set two variables instead of running `wilco login`:

- `WILCO_URL`: your wilco's address.
- `WILCO_TOKEN`: a token created on **Connect your assistant**. Keep it in your CI's secrets.

```sh
export WILCO_URL=https://wilco.example.com
export WILCO_TOKEN="$WILCO_CI_TOKEN"
wilco issue move DSP-12 "Ready for QA" --note "Deployed to staging."
```

They are used over what `wilco login` keeps. `wilco login` itself never takes `WILCO_URL`: give it `--url`. `WILCO_URL` alone uses the token kept for that address only, so a folder's `.envrc` cannot send your token to another address.

Create a token for CI with only what it needs: **Read issues** when it only reads.

## JSON

Every command takes `--json` and prints wilco's answer as JSON instead of text. Give it field names to keep only those, of each item in a list. A field inside another takes a dot:

```text
$ wilco issue list --project DSP --limit 2 --json key,status.name
[
  {
    "key": "DSP-12",
    "status": {
      "name": "Code review"
    }
  },
  {
    "key": "DSP-14",
    "status": {
      "name": "In progress"
    }
  }
]
```

`--json=key,title` works too. A field the answer does not have is an error that lists the fields it has, so `--json=nope` is a quick way to see them.

When the output goes to a file or another command, nothing is wrapped or coloured, and `NO_COLOR` turns off bold on a terminal too.

## Text from a file or stdin

A description or a comment can come from a file with `--body-file notes.md`, or from stdin with `--body-file -`. `wilco issue comment DSP-12` also reads stdin when you pipe text into it:

```sh
git log -1 --format=%B | wilco issue comment DSP-12
```

An `@` followed by a person's whole name or email address becomes a mention. In a script, an @ that names no one in the project, such as `@types/node` in a commit message, goes as plain text: `wilco` says so on stderr and the command still succeeds.

Only these read stdin, and only when it is not a terminal: `--body-file -`, `wilco login` (the token), and `wilco issue comment KEY` or `wilco comment edit ID` without their text. No other command does, so a script never waits for input.

## Exit codes

| Code | Means                                                     |
| ---- | --------------------------------------------------------- |
| 0    | It worked.                                                |
| 1    | wilco refused, such as a move the workflow does not allow. |
| 2    | The command was not used right.                           |
| 3    | It cannot sign in or reach wilco, or the connection broke after a change was sent: look before you retry. |

Messages go to stderr, the answer to stdout.

## Related

- [Install wilco in the terminal and sign in](use-wilco-from-the-terminal.md)
- [Everyday commands in the terminal](terminal-everyday-commands.md)
- [Use a token](connect-an-assistant.md#use-a-token)
