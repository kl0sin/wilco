# Board ideas

Ideas for making the sprint board modern and good to work with from an AI assistant. Collected on 2026-11-19 from four angles and scored by two reviewers (daily use, build cost). Scores are 1–10, daily use first.

The guiding idea: "AI first" here means wilco is the easiest tracker to drive from the assistant a person already runs (Claude Code, Codex and similar) over MCP. It does not mean a chat panel inside the app. Nothing below needs a model on the server.

## Accepted

These are in scope for the first version of the board.

- **Start from the card** (9 / 9). An action on cards in To do and Reopened copies one line for the person's assistant. When the assistant runs it, the issue is assigned to that person, moves to the first in-progress status and the assistant gets the issue brief (title, criteria, linked issues, recent comments) as Markdown. Built from an MCP prompt, one tool and one resource.
- **Pull request state on the card** (9 / 8). One chip from the Git hosting webhook: branch, pull request number, whether checks pass, approved, merged, and how long it has waited for review. Moving the card automatically when a pull request opens or merges is a per-project rule, off by default, and comes later.
- **Since your last visit** (8 / 9). One counted line under the sprint header, a dot on every card that changed, and a key to jump to the next changed card. The "Changed since" filter defaults to the person's last visit. One last-seen timestamp per person and board plus a query on the history.
- **Stuck issues** (8 / 8). A tag only on cards that have sat in their column longer than this team usually takes there. All other cards show nothing. Computed from status changes in the history. Shows nothing until there are about two sprints of history.
- **Blocked issues** (7 / 7). A badge on the blocked card naming the blocker, and "blocks N" on the blocker. Derived from issue links, never set by hand. Ships together with links.
- **Design rule: AI never interrupts** (8 / 8). No chat panel, no automatic summaries, no AI button on every card. Any feature that calls a model is optional, sits behind an explicit action, and is hidden when the install has no model key.

## Later

- **Acceptance criteria as a checklist** (7 / 7). "AC 2/5" on the card. People tick criteria in the UI and assistants tick them over MCP while they work. Start by parsing `- [ ]` lines from the description.
- **Command palette** (7 / 6). Cmd+K, keyboard focus, single-key actions. One action registry shared by the palette, the keys and the MCP tools.
- **Test steps for QA** (6 / 6). A "How to test" note that the person's assistant drafts from its own diff when it finishes, through an MCP prompt.
- **Saved views** (6 / 6). Keep filter state in the URL from day one. Stored and pinned views when people ask.
- **Sprint goal risk line** (5 / 6). A counted line under the goal from a fixed rule over the goal's issues. No forecast model, no generated explanation.
- **Ready check** (5 / 6). The start action returns what is missing (no criteria, open blocker), so the assistant warns the person. No ring on cards, no disabled button.
- **Possible duplicate hint** (5 / 5). A quiet "Similar: …" line when creating an issue, using trigram search. Mostly for the service desk.
- **Open question** (5 / 5). A question addressed to a person, visible on the card until answered. Only worth it if assistants run long jobs that wait on a human.
- **WIP limits** (4 / 5). An optional number per column. Add when a team asks.
- **Release notes draft** (4 / 4). Done issues grouped by type, copied as Markdown. Belongs on the releases view.

## Dropped

- **Issue from a rough sentence, filled in by a model** (3 / 4). Produces padded descriptions and guessed assignees. The person's assistant creates the issue over MCP instead.
- **Live presence on cards** (3 / 4). Viewer avatars are decoration. A brief highlight on a card that just moved comes free with realtime updates and is enough.
- **Plain-language filter box** (3 / 3). Saves three clicks, needs a model key and adds latency.
- **Split an issue with a model** (3 / 3). Rare, and the person's assistant knows the code and does it better over MCP.
- **Suggested field values** (2 / 3). Weeks of work, wrong guesses are costly, and it is a service desk topic.
- **Marking cards as "changed through an assistant", and a filter for it.** Rejected by the owner. The channel is still recorded in the issue history.

## Not on the board, but needed for the above to work

- **Connect your assistant.** A step in the user menu that creates a personal token and copies a ready configuration line for Claude Code or Codex.
- **Token scope and undo.** Read-only and per-project tokens, rate limits on bulk writes, and "revert my last N changes" built on the append-only history.
- **Customer text is untrusted.** Text from the portal and from email reaches assistants through the issue brief. Mark it as untrusted there so it cannot steer tool calls.
- **Team conventions over MCP.** A per-project resource with branch naming and the definition of done, so every person's assistant follows the same rules.
- **Card budget.** At most two chips on a card, the rest on hover. Never colour as the only signal.
- **MCP tool quality.** A few well-described tools, compact output, idempotent writes, errors that say what to do next. Test them against real assistants.

## Open

- Market claims that fed these scores (which AI features people switch off in other trackers) came from one research pass and were not checked against a second source.
