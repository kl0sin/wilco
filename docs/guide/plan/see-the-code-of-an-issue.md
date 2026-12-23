---
title: See the code of an issue
summary: See the pull requests, branches and commits that name an issue, where its code has got to, and copy a branch name that links new work to it.
for: Everyone who can open the issue, once an organisation Admin has connected GitHub and a project Admin has picked the project's repositories. Copy branch name works on every issue.
also: GitHub, pull request, PR, branch, commit, development panel, deployment, environment, staging, production, git integration
---

# See the code of an issue

When a project is connected to GitHub, wilco shows on each issue the pull requests, branches and commits whose name or message contains the issue's key, such as `DSP-221`. It also shows which environment the code has reached, such as staging or production. wilco only reads from GitHub; it never writes there, and code changes an issue's status only through a rule the project turned on ([Move issues with their code](../admin/move-issues-with-their-code.md)).

An organisation Admin connects GitHub in Organisation › GitHub, and a project Admin picks the project's repositories. See [Connect GitHub and set environments](../admin/connect-github-and-environments.md).

## Name your work after the issue

1. On the issue, click **Copy branch name**, beside **Copy line for assistant**.
2. Create your branch with that name. It is the project's branch prefix, the key and the first words of the title, such as `feature/dsp-221-signature-pad-draws-off-centre`.

wilco says "Copied the branch name" with the name. **Copy branch name** is there on every issue of a project, also before GitHub is connected.

wilco links code to an issue when its key appears anywhere in:

- a branch name, after any prefix, in any case: `feature/DSP-221-pad`, `hotfix/dsp-221`;
- a commit message, such as "Fixes dsp-221.";
- a pull request's title, description or branch.

## The Code section

On the issue page, **Code** sits between **Linked issues** and **Activity**. It starts folded. Its first line shows, for example, **Pull requests** 2 · **Commits** 7, and the state of the newest pull request, such as "#133 opened 2 hours ago".

Click **Code** to unfold it:

- **Pull requests**: each with its state (**Open**, **Draft**, **Merged** or **Closed**), its number and title, its branches, and who it waits for, such as "opened 2 hours ago · waiting for Tom R.'s review". The arrow opens it on GitHub.
- **Commits**, grouped by branch. Each branch says where its work went, such as "open in #133", "merged in #128" or "no pull request", and "branch deleted" once it is gone, such as "closed in #127, not merged, branch deleted". When the issue's commits came to a branch after the branch was merged, it says "since #158, not in main yet": that work goes in with the branch's next merge. Open a branch to see its commits; **Show all commits** opens every branch. A commit that names the issue on a branch whose name does not is under that branch too. Commits pushed straight to a main branch (the repository's default branch, or a branch an environment reads) are under **Direct commits**.

With nothing linked yet, the section says "No code yet." and offers **Copy branch name**.

The section is not shown on an issue of a project that is not connected.

On an epic whose issues go into one shared branch, the section has one more row, **The epic's branch**. See [Follow an epic's branch](follow-an-epics-branch.md).

## Where the issue's code is

When the project has environments, **Details** shows an **Environment** row, such as "staging · since yesterday", or **None yet**. Point at it, or tap it on a phone, to see every environment in order:

| The card says                          | It means                                                       |
| -------------------------------------- | -------------------------------------------------------------- |
| On staging since yesterday 09:40       | The furthest environment the code has reached, and since when. |
| merged by Jan S.                       | Who merged the code into the first environment.                |
| pushed by Jan S.                       | Who pushed the code straight to the first environment.         |
| promoted by Maja W.                    | Who moved it on to a later environment.                        |
| next                                   | The environment it reaches next.                               |
| not yet                                | An environment further on.                                     |
| #133 open, not merged                  | A pull request that is still open.                             |

An issue reaches an environment when a commit that names it, or the pull request that carried it, lands on that environment's branch. The issue's status does not change: move it yourself. See [Move an issue through the workflow](../issues/move-an-issue-through-the-workflow.md).

When a project releases by environments, the **Release** row and the release page follow the code too. See [Plan and ship a release](plan-and-ship-a-release.md).

## Limits

- GitHub only (github.com). GitLab and Bitbucket are not supported.
- wilco knows only what GitHub sent after the repository was connected. Older pull requests and commits do not show.
- Checks and reviews are not shown, and code does not appear in an issue's **Activity**.
- Everyone who can read the project reads the commit messages, also people who cannot open the repository on GitHub.
- Ideas have no Code section.

## With an assistant

An assistant reads the same through `get_issue`: an issue's code and the environments it has reached come with the issue. Ask, for example, "Has DSP-221 reached production?"

## Related

- [Connect GitHub and set environments](../admin/connect-github-and-environments.md)
- [Plan and ship a release](plan-and-ship-a-release.md)
- [Follow an epic's branch](follow-an-epics-branch.md)
- [Change an issue's details](../issues/change-an-issues-details.md)
