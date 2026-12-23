---
title: Group work into epics
summary: Make an epic, put issues in it from the issue, the backlog or the epic's page, and see how much of it is done.
for: Project Members and Admins. Only Admins change an epic's colour. Viewers see epics and change nothing.
also: epic, parent, parent issue, theme, feature, initiative, swimlane, child issue, epic link, progress
---

# Group work into epics

An epic is a larger piece of work made of several issues, such as **Billing export** in Dispatch. It is an issue of the type **Epic**, with its own page that gathers its issues and shows how far they have got. An issue is in at most one epic, of its own project.

## Make an epic

1. Click **New issue** (or press C).
2. Choose the type **Epic**, write its title, and create it.

Each new epic gets one of five colours in turn: **Indigo**, **Violet**, **Plum**, **Olive** or **Moss**. Its tag, the epic glyph and its name in its colour, shows on board cards, backlog rows and the issue list wherever an issue in it appears.

A project made from the simple template has no Epic type. A project Admin can add an issue type at the epic level in Settings. See [Change statuses, types and the workflow](../admin/change-statuses-types-and-workflow.md).

## Put an issue in an epic

From the issue: in **Details**, click the **Parent** row and pick the epic. **No epic** takes the issue out.

![The Parent row of DSP-32 opened: Find an epic, Only epics of Dispatch can be parents, No epic, and the four epics of Dispatch with their tags.](../images/epics-parent-row.png)

From anywhere else:

- **New issue**: choose the epic in **Parent** before you create the issue.
- **Backlog**, **Grouped by epic**: drag the row into the epic's group, or use the row's **⋯** › **Into an epic**. See [Order the backlog](order-the-backlog.md).
- The epic's page: type in **Add an issue: a new title, or find one by key or words** (below).
- ⌘K (Ctrl+K on Windows and Linux) on an issue: **Parent…**.

wilco says "DSP-32 is now in Billing export." or "DSP-32 has no epic now." with **Undo**. The issue keeps its sprint and its place in the order.

## The epic's page

Open the epic like any issue, for example by clicking the arrow on its group in the backlog, or its key.

![The page of the epic Billing export: To do, 12% done, Copy branch name, the description, and Issues in this epic with Sprint 3, next and its seven issues, then Show what is done.](../images/epics-epic-page.png)

- Under the title, the bar and "12% done" show how much of the epic is done. The rest of the bar is what is in progress. Percentages are rounded down, so 100% means every issue is done. With no issues it says "No issues yet".
- **Issues in this epic** lists the open issues by sprint, such as **Sprint 3, next**, then **Backlog, not planned yet**; in a project with sprints off, under **Not done yet**. **Show what is done** adds the Done issues.
- The last line adds issues. Type a key or a few words and pick an issue to bring it into the epic: "DSP-36 is now in this epic." Or type a new title and press Enter to create an issue in the epic: "DSP-39 created in this epic."
- In **Details**, the **Colour** row shows the epic's colour. A project Admin can change it there, or with ⌘K › **Colour…**.

An epic can be planned in a sprint or a release like any issue. Its issues are planned on their own.

When the team merges an epic's issues into one shared branch, the epic's **Code** card leads to a page that shows what of the epic is already in `main`. See [Follow an epic's branch](follow-an-epics-branch.md).

## Follow epics on the board and in lists

- The board, the backlog and the issue list filter by **Epic**, including **No epic**. See [Filter the issue list](../views/filter-the-issue-list.md).
- On the board, clicking a card's epic tag shows only that epic's cards.
- In the backlog, **Grouped by epic** shows each epic's share as a bar beside its name.

## Limits

- Two levels only: only an epic can be a parent, and an epic has no parent.
- An epic and its issues are in the same project.
- wilco shows shares, never counts or sums of sizes per epic.
- The board has no rows per epic ("swimlanes"). Filter by epic instead.

## With an assistant

An assistant connected with **Read and change issues** can do this for you. Ask, for example:

- "Put DSP-34 and DSP-36 in the epic Billing export."
- "What is still open in Dispatch's epic DSP-29?"

The tools are `set_parent` (an epic's key, or `null` to take issues out), `create_issue` with a parent, and `search_issues` with `parent` (an epic's key, or `none`).

## Related

- [Order the backlog](order-the-backlog.md)
- [Plan a sprint](plan-a-sprint.md)
- [Change an issue's details](../issues/change-an-issues-details.md)
- [Follow an idea to delivery](../ideas/follow-an-idea-to-delivery.md)
