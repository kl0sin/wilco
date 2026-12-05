# The wilco plugins for Claude Code

Two Claude Code plugins connect Claude Code to wilco over MCP. Both add the skill that tells Claude how to work with wilco's tools: find the issue, read the brief, start it, comment and move it. Install one of them.

- **`wilco`** (this folder) signs in with your browser. It asks only for the sign-in address, as wilco's **Connect your assistant** page prints it (it ends in `/mcp/oauth`). Claude Code then opens wilco in your browser, you click Allow, and Claude Code keeps what it gets. There is no token to copy. Its skill is `/wilco:wilco`.
- **`wilco-token`** (`plugins/claude-code-token`) connects with a token, for a wilco where sign-in in the browser is off (a plain `http://` address that is not on your own computer). It asks for the token address (it ends in `/mcp`) and a token, and keeps the token in your system keychain (on a system without one, in Claude Code's own credentials file), never in your settings or your shell history. Its skill is `/wilco-token:wilco`.

One plugin cannot do both: a token header that Claude Code sends stops it from offering the browser sign-in.

## Install it

The wilco repository is the plugins' marketplace (`.claude-plugin/marketplace.json`). In a terminal, from a copy of wilco on your machine (or `<owner>/wilco` for its git repository):

```sh
claude plugin install wilco --marketplace /path/to/wilco --config mcp_url=https://wilco.example.com/mcp/oauth
```

Then in Claude Code run `/mcp`, choose wilco and sign in (or run `claude mcp login plugin:wilco:wilco` in a terminal). Click Allow in the browser.

With a token instead:

```sh
claude plugin install wilco-token --marketplace /path/to/wilco --config mcp_url=https://wilco.example.com/mcp
```

Then run `/plugin configure wilco-token@wilco` in Claude Code: it asks for the token. Do not pass the token with `--config`, which would leave it in your shell history.

For one session without installing anything, start `claude --plugin-dir /path/to/wilco/plugins/claude-code`.

To change the address or the token later, run `/plugin`, open the plugin and configure it. Version 0.1.0 of `wilco` connected with a token; since 0.2.0 that is `wilco-token`, and `wilco` signs in with the browser. After you move from 0.1.0 to the browser sign-in, revoke the old token under **Your connections** on wilco's **Connect your assistant** page: nothing uses it any more.

## Check it

`claude plugin validate plugins/claude-code` and `claude plugin validate plugins/claude-code-token` check the plugins, and `claude plugin validate .` the marketplace. The two copies of `skills/wilco/SKILL.md` are the same file: change both.

How to connect and what an assistant can do: [Connect Claude or another assistant](../../docs/guide/assistants/connect-an-assistant.md) and [Tools and prompts](../../docs/guide/assistants/tools-and-prompts.md).
