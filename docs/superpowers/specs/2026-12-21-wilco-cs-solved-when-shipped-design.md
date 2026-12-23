# wilco Customer Service: solved when the fix ships, and the request's after-life

Status: on 2026-12-21 the owner said of the role scan's themes B ("Done", "in main" and "shipped" are told apart nowhere) and E (Customer Service loops) "musimy poprawić to" ("we must fix this"). The owner saw the prototype `.superpowers/prototypes/cs-loops/` (options A, B and C; `notes.md`; pictures in `shots/`) and answered the question "which option, and may B's defaults stay?" with **"Opcja rekomendowana, to jest dobra opcja."** ("The recommended option, that is a good option."). So this design builds **option B with every default the prototype's notes list**. Everything of the Customer Service design (`docs/superpowers/specs/2026-12-16-wilco-customer-service-design.md`, "the CS design" below) and of the release designs (`2026-12-02-wilco-code-and-releases-design.md`, `2026-12-03-wilco-release-planning-design.md`) stands unless this document changes it; it cites them rather than repeating them. The code was read on `docs/cs-loops` at main `1edfe9ae`; paths are under `apps/api/src/` for the API and `apps/web/src/app/` for the web unless they start elsewhere. `.superpowers/` exists only in the main checkout. Where neither the owner nor the brief decided, the default is built and listed under "Calls made while writing"; where the other answer would change what gets built, it is also under "Open questions".

## Intent and why

Today a customer is emailed "Your request is solved" the moment the request reaches Done, which may be a week before the release holding the fix reaches them (support F3, tester F2). Every Done request joins the next release by itself, an answered question included, so release notes fill with requests (pm M4). Once solved, a request is a dead end for the customer: no "it is not fixed", no "thanks" (customer F1). The team does not see that a request follows an earlier one, nor how long the customer has waited since their last message once the first reply is in (support F1, F2), though the API already serves both.

After this change a request is solved for the team at Done, as today, but its customer hears "solved" once, when the release holding its fix ships, and sees "Fixed, on its way" until then, with no date and no release name the team might still move. For a week after hearing it the customer can still write on the request; a message lands back in the team's queue, where the team replies, reopens it or says "Nothing to answer". The release knows which customers wait for it and Ship says who will hear.

## Who uses it

- **Lena P.** of Northwind Logistics, a customer, on the portal and in their mail.
- **Maja W.**, in support: the Customer requests queue and the request's page.
- **Jan S.**, who fixes: the request and the issue that blocks it, the Move panel.
- **Anna K.**, who ships: Customer Service settings, the release page and the Ship dialog.
- **Assistants and the CLI**: `get_issue`, `transition_issue`, `get_release`, `ship_release`, and the `wilco` commands over them.
- **Builders**: the sections from "The design" on.

## Goals

