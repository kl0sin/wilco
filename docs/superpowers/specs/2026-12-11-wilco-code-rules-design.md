# wilco rules that move issues with their code: design (2026-12-11)

**Inputs.** The owner's question of 2026-12-11 (below); the code and releases design `2026-12-02-wilco-code-and-releases-design.md` and its addenda; the release planning design `2026-12-03-wilco-release-planning-design.md` ("the plan wins", suggestions); the undo design `2026-11-26-wilco-undo-every-move-design.md`; the code as it is on `main` at `b674a66d` (`apps/api/src/code/webhook.ts`, `arrivals.ts`, `suggestions.ts`, `link-keys.ts`; `apps/api/src/issues/transition-step.ts`, `undo.service.ts`, `history-rows.ts`, `sprint-settle.ts`; `apps/web/src/app/settings/code-section.html`, `issues/activity-list.html`, `ui/atoms/face.ts`). Prototype: `.superpowers/prototypes/code-rules/index.html` (one file with its fonts inlined; without `?frame=1` it is the page of choices with the app's screens in a frame, light and dark, 1440, 1920 and 390; its pictures are in `shots/`, its parts and the screenshot script with the checks in `_src/`).

## The owner's words

"czy my to sobie jakoś jesteśmy w stanie skonfigurować? Czy chcemy to zrobić na sztywno? Bo zakładam, że każdy zespół może mieć inny flow pracy… To coś, co zostanie zmergowane na przykład na jakiś branch, niekoniecznie będzie gotowe na przykład do review albo przerzucone do testów… uważać, żeby to rozwiązanie było na pewno elastyczne."

So: configurable per project, never hard-wired, and off until a project turns a rule on. A merge into a branch means what the team says it means, not what wilco guesses.

## What this reverses, and what it keeps

The code and releases design says "wilco only reads GitHub; it never writes to it, and reaching an environment never changes an issue's status", and lists "no automatic status change" under Known limits. This feature reverses the second half, at the owner's request, and only for projects that turn a rule on. These sentences of that design are superseded and are edited when this lands:

- Intent: "and reaching an environment never changes an issue's status" becomes "and reaching an environment changes an issue's status only when a rule the project turned on says so (code rules design)".
- "Earlier answers: entering an environment changes no status, it only marks." gains "unless a rule says so".
- Key matching: "A key only in a body links like the others (no status ever changes)." becomes "… (a key only in a body never moves an issue, code rules design)".
- "What is stored": "Nothing goes into `issue_event`; no new history kind." becomes "Arrivals write nothing into `issue_event`; a rule's move writes an ordinary `transitioned` row (code rules design); no new history kind."
- Known limits: "no automatic status change" is removed.

Everything else stays: wilco still never writes to GitHub; keys are still matched by `issueKeysIn` and `issuesNamed` (only projects of the connection's organisation, that tick the repository, with a live issue of that number); environments are still bound to a branch or a pattern; releases are never changed by a rule (the release planning design's "the plan wins" holds: a rule moves a status, never a release membership).

## Decisions

Each with the recommendation taken and the alternatives dropped.

### 1. Where rules live: Settings › Code and environments, a section "Rules" under Environments

Rules hear only GitHub, and two of their conditions (a branch pattern, an environment) are set on that same tab, so they sit beside what they read. The Workflow tab gets one quiet line under its lead: "Rules in Code and environments can move issues too." (a link), so nobody tuning the workflow is surprised.

Dropped: in the Workflow tab (that tab is a draft with a save bar for the whole workflow; rules save one by one, and they need GitHub, which Workflow never mentions); a tab of its own "Rules" (one more tab for something that exists only with GitHub connected).

### 2. Off until turned on; no project-wide switch

A project has no rules until an Admin adds one. No rules means wilco moves nothing, exactly as today. Each rule has its own switch ("On"), so a team can pause one without losing it. There is no master switch: two levels of "off" make "why did nothing move" harder to answer.

### 3. What a rule hears (the triggers)

A closed list, each worded as people say it. The short name in brackets is how Activity and the rule list name the rule.

