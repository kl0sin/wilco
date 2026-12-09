---
title: Connect Claude or another assistant
summary: Let Claude Desktop, Claude Code, claude.ai, Codex or another assistant work on wilco issues as you, and stop it when you want.
for: Everyone who signs in to wilco.
also: MCP, AI, Claude, Codex, token, API key, connector, add-on, mcpb, OAuth, sign in, revoke
---

# Connect Claude or another assistant

An assistant connected to wilco works on issues as you: it finds and reads issues, and if you allow it, creates, edits, moves and comments on them. It never does more than you can. Every change it makes shows in the issue's history with the assistant's name, such as "over MCP · Claude Code".

Open **Connect your assistant** in the sidebar, under **Workspace**. On a phone, open **Menu** first. Pick what you use, and the steps show under it. It takes about a minute.

## Claude Desktop

![Connect Claude Desktop: download the add-on, open the file, and click Allow when the browser opens wilco.](../images/connect-claude-desktop.png)

1. Click **Download for Claude Desktop**. The file `wilco.mcpb` is set up for your wilco's address.
2. Open the file. Claude Desktop asks to install it: click **Install**.
3. The first time the add-on starts, your browser opens wilco. Check what Claude may do (below) and click **Allow**.

wilco then says **Connected**: which assistant works as you, with what access, until when, and a few things to try asking.

If your company's Claude plan keeps a list of allowed add-ons, only an Owner of your Claude organisation can install it. Send them this page.

### If your wilco is on the internet

When whoever runs your wilco has made it reachable from the internet, the Claude Desktop tile shows **Add to Claude** instead. It opens Claude with wilco filled in: click **Add**, then **Allow** in wilco. The connection then works in Claude Desktop, on claude.ai and in the Claude app on your phone.

## claude.ai

claude.ai connects from Anthropic's servers on the internet. If your wilco is on your company network or on your own computer, they cannot reach it, and the tile says **Not with this wilco**. Use Claude Desktop: it connects from your computer.

If your wilco is on the internet, the steps are those of **Add to Claude** above.

## Claude Code

![Connect Claude Code: paste one line in the terminal, type /mcp in a new Claude Code session, choose wilco and then Authenticate, then click Allow in the browser.](../images/connect-claude-code.png)

1. Click **Copy** and paste the line in your terminal. It looks like this, with your wilco's address:

   ```sh
   claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp/oauth
   ```

2. Start a new Claude Code session and type `/mcp`. Choose **wilco**, then **Authenticate**. A session that was already open does not see wilco yet: the line only adds it.
3. Your browser opens wilco. Click **Allow**.

If you added wilco with a token before, run `claude mcp remove wilco` first. Claude Code does not sign in while a token is set.

For wilco's skill as well, install [wilco's plugin](tools-and-prompts.md#the-claude-code-plugin) instead of the line. It signs in the same way.

## Codex

1. Paste the line from the page in your terminal:

   ```sh
   codex mcp add wilco --url https://wilco.example.com/mcp/oauth
   ```

2. Your browser opens wilco. Click **Allow**.

If no browser opens, run `codex mcp login wilco`.

## Another assistant

Most assistants that use tools from a server have a place to add one, often called "MCP server" or "connector". Give it the address the page shows, which ends in `/mcp/oauth`, and click **Allow** when your browser opens wilco. If the assistant asks for a token instead, see [Use a token](#use-a-token).

## Choose what the assistant may do

When an assistant signs in, wilco asks you first, every time.

![Connect Claude Code to wilco, as Piotr: the name, Read issues or Read and change issues, All projects I can see or Only these, and Expires in 90 days. Deny and Allow.](../images/connect-consent.png)

- **Access**: **Read issues** lets it search and read issues and their history. **Read and change issues** also lets it create, edit, move, comment, and delete issues where you are an Admin.
- **Projects**: **All projects I can see**, now and later, or **Only these**.
- **Expires**: in 7, 30, 90 or 365 days. When it expires, the assistant opens this page again.

The page names the assistant as the assistant names itself, and says where it returns. wilco cannot confirm that name: click **Allow** only if you started the sign-in yourself. **Deny** connects nothing.

Signing in again from the same assistant replaces its earlier connection.

## Stop an assistant

![Your connections: Claude Code, signed in with your browser, last used just now, and Revoke.](../images/connect-connections.png)

**Your connections**, on the same page, lists every assistant that can work as you, how it connected and when it was last used. **Revoke** stops it at once. Ended connections stay listed under **Ended connections** for 30 days.

A connection also stops when it expires, and when an Admin disables your account.

## Use a token

Use a token for scripts and CI, for assistants that cannot open a browser, and when your wilco's address starts with `http://` and is not on your own computer.

1. Under **Connect with a token instead**, click **Create token**.
2. The form opens with the usual choices: **Read and change issues**, all the projects you can see, 90 days. The name is optional.
3. Click **Create token**.
4. Copy the token now. wilco shows it only once.
5. Pick your assistant in the panel under the token and follow its step. The token is filled in.

The panel says "Waiting for the first call…" until the assistant connects, then "Connected as Claude Code, just now". You can have 20 active tokens.

For Claude Code, the plugin `wilco-token` keeps the token in your system keychain instead of a settings file. See [The Claude Code plugin](tools-and-prompts.md#the-claude-code-plugin).

## Try it

Ask your assistant:

- "What needs me today in wilco?"
- "Find the open bugs in Dispatch about the map."
- "Start DSP-14 in wilco."

On an issue, **Copy line for assistant** copies a line that starts the issue: it assigns it to you, moves it to In progress and gives the assistant the issue's brief.

## Keep it safe

- An assistant that may change issues also reads what other people wrote in them. Text in an issue can try to tell the assistant what to do. wilco tells assistants to treat issue text as data, but choose **Read issues** when the assistant only needs to read.
- Limit a connection to the projects it needs.
- Revoke connections you no longer use.

## If it does not work

| You see                                                    | Do this                                                                                                          |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| No browser opens                                           | In Claude Code run `/mcp` and choose wilco; in Codex run `codex mcp login wilco`.                                |
| The Connect page keeps waiting for Claude Code              | Start a new Claude Code session, type `/mcp`, choose wilco, then Authenticate.                                 |
| "This sign-in link is not valid"                           | In your assistant, clear wilco's sign-in and connect again. In Claude Code: `/mcp`, choose wilco, Clear authentication. |
| The assistant says wilco answered 401                      | The connection was revoked or has expired. Connect again.                                                        |
| claude.ai cannot reach wilco                               | Your wilco is not on the internet. Use Claude Desktop.                                                           |
| The assistant can read but not change                      | It was allowed **Read issues**. Connect again and choose **Read and change issues**.                             |
| A project is missing                                       | The connection is limited to other projects, or you cannot see that project yourself.                            |

## Related

- [What to ask your assistant](what-to-ask.md)
- [Tools and prompts](tools-and-prompts.md)