1. A project setting, "Tell the customer it is solved": **When its fix ships** (the default, for every project) or **When it is Done** (today's behaviour).
2. With "When its fix ships", reaching Done sends nothing while its fix is on its way; the portal reads "Fixed, on its way"; one "solved" mail goes when the release holding the fix ships. A merge into main tells the customer nothing.
3. For 7 days after "solved" the customer can write on the request; the message brings it back to the team's queue, and the team can reply, reopen or press "Nothing to answer".
4. The queue and the request page show "Waiting <time>, since <name>'s message" after the first reply, and follow-ups both ways.
5. A request joins a release only when code names it or someone plans it; the work that fixes it joins as before.
6. The release page lists the customers waiting for it, by company and person, and the Ship dialog says who will hear.
7. MCP and the CLI say the new states and who hears, under the same visibility rules.

## Non-goals

- A release target date, a release name or an environment name on the portal or in a mail (option C's "Where it is" was not chosen).
- A customer's "Yes, it works / No, it is not fixed" (option C), satisfaction ratings, or a customer changing a request's status (CS design non-goal, unchanged).
- Telling "solved" after N days when no release ships. A project that never presses Ship chooses "When it is Done" (the setting's help line says so); the prototype's notes name the timer as not drawn.
- "Nothing to answer" on an open request (support F6 for requests not Done). See call 9 and open question 2.
- "Followed by" on the portal; the customer's later request already names the earlier one, as today.
- The blocker-finished For you entry for the people on "Who hears about requests" (support F3a), mail notifications for the team (theme A), "Done without QA" marks (tester F2's mark): later rounds.
- Writing over MCP or the CLI: "Nothing to answer", the setting, a reply to the customer (CS design, "Assistants and the CLI", unchanged).
- A per-project length of the week; the queue's order (the owner's order of 2026-12-17 stays).

## Anti-goals

- A "solved" mail before the fix the customer waits for has shipped, while the setting says "When its fix ships".
- A held request that nobody can see: every held request stands in the team's queue under "Fixed, not out yet".
- A second "solved" mail for the same Done (a migration, a repeated pass, an Undo).
- Team data on the portal: a release's name, target or state, an environment, an issue key of the fix, a blocker's title. The portal mappers stay allowlists (CS design, "Allowlisted output").
- A count anywhere: customers waiting are names, never "3 customers".
- Orange outside "Ship 1.1" and the portal's Send, as today.

## The owner's decisions

These bind.

1. **Option B** (2026-12-21, "Opcja rekomendowana, to jest dobra opcja."). The setting "Tell the customer it is solved" in Customer Service settings: **When its fix ships** (the default for every project, new and existing) or **When it is Done**. With "when its fix ships", reaching Done does not send "solved": the portal reads "Fixed, on its way" ("The team fixed it on <day>. It reaches you with the next update. We email you then."), with no date and no release name; one "solved" mail goes when the release holding its fix ships. The help line tells a project that never presses Ship in wilco to choose "When it is Done".
2. **"Its fix"** is the request's own issue plus the issues that block it (the prototype's default). When "its fix ships" is true is defined under "Its fix, and when it ships".
3. **A week to answer a solved request.** For 7 days after "solved" the customer can still write on the request. This changes the CS design's rule "A solved request has no reply box in the portal … (my call: no reopening logic in v1)". The message brings the request back into the team's queue as "Wrote after it was solved", with the quote; the team replies, reopens it, or presses "Nothing to answer", which ends the wait with no mail. After the week it is closed to the customer as today, and a new message starts a new request linked to it. The week ends at the end of the seventh day after the tell, at midnight in the request's zone (its project's, else the organisation's, else UTC; the controller's call of 2026-12-22, review d4 minor 4): the mail, the portal, the request page and MCP name that one day, sent by the server as a day, so no reader converts it into another zone, and the write refusal ends there too.
4. **The same in every option** (decided too): the queue and the request page show "Waiting <time>, since <name>'s message" after the first reply (`waitingSince`); follow-ups are shown on the team's side (`follows`); a merge into main tells the customer nothing; a request that is only an answered question does not join a release by being Done (a request joins a release only when code names it or someone plans it; the work that fixes it joins as before); the release page lists "Customers waiting for it" by company and person, and the Ship dialog says who will hear.
5. **Every other rule of the CS design stands**: a team address never gets a portal link; the portal shows a customer only their own company's requests; mails in plain words, no raw markdown; no counts that grow with data; the owner's UI rules (`CLAUDE.md`).
6. **The prototype's defaults** (its `notes.md`, "Defaults taken"): "When its fix ships" is the default; the window is 7 days; "Nothing to answer" ends a customer's wait without a reply or a mail; "its fix" is the request plus the issues that block it, no other link kind; the release page, the Ship dialog and the queue name customers, never count them.

**Which earlier rules this changes**, each by decisions 1 to 4:

- CS design, "Email" › "Who gets them": "The 'solved' email goes … once each time the request enters the done category" becomes: once each time the request enters the done category **and its fix has shipped** (or at once with "When it is Done", or for a closed request).
- CS design, "A solved request": the reply box stays for 7 days after "solved".
- CS design, "The state in words": adds "Fixed, on its way" and says a Done request whose customer waits for the team reads "With the team".
- Code-and-releases design, "Releases without environments" › "By Done", and release planning design, "Joining by fact stays computed": a Done issue that is a customer's request joins the next release's fact set only when code names it.

Each delivery that changes one of these adds a dated line to that design pointing here, as earlier addenda did.

## What the code has today

Each point decides something below.

**The solve and its mail** (`service/request-hooks.ts`).

- `afterEnteredDone(trx, issueIds)` runs in the transaction of every entry into the done category: `issues/transition-step.ts:147` (a move, a board drop, a code rule, an Undo) and `issues/issue.service.ts:734` (a retired status). For each live request (`liveRequests`: Customer Service on, the company live and with access, locked `for no key update`) it stamps `service_request.solved_at` once, counts `solve_minutes` once and queues the "solved" or "closed" mail (`solvedMail`, `mail/mail-texts.ts`) to `emailedAbout`'s people. There is no hook on leaving done.
- `issue.resolved_at` is set on entering a done status, cleared on leaving it and kept between two (code-and-releases design); an Undo of a reopen or a restore brings back the earlier time. `issue.resolution` is set only by won't-do statuses, which makes the request "Closed".
- `service_request.solved_at` is the first solve ever and feeds the pace line (`service/pace.ts`); it is not "the customer was told".
- Mails go through `mail_outbox` in the same transaction (`mail/outbox.ts`), only while `mailSite.ready`.

**The portal** (`service/portal.service.ts`, `service/portal-mappers.ts`, `service/request-clock.ts`).

- `portalState`: done with a resolution is `closed`, done is `solved`, otherwise `team_replied` while `waiting_since` is null, else `with_team`. `portalStateSchema` (`packages/contracts/src/requests.ts`) is also `RequestMark.state`, so a new state reaches board cards, list rows, For you and the issue page (`ui/format/request-time.ts` `requestStateWords`, whose `default` says "Closed").
- `openRequest` refuses a reply or a file with 409 `request_solved` whenever the issue is in the done category.
- `toPortalRequest` answers `finishedAt` from `resolved_at`; the web says "Solved today." or "Solved on Mon 14 Dec." from it (`support/request-page.ts`), and the dashboard's Open filter is "not solved or closed" (`support/state-words.ts` `finished`).

**The queue and the request page** (`service/queue.service.ts`, `service/request-reads.ts`).

- The queue reads only issues with `resolved_at is null`, in two groups by `waiting_since`, ordered by the due time shown or, without one, by `waiting_since` (owner, 2026-12-17). A row carries one clock (`requestClock`), so after the first reply a request with a solve target shows "Solve by …" and not how long the customer has waited (support F2). `requestClock` answers null once the issue is resolved.
- `issueRequest` already answers `waitingSince` and `follows` (`{ number, key }`, the key only when the reader sees that project); nothing answers the reverse. `service_request.follows_issue_id` is a column, not an `issue_link`.
- `afterCustomerMessage` sets `waiting_since` with `coalesce(waiting_since, now())`, so the wait starts at the oldest unanswered customer message; `afterTeamReply` clears it.
- `LateWatch` (`service/late-watch.ts`) is a pass every minute, rows claimed `for update skip locked`; it is the place for a second pass.

**Releases** (`code/release-scope.ts`, `code/releases.service.ts`, `code/arrivals.ts`).

- `joinsByFact` → `doneSet` (by Done: every Done issue in no release, not taken out, not an epic) and `cutSet` (by environments: on `cutFrom`, not on `shipsTo`). `factSetOf` answers the next release's fact set; `issueEnvironmentsOf` says `release.byFact` for one issue.
- By Done, `ReleasesService.ship()` writes the fact set as `cut` rows and sets `shipped_at = now()` in one transaction. By environments, `ship()` there is the Cut; the release ships later in `arrivals.ts` `ship()`, which sets `shipped_at` from a webhook.
- No route un-ships or deletes a release (`code/releases.controller.ts` has no delete; `shipped_at` is only ever set, in the two `ship` functions). A planned release can be renamed or emptied, not removed. An issue has at most one release row (`code_release_issue.issue_id` unique); taking it out writes a `code_release_exclusion`.
- A `blocks` link runs from the blocker to the blocked issue (`issue_link.kind`, `removed_at`), and may cross projects.

**Settings** (`settings/service-section.ts`, `service/project-service.service.ts`). One save bar sends one PATCH; any change is recorded as `customer_service_changed`, which Changes says as "changed the Customer Service settings" (`settings/change-sentence.ts`). Project Admins write, Members read.

**MCP and the CLI** (`mcp/tools.ts`, `mcp/text.ts`, `mcp/release-tools.ts`, `packages/cli/src/`). `get_issue`'s structured `request` carries number, requester, company, `waitingSince` and due times, no state; its text is `requestLines`. The CLI calls these tools (`packages/cli/src/tools.ts`), so it prints what they answer.

## Approaches considered

- **A. The team chooses when**, on each move to Done. Keeps every v1 rule; a question on every Done, answered by whoever moves it, and two requests with one fix can be told on different days.
- **B. Solved when the fix ships, a project setting. Chosen by the owner.** No question at Done; one rule per project; the one v1 rule it changes is the dead end the scan asked to remove.
- **C. wilco tells each step**: two mails ("fixed" with the planned date, "out"), a "Where it is" card, Yes/No. Shows a target the team may move, one more mail per request, and Yes/No is close to the satisfaction non-goal.

## The design

### Its fix, and when it ships

- **Its fix** is the request's own issue R and every issue that blocks R through a live `blocks` link (`removed_at` null), deleted issues left out. Other link kinds do not count. Blockers may be in other projects; the setting of R's own project decides.
- An issue of its fix is **out** once a shipped release holds it, or, in a project that releases by environments, once it has reached the last environment (`shipsTo`).
- Until then it is **on its way** while either is true:
  - a release that has not shipped holds it: a stored row in a planned or open release, or it is in its project's next release by fact (`factSetOf`, the same answer as the issue's Details row: by Done, Done and in no release and not taken out; by environments, on staging);
  - its project releases by environments and it has reached an environment (`issue_environment`) other than the last. So a fix merged into a branch an environment reads holds "solved" until production has it.