| Trigger                         | Sentence in the form                                   | Fires when (GitHub)                                                                                                      | Condition                          |
| ------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `branch_pushed` ("Branch")      | "A branch named with the key is pushed"                | the first time wilco links a branch to the issue by its name (`code_issue_link` with `branch_id`, source `branch_name`, newly inserted) | none                               |
| `pr_draft` ("Draft")            | "A pull request is opened as a draft"                  | `pull_request` `opened` with `draft: true`                                                                               | into which branch (pattern, optional) |
| `pr_ready` ("Ready for review") | "A pull request is ready for review"                   | `opened` with `draft: false`, or `ready_for_review`                                                                      | into which branch (optional)       |
| `pr_review` ("Review asked")    | "Someone is asked to review a pull request"            | `review_requested` on a pull request that is not a draft                                                                 | into which branch (optional)       |
| `pr_merged` ("Merged into …")   | "A pull request is merged into {branch}"               | `closed` with `merged_at`                                                                                                | into which branch (pattern, required; the suggestion fills the repository's default branch) |
| `pr_closed` ("Closed")          | "A pull request is closed without merging"             | `closed` without `merged_at`                                                                                             | into which branch (optional)       |
| `reached` ("Reached {env}")     | "The code reaches {environment}"                       | a new `issue_environment` row for that environment (the existing arrivals: merge commit, branch commit, key in message, promotion) | which environment (required)       |

The branch pattern is the environments' pattern (`*` stands for any characters but `/`; `release/*`, `main`, `develop`), matched against the pull request's base branch. No pattern means any branch.

Why `pr_ready` and `pr_review` are two: teams that open real pull requests early as work in progress want "ready" to mean "someone is asked to look". Both are in the list; the suggested set uses `pr_ready`.

Dropped: a repository condition (every repository the project ticks counts; add it when a team asks); an issue type condition ("only Bugs"; later, if asked); commits pushed (too noisy: every commit would be a trigger); checks passing (wilco does not read checks, code design call 4); free-form conditions or a rule language (the owner asked for flexible, not programmable: a closed list stays readable on a phone).

### 4. What a rule does: move to one status, through the workflow

The action is one: "move the issue to {status}" of the project's statuses. When the status asks for a resolution (the software template's Closed), the rule names one, picked in the form.

The move goes through the workflow exactly as a person's does (`reachableFrom`, `applyTransition`): when the workflow does not lead from where the issue is to the rule's status, nothing moves and the rule's recent lines say so ("DSP-230 stayed in To do: the workflow does not lead from To do to Ready for QA."). The form warns ahead when the workflow leads to the status from none or only some statuses: "The workflow leads to Ready for QA only from Code review. From anywhere else, this rule moves nothing."

Dropped: any status regardless of the workflow (a rule would do what no person in the project can; the workflow is the team's flow, and the owner's point is that each team's flow differs); a chain of moves to reach a far status (guessing a path through someone's workflow is exactly the hard-wiring he warned of).

### 5. Guard rails, checked in this order when the rule works

