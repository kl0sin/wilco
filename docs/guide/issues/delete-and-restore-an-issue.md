---
title: Delete and restore an issue
summary: Delete an issue that should not be there, and bring it back from Settings › Deleted issues.
for: A project's Admins, and the organisation's Owners and Admins. Members and Viewers cannot delete issues.
also: delete issue, remove issue, trash, recycle bin, restore, undelete, recover, deleted issues
---

# Delete and restore an issue

Delete an issue that was made by mistake or twice. A deleted issue leaves every list, board and search for everyone, but nothing is lost: its Admins can bring it back with its history, comments and links.

To end work that will not be done, move the issue to a done status instead, such as **Closed** with **Won't do**. See [Move an issue through the workflow](move-an-issue-through-the-workflow.md).

## Delete an issue

1. On the issue page, click **⋯** (**More for DSP-14**) at the end of the line with the key.
2. Choose **Delete issue…**.
3. wilco asks "Delete DSP-14?". Click **Delete issue**.

![The question Delete DSP-14?: DSP-14 leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues. Cancel and Delete issue.](../images/delete-confirm.png)

The issue list opens with "DSP-14 deleted." and **Undo**, which brings the issue back at once.

You can also delete from the preview's **⋯** (**More for the preview**), or by typing "delete issue" in ⌘K (Ctrl+K on Windows and Linux) on the issue.

Deleting an epic leaves its issues where they are; they show no epic until it is restored.

## Restore a deleted issue

1. In the project's sidebar, open **Settings**, then **Deleted issues**.
2. Find the issue. The newest is first; **Show more** shows older ones.
3. Click **Restore**.

![Settings of Dispatch, Deleted issues: DSP-41 Route replay for dispatchers and DSP-40 Route screen forgets the route after a phone call, each with who deleted it, when, and Restore; under the list, What settings change.](../images/delete-deleted-issues.png)

wilco says "DSP-41 restored." with **Undo**. The issue goes back to its place in the order, its sprint and its status.

If you open a deleted issue's address as an Admin, its page shows read-only under "DSP-41 was deleted by Piotr 16 minutes ago. Only Admins see this page.", with **Restore**.

## What a deleted issue keeps

- Its key: no new issue takes it.
- Its history, which gains "deleted this issue" and "restored this issue".
- Its comments, files and links, hidden while it is deleted.

There is no time limit: a deleted issue stays in **Deleted issues** until someone restores it.

## You see → it means

| You see                                    | It means                                                                         |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| "Issue not found" on a deleted issue       | You are not an Admin of its project. Ask one to restore it.                      |
| **Cannot be restored** on a row            | Its status or type was removed after the delete, so it cannot come back.          |
| "Nothing has been deleted in Dispatch."    | The project has no deleted issues.                                               |

## Limits

- Only a project's Admins see **Deleted issues**, and only they see the **⋯** with **Delete issue…**. The organisation's Owners and Admins are Admins of every project.
- An archived project's issues cannot be deleted or restored.
- An assistant connected with **Read and change issues** can delete a project's issues with `delete_issue`, when you ask it to, while you are an Admin of that project. It cannot restore them: that stays in the app.

## Related

- [Undo a change](undo-a-change.md)
- [See who changed what](see-who-changed-what.md)
- [Who sees what](../admin/who-sees-what.md)
