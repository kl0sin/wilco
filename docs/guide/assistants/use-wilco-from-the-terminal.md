---
title: Install wilco in the terminal and sign in
summary: Install the wilco command, sign in through the browser or with a token, keep several wilco addresses, and turn on completion.
for: Developers and anyone who works in a terminal.
also: CLI, command line, terminal, shell, console, gh, install, npm, wilco login, sign in, keychain, completion, auth status, auth switch
---

# Install wilco in the terminal and sign in

The `wilco` command does your wilco work from a terminal, as `gh` does for GitHub: your issues, comments, files, sprints, releases and ideas. It works as you, through the same tools an assistant uses, so it never does more than you can in the app. Every change shows in the issue's history as "over MCP · wilco-cli".

What you can type is in [Everyday commands in the terminal](terminal-everyday-commands.md). Scripts and CI are in [Scripts and CI with the wilco command](terminal-scripts-and-ci.md).

## Install

You need Node 24 or later. The command is `wilco`; its package is `@kl0sin/wilco`.

```sh
npm install --global @kl0sin/wilco
wilco help
```

Or run it from a copy of wilco's source:

```sh
pnpm install
pnpm --filter ./packages/cli run build
node packages/cli/dist/main.js help
```

## Sign in through the browser

1. Run `wilco login --url https://wilco.example.com` with your wilco's address. Without `--url` it asks for it. It never takes the address from `WILCO_URL`.
2. Your browser opens on wilco's page that asks you to allow **wilco CLI**. If it does not open, copy the address the command prints into a browser yourself.
3. Choose what the command may do and for how long, then press **Allow**.

```text
$ wilco login --url https://wilco.example.com
Opening wilco in your browser. If it does not open, go to this address and allow wilco CLI:
  https://wilco.example.com/connect/authorize?response_type=code&client_id=…
Waiting for the browser (Ctrl-C to stop)…
If the page says the link is not valid, stop with Ctrl-C and run wilco login again.
Signed in to https://wilco.example.com as Tom R.
The sign-in lasts until 10 Mar 2027.
The token is kept in the macOS keychain.
```

The sign-in lasts as long as you chose, up to a year. It is not renewed by itself: when it ends, any command says "Run wilco login again", and you do. Signing in again replaces the command's earlier sign-in, so **Connect your assistant** lists it once.

`wilco login --no-browser` only prints the address. The answer comes back to the computer that runs `wilco` at `127.0.0.1`, so the browser must run on that computer. On a server over SSH, sign in with a token instead. If nobody answers in 5 minutes, the command stops and saves nothing.

## Sign in with a token

1. In wilco, open **Connect your assistant** and create a token under **Connect with a token instead**. Choose **Read and change issues** to change issues, or **Read issues** to only read. See [Use a token](connect-an-assistant.md#use-a-token).
2. Run `wilco login --with-token` and paste the token. It does not show while you paste it. A token can also come from a file: `wilco login --url https://wilco.example.com --with-token < token.txt`.

A token works until the day you chose, or until you revoke it on **Connect your assistant**.

## Where the token is kept

| Computer | Where                                                                        |
| -------- | ---------------------------------------------------------------------------- |
| macOS    | The login keychain, under "wilco-cli"                                        |
| Linux    | The system keyring (GNOME Keyring, KWallet) when `secret-tool` is installed  |
| Windows  | The file below: the command does not use the Windows credential store yet    |

Without a keychain, or with `wilco login --insecure-storage`, the token is kept in `~/.config/wilco/config.json`, a file only you can read. `wilco login` says where it kept it.

## Several wilco addresses

Sign in to each one with `wilco login --url ADDRESS`. The last one you signed in to gets the commands.

| To                                   | Type                                                 |
| ------------------------------------ | ---------------------------------------------------- |
| See where you are signed in, and how | `wilco auth status`                                  |
| Send commands to another address     | `wilco auth switch https://wilco.other.example`      |
| Run one command on another address   | `wilco issue list --url https://wilco.other.example` |
| Sign out of one address              | `wilco logout --url https://wilco.other.example`     |
| See who you work as                  | `wilco whoami`                                       |

`wilco logout` forgets the token on this computer. A token you pasted works until you revoke it on **Connect your assistant**.

An `http://` address works for wilco on your own computer only, since the token would cross the network unencrypted. On a network you trust, sign in with `wilco login --insecure`.

## Completion

Tab completes commands and their options once your shell loads the script:

| Shell | Do                                                                         |
| ----- | -------------------------------------------------------------------------- |
| bash  | Add `eval "$(wilco completion bash)"` to `~/.bashrc`                       |
| zsh   | Add `eval "$(wilco completion zsh)"` to `~/.zshrc`                         |
| fish  | Run `wilco completion fish > ~/.config/fish/completions/wilco.fish` once  |

## If it does not work

| You see                                                     | Do this                                                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| "You are not signed in"                                     | Run `wilco login`.                                                                       |
| "Your sign-in to … ended" or "no longer takes your sign-in" | Run `wilco login` again.                                                                 |
| "This token is not valid"                                   | The token was revoked or has ended. Create a new one and run `wilco login --with-token`. |
| "This token only reads"                                     | Sign in again and choose **Read and change issues**.                                     |
| "does not offer sign-in through the browser"                | Your wilco is older, or reached over `http://`. Use `wilco login --with-token`.          |
| "This wilco does not have … yet"                            | Your wilco is older than the command. Ask whoever runs it to upgrade it.                 |
| "Cannot reach wilco"                                        | Check the address. A wilco on your own computer is `http://localhost:3000`.              |
| "cannot be read. Run wilco login again."                    | Run `wilco login`. It keeps the file as `config.json.broken` and names any address to sign in to again. |
| "cannot be opened for lack of permission"                  | Run the `chmod 600` it names, then try again.                                            |
| "broke before it answered. The change may have been made"   | Look at the issue in wilco before you run the command again.                             |

## Related

- [Everyday commands in the terminal](terminal-everyday-commands.md)
- [Scripts and CI with the wilco command](terminal-scripts-and-ci.md)
- [Connect Claude or another assistant](connect-an-assistant.md)