1. **Never a deleted issue, an epic, an Ideas project or an archived project.** `issuesNamed` already leaves deleted issues out; an epic's type has `level: 'epic'` and is skipped ("an epic follows its issues, not code"); Ideas projects have no Code tab; an archived project's rules do nothing.
2. **The rule is still on and still there** when the work runs (it may have been switched off between the event and the work).
3. **A person's move wins.** When any person (or assistant) moved the issue's status after the event's own time, nothing happens: a `transitioned` row with `actor_kind = 'user'` whose `occurred_at` is later than the event's time (the push's `pushed_at`, the pull request's `updated_at`, `merged_at` or `closed_at`, the arrival's `reached_at`). This covers a late or redelivered event, and the owner's "a person decides".
4. **Already there**: nothing, and no recent line (it is not news).
5. **Direction.** Statuses are ordered by category (To do, In progress, Done), then by their place in Statuses. Each rule has one of three, default the first:
   - "Only forward" (recommended): moves only to a status later than where the issue is.
   - "Forward or back, never out of Done": for "a pull request is closed without merging → In progress".
   - "Also out of Done": the one way a rule reopens (for "a pull request is merged into hotfix/* → Reopened", say). Its sentence in the form: "This rule may reopen issues that are Done."
     An issue in Done is never touched by the first two.
6. **Named for real, not in passing.** A pull request trigger moves only issues the pull request names in its title or head branch; a key only in its body never moves anything ("Relates to DSP-12" is a mention, not the work). `reached` moves only an issue that has a branch link or a pull request link by title or head branch (the release planning design's "strong" evidence, `strengthOf`); one named only in commit messages stays ("DSP-230 stayed: only a commit message names it."). `branch_pushed` is always by name.
7. **Several pull requests for one issue.** `pr_merged` and `pr_closed` wait while another open pull request (a draft included) names the issue by title or head branch, in any repository the project ticks: "DSP-221 stayed: #133 is still open." When that one merges, its own event moves the issue. When it closes in any other way (merged into a branch no rule hears, such as a backport, or closed without merging), the skipped `pr_merged` run of the issue goes back to `pending` and is worked then (its code is merged, so it moves; as built, every close frees it). When that close is itself a merge a rule hears, its own run moves the issue and names it, the last pull request merged, and the run that waited stays skipped (review fix 2026-12-11: the freed run named the first pull request even when the second's merge also moved it), and `pr_closed` skips while another pull request naming the issue has merged ("DSP-221 stayed: its code is merged in #128."). `pr_draft`, `pr_ready` and `pr_review` move on the first.
8. **Several issues in one pull request**: each is judged alone; each that passes moves. There is no cap: a promotion that brings 80 issues to production moves all 80, worked in batches after the delivery is answered (decision 10).
9. **The workflow and the resolution** (decision 4).
10. **One event moves an issue once.** When two rules fit one event for one issue (`main` and "any branch"), the first in the list wins; the others write nothing. The list has reorder arrows, as environments do.

A rule's move never triggers another rule: rules hear only GitHub.

### 6. Who did it, in Activity, and Put back

A rule's move is an ordinary `transitioned` row (and a resolution row when it sets one), written by `applyTransition` with a new actor: `actor_kind = 'automation'` (the 0003 check already allows it), `actor_id` null, `via = 'automation'`, no credential, a fresh `request_id` per rule run, and `meta.rule = { id, name }` plus `meta.cause = { trigger, repository, number, url, login, branch, environment, sha }` as it was then. The name and the cause are kept in the row, so a rule renamed or removed later still reads as it did.

**The look (owner's choice, prototype "Activity"; recommendation B):**

- A. wilco's mark, "wilco moved this from In progress to Code review", and in the quiet channel "by the rule Ready for review · #42 by maja-w". Closest to today's settle lines; the rule hides in small print.
- **B (recommended).** The rule face (the bolt in `face.ts`, drawn for "an automation" and unused so far), "**Rule Ready for review** moved this from In progress to Code review", under it one quiet line naming the cause, "#42 Keep the pad centred after rotation · maja-w marked it ready", #42 linking out, the rule's name linking to Settings › Code and environments › Rules; "Put back" at the line's end. Reads at a glance as "not a person", says why in plain words.
- C. The cause first: "maja-w marked #42 ready for review, so Rule Ready for review moved this from In progress to Code review". Most complete, longest; wraps to three lines at 390.

**Put back.** A rule's move happens while nobody watches, so there is no toast; the issue's Activity offers "Put back" on the rule's row while it is the issue's newest status change and the reader may move the issue. It calls the existing `POST /projects/:key/undo` with `{ key, move }` (the row's `request_id`). The undo design's filter is widened by exactly one case: the move's rows may also be `actor_kind = 'automation'` with `meta.rule` present, and then any person who may transition the issue may undo them (not only their author). Everything else of that design stays: one `transitioned` row (and at most one resolution row), nothing on another issue, the guard (`moved_meanwhile`, `changed_meanwhile`), the workflow check on the way back, `resolved_at` restored from `meta.resolvedAt`. The retry check widens to "any row with `meta.undoes = move`", so two people pressing Put back both read "put back". The toast: "Moved DSP-221 back to In progress. Rule Ready for review will not move it again for #42." (true: the run ledger, below, holds that event). A later, different event (another pull request, the merge) may move it again; that is the rule working.

The undo design's accepted consequence carries over: a person's pending Undo after a drag is refused `moved_meanwhile` when a rule moved the card meanwhile. Its sentence already says so.

**Elsewhere.** MCP `get_issue_history` writes "Rule Ready for review (#42 by maja-w) moved this from In progress to Code review, automation". The board card's last change line names the rule as it names wilco's settle. No new notification, no email, no mention. For you, read while writing: `for-you.service.ts` takes an issue's events of any actor in its window (the `moved` set filters on nothing but project and time), and `for-you-words.ts` writes the actor as `run.actor?.name ?? ''`, so a rule's move would show in For you on an issue the person follows with an empty name before "moved it to Code review". The build passes `meta.rule` into the For you act and writes "Rule Ready for review moved it to Code review" there, its face the rule face; no new kind of act and no new reason to list an issue. (Not checked: whether For you shows the sprint settle's rows today; if it does, they have the same empty name, and the same fix names them "wilco".)

### 7. Setup: the Rules section

Admin only edits (`project` Admin, a settings command like the rest of the tab); Members and Viewers read the list, so anyone can see why an issue moved. Not connected: the section shows its lead and "Rules hear GitHub; connect it first." with the rows dimmed, as Environments does.

**Empty (no rules).** Heading "Rules", lead "Off until you turn one on. A rule moves an issue when its code moves. A person's move always wins." Under it "Suggested for Dispatch's statuses", one row per suggestion, each a tick (unticked), the sentence, and the status with its glyph; then "Turn on the ticked rules" (ink, disabled while nothing is ticked) and "Add a rule" (quiet). Built from the project's statuses and environments, only where a status fits:

| Suggestion                                                    | Status picked                                                                                      | Direction          |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------ |
| A branch named with the key is pushed → first In progress status | first status of category In progress                                                            | only forward       |
| A pull request is ready for review → the review status       | the first In progress status whose name has "review" (any case), else none                         | only forward       |
| A pull request is merged into {default branch} → the next one | the status after the review status in order, when it is In progress (Ready for QA); else the first Done status without resolutions | only forward |
| A pull request is closed without merging → first In progress | first In progress status                                                                           | forward or back    |
| The code reaches {last environment} → Done                   | the first Done status without resolutions; only with two environments or more                      | only forward       |

For the software template (To do, Reopened, In progress, Code review, Ready for QA, In QA, Done, Closed) that is: Branch → In progress; Ready for review → Code review; Merged into main → Ready for QA; Closed → In progress; Reached production → Done. For the simple template: Branch → In progress; Merged into main → Done; Closed → In progress. Nothing is ticked for them: the owner's "merged is not necessarily ready for review or tests" means the team says yes to each.

**The list (rules on).** Option A (recommended), "Sentences": one row per rule, the sentence in full words ("When a pull request is merged into **main**, move it to ◔ **Ready for QA**"), under it its direction in the quiet ink ("Only forward") and, folded, "Recent" (the rule's last five lines: "Moved DSP-221 from Code review · Tue 14:02 · #128", "DSP-230 stayed: #133 is still open · Tue 13:40"); at the right the switch "On" and More (Edit, Move up, Move down, Remove). Option B, "Table": the bold one, columns When, Only if, Move to, Direction, Last moved (a time, never a count), On, rows with More; reads fast with five rules at 1440, stacks into the sentences at 390. Option C, "On the flow": the project's statuses as the workflow tab's chips in a row, each rule a tag under the status it moves to; beautiful with three rules, unreadable with seven and on a phone. Recommendation A: the rule is a sentence; the sentence is what Activity quotes; it reads the same at 390. No counts anywhere (Recent is at most five lines, never "moved 128 issues").

**Add and Edit.** One form, under the list as Environments' "Add an environment" is, or in place of the row being edited:

- "When" (a select of the seven sentences),
- then, by trigger, "Into" (branch or pattern, mono, placeholder `main`, hint "Empty for any branch. `release/*` for every release branch.") or "Environment" (a select of the project's environments),
- "Move it to" (the statuses with their glyphs; a status with resolutions adds "Resolution"),
- "Direction" (three radios, decision 5),
- the workflow warning when it applies (decision 4),
- "On recent code" (below), then Save and Cancel. Save toasts "Rule Merged into main is on." Refusals: "Another rule already does this." (the same trigger and condition), "Pick a status." , "That environment was removed.".

**"On recent code" (the dry run).** Under the form, read-only: up to ten rows from what wilco stored for this project, newest first, each "#128 merged into main · Tue 14:02 → DSP-221 would move from Code review to Ready for QA" or "→ DSP-230 would stay: #133 is still open". The words say what it would do **now**, judged against where the issues are now, by the same guards (except "a person's move wins", which needs the event). It covers what wilco stores: branches (first seen), pull requests opened as drafts or not (their state now), merged and closed pull requests (`merged_at`, `closed_at`, base branch), and arrivals (`reached_at`). For "ready for review" and "review asked", which wilco does not store as events, it shows the pull requests open now and not drafts, and says so: "From the pull requests open now; wilco keeps no record of when each was marked ready." With nothing stored: "Nothing yet to try it on." Cheap: one query per trigger over tables that exist; no counts.

**On a phone (390).** The section is one column; each rule is its sentence (wrapping, never cut), then its direction, then a row with "On" and More; Recent folds. The form's fields stack; the radios are full-width rows with 24 px targets. Nothing scrolls sideways.

**Words** are `$localize`; sentences are whole (`When a pull request is merged into ${branch}:branch:, move it to ${status}:status:`), never joined from pieces.

### 8. When a status or an environment goes

- A status a rule moves to is retired: the retire command switches those rules off in the same transaction and they read "Off: Ready for QA was retired. Pick another status." with Edit. No issue moves to a retired status.
- An environment a rule hears is removed: the same, "Off: staging was removed." (removal is not refused for a rule: unlike a release, a rule is easy to redo).
- A rule's resolution is no longer offered by its status: the rule's runs skip with "Closed no longer offers Duplicate." and the row says so; the form asks for another.
- The workflow narrowed: runs skip with the workflow line (decision 4); the form's warning shows on Edit.

### 9. Data model

Migration `0035_code_rules`:

- `code_rule`: `id`, `project_id` (fk), `position` (int), `trigger` (text, check in the seven), `base_pattern` (text null; pull request triggers only), `environment_id` (uuid null, fk `code_environment`, on delete set null; required for `reached`), `to_status_id` (fk `status`), `resolution` (text null), `direction` (text, check in `forward`, `back`, `reopen`, default `forward`), `enabled` (bool, default true), `off_reason` (text null: `status_retired`, `environment_removed`), `created_by`, `created_at`, `updated_at`, `version`. Checks: `environment_id is not null` exactly when `trigger = 'reached'` while `off_reason` is null; `base_pattern` null unless a pull request trigger. Unique on `(project_id, trigger, coalesce(base_pattern, ''), coalesce(environment_id, zero uuid))` where `off_reason is null` (partial: removing an environment first switches its rules off, then its delete sets their `environment_id` to null, so two switched-off `reached` rules never collide). At most 20 rules a project (a bounded list, refused past it).
- `code_rule_run`, the ledger: `id`, `rule_id` (fk, on delete cascade), `issue_id` (fk), `subject` (text: `pr:<code_pull_request.id>`, `branch:<code_branch.id>`, `env:<code_environment.id>`), `occurred_at` (the event's own time), `cause` (jsonb, as in `meta.cause`), `state` (`pending`, `moved`, `skipped`), `reason` (text null, a closed list: `person_moved`, `not_forward`, `in_done`, `epic`, `weak_reference`, `other_pr_open`, `workflow`, `resolution`, `rule_off`, `archived`, `merged_elsewhere`, `already_there`), `from_status_id`, `to_status_id`, `request_id` (the move's history request, when moved), `created_at`, `worked_at`, `failures` (0037). Unique on the issue, the subject and the trigger (`cause->>'trigger'`, migration 0037; 0036 had `(rule_id, issue_id, subject)`, so after a reorder the rule now first moved an issue again for the same event): one event moves one issue once, whichever rule took it, whatever GitHub sends again (`edited`, `synchronize`, a second `closed`, a push and a pull request close for one merge, out of order), and after a Put back the same event never moves it again. A pull request's `opened` and its merge are two events.

Grants as 0001's pattern: the app role inserts and updates named columns; `code_rule_run` rows are never deleted by the app (a rule's removal cascades as a settings command). `db.types.ts` regenerated.

### 10. Where rules are worked, and the locks

Rules are judged in two steps, because the webhook's transaction holds environment rows (`arrivals.ts` takes `code_environment` and `code_release` `for update`), while every issue move takes the project row first (`IssueService.transition`: project `for key share`, then the issue `for no key update`) and release writes take project then `cutFrom`. Moving an issue inside the webhook transaction would take project after environment, the reverse order, and could deadlock with a Cut.

1. **In the webhook transaction** (after links and arrivals, before `suggestFor`): find the edges this delivery made (an action of a pull request whose upsert applied, since an older event arriving late never overwrites a newer one; a newly inserted branch link; a newly inserted `issue_environment` row), find the enabled rules of each named issue's project that fit (first in list order per issue), and insert `code_rule_run` rows as `pending` with `on conflict do nothing`. No issue row is locked here; the insert's key share on the issue and the rule does not wait for a move or a settings command.
2. **After the delivery is committed and answered 200** (GitHub's 10 seconds are not spent on it), the same process works the pending rows of that delivery, one short transaction per row, in the transition's own lock order: the project `for key share`, then the issue `for no key update`, then the guards (decision 5), then `applyTransition` with the automation actor, then the row's `state`, `reason`, `request_id` and `worked_at`. The rows are taken in batches of 50, oldest first, each batch read with `for update skip locked` so two processes never work one row, until none is left. A row left `pending` by a crash or a restart is worked by the next delivery of the same connection, and by the process's start. A row whose work throws is counted (`failures`) and left out of the rest of that drain, so it never holds back the rows behind it; it is tried again once a drain, and after **5 tries** it stays `skipped` with the reason `failed`, which the rule's Recent says as "DSP-230 stayed: the rule kept failing on it" (0037, review fix 2026-12-11). Nothing is ever dropped for being many: a promotion of a whole release moves every issue it brings, a little later.

A rule's move and a person's move of the same issue meet on the issue row lock: whichever comes second sees the other. A rule coming second finds the person's `transitioned` row later than its event and skips (`person_moved`); a person coming second moves as always.

Audit: rule edits are settings commands with `code_rule_added`, `code_rule_changed`, `code_rule_removed`, `code_rules_reordered` (ids only, as the code design's actions). Unlike the other code settings, these four join `CONFIG_ACTIONS` and get sentences in `change-sentence.ts` ("Anna K. turned on the rule Merged into main.", "… turned off …", "… changed …", "… removed …", "… reordered the rules."), because a rule changes issues and a team should be able to see who set it up. A rule's move is history, not audit (as the sprint settle's moves are).

### 11. API and contracts

In `packages/contracts/src/code.ts`: `codeRuleTriggerSchema`, `codeRuleDirectionSchema`, `codeRuleSchema` (id, position, trigger, basePattern, environment ref, toStatus ref, resolution, direction, enabled, offReason, version, recent: up to five runs), `codeRuleRunSchema` (issue key and title, state, reason, from and to status names, cause, occurredAt), `addCodeRulesSchema` (`{ version, rules: [...] }`, one to ten, so the suggested set turns on in one command), `changeCodeRuleSchema`, `codeRulePreviewSchema` and its answer; `codeRefusalSchema` gains `rule_exists` and `too_many_rules`. Every route behind the project's read rules; writes need project Admin; Ideas projects answer 404.

| Route                                           | What                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| `GET /projects/:key/code/rules`                 | the rules with their recent lines, and `suggested` while there are none  |
| `POST /projects/:key/code/rules`                | adds one or several (the ticked suggestions)                              |
| `PATCH /projects/:key/code/rules/:id`           | changes one (its switch included)                                         |
| `DELETE /projects/:key/code/rules/:id`          | removes one                                                               |
| `PUT /projects/:key/code/rules/order`           | the order                                                                 |
| `POST /projects/:key/code/rules/preview`        | "On recent code" for a draft rule, read only, nothing stored              |
| `POST /projects/:key/undo` (exists)             | widened for a rule's move (decision 6)                                    |

The history entry contract gains `rule: { id, name } | null` and `cause` (null for every other row), so the web draws decision 6 without reading `meta` itself.

**MCP and the CLI.** Read only: `get_project_schema` gains a "Rules from the code" part, one line per rule ("When a pull request is merged into main, move it to Ready for QA. Only forward. On."), and "None: wilco moves no issue by itself." when there are none. No new tool, so `TOOL_COMMANDS` and the CLI need nothing (`wilco project view` shows them). An assistant cannot add or change rules: settings are changed by an Admin in the web, as every other setting today.

### 12. Testing

- **Unit** (`apps/api/src/code/rules.spec.ts`): the trigger an event makes (each action, draft or not, review asked on a draft gives none, merged or not); the pattern against base branches (`main`, `release/*` not matching `release/2.4/hotfix`); the status order and each direction (forward, back, never out of Done, reopen); first rule wins; strong and weak naming; "another pull request is open"; the suggested set for the software template, the simple template, a project with no "review" status, one with no environments, one with one environment; the preview's words. Web (`settings/code-rules.spec.ts`, `issues/activity-list.spec.ts`): every sentence, the empty state's ticks and its button, the form per trigger, the workflow warning, the switch, Recent folded, Put back offered only on the newest status change and only to those who may move, its toast and its refusals (the undo design's sentences), 390 layout by role queries.
- **API e2e** (`apps/api/test/code-rules.e2e-spec.ts`, its own database, webhook fixtures from `test/support/github.ts`): no rules, nothing moves (today's behaviour byte for byte); each trigger moves; the same body again moves nothing; `opened` then `edited` and `synchronize` of one pull request make one run; a push heard before its pull request's `closed` makes one move; an event older than a person's move skips `person_moved`; forward only; Done untouched; back; reopen; an epic; a deleted issue; two issues in one pull request; two pull requests (the first merge skips `other_pr_open`, the second moves); a key only in the body skips; only a commit message skips `reached`; the workflow forbids; the resolution; a retired status and a removed environment switch rules off; two rules, first wins; 80 issues in one promotion all move, in batches; the other pull request closed unmerged after a skipped merge moves the issue, and `pr_closed` after a merge elsewhere skips; a repository the project does not tick moves nothing; another organisation's key moves nothing; Put back by another Member, then the same event again moves nothing, then a new pull request moves it; Put back refused after a later move; a rule's move while a person transitions (both orders, the lock); a Cut while a rule works (no deadlock); a crash between the two steps (a pending row worked by the next delivery); a Member's add is 403 and audited, a Viewer reads; the history rows (`actor_kind`, `via`, `meta.rule`, `meta.cause`) and the audit rows; Settings › Changes sentences; MCP `get_project_schema` and `get_issue_history` text.
- **Flow** (`e2e/flows/code-rules.spec.ts`, with `e2e/github.ts`): an Admin opens Settings › Code and environments, ticks two suggestions and turns them on; a signed `pull_request` `closed` merged into main is posted; the issue's Activity shows Rule Merged into main with #128; Put back puts it back; at 390 the section has no sideways scroll; axe light and dark. The styleguide gains the rule entry of Activity and the rules section's states.

## Calls made while writing

1. A closed list of seven triggers and one action; no rule language.
2. Through the workflow, never around it; skipped moves say why in Recent.
3. Only forward by default; Done is left alone unless the rule says "also out of Done".
4. A key only in a pull request's body, or only in commit messages, never moves an issue.
5. On merge, wait for the issue's other open pull requests.
6. A person's move after the event wins; one rule moves one issue once per pull request, branch or environment.
7. First rule in the list wins when two fit.
8. Rules are worked after the delivery commits, in the transition's lock order, from a ledger that survives a crash.
9. Put back through the existing undo, widened only for a rule's move.
10. Rule changes show in Settings › Changes; rule moves are history.
11. MCP reads rules in `get_project_schema`; no tool edits them.
12. Retired statuses and removed environments switch rules off rather than block the removal.

## For the owner

**Owner's choices (2026-12-11):** the recommendations stand except one: a rule's move reads in Activity as **option A, wilco's mark with the rule in small print** ("niech wilco będzie widoczne"). Several pull requests: wait for the last open one. Rule list: sentences.

**GitHub moves to the organisation (owner, 2026-12-11):** "Obecnie GitHub App mamy w settings jeżeli chodzi o sam projekt. Nie lepiej opcję podłączenia i 'śledzenie' repo mieć po stronie Organizacji? Bo w sumie raz podłączamy GitHub App. A konfiguracja Rules […] po stronie projektu powinna być." So: connecting the GitHub App (create, install, suspended state, last heard, Manage on GitHub) and the list of repositories wilco hears move to **Organisation › GitHub** (organisation Owner or Admin). A project's **Settings › Code and environments** keeps what is the project's: which of those repositories the project uses (the ticks), the branch prefix, environments and rules; while GitHub is not connected it says so in one line, with a link to Organisation › GitHub for those who may connect, and "An organisation admin connects GitHub." for others. The data model already has one connection per organisation (`code_connection`); only the screens and the connect/install routes' return addresses move. Built as the first part of this delivery.

1. **How a rule's move reads in Activity:** A (wilco's mark, the rule in small print), B (the rule's bolt face and name, the reason under it; recommended), or C (the cause first, one long sentence).
2. **On merge with several pull requests for one issue:** wait until the last open one merges (recommended), or move on the first merge.
3. **How the rule list looks:** A sentences (recommended), B a table, C rules on the status flow.

## As built

- **Branch deleted (2026-12-12, release 0.2.0).** An eighth trigger, `branch_deleted` ("Branch deleted"), "A branch named with the key is deleted": work given up. It fires on the `push` with `deleted: true` wilco already hears (no new GitHub event, so installed Apps need no change), for every issue whose link by the branch's name wilco had before the deletion, and moves them like any rule (typically back to To do; the form turns its direction to "Forward or back" when "Branch deleted" is chosen, until the person picks one, and an edited rule keeps its own). A branch first heard at its deletion fires nothing, neither "Branch pushed" nor "Branch deleted" (review fix 2026-12-12: cleaning up branches whose pull requests merged before GitHub was connected would send their issues back); its links are stamped in the deletion's own transaction, so none is older than `code_branch.deleted_at`, and a deletion heard again keeps its first `deleted_at`. The dry run leaves such a branch out the same way. A run skips with the new reason `has_pull_request` while a pull request from that branch (same repository, the branch as its head) is open, a draft included, or merged; one closed without merging does not count. Then, as `pr_closed` does (decision 5.7), it skips with `other_pr_open` while another pull request naming the issue by title or head branch, in a repository the project ticks, is open, and with `merged_elsewhere` while one has merged (review fix 2026-12-12: the work moved to a new branch, or was merged through another). When that other pull request later closes without merging, a deletion that stayed for it is judged again, as a merge that waited is (2026-12-13). Deleting a branch closes its open pull request, and GitHub may send the deletion before the close: a pull request closed without merging sets back to `pending` the `branch_deleted` runs of its head branch (same repository, branch deleted) skipped `has_pull_request`, in the webhook's transaction as `reopenWaitingMerges` does, and they are worked after the delivery is answered with their own time, so both orders move the issue once. The event's time is when wilco hears the deletion, since the push's `repository.pushed_at` may be the repository's last real push and would let any earlier person's move win. Known limit (the owner's open choice, default taken): a deletion whose first delivery failed and is redelivered later is timed at its redelivery, so a person's move made in between loses to it. The ledger key (issue, `branch:<id>`, trigger) means a branch deleted, made again and deleted again moves an issue once. The form's hint under When says "Only when no pull request for the issue is open or merged." (2026-12-12: it named only the branch's own pull request, while the others count too). Not suggested in the empty set. Migration `0038_branch_deleted` widens the trigger and reason checks only.
- **The connection's health, API and screen (option B) built (2026-12-12).** `GET /api/v1/code/github/health` (organisation Owner or Admin; anyone else 403) answers `codeGithubHealthSchema`: `state` (`none`, `ok`, `unreachable`, `refused`), `lastHeardAt` (wilco's own `code_connection.last_heard_at`, in every state), `deliveries` (GitHub's `GET /app/hook/deliveries?per_page=30` read with the App's JWT at the connection's `api_url`, newest first, the higher id first within one second: id, GUID, time, event, action, status code and words, redelivery, `ok` for 2xx), `lastFailed` (the newest of those 30 that is not 2xx and whose GUID has no later 2xx: a redelivery that went through takes it off; review fix 2026-12-12) and `redeliverUrl` (the App's Advanced tab on GitHub, where "Recent deliveries" redelivers by GUID; wilco never redelivers). GitHub refusing the JWT (401, 403, 404) or a key that no longer opens or signs is `refused`; no answer in 10 s, another status, a body that is not a list, or a list none of whose entries can be read is `unreachable`; a status over 500 characters is cut to 500, and one entry that cannot be read (no status code, no time) is left out and the rest kept (review fixes 2026-12-12). Read at each request, nothing kept, nothing audited. **Screen built as option B** of the next-020 prototype, set 1 ("a real table", the owner's pick of 2026-12-12; `settings/github-health.ts`): under the connection, Last heard (wilco's own, "Never") and Last failed ("Today, 10:42 · Invalid HTTP Response: 502" in `--danger-text` with the health part's failure dial, "None recently", "Not known now" when GitHub was not read); under the card, Recent deliveries with its own real table (When, Event, GitHub got, the delivery's id as a link to the App's Advanced tab, since the API has no address per delivery), the newest 10 then Show older deliveries, two lines a row below 600 px of its own width, and the hint "To send a delivery again, open it on GitHub and choose Redeliver." with Recent deliveries on GitHub. Read once when the section opens, after the connection and only for an organisation Owner or Admin with an App installed or suspended, never on a timer (review fix 2026-12-12). App-designed where the prototype was silent: GitHub's words as they come ("200 OK", "Invalid HTTP Response: 502" which carries its code, "Timed out"); `refused` as a failure sentence ("GitHub refused wilco's app, …") with Try again; `unreachable` as drawn, with Try again; `ok` with nothing sent, "GitHub has sent nothing to wilco yet."; the health read failing, "The deliveries could not be loaded." with Try again (a failed read, Try again included, forgets the deliveries read before; after a Try again whose button went with the answer, focus goes to the Recent deliveries heading); while it is read, Last failed empty and "Reading GitHub's deliveries…" under Recent deliveries, in sight after `--delay-busy`, with no room kept for the answer (owner 2026-12-12: "Bez rezerwy"), so where the aside follows the section (under 900 px) it moves down once when the deliveries come (review fix 2026-12-12); suspended shows the facts too.

## Known limits (v1)

A key added to an open pull request's title later moves the issue only at that pull request's next event; "ready for review" and "review asked" cannot be tried on past events (wilco does not store them), only on the pull requests open now; rules hear only GitHub (no time-based rules, no rules on a person's move); one status per rule; no condition on repository, issue type or author; at most 20 rules a project; a rule's move counts as a status change for the board's "days here" and the usual stay, as any move does.
