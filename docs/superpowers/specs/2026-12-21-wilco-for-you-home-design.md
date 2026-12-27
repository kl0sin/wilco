# wilco: For you as the person's home, your desk

Status: on 2026-12-21 the owner asked for a For you that is "bardziej przydatna. Bardziej informująca niż jest teraz po prostu listą zadań" ("more useful, more informative than the list of tasks it is now"), said of "my work" "do poprawy" ("to be improved"), and agreed that For you and "my work" are one page ("Brzmi dobrze, możemy działać"). He saw the prototype `.superpowers/prototypes/for-you-home/` (options A, B and C; `notes.md`; pictures in `shots/`) and answered the question "which option, and is a Status column on For you all right?" with "Możemy dalej działać". **The controller reads that answer as option C with its Status column**; this is the controller's reading, and the owner can correct it. Everything of the 2026-11-30 design (`docs/superpowers/specs/2026-11-30-wilco-for-you-design.md`, "the For you design" below) stands unless this document changes it, and it is the reference for detail: this document cites it rather than repeating it. The code was read on `docs/for-you-home` at `be17df79`; paths are under `apps/web/src/app/` for the web unless they start elsewhere. `.superpowers/` exists only in the main checkout, so its paths are given from there. Where neither the owner nor the controller decided, the default is built and listed under "Calls made while writing"; where the other answer would change what gets built, it is also under "Open questions".

**Approved by the owner on 2026-12-21: "Ogólnie projekt spoko."** Open question 2 answered: "Tak, moja praca to moja praca" (my work holds only what is assigned to me; the recommendation stands). Open question 1, decided 2026-12-21: **no GitHub link.** He doubted it ("Raczej każdy z zespołu GitHuba jakoś śledzi", "everyone on the team follows GitHub somehow anyway") and asked for independent opinions; three (a developer's day, the self-host operator's privacy and upkeep, the product against Linear and Jira) all said not now: GitHub already brings a review request first by notification, email and push while For you has neither; since June 2025 only members of the owning account can authorize a private App; the Code design's Privacy rule stays whole. The controller took that answer as the default and told him. So decision 8's Needs-you kind is not built, and delivery 3 is only the `pull_request_review` subscription, so "waits for tom-r's review" ends when the review is given. Reopen it if For you ever sends mail or push, or the team says reviews sit unseen for days.

## Intent and why

For you today tells a person what happened: what needs them since their last look, and what moved on what they follow. It does not tell them where their own work stands. To answer "what is mine, in what state, and what waits on me" a developer opens each project's Issues with `assignee=me`, one project at a time, where done work looks like open work and the status has no column (role scan 2026-12-20, developer M1, theme C). Nothing in the app says that the sprint ends Friday, that release 1.1 is due Thursday with one of my issues not done, or that a customer's first reply is due at 13:00 (theme D). And a review asked of a developer on GitHub, which wilco already reads, reaches nobody (developer M3, theme A).

The desk is one table of everything that is mine or asks for me, each issue once, each saying where it stands in a real Status column and in words from facts wilco holds, with what is coming (sprint ends, release targets, request due times) standing above it as a strip of facts. It stays For you: the same reading rules, the same walk with the issue in the docked pane, no counts, nothing to tidy, nothing that moves under the hand.

## Who uses it

- **Developers** (Piotr, Jan S., Tom R.): what to do next across projects, what waits on a reviewer, what is blocked, reviews asked of them on GitHub.
- **Product** (Anna K.): their issues and ideas in their states, the releases and sprints their work is held to, what needs their answer.
- **Testers** (Maja W.): the issues given to them, with their status in words. "What is ready to test" across the team is not answered here (non-goals).
- **Support** (Maja W., Olek B.): the requests given to them, whose turn it is, and their reply and solve times.
- **The business side reading Ideas** (Olek B.): the ideas they own, placed by where they stand, and nothing of a project they cannot read.
- **Assistants and the CLI**: `get_for_you` and `wilco for-you` read the same desk as text.
- **Builders**: the sections from "The design" on.

## Goals

1. One table on For you with the columns **Status, Issue, Where it stands, Plan, Last move**, grouped as **Needs you, In progress, Next, Waiting on someone else, Blocked, Done lately**, then **Moved on what you follow** (quiet). Every issue that is mine or asks for me appears once.
2. Where it stands and Waiting come only from facts wilco holds, never from a status's name.
3. What is coming above the table as a strip of facts: my sprints, the releases holding my open issues, my requests' due times.
4. A new Needs-you kind: a review asked of me on GitHub.
5. Ideas given to me are my work.
6. `get_for_you` answers my work and what is coming too, as text, under the same visibility rules; `wilco for-you` prints it.
7. Everything else of the For you design keeps working as built: reading, carrying over, the walk, R, F, X, the sidebar's mark, the foot lines.

## Non-goals