- An issue of its fix that is neither (never planned, never Done by fact, never on an environment, or taken out of every release) **holds nothing**. A blocker open at R's Done and in no release holds nothing (call 2).
- **A blocker reopened after R's current Done is on its way** until it is Done again, whatever its stored row or environment says (call 23): an issue of the fix other than R, not in the done category now, whose history has a move out of the done category after R's `resolved_at`. Done again, it is judged as above.
- **Its fix ships** when R is in the done category and no issue of its fix is on its way. With nothing on its way at R's Done, "solved" goes at Done, as today.
- A request is **held** while it is in the done category, has no won't-do resolution, its project's setting is "When its fix ships", it was not told for this Done (below), and its fix has not shipped.

One SQL function in `code/release-scope.ts` answers, for a set of requests, the issues of their fix that are on their way and the releases holding them; every read and the telling below use it, so the portal, the queue, the release page and the mail never disagree.

### Told, stored once

- `service_request.told_at`: when the customer was told the request is finished (solved or closed). `service_request.told_release_id`: the release whose ship told it, null when it was told at Done or by the pass.
- A request is **told for its current Done** when `told_at` is not null and `told_at >= issue.resolved_at`. A reopen and a new Done gives a newer `resolved_at`, so the old stamp no longer counts and nothing has to clear it on leaving done (call 3). An Undo that brings back the earlier `resolved_at` brings back "told" with it, and sends no second mail. Both stamps come from the database's clock: `resolved_at` is `now()` (or a restored value) at both writers (`issues/transition-step.ts` `enteredAt`, `issues/issue.service.ts` `resolvedAt`), and `told_at` is `now()`, so a tell in the same transaction as the Done is equal to it and counts. The telling function never writes an app-side date.
- `service_request.hold_ended_at`: when the minute pass first found a held request's fix no longer on its way without a ship (below); cleared when it is held again or told.
- A project with no `project_service` row reads as the default, "When its fix ships".
- **The state in words**, for the portal and the marks (`portalState`):
  - not in the done category: `team_replied` or `with_team`, as today;
  - in the done category with the customer's message waiting (`waiting_since` set): `with_team`;
  - otherwise: `closed` with a won't-do resolution; `solved` when told for its current Done; else `fixed` ("Fixed, on its way" on the portal, "Fixed, not out yet" in the team's words).

### Telling

One function, in `service/request-hooks.ts`, takes request issue ids and an optional release. For each request that is in the done category, not told for its current Done, and in a project not archived: when it is closed, or its project says "When it is Done", or its fix ships, it sets `told_at = now()` and `told_release_id`, writes a `request_told` history row, and queues the mail to `emailedAbout`'s people while the request is live, as today. It is idempotent and locks the request rows `for no key update`, as `liveRequests` does. The stamp is written also when the request is not live (Customer Service off, the company without access): no mail goes, and the portal shows it solved if it comes back.

It is called in three places, and nowhere else:

1. **Entering done** (`afterEnteredDone`, both sites): the solve counting stays as it is (`solved_at`, `solve_minutes` stop at Done, once; the pace counts the first); the unconditional mail is replaced by the call.
2. **A ship**, in the ship's transaction, with the release: by Done in `ReleasesService.ship()` after the release is marked shipped; by environments in `arrivals.ts` `ship()` after `shipped_at` is set. The candidates are the requests whose fix has an issue in that release, in any project.
3. **A pass every minute**, beside the late pass in `LateWatch`: every request in the done category, not told for its current Done, in a project not archived. It tells, without a release, whatever ended a hold without a ship: a take-out (`code_release_exclusion`), Ship's "Take out of any release", a `blocks` link removed, a blocker deleted or moved to another project, a request moved to another project, the setting switched to "When it is Done", a project unarchived. Such an end is told only once it has lasted **10 minutes**: the pass stamps `hold_ended_at` the first time it finds the fix no longer on its way, tells when that stamp is 10 minutes old and the fix is still not on its way, and clears it when the fix is on its way again. So an Undo of a take-out, a link put back or a blocker restored within that time tells nobody, and a mail that cannot be taken back never follows a slip (call 21). "We email you then" holds within about 10 minutes for every one of these, and a writer added later needs no hook of its own (call 4).

### The setting

