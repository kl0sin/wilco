---
title: Plan and ship a release
summary: Name the next release, give it a target date, put issues in it, watch how far it has got, and ship it.
for: Project Members and Admins. Viewers see the same pages and change nothing.
also: version, fix version, milestone, release notes, changelog, ship, cut, target date, roadmap
---

# Plan and ship a release

A release is a set of issues that go out together, such as **1.1**. Every project always has one **next release**, and you can plan more after it.

Open **Releases** in the project's sidebar.

![The Releases page of Dispatch: the next release 1.1 with its target and share bar, the later releases 1.2 and 1.3, and the shipped 1.0.](../images/release-releases-page.png)

1. **Ship 1.1** ships the next release. It shows only while something in the release is Done.
2. **Plan a later release** adds a release after the next one.

## How an issue gets into a release

- **Someone plans it.** A planned issue stays in its release until a person moves it or takes it out. It stays there if it is reopened.
- **It joins by itself.** An issue in no release joins the next release when it is Done. If it is reopened before the release ships, it leaves again.

## Give the next release a target and a line

1. On **Releases**, click the next release's name, such as **1.1**.
2. In **Details**, click the **Target** value and pick a day.
3. Under **Description**, click **Edit** (or press E), write one line on what the release brings, and save. To start from the issues' titles instead, see [Write the release notes](#write-the-release-notes).

You can rename a release the same way, in **Details**, while it is planned. Its address changes with the name.

## Put issues in a release

![The release page of 1.1: Not started, In progress and Done groups, each row saying how the issue came in.](../images/release-release-page.png)

On the release page:

- **Add issues** opens **Find an issue by key or title**. Type a key such as `DSP-15` or a few words, and pick the issue. An issue planned for another release says so: "in 1.2, moves here".
- **Add the epic’s issues** adds every open issue of an epic that is in no release. Issues of that epic planned for another release stay where they are, and the message names them.

On an issue, use the **Release** row in **Details**:

![The Release row of an issue opened: 1.1 next, 1.2, 1.3 and None.](../images/release-issue-picker.png)

**None** says what it means for this issue: "joins the next release when Done" for an issue in no release, and "stays out until someone plans it" for an issue that is in one.

From anywhere, press ⌘K (Ctrl+K on Windows and Linux) on an issue and choose **Add DSP-14 to a release…**.

Each change says what it did, with **Undo**.

## See how far it has got

The bar under the release's name shows how much is done and how much is in progress, as a percentage. wilco shows no counts.

The issues are grouped **Not started**, **In progress** and **Done**. Each row says how the issue came in:

| The row says                          | It means                                            |
| ------------------------------------- | --------------------------------------------------- |
| planned                               | Someone put it here.                                |
| added after the target was set, today | Someone put it here after the target date was set.  |
| moved from 1.2 by Maja W.             | Someone moved it here from another planned release. |
| joined when Done Fri                  | It joined by itself when it was Done.               |
| moved from 1.1 at its ship            | It was not Done when 1.1 shipped, and moved here.   |
| added with Billing export             | It came in with "Add the epic’s issues".            |

From two days before the target, while an issue has not started, the next release shows a warning beside its target: "Not started yet, target in 2 days".

## Move an issue or take it out

On a planned release, open the row's **⋯** menu:

- **Move to 1.2** moves it to another planned release.
- **Take out of 1.1** takes it out. It then stays out of every release until someone plans it again, even when it is Done.

A release that has shipped keeps its issues as they went out. Only planned releases change, with one exception: when the code shows an issue went out with a shipped release, **Move to 1.1** under **Suggested by the code** puts it there.

## Plan a later release

1. On **Releases**, click **Plan a later release**.
2. **Name** is filled in with the next number, such as **1.4**.
3. **Target** is optional.
4. Click **Plan 1.4**.

Later releases are listed in the order they were planned. A later release becomes the next one when the one before it ships. A release cannot be deleted: rename it, or leave it empty.

## Ship the release

1. Click **Ship 1.1**, on the Releases page or on the release page.
2. If some planned issues are not Done, the dialog lists them. Under **Where they go**, choose:
   - **Move to 1.2** (chosen for you): they move to the release after this one. If there is none, wilco plans one with no target.
   - **Take out of any release**: they join a release again when they are Done, or when someone plans them.
3. Click **Ship 1.1**.

![The Ship 1.1 dialog: six issues that are not Done, and Where they go with Move to 1.2 chosen.](../images/release-ship-dialog.png)

The release takes every Done issue planned for it and every Done issue in no release. wilco says "Shipped 1.1. 1.2 is the next release now." Only the next release can be shipped.

## Write the release notes

While a release has no description, its page offers two buttons under **Description**:

- **Draft from the issues** fills the editor with the issues' titles under **New** and **Fixes**. Add the first line, edit, and save.
- **Copy line for assistant** copies "Write the release notes for Dispatch 1.1 from its issues in wilco." Paste it into an assistant connected to wilco. See [Connect Claude or another assistant](../assistants/connect-an-assistant.md).

**Copy as Markdown** copies the notes to paste into a changelog or a message.

## When the project has environments

Until then, **Releases** ends with "To see where each issue is, add environments in Settings › Code and environments." If an Admin has connected GitHub and set at least two environments, such as staging and production, the project releases by environments. See [Connect GitHub and set environments](../admin/connect-github-and-environments.md). Then:

- The button reads **Cut 1.1** instead of Ship. Cutting takes what is on staging now, and the release ships by itself when it reaches production. One release is open at a time.
- An issue in no release joins the next release when its code reaches staging, not when it is Done.
- When an issue planned for a later release already has its code on staging, the release page shows it under **Suggested by the code**. Cutting 1.1 takes that code, not the issue. Choose **Move to 1.1** or **Keep in 1.2**. A match found only in a commit message says "This may be a stray reference". The plan stands until a person moves it.

## With an assistant

An assistant connected with **Read and change issues** can do all of this for you. Ask, for example:

- "Put DSP-12 and DSP-15 in the next release of Dispatch."
- "How far is Dispatch 1.1, and what has not started?"
- "Write the release notes for Dispatch 1.1."

The tools are `list_releases`, `get_release`, `create_release`, `update_release`, `set_release`, `ship_release`, `set_release_notes` and `answer_release_suggestion`. `search_issues` finds the issues of a release with `release: "next"`, a name, or `"none"`.

## Related

- [Plan a sprint](plan-a-sprint.md)
- [Group work into epics](group-work-into-epics.md)
- [Connect GitHub and set environments](../admin/connect-github-and-environments.md)
