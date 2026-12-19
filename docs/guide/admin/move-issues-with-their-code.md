---
title: Move issues with their code
summary: Turn on rules that move an issue when its code moves, such as a merged pull request moving it to Ready for QA, and put a rule's move back.
for: Project Admins turn rules on and change them. Everyone who reads the project sees them, and anyone who may move an issue puts a rule's move back.
also: rules, automation, move issues automatically, transition on merge, pull request merged, branch deleted, workflow automation, GitHub, status, Put back
---

# Move issues with their code

A rule moves an issue when its code moves, such as "When a pull request is merged into `main`, move it to Ready for QA". A project has no rules until an Admin turns one on, so nothing moves by itself until then.

1. In the project's **Settings**, **Code and environments**, under **Rules**, wilco suggests a set made from the project's statuses, such as a pushed branch to In progress and a merge into `main` to Ready for QA. Each is off. Tick the ones that match how your team works and click **Turn on the ticked rules**. Rules hear only the repositories the project uses, so the set shows once it uses one.
2. Or click **Add a rule**. Choose **When** (a branch named with the key is pushed, or deleted; a pull request is opened as a draft, ready for review, asked for review, merged into a branch, or closed without merging; the code reaches an environment), **Into** for a branch or pattern such as `main` or `release/*` (empty for any branch), **Move it to**, and the **Direction**.
3. **On recent code** shows what the rule would do now with what wilco already knows, such as "DSP-221 would move from Code review to Ready for QA". Click **Save**.

![Rules of Yard checks with no rule yet: the lead "Off until you turn one on.", then Suggested for Yard checks's statuses, each off: a pushed branch to In progress and a pull request ready for review to Code review ticked, a merge into main to Ready for QA and a pull request closed without merging to In progress not; then Turn on the ticked rules and Add a rule.](../images/rules-suggested.png)

Each rule has its own switch, and **⋯** has **Edit**, **Move up**, **Move down** and **Remove…**. **Recent** under a rule lists its last moves and why it left an issue where it was, such as "DSP-230 stayed: another pull request for it is still open". The first rule in the list that fits an event moves the issue.

A rule moves an issue only the way a person could:

- through the workflow, never around it;
- forward only, unless you choose **Forward or back, never out of Done**, or **Also out of Done** to reopen issues;
- never an epic, a deleted issue or an issue of an archived project;
- only when the pull request names the issue in its title or branch, never only in its description or a commit message;
- on a merge, only once the issue's other open pull requests are merged or closed;
- on a deleted branch, only when no pull request for the issue is open or merged, from that branch or another: the work was given up. A branch wilco first hears of at its deletion moves nothing, so cleaning up old branches after connecting GitHub leaves their issues where they are;
- never when a person moved the issue after the event: a person's move always wins.

GitHub sending the same event again never moves an issue twice. The issue's **Activity** says "wilco moved this from Code review to Ready for QA by the rule Merged into main · #128 by maja-w", and **Put back** there puts it back for anyone who may move the issue. The same event never moves it again; a later pull request may.

Retiring a status a rule moves to, or removing an environment it hears, switches the rule off; it says why, and **Edit** turns it on again with another one. Assistants read the rules in the project's schema; only an Admin changes them, here.

## Limits

- A project has at most 20 rules, and a rule moves to one status.
- A rule has no condition on the repository, the issue's type or the author. Rules hear only GitHub: nothing moves on a date or after a time.
- A key added to a pull request's title later moves the issue only at that pull request's next event.
- **On recent code** cannot try "ready for review" or "review asked" on past events, only on the pull requests open now.
- A rule that keeps failing on an issue gives up after 5 tries. Its **Recent** then says "the rule kept failing on it".

## Related

- [Connect GitHub and set environments](connect-github-and-environments.md)
- [Move an issue through the workflow](../issues/move-an-issue-through-the-workflow.md)
- [Undo a change](../issues/undo-a-change.md)
