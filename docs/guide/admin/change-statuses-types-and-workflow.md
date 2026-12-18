---
title: Change statuses, types and the workflow
summary: Add, rename, order and remove a project's statuses and issue types, give done statuses resolutions, and choose which moves are allowed.
for: Project Admins, and organisation Owners and Admins. Members and Viewers can read these settings.
also: workflow, status, column, issue type, transitions, resolution, won't do, duplicate, board columns, custom status
---

# Change statuses, types and the workflow

Each project has its own statuses, issue types and workflow. Changes apply to that project only, at once, and every change is listed under **Changes** in its settings.

Open **Settings** in the project's sidebar. Members and Viewers see the same pages, all but **Deleted issues**, and read "Only project Admins can change these settings."

## Statuses

A status is where an issue stands, such as In QA. Each belongs to one of three categories: **To do**, **In progress** or **Done**. The board shows them as columns, in this order, and new issues start in the first to-do status.

![Statuses of Yard checks, grouped To do, In progress and Done, with resolutions on Closed, and Add status beside the list with Name, Category and Colour.](../images/workflow-statuses.png)

- **Add a status**: in **Add status**, type a **Name**, choose its **Category** and a **Colour**, and click **Add**.
- **Rename, recolour or recategorise**: open the status's **⋯** menu (**More for In QA**). **Rename** edits the name in place: Enter keeps it, Escape leaves it. The menu also offers, for example, **Make In QA a done status**.
- To reorder, use the arrows on the row, or drag it by its handle. The board's columns follow.
- **Remove**: **⋯**, then **Remove In QA…**. If issues are in it, choose **Move its issues to** another status, and a **Resolution** if that status needs one. Then **Remove In QA**.

A removed status stays in the history of the issues that were in it.

### Resolutions

A done status can have resolutions, such as Duplicate, Won't do and No repro. People then choose one when they move an issue there, and the issue keeps that word.

1. On the done status, click **Add resolutions**, or **Edit resolutions** when it has some.
2. Type each one in **Add a resolution** and click **Add**. Remove one with the button beside it.
3. Click **Save**.

## Issue types

An issue type is what an issue is, such as Bug. A type is **Standard** or an **Epic**, which groups other issues. Menus list the types in the settings' order, and new issues get the first standard type, marked **Default for new issues**.

- **Add a type**: in **Add issue type**, type a **Name**, pick an **Icon** and a **Level**, and click **Add**.
- **Rename** and **Remove…** are in the type's **⋯** menu. Removing a type that issues use asks for the type they move to.
- Reorder types with the arrows. The first standard type becomes the default.

## The workflow

The workflow says which moves people are offered. For each status, it lists where issues may come from. Statuses stand in the board's order: the open ones, then the done ones.

![Workflow of Yard checks: the line Rules in Code and environments can move issues too, Allow every move, the statuses in order, then Can reach … from for each one in two columns, with Can reach Done from opened to show Any status checked.](../images/workflow-reach.png)

1. On **Workflow**, click a status's line, such as **Can reach Done from**.
2. **Any status** lets every other status move here. Uncheck it to choose: every other status shows with a box, all checked at first. Uncheck the ones that may not move here.
3. Repeat for other statuses. The bar at the foot says **Unsaved changes**.
4. Click **Save**, or **Discard** to drop the changes.

A status nothing can reach says "Nothing moves into Ready for QA." **Allow every move** sets every status to **Any status** again, after you confirm; it is saved only with **Save**.

The Simple template allows every move. The Software team template starts with every move allowed too: narrow it here.

## Limits

- A project keeps at least one status in each category and at least one standard type.
- A status's category, or a type's level, cannot change while issues use it. Add a new one and remove the old one, moving its issues there.
- At most 100 statuses and 100 types a project, and 20 resolutions a status.
- Names are unique in a project, whatever their case.
- An archived project's settings cannot change.
- The Ideas board's stages are its statuses: they are changed the same way, from the board's own settings.

## With an assistant

An assistant reads a project's statuses, types and allowed moves with `get_project_schema`, and offers only allowed moves. It cannot change settings.

## Related

- [Move an issue through the workflow](../issues/move-an-issue-through-the-workflow.md)
- [Add custom fields](add-custom-fields.md)
- [Who sees what](who-sees-what.md)
