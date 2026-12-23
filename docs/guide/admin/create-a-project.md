---
title: Create a project
summary: Start a project for a team from a template, choose who sees it, and give it the key every issue starts with.
for: Organisation Owners and Admins. Members do not see New project.
also: new project, space, board, template, key, private, workspace, team, scrum, kanban, sprints off, no sprints
---

# Create a project

A project holds the issues of one team, such as Dispatch (DSP). Its template gives it its statuses and issue types, and its key starts every issue: DSP-1, DSP-2. Only organisation Owners and Admins create projects. Anyone else asks one of them: a Member does not see **New project**, and its address says "Only Owners and Admins create projects."

1. Open **Projects** in the sidebar, under **Workspace**.
2. Click **New project**.
3. Under **Template**, pick one:
   - **Software team**: Task, Bug and Epic. Work moves To do, In progress, Code review, Ready for QA, In QA, Done and Closed. Sprints on the backlog and the board.
   - **Simple**: Tasks only, To do, In progress and Done. Any move is allowed. No sprints: one backlog, one board.
   - **Ideas**: the organisation's Ideas board, where the business puts ideas in and follows them to delivery. It is offered only while the organisation has none. See [Start the Ideas board](start-the-ideas-board.md).
4. Under **Who sees it**, pick **Everyone in the organisation** or **Private**. See the table below.
5. Type a **Name**. wilco suggests a **Key** from it, and shows what your issues will be called. Change the key if you like.
6. Add a **Description** if you want one: one sentence, shown under the name on the project list.
7. Click **Create project**.

![New project: the templates Software team and Simple (the organisation has its Ideas board), Who sees it, the Name Returns desk with the key RD and its issues RD-1, RD-2, RD-3, and the Description. Beside it, what the template brings and what happens next.](../images/project-new-form.png)

You land on the project's issue list, which says **Start with the first issue**. Click **New issue**, or press C anywhere, to write it. Under it are a line to ask your assistant, or **Connect your assistant** if none is connected, and **Add people to Returns desk**. See [Create an issue](../issues/create-an-issue.md).

## Who sees it

| Choice                                                         | Who sees it                                                    | Who changes its issues                                    |
| -------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
| **Everyone in the organisation**                               | Everyone who signs in.                                         | Everyone who signs in.                                    |
| **Private**                                                    | Its members, and organisation Owners and Admins.               | Its Members and Admins.                                   |
| **Everyone in the organisation reads it; its members change it** | Everyone who signs in.                                       | Its Members and Admins. Offered for Ideas, and later in Settings for any project. |

Whichever you choose, you become the project's first member, as its Admin. In a private project, add the others on its **Members** page: see [Give people a role in a project](give-people-a-role.md). You can change who sees it later in the project's **Settings**, under **General**.

## Sprints on or off

A project from **Software team** plans its work in sprints; one from **Simple** has none. A project Admin changes this later: in the project's **Settings**, under **General**, turn **Sprints** on or off and click **Save**. An Ideas board never has sprints.

With sprints off, the project shows no sprint anywhere: the backlog is one list of every open issue across the page, the board shows every open issue with no sprint switch, an issue's Details have no **Sprint** row, and Issues has no **Sprint** filter. Nothing is deleted. Issues keep the sprint they were in, and planned sprints stay as they were, so turning sprints on again brings them back. Sprints cannot be turned off while one is running: Settings says, for example, "End Sprint 14 first." A sprint whose last day has passed ends when sprints are turned off, as any sprint ends: its unfinished issues move to the next sprint, or back to the backlog. See [Plan a sprint](../plan/plan-a-sprint.md).

## The key

A key is 2 to 10 capital letters and digits, starting with a letter, such as `DSP` or `DPF2`. Two projects cannot share one.

The key cannot change once the project is created: Settings says "Keys cannot change yet." Choose it with care, because people type it and it is in every branch name and link.

## Limits

- A project cannot be deleted. When it is no longer used, archive it: see [Archive a project](archive-a-project.md).
- The organisation has one Ideas board. Once it exists, New project no longer offers the Ideas template; if someone else made the board meanwhile, it says "The organisation already has its Ideas board. Pick another template." A delivery project can have its own Ideas: see [Give a project its own ideas](../ideas/give-a-project-its-own-ideas.md).
- The template sets the start. Statuses, types and the workflow can be changed afterwards: see [Change statuses, types and the workflow](change-statuses-types-and-workflow.md).

## Related

- [Give people a role in a project](give-people-a-role.md)
- [Change statuses, types and the workflow](change-statuses-types-and-workflow.md)
- [Who sees what](who-sees-what.md)
