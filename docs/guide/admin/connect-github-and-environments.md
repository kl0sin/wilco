---
title: Connect GitHub and set environments
summary: Connect GitHub once for the organisation, then let each project pick its repositories so issues show their code, set the branch prefix, and name the environments code moves through.
for: Organisation Owners and Admins connect GitHub in Organisation › GitHub. Project Admins pick repositories, the branch prefix and environments.
also: GitHub, git, repository, repo, pull request, branch, commit, integration, webhook, GitHub App, staging, production, deploy, environments
---

# Connect GitHub and set environments

Once a project is connected to GitHub, every pull request, branch and commit that names an issue's key shows on that issue, such as DSP-221. With environments, each issue also shows where its code is, such as "staging · since yesterday", and releases can be cut from what reached staging.

wilco only reads from GitHub. It never writes to it. Code changes an issue's status only when the project turns on a rule that says so (see [Move issues with their code](move-issues-with-their-code.md)).

GitHub is connected once, for the whole organisation, in **Organisation › GitHub**. Each project then picks its repositories in its own **Settings**, under **Code and environments**.

![Organisation › GitHub before GitHub is connected: Create wilco's app on GitHub with the GitHub organisation field and Create the GitHub App, then Install it on your repositories.](../images/github-connect.png)

## Before you start

- GitHub must reach your wilco over HTTPS. The page names the address it needs. If your wilco is only on your company network or your own computer, GitHub cannot reach it: ask whoever runs your wilco.
- GitHub.com only. GitLab, Bitbucket and GitHub Enterprise Server are not supported.
- One organisation connects one GitHub App, used by all its projects.

## Connect GitHub

An organisation Owner or Admin does this once, in **Organisation › GitHub** (the sidebar's **Organisation**, then **GitHub**). In a project's settings, others see "GitHub is not connected yet. An organisation admin connects GitHub."

1. Under **Create wilco’s app on GitHub**, type the **GitHub organisation** that owns your repositories, such as `dispatch-team`. Leave it empty for your own GitHub account.
2. Click **Create the GitHub App**. wilco shows "Taking you to GitHub", and GitHub opens with the app's details filled in by wilco. Confirm it there. If GitHub takes a while, click **Continue to GitHub**.
3. Back in wilco, click **Install it on GitHub**, and choose the repositories on GitHub.

Organisation › GitHub then says **Connected** as the app, on your GitHub organisation, and when wilco last heard from GitHub. **Manage on GitHub** opens the app's installation on GitHub, where you choose the repositories it reads. If GitHub was connected with an earlier version of wilco, it opens the app's page on GitHub instead, until GitHub is connected again. Under **Repositories wilco hears**, each repository says which projects use it, such as "Used by Dispatch and Depot floor".

## Pick a project's repositories

Open the project's **Settings**, then **Code and environments**. Under **Repositories for Dispatch**, tick the repositories this project uses. Each tick saves at once.

The repositories this project uses come first, each with what wilco reads there. The others on your GitHub organisation are under **Other repositories on dispatch-team**: click it to see them, and type in **Find a repository** to find one by name. While the project uses none yet, or there are eight others or fewer, they show without the click. A ticked or unticked repository stays where it is until you open the page again.

Other projects of the organisation use the same app: their Admins tick their own repositories in their own settings. A repository another project uses says so, such as "Used by Depot floor", or "Used by another project" when you cannot open that project. Two projects may use the same repository.

## How wilco finds an issue's code

A key anywhere links the code to the issue, in any case and after any prefix:

- a branch name, such as `feature/dsp-221-signature-pad` or `hotfix/DSP-221`;
- a commit message, such as "Fixes dsp-221.";
- a pull request's title, description or branch.

Only keys of projects that use that repository count. Code pushed before the repository was ticked is not picked up.

## Branch prefix

**Copy branch name** on an issue gives a name such as `feature/dsp-221-signature-pad-draws-off-centre`. The **Branch prefix** sets its start. It is `feature/` at first. Change it and press Enter, or leave the field: wilco says **Saved**.

A prefix is empty or ends in `/`, with letters, digits, `.`, `_` and `-` only.

## Environments

An environment is a place your code runs, such as staging or production, bound to a branch. An issue reaches an environment when a commit that names it, or its merged pull request, lands on that branch.

1. Under **Environments**, in **Add an environment**, type the **Name** as people say it, such as staging.
2. Choose the **Repository**.
3. Type the **Branch or pattern**, such as `main` or `release/*`. `*` stands for any characters but `/`.
4. Add the **Address** where it runs, if you like, such as `https://staging.dispatch.test`.
5. Click **Add**.

List the environments in the order code moves, first to last. Reorder them with the arrows; **Edit** and **Remove…** are in each row's **⋯** menu.

Each issue's **Details** then show an **Environment** row: where its code is, and since when.

## How environments change releases

| The project has         | Releases work                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| No environment, or one  | By Done: an issue in no release joins the next release when it is Done. **Ship** ships it.                      |
| Two or more             | By environments: an issue joins when its code reaches the environment releases are cut from, such as staging. **Cut** takes what is there now, and the release ships by itself when its code reaches the environment it ships to, such as production. |

Adding the second environment asks first, such as "Add production?". It names the next release's Done issues whose code is not on staging: they go out only once it is. To ship them by Done, click **Open 1.1** and ship it first. **Add production** always adds the environment. See [Plan and ship a release](../plan/plan-and-ship-a-release.md).

## Limits

- Removing an environment forgets where issues reached it. An environment a release uses cannot be removed.
- Everyone who reads the project reads the commit messages that name its issues, also people who cannot open the repository on GitHub.
- An issue's arrival keeps its first time: later work on an issue that already shipped does not show in a later release.
- Changes to these settings are not listed under **Changes**, except the rules: who turned a rule on, off, changed or removed it is.

## Related

- [See the code of an issue](../plan/see-the-code-of-an-issue.md)
- [Plan and ship a release](../plan/plan-and-ship-a-release.md)
- [Move issues with their code](move-issues-with-their-code.md)
- [Create a project](create-a-project.md)
