---
title: Follow an epic's branch
summary: See what of an epic is already in main, what is only in its shared branch, what is on its way and who must act.
for: Everyone who can open the epic, once GitHub is connected. Project Members and Admins set the branch by hand.
also: feature branch, shared branch, integration branch, epic branch, merged into main, release branch, what is in main, pull request into main
---

# Follow an epic's branch

Some teams give an epic one shared branch. Each issue of the epic is done on its own branch and merged into the shared branch by a pull request, and the shared branch goes into `main`, once or several times. The epic's branch page says, for one epic, what is already in `main`, what is only in the branch, what is on its way, what is not in yet, and whether something went past the branch straight into `main`.

It is read from what GitHub already tells wilco. See [See the code of an issue](see-the-code-of-an-issue.md) for how issues are linked to code.

## Find the page

wilco finds the epic's branch by the epic's key in a branch name, such as `feature/dsp-180-driver-app-offline` for DSP-180, in each repository the project uses. When several branches name the key, it takes the one most pull requests go into.

When the epic has a branch, its **Code** card shows one row, **The epic's branch**, with the branch name and where it stands: "#152 into main, open", "Last into main: #158 yesterday" or "Not into main yet". With two repositories there is a line for each. Click the row to open the page. Its address, such as `/issues/DSP-180/branch`, can be sent to someone, and Back returns to the epic.

The epic's page shows nothing else about branches: **Issues in this epic** stays a list of progress.

## Set the branch by hand

When the branch does not name the epic's key, a project Member or Admin sets it: in the epic's **Code** card, click **⋯** › **Set the epic's branch…**, choose the **Repository** and the **Branch**, and click **Set the branch**. The branches offered are the ones pull requests of this project's issues already go into. **Find it by the key** takes the setting away again.

A branch set by hand shows the pull requests into it at once. Commits pushed to it that name no issue are kept only from the moment it is set.

## Read the page

![The epic's branch of DSP-29: the branch, last into main with #158, the share 33% in main · 33% only in the branch · 33% not in yet, Needs action with DSP-6 waiting for Tom R.'s review and DSP-9 with a branch and no pull request yet, then History, newest first: since #158, into main with #158, into main with #150, and where the branch started.](../images/epic-branch-page.png)

At the top, under the epic's key and title, is the branch and its pull request into `main`, or its last merge into `main`. The line under it shares out the epic's issues: "44% in main · 22% only in the branch · 33% not in yet". A part at 0% is left out. Done issues that needed no code are not counted. An issue with code in two repositories counts by the one that is behind.

**Needs action** lists what holds the epic back, with the person who must act:

- the branch's own pull request into `main`, first;
- pull requests into the branch that wait for a review, or are drafts;
- issues that have a branch and no pull request yet, with the last commit;
- pull requests into the branch closed without merging;
- **Code outside the epic's branch**: issues whose code goes somewhere else, such as a pull request into `develop` or a commit pushed straight to `main`;
- **No code yet**: issues nothing names yet.

When nothing is left, it says "Ready to go into main: nothing holds #152 back." or "Everything is in main. Nothing needs action." It does not say so while an issue's code is only in a repository where the epic has no branch.

**History, newest first** has two lanes, `main` and the epic's branch in the epic's colour. It is cut by each merge into `main` ("Into main with #158"), with the issues each merge took. What came into the branch since is at the top. An issue whose pull request went straight into `main` is on a line of its own, marked **Skipped the epic's branch**. **Commits that name no issue**, folded at the end, lists the branch's other commits and whether each is in `main` yet.

## What the page cannot know

- Keys decide what links. Work whose branch, pull request or commits do not name an issue key shows as commits that name no issue, and its issue reads "No code yet".
- Reviews are what GitHub last said about the pull request: "Waits for Tom R.'s review" can stay until the next push after Tom reviewed.
- A merge into `main` without a pull request is not seen. What it took shows as only in the branch until a pull request into `main` merges.
- Nothing from before GitHub was connected is known.
- A second pull request for an issue that is already partly in the branch is not listed until the first one's place changes; its issue's Code section shows it.
- An issue's branch merged into the epic's branch on a computer with a fast-forward (no pull request, no merge commit) still reads as not in yet.

## Related

- [Group work into epics](group-work-into-epics.md)
- [See the code of an issue](see-the-code-of-an-issue.md)
- [Connect GitHub and set environments](../admin/connect-github-and-environments.md)
