---
title: Create an issue
summary: Write down a piece of work as an issue, with its type, priority, assignee, size, labels, epic and sprint.
for: Project Members and Admins. Viewers cannot create issues.
also: new issue, add issue, ticket, story, task, bug, report a bug, create ticket, screenshot, paste, attach, file, picture
---

# Create an issue

An issue is one piece of work, such as a bug to fix or a task to do. Each issue gets a key from its project, such as **DSP-42**, which never changes.

## Create one

1. In a project, open **Issues**, **Backlog** or **Board**, and click **New issue** (or press C).
2. Type the title where it says **What needs doing?**. Tab takes you on to the description; Enter creates the issue at once.
3. Under it, write a description if it helps. Paste or drop a screenshot into it. Any other file you drop or pick with **Attach a file** stands as a line under the description and goes to the issue with it: see [Attach files](attach-files.md#put-a-file-in-a-text) and [Write a description](write-a-description.md).
4. Set what you know with the pills under the text: the type (**Task** at first), **Parent** (an epic), the priority (**Medium** at first), **Assignee**, **Size**, **Labels** and **Sprint** (**Backlog** at first).
5. Click **Create issue**, or press ⌘Enter (Ctrl+Enter on Windows and Linux).

![The New issue dialog of Dispatch: the title "Stop list loses its place on a slow tablet", the toolbar with Attach a file, a line of description, the file handover-sheet-riverside.pdf on a line under it with its size and ×, and the pills Bug, Parent, Medium, Assignee, Size, Labels and Sprint Backlog. Create another, Cancel and Create issue at the foot.](../images/create-new-issue.png)

wilco says "Created DSP-42." with **Open**, which opens the new issue. On **Issues** and **Backlog**, if your filters hide the new issue, it says "Created DSP-42. It is hidden by your filters."

You can also press ⌘K (Ctrl+K on Windows and Linux) on any project page and choose **New issue**. On **Issues**, **Backlog** and **Board**, a search in ⌘K that finds nothing offers **New issue** with your words as the title.

## Create several in a row

Switch on **Create another** before you click **Create issue**. The dialog stays open and empties for the next one, and wilco says "Created DSP-42. Write the next one."

## What each pill sets

| Pill         | What it sets                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------- |
| Type         | **Task**, **Bug** or **Epic**, or the types your project has.                                  |
| **Parent**   | The epic the issue belongs to. Only epics of the same project can be parents.                  |
| Priority     | **Highest**, **High**, **Medium**, **Low** or **Lowest**.                                      |
| **Assignee** | Who works on it. Type a few letters of a name to find them.                                    |
| **Size**     | How big the work is, such as **S** or **XL**.                                                  |
| **Labels**   | Words to group issues by, separated by commas, such as `routing, tablet`.                      |
| **Sprint**   | **Backlog**, or a sprint that is running or planned. See [Plan a sprint](../plan/plan-a-sprint.md). |

Every value can be changed later in the issue's **Details**. See [Change an issue's details](change-an-issues-details.md).

## Leave without creating

Click **Cancel** or press Escape. If you typed or added something, wilco asks "Discard this issue?": **Discard** throws it away, **Keep writing** goes back to the dialog.

## Limits

- A title has at most 255 characters, a description at most 50,000.
- An issue has up to 20 labels, each at most 50 characters.
- If the issue cannot join the sprint you chose, wilco creates it in the backlog and says why.
- An archived project takes no new issues.

## With an assistant

An assistant connected with **Read and change issues** creates issues with `create_issue`, custom fields included. Ask, for example: "File a bug in Dispatch: the stop list loses its place on a slow tablet. Assign it to me." The prompt `file_issue` walks it through the same.

## Related

- [Write a description](write-a-description.md)
- [Change an issue's details](change-an-issues-details.md)
- [Group work into epics](../plan/group-work-into-epics.md)
- [Connect Claude or another assistant](../assistants/connect-an-assistant.md)
