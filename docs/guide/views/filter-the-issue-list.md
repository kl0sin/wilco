---
title: Filter the issue list
summary: Narrow a project's issues by words, status, type, assignee, priority, label, epic or sprint, and share the result as a link.
for: Everyone who can open the project, Viewers included.
also: filter, search, query, JQL, find issues, my issues, assigned to me, bugs, quick filter, clear filters
---

# Filter the issue list

**Issues** lists every issue of a project. The filters above it narrow the list. The same filters are on the **Backlog** and the **Board**.

Open **Issues** in the project's sidebar. The list follows other people's changes as they happen: rows they add or change slide into place, and rows that no longer match fade out, without a reload.

![Dispatch's Issues filtered by Type: Bug. The line under the filters says "Showing issues matching your filters." with Save as a view and Clear filters; the bugs are listed below.](../images/filter-bar.png)

## Filter by words

Type in **Filter by title or key**. The list keeps the issues whose title holds your words, or whose key starts with them, such as `DSP-1`.

## Filter by a field

1. Click a filter: **Status**, **Type**, **Assignee**, **Priority**, **Label**, **Epic** or **Sprint**. **Epic** is there only in a project with an Epic type, and **Sprint** only in a project with sprints on.
2. Tick one or more values. A long menu has a search field at its top, such as **Find a label**.
3. Click outside the menu, or press Escape, to close it.

![The Label filter opened: Find a label, and the labels api, billing, drivers, map, mobile, notifications, performance and routing, each with a check box.](../images/filter-menu.png)

The filter then shows what it holds, such as **Type: Bug**.

- Values in one filter are any of them: **Type** Bug and Task shows bugs and tasks.
- Two filters are both: **Type** Bug with **Label** mobile shows only bugs labelled mobile.

Some values say more than a name:

| Filter       | Value          | Shows                                              |
| ------------ | -------------- | -------------------------------------------------- |
| **Assignee** | **Me**         | Issues assigned to you. **Me** is also beside the filter, as one click. |
| **Assignee** | **Unassigned** | Issues nobody is assigned to. **Unassigned** then shows beside the filter, as a person you pick shows with their name. |
| **Epic**     | **No epic**    | Issues that are in no epic.                        |
| **Sprint**   | **Backlog**    | Issues in no open sprint.                          |
| **Sprint**   | **Sprint 2**   | Issues in that sprint. Sprint takes one value.     |

## What the list says

The line under the filters says what you see, such as "Showing issues assigned to you." or "Showing issues labelled mobile.". With nothing to show, it says "Nothing matches these filters."

To start again, click **Clear filters**. To take away one filter, click the × beside it, or untick its values.

## Share a filtered list

The filters are part of the page's address. Copy the address from your browser and send it: whoever opens it sees the same list, if they can open the project. Back in your browser goes back to the filters you had before.

When you open an issue from a filtered list, the **Issues** link above its title keeps the list's filters. Back from the issue brings you to the same place in the list, on the issue you opened, or on the next one if your change took it out of the list.

To keep a filtered list in the sidebar for everyone in the project, save it as a view. See [Save a view](save-a-view.md).

## On the Backlog and the Board

- The **Backlog** has the same filters without **Status** and **Sprint**. They narrow the backlog and every planned sprint at once. See [Order the backlog](../plan/order-the-backlog.md).
- The **Board** has them without **Status** and **Sprint**, and adds **Changed since my last visit**. See [Work on the board](work-on-the-board.md).

## Limits

- The words filter looks at titles and keys, not descriptions or comments. ⌘K (Ctrl+K on Windows and Linux) searches titles across every project. See [Find anything with ⌘K](../start/find-anything.md).
- A filter that names something that no longer exists, such as a removed label, shows it as "(not found)". Untick it to take it away. A sprint that has ended shows as "Sprint 1 · ended".
- A person who is disabled but still has issues in the project stays in **Assignee**, such as "Ewa N. (disabled)", so you can still find their issues.
- The list shows no total of matching issues.

## With an assistant

An assistant connected to wilco can search the same way: "Find the open bugs in Dispatch about the map." The tool is `search_issues`. Its words also look in descriptions and comments. See [What to ask your assistant](../assistants/what-to-ask.md).

## Related

- [Save a view](save-a-view.md)
- [Work on the board](work-on-the-board.md)
- [Preview an issue without leaving the list](../issues/preview-an-issue.md)
