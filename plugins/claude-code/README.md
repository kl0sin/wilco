# The wilco plugin for Claude Code

A Claude Code plugin named `wilco`. When it is enabled it asks for the MCP address (as wilco's **Connect your assistant** page prints it) and a token, keeps the token in your system keychain (on a system without one, in Claude Code's own credentials file), never in your settings or your shell history, and connects to `/mcp` with it. It adds the skill `/wilco:wilco`, which tells Claude how to work with wilco's tools: find the issue, read the brief, start it, comment and move it.

## Install it

The wilco repository is the plugin's marketplace (`.claude-plugin/marketplace.json`). In Claude Code, from a copy of wilco on your machine or from its git repository:

```text
/plugin install wilco --marketplace /path/to/wilco
/plugin install wilco --marketplace <owner>/wilco
```

Inside a session the marketplace source cannot contain spaces: use a folder path without them.

For one session without installing anything, start `claude --plugin-dir /path/to/wilco/plugins/claude-code`.

To change the address or the token later, run `/plugin`, open wilco and configure it. `claude plugin validate plugins/claude-code` checks the plugin.

How to create a token and what an assistant can do: [Connect Claude or another assistant](../../docs/guide/assistants/connect-an-assistant.md) and [Tools and prompts](../../docs/guide/assistants/tools-and-prompts.md).