- **The issue list's status column.** The desk's Status column is an exception for For you; the issue list is not changed here. Whether the list gets one (the role scan's theme C) is a separate open question for the owner, not answered by this design.
- **"Waiting" read from a status's name** ("Ready for QA", "Waiting for parts"). A per-project choice of statuses that wait on someone is Later, with the For you design's review statuses.
- **"What is ready to test" for a tester who neither has nor follows the issue** (tester F4): it needs that same per-project choice.
- **Due dates on issues.** wilco has none; the strip shows only what exists.
- **A cross-project queue of requests nobody has taken** for the people on "Who hears about requests" (open question 2).
- **A live page.** The live updates design (`2026-12-11-wilco-live-updates-design.md`) keeps For you live only in the sidebar's mark; the desk and its strip are read on entry, as today.
- **Mail, chat or browser notices** (theme A outside the tab), load per person, sprint review.
- **Matching GitHub people to wilco people anywhere but here.** The issue's Code section, Releases and the branch page keep the Code design's names rule.

## Anti-goals

- A count or total anywhere: on a group heading, in the strip, on "Show all your next work", in a sentence. The digits on the page are times, days, keys, sprint names, versions, pull request numbers and "N working days left", which the board already shows.
- An issue shown twice.
- A sentence guessed from a status's name, or written by hand for a case: every Where it stands sentence comes from one row of the table under "Where it stands".
- A date in Needs you. A target that is coming is a state, not an act; it stands in the strip and on the row's Plan.
- A row that jumps, moves group or leaves during the visit.
- Orange outside today's bar of a sprint meter and a request's clock in its last quarter. A late request is in the danger red, as its chip is.
- A box inside a box: the strip's facts are text on the sheet, not cards; the table is one card.
- Words cut with an ellipsis beside the pane.

## The owner's decisions

These bind.

1. **Option C, "your desk"** (2026-12-21, read by the controller from "Możemy dalej działać"; the owner can correct it). One table, Status, Issue, Where it stands, Plan, Last move; each issue that is mine or asks for me once, in the groups of goal 1; an issue that asks for me and is also blocked or waiting keeps that under its reason.
2. **The Status column is an exception to the status-less list rule, for For you** (2026-12-21, as read by the controller). The rule is the owner's default of 2026-11-21 for the issue list: "no status column in the list" (wave C plan, the line on Task 1's gate; `issues/issue-row.ts`: "The status has no column at 1280 (the owner's default, frame 02)"; design system 5.3, `IssueRow`). The issue list keeps it until he decides that list's own question.
3. **What is coming stands above the table as a strip of facts** in the display face. On a phone (under 900 px, where the app has no pane) the strip goes under Needs you (the controller's call: the prototype put it on top, where it took half a screen).
4. **Waiting on someone else comes only from facts wilco holds**: a pull request with a reviewer asked who has not reviewed yet; the customer's turn on a request; an idea being built by linked work.
5. **Blocked**: an open issue that a live link says is blocked by an open issue.
6. **Next shows four rows, then "Show all your next work"** (a link, no count).
7. **Done lately**: done or closed in the last seven days, grey, last in my work.
8. **A new Needs-you kind: a review asked of me on GitHub** ("Jan S. asked for your review on GitHub: #161 feature/…"), from `requested_reviewers` when the GitHub login maps to a wilco person. The mapping does not exist today (below, and open question 1).
9. **Ideas given to me are my work**, placed by stage: New and Being worked out under Next and In progress, Being built under Waiting.
10. **Everything else of the For you design stands**: its decisions 1 to 5 and the controller's rule (c) on which mentions wait; reading by opening, carry-over of what still needs the person, the horizon; the walk (J, K, Enter, the docked pane, R, F, X); no counts, no Done, no "mark all read"; nothing jumps during a visit; the sidebar's mark; the visibility rules in their four places. When the pane re-lays the table, the page scrolls so the clicked row stays under the hand (the prototype's measured rule).
11. **Assistants**: `get_for_you` returns my work and what is coming as well, in plain text, with the same visibility rules.

## What the code has today

Each point decides something below.

**For you's read** (`apps/api/src/for-you/`).

- `ForYouService.read` (`for-you.service.ts`): one repeatable-read, read-only transaction, `now()` first; two drives (Needs you from the person's small sets, On what you follow from the window since the look), one classification shared with the probe (`classify.ts`, call 38), capped at 100 rows per part (`FOR_YOU_CAP`), folded into items in `for-you-rows.ts`. `?project=` answers Needs you only (the foot lines). `GET /me/for-you/new` is the probe.
- The answer (`packages/contracts/src/for-you.ts`): `{ readAt, look, needs, follow, older }`; an item carries the issue (key, title, kind, type, status with category, project key, `customer` as the company's short name), `at`, `opened`, `waits`, `acts`, `quote`. Acts already include `late` (Customer Service: a request past a due time, by nobody, from a `request_late` event the `LateWatch` writes, `service/late-watch.ts`), the precedent for an act that comes from a fact rather than from a person's write.
- An assignment reaches Needs you until opened, and since the flow scan of 2026-12-18 only while the issue is not done. It does not leave when the issue was given to someone else since (`classify.ts`; the role scan's developer m1: "Piotr assigned it to you" beside Maja W.'s face).
- On what you follow holds acts by others on the person's own assigned issues (they follow what they are assigned). In the desk those issues are in my work, so their acts need a place there (call 4).

**The page** (`for-you/for-you-page.ts`, `for-you-row.ts`; `session/for-you-visit.ts`, `for-you-words.ts`).

- Two parts in one card, each a heading over a `ul` of `for-you-row` rows; the calm empty state ("Nothing needs you", the person's face, their projects); the since-line with "J K move, ↵ opens"; the pane hosted as the issue list hosts it.
- `ForYouVisit` keeps the visit's look, its drawn rows and their places, and the rows touched with the line of the person's act, for the app session.
- As built in delivery 2b: while the pane is docked a row keeps its line counts, cut with an ellipsis. The owner's rule is whole words beside a pane (2026-12-01, 2026-12-05), and the desk re-lays instead (decision 10).
- The one real table in the app is People's (`people/people-table.ts`, the "real table" of 2026-12-10), which stacks its rows under 760 px of sheet with a container query.

**My issues across projects.**

- REST answers them one project at a time (`GET /projects/:key/issues?assignee=me`, `issues/list-rows.ts`). `IssueService.search` already reads across every project the caller reads, archived ones left out, for MCP's `search_issues` without a project; the CLI's `wilco issue list` (alias `wilco issues`) uses it for "the open ones assigned to you".
- Indexes: `issue_assignee_open (assignee_id, project_id) where resolved_at is null and deleted_at is null` (0004) and `issue_assignee (assignee_id, resolved_at) include (project_id) where deleted_at is null` (0017). Together they serve my open work and my work done in the last seven days. No new index is needed for them.
- An issue has no column for when it entered its status; `issue_event_issue (issue_id, occurred_at, id)` gives its newest `transitioned` event.
- A list row's open sprint follows `openSprint` (`list-rows.ts`: not ended, last day not passed).

**Code and releases** (`apps/api/src/code/`).

- `code_pull_request` keeps each pull request's newest state, `requested_reviewers` as a JSON list of logins (`webhook.ts`, `pullRequest`). It stores neither who asked for a review nor when. The App subscribes to `push` and `pull_request` only (`code.controller.ts`, the manifest's `default_events`), with `pull_requests: read`. GitHub sends review activity as `pull_request_review` (submitted, edited, dismissed; it needs the same read permission), so a submitted review is not heard today, and a stored "waiting for Tom R." stays until the pull request's next event.
- **GitHub people are never matched to wilco people.** The Code design's Privacy section: "GitHub people are names and logins only, never matched to wilco people, never emailed." A person's name is the newest commit author name stored with that login, otherwise the login (`actorNames`, `code.service.ts`). No table or column holds a person's GitHub login. The App has a client id and a sealed client secret (`code_connection`), which GitHub's user authorization for an App needs.
- An issue's open pull requests and who they wait for: `issueEnvironmentsOf` (`releases.service.ts`, `openPullRequests` with `waitingFor`): open, not merged, of a repository the project uses (`usedRepositories`), named by `actorNames`.
- An issue's release, as its Details row says it: its stored row in `code_release_issue` (`issue_id` unique), else the next release when the issue is in that release's fact set (`factSetOf`; `issueEnvironmentsOf`). `code_release.target_date` is the target; a release is shipped when `shipped_at` is set.

**Requests** (`apps/api/src/service/`).

- `service_request`: `waiting_since` (null while the team spoke last), `first_reply_due_at`, `first_replied_at`, `solve_due_at`. `requestClock` answers one time: the first reply due while unmet, else the solve due while unmet, else how long it has waited; `soonAt` is the last quarter of the target, at least its last working hour. `requestLive` says whether Customer Service still holds it.
- There is no reply due after the first reply. The prototype's "Reply by 12:12" after a customer's answer (Anna's DSP-42, Piotr's DSP-50) has no fact behind it and is not built; only the first reply's and the solve's times are.
- The web's words: `ui/format/request-time.ts` ("Reply due in 40 min", "Solve by Thu 16:00", "Reply 2 h late"), orange from `soonAt`, the danger tint once late.

**Sprints, ideas, links.**

- The meter: `ui/atoms/sprint-meter.ts` (working days Monday to Friday, today's bar in `--accent`, named "Working day 6 of 9"); `daysLeft`, `formatDay`. The sprint list answers the organisation's `today`.
- The sprints switch (`2026-12-21-wilco-sprints-switch-design.md`, on `feat/sprints-switch`, migration 0044) adds `project.sprints`; with it off, a project shows no sprint anywhere.
- An idea is an issue of a project of kind `ideas`; its owner is its assignee. The template's stages (`projects/templates/ideas.ts`): "New, waiting to be looked at" (to do, first), "Being worked out" (to do), "Being built" (in progress), "Shipped" and "Not doing" (done). Stages can be renamed. Delivering work is an `issue_link` read through `countingLink` (`issues/delivers.ts`).
- A `blocks` link runs from the blocker to the blocked issue; `issue_link_to` indexes the blocked end; `visibleLinkEvent` is the rule for which end a reader may see.

**MCP and the CLI.**

- `get_for_you` (`mcp/tools.ts`) answers `forYouLines` (`mcp/text.ts`): "Needs you:" and "On what you follow:", one line per issue, times in UTC; it never stamps. The `my_day` prompt wraps the same text.
- `wilco for-you` (`packages/cli/src/commands.ts`) prints that text, local times, bold headings from `FOR_YOU_HEADINGS` (`packages/cli/src/command.ts`), about "What needs you, and what moved on what you follow".

## Approaches considered

The prototype drew three options from one data object per person and day, at 1440, 1920 and 390, light and dark, with the pane (`notes.md`).

- **A, two columns.** Today's card with a second part ("Your work": In progress, Next, Waiting, Blocked, Done lately, each row starting with the status in words) and a 340 px rail of Coming and On what you follow. The safe fallback: the page he approved on 2026-11-30 with one more part, and the pane lies over the rail so nothing re-lays. It shows an issue that is mine and asks for me twice (Anna's DSP-15 in Needs you and in Blocked), and Coming is out of sight while walking.
- **B, a morning briefing.** Three short paragraphs in the Ideas briefing's display voice (what reached you, where your work stands, what is coming) beside the card of rows. Its sentences were built by rule, not by hand. It was the weakest on the busy Monday it is meant for: a paragraph of long underlined titles (WCAG 1.4.1 asks for the underline), everything said twice (sentence and row), and at 390 Needs you a full screen down.
- **C, your desk, one table** (the owner's choice, decision 1). The only option that shows each issue once, the one that says where each thing stands in a real Status column, and the bold option the 2026-12-10 feedback asked for ("a real table won"). Its costs: the Status column against the list rule (decision 2), the strip as the loudest thing on the page, and a pane that re-lays the table, which the scroll hold answers.

## The design

### The page, by part

Top to bottom, at 1440 and 1920:

1. **The header**: `app-page-header`, "For you", the lead "What needs you, your work, and what is coming".
2. **The since-line**, as today: "Since your last look, Fri 17:40." (or "This is your first look."), the hint "J K move, ↵ opens" at its end.
3. **The strip** of what is coming ("The strip" below), a `section` named "Coming", on the sheet, no card.
4. **The desk**: one `.wl-card` holding one `table` (a visually hidden caption, "What needs you and your work"), its `thead` the five column names, each group a `tbody` whose first row is a heading cell spanning the columns (`th scope="colgroup"` holding an `h2`). A group with no rows is left out, except Needs you (below). Done lately and Moved on what you follow have quiet headings (the small heading, `--text2`).
5. **The pane**, as today, docked at the sheet's right.

The groups, in this order: **Needs you**, **In progress**, **Next**, **Waiting on someone else**, **Blocked**, **Done lately**, **Moved on what you follow**. Needs you is always drawn; with no rows it says "Nothing new since your last look." (the prototype's words, replacing "Nothing needs you." there). With nothing in any group and no strip, the page shows today's calm state unchanged.

**The columns.**

- **Status**: the status glyph and the status's name, as the issue's Details draw them; for an idea, the Ideas type glyph and the stage's name, as today's row draws an idea.
- **Issue**: the key (`app-issue-key`) and the title as the row's link (`a[data-peek]`), then the request's company mark ("Northwind") or the idea's place ("in Dispatch's ideas", today's `placeOf` rule), quiet. The title wraps.
- **Where it stands**: up to two lines. First the acts told on the row (the For you design's sentence, the actor's face before it), then the row's fact line (the table under "Where it stands"). Either may be empty. Only an issue that is mine (assigned to me, or an idea I own) has a fact line, in whichever group it stands; a row about someone else's issue (a mention on Jan S.'s issue, a review asked of me, a Moved row) has the acts alone, as the prototype drew it, so a review asked of me is never said twice.
- **Plan**: what the issue is held to, on every row: its open sprint and its release ("Sprint 2 · 1.1"), or for a request its due time ("Reply by 13:00", "Solve by Tue 14:00", "Reply late" in the danger red). A project with sprints off shows no sprint. Empty when nothing holds it.
- **Last move**: right-aligned, mono, as today's time. The time of the newest act told on the row (the app's `relativeTime`: "58 minutes ago", "Fri 16:52"); on a row with no act told, the day the issue reached its current status (its newest `transitioned` event, else its creation, as a day: "Wed 16 Dec"; on Done lately, the day it was done). The person's own act in the pane (the line it leaves on the row) is not an act told: the row keeps its day (as built in the minors round, 2026-12-22).

**Weights.** A Needs-you row whose newest act is not opened, or whose ask still waits, has its title at 600; an opened one is quiet (400, `--text2`), as today. Every row of my work is 400 in `--text`; Done lately and Moved on what you follow are 400 in `--text2`, status name included. No row carries a mark, a band or a tint.

### Which group an issue is in

The server decides each issue's place once per read, in this order; the first that holds wins, so each issue appears once.

1. **Needs you**: an issue with an act that needs the person, by the For you design's reach table, plus the new review kind. When the issue is mine, its fact line is the one it would have in my work, so "Blocked by DSP-7, In progress with Jan S." stands under "Piotr created it and assigned it to you".
2. **My work**: an issue assigned to the person, not deleted, in a project they read now and not archived, open or done in the last seven days. Ideas they own are in it (an idea's owner is its assignee). Within my work, the first that holds:
   - **Done lately**: in the done category, resolved in the seven days before the read (`resolved_at > readAt − 7 days`), Closed (won't do) included.
   - **Blocked**: a live `blocks` link from an issue that is open, not deleted and in a project the person reads (the rule of `visibleLinkEvent`). A blocker the person cannot read is never counted and never named, so the issue falls to its own group. Blocked comes before Waiting: an issue blocked and waiting on a review is Blocked, and its fact line names the blocker (call 23).
   - **Waiting on someone else**, from facts only:
     - an open, unmerged pull request linked to the issue, of a repository the project uses, with at least one reviewer asked (`issueEnvironmentsOf`'s `openPullRequests` rule, for many issues at once);
     - a live request whose team spoke last: `first_replied_at` set and `waiting_since` null;
     - an idea with delivering work (`countingLink`) that is open and in a project the person reads. Work in a project they cannot read never decides (the For you design's open question 3 stays as built).
   - **In progress**: an open issue in a status of the in-progress category; an idea in a to-do stage that is not its board's first stage (Being worked out), or in an in-progress stage with no visible open delivering work.
   - **Next**: an open issue in a status of the to-do category; an idea in its board's first stage (New, waiting to be looked at).
3. **Moved on what you follow**: an issue with acts from the For you design's On what you follow part that is in neither of the above.

An issue in my work with acts from On what you follow keeps its group and tells those acts on its own row, in Where it stands, with their time as its Last move (call 4). Ideas are placed by category, by their stage's place in their board's order and by the delivery link, never by a stage's name (call 6), which gives decision 9's placement on the template's stages.

**One change to the reach table** (call 5): an assignment of the issue to the person (`assigned_you`, `created_assigned_you`) needs them only while they are still its assignee. An issue given on to someone else leaves Needs you; the person hears "took it off you and gave it to Maja W." once under Moved on what you follow, as today.

### The order within each group

- **Needs you**: as the For you design says (asks still waiting first, newest ask first; then newest act first).
- **In progress, Waiting on someone else, Blocked**: by Last move, newest first, as every other part of For you.
- **Next**: by the nearest date the issue is held to, soonest first: its open sprint's last day, its release's target, its request's due time, whichever comes first. Issues held to none come after them. Ties and the rest by priority (highest first), then by Last move, newest first. The first four rows are then the most pressing.
- **Done lately**: by when it was done, newest first.
- **Moved on what you follow**: newest first, as today.

**Next's cut**: Next shows its first four rows; with more, "Show all your next work" follows, a button in the look of a link, no number. It shows the rest of Next in place for the visit, with the rows' own first-draw fade (no height animation), and focus goes to the fifth row. The prototype drew three rows and the link once there were five or more, so the link never hid a single row; the build takes the owner's four (call 9).

**The cap**: each group holds at most 100 rows (`FOR_YOU_CAP`, as each part today). A group past it ends with "More is in each project's Issues." (no number). It bounds the answer; a real desk is far below it.

### Where it stands

The fact line comes from exactly one row of this table, the first that holds for the row's group. A row with no fact has no fact line. Names follow the rules of their source: wilco people by their name, GitHub people by `actorNames`, a company by its short name.

| Fact | Group | Fact line |
| --- | --- | --- |
| Blocked by a readable open issue | Blocked (or under a Needs-you reason) | "Blocked by DSP-7, In progress with Jan S." (the blocker's key, its status, its assignee); with no assignee "Blocked by DSP-7, To do, nobody has it"; with two or more blockers the newest link's, then "and other issues" |
| An open pull request with reviewers asked | Waiting (or under a Needs-you reason) | "#163 waits for Jan S.'s review"; two: "#163 waits for Jan S.'s and Tom R.'s review"; more: "#163 waits for Jan S.'s review and others'"; of several pull requests, the newest |
| The customer's turn | Waiting (or under a Needs-you reason) | "Northwind's turn" |
| Delivering work open | Waiting (or under a Needs-you reason) | "In Dispatch: Piotr has DSP-25" (the newest-moved open delivering item, an epic first); with nobody on it "In Dispatch: DSP-25, nobody has it yet"; with other open delivering work ", and other work" after it |
| In progress in a project that uses a repository, no pull request linked | In progress | "No pull request yet" |
| Moved back into a to-do status from a later category by someone else (Reopened, sent back from Code review) | Next | "Moved back by Maja W. on Thu 17 Dec" |

The prototype's other hand-written lines are not built: "Nothing blocks it now" (the blocker's close is already the Needs-you act "closed DPF-9, which blocked it"), "In Sprint 1" (the Plan column says it), "Given to you on Friday" (the assignment is a Needs-you act until opened), and "reply by 12:12" after a customer's answer (no such fact). Where a sentence and the Status column would repeat a status's name, the fact line leaves it out, as the prototype's `splitC` did.

### The strip

The strip holds facts about time, in this order: sprints, releases, requests. Each fact is a short head (an icon, a name in 600, the project or the key in `--text2`), one big line in the display face, and one or two lines under it in the small face. No card, no rule between facts; a grid that fills the sheet's width (`auto-fill`, each fact at least 15rem).

| Fact | Which | Head | Big line | Under it |
| --- | --- | --- | --- | --- |
| A sprint | each running sprint (started, not ended, its last day not passed, its project with sprints on) holding at least one of my open issues; by its last day, soonest first | the sprint glyph, "Sprint 2", "Dispatch" | "5 working days left"; "Last day"; "Began today"; with no working day left before its last day (a closing weekend), "No working day left" | the meter (`app-sprint-meter`, its own name and its own orange bar for today); "Ends Sun 27 Dec" |
| A release | each release not shipped, with a target, holding at least one of my open issues by the Release row's rule; by its target, soonest first | the release glyph, "1.1", "Dispatch" | "Due today"; "Due tomorrow"; "Due Thursday" (within six days); "Due Sun 10 Jan"; once passed, "Was due Thu 17 Dec" (plain, no tint) | "Thu 24 Dec, before Sprint 2 ends" when the target falls before the last day of the running sprint holding its issues in that project (role scan theme D), else the day alone; "Yours not done: DSP-16" with at most three keys as links (`a[data-peek]`), then "and others" |
| A request | the live, open requests assigned to me whose clock is due (`requestClock` kind `due`); late ones first, then the soonest due; at most three | the clock glyph, "Northwind", "DSP-42" | "Reply by 13:00" (the first reply); "Solve by Tue 14:00"; once passed, "Reply late" or "Solve late" in `--danger-text` | the title as a link (`a[data-peek]`) |

- **Times, not durations.** The strip says "Reply by 13:00" where a request's chip says "Reply due in 40 min", on purpose: the page is not read again during a visit, so a duration would go stale while the person reads, and a time stays true. A day within the week is its name ("Thursday"), as the prototype's `ahead` did; further, the app's day ("Sun 10 Jan").
- **Orange**: only today's bar of a meter and a request's clock glyph and big line from its `soonAt` on, the chip's own rule (the prototype's notes said "a reply due today"; the chip's rule wins, one rule for both). Late is the danger red, never orange.
- As built in delivery 2: in the narrow strip (a phone, where the big line is in the body face) a request near its time keeps its big line in ink and only its clock glyph turns orange, because orange text at body size falls under 4.5:1.
- **Bound**: sprints and releases are bounded by the projects that hold my open work; requests by three. A request past the three keeps its time on its row's Plan.
- **No strip**: with no fact, the strip is not drawn and nothing stands in its place.
- **On a phone** (under 900 px): the strip is drawn under Needs you, inside the desk's flow, two facts a line, the big line in the body face at 600; a sprint takes a whole line for its meter. It is drawn once, in one of the two places by the window's width (`narrowWindow`, the pane's own breakpoint).
- The strip's links open the pane as any `a[data-peek]` does; J and K do not walk them (they walk the table's rows).

### The review asked of me on GitHub

A new Needs-you act, `review_asked`. It needs two things wilco does not have: whom a GitHub login is, and who asked whom and when.

**Whom a login is: the person links their own GitHub account.** (Call 1; open question 1, because the Code design says logins are never matched.) In the user menu (`shell/user-menu.html`, beside Theme), only while the organisation has GitHub connected: "GitHub account". It opens GitHub's own user authorization for the organisation's App (`/login/oauth/authorize` with the App's client id and a one-use `state` bound to the person, as the install return's `state` is); the return exchanges the code with the sealed client secret, asks GitHub `GET /user` for the login, keeps the login and throws the user token away at once (it is never stored or logged). Shown after: "Linked as jan-s", with Unlink. Nothing matches a login to a person any other way: not a commit's name, not an email. The control is a new interaction, so it is shown to the owner as a prototype before it is built. The App is made private (`public: false`); the builder first confirms on a test App that a team member who does not own it can authorize it (if only members of the App's owning GitHub account can, the people outside that account cannot link, which open question 1 then says).

- Data: `code_person (user_id primary key, login, linked_at)`, the login unique case-insensitively (`lower(login)`); written only by the person's own link, deleted by Unlink; not history, not audited (a person's own marker, as `board_visit`).
- It is used only to find the reviews asked of that person. Everywhere else GitHub people keep the Code design's names rule.
- The Code design's Privacy line becomes: "GitHub people are names and logins only, never emailed. A person may link their own GitHub login, verified by GitHub; wilco uses that link only to tell them of reviews asked of them." Its Security section's "the only outbound calls" gains the user authorization's code exchange and `GET /user`.
- The manifest gains the user authorization's callback URL; an App made before this change needs its owner to add that URL in the App's settings, which the self-host page and Organisation › GitHub say.

**Who asked whom and when: a small table of standing review requests.**

- `code_review_request (pull_request_id, login, requested_by_login, requested_at)`, primary key `(pull_request_id, login)`, an index on `lower(login)`. It holds the requests that stand now, not history: GitHub's state, as `code_pull_request` is.
- The webhook writes it: a `pull_request` event with `review_requested` inserts the row (`requested_by_login` from the event's `sender`, `requested_at` the event's time); `review_request_removed` deletes it; a closed or merged pull request deletes its rows; every `pull_request` event deletes the rows whose login is no longer in its `requested_reviewers` and inserts a row (with no asker, at the event's time) for a listed login that has none. A request to a team (`requested_team`) is not built: only people are asked here.
- The App subscribes to `pull_request_review` as well (it needs only the `pull_requests: read` the App has): `submitted` deletes the reviewer's row and updates `code_pull_request`'s `requested_reviewers` from the event's pull request, so "waits for Tom R.'s review" stops going stale on the issue's Code section too. A review event never adds back the reviewer who just submitted, whatever list it carries. The manifest's `default_events` gains it; an App made before needs its owner to tick "Pull request review" in the App's settings. Until then a request ends at the pull request's next event.
- **The builder confirms on a test App, before building on them**, these points GitHub's documentation did not settle when this was written: that a submitted review takes the reviewer off `requested_reviewers`; whether the review event's pull request carries `requested_reviewers`; that `sender` of `review_requested` is the person who asked (GitHub warns it can be the `ghost` user, which then reads as no asker); that ticking a new event whose permission the App already has asks no installation to approve anything again.
- Not an `issue_event`: the asker is a GitHub person, not a wilco actor, the request ends when it is answered, and a pull request can be linked to an issue after the ask. The Code design keeps code lines out of Activity until they get their own kinds.

**The act in the read.** One branch beside the existing drives, in the read and in the probe alike (call 38 holds): the person's linked login → `code_review_request` → the pull request, open and not merged → `code_issue_link` by `pull_request_id` (a new index, `code_issue_link (pull_request_id) where pull_request_id is not null`) → each linked issue that is not deleted, in a project the person reads now and not archived, whose project uses the pull request's repository. One act per issue and request: kind `review_asked`, `at` the request's time, no wilco actor, with `pull { number, branch, by: { name, login } | null }` (the asker by `actorNames`, or null without one).

- **Words**: "Jan S. asked for your review on GitHub: #161 feature/dsp-24-invoices-by-customer"; with no asker "Your review is asked on GitHub: #161 feature/…". The face slot holds the GitHub glyph, as a `late` act holds the wilco mark: a GitHub person has no face here. On a card's foot line: "Asked for your review on GitHub · Jan S. · Fri 17:58".
- **Reading**: it waits while the request stands, as a mention in a comment waits (rule (c)): opened, its row keeps its title at 600 and its reason becomes "Waiting on your review since Fri 17:58 · Jan S. asked for your review on GitHub: #161 …", and it carries over to the next look; it leaves when the request ends (reviewed, removed, the pull request closed or merged), at the next read. "Nothing to answer" (X) does not apply: the answer is a review on GitHub.
- **The sidebar's mark** lights for a new request not opened, as for any Needs-you act.
- An issue the person is assigned to that also waits on a review stays where it is; the review asked of the person is about someone else's pull request.

### The read the API needs

**One answer, one snapshot.** `GET /me/for-you` answers the desk in the transaction that answers Needs you today, so "once" and the visit's order hold on one view of the data. It grows by new fields only, so today's page and `get_for_you` keep working on it until delivery 2:

```text
ForYou = {
  readAt, look, needs, follow,                      // as today; follow is "Moved on what you follow"
  work: { progress, next, waiting, blocked, done }, // ForYouItem[] each, in the order above
  coming: { sprints: ComingSprint[]; releases: ComingRelease[]; requests: ComingRequest[] },
  older: { needs, follow, work },                   // work: a group of my work was cut at 100
}
ForYouItem += {
  since: iso | null,                                // when it reached its status
  plan: { sprint: string | null; release: string | null },
  stands: Stands | null,                            // the fact line's data; null on an issue that is not mine
}
ForYouItem.issue.request: RequestMark | null        // new, beside today's customer string: the list rows' mark (company, state, clock)
Stands =
  | { kind: 'blocked'; blocker: { key; status; assignee: PersonRef | null }; more: boolean }
  | { kind: 'review'; number; reviewers: { login; name }[] }
  | { kind: 'customer'; company }
  | { kind: 'built'; project: string; key; assignee: PersonRef | null; more: boolean }
  | { kind: 'no_pull_request' }
  | { kind: 'moved_back'; by: PersonRef; at: iso }
ComingSprint = { project: { key; name }; name; startDate; endDate; today }
ComingRelease = { project: { key; name }; name; target; beforeSprint: string | null; mine: { key }[]; more: boolean }
ComingRequest = { key; title; company; clock: RequestClock }
ForYouActKind += 'review_asked'   // with pull: { number, branch, by: { name, login } | null }
```

The words are built in the web (`session/for-you-words.ts`) and in MCP's text from these, as today; the API answers data.

**What it reads**, in SQL, every project through `visibleProjectIds` (a token's project limit included) and `archived_at is null`, every issue `deleted_at is null`, nothing filtered in TypeScript after the rows are read:

- my open work through `issue_assignee_open`, and my work done in the last seven days through `issue_assignee` (`resolved_at > readAt − 7 days`), each issue then by its key;
- for every row's issue (Needs you, my work and Moved alike), by key: its newest `transitioned` event (`issue_event_issue`, backward) for `since`; its open sprint (`openSprint`, and `project.sprints` once the sprints switch is in); its release (`code_release_issue.issue_id`, else the next release's fact set, `factSetOf` read once per delivery project among the rows' projects and limited to the rows' issue ids); its request (`service_request` by `issue_id`, `requestLive`, `requestClock`);
- for each issue that is mine, by key: "moved back" (the same backward step); its blockers (`issue_link_to`, the blocker live and readable); its open pull requests and their reviewers (`code_issue_link_once` by `issue_id`, `code_pull_request`, `usedRepositories`); for an idea, its delivering work (`countingLink`, readable, open);
- the strip from my open work alone: the sprints, releases and requests it names.

**What does not change**: `?project=` (the foot lines) and the probe read no work, no facts and no strip; the strip and my work never light the sidebar's mark. Both share the classification and the acts, so both pick up exactly two changes: call 5 (an assignment given on leaves) and the review branch, a Needs-you act with its own foot line.

**Indexes**: none new for my work (0004's and 0017's assignee indexes serve it). New with the review kind: `code_person`'s unique `lower(login)`, `code_review_request`'s primary key and `lower(login)`, and `code_issue_link (pull_request_id) where pull_request_id is not null`.

**Cost**: my work grows with the person's own open work (a few hundred issues for the heaviest), each fact an index probe by key. `scripts/for-you-explain.mjs` gains a person with 300 open issues across 10 projects, running sprints, releases with targets, linked pull requests and requests; the target: the whole read at most the For you design's 80 ms plus 30 ms at the 95th percentile, warm, index scans only, recorded in the delivery's PR. The probe's target is unchanged.

**Leaks**: `apps/api/test/for-you-leaks.e2e-spec.ts` gains, for the work, the strip and the review kind: an issue in a project made private (no row, no sprint, no release, no request in the strip); an archived project (nothing); a deleted issue (no row; as a blocker it blocks nothing; never in "Yours not done"); a blocker in a hidden project (not Blocked, not named); delivering work in a hidden project (the idea not Waiting, nothing named); a pull request of a repository the project no longer uses (no fact, no review act); a token limited to projects (`get_for_you`); a review asked of a login linked to someone else (nothing). The JSON walk of `ideas-leaks.e2e-spec.ts` runs over `work` and `coming` too.

### What MCP returns

`get_for_you` reads the same answer and never stamps. Its text, in the phone's order (Needs you, then what is coming, then my work), each part only when it has rows, times in UTC as today. Piotr's busy Monday:

```text
Needs you:
DSP-24 API: list invoices by customer: Jan S. asked for your review on GitHub: #161 feature/dsp-24-invoices-by-customer (2026-12-18 17:58 UTC)
YRD-3 Trailer plates read twice at the gate: Olek B. mentioned you: “Does the gate camera need a new mount, or is it the software?” (2026-12-19 09:14 UTC), waiting on your answer

Coming:
Sprint 2 in Dispatch: 5 working days left, ends Sun 27 Dec.
Sprint 1 in Yard check: began today, ends Fri 1 Jan.
Release 1.1 of Dispatch: due Thu 24 Dec, before Sprint 2 ends. Yours not done: DSP-10, DSP-20, DSP-19.
DSP-50, Northwind's request: solve by 2026-12-22 14:00 UTC.

In progress:
YRD-2 Trailer check-in on the yard tablet: In progress since Thu 17 Dec. No pull request yet. Sprint 1.

Next:
…every row of Next, no cut…

Waiting on someone else:
DSP-10 Webhook for route changes: Code review. #163 waits for Jan S.'s review. Sprint 2, release 1.1.

Blocked:
DSP-23 Lock routes once they are billed: To do. Blocked by DSP-22, Code review with Jan S. Sprint 2, release 1.2.

Done lately:
DSP-9 Stop list jumps to the top after marking a delivery: Done on Fri 18 Dec.

Moved on what you follow:
DSP-5 Recalculate ETAs when a stop is skipped: Jan S. moved it to In progress (2026-12-18 18:30 UTC)
```

- A work line: key, title, then the status, the fact line, the plan, each a short sentence; the status's "since" only when no act is told.
- An empty Needs you says "Nothing new since your last look."; nothing at all says "Nothing needs you.", as today.
- The structured output (`getForYouOutput`) gains `work` and `coming` in the contracts' shapes, and its item (`mcpForYouItem`, a subset of the web's) gains `since`, `plan`, `stands` and `issue.request`; the CLI's `--json` prints that structured output, so it gains them too.
- The tool's description says it answers what needs you, your work across projects and what is coming. The `my_day` prompt reads the same text and is otherwise unchanged.
- The same visibility rules, by construction: the read is the page's.

**The CLI**: `wilco for-you` prints that text, as today. `FOR_YOU_HEADINGS` gains "Coming:", "In progress:", "Next:", "Waiting on someone else:", "Blocked:", "Done lately:" and "Moved on what you follow:" (in place of "On what you follow:"); its `about` becomes "What needs you, your work, and what is coming". Nothing else in the CLI changes.

### States

- **A busy Monday** (Anna K., 1440, `shots/c-anna-busy-1440-light.png`): the strip with Dispatch's Sprint 2, 1.1 and 1.2, and a request's reply; Needs you with six rows, two of them carrying a fact line; In progress, Next, Waiting, Done lately; Moved on what you follow.
- **A quiet morning** (Tom R., 1920, dark, `shots/c-tom-quiet-1920-dark.png`): the strip; Needs you says "Nothing new since your last look."; his work below.
- **A first look**: "This is your first look." as today.
- As built in the minors round (2026-12-22): on a first look an empty Needs you says "Nothing needs you." under "This is your first look.", since there is no last look to speak of. `get_for_you` and `wilco for-you` say the same: "Nothing needs you." to a person with no last look, "Nothing new since your last look." after.
- **A person with no work and nothing new**: today's calm state, unchanged, with no strip.
- **A Viewer**: the same desk; the pane is the issue as a Viewer sees it, so R finds no comment field and does nothing.
- **A business reader** (Olek B., Ideas only): ideas only, in their groups; no sprint or release in the strip, because none holds his work; nothing of a project he cannot read.
- **A project made private to the person**: at the next read its rows, its sprint and its releases are gone, its blockers no longer block anything of theirs, its delivering work no longer makes an idea wait. During a visit nothing changes; a row of it opened in the pane shows the preview's missing state.
- **An archived project**: left out whole, its work included: it is finished and read-only (the For you design's call 3, and the search's rule across projects).
- **A deleted issue**: leaves silently; as a blocker it blocks nothing; it is never in "Yours not done".
- **GitHub not connected, or the person not linked**: no review kind; Waiting on a review still shows wherever code is linked.
- **Loading and failure**: as today (the busy delay, the skeleton rows, the page state with Try again).

### During a visit

- **Nothing moves group.** An act in the pane leaves the row in its group and place for the visit. Its line becomes what the person did, as today ("You sent it to Code review at 09:42"), and its Status cell shows the new status from the pane's `changed(Issue)`, a change of words in place with the app's colour fade, no movement. Its fact line and Plan are not recomputed until the next read.
- **A return during the visit** keeps each row's group and place (`ForYouVisit.keep`, per group as it does per part today); rows new to the visit go at the end of their group.
- **The next visit** places every issue afresh.

### Widths

The desk card is a size container. Its rules:

- **1440, pane closed**: the five columns. Status about 12rem, Issue and Where it stands share the rest, Plan about 8rem, Last move about 8rem at the end.
- **1920**: the same columns; Where it stands takes the extra width, and the table reaches the sheet's padding edge (`shots/c-piotr-busy-1920-light.png`).
- **Under 1000 px of table**: Plan moves under the title in the Issue cell, in `--text2`, rather than being dropped (call 8; the prototype hid it).
- **Under 720 px of table** (a phone, or the pane open at 1440): the rows stack, People's table's way: the title line (key, title, mark); then the status and Last move on one line; the reason; the fact line; the plan. The column names are not drawn; group headings stay. Whole words, never an ellipsis (`shots/c-anna-busy-1440-light-pane.png`, `c-tom-busy-390-light.png`).
- **390**: the stacked rows; the strip under Needs you; no pane, a tap goes to the issue's page; no sideways scroll.
- **The pane open**: at 1440 the table stacks and the strip takes two facts a line; at 1920 the columns stay. Opening or closing the pane re-lays the page, so the page scrolls by the difference and the clicked row stays under the hand, within a few pixels (the prototype's `holding`, measured within 3 px at 1440 and 1920). J and K with the pane open walk without re-laying. This replaces delivery 2b's "a row keeps its line counts, cut with an ellipsis".
- **960 to 1100**: not drawn by the prototype; the build's flows check 1100 with the pane, as the For you design's did.

### Keyboard

As the For you design's table, with:

- **J and K** walk the table's rows in drawn order (Needs you, In progress, Next as shown, Waiting, Blocked, Done lately, Moved on what you follow), the pane following when open.
- **"Show all your next work"** takes Enter and Space; focus goes to the fifth row of Next.
- **The strip's links** are Tab stops; a click, Space or Alt-click opens the pane, Enter the issue's page, as any `a[data-peek]`.
- **X** applies only to a waiting mention, never to a review asked on GitHub.
- No new single-letter key; `KEY_CLAIMS` in `scripts/ui-boundaries.test.mjs` is unchanged.

### Where it touches

- **API**: `for-you/for-you.service.ts` (the work, the facts, the strip, the review branch), `for-you/classify.ts` (call 5), `for-you/for-you-rows.ts`; `code/webhook.ts`, `code/code.controller.ts` (the manifest, the user authorization routes), `code/code.service.ts`; migrations for `code_person`, `code_review_request` and the link index (the next free number at merge: the sprints switch takes 0044); `mcp/tools.ts`, `mcp/text.ts`.
- **Contracts**: `for-you.ts`, `mcp.ts` (`getForYouOutput`); rebuild them.
- **Web**: `for-you/for-you-page.ts` and new parts for the table, its row and the strip (each under the 4 kB style limit: `for-you-row.ts` gives way to the desk's row, and `STYLEGUIDE_SHOWS` follows); `session/for-you-words.ts` (Where it stands, Plan, the strip, the review act; the release words live here, since `code/` is another feature); `session/for-you-visit.ts` (per group); `shell/user-menu.*` (the GitHub link). The page stays lazy; `main` does not grow.
- **CLI**: `packages/cli/src/command.ts`, `commands.ts`.
- **Docs**: the guide's `start/see-what-needs-you.md`, `assistants/tools-and-prompts.md`, `assistants/terminal-everyday-commands.md`; the self-host page on GitHub (the callback URL, the review event); the Code design's Privacy line; design system 5.3 (the desk and the strip) and the For you design's "As built"; the CHANGELOG.

## Calls made while writing

Defaults taken where neither the owner nor the controller decided, each with its reason.

1. **A person links their own GitHub login, verified by GitHub's user authorization through the organisation's App; nothing else maps a login to a person.** Decision 8 needs a mapping and none exists. A typed login could claim someone else's; matching by commit name or email is the automatic matching the Code design forbids. The link is the person's own, opt-in, used only for their own reviews (open question 1).
2. **Standing review requests are a code table, not `issue_event` rows.** The asker is a GitHub person, a request ends when answered, and links can come after the ask; the table holds GitHub's state, as `code_pull_request` does.
3. **The App subscribes to `pull_request_review`**, so a review given ends the request at once and "waits for Tom R.'s review" stops going stale on the issue's Code section too. It needs no new permission.
4. **Acts by others on my own work are told on its row, not under Moved on what you follow.** "Once" must lose nothing: today those acts reach the person under On what you follow, and in the desk the issue is in my work, which the prototype's `optionC` did not handle.
5. **An assignment leaves Needs you when the issue was given to someone else since** (the role scan's developer m1). On a desk with a Status and a Plan beside it, "Piotr assigned it to you" on an issue that is now Maja W.'s reads as false. One condition in `classify.ts`, next to the flow scan's "not done" of 2026-12-18.
6. **Ideas are placed by category, by stage order and by the delivery link, never by a stage's name**: the first stage is Next, a later to-do stage In progress, visible open delivering work Waiting. Stages can be renamed; decision 4 forbids reading names.
7. **Where it stands is a closed table of facts**; the prototype's lines without a fact are dropped. The prototype's `where` strings were written by hand per person, which the 2026-11-30 notifications review removed once already.
8. **Under 1000 px of table, Plan moves under the title rather than being hidden**: the prototype hid it, which loses what the row is held to between 720 and 1000 px.
9. **Next shows four rows** as decided, where the prototype showed three once there were five or more.
10. **The strip says times, not durations**, because the page is not read again during a visit.
11. **Orange in the strip follows the request chip's `soonAt`**, one rule with the chips, where the prototype's notes said "due today".
12. **At most three requests in the strip**, late first; the rest keep their time on their row's Plan. Sprints and releases are bounded by the projects that hold the person's work.
13. **A release without a target is not in the strip**; it shows on its rows' Plan only. A passed target says "Was due Thu 17 Dec" in plain words: the app has no late tint for releases.
14. **A request's due time is its Plan**, so the Plan column says what each row is held to: a sprint, a release or a due time.
15. **Last move is the newest act told on the row, else the day the issue reached its status**: one rule that gives the prototype's values.
16. **In progress, Waiting, Blocked and Done lately read newest first; Next by the nearest date it is held to**, then priority.
17. **An archived project's work is left out**, as an archived project never speaks in For you and the search across projects leaves it out.
18. **One answer, `GET /me/for-you`, grows `work` and `coming`**, in the same snapshot as Needs you, rather than a second route: an issue's single place is decided on one view of the data, and the visit keeps one answer.
19. **A new `issue.request` carries the list rows' request mark** (company, state, clock) beside today's `customer` string, so the desk reads a request's clock as the board and the list do, and today's page keeps working until delivery 2.
20. **MCP's text reads in the phone's order** (Needs you, Coming, my work, Moved) and lists all of Next: an assistant reads everything, and Needs you stays first as today.
21. **"On what you follow" is renamed "Moved on what you follow"** on the page, in MCP and in the CLI, as the desk's group says it.
22. **The GitHub link lives in the user menu** beside Theme: it is the person's own setting, and wilco has no profile page. It is shown as a prototype before it is built.
23. **Blocked comes before Waiting**: a blocker stops the work whatever else it waits on, and naming it is the more useful line.
24. **"On a phone" is under 900 px**, the app's narrow window, where the sidebar slides over and there is no pane.
25. **No "Reply by" after a customer's answer**: wilco's only reply target is the first reply; after it, a request is held only to its solve time.
26. **An idea in "Being built" with no visible open delivering work is In progress, not Waiting**: decision 4 says Waiting comes only from facts, and decision 9's "Being built under Waiting" holds whenever the work is linked.

### Where this differs from the prototype he saw

- No "Reply by 12:12" after a customer's answer (Anna's DSP-42, Piotr's DSP-50): no such fact (call 25).
- Where it stands keeps only the lines with a fact behind them: "Nothing blocks it now", "In Sprint 1" and "Given to you on Friday" go (call 7); "No pull request yet" and "Moved back by Maja W. on Thu 17 Dec" stay.
- A move by someone else on my own work is told on its row (call 4); the prototype's work rows showed none.
- Next shows four rows, not three, before its link (call 9).
- Under 1000 px of table, Plan moves under the title instead of being hidden (call 8).
- An idea in "Being built" without linked work stands under In progress (call 26).
- "Piotr assigned it to you" leaves Needs you once the issue is given to someone else (call 5).
- The review asked on GitHub shows the GitHub glyph where the prototype drew Jan S.'s face, and needs the person's own GitHub link (call 1).

## Open questions

What gets built unless he says otherwise: each recommendation. Most important first.

1. **May a person link their own GitHub account, so wilco knows the reviews asked of them?** (Decision 8; call 1; delivery 3.) The Code design's Privacy section says GitHub people are "never matched to wilco people", and no mapping exists. Recommendation, built: each person may link their own login once, verified by signing in to GitHub through the organisation's App, from the user menu; the link is used only for their own For you; the Privacy line is amended as written under "The review asked of me on GitHub". No test here talks to GitHub, so delivery 3 starts with an owner step in the browser: with a test App and a second GitHub account he checks that a team member who does not own the App can authorize it, that a submitted review takes the reviewer off `requested_reviewers`, that the review event's pull request carries `requested_reviewers`, that `review_requested`'s `sender` is the person who asked, and that a new event under a permission the App already has needs no new approval. The webhook code is written to hold whichever way the last four come out (on `submitted` the reviewer is removed locally whatever the payload says; `ghost` is no asker). If a private App can be authorized only by members of the GitHub account that owns it, people outside that account cannot link, and for an App owned by a personal account only its owner can: then the link is not built and delivery 3 shrinks as in the other answer. The other answer: no linking, and the review kind is not built (delivery 3 shrinks to subscribing to `pull_request_review`, so Waiting on a review stays true); everything else of the desk is unchanged.
2. **Requests nobody has taken, for the people on "Who hears about requests".** Recommendation, built: my work holds only what is assigned to me; a new message or a late request on an untaken request still reaches the watchers through Needs you, as today. The other answer: open, untaken requests of the projects a person watches join their Next, and their due times their strip (a few hours more in delivery 1; the strip's bound of three then matters more).

## Verification

- **API end-to-end** (`apps/api/test/for-you-read.e2e-spec.ts`, `for-you-leaks.e2e-spec.ts`, and a new `for-you-desk.e2e-spec.ts`): each group's rule and its precedence (an issue blocked and waiting is Blocked; asking and blocked is Needs you with the fact); "once" across Needs you, my work and Moved; follow acts told on a work row; call 5; ideas by stage order and delivery; Done lately's seven days; Next's order; the cap and `older.work`; each fact line's data; each strip fact and its bound; `?project=` and the probe unchanged; the review branch (a request, its asker, its end by review, by removal, by close, by a newer `requested_reviewers`; the link and unlink; a login linked to someone else); the leak cases above; the EXPLAIN target.
- **MCP and CLI**: `mcp/tools.spec.ts` and `text.spec.ts` for every part and line; `packages/cli/src/groups.spec.ts` for the headings.
- **Web unit specs**: the words (`session/for-you-words.spec.ts`: every fact line, Plan, strip fact and the review act); the page (groups, Needs you's note, the cut and Show all, the visit keeping groups, an act in the pane changing the Status cell in place, the strip's two places, the scroll hold); the desk's row and the strip parts.
- **Browser flows** (`e2e/flows/for-you.spec.ts`), at 1440, 1920, 1100 with the pane and 390 × 844, light and dark: the groups and the strip drawn from a second person's acts and the person's own work; the pane walk with the clicked row held within a few pixels; Show all; at 390 the strip under Needs you and a tap to the issue's page; no sideways scroll, no cut word, no count; axe in both themes; reduced motion moves nothing.
- **Styleguide** (`e2e/styleguide/for-you/`): "For you: the desk" (each group, a Needs-you row with a fact line, an idea, a request, quiet rows, stacked under 720) and "For you: the strip" (each fact, soon, late, at 390), light and dark.
- **The owner sees it in the browser** (the `ui-check` skill) before it lands, against the prototype's C at 1440, 1920 and 390.

## Build order

Three deliveries, each one build, one review and one fix, each mergeable alone and leaving the product whole.

| Delivery | What the owner sees after it | Size (estimate) |
| --- | --- | --- |
| 1. The read: `work` and `coming` in `GET /me/for-you` (contracts, SQL, facts, the cap, call 5), `get_for_you`'s text and structured output, the CLI's headings, the leak cases, the EXPLAIN | his assistant and `wilco for-you` answer his work and what is coming; the page unchanged | about 1,600 lines |
| 2. The desk: the table, its groups and columns, Show all, the strip and its phone place, the widths, the pane's scroll hold, the visit per group, the styleguide, the flows, the guide page | For you as the desk | about 1,800 lines |
| 3. Reviews asked on GitHub (after open question 1): the link control's prototype first, `code_person` and the user authorization, `code_review_request` and the webhook with `pull_request_review`, the manifest, the review act in the read, the probe, the words, MCP and the foot line, the self-host page, the Code design's Privacy line | "Jan S. asked for your review on GitHub" in Needs you | about 1,400 lines |

1 comes first; 2 builds on its answer. **Between 1 and 2, `follow` keeps today's contents** (controller's call after the builder check): delivery 1 only adds `work` and `coming`, so today's page, the sidebar's mark and `get_for_you`'s follow part stay as they are and an issue may sit in both `work` and `follow` until 2. The "once" rule across Needs you, my work and Moved, call 4 and their e2e checks belong to delivery 2, which changes the server's `follow` and the web together. 3's webhook and tables can be built beside 2 and merge after 1. Without open question 1's yes, 3 is only the `pull_request_review` subscription.

## Left to the builder

The internal names of signals, functions and SQL fragments (the routes, tables, columns, fields and groups named here are fixed); the SQL's exact shape within the EXPLAIN target, provided each issue's place is decided once and every visibility filter is in SQL; the i18n ids; the exact words of the GitHub link dialog after the owner sees its prototype; the column widths within the rules above; the migration numbers (the next free ones at merge); the styleguide's samples beyond those listed; the order of a PR's commits.
