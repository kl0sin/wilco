---
title: Undo a change
summary: Put back a card you dropped, a row you dragged, a removed link or file, a deleted issue and more, with Undo in the message that follows.
for: Everyone who made the change.
also: undo, revert, take back, mistake, put back, ctrl z
---

# Undo a change

After many changes, wilco says what it did in a message at the bottom of the screen, with **Undo**. **Undo** puts back exactly what the change did, and the history keeps both.

![The message "You follow DSP-14." with Undo and Dismiss.](../images/undo-toast.png)

The message stays until you click **Dismiss**, make another change or go to another page. Then the Undo is gone.

## What has Undo

| You did                                                       | Undo puts back                                         |
| ------------------------------------------------------------- | ------------------------------------------------------ |
| Dropped a card on the board, in any column or the Done column | The status, the resolution and the card's place.       |
| Dragged a row on the backlog, in the order or into a sprint   | The sprint and the row's place in the order.           |
| Changed an issue's **Parent** (epic)                           | The epic it had.                                       |
| Changed an issue's **Release**                                 | The release it was in, or none.                        |
| Removed a link                                                | The link.                                              |
| Deleted a file                                                | The file, in its place and in every text that showed it. |
| Deleted an issue, or restored one                             | The issue, deleted or back.                            |
| Followed an issue, or stopped following it                    | What you followed.                                     |
| Clicked **Nothing to answer**                                 | The mention, waiting for you again.                    |

After **Undo**, wilco says where the issue went back, such as "Moved DSP-6 back to To do."

## What has no Undo

- A move with the keyboard (Alt and the arrow keys) or with a **Move to** menu. Move the issue back the same way.
- A move on the issue page (the status, or **Send to**). Move the issue back, if the workflow allows it.
- A change to another value in **Details**, the title or the description. Change it back; the history keeps what it was. See [See who changed what](see-who-changed-what.md).
- A deleted comment.
- A drop on the board into a status the workflow does not lead back from. The message says so instead of offering Undo: "Moved DSP-14 to Closed. The workflow does not lead back to In progress."

## When Undo is refused

wilco never overwrites a change someone made after yours. Then **Undo** puts nothing back, says why, and shows the board or backlog as it is now.

| You see                                                                  | It means                                                    |
| ------------------------------------------------------------------------ | ----------------------------------------------------------- |
| "DSP-6 was not put back: it was moved meanwhile."                        | Someone, or you in another tab, moved it since.             |
| "DSP-6 was not put back: it was edited meanwhile, and Undo never overwrites a change." | Someone changed the issue since.                |
| "DSP-6 was not put back: the order around its old place changed meanwhile." | The issues around its old place moved.                   |
| "DSP-6 was not put back: the workflow no longer leads from In progress back to To do." | An Admin changed the workflow since.            |
| "DSP-6 was not put back. Your move was not saved. Try again."            | The connection failed. **Undo** is offered again.           |

A comment written meanwhile does not stop an Undo.

## Limits

- One message at a time: a new change replaces the last message and its Undo.
- A deleted file can be put back for ten minutes.

## Related

- [Work on the board](../views/work-on-the-board.md)
- [Order the backlog](../plan/order-the-backlog.md)
- [Delete and restore an issue](delete-and-restore-an-issue.md)
