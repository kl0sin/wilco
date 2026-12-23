---
title: See who changed what
summary: Read an issue's history in Activity, with who made each change, when, and how, on the web or through an assistant.
for: Everyone who can read the project.
also: history, audit, changelog, activity, log, who changed, changes, timeline, over MCP
---

# See who changed what

wilco keeps every change to an issue: who made it, when, and how. You read it in the issue's **Activity**, together with the comments.

## Read the history

1. Open the issue.
2. Under **Activity**, choose **Changes** to see only the changes, or **Everything** to see them with the comments.

![Activity of DSP-12 under Changes: Piotr linked this issue, blocked by DSP-13; Piotr moved this to 1.1; Tom R. and Maja W. added files; Maja W. moved this from Done to Reopened, with Maja's note under it. Each line ends with web and the time.](../images/history-changes.png)

The newest change is at the top. Each line says:

- Who: the person's name.
- What: such as "moved this from Done to Reopened", "set Customer to Oakline Haulage" or "changed the description". A note written with a move shows under it.
- How: "web" for a change in the app, "over MCP · Claude Code" for a change an assistant made for that person, "imported" for an issue brought from Jira.
- A move made by a rule shows wilco's mark and says which rule and what made it move, such as "wilco moved this from Code review to Ready for QA by the rule Merged into main · #128 by maja-w", with **Put back**. See [Move issues with their code](../admin/move-issues-with-their-code.md).
- When: the day and time.

Every issue opens on **Everything**; **Comments** or **Changes** holds while you stay on that issue. Older entries load with **Show earlier changes**.

## What is kept

- Every field: status and resolution, assignee, type, priority, size, sprint, release, epic, labels, custom fields, the title.
- That the description changed. The lines show "changed the description", not the old text.
- Moves in the order of the backlog. Several moves by one person within ten minutes show as one line.
- Links added and removed, on both issues.
- Files added and removed.
- That a comment was deleted, and by whom.
- That the issue was deleted and restored.

A comment is not a change: it shows under **Comments** and **Everything**.

## Changes made by an assistant

An assistant works as the person who connected it, so its changes carry that person's name. The line adds "over MCP" and the assistant's name, such as "Piotr moved this from To do to In progress over MCP · Claude Code". See [Connect Claude or another assistant](../assistants/connect-an-assistant.md).

## Who else is looking

While someone else has the same issue open, its page and its preview say so at the end of the line with the issue's key: their faces and "Maja W. is here", or "Maja W. and Piotr are here". From four people on it names the first two and "and others". Click the faces to see everyone under "Looking at this issue now". An idea's page shows the same. You never see yourself, and only people who can read the project are shown. Nothing about it is kept.

## Changes to a project's settings

Changes to statuses, types, the workflow and fields are not in an issue's history. A project's settings list them under **Changes**. See [Change statuses, types and the workflow](../admin/change-statuses-types-and-workflow.md).

## Limits

- History cannot be edited or deleted, by anyone.
- An issue you cannot see is never named in history, even when it was linked.

## With an assistant

An assistant reads the history with `get_issue_history`, 50 entries at a time. Ask, for example: "Who moved DSP-12 back to Reopened, and why?"

## Related

- [Comment and mention people](comment-and-mention-people.md)
- [Undo a change](undo-a-change.md)
- [Delete and restore an issue](delete-and-restore-an-issue.md)
