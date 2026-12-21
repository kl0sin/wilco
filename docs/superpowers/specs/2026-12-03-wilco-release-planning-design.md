# wilco release planning: design addendum (2026-12-03)

**Inputs.** The research `.superpowers/sdd/release-planning/research.md` (concept B); the prototype `.superpowers/prototypes/releases-plan/` (`app.html`, `app.js`, `app.css`, `notes.md`, `shots/`), which the owner approved on 2026-12-03. The prototype is the visual reference, except for the width (below). Where the research's concept B and `notes.md` differ, `notes.md` and the owner's answers win: by environments the plan wins, not the fact; the share bar has no "on staging" part; history uses `field_changed`, not a new `issue_event` kind. This addendum changes `2026-12-02-wilco-code-and-releases-design.md` ("Releases", "The release page", "Cutting and filling a release", "Releases without environments"); the parts it does not name stay as written there. Plan: `docs/superpowers/plans/2026-12-03-wilco-release-planning.md`.

## Intent

A team names its next release, gives it a target date and puts issues in it before they are Done. It sees how far the release has got from a share bar and three groups of rows, with no counts. It also plans later releases. A team that never plans sees what it sees today: what is Done (by Done) or what reached staging (by environments) joins the next release by itself. Code never moves an issue between planned releases. When the code says an issue goes out with another release, wilco shows the evidence and a person confirms.

## The owner's decisions

- **Concept B.** The next release is always a stored row. Later releases can be planned. Issues join by plan or by fact.
- **Progress** is the epic's share bar only, with floored percentages. Rows are grouped Not started, In progress and Done. There are no counts.
- **The plan wins.** The owner warned that wilco may read the code wrongly, or an issue may carry stray references, so what wins, when and where needs care. Code never moves an issue between planned releases. Code evidence only suggests (branch, pull request, commit message, and how it matched), and a person confirms with Move or Keep.
- **Unfinished work at Ship or Cut** goes through a dialog like End sprint. "Move to <next>" is preselected, and the other choice is "Take out of any release".
- **The prototype's defaults he accepted** (the answers to `notes.md`'s questions):
  1. By Done there are no code suggestions.
  2. Weak matches are shown, marked "This may be a stray reference".
  3. Move is still offered after the release has shipped.
  4. The risk word shows from two calendar days before the target.
  5. "Take out of any release" at Ship returns issues to normal, so they join again by fact.
  6. The command row reads "Add DSP-247 to a release…".
  7. An assistant may answer a suggestion through MCP.
  8. "Add the epic's issues" leaves issues planned elsewhere where they are, and names them.
  9. By environments, one release is open at a time.
- **Width.** On approving he added that the page should use its whole width, or be laid out so nothing is pinned to the left edge with a lot of empty space on the right. The prototype's Releases page caps its column at 1008 px, which leaves empty space at 1440 and more at 1920. The built page does not (see "The Releases page").

## The data model

### A release's states

`planned` → `open` (by environments only) → `shipped`. The state is derived, never stored:

| State   | Condition                                 |
| ------- | ----------------------------------------- |
| planned | `cut_at is null`                          |
| open    | `cut_at is not null and shipped_at is null` |
| shipped | `shipped_at is not null`                  |

- **Cut and Ship update the row; they no longer insert one.** "Cut 2.5" (by environments) sets `cut_at`, `cut_by`, `cut_from_id`, `ships_to_id`, `from_sha`, `to_sha` and `to_branch` on the planned row, which then grows and ships by itself as today. "Ship 2.5" (by Done) sets `cut_at`, `cut_by` and `shipped_at` to the same moment, as today's cut by Done does.
- **The open-release index** becomes `where cut_at is not null and shipped_at is null`. It still allows one open release per project.
- **`cut_at` loses its `default now()`.**

### The next release

The next release is the planned row with the oldest `created_at` (then `id`). Every delivery project has exactly one at all times. Three places create it, by the name rule:

- the migration, for every existing delivery project;
- project creation, for a delivery project (ideas projects have no releases);
- every Ship or Cut, when no planned row is left after it.

There is no `position` column, so planned releases are ordered by creation. A later release becomes next when the one before it ships or is cut.

### Names

The rule is unchanged (`nextReleaseName`: 2.3.1 becomes 2.4, the first release is 1.0). It now applies to the newest release in this order: planned releases by `created_at`, otherwise the newest cut release by `cut_at`. Taken names are skipped. "Plan a later release" after 2.7 proposes 2.8.

- **Renaming** is allowed while a release is planned. The address changes, and the old address answers 404. The web navigates to the new address itself.
- **Duplicates** are refused with 409 `release_name_taken`.

