---
title: Move an issue through the workflow
summary: Change an issue's status, one step on with Send to or to any status the workflow allows, with a resolution and a note when needed.
for: Project Members and Admins. Viewers see the status and change nothing.
also: status, transition, workflow, resolve, close, done, reopen, resolution, in progress, move issue
---

# Move an issue through the workflow

An issue's status says where the work is, such as **To do**, **In progress** or **Done**. Your project's workflow decides which statuses an issue can go to from the one it is in.

## Send it one step on

On the issue page, beside the status, **Send to In progress** (or whatever the next status is) moves the issue there at once. It passes over a status drawn with the red ring, such as **Reopened**, so **To do** goes to **In progress**. The button then names the step after that.

If the next status asks how the work ended, the move panel opens first, as below.

## Move it to another status

1. On the issue page, click the status, such as **Reopened**.
2. Under **Move to**, pick a status. Only the moves the workflow allows are listed.
3. The move panel opens. If the status asks for a **Resolution**, pick one.
4. Write a **Note** if it helps the next reader. It is optional.
5. Click **Move**.

![The status menu of DSP-12 open under Reopened: Move to To do, In progress, Code review, Ready for QA, In QA, Done and Closed.](../images/move-status-menu.png)

![The move panel for Closed: Resolution with Duplicate, Won't do and No repro, an optional Note, and Move and Cancel.](../images/move-panel.png)

The note shows in the issue's **Activity** under the move. **Cancel** closes the panel and moves nothing.

## What a resolution is

A status of the done kind, such as **Closed**, can ask how the work ended: **Duplicate**, **Won't do** or **No repro** in Dispatch. Your project's Admins choose the resolutions. See [Change statuses, types and the workflow](../admin/change-statuses-types-and-workflow.md).

## Other ways to move an issue

- On the board, drag the card to another column, or use the card's **Move to** menu. See [Work on the board](../views/work-on-the-board.md).
- Press ⌘K (Ctrl+K on Windows and Linux) on an issue and choose **Move DSP-12 to…**.
- **Copy line for assistant** gives an assistant a line that assigns the issue to you and moves it to the first in-progress status.

## What changes with the status

- A done status ends the work. On the board, the issue goes to the Done column.
- An issue in no release joins the next release when it is Done. See [Plan and ship a release](../plan/plan-and-ship-a-release.md).
- Every move is kept in the issue's history with who, when, the note and the resolution. See [See who changed what](see-who-changed-what.md).

## Limits

- A status the workflow does not allow from here is not in the menu. On the board, its column says so while you drag a card.
- If someone moved the issue a moment before you, wilco says "This move is no longer possible. The issue was updated." Look at the new status and move it again.
- A move on the issue page has no Undo. Move the issue back, if the workflow allows it. A drop on the board has Undo. See [Undo a change](undo-a-change.md).

## With an assistant

An assistant connected with **Read and change issues** moves issues with `transition_issue` and starts one with `start_issue`. Ask, for example: "Move DSP-12 to Code review with the note: fix is on the branch."

## Related

- [Work on the board](../views/work-on-the-board.md)
- [Change statuses, types and the workflow](../admin/change-statuses-types-and-workflow.md)
- [Undo a change](undo-a-change.md)
