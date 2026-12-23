---
title: Plan a sprint
summary: Plan the next sprint with its length and goal, put issues in it, change its dates, and end it early when you need to.
for: Project Members and Admins. Viewers see the sprints and change nothing.
also: sprint, iteration, scrum, sprint planning, start sprint, complete sprint, close sprint, end sprint, sprint goal, capacity
---

# Plan a sprint

A sprint is a stretch of one to four weeks in which the team works on a chosen set of issues, such as **Sprint 3**. Sprints follow each other without a gap: each one begins the day after the one before it ends. There is no button to start a sprint. A sprint is active from its first day and ends after its last.

Sprints are on the right of **Backlog**, in the project's sidebar. A project from the **Simple** template has none: a project Admin turns them on in the project's **Settings**, under **General**. See [Create a project](../admin/create-a-project.md#sprints-on-or-off).

![The Sprints pane of Dispatch's backlog: Sprint 1 ended, Sprint 2 active with 10 working days left, Sprint 3 planned with its dates, goal, issues and sizes, and Plan next sprint.](../images/sprint-sprints-pane.png)

1. **⋯** on the active sprint: **Edit sprint** and **End sprint now**.
2. **Edit** on a planned sprint.
3. **Plan next sprint** adds a sprint after the last one.

The active sprint shows the working days left and a bar with one mark per working day, today's in orange. Its issues are on the board: click **Open board**. A planned sprint lists its issues and how many of each size it holds, such as **S** 3, **M** 3, **L** 1.

## Plan the next sprint

1. On **Backlog**, click **Plan next sprint** (**Plan a sprint** when the project has none yet).
2. **Name** is optional. Left empty, the sprint is called by its number, such as **Sprint 4**.
3. The first sprint of a project asks for its **First day**: today or a later day, the next Monday proposed. Every later sprint begins the day after the one before it ends, and the dialog says when, such as "Begins on Fri 1 Jan, the day after Sprint 3 ends."
4. Choose the **Length**, **1 week** to **4 weeks**. The last day shows under it.
5. Write a **Goal** if you like: what this sprint is for, up to 200 characters.
6. Click **Plan sprint**.

![The Plan next sprint dialog: Name with Sprint 4 proposed, the day it begins, after Sprint 3 ends, Length 2 weeks with its last day, Goal, Cancel and Plan sprint.](../images/sprint-plan-dialog.png)

Current, next and backlog cannot be sprint names: assistants use those words.

## Put issues in a sprint

On **Backlog**, any of these:

- Drag an issue's row onto the sprint. The row shows where it will land, such as "Into this sprint". Dragging works on screens 900 px wide and wider.
- Open the row's **⋯** button and choose the sprint under **Into a sprint**. See [Order the backlog](order-the-backlog.md).
- On an issue, change the **Sprint** row in **Details**.

wilco says what it did at the bottom of the screen, such as "Moved DSP-35 to Sprint 3, at its bottom.", with **Undo**.

An issue in a sprint keeps its epic and its place in the project's one order. To take it out of the sprint, move it to **Backlog** the same ways.

## Change a sprint's dates, name or goal

- A planned sprint: click **Edit** on its card. You can change the name, the goal and the **Last day**. Later sprints move by the same number of days, so there is still no gap. While no sprint is active, the first planned sprint can also change its **First day**, and the whole sprint moves with it.
- The active sprint: click **⋯**, then **Edit sprint**. Its first day stays.

A sprint lasts at most four weeks.

## End a sprint early

1. On the active sprint, click **⋯**, then **End sprint now**.
2. wilco asks first and says where the unfinished issues go.
3. Click **End sprint**.

![End Sprint 2 now? Unfinished issues move to Sprint 3, and Sprint 3 begins today. Cancel and End sprint.](../images/sprint-end-dialog.png)

When a sprint ends, early or on its last day:

- Its Done issues stay in it. Their **Sprint** row in Details then says, for example, "Sprint 1 · ended".
- Its unfinished issues move to the next sprint. With no next sprint, they go back to the backlog.
- After **End sprint now**, the next sprint begins today, and every later sprint moves earlier by the same number of days.

A sprint whose last day has passed ends the next time anyone opens the project, or when sprints are turned off. The backlog then says, for example, "Sprint 1 ended on Fri 4 Dec." An ended sprint cannot be changed or reopened.

## Limits

- A sprint is one to four weeks long, and begins within a year.
- Sprints cannot overlap or leave a gap between them.
- A sprint cannot be deleted. Leave a planned sprint empty, or end the active one.
- wilco has no story points. Sizes (XS to XL) are tallied per sprint instead.
- In a project with sprints off, nothing can be put in a sprint, here, from an assistant or from the terminal: each says, for example, "Depot floor does not use sprints. A project Admin turns them on in Settings." Sprints cannot be turned off while one is running.

## With an assistant

An assistant connected with **Read and change issues** can plan for you. Ask, for example:

- "Move DSP-26 and DSP-35 into the next sprint of Dispatch."
- "What is left in the current sprint of Dispatch?"

The tools are `move_issues_to_sprint` (a sprint by name, or `current`, `next`, `backlog`), `get_board` and `search_issues` with `sprint`. Planning, editing and ending sprints is done in the app.

## Related

- [Order the backlog](order-the-backlog.md)
- [Work on the board](../views/work-on-the-board.md)
- [Group work into epics](group-work-into-epics.md)
- [Plan and ship a release](plan-and-ship-a-release.md)
