---
title: Change an issue's details
summary: Change an issue's title, assignee, type, priority, size, sprint, release, epic, labels and custom fields.
for: Project Members and Admins. Viewers see the same values and change nothing.
also: edit issue, assign, assignee, priority, story points, estimate, size, labels, tags, fields, custom field, rename, title, details
---

# Change an issue's details

Everything about an issue is on its page. Open an issue from any list, board or search, or go to its key, such as `/issues/DSP-12`.

![The issue page of DSP-12, Signature photo uploads fail on slow connections, with five numbered marks.](../images/details-issue-page.png)

1. The status. See [Move an issue through the workflow](move-an-issue-through-the-workflow.md).
2. **Details**: who works on it, what it is, when it is planned, and your project's own fields.
3. **Description**. See [Write a description](write-a-description.md).
4. **Linked issues**. See [Link issues](link-issues.md).
5. **Activity**: comments and every change. See [Comment and mention people](comment-and-mention-people.md) and [See who changed what](see-who-changed-what.md).

## Change a value in Details

1. Click the value beside its name, such as **Priority**.
2. Pick the new value. For a person, type a few letters of the name first.

The change is saved at once and shows in **Activity**.

![Details of DSP-12 with Priority open: Highest, High (chosen), Medium, Low and Lowest.](../images/details-priority.png)

| Row          | What it holds                                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| **Status**   | Where the issue is in the workflow. Change it with the status above the title.                                    |
| **Assignee** | Who works on it, or **Unassigned**. The line **Assigned to** under the title says the same.                        |
| **Reporter** | Who created it. It does not change.                                                                               |
| **Type**     | Such as **Task**, **Bug** or **Epic**.                                                                            |
| **Priority** | **Highest** to **Lowest**.                                                                                        |
| **Size**     | How big the work is, such as **S**, **M** or **XL**.                                                              |
| **Sprint**   | **Backlog**, or a sprint that is running or planned. A done issue names the sprint it was finished in, such as "Sprint 1 · ended"; one in no sprint shows **None**. See [Plan a sprint](../plan/plan-a-sprint.md). |
| **Release**  | The release it goes out with, also one a Done issue joined by itself. See [Plan and ship a release](../plan/plan-and-ship-a-release.md). |
| **Parent**   | The epic it belongs to. See [Group work into epics](../plan/group-work-into-epics.md).                            |
| **Labels**   | Words to group issues by.                                                                                         |
| Your fields  | Fields your organisation defined and your project shows, such as Customer or Due. See below.                       |
| **Created**  | The day the issue was created.                                                                                    |

An epic has a **Colour** row instead of **Parent**. Which rows your project shows depends on its settings. See [Add custom fields](../admin/add-custom-fields.md).

When someone else changes a value while you read the issue, it changes in place, and for a few seconds a tag beside it says who, such as "Maja W. · Claude Code". On a phone with **Details** folded, the tag stands beside the status at the top.

## Your project's own fields

- A **Select**, **Multi-select** or **Person** field opens a menu. While the field has a value, **Clear** at the end of the menu takes it away.
- A text, number or date field opens in place. Enter saves, Escape leaves it as it was. Empty it to clear it.
- A **Checkbox** field is a switch.
- A required field shows **Required** while it has no value, and cannot be cleared. wilco says, for example, "Choose a value for Customer; it is required."

If a list field has no options yet, its menu says "Nothing to choose from." The organisation's Owners and Admins see where to add them: "Nothing to choose from. Add options in Organisation › Custom fields."

## Rename an issue

1. Click the title.
2. Change it. Enter saves, Escape leaves it as it was.

If someone else changes the title while you write, a note under it says so, such as "Piotr changed the title while you were writing. Enter puts yours in its place; Escape shows theirs."

## Change the labels

1. Click the pencil beside **Labels** (**Edit labels**).
2. Type the labels, separated by commas.
3. Press Enter, or click elsewhere. Escape leaves them as they were.

## From the keyboard

Press ⌘K (Ctrl+K on Windows and Linux) on an issue and type what you want: **Assign DSP-12 to…**, **Add DSP-12 to a sprint…**, **Add DSP-12 to a release…**, **Parent…** or **Move DSP-12 to…**. Each opens a short list to pick from.

## What else is under the title

- **Copy line for assistant** copies a line that starts the issue in an assistant. See [What to ask your assistant](../assistants/what-to-ask.md).
- **Copy branch name** copies a git branch name for the issue. See [See the code of an issue](../plan/see-the-code-of-an-issue.md).
- **Follow** puts the issue's changes in For you. See [See what needs you](../start/see-what-needs-you.md).

## Limits

- Up to 20 labels on an issue, each at most 50 characters. A title has at most 255 characters.
- An issue takes at most 20 of a **Multi-select** field's options, and up to 2,000 characters in a text field.
- If someone else changed the issue a moment before you and no note told you, wilco says "This issue changed while you were editing. Your change was not saved." Look at the issue again and make your change.
- In an archived project every issue is read-only.

## With an assistant

An assistant connected with **Read and change issues** changes details with `update_issue`, puts issues in an epic with `set_parent` and in a sprint with `move_issues_to_sprint`. `update_issue` also sets your project's own fields by their names; an empty value clears one. Ask, for example: "Set DSP-12 to high priority and assign it to Maja W."

## Related

- [Move an issue through the workflow](move-an-issue-through-the-workflow.md)
- [Undo a change](undo-a-change.md)
- [Who sees what](../admin/who-sees-what.md)
