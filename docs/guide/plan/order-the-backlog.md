---
title: Order the backlog
summary: Put the backlog in the order the work should be done, by dragging, with the keyboard or with Move to, grouped by epic or as one list.
for: Project Members and Admins. Viewers see the backlog and change nothing.
also: backlog, rank, ranking, prioritise, reorder, order, grooming, refinement, drag and drop, move to top
---

# Order the backlog

Every project has one order of its issues, set by hand. The backlog, the sprints and the board's columns all show that one order. Priority says how important an issue is; the order says what is worked on next. Changing one never changes the other.

Open **Backlog** in the project's sidebar. The issues that are in no sprint are on the left, the sprints on the right. In a project with sprints off, the backlog is one list of every open issue across the page: see [Create a project](../admin/create-a-project.md#sprints-on-or-off).

![The Backlog of Dispatch, Grouped by epic: the filters, the Depot handover group with its share done, its rows, and the Sprints pane beside it.](../images/backlog-grouped.png)

1. **Grouped by epic** or **One list**: two ways to see the same order.
2. An epic's group: click the chevron to fold it. The bar shows how much of the epic is done.
3. A row's **⋯** button opens **Move to**. It shows when you point at the row or reach it with Tab.

## Grouped by epic, or one list

- **Grouped by epic** (the first choice) shows each epic's issues under its name, in the epics' order, and **No epic** last. Inside each group the issues keep the project's order. The top of the page is not always what is next.
- **One list** shows the whole order from top to bottom: the first issue is worked on next. Epics are rows of it too, drawn quietly; where an epic sits sets where its group sits in **Grouped by epic**.

Your choice and the groups you fold are kept in this browser. Back from an issue you opened brings you to the same place in the backlog, on that issue. A project without an Epic type shows one list only.

The backlog follows other people's changes as they happen: rows they add or move slide into place, and rows they remove fade out, without a reload.

## Move an issue

Any of these, on screens 900 px wide and wider:

- **Drag** a row to its new place. A line shows where it will land.
- Drag it into another epic's group, onto an epic's name, or into **No epic**. The issue joins that epic. Dropped on the name, it keeps its place in the order.
- Drag it onto a sprint on the right. See [Plan a sprint](plan-a-sprint.md).

On any screen, with the keyboard:

- **Alt+↑** and **Alt+↓** (Option+↑ and Option+↓ on a Mac) move the focused row up or down inside its group. At the edge of a group it stays: use **Move to** to send it to another epic.
- The row's **⋯** button (**Move DSP-35** for a screen reader) opens **Move to**:

![The Move to menu: Find a sprint or an epic, Move up, Move down, To the top, then Into a sprint with Sprint 2 and Sprint 3, and Into an epic with the project's epics and No epic.](../images/backlog-move-to.png)

- **Move up**, **Move down** and **To the top** move it inside its group. In **One list** and in a sprint, **To the bottom** is there too.
- **Into a sprint** puts it at the bottom of that sprint.
- **Into an epic** puts it in that epic and keeps its place in the order. **No epic** takes it out of its epic.
- Type in **Find a sprint or an epic** to find one by name.

After every move, wilco says what it did at the bottom of the screen, such as "DSP-35 joined Billing export, at its place in your order.", with **Undo**.

To change the order of the epics, drag an epic's name above or below another, or focus its name and press **Alt+↑** or **Alt+↓**. In **One list**, move the epic's row.

## Find issues in the backlog

The filters above the list narrow what it shows: **Filter by title or key**, **Epic**, **Type**, **Assignee**, **Priority** and **Label**. Moves work the same while a filter is on. See [Filter the issue list](../views/filter-the-issue-list.md) and [Save a view](../views/save-a-view.md).

**Skip to sprints** takes the keyboard straight to the sprints. **New issue** (or C) adds an issue at the end of the backlog.

## Limits

- Dragging needs a screen at least 900 px wide. On a phone, use **Move to**.
- A group shows its first issues, then **Show more**.
- The active sprint's issues are on the board, not in the backlog: its card shows **Open board**.

## With an assistant

An assistant connected with **Read and change issues** can order the backlog. Ask, for example:

- "Put DSP-34 at the top of Dispatch's backlog."
- "Move DSP-36 right after DSP-27."

The tool is `move_issues_to_sprint`: with `backlog` and a place (`top`, `bottom`, before or after an issue) it reorders. `set_parent` puts issues in an epic.

## Related

- [Plan a sprint](plan-a-sprint.md)
- [Group work into epics](group-work-into-epics.md)
- [Undo a change](../issues/undo-a-change.md)
- [Work on the board](../views/work-on-the-board.md)