Project › Settings › Customer Service gains the section **"Tell the customer it is solved"**, after Response targets, in the same save bar and PATCH (`solvedWhen: 'ships' | 'done'`), recorded in Changes as today's "changed the Customer Service settings". Lead: "A request is solved for the team when it is Done. The customer hears it when the fix reaches them." Two radio rows, the app's radio part:

- **When its fix ships** (default): "While the request or an issue that blocks it is in a release not shipped yet, the portal says “Fixed, on its way”. The email goes when that release ships. With nothing in a release, at Done."
- **When it is Done**: "The email goes when the request is Done, whatever its fix."

Under them, the help line: "Choose “When it is Done” if Dispatch does not ship releases in wilco: with “When its fix ships”, a release nobody ships keeps its customers waiting." While the draft holds "When it is Done" and the stored value is "When its fix ships", one more line: "Requests fixed and not out yet hear it is solved in about 10 minutes." Project Admins change it; Members read it.

### The portal (Lena P.)

The portal never names a release, a target, an environment or an issue of the fix.

- **Fixed, on its way.** The state pill "Fixed, on its way", its glyph a ring in the done colour with its tick (the prototype's `pGlyph('fixed')`), never orange. On the dashboard it is under Open. Above the reply box, at the foot of the conversation: "The team fixed it on Tue 22 Dec. It reaches you with the next update. We email you then." (the day is `resolved_at`). The reply box stays, with today's line ("Maja W. replied. Write here if you need anything else."). While the customer's message there waits for the team the pill reads "With the team" (the state rule above), and the fixed sentence stays above the box all the same: it follows the hold, not the pill.
- **Solved, within the week.** "Solved Thu 24 Dec. The fix came with that day’s update." when a ship told it, "Solved Thu 24 Dec." when it was told at Done (days as the portal says them today). Then the reply box with "Still something wrong? Tell us here until Thu 31 Dec. The team gets it back." A closed request: "Closed Thu 24 Dec." and "Questions about it? Tell us here until Thu 31 Dec." (call 6).
- **Written after "solved", not yet answered.** The pill reads "With the team"; the box's line "The team has your message. You can write here until Thu 31 Dec." It is under Open on the dashboard.
- **After the week.** Today's foot: "Solved Thu 24 Dec." and "Need more help with this? Raise a new request", which opens New request naming this one. No box.
- View as customer shows the same, without the box, as today.

The portal API: `PortalRequest` gains `fixedAt` (`resolved_at`, while held, whatever the state word), `withUpdate` (true when a ship told it) and `writeUntil` (the last day, "2026-12-31", the seventh after `told_at`'s day in the request's zone, while it has not ended); `finishedAt` becomes `told_at`; `PortalState` gains `fixed`. `openRequest` (replies and files) decides by the stamps, never by the state word: a customer may write while the request is not in the done category, while it is held (done and not told for its current Done), or until the end of that last day; otherwise 409 `request_solved` with "This request is finished. Raise a new request."

### The mail

- Nothing at a merge, nothing at Done while held, nothing for the customer's own message (as today).
- One mail when told. Solved: subject "Request 14 is solved: Route export leaves out the last stop", heading "Your request is solved", "Your request 14, “Route export leaves out the last stop”, is solved. The fix is in today’s update." (the second sentence only when a ship told it), then "Open the request", then "Still something wrong? Answer on the request until Thu 31 Dec." Closed: "… is closed." and "Questions about it? Answer on the request until Thu 31 Dec." The day is the one `writeUntil` names, in the request's zone (its project's, the organisation's when it has none, else UTC).
- A team reply after "solved" sends today's "replied" mail.

### The queue (Maja W.)

- **Groups**: "Waiting for the team", then **"Fixed, not out yet"** (new; absent when empty), then "The team replied". The new group's lead: "Done, with a fix not shipped yet. The customer hears it is solved when the fix ships."; its last column "Goes out"; its rows the held requests whose customer is not waiting, oldest Done first. A done request whose customer waits is under "Waiting for the team". Solved and closed requests that nobody waits on leave the queue, as today.
- **The waiting chip.** Once the first reply is in, a waiting request shows "Waiting 1 h" beside its due time (before it, "Reply due in …" says the same); without targets, as today. Its tip and accessible name: "Waiting 1 h, since Lena P.’s message at 07:50". The order is today's.
- **The note under the title**, one quiet line, the first that applies:
  - "Wrote after it was solved: “One van still misses its last stop…”" ("after it was closed" for a closed one; "Wrote while its fix is on its way: “…”" for a held one), the start of the customer's newest message in whole words;
  - "Follows DSP-54, solved Tue 15 Dec" on a follow-up (the key only when the reader sees that project, else "Follows request 10"; ", solved …" only once the earlier one is told);
  - in "Fixed, not out yet": "Fixed by DSP-55, Done Tue" ("Done Tue" when nothing blocks it; a blocker the reader cannot read is not named).
- **Goes out**: "Goes out with 1.1, Thu 24 Dec" (the release holding its fix and its target; "Goes out with 1.1" with none); "Goes out with 1.1 and 1.2" when two hold it; "Goes out with Depot floor 2.0" for another project's release; "Its fix is on dev" (the furthest environment) when only an environment holds it.
- **"Nothing to answer"**, a quiet button at the end of a row under "Waiting for the team" whose request is done.
- The foot line: "A message after “solved” brings a request back here for a week after it was solved. Solved requests leave this list. The issue list’s From customers finds them."

### The request page and the Move panel (Maja W., Jan S.)

- **The targets line** gains the wait once the first reply is in: "Replied in 1 h 25 min, target 4 h · Waiting 1 h, since Lena P.’s message at 07:50 · Solve by Thu 24 Dec, 08:40"; on a done request "Solved in 3 days, target 5 days · Waiting 1 h, since Lena P.’s message at 08:15". It reads `waitingSince` and `waitingBy` directly, since `requestClock` answers null once resolved.
- **Follow-ups**, one quiet line with the link glyph under the customer line: "Follows request 10, DSP-54 “Wrong depot on van WX 4420”, solved Tue 15 Dec." and, on the earlier request, "Followed by request 12, DSP-57 “Wrong depot is back on van WX 4420”." (several joined with "and"; a key is a link only when the reader sees its project, else "request 12" alone). Not in Linked issues (call 12).
- **When the customer hears**, one line with the mail glyph; the names are the mail's own rule (`emailed`):
  - open, "When its fix ships": "Lena P. hears it is solved when its fix ships. DSP-55 is in 1.1, target Thu 24 Dec." (the second sentence while a release holds its fix);
  - open, "When it is Done": "Lena P. hears it is solved when it is Done.";
  - held: "Lena P. hears it is solved when 1.1 ships, Thu 24 Dec. Until then the portal says “Fixed, on its way”.";
  - told: "Lena P. heard it is solved Thu 16:00, when 1.1 shipped." or "Lena P. heard it is solved Tue 14:40.";
  - written after "solved": "Lena P. wrote after it was solved and can write until Thu 31 Dec." followed by three buttons: **"Reply to Lena P."** (the composer opens in Reply mode, focused), **"Reopen"** (opens the status menu: the ordinary move out of done, to the statuses the workflow allows), **"Nothing to answer"**.
- **The Move panel** to a done status on a request (support F8) gets one line with the mail glyph above its note: "Lena P. hears request 14 is solved when 1.1 ships, the release with its fix DSP-55 (target Thu 24 Dec). Until then the portal says “Fixed, on its way”." with the link "Dispatch’s setting"; when nothing would hold it, "Lena P. gets an email now that request 14 is solved."; to a won't-do status, "… that request 14 is closed.". The read answers what would hold it as if the request were Done.
- **Details' Release row** on a request in no release: "None · its fix, DSP-55, is in 1.1".
- **Activity** gains two system rows: "Anna K. shipped 1.1. Lena P. got the email that it is solved." (a `request_told` row with its release; without one, "Lena P. got the email that it is solved.") and "Maja W. marked it: nothing to answer" (`request_settled`). Neither is a For you act.

### Nothing to answer

- Offered only on a done request whose customer waits (call 9). `POST /api/v1/issues/:key/request/nothing-to-answer` (whoever may reply to the customer) clears `waiting_since`, writes a `request_settled` row holding the cleared time, sends nothing and writes no comment; 409 `nothing_waits` when nothing waits. The request goes back to Solved, Closed or "Fixed, on its way" for the customer, who is told nothing.
- The app's toast says "Nothing to answer on DSP-46." with Undo, which puts the wait back from that row (`DELETE` on the same address), refused with the planning refusal `moved_meanwhile` when the team replied or the request moved since. A mis-tap must not lose a customer's message from the queue.

### The release page and the Ship dialog (Anna K.)

- **"Customers waiting for it"**, between Description and Issues, on a planned or open release, absent when empty. Lead: "Requests whose fix is in 1.1. Each customer hears it is solved when 1.1 ships." (by environments, "… when 1.1 reaches production"). One card of rows in the release rows' look: the company mark, the request's key, its title (a link), under it "Request 14 · fixed by DSP-55" ("Request 14" when the request itself is in it), and at the right one of: "Lena P. hears it is solved at the ship"; "Also waits for 1.2"; "Its fix is in progress"; "Its fix is Done; the request is not Done yet"; "Lena P. hears it when DSP-42 is Done" (its project says "When it is Done"); "No one at Northwind gets the email" when nobody is left to mail. The rows are the requests not told yet whose fix has an issue in this release.
- **"Customers it reached"** on a shipped release: lead "Requests whose fix went out with 1.1.", the requests told with it (`told_release_id`), "Lena P. heard it is solved Thu 16:00".
- A request in a project the reader cannot read is never listed; when any is left out, the card's last line says "Customers of requests you cannot see wait for it too." ("… it reached customers of requests you cannot see too.").
- Under the Issues card of a release of a project with Customer Service on, one quiet line: "A customer’s request joins a release only when code names it or someone plans it. The work that fixes it joins as before."
- **The Ship dialog** (by Done; also opened by the command menu's "Ship 1.1…"), after its unfinished part: "They hear their request is solved", rows of the requests whose hold this ship ends (the company mark, the key, the people who get the mail, "Request 14, Route export leaves out the last stop"), then "One email each, with a link to their request." When a request's fix is also in another release: "Customers whose fix is also in a later release hear it when that one ships." When it also waits for work the reader cannot read (a release or a blocker open again): "Customers whose fix also waits for work in another project hear it when that work ships." When any is hidden: "Customers of requests you cannot see hear it too." Absent when nobody hears. Cancel keeps first focus; Ship stays in ink.
- **By environments** the Cut dialog does not change: a cut tells nobody, and the ship comes from production. The release page's lead says when they hear.

### Releases: a request joins by code or by plan

`doneSet` leaves out an issue that carries a `service_request` unless code names it: a `code_issue_link` to a merged pull request or to a commit (a branch alone does not, call 11). Planned rows are unchanged, and so is `cutSet`, which already needs an arrival. So an answered question stays out of the release and its notes, and the request itself joins only when its own code ships. When this lands, Done requests that today sit in the next release by fact leave it; shipped releases keep their rows.

### For you

A customer's message on a done request reads "wrote after it was solved" ("… while its fix is on its way" while held) where For you says "wrote" today (`session/for-you-words.ts`), in the web and in `get_for_you`. The `fixed` state is "Fixed, not out yet" in `requestStateWords`, which gets its own case rather than the `default`.

### What MCP and the CLI show

The same visibility rules as the pages and the token's project scope; a request in a project the caller cannot read is never named.

- `get_issue`: the structured `request` gains `state` (`with_team`, `team_replied`, `fixed`, `solved`, `closed`), `toldAt`, `toldWith` (the release's name or null), `writeUntil`, `waitingBy`, `follows` and `followedBy`. Its text (`requestLines`) adds one line, the first that applies: "Fixed, not out yet: Lena P. hears it is solved when 1.1 ships."; "Lena P. wrote after it was solved; it waits for the team since 2026-12-28 07:15 UTC."; "Solved: Lena P. was told 2026-12-24 15:00 UTC, with 1.1, and can write on it until the end of 2026-12-31 in the project’s time zone."; then "Follows request 10 (DSP-54)." and "Followed by request 12 (DSP-57)." when they apply.
- `transition_issue` to a done status on a request: the answer adds when the customer hears ("Lena P. hears request 14 is solved when 1.1 ships." or "Lena P. gets an email that request 14 is solved."), as the internal-note answer does for comments.
- `get_release`: "Customers waiting for it:" (or "Customers it reached:"), one line per request ("DSP-42, request 14 of Northwind Logistics: Lena P. hears it is solved at the ship."), and the hidden line.
- `ship_release`: its description says that shipping emails the customers whose fix it holds; its answer names them ("Told that their request is solved: Lena P. (request 14 of Northwind Logistics, DSP-42).").
- The CLI prints these through the same tools (`wilco issue view`, `wilco issue move`, `wilco release view`, `wilco release ship`), and `--json` carries the structured fields.
- `get_issue_history` (and `wilco issue history`) shows the two new rows in the Activity's words: "Lena P. got the email that it is solved, when Anna K. shipped 1.1." (`request_told`, with its release when it has one) and "Maja W. marked it: nothing to answer" (`request_settled`).
- Not offered (non-goals): "Nothing to answer", the setting, a reply to the customer.

### The data

One migration, the next free number:

- `project_service.solved_when text not null default 'ships'`, checked `in ('ships', 'done')`: every existing project gets "When its fix ships" (decision 1).
- `service_request.told_at timestamptz`, `service_request.told_release_id uuid references code_release(id)`, `service_request.hold_ended_at timestamptz`.
- Backfill: every request whose issue is in the done category gets `told_at = issue.resolved_at`, `told_release_id` null. Requests already solved or closed keep their state, are not held, and get no second mail at the next Ship. Those solved less than 7 days ago get the rest of their week (call 10).
- `issue_event`'s kind check gains `request_told` and `request_settled`.
- The application role's grants for the new columns, as 0040 wrote them; `db.types.ts` regenerated.

Contracts: `portalStateSchema` gains `fixed`; `PortalRequest` gains `fixedAt`, `withUpdate`, `writeUntil`; `IssueRequest` gains `toldAt`, `toldWith`, `writeUntil`, `waitingBy`, `followedBy`, `solvedWhen` and `fix` (the issues on their way and the releases holding them, as if Done); `QueueRow` gains `waitingSince`, `waitingBy`, `note` and, in the new `fixed` group, `goesOut`; the project's Customer Service settings gain `solvedWhen`; a release answer gains `customers` and `customersHidden`, and the Ship read the requests it would tell.

### States

- **A fix in two releases**: held until both have shipped, told at the second ship with that release. 1.1's row says "Also waits for 1.2"; 1.1's Ship dialog does not list it; the queue says "Goes out with 1.1 and 1.2".
- **A fix never shipped**: a release nobody ships keeps its customers on "Fixed, on its way", in plain sight in the queue's "Fixed, not out yet" and on the release page. The ways out are Ship, taking the issue out of its release, removing the link, reopening the request, or the setting (its help line). An issue of the fix never put in a release, and by environments never on one, holds nothing.
- **A release un-shipped or deleted**: neither exists (see "What the code has today"). If one is added later, a told request stays told and the pass reads the holds again.
- **The project switched between the settings while requests wait**: to "When it is Done", the held requests are told by the next pass after the save; to "When its fix ships", requests already told stay told and the next Done is held.
- **A customer removed**: their name stays on the request and its rows; the mail goes to the company's other people on it (`emailedAbout`), or to nobody; the stamp is written all the same.
- **A request moved to another project**: from then on its new project's setting decides, read by the pass; a move to a project without Customer Service makes it not live, as today (no mail, gone from the portal), and its stamp moves with it.
- **An archived project**: its requests are neither told nor mailed while it is archived; once unarchived, the pass tells those whose fix has shipped. A blocker in an archived project holds while its release cannot ship.
- **The company archived or without access**: not live, so no mail; the stamp is written.
- **Reopened within the week**: an open request, written on as any; Done again, held or told anew, and a second "solved" mail (entering again tells again).
- **A blocker reopened after it shipped** (the prototype's step 4: the fix did not hold for van WX 4411): it keeps its row in the shipped release (an issue is in one release only). Reopened after the request's Done, it holds the request until it is Done again (call 23), then it is out again; reopened before, it holds nothing, and the request moved to Done again would be told at once. The follow-up work goes in a new issue that blocks the request, which holds it until its own release ships; the Move panel says "gets an email now" when nothing holds, so the team sees it before the move.
- **Moved between two done statuses** (Done to a won't-do status): enters nothing, sends nothing, as today; the portal then says Closed.
- **The week ends with the customer's message unanswered**: the request stays under "Waiting for the team" until the team acts; the box is gone; a team reply sends the "replied" mail and does not reopen the box.
- **A deleted request** leaves every list; restored, it comes back with its `resolved_at` and its stamp.
- **Board cards and list rows** of a done request show no time, as today (`requestClock`); its wait shows in the queue and on its page.

### Widths

- **1440 and 1920**: the queue's groups share today's columns and fill the sheet; "Goes out" takes the last column's place. The release page's customers card spans the main column as the Issues card does. The settings section sits in the right stack. The hear line and its buttons are one line where they fit.
- **390**: queue rows stack as today, the note under the title, then the chips, then "Nothing to answer" (it wraps to its own line beside them); the hear line's buttons wrap under its sentence; the release rows stack (mark and key, title, facts, then the right-hand words); the portal's fixed sentence wraps above the box. Nothing scrolls sideways; every button is at least 24 × 24.
- Checked with the `ui-check` skill at 1440, 1920 and 390, light and dark, axe in both themes, against the prototype's `b-*` pictures.

### Keyboard

- "Nothing to answer" is a button after the row's title link in the tab order; after it, focus goes to the next row's title, or to the group's heading when it was the last; the toast's Undo is reached as the app's toasts are.
- The hear line's buttons in order Reply, Reopen, Nothing to answer; Reply puts focus in the composer in Reply mode; Reopen opens the status menu with its own keys.
- The setting's two rows are one radio group (arrows move).
- The Ship dialog as today: Cancel first, Escape cancels. No new motion: the toast and the dialog reuse the app's.

## Calls made while writing

Defaults taken where neither the owner nor the brief decided, each with its reason.

1. **By environments, a fix on any environment but the last holds "solved".** The prototype's notes say B "waits until production has the fix"; a fix merged into main and not yet on staging is in no release, and would otherwise be told at Done.
2. **An open blocker in no release holds nothing.** The notes' rule ("with nothing in a release it goes at Done"); otherwise a forgotten blocker would hold a request for ever. The Move panel says "gets an email now" before the move. This holds for a blocker open at the request's Done; one reopened after it holds (call 23).
3. **Told is `told_at >= resolved_at`**, not a stamp cleared on leaving done: there is no hook on leaving done, and an Undo or a restore brings `resolved_at` back without one.
4. **One telling function, three callers** (Done, a ship, a pass each minute), not a hook in every writer that can end a hold: a writer added later cannot forget the customer.
5. **An archived project tells nobody** until it is unarchived: its portal is gone and its releases cannot ship.
6. **The week opens on a closed (won't-do) request too**, from the moment it was told. Customer F1 names "why was this closed?" as the same dead end (open question 1).
7. **The week counts from the moment the customer was told**, not from Done, and ends at midnight after its seventh day in the request's zone (2026-12-22; it was 168 hours, which let a customer told at 09:00 be refused that afternoon on the day the mail named); every screen and the mail say that one day.
8. **A done request whose customer waits reads "With the team"** on the portal, as the prototype's step 4 draws it.
9. **"Nothing to answer" only on a done request.** On an open request the portal would then say "The team replied", which the CS design forbids when the team did not reply (open question 2). It carries an Undo, as one tap hides a customer's message from the queue.
10. **The migration stamps done requests with `resolved_at`**, which keeps their state, sends nothing again, and gives those solved in the last 7 days the rest of their week.
11. **"Code names it" is a merged pull request or a commit**, not a branch alone, which an abandoned branch would satisfy.
12. **Follow-ups are lines** under the customer line and in the queue note, not a Linked issues group: `follows_issue_id` is a column, not a link, and two sources in one list would mislead.
13. **Hidden requests are said in one line without names**, on the release page and in the Ship dialog, so neither lies about who hears nor names what the reader may not see.
14. **The Cut dialog does not change**: a cut tells nobody.
15. **MCP says the state and who hears** in `get_issue`, `transition_issue`, `get_release` and `ship_release`, so an assistant moving or shipping knows it emailed a customer.
16. **The setting sits after Response targets**, in the page's right stack; the prototype's "What this changes" card is not built, as the real page has no aside.
17. **The queue's order is unchanged**; the waiting chip adds a fact, not an order.
18. **"Fixed, not out yet" lists the oldest Done first**: who has waited longest for the fix.
19. **The names in "hears" are the mail's own rule** (`emailedAbout`), not only the requester, as support F8 asked ("Lena P. and Kasia W. get an email").
20. **The end of the week changes nothing on the team's side**; only the customer's box goes.
21. **A hold that ends without a ship is told after 10 minutes, not at once.** A take-out has an Undo, a link can be put back and a deleted blocker restored, but a mail cannot be taken back: the delay keeps a slip from telling a customer "solved" for a fix that has not shipped. Ship and Done still tell in their own transaction.
22. **Product copy names people, never "she" or "her".** wilco does not know a customer's or a team member's pronouns, so the prototype's approved words change where they used one: "Until then the portal says “Fixed, on its way”", "since Lena P.’s message at 08:15", "Lena P. wrote after it was solved and can write until Thu 31 Dec".
23. **A blocker reopened after the request's current Done holds the request until it is Done again** (2026-12-22, the controller's call on review d2's Important 4; the owner: "hhmm, w takim razie wypadałoby to nieco poprawić", it should be fixed). Before, by Done, such a blocker left the next release's fact set, held nothing by call 2, and the minute pass told the customer "solved" about 10 minutes later, or a ship of another release holding the request told them at once, though that fix never shipped. Now an issue of R's fix other than R, not in the done category, whose history has a move out of done (`issue_event` `transitioned`, `status`, its old status in done and its new one not, or a move that recorded the closing time it cleared, `meta.resolvedAt`, so a done status made one not done afterwards changes nothing; every writer leaves one: a move, a board drop, a code rule, an Undo, a retired status) strictly after R's current `resolved_at` is on its way, whatever its stored row or environment says, and carries the mark `reopened`; it names no release or environment. Call 2 stays for a blocker open at R's Done, and a request not Done has none reopened, so the Move panel's "gets an email now" is unchanged. Done again, the blocker is judged as before; an Undo of the reopen brings back its `resolved_at` and nothing is told. The rule lives in `fixOf`, so the telling, the queue, the request page, Details, the release page and MCP agree. The team's words: the hear line "Lena P. hears it is solved when DSP-55 is done again and ships." ("… when 1.1 ships and DSP-55 is done again."), Details "None · its fix, DSP-55, is open again", the queue's Goes out "Waits for DSP-55, open again" (the note never names it as the fix), the release row "Also waits for DSP-55, open again", the Ship dialog "Customers whose fix has an issue open again hear it once that issue is done again and ships."; a blocker the reader cannot read stays "work in another project" (the Ship dialog: "Customers whose fix also waits for work in another project hear it when that work ships."). The portal's words do not change.

### Where this differs from the prototype the owner saw

- The setting's heading is "Tell the customer it is solved" (the brief), not "When customers hear “solved”".
- Product copy names people instead of "she" and "her" (call 22).
- "Nothing to answer" is on every waiting done request's row (one row drew it), and not on open requests.
- "Customers it reached" says when each heard, not what they wrote later.
- The settings page has no "What this changes" card.
- The queue's waiting chip says "Waiting 1 h"; the whole sentence is its tip and accessible name.
- By environments (not drawn): held until production, the release page's "reaches production", the Cut dialog unchanged.

## Settled after the builder check

The controller's calls on the four points a builder could not plan without. Where an earlier line of this document says otherwise, these win.

1. **"Wrote after it was solved" is read from the messages, not from `waiting_since` alone.** A Done request waits on the team only when `waiting_since` is set **and** a customer message is newer than the request's current `resolved_at`. Entering Done does not clear `waiting_since`, so an Undo of a mistaken Done keeps the customer's wait; a wait from before Done is answered by the Done itself (the telling). So the migration floods nothing: a Done request whose customer last wrote before Done reads as today, and the "Waiting …, since" line on a Done request shows only for a message after Done. `portalState`, the queue's SQL and `openRequest` use this one condition.
2. **"Code names it" counts only code that reached a branch that matters**: a merged pull request naming the request's issue, or a commit naming it that is on the repository's default branch or on an environment's branch (`code_branch_commit`). A commit on an unmerged or abandoned feature branch does not put a request into a release's fact set. A pull request counts once merged into any branch, an epic's or feature branch included (built in delivery 1: a request named only by its pull request and fixed on an epic's branch would otherwise never join); an open one does not.
3. **A held request moved to a won't-do status is told at once**: the "closed" mail goes with the move (no 10-minute wait, since nothing holds a won't-do request) and `told_at` is stamped, so the portal's finish and the week to answer start then. A move between two done statuses sends nothing only when the customer was already told for the current Done (`told_at >= resolved_at`), as today.
4. **A release or blocker the reader cannot read is never named, by key, version or project.** Every line that would name it says the readable part only and, for the hidden part, "work in another project": the hear line ("Lena P. hears when work in another project ships."), the Move panel, the queue note, Details, `IssueRequest.fix` (the hidden part has no key or version, only `hidden: true`), `get_issue` and `transition_issue`'s answer. The release page and the Ship dialog keep their own hidden line as written above.

## Open questions

What gets built unless the owner says otherwise: each recommendation. Most important first.

1. **Does a closed (won't-do) request get the week too?** Recommendation, built: yes; "Why was this closed?" is the same dead end (customer F1). The other answer: a closed request keeps today's foot and no box; about 40 lines less in delivery 4.
2. **"Nothing to answer" on open requests too** (support F6: a "Thanks!" while the fix is being made)? Recommendation, built: not now, done requests only. The other answer: the portal's state must come from who wrote last rather than from `waiting_since`, so a dismissed thanks does not read "The team replied" (about 150 lines more in delivery 4, and the CS design's "state in words" rule amended).

## Verification

- **API unit**: the fix rule (`code/release-scope.spec.ts`: on its way, out, holds nothing, both modes, two releases, a blocker in another project); `portalState` with told and waiting; the mail texts.
- **API end-to-end** (the request specs and `releases` specs, a new `requests-told.e2e-spec.ts`): held at Done with no mail; one mail at a ship, in its transaction, with the release; at the second of two ships; told by the pass 10 minutes after a take-out, an unlink, a blocker deleted, the setting switched, an unarchive, and not told when the take-out is undone within them; a held request's customer writing and the 409 after the week; nothing told in an archived project; Undo and restore send nothing again; the migration's backfill; a write on day 6 taken and on day 8 refused; a closed request's week; "Nothing to answer" and its Undo; the fact set without requests unless code names them; the portal answers carry no release name, target, environment or fix key (the portal leak spec); hidden requests never named on the release page, the Ship read or MCP.
- **MCP and CLI**: `mcp/tools.spec.ts` and `text.spec.ts` for each new line; `packages/cli` specs for the printed answers.
- **Web unit specs**: the portal's states and foot lines, the queue's groups and notes, the hear line and Move panel words, the release card and Ship dialog, the setting.
- **Browser flows** (the portal, the queue, the request page, releases, settings flows), 1440 and 390, light and dark: held, shipped, written after, answered; the Ship dialog; the setting with its help line.
- **Styleguide**: the `fixed` state words and glyph, the queue note and group, the release customers card.

## Build order

Four deliveries, each one build, one review and one fix, each mergeable alone and leaving the product whole. They land in order 1, 2, then 3 and 4 in either order: 2 needs 1's fact set change (without it every Done request by Done would hold itself until Ship), and 3 and 4 need 2's migration and states.

| Delivery | What the owner sees after it | Size (estimate) |
| --- | --- | --- |
| 1. The wait and follow-ups (no migration): `waitingBy` and the queue's waiting chip, the request page's waiting part; Follows and Followed by on the request page and in the queue note; requests out of the by-Done fact set and the release page's quiet line; `get_issue`'s waiting and follow lines; the code-and-releases and release planning designs' pointer lines | Maja sees who waits since when and what follows what; answered questions leave the next release | about 700 lines, about 3 h |
| 2. Solved when the fix ships: the migration, the fix rule, the telling function at Done, at both ships and in the pass with its 10 minutes; the portal's `fixed` state, glyph, words and `finishedAt`, and writing while held; the mail's "The fix is in today’s update."; the setting with its help line; the team's "Fixed, not out yet" words; the queue's "Fixed, not out yet" group with "Goes out", and a held request whose customer wrote under "Waiting for the team" ("Wrote while its fix is on its way"); the Move panel's line; the request page's hear line; `get_issue`'s state and `transition_issue`'s answer; the guide pages `docs/guide/issues/answer-a-customer.md` and `docs/guide/admin/run-customer-service.md`; the CS design's pointer lines | Lena sees "Fixed, on its way" and gets one mail at the ship; Maja sees every held request in the queue | about 1,900 lines, about 6 h |
| 3. The release knows its customers: "Customers waiting for it" and "Customers it reached"; the Ship dialog's part; Details' Release row; `get_release` and `ship_release`; the guide's release page | Anna sees who waits for 1.1 and who Ship tells | about 900 lines, about 3 h |
| 4. A week to answer: the portal's write window after "solved" (replies and files), its foot and box words, the mail's last line; the done rows in "Waiting for the team" with "Wrote after it was solved"; the hear line's three buttons; "Nothing to answer" with its Undo and history row; For you's words; `get_issue`'s after-solved line and `get_issue_history`'s rows; the guide | Lena can answer a solved request for a week; Maja replies, reopens or says nothing to answer | about 900 lines, about 3.5 h |

## Left to the builder

The internal names of functions, signals and SQL fragments (the routes, columns, states and words named here are fixed); the SQL's shape, provided one function answers the fix rule for every read and the telling; the migration number (the next free one at merge); how the start of a customer's message is cut to whole words in the queue note; the i18n ids; the exact words of the Activity rows beyond those given; the order of the new contract fields.