### Target

- `target_date date` (nullable) and `target_set_at timestamptz` are set together. Clearing the target clears both. Changing it resets `target_set_at`.
- The target can be edited while the release is planned.

### How an issue is in a release

`code_release_issue` keeps `issue_id unique`, so an issue is in at most one release. It gains `added_by` (the person), `from_release_id` (where it was before) and `epic_id` (added with that epic's issues). `added` widens to five values:

| `added`   | What it means                                                                                                                       | The row's word                                                                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `planned` | A person put it here (the picker, the adder, the command menu, MCP `set_release`, "Add the epic's issues")                       | "planned", or "added after the target was set, Thu" when `added_at > target_set_at`, or "added with Offline stops" with `epic_id`, or "moved from 2.6 by you" with `from_release_id` |
| `cut`     | It joined by fact at Ship or Cut. Old rows keep this value.                                                                         | by Done: "joined when Done Fri" (`resolved_at`); by environments: "joined on staging Fri" (the arrival)                                                                                   |
| `after`   | It joined the open release by fact after the cut (today's growth)                                                                   | "joined on staging Fri"                                                                                                                                                                    |
| `moved`   | A person or an assistant answered a code suggestion with Move                                                                       | "moved from 2.6 by you · on staging"                                                                                                                                                       |
| `carried` | Ship or Cut moved it here as unfinished work                                                                                        | "moved from 2.5 at its ship" (by Done), "moved from 2.5 at its cut" (by environments)                                                                                                     |

The words for the next release's computed fact set, which has no stored row yet, are the same as for `cut`.

"by you" names the person, or "you" when the person is the reader. By environments, "· on staging" (the `cutFrom` name) follows when the code is there.

### Joining by fact stays computed until Ship or Cut

`doneSet` and `cutSet` stay queries, as today. The next release's scope is its stored rows plus the fact set:

- by Done, the Done issues;
- by environments, those on `cutFrom` and not on `shipsTo`.

The fact set takes only issues with no row in any release and no exclusion, and leaves out epics and deleted issues. Ship or Cut writes the fact set as `cut` rows. Today's semantics are unchanged:

- An issue reopened before Ship leaves the fact set.
- A deleted issue drops out, and a restored one comes back.
- The issue write path is untouched, and the migration backfills nothing.

**2026-12-21:** a Done customer's request joins the by-Done fact set only when code names it (a merged pull request, or a commit naming it on the default branch or on an environment); a plan puts it in as any issue, and the work that fixes it joins as before. See `2026-12-21-wilco-cs-solved-when-shipped-design.md`, "Releases: a request joins by code or by plan".

A planned row is different: an issue reopened while planned stays planned. While a release is open, `grow` in `arrivals.ts` adds the fact set to it as `after` rows, as today.

### The take-out rule

A person takes an issue out of a release in any of these ways: the row's menu "Take out", the picker's None, the command menu's "No release", `set_release(…, null)`.

- The row is deleted and a `code_release_exclusion` row is written, so the issue does not join again by fact.
- Planning the issue into any release deletes the exclusion.
- **The one exception** is Ship or Cut's "Take out of any release". It deletes the rows and writes no exclusion, so those issues join again by fact.
- Only rows of a planned release can be taken out. Open and shipped releases are a fact.

### Suggestions and the keep rule

These come only by environments. See "Plan versus fact" for when they appear.

- `code_release_suggestion` holds: `issue_id`, `to_release_id`, `strength` (`strong` or `weak`), `evidence` (jsonb, a snapshot), `first_seen_at`, `answer` (`move`, `keep` or null), `answered_by`, `answered_at`, and `answered_via` (`session` or `token`, with the client's name).
- It is unique on `(issue_id, to_release_id)`. Cut does not change the row's id, so a suggestion made while 2.5 is planned keeps pointing at 2.5 when it is open and after it ships. The words change with 2.5's state (the prototype's `sugSay`):
  - strong, planned: "Planned for 2.6, but its code is on staging. Cutting 2.5 takes the code, not the issue." (until 2026-12-07 "…, so cutting 2.5 takes it.", which read as if the cut took the issue; the plan wins);
  - strong, open: "Planned for 2.6, but its code is in 2.5, which ships to production next.";
  - strong, shipped: "Planned for 2.6, but its code went out with 2.5.";
  - weak, planned: "Planned for 2.6. A commit on staging names it, so cutting 2.5 would take that commit.";
  - weak, open: "Planned for 2.6. A commit in 2.5 names it.";
  - weak, shipped: "Planned for 2.6. A commit that went out with 2.5 names it."
- **Keep** sets `answer = 'keep'`. The suggestion asks again only when a branch or pull request naming the issue is first seen after `answered_at`: a `code_issue_link` row with `branch_id` or `pull_request_id` and `first_seen_at > answered_at`. The suggestion is then set back to pending with the new evidence. `issue_environment` keeps only the first arrival, so it cannot decide what is new; `code_issue_link` can. A new commit message alone never asks again.

## Plan versus fact, per mode

| Situation | By Done | By environments |
| --- | --- | --- |
| An issue planned for a release | Stays there. Nothing moves it. | Stays there. Nothing moves it. |
| An issue in no release (and not excluded) becomes Done / reaches `cutFrom` | It is in the next release's fact set. It is written at Ship as `cut`. | It is in the next release's fact set, written at Cut as `cut`. While a release is open it joins it as `after` instead. |
| An issue planned for the next release becomes Done early | Stays, in the Done group | n/a |
| An issue planned for a later release is Done or on `cutFrom` | Stays, and nothing is suggested: no fact says what went out, and a merge into main is not a release | Stays. A suggestion "Move to 2.5" / "Keep in 2.6" appears (below). |
| Ship / Cut with planned rows not Done / not on `cutFrom` | The dialog: Move to the next release (preselected) or Take out of any release | The same dialog, as the Cut dialog |
| Production gets the cut | n/a | The release ships by itself, as today |

**When a suggestion appears.** `suggest(trx, issueIds)` writes it. Three things call it:

- arrivals, when an issue reaches `cutFrom`;
- `set_release`, when an issue is planned into a release;
- Ship or Cut, for the issues it moves.

It writes or reopens a suggestion when all of these hold:

- the project releases by environments;
- the issue is in a planned release P;
- P is not the target T. T is the open release if one exists, otherwise the next release.
- the issue is on `cutFrom` and not on `shipsTo`.

With a release open, even an issue planned for the next release gets one, because promotion is wholesale and its code ships with the open release.

**When a suggestion shows.** It shows on T's page, on P's page and in the issue's Details while all of these hold: it is pending, the issue is not deleted, and the issue is in a release other than T. Moving the issue into T by hand ends it. Taking the issue out deletes its pending suggestions. Moving it from 2.6 to 2.7 by hand keeps it, and it then reads "Planned for 2.7".

A kept suggestion shows as one line under P's Issues card: "DSP-247 stays in 2.6: kept by you, though its code is on staging." In the issue's Details, under "From the code", it reads: "Kept in 2.6 by you, though its code is on staging. A new branch or pull request naming DSP-247 would ask again."

**What counts as evidence.** The snapshot is built from the issue's `issue_environment` row on `cutFrom` (`sha`, `how`, `pull_request_id`) and its `code_issue_link` rows. It has three kinds:

- the key in a branch name (`feature/dsp-247-driver-breaks`);
- a pull request from that branch (#141, merged into main Mon 14:10 by Jan S.);
- the commit on `cutFrom`'s branch, with how it matched (its merge commit, a branch commit, the key in its message, "(#141)" in its message, a promotion), and its message's first line. When the code came to `cutFrom` by promotion (a release branch cut from main), the commit shown is the one that matched on the earliest environment it reached by its own commit, worded "commit on dev, now on staging: the key in its message: “Tidy the stop list, prepares DSP-250”"; "promoted from the environment before" stays only when no environment saw a matching commit.

**Strong or weak.** A suggestion is strong when a `code_issue_link` with a branch or a pull request names the issue. It is weak when only a commit message does. A weak suggestion's entry ends "This may be a stray reference".

**Move** puts the row into T with `added = 'moved'` and `from_release_id = P`, also when T has shipped. This is the one write into a shipped release, and the owner accepted it.

- The toast: "Moved DSP-247 to 2.5." (", which has shipped" when it has), with Undo.
- **Keep** toasts "DSP-247 stays in 2.6. This code will not ask again.", with Undo. Keep's Undo is `DELETE …/release-suggestions/:id/answer`, which sets the suggestion back to pending.

## Undo

Every membership change in the web toasts with Undo, as the prototype draws it: add, move, take out, the picker, the command menu, the epic add, and a suggestion's Move. Undo goes through `undo.service.ts`, extended to `field_key = 'release'`. As it does for a sprint move, it acts on one issue, named by the request that wrote the change; the web calls it once per issue the toast names.

- Each release history row keeps the earlier row in `meta.before`: `added`, `added_by`, `added_at`, `from_release_id`, `epic_id`, and whether an exclusion existed.
- Undo restores that row (or deletes the row, when there was none) and the exclusion. A suggestion's Move also sets the suggestion back to pending. Then the code is asked again, as planning asks it, so an issue a take-out's Undo puts back gets its suggestion again.
- Planning an issue that already joins the next release by fact into that release is a change too: the issue then stays when reopened. Its history row reads from no release (`before.release` null), and its Undo puts the issue back in the fact set.
- Undo is refused with 409 `moved_meanwhile` when the issue's release is no longer the change's new value. That is the service's existing refusal.
- **The trigger's one exemption.** A row may leave an open or shipped release only when `old.added = 'moved'` and `new.release_id = old.from_release_id`. That is exactly the Undo of a Move.

## Ship and Cut with unfinished work

Only the next release can be shipped or cut, and only by its real name. Another release is refused with 409 `release_not_next`. The alias `next` is for reads and `set_release` only: a repeated "ship next" would ship the release after it. `next` and `none` are refused as release names (422 `name: 'reserved'`).

- **By Done: "Ship 2.5".** It takes 2.5's Done rows and the fact set. The fact set is written as `cut` rows. The unfinished rows are 2.5's rows that are not Done.
- **By environments: "Cut 2.5".** It takes 2.5's rows on `cutFrom` and the fact set, freezes `to` at `cutFrom`'s head, and refuses with 409 `release_open` while another release is open. The unfinished rows are 2.5's rows not on `cutFrom`.
- **Deleted issues.** Rows of deleted issues go with the unfinished ones (moved or taken out), but the dialog does not list them. A deleted issue never ends up in a shipped release.
- **The choice** is `unfinished: 'move' | 'out'`.
  - `move` puts the unfinished rows into the release after it with `added = 'carried'` and `from_release_id`. If there is none, that release is first created with no target.
  - `out` deletes the rows and writes no exclusion.
- **Then** a next row is ensured.
- **Refused** with 409 `nothing_to_cut` when it takes nothing. The web hides the button then.
- **The toasts:**
  - by Done: "Shipped 2.5. 2.6 is the next release now."
  - by environments: "Cut 2.5. It ships when it reaches production." (environment names only, 2026-12-07)
- **The dialog** is `ConfirmDialog` on the End sprint pattern, with the prototype's `dialogHtml` words:
  - The question: "Ship 2.5?" / "Cut 2.5?".
  - With unfinished issues, the sentence:
    - by Done: "2.5 ships now, with every Done issue in it. These issues are not Done:"
    - by environments: "2.5 takes what is on staging now and ships when it reaches production. These planned issues are not on staging:" (the `cutFrom` and `shipsTo` names)
  - Then the issues as rows.
  - A `fieldset` with the legend "Where they go" and two radios:
    - "Move to 2.6" (preselected), with the small line "The next release after 2.5, target Fri 18 Dec." or "2.6 is planned for them, with no target yet." when it must be created;
    - "Take out of any release", with "They join a release again when they are Done, or when someone plans them." ("…when their code reaches staging…" by environments).
  - Without unfinished issues, only the sentence: "2.5 ships now. Every issue in it is Done." / "2.5 takes what is on staging now. Every issue in it is there."
  - The action ("Ship 2.5" / "Cut 2.5") is in ink, and Cancel has first focus.
- **One open release at a time.** While 2.5 is open, Releases shows "Cut 2.6 once 2.5 has shipped" in the quiet ink in place of the button.

## What the person sees

The exact words and looks are the prototype's (`app.js`, `shots/`) unless this text says otherwise.

### The Releases page (`/projects/:key/releases`)

- **Head:** "Releases", with the lead "What ships next, what is planned after it, then every release".
- **Width.** It is a `workspace` page, fluid with no maximum, as today. The prototype's 1008 px cap is not built.
  - At 900 px and wider, the page is two panes on the Backlog's grid: `minmax(0, 1fr)` and `var(--side-panel)`.
    - The main pane holds Next release, then On dev (by environments), then Every release.
    - The side pane holds Later releases, with "Plan a later release" in its heading row.
  - Below 900 (`@media (width < 900px)`, the `split` breakpoint) the panes stack in the prototype's order: Next, On dev, Later, Every.
  - Cards fill their pane. On dev rows keep their time at the row's right end.
  - From 640 px up, an Every release row puts "Shipped · Thu 16:10" at the row's right end, on the name's baseline, so the row uses its width. Below 640 it sits under the line, as today.
  - At 1920 nothing ends short of the sheet's right side minus `--sheet-pad`.
- **Next release** is one card. It holds:
  - the name, large, linking to the release page;
  - the description's first line ("No description yet");
  - "Target Fri 11 Dec · in 3 days" ("No target yet"), with no dot: orange stays on the Ship or Cut button and on "Open";
  - the risk word beside the target when it applies;
  - the share bar;
  - at the right, the accent "Ship 2.5" (by Done) or "Cut 2.5" (by environments), for those who may plan, while it takes something; by environments, while it takes nothing and nothing is open, "No Cut yet: nothing in 2.5 is on staging." in its place (2026-12-08, code-and-releases design, "GitHub polish").
  - The next release's rows live on its page, not here.
- **On dev** is as today. A row planned for a release adds "in 2.5" before its time.
- **Later releases.**
  - Each has its name, first line, target and share bar. A release with no issues says "No issues yet".
  - With none: "Nothing planned after the next release."
  - "Plan a later release" opens the prototype's form in place: Name, prefilled by the rule; Target, an optional native date field; "Plan 2.8" and Cancel.
  - The toast: "Planned 2.8.", with no Undo (deleting a release is left out).
- **Every release** lists the open and shipped releases, as today.
- **Under the panes** (by Done), the quiet line "To see where each issue is, add environments in…", as today; by environments, "Dispatch releases by environments: cut from staging, shipped when production gets it." with the link "Settings › Code and environments" (2026-12-08).

### The release page (`/projects/:key/releases/:name`)

- **Layout.** The issue's reading layout (`reading`, centred within `--reading-max`, the Details side panel), as today. At 1920 it is centred like the issue page, the agreed second width.
- **Details** (`releasePage`).
  - Name and Target are edited in place while the release is planned (Enter keeps, Escape leaves). Target reads "Fri 11 Dec · in 3 days", or "None yet".
  - "Planned by", which reads "wilco" for a row wilco created.
  - "Target set Mon 30 Nov".
  - By environments: "Cut from" (the environment's name with its branch, "staging (main)", since 2026-12-08) and "Ships to".
  - Once cut, the rows of today (Cut, Cut by, From, To).
- **The header.**
  - The state: "Next release" or "Planned"; "Open, ships to production" with the orange dot; "Shipped Mon 16:10".
  - The target and the risk word (planned only).
  - The share bar.
  - On the next release, the Ship or Cut button; by environments, "No Cut yet: nothing in 2.5 is on staging." in its place while it takes nothing, and under the header "2.5 is cut from staging and ships when production gets it. Done issues go with it only once their code is on staging. At the cut, you choose where the rest go." (2026-12-08).
  - "Copy as Markdown", and "Compare" once cut.
- **Suggestions** (by environments only), a section between Description and Issues, headed "Suggested by the code" with "The plan stands until a person moves it." Each entry has:
  - the status glyph, key and title;
  - the sentence from "Suggestions and the keep rule";
  - the evidence list, named "How wilco matched it", ending "This may be a stray reference." when weak;
  - "Move to 2.5" and "Keep in 2.6", each `aria-describedby` its issue.
  - The page shows both directions: suggestions to this release, and suggestions for its issues to another release.
- **Issues.**
  - "Add issues" and "Add the epic's issues" are in the heading row while the release is planned.
  - The groups are Not started, In progress and Done, by status category. A group with no rows draws no heading.
  - With no rows: "No issues yet. Add them here, or pick this release in an issue's Details."
  - Each row has its status glyph, key, title and the "how" word; by environments, a Done row of the next release that Cut would leave behind adds "· not on staging" (2026-12-08).
  - On a planned release, "More for DSP-244" holds "Move to 2.7" (the other planned releases, each with its target) and "Take out".
  - The adder: "Find an issue by key or title". Each option says "in no release", or "in 2.7, moves here".
  - The epic menu's caption: "Its issues in no release join 2.5".
  - The toasts:
    - "Added DSP-244 to 2.5." (", out of 2.7" when it moves);
    - "Moved DSP-244 to 2.7.";
    - "Took DSP-244 out of 2.5. It stays out until someone plans it.";
    - "Added the open issues of Offline stops that were in no release. DSP-253 stays in 2.7, as planned.", or "Every open issue of Offline stops is planned already."
- **The risk word,** on the next release only, as the prototype's `riskHtml` has it: "Not started yet, target in 2 days", beside the target on the Releases card and in the release page's header.
  - It shows only from two calendar days before the target through the target day (0 to 2 days ahead), and only while a row is not started.
  - The day word is the prototype's `ahead`: "in 2 days", "tomorrow", "today".
  - While it shows, the target omits its own "· in 2 days", so the days are said once.
  - It uses the warning glyph in the warning ink, never orange.
  - The calendar is the viewer's in the web and UTC in MCP. `releaseRisk(target, counts, today)` is in the contracts, so both use one rule.
- **Description.** "Draft from the issues" as today, plus "Copy line for assistant". The line it copies is "Write the release notes for Dispatch 2.5 from its issues in wilco.", and the toast is "Copied: “Write the release notes for Dispatch 2.5 from its issues in wilco.”".
- **Warnings** ("Before it ships") as today.

### The issue

- **The Details Release row** is a listbox picker like Sprint (`app-select`) while the issue is in a planned release or in none.
  - Its value: "2.6 · Fri 18 Dec" ("· no target"), or "None". An issue in the next release's fact set (no stored row: Done, or on `cutFrom`) names the next release too, as the release page lists it; `GET /issues/:key/environments` says so with `release.byFact` (flow scan fix of 2026-12-18: the row said None for an issue its release listed).
  - The options are the planned releases, each with "next · Fri 11 Dec" or its target ("no target yet"), then None.
  - None's hint: for an issue in no release, "joins the next release when Done", or "when it reaches staging"; for an issue in a release, where None takes it out for good, "stays out until someone plans it", as the command menu says.
  - The toasts: "DSP-247 is in 2.6 now.", and "DSP-247 is in no release now. It stays out until someone plans it."
  - In an open or shipped release the row stays read-only, as today ("2.4 · open").
  - The row now shows for every delivery project, also with no release.
- **Under it, "From the code"** shows the issue's pending suggestion (sentence, evidence, Move and Keep) or its kept line.
- **MCP `get_issue`** says "Planned for release 2.6." ("In release 1.1: it joined when Done." or "… joined on staging." by fact) and a pending suggestion's sentence.

### The command menu

- On an issue: "Add DSP-247 to a release…", with the current release or "None" as its value. The verb id is `add-to-release`; `release` is taken.
  - Its step "Pick a release" lists the other planned releases ("next · target Fri 11 Dec", "no target yet").
  - It also lists "No release", with "stays out until someone plans it".
  - The toast: "Added DSP-247 to 2.6."
- Project commands: "Releases", and "Ship 2.5…" or "Cut 2.5…", which opens the same dialog.

### Words the prototype does not draw

Written here so builders do not invent them; they are shown to the owner as built.

- "Planned by" reads "wilco" for a row wilco created.
- "moved from 2.5 at its cut" (the prototype has only "at its ship").
- The adder's fresh row reads by the general rule ("added after the target was set, just now"), not the prototype's "added by you, just now".
- The refusal words:
  - `release_not_next`: "Only the next release ships."
  - `release_not_planned`: "Only a planned release changes its name or target."
  - `name: 'reserved'`: "next and none are not release names."

### Motion and accessibility

As in `notes.md` ("Motion", "Accessibility"). The share bar becomes one part, `ui/molecules/share-bar.ts`, drawn from `epic-share.ts`'s helpers. The epic header, Releases and the release page use it.

## API

### Contracts

All of these are in `packages/contracts/src/code.ts`.

- **`codeReleaseStateSchema`** gains `planned`.
- **The share** uses `childCountsSchema`'s shape: counts, which the web draws only as shares.
- **The row's way in** is `codeReleaseHowSchema`: `{ added, by, at, from, epic, joinedAt }`.
- **`codeReleasesSchema`** becomes `{ mode: 'done' | 'environments', cutFrom, shipsTo, next, open, later, earlier, releases }`. `next` and each of `later` are a summary: name, firstLine, target, targetSetAt, counts. `open` is null or a summary.
- **`codeReleaseSchema`** gains:
  - `target` and `targetSetAt`;
  - `counts`;
  - `next` (boolean);
  - per issue: `how`, `group` (`not_started`, `in_progress`, `done`) and `unfinished` (boolean, on the next release only);
  - `suggestions`: id, issue, from, to, strength, evidence, answer and answeredBy, in both directions.
  - `cutAt` becomes nullable.
- **New schemas:**
  - `codeReleasePlanSchema`: `{ name?, target? }`;
  - `codeReleasePatchSchema`: `{ version, description?, name?, target? }`, where name and target are for a planned release only;
  - `codeReleaseShipSchema`: `{ unfinished: 'move' | 'out' }`;
  - `codeReleaseIssuesSchema`: `{ release: name | null, keys? | epic? }`, exactly one of `keys` and `epic`; its answer is `{ moved, stayed }`;
  - `codeSuggestionAnswerSchema`: `{ answer: 'move' | 'keep' }`.
- **`codeIssueEnvironmentsSchema`** (the Details read):
  - `release` gains the `planned` state, `next` (boolean) and its target;
  - it gains `planned`, the planned releases for the picker (name, target, next);
  - it gains `suggestion`, the issue's pending or kept suggestion, or null.
- **`codeReleaseNameSchema`** refuses `next` and `none`.
- **`codeRefusalSchema`** gains `release_not_next` and `release_not_planned`. Undo uses the planning refusal `moved_meanwhile` that exists.

### Routes

Session, or a token with the project in scope. Reads are for every reader. Writes are for project Member or Admin (the `plan` ability).

| Route | What it does |
| --- | --- |
| `GET /projects/:key/releases` | The page, reshaped |
| `POST /projects/:key/releases` | Plans a later release (no longer cuts). 201. |
| `GET /projects/:key/releases/:name` | `:name` may also be `next` |
| `PATCH /projects/:key/releases/:name` | Description, name, target, with `version` |
| `POST /projects/:key/releases/:name/ship` | Ship by Done or Cut by environments; the real name only |
| `PUT /projects/:key/release-issues` | Membership in bulk, idempotent; `release` may be `next` |
| `POST /projects/:key/release-suggestions/:id` | Answers Move or Keep, idempotent for the same answer |
| `DELETE /projects/:key/release-suggestions/:id/answer` | Keep's Undo |
| `POST /projects/:key/undo` (exists) | Undo of a membership change or a Move, by request id, extended to `release` |
| `GET /projects/:key/releases/:name/draft` | As today |

**Locks.** Every release write locks the project row first (`for no key update`), as today's cut does, so Ship or Cut, planning, membership and answers are serialised per project. This is a deliberate per-project lock; a finer lock comes only if contention shows.

By environments, a membership write then locks `cutFrom`'s row (`for update`), as Cut does. Arrivals already hold that row while they write, so an issue planned while it arrives gets its suggestion either way. The lock order is always project, then environment; arrivals take only the environment.

**The order inside Ship or Cut.** The trigger refuses moving rows out of a release once it is cut, so the steps run in this order:

1. move or delete the unfinished rows;
2. insert the fact set as `cut`;
3. set the cut and ship columns;
4. ensure the next row.

### MCP tools

The read tools go to every token; the write tools only to `issues:write`. Answers carry percentages and the listed rows, never other counts.

- `list_releases(project)` lists:
  - the next release (name, target, share in words, the risk word);
  - the later releases;
  - the open and shipped releases, newest first.
- `get_release(project, name | "next")` gives:
  - the state, target and share;
  - the issues grouped Not started, In progress and Done, each with how it came in;
  - the pending suggestions, with evidence and strength;
  - the warnings and the notes.
- `create_release(project, name?, target?)` plans a later release.
- `update_release(project, name, newName?, target?)` works on a planned release only. `target: null` clears it.
- `set_release(keys[], release | "next" | null)` is an idempotent bulk operation, as `move_issues_to_sprint` is. The first key names the project. `null` takes the issues out, with the exclusion. An epic key is refused (422 `keys: 'epic'`).
- `ship_release(project, name, unfinished: "move" | "out")` ships by Done or cuts by environments. The name must be the real name, so a retried call never ships the release after it. The answer says which, and lists what moved.
- `set_release_notes(project, name, markdown)` saves the whole description, reading the version itself.
- `answer_release_suggestion(key, answer: "move" | "keep")` answers the issue's pending suggestion. The answer is recorded with `answered_via = token` and the client's name.
- `search_issues` gains the filter `release: name | "next" | "none"`. It uses the same scope query as the release page (`scopeOf`):
  - `next` includes the fact set;
  - `none` means in no release's stored rows and not in the next release's fact set.

## History

Release changes are `issue_event` `field_changed` with `field_key: 'release'`, as sprint moves are. There is no new kind, and the CHECK is unchanged.

- `old_value` and `new_value` are release ids or null. `old_display` and `new_display` are the names.
- `meta`:
  - `{ shipped: '2.5' }` for a Ship or Cut move or take-out;
  - `{ suggestion: id }` for a Move;
  - `{ epic: key }` for "Add the epic's issues";
  - always `before`, the earlier row, for Undo.
- Written for: planned, moved by hand, taken out, carried or taken out at Ship or Cut, and moved by a suggestion.
- **Not written for** joins by fact, at Ship or Cut or as `after`: they are facts, and today's arrivals write no history either. **Not written for Keep**, which changes no value: the suggestion row keeps who and when, and so does the audit log.
- The web's Activity, card words (`board-words.ts`) and MCP history lines learn the field `release`:
  - "moved this to 2.6";
  - "took this out of 2.5";
  - "moved this to 2.6 when 2.5 shipped".
- `undo.service.ts` undoes them (see "Undo"), except changes made by Ship or Cut.

## Access and audit

- **Reads** go through `deliveryProject`, as today. A suggestion's evidence shows only to readers of the project. A deleted issue appears in no group, no suggestion and no MCP answer.
- **Writes** need `plan` on the project. MCP writes need `issues:write`. Every write checks the caller again after it locks the project's row: still active (`stillActive`: a token revoked or a binding lowered meanwhile is 403), still reading the project as it is now (else 404) and still planning in it (else 403). `set_release` with a key of another project is refused as unknown, as `set_parent` refuses it.
- **Audit**, each in `AuditDetails` and the details-keys map of `audit-log.service.ts`, with ids only:
  - `code_release_planned`
  - `code_release_changed` (name or target)
  - `code_release_issues_changed`
  - `code_release_suggestion_answered`
  - `code_release_cut`, which stays and now also covers Ship by Done, with `details.unfinished`
- **Refusals** are audited as the cut's are.

## What changes in existing code

- **Grants** (`code_release`): drop the insert of `cut_from_id`, `ships_to_id`, `from_sha`, `to_sha`, `to_branch` and `cut_by`; inserts are now planned rows only (`project_id`, `name`, `target_date`, `target_set_at`, `created_by`). Grant update on `name`, `target_date`, `target_set_at`, `cut_at`, `cut_by`, `cut_from_id`, `ships_to_id`, `from_sha`, in addition to today's `to_sha`, `to_branch`, `shipped_at`, `description` and `version`.
- **Grants** (`code_release_issue`): insert of the new columns; update of `release_id`, `added`, `added_by`, `added_at`, `from_release_id` and `epic_id`; delete.
- **A trigger on `code_release_issue`** refuses:
  - deleting or moving a row out of a shipped or open release, except Undo of a Move (see "Undo");
  - inserting into a shipped release, or moving a row into one, unless `added = 'moved'`;
  - inserting into an open release unless `added` is `after` or `moved`;
  - changing a row of an open or shipped release in place (how it came in, by whom, when, from where, by which epic), so a relabelled row cannot leave as an Undo of a Move.
- **A second trigger, on `code_release`**, refuses changing `name`, `target_date`, `target_set_at` or `cut_at` once `cut_at` is set, and changing `shipped_at` once it is set: a cut stays cut and a ship stays shipped. Both triggers bind the migrator as well; a repair by hand drops the trigger for it.
- With both triggers, nothing here relies only on the service.
- **New tables:**
  - `code_release_exclusion (issue_id primary key, excluded_by, excluded_at)`, with insert and delete grants;
  - `code_release_suggestion`, with insert, update of the answer and evidence columns, and delete.
- **`doneSet`, `cutSet` and `grow`** also leave out excluded issues. "In no release" stays the stored-row test. `cutSet` moves next to `doneSet` as the one `factSet(trx, project)`.
- **Every reader of `cut_at` and `shipped_at`** handles the planned state: `list`, `releaseOf`'s previous release (`from`, the compare, the name rule), the two `toISOString()` calls, and the `shipped_at is null` checks that today mean "open". The previous release is the newest by `cut_at` with `cut_at is not null`. `environments.service.ts`'s "a release uses it" check counts only cut releases.
- **`issueEnvironments`** (the Details row) answers the release with its state, including planned, plus the planned releases for the picker and the issue's suggestion.

## The migration (`0029_release_planning`)

1. Alter `code_release`:
   - drop the default of `cut_at`, and make it nullable;
   - add `target_date`, `target_set_at`, `created_at` (default now; existing rows take their `cut_at`) and `created_by`;
   - recreate the open index on `cut_at is not null and shipped_at is null`;
   - extend the check so a planned row has no environments and no SHAs.
2. Alter `code_release_issue`: widen `added`, and add the three columns.
3. Create the two new tables, the two triggers and the grants above.
4. Insert one planned next row for every delivery project that has none. Its name follows the rule from its newest release (2.4 open or shipped gives 2.5; none gives 1.0), with no target and `created_by` null.
5. Regenerate `db.types.ts`.

No other in-flight branch claims 0029 (checked 2026-12-03).

## Left out

- Deleting a planned release, so "Planned 2.8." has no Undo. Rename it, or leave it empty.
- Reordering planned releases. They follow the order they were planned in.
- Drag between releases, and lanes (concept C).
- Health statuses.
- Suggestions by Done.
- A multi-select in the backlog. Bulk in the UI is the adder and "Add the epic's issues"; bulk by assistant is `set_release`.
- **A redirect from a renamed release's old address.** This reverses `notes.md` ("the old one should lead to the new one"), so the owner should confirm it. The web follows a rename itself. A redirect would need the old names stored.
- A scope log on the release page.
- Release events in Activity for joins by fact.
- Moving issues between projects, which wilco does not have.
