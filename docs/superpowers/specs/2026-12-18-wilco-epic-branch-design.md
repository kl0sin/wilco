# The epic's branch: what of an epic is in main, in its branch, on its way

**Inputs.** The approved prototype `.superpowers/prototypes/epic-branch/`, option **H5**, round 5 after the fixes of `.superpowers/sdd/epic-branch/review5-design.md` (`app.html?s=bp&opt=H5&st=mid|multi|two|ready|merged`, the epic page's row `app.html?s=epic&opt=H5&st=mid`, the set form `app.html?s=epic&opt=H5&st=set`; shots `.superpowers/sdd/epic-branch/shots/r5-H5-*`). The reviews of rounds 4 and 5 (`review-design.md`, `review-developer.md`, `review-lead.md`, `review5-design.md`) say why things are as they are. The code it reads from: `docs/superpowers/specs/2026-12-02-wilco-code-and-releases-design.md` and `apps/api/src/code/`; the epic page: `docs/superpowers/specs/2026-11-26-wilco-epics-design.md`. Plan: `docs/superpowers/plans/2026-12-18-wilco-epic-branch.md`.

## Why

The owner's team works with an epic's shared feature branch. Each child issue is done on its own branch and merged by a pull request into the shared branch; sometimes a commit is pushed straight to it. The shared branch goes into `main` by a pull request, sometimes several times while work continues. During the move from Jira to wilco they miss one view: on the epic, what of it is already in `main`, what is only in the branch, what is on its way, what is not in yet, and whether something slipped past the branch straight into `main`. His words (2026-12-18): "Brakuje nam tego, żebyśmy w Epicu widzieli, jakie zadania trafiły do wspólnej feature branch."

Business people and PMs use the epic page for progress and must not get branch details there: "Epiki mogą być istotne dla osób z biznesu czy PM… Ich interesuje postęp, nie branche." So the epic page gains one quiet row, and the developer's view is a page of its own.

He approved H5 on 2026-12-18: "fajnie to wygląda, mamy eleganckie kolorowe akcenty… Możemy działać."

## What changes, in one paragraph

wilco finds an epic's branch by the epic's key in a branch name, per repository the project uses, or a person sets it by hand. When the epic has one, its Code card gains one row, "The epic's branch", that opens a page of its own at `/issues/DSP-180/branch`. The page says, from what wilco already hears from GitHub: the branch and where it stands against `main`, a share of the epic's issues in `main`, only in the branch and not in yet, what needs someone's action (the branch's own pull request into `main` first, then pull requests on their way, branches without a pull request, pull requests closed without merging, issues with no code), and the history newest first, cut by each merge into `main`, with an issue that went straight into `main` on a line of its own, and folded, the commits on the branch that name no issue. One small table stores a branch set by hand; one column records which commits were first pushed to a branch.

## Goals

- A developer or lead opens one page and sees in five seconds what holds the epic back from `main`, who must act, and whether anything skipped the epic's branch.
- A lead sees what each merge into `main` took, and what came into the branch since.
- The epic page stays a page about progress: one row in the Code card, only when the epic has a branch, and nothing else new.
- A link to the page can be sent; Back works.
- Nothing new is read from GitHub: the page is built from the webhooks wilco already hears.

## Non-goals (v1)

- A branch graph with real git ancestry (parents of commits are not stored); merges of `main` back into the branch drawn; a branch merged into `main` without a pull request recognised.
- Reviews and their results (approved, changes requested), checks and CI state: wilco does not hear `pull_request_review` or check events.
- History from before GitHub was connected, or from before a branch was set by hand (no backfill, as everywhere in code).
- The page in MCP or the CLI; live updates while the page is open (code tables have no journal; the page reads again when its tab comes back, as Releases does).
- An epic's branch for a standard issue, or more than one epic branch per repository.
- A child issue's page naming the epic's branch (round 1 drew one line in its Code card; it is not part of the approved H5, so it is left out; see "Calls made while writing").
- Matching GitHub people to wilco people.

## Anti-goals (a failure even if it works)

- Anything new on the epic page beyond the one row: no empty box, no "Set the epic's branch" card, no state words in "Issues in this epic", no counts.
- The page saying an issue is in `main` or in the branch when it is not (a stale or guessed state worded as fact). Where the data cannot know, the page says less, never more.
- An issue that went straight into `main` shown under a heading that says otherwise (round 4's finding, fixed in H5).
- Orange anywhere on the page: nothing on it is "about to happen". The ready line is in ink with a check.
- A face beside a person who has nothing to do (review 5, I2).
- Totals or counts that grow with data ("5 issues in the branch"); a share is allowed, as the epic's "40% done" is.

## Constraints

- The epic page, the owner's words (brief, 2026-12-18): "On the epic page: nothing new except ONE row inside the Code card, "The epic's branch · <branch> · Last into main: #158 Thu" (one line per repository), shown only when the epic has a branch. No empty box ever. "Issues in this epic" unchanged."
- The page, the owner's words: "The page, top to bottom: the head (branch per repository, its pull request into main or "Last into main: … by …", a share line "44% in main · 22% only in the branch · 33% not in yet" with 0% parts hidden, main in ink); "Needs action" (the branch's own PR into main first, then on the way: open or draft PRs into the branch with who they wait for; "Has a branch, no pull request yet" with the branch and last commit; "Closed without merging"; "No code yet" only when nothing names the issue; faces only here, beside the person who must act; "✓ Ready to go into main: nothing holds #152 back." / "✓ Everything is in main. Nothing needs action."); "History, newest first" (lanes named main (ink) and the epic's branch (the epic's colour); stretches headed by each merge into main ("Into main with #158 · Thu by Piotr") and "Since #158, not in main yet" / "In the branch, waiting to go into main with #152"; rows key, title, one short state ("#145 into the branch on 16 Dec", "Pushed to the branch, no pull request · a91c3e2"); an issue merged straight into main on its own line "Straight into main with #139 · 14 Dec by Olek B." marked "Skipped the epic's branch"; "Branch started from main · 7 Dec"); folded "Commits that name no issue", each "in main with #158" or "only in the branch". Times as the app's relative words. A merge of main back into the branch is not drawn."
- Only data wilco already hears from GitHub; no new GitHub call, no new webhook event.
- The repo's UI rules (`CLAUDE.md` "UI rules", design system section 9); every string `$localize` or `i18n`.

## The owner's decisions (binding)

From the approval of H5 and the rounds before it (2026-12-18):

1. On the epic page: nothing new except ONE row inside the Code card, "The epic's branch · <branch> · Last into main: #158 Thu" (one line per repository), shown only when the epic has a branch. No empty box ever. "Issues in this epic" unchanged.
2. The row opens a page of its own (not a modal: the owner chose the page so a link can be sent and Back works), `/issues/DSP-180/branch`, with the app's crumbs "Dispatch › Issues › DSP-180 › The epic's branch" and a tab title naming the epic.
3. The page, top to bottom: the head; "Needs action"; "History, newest first"; folded "Commits that name no issue". The words are H5's (below).
4. Faces only in Needs action, beside the person who must act.
5. The lanes: `main` in ink, the epic's branch in the epic's colour. A merge of `main` back into the branch is not drawn.
6. The epic's branch is found by its key in the branch name, per repository. When none is found, the Code card's ⋯ menu offers "Set the epic's branch…" (a repository and a branch). The controller's default, not yet confirmed by the owner: anyone who may edit the epic may set it.

## Approaches considered

Five rounds of prototypes, each shown to the owner in the browser.

1. **Round 1: A, B, C.** A, "The epic's branch" as its own card on the epic page, a tree of four groups; B, a state at the right of each row of "Issues in this epic"; C, a git-style branch graph with rows beside it. Set aside: A was long and hard to read and sat above the issues, more important than they are; B put developer words in front of business readers ("B no"); C's look was liked but it was a large drawing on a progress page. The owner: show it only when a branch exists, beside the Code card, at the bottom.
2. **Round 2: D, E, F.** D, a compact horizontal graph card under the Code card; E, a fold in the Code card with a dense vertical graph and titles; F, a subway strip. The owner leaned to E (a git-like graph with the list beside it) but wanted readable lists, a "not in yet" list, commits pushed straight to the branch, and only a small row on the epic with the developer's view elsewhere.
3. **Round 3: G, a modal, or H, a page.** One row in the Code card opening either a wide modal (G) or a page of its own (H), each a graph on the left and grouped rows on the right. The owner chose the page (a link to send, Back works). Still not readable: a graph, a gappy table beside it and another table.
4. **Round 4: H2 or H3.** H2 one column: Needs action first, then the history graph cut into headed stretches; H3 the graph as a left spine with Needs action in a sticky rail. Three independent reviewers (developer, lead, design) all picked H2: at 1366 to 1440 H3's rail squeezed the history until its state column broke, and each rail item took four or five lines. Their common findings went into H2: the skipped issue on its own line on `main`, the branch's own pull request first in Needs action, one meaning of "merged", named lanes, words that say who must act.
5. **Round 5: H5, picked.** H2 made to belong to the epic, because the owner found the page dull ("smutny"): the epic's colour on its lane, faces beside who must act, a share line in the head, positive "Ready to go into main" and "Everything is in main" lines, mono chips for short SHAs, the app's relative times. One independent design review; its fixes (faces only in Needs action, the share naming "not in yet" with 0 % parts hidden and `main` in ink, times in the app's words, "On the way" left out of History, the skip note left out of Needs action, no section fade, no chip on long branch names) are in the approved look.

## Words

- **The epic's branch**: per repository, the one branch the team merges the epic's issues into. Found by the epic's key in its name, or set by hand.
- **Into main**: a pull request from the epic's branch into the repository's default branch (`code_repository.default_branch`; `main` when GitHub has not said). "Merged" is never used alone for a child's merge into the branch: that is "into the branch".
- **A child**: a live standard issue whose parent is the epic (epics design: same project).
- **Skipped the epic's branch**: a child whose pull request was merged straight into the default branch, and that has no pull request merged into the epic's branch in that repository.

## What the person sees

The exact words are H5's, in `.superpowers/prototypes/epic-branch/app.js` (`readPage`, `needRows`, `needsBlock`, `stretches`, `stateWords`, `spine`, `looseFold`, `branchShare`, `gRow`, `setBranch`); times are always the app's relative words (`relativeTime`, and `sentenceTime` where a day takes "on": "#143 into the branch on 16 Dec").

### The epic page: one row

Inside the epic's Code card, under its head, one row when the epic has a branch in at least one repository the project uses (prototype `gRow`, review shot `shots/review5-design/epic-H5-mid-1440-light.png`): the branch glyph and **The epic's branch**, the branch name in mono, then one state, at the right before an arrow:

- an open pull request into main: "#152 into main, open"; a draft: "#152 into main, draft";
- else the newest merge into main: "Last into main: #158 yesterday" (`sentenceTime`: "Last into main: #158 on 16 Dec");
- else "Not into main yet".

With two repositories, one line per repository, each with its repository's name after the branch. The whole row is one link to `/issues/DSP-180/branch` (a real anchor: ⌘-click and middle click open a tab); only the label is underlined on hover, and the arrow sits inside the card (review 4, finding 11). The row sits in the card in both the folded and the open card, and in the card's empty head ("No code yet.") too, which a branch set by hand that names no issue gives. With no branch, no row.

The Code card's head gains a ⋯ button ("More for Code", 24 × 24 at least) on an epic, for a person who may edit it, when at least one repository the project uses has no epic branch found or set, or a branch was set by hand (so it can be changed). Its one item: "Set the epic's branch…". It opens a small form inline in the card under the head (prototype `setBranch`, `st=set`): "The branch your team merges this epic's issues into.", **Repository** (a select of the repositories the project uses), **Branch** (a select, below), Cancel and **Set the branch** in ink ("Saving…" while busy). Saved: the toast "The epic's branch is `feature/offline-sync` in dispatch-web", the form closes, the row appears, focus goes to the row. Cancel puts focus back on ⋯. A refusal is said under the form in the settings' words.

The Branch select offers, newest first, the base branches of pull requests in that repository that name an issue of the epic's own project, other than its default branch (wilco keeps every pull request, but not every branch: a branch that names no issue is not stored, so these are the branches wilco can know the team merges into). Only the project's own: a repository another project shares never tells this project's readers that project's branch names (review of the build, B2; privacy wins over this sentence's first wording, "every base branch in the repository"). The set takes only an offered branch, or the one already set. With a branch already set there, its first option is "Find it by the key" (which clears the setting) and the set branch is selected. With nothing to offer: "No branch to offer yet. A branch shows here once a pull request goes into it." and no Set button.

### The page `/issues/DSP-180/branch`

The app's page, wide width, with the app's page header (shots `r5-H5-mid-1440-light.png`, `r5-H5-multi-1440-light.png`).

**The head.** Crumbs "Dispatch › Issues › DSP-180 › The epic's branch" (the project, the issue list, the epic, then the page, `aria-current`). A kicker line: the epic's type glyph, the key in mono, the epic's title. The h1 "The epic's branch". Then the branch: when every repository uses the same name, the name once in mono, and with one repository its state beside it; with two, one line per repository, its name first, then its state (review 4, finding 12). The state:

- an open pull request into main: "#152 into main · opened 2 hours ago · waiting for Anna K.'s review" (several reviewers joined as a list; none: "#152 into main · opened 2 hours ago"; a draft: "#152 into main · draft, opened yesterday");
- else the newest merge: "Last into main: #158 merged 22 hours ago by Piotr";
- else "No pull request into main yet".

Under it the share line (prototype `branchShare`): a 220 px bar, `main` in ink (`--text`), only in the branch in the epic's colour, the rest the track; then "**44%** in main · **22%** only in the branch · **33%** not in yet", a part at 0 % left out. Its words for a screen reader are the same sentence. The share's rule is the epic share's: `floor(100 × part / n)`, a part above zero never shows 0 % (it shows 1 %), 100 % only when every counted child is in `main`.

**Needs action** (h2, one card, list rows in the History's columns so keys, titles and states line up; review 4, finding 10). Per repository when there are two (a small heading with the repository glyph and name; "Nothing needs action here." for one with none), and a last group "No code in any repository". Order: the branch's own pull request into main first, then open, draft, has a branch, closed without merging, code outside the epic's branch, no code yet. Rows (glyph, key, title linking to the issue, state):

- the branch's own pull request: the pull request glyph in its state, "#152" in mono, "The epic's branch into main", "**Waits for Anna K.'s review**" (or "**Open, no reviewer asked**");
- an open pull request into the branch: "**Waits for Tom R.'s review** #146" (or "**Open, no reviewer asked** #146");
- a draft into the branch: "**Draft** · [face] Tom R. #147" (the child's assignee);
- a branch with no pull request: "**Has a branch, no pull request yet** · `feature/dsp-225-two-edits` · last commit 21 hours ago · [face] Tom R." (the branch name plain mono, no chip);
- a pull request into the branch closed without merging, and no other: "**Closed without merging** · [face] Piotr #144";
- the child's own code goes elsewhere in that repository (standing **outside**, below): "**Code outside the epic's branch** · #212 into develop · [face] Jan S." (", open", ", draft" or ", closed without merging" after the base when not merged), or "· a3f9c1e on main, no pull request" for a commit with no pull request. Added after the review of the build (I1): such a child was named but had no row, and the page said "Ready" beside a share with "not in yet";
- nothing names the child in any repository the project uses: "**No code yet:** nothing names it · [face] Maja W." ("nobody assigned" with no face when it has no assignee).

The face (18 px, the app's face part) is the child's assignee, a wilco person, beside their name. A reviewer is a GitHub person and is named without a face (see "What the data lacks", 1). Under the rows, per repository:

- when the branch's pull request into main is open, no child row of that repository is left (and, with one repository, no "No code yet" row), and no counted child is left with neither a part nor a row (a child whose code is only in a repository without the epic's branch): "✓ Ready to go into main: nothing holds #152 back." in ink with a check icon, never orange;
- with no row at all, every counted child in `main` and none left without a part: "✓ Everything is in main. Nothing needs action.";
- with no row otherwise: "Nothing needs action."

A child that skipped the branch is never a Needs action row (review 4: nobody can act on it); History shows it.

**History, newest first** (h2, one card; per repository with its small heading when there are two). At the top the two lanes named once: "main" (ink) and, with the epic's glyph in its colour, "the epic's branch" (the epic's colour, `epic_color`, its tag's token). The lanes are drawn in the row's leading gutter (40 px), CSS and small SVG joins, as in the prototype's `spine`. Then headed stretches, newest first:

- the newest: "In the branch, waiting to go into main with #152" when the branch's pull request into main is open; else "Since #158, not in main yet" after a merge; else "In the branch, not in main yet". Drawn only when it has rows or a pull request into main is open;
- each merge into main: "Into main with #158", under it "22 hours ago by Piotr", an ink dot on `main` with a join from the branch; under it the children it took;
- each skip, at its own time: "Straight into main with #139", under it "14 Dec by Olek B.", an ink dot on `main`, and one row, the child, with "**Skipped the epic's branch**";
- last: "Branch started from main", under it "7 Dec" (and " · deleted after the last merge" when GitHub deleted it after a merge into main, " · deleted" when nothing of it merged).

Rows: key, title linking to the issue, and one short state: "#145 into the branch yesterday", "#143 into the branch on 16 Dec", or "Pushed to the branch, no pull request · `a91c3e2`" (the short SHA in a mono chip). Open and draft pull requests are not in History (they are in Needs action; review 5, M5). No faces in History.

**Commits that name no issue**, folded under the history in the same card (the app's disclosure), one row each: a commit glyph, the short SHA in a chip, the first line as plain text (a key in it links nothing), then "**in main with #158**" or "**only in the branch**" · the author's name, the time. Not drawn when there are none.

**Sizes and states.** At 390 the rows are the list's two-line rows (state under the title), the lanes stay in the gutter, nothing scrolls sideways; at 1920 the state column takes a share of the width so rows do not leave a third empty (review 5, M6). The page's entrance is the app's page enter; no section fade. While it reads, the page header and two cards' skeleton rows hold their room. A failed read: the app's error state with Try again. Any 404 from the read (not an epic, a deleted epic, an Ideas project's issue, a key the reader may not read) and an epic with no branch: the page replaces its address with the issue's own (`/issues/DSP-180`), and the issue page says what it says today (the issue, its deleted state, or not found). A sent link lands where there is something to see, and Back does not loop.

The tab title: "DSP-180 · The epic's branch – wilco".

## What wilco knows, and what the page does about what it does not

What is there: every pull request of every repository wilco hears, with its head and base branch, state, draft, opened, merged and closed times, merger and requested reviewers (logins), and merge commit SHA; the links from issues to branches, commits and pull requests by key; for a branch that names an issue (the epic's branch, named with its key, is one) every commit of every push, with when it was pushed.

1. **Reviewers have no face.** GitHub people are names and logins only, never matched to wilco people (code design, "Privacy"). The page names the reviewer ("Waits for Tom R.'s review", the newest commit author name for that login, else the login) without a face. The faces in Needs action are the children's assignees, who are wilco people.
2. **Review state is what the last `pull_request` event said.** wilco does not hear reviews. GitHub drops a reviewer from the requested list once they review, and wilco learns it at the next `pull_request` event of that pull request. So "Waits for Tom R.'s review" may stay after Tom reviewed until the next push, and "Open, no reviewer asked" also means "a review was given and nobody is asked now". The Code card has the same limit; the page says no more than it.
3. **Commits brought into the branch from elsewhere.** A push to the epic's branch carries every commit new to it: the commits of a child's merged pull request, and, after a merge of `main` back into the branch, `main`'s commits. `main`'s commits that name no issue are not kept when pushed to `main` (unless an environment reads `main`), so wilco cannot tell them apart afterwards, and they would fill "Commits that name no issue". GitHub's push payload marks each commit `distinct` (not pushed before anywhere); wilco starts keeping that mark per branch and commit (`code_branch_commit.first_push`). The fold lists only commits first pushed to the epic's branch. Commits heard before this column existed carry no mark and are listed (a known limit, gone with time).
4. **Which merge into main took what.** No commit ancestry is stored. A child's merge into the branch (its pull request's `merged_at`), or a commit's push to it (`code_branch_commit.pushed_at`), went into `main` with the first pull request from the branch into the default branch merged at or after it. This holds because GitHub merges a pull request's head as it is at the merge. A merge into `main` without a pull request is not seen: what it took shows as "only in the branch" until a later pull request into `main` merges.
5. **Where the branch started.** wilco knows when it first heard of the branch (`code_branch.created_at`), not where it forked. "Branch started from main · 7 Dec" uses that day; for a branch set by hand with no stored row, the first pull request into it. For a branch older than the GitHub connection it is the first push wilco heard.
6. **A branch set by hand that names no issue.** Until it is set, wilco kept only its commits that name an issue, and maybe no row at all. Pull requests into it were kept, so the children's merges and pull requests show in full; commits that name no issue show only from the setting on. The webhook keeps every commit of a set branch from then on, as it does for an environment's branch.
7. **Children still in Jira, and keys.** A child whose code names a Jira key, or no key, links to nothing: its commits on the branch show under "Commits that name no issue", and it reads "No code yet". The page is as accurate as the keys in branch names, pull request titles and commit messages (told to the owner, who agreed).
8. **Before the connection.** No backfill: pull requests merged before GitHub was connected are not known. An epic whose branch started earlier shows only what was heard since.
9. **A follow-up pull request of a child already partly in the branch.** The first standing that holds wins, so a child with a merged pull request or a commit pushed to the branch reads "in the branch", and a newer pull request for the same child, open and waiting for a review, shows nowhere: not in Needs action, not in History. Its own issue's Code card still shows it.
10. **A child branch merged on a laptop with a fast-forward.** Merged into the epic's branch without a pull request and without a merge commit, the child's commits reach the branch as "pushed before" (GitHub's `distinct` is false: they were pushed to the child's branch first), and the page counts only commits first pushed there. So the child reads "Has a branch, no pull request yet" (or has no row) and "not in yet", though its code is in the branch. A local merge that makes a merge commit is counted (its message names the child's branch).

## How the page decides (the read)

All in one read, `epicBranch(db, epicId)` in `apps/api/src/code/epic-branch.ts`, from the repositories the project uses now (`usedRepositories`).

**The epic's branch per repository.** A branch set by hand for that repository wins. Otherwise, among the stored branches of that repository linked to the epic by their name (`code_issue_link.source = 'branch_name'`), the one that is the base of the most pull requests, then the one first heard; a deleted one counts (an epic merged and done keeps its page). A repository with none has no part on the page.

**A child's standing in a repository** (the first that holds wins). Only a child's own pull requests count: a pull request whose head is the epic's branch (its way into `main`, whose title or body often lists the children's keys) or the default branch (a sync) is never a child's, whatever it names, nor is such a pull request's merge commit (a squash may list the children).

1. **in**: a pull request naming the child, base the epic's branch, merged. Its time is the newest such `merged_at`.
2. **pushed**: a commit naming the child, first pushed to the epic's branch (its row there is the first seen for that commit, and `first_push` is not false), not a pull request's merge commit, and not a copy of a commit on another stored branch (same author, first line and author time: a rebase merge, `issueCode`'s rule). Time: its `pushed_at`.
3. **skipped**: a pull request naming the child, base the default branch, merged. Time: its `merged_at`.
4. **way**: a pull request naming the child, base the epic's branch, open or draft (the newest).
5. **branch**: a stored branch linked to the child by its name, not deleted, with no pull request from it (the newest by last commit).
6. **closed**: a pull request naming the child, base the epic's branch, closed without merging.
7. **outside**: the child's own code goes elsewhere in this repository: its newest own pull request into another branch (open into the default branch included), else its newest commit first seen on another branch than the epic's, not a merge commit and not a copy (pushed straight to `main`, or on a branch whose name has no key). `branchName` is the pull request's base or the commit's branch. Added after the review of the build (I1).
8. Nothing of the above in this repository: the child has no part here.

A key only in a pull request's body counts as everywhere in code. A pull request into the epic's branch that names no issue is not shown (its commits name no issue and show in the fold if pushed first there; a merged one's merge commit does not).

**In main.** For **in** and **pushed** rows, the merge into main that took it (rule 4 above): `inMain` is that pull request's number, or null.

**The share** counts the epic's live children, except a child in a done category with nothing in any of the epic's repositories (it needed no code; otherwise the share never reaches 100 % and "No code yet" never clears). Each counted child is placed by its least advanced repository among those where it has a part: in `main` (in or pushed with `inMain`, or skipped), only in the branch (in or pushed without `inMain`), else not in yet. A child with no part anywhere is not in yet.

**No code yet** rows: counted children that are not done and that nothing of their own names in any repository the project uses (`named` leaves out a pull request whose head is the default branch or the epic's branch there, and such a pull request's merge commit, as the standings do; review of the build, B1). A child whose code is only in repositories where the epic has no branch has no row and counts as not in yet (a known limit).

**Commits that name no issue**: commits on the epic's branch first pushed there (as for **pushed**), with no `code_issue_link` at all, not a pull request's merge commit, not a copy of a commit on another stored branch (a rebase merge's copy, as above), and not git's or GitHub's merge of the default branch ("Merge branch 'main' into …", "Merge remote-tracking branch 'origin/main' into …", first line only). Newest first, at most 100; `inMain` as above.

## What is stored

Migration `0043_epic_branch` (the next free number when built):

- `epic_branch`: `issue_id` (the epic, references `issue`), `repository_id` (references `code_repository`), `branch` (text, 1 to 255), `set_by` (references `user`), `set_at` (timestamptz, default now); primary key (`issue_id`, `repository_id`). The app role may select, insert, update and delete it (0001's pattern, named columns). A deleted epic's rows stay, as every row a delete leaves alone (deleted issues design), and keep working while it is deleted: its branch keeps storing the commits pushed to it, which nothing shows meanwhile (the read and the choices answer a deleted epic as missing, and no MCP tool reads an epic's branch). A restore (the delete's Undo included) then finds the setting and every commit as if nothing had happened. Deleting the rows, or ignoring them while the epic is deleted, would make an Undo lose a branch set by hand or the commits pushed meanwhile (minors round 3, fix round).
- `code_branch_commit.first_push boolean` (null for rows written before), written from the push payload's `distinct`.

Nothing else: the page is a read over the code tables. `db.types.ts` regenerated and committed.

The webhook (`webhook.ts`, `push`): `pushPayload`'s commits gain `distinct` (default true); a branch that some epic has set by hand keeps every commit, as an environment's branch does; `code_branch_commit` rows carry `first_push`.

## API

`packages/contracts/src/code.ts` gains, under "The epic's branch":

- `codeEpicBranchSchema`, the answer of `GET /api/v1/issues/:key/epic-branch` (every reader of the issue; 404 `issue_not_found` for a deleted issue, an Ideas project's issue or a standard issue, as the code read is): `repositories` (each: `repository` full name, `branch`, `found: 'key' | 'hand'`, `deleted`, `startedAt` or null, `defaultBranch`, `intoMain` (the open or draft pull request from the branch into the default branch, or null: `number`, `state`, `url`, `openedAt`, `waitingFor` actors), `merges` (merged pull requests from the branch into the default branch, newest first: `number`, `url`, `mergedAt`, `mergedBy` actor or null), `parts` (each child's part: `key`, `standing` of `in | pushed | skipped | way | branch | closed | outside`, `at`, `pullRequest` (`number`, `state`, `url`, `waitingFor`) or null, `commit` (`sha`, `url`) or null, `branchName` or null, `inMain` number or null), `loose` (`sha`, `firstLine`, `author` actor, `at`, `url`, `inMain`)), `epic` (`key`, `title`, `color`, and its project's `key` and `name` for the crumbs), `unbranched` (the repositories the project uses that have no epic branch, for the ⋯ menu), `children` (every live child, in the epic list's order: `key`, `title`, `done` boolean, `named` boolean (something in any repository the project uses names it: "No code yet" is a child with `named` false), `assignee` as `personRefSchema` or null), and `connected` (false when the project uses no repository: the web then draws nothing). The API answers data; the web builds the words and the share.
- `codeEpicBranchSetSchema`, the body of `PUT /api/v1/issues/:key/epic-branch`: `{ repository: string (full name), branch: string | null }` (null clears the setting). Answers `codeEpicBranchSchema`.
- `codeEpicBranchChoicesSchema`, the answer of `GET /api/v1/issues/:key/epic-branch/choices`: per repository the project uses, its name, the set branch or null, and the offered branches (base branches of its pull requests other than its default branch, newest first, at most 50).
- No summary route. The epic's Code card row comes with the epic's code: `GET /issues/:key/code` of an epic in a project that uses a repository answers `epicBranch` (`codeEpicRowSchema`: per repository with a branch its name, `found`, its pull request into main (`number`, `state`) and its newest merge (`number`, `mergedAt`); `unbranched`), so the card is drawn once, with its row, and the epic page asks for nothing else (review of the build, I3). The page `/issues/:key/branch` keeps its own full read.

`PUT` refusals: 422 `validation_failed` with `repository: 'not_used'` (a repository the project does not use) or `branch` (empty, over 255, a space or `..`, the repository's default branch, or `not_offered`: a branch the choices do not offer, unless it is the one already set; the same answer for another project's branch and a name nobody uses); 409 `archived` in an archived project; 403 as for any update.

## Permissions and privacy

- Read: every reader of the epic, through the issue's own rules (`readerIssue`), as the issue's code. Children are in the epic's project, so a reader of the epic reads them.
- Set or clear: the `update` ability on the epic (project Members and above; an archived project refuses), the controller's default the owner has not confirmed. Audited as `epic_branch_set` (`audit_log`, ids and the branch name only), not in `CONFIG_ACTIONS`; no Activity line on the epic (the audit log keeps who set it).
- The page shows commit first lines, branch names, pull request numbers and GitHub people's names to every reader of the project, as the Code card does, also to people who cannot open the repository on GitHub. Nothing new is learnt about a project the reader cannot read.
- `code-leaks.e2e-spec.ts` gains the new read and the set: a reader of another project gets 404, a Viewer may read and not set.

## Testing

- API unit: the standing order, `inMain` by time, the share's least-advanced rule and its rounding, the merge-of-main first line, as pure functions over rows (`epic-branch.spec.ts`).
- API e2e (`epic-branch.e2e-spec.ts`, deliveries through `test/support/github.ts`): found by key, the most-based branch winning, set by hand and cleared, two repositories; each standing; the skip never under a merge; a merge of `main` into the branch keeps `main`'s commits out of the fold (`distinct: false`); a set branch's commits kept from the setting on; refusals and the audit row; the leaks.
- Web unit: the words (`epic-branch-words.spec.ts`), the page, the row, the menu and the form.
- Flows (`e2e/flows/epic-branch.spec.ts`, its own stamped project and deliveries): the row opens the page, crumbs and Back to the row, a child opens; Needs action and History in the mid state; set by hand from the menu; axe light and dark; 390 without sideways scroll.
- Styleguide: the row, the menu and form, the share line, a Needs action row, a History stretch, in the `code` category.

## Calls made while writing (the owner may overrule)

- **Who may set the branch**: anyone who may edit the epic (the controller's default, unconfirmed).
- **Reviewers are named without a face**: wilco never matches GitHub people to wilco people. Faces stay for the assignee rows. Adding a mapping (a person saying "this GitHub login is me") would be a feature of its own.
- **Which branch, when several name the key**: the base of the most pull requests, then the first heard; a deleted one still counts.
- **Done children with no code** are left out of the share and of "No code yet".
- **A child in two repositories** counts by its least advanced part (H5's prototype counted the most advanced): "in main" means all of its code is.
- **A commit that names only the epic, or an issue outside the epic,** is not in "Commits that name no issue" (it names an issue); it is not on the page.
- **`first_push`**: a new column so a merge of `main` into the branch does not fill the fold; rows from before are listed.
- **The Branch select** offers the base branches of pull requests, not every branch (wilco does not keep every branch); "Find it by the key" clears a setting; no Activity line, an audit row.
- **No page without a branch**: the address goes to the epic's page.
- **Into main means the repository's default branch** (`main` when GitHub has not said).
- **A child's page stays as it is**: round 1's line in its Code card ("the epic's branch" after the base branch) is not built; the base branch in mono already names it.
- **"Open, no reviewer asked"** kept from H5 though it may also mean a review was given (see "What the data lacks", 2).

## What is left to the builder

The component split of the page; the SQL shape of the read (one statement or a few); the lanes' CSS and SVG, taken from the prototype's `epic.css` (`.h5`, `.s-gut`, `.vn`, `.vc`) onto the app's tokens; the skeleton's rows; the exact column shares at 1920; migration number; where the ⋯ menu's code lives (the Code card gets an optional menu input).

## Known limits (v1)

Reviews and checks are not heard; a rebase merge into the branch is recognised by its copies only when the child's branch was stored; no ancestry (a merge into `main` without a pull request is not seen; "Branch started" is when wilco first heard it); no backfill, and a branch set by hand has its unnamed commits only from the setting; commits heard before `first_push` existed can show in the fold after a merge of `main`; Jira keys and unkeyed work link nothing; a child whose code is only in repositories without an epic branch counts as not in yet; no live updates; not in MCP or the CLI.
