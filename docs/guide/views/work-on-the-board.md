---
title: Work on the board
summary: See a project's issues as cards in status columns, move them through the workflow, and catch up on what changed since your last visit.
for: Everyone who can open the project reads the board. Members and Admins move cards.
also: kanban, scrum board, sprint board, swimlanes, columns, drag and drop, cards, WIP, what changed, stuck
---

# Work on the board

The board shows a project's issues as cards, one column per status, in the workflow's order. You move a card to another column to change its status.

Open **Board** in the project's sidebar.

![Dispatch's board: Sprint 2 with its days left and goal, the filters, the line about your last visit with Next changed, the columns To do, Reopened, In progress and the start of Code review with their cards, and the Done column folded to a rail on the right.](../images/board-overview.png)

1. **Sprint** or **All open**: which issues the board shows.
2. **Changed since my last visit**: shows only the cards that changed since you last looked.
3. **Next changed** (or press J): goes to the next changed card.
4. A card's **Move** button: every move of the card, from the keyboard or a menu.
5. The **Done** column, here folded to a rail: click it to see the issues that are done, by their done status.

## What the board shows

- **Sprint** shows the issues of the running sprint. The header says the sprint's name, how far it has got, the working days left and its goal. When no sprint runs, the board says "No sprint is running.", or when the next one begins, such as "Sprint 3 begins on Mon 4 Jan.", with **Plan in the backlog** and **Show all open issues**. See [Plan a sprint](../plan/plan-a-sprint.md).
- **All open** shows every open issue of the project, in or out of a sprint. The **Done** column then shows "Done in the last 14 days".
- A project that has never had a sprint, such as a kanban project, has no **Sprint** and **All open**: its board always shows every open issue. The switch comes with the project's first sprint.

The filters above the columns narrow the cards. See [Filter the issue list](filter-the-issue-list.md).

## Read a card

A card shows the issue's key, its epic, its priority and size, who it is assigned to, its labels and its title. Under them:

- the last change, such as "Maja W. moved this to 1.1, 7 minutes ago", or, when the issue needs you, why;
- a strip of the last 14 days, with a bar on each day the issue changed.

Some cards carry a mark:

| You see                       | It means                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| An orange mark at the top     | The card changed since your last visit.                                                      |
| **Blocked by** and a key      | Another issue blocks this one. Click it to see the blockers. It goes once the blocker is done. |
| **7 days here**               | The issue has been in this status much longer than issues usually are. Hover it to see how long they usually stay. |

## See other people's changes as they happen

The board follows other people's and assistants' changes without a reload. A card someone else moves slides to its new place, its last change takes the new words, and it gets the orange mark. For about 4 seconds a tag on its top edge names who, such as "Maja W. · Claude Code" for an assistant. Under reduced motion nothing slides or fades.

## Move a card

Drag the card to another column. Columns the workflow does not allow from the card's status say "The workflow does not go here from Reopened." while you drag. Drag a card up or down its column to change its place. To reach a column out of sight, hold the card at the board's edge: the columns scroll, also while you hold it over the folded **Done** rail or past it. Only a card let go on the rail itself goes to Done.

Or use the keyboard: Alt and an arrow (Option and an arrow on a Mac) on a card moves it up or down its column, or to the next column the workflow allows on the left or right.

Or click the card's **Move** button (the dots at the bottom right of the card):

![A card's Move menu: Move to, with the statuses Reopened, In progress, Code review, Ready for QA, In QA, Done and Closed; then Move down, To the bottom, Back to the backlog and Copy line for assistant.](../images/board-move-menu.png)

- Under **Move to**, the statuses the workflow allows.
- **Move up**, **Move down**, **To the top** and **To the bottom** change its place in the column.
- **Back to the backlog** takes it out of the sprint.
- **Copy line for assistant** copies a line that starts the issue in your assistant.

A status that asks for a resolution, such as **Closed**, opens a small panel first: choose a resolution, such as Duplicate, and confirm.

After each move wilco says what it did at the bottom of the screen, with **Undo**. See [Undo a change](../issues/undo-a-change.md).

If someone else moved the card meanwhile, your move is not saved and the board says so, such as "Somebody moved DSP-14 meanwhile. The board was loaded again."

## Catch up since your last visit

From your second visit on, the board says when you last looked, such as "Changed since your last visit, 4 hours ago." Each card changed since then by someone else carries the orange mark.

- **Changed since my last visit** keeps only those cards on the board.
- **Next changed**, or J, goes to the next marked card. After the last one, wilco says "No more changed cards."

The marks stay while you open cards and come back. When you reload the page or open wilco again, a new visit starts and the marks count from your last one.

## Open a card

Click a card to see the issue over the board, without leaving it. In it, J and K go to the next and the previous card of the same column, and ← and → to the card beside it in the next column. Escape closes it. See [Preview an issue without leaving the list](../issues/preview-an-issue.md).

## The Done column

Done issues sit in the column at the right, under their done status, such as **Done** and **Closed**. Drop a card on a section to move it there. Click the arrow at the column's top to fold it into a narrow rail, and click the rail to show it again. A card dropped on the rail goes to the first done status. Where not every column fits beside the open Done column, as on Dispatch's board above, the board starts with the rail, so the columns keep their room; wilco remembers in this browser whether you opened or folded it.

To widen the open column, drag its left edge, or focus the edge and press ← or → (Home and End for the narrowest and the widest). It is 320 to 560 pixels wide, and wilco keeps your width in this browser. Where the board has no room for a wider column, it keeps its width.

## On a phone

The board shows one column at a time. Choose it under **Column**. Move a card with its **Move** button.

When someone else moves a card of your column to another one, the card stays a moment with their tag and where it went, such as "Piotr moved this to Code review, just now", then slides out.

## Limits

- A board with many cards shows the first ones; "Some cards are not shown yet." with **Show more** loads the rest.
- When the columns do not fit, the board scrolls sideways beside the **Done** rail or column.
- Viewers and people in an archived project read the board and move nothing.
- The board shows no totals of cards per column.

## Related

- [Move an issue through the workflow](../issues/move-an-issue-through-the-workflow.md)
- [Plan a sprint](../plan/plan-a-sprint.md)
- [Save a view](save-a-view.md)
- [Change statuses, types and the workflow](../admin/change-statuses-types-and-workflow.md)
